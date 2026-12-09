"""Paint flat ink tattoos onto a character's body and/or head skin textures.

Usage: python ch2_tattoos.py -- in.blend character.json out.blend

Supports two complementary modes in character.json's top-level `tattoos` list:
1. Built-in procedural urban black-and-grey ink styles mapped via real 3D bone coordinates:
   {"target": "body", "region": "sleeve_l", "style": "blackwork_sleeve", "opacity": 0.72, "ink": "#161e24"}
   Valid regions: sleeve_l, sleeve_r, upperarm_l, upperarm_r, forearm_l, forearm_r,
                  hand_l, hand_r, neck, chest, face.
   Valid styles:  blackwork_sleeve, hand_script, neck_wings, chest_script, face_marks.
2. Custom transparent PNG decal projected in 3D (same view/center_m/size_m convention as wd_print.py):
   {"target": "head", "image": "art/wardrobe/tattoos/cross.png", "view": "front",
    "center_m": [0.032, 1.655], "size_m": [0.018, 0.018], "opacity": 0.80}

Zero extra geometry or draw calls: converts the body's flat skin material into a packed
1024x1024 Base Color texture (matching the exact skin colour) or paints directly onto the
head's baked <id>_HeadSkin_BaseColor texture. Prints TATTOOS json.
"""
from pathlib import Path
import json
import math
import re
import sys

ROOT = Path(__file__).resolve().parents[3]
TARGETS = {"body", "head"}
REGIONS = {
    "sleeve_l", "sleeve_r", "upperarm_l", "upperarm_r",
    "forearm_l", "forearm_r", "hand_l", "hand_r",
    "neck", "chest", "face",
}
STYLES = {"blackwork_sleeve", "hand_script", "neck_wings", "chest_script", "face_marks"}
VIEWS = {"front": (0, -1, 1), "back": (0, 1, -1), "left": (1, 1, 1), "right": (1, -1, -1)}


def validate_tattoos(tattoos, prefix="tattoos"):
    errors = []
    if not isinstance(tattoos, list):
        return [f"{prefix}: must be a list"]
    for idx, spec in enumerate(tattoos):
        label = f"{prefix}[{idx}]"
        if not isinstance(spec, dict):
            errors.append(f"{label}: must be an object")
            continue
        target = spec.get("target", "body")
        if target not in TARGETS:
            errors.append(f"{label}: target must be 'body' or 'head'")
        if "opacity" in spec:
            op = spec["opacity"]
            if type(op) not in (int, float) or not (0.0 < float(op) <= 1.0):
                errors.append(f"{label}: opacity must be in (0, 1]")
        if "ink" in spec and not re.fullmatch(r"#[0-9a-fA-F]{6}", str(spec["ink"])):
            errors.append(f"{label}: ink must be #rrggbb")
        if "image" in spec:
            name = spec["image"]
            if not isinstance(name, str):
                errors.append(f"{label}: image must be a repository-relative PNG path")
            else:
                img = (ROOT / name).resolve()
                if Path(name).is_absolute() or not img.is_relative_to(ROOT) or img.suffix.lower() != ".png" or not img.is_file():
                    errors.append(f"{label}: image {name!r} must be an existing repository-relative PNG")
            if spec.get("view") not in VIEWS:
                errors.append(f"{label}: image tattoo requires view in {sorted(VIEWS)}")
            for fld in ("center_m", "size_m"):
                pair = spec.get(fld)
                if (not isinstance(pair, list) or len(pair) != 2
                        or any(type(v) not in (int, float) or not math.isfinite(v) for v in pair)):
                    errors.append(f"{label}: {fld} must be a pair of finite numbers")
                elif fld == "size_m" and min(pair) <= 0:
                    errors.append(f"{label}: size_m must be positive")
        else:
            if spec.get("region") not in REGIONS:
                errors.append(f"{label}: region must be one of {sorted(REGIONS)}")
            if spec.get("style") not in STYLES:
                errors.append(f"{label}: style must be one of {sorted(STYLES)}")
    return errors


def _hex_lin(h):
    import numpy as np
    h = h.lstrip("#")
    c = np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _lin_to_srgb(lin):
    import numpy as np
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.clip(lin, 0, 1) ** (1.0 / 2.4) - 0.055)


def _srgb_to_lin(srgb):
    import numpy as np
    return np.where(srgb <= 0.04045, srgb / 12.92, ((np.clip(srgb, 0, 1) + 0.055) / 1.055) ** 2.4)


def _bone_seg(rig, b0, b1):
    import numpy as np
    a = np.array(rig.data.bones[b0].head_local[:], dtype=np.float64)
    b = np.array(rig.data.bones[b1].head_local[:], dtype=np.float64)
    return a, b


def _arm_coords(P, a, b):
    """Return normalized parameter t along segment a->b, radial distance r, and wrap angle phi."""
    import numpy as np
    d = b - a
    L = float(np.linalg.norm(d))
    u = d / max(L, 1e-6)
    rel = P - a
    t = (rel @ u) / max(L, 1e-6)
    perp = rel - (t * L)[..., None] * u
    r = np.linalg.norm(perp, axis=-1)
    # Construct stable orthonormal basis (e1, e2) perpendicular to u
    ref = np.array([0.0, 0.0, 1.0]) if abs(u[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
    e1 = np.cross(u, ref); e1 /= np.linalg.norm(e1)
    e2 = np.cross(u, e1)
    phi = np.arctan2(perp @ e2, perp @ e1)
    return t, r, phi


def _procedural_mask(style, region, P, N, rig):
    """Compute a soft [0..1] ink alpha mask per texel from 3D position P and normal N."""
    import numpy as np
    H, W, _ = P.shape
    alpha = np.zeros((H, W), dtype=np.float32)

    if region in ("sleeve_l", "sleeve_r", "upperarm_l", "upperarm_r", "forearm_l", "forearm_r"):
        side = "l" if region.endswith("_l") else "r"
        sh, el = _bone_seg(rig, f"upperarm_{side}", f"lowerarm_{side}")
        _, wr = _bone_seg(rig, f"lowerarm_{side}", f"hand_{side}")
        # Project onto upper arm and forearm segments
        t1, r1, phi1 = _arm_coords(P, sh, el)
        t2, r2, phi2 = _arm_coords(P, el, wr)

        if region.startswith("sleeve"):
            m1 = (t1 >= -0.05) & (t1 <= 1.05) & (r1 < 0.095)
            m2 = (t2 >= -0.05) & (t2 <= 0.96) & (r2 < 0.075)
            in_reg = m1 | m2
            s_coord = np.where(m1, t1 * 0.5, 0.5 + t2 * 0.5)
            phi = np.where(m1, phi1, phi2)
        elif region.startswith("upperarm"):
            in_reg = (t1 >= -0.04) & (t1 <= 0.98) & (r1 < 0.095)
            s_coord = t1
            phi = phi1
        else:  # forearm
            in_reg = (t2 >= 0.02) & (t2 <= 0.95) & (r2 < 0.075)
            s_coord = t2
            phi = phi2

        # Rich urban black-and-grey sleeve pattern: ornamental filigree bands + floral/geometric medallions + smoke shading
        u = s_coord * 14.0
        v = phi * 3.0
        # Interlocking scroll bands & medallions
        scroll = np.sin(u + 1.4 * np.sin(v * 2.0)) * np.cos(v * 1.5 + 0.8 * np.cos(u * 1.3))
        fine_line = np.abs(np.sin(u * 2.7 + v * 2.0) + 0.6 * np.cos(u * 1.9 - v * 3.0))
        medallion = np.sin(u * 0.9) * np.sin(v * 1.0)
        # Bold outline filigree + soft stippled smoke fill
        line_ink = np.clip((0.38 - fine_line) / 0.22, 0.0, 1.0)
        band_ink = np.clip((scroll - 0.12) / 0.35, 0.0, 1.0) * 0.72
        shade_ink = np.clip((medallion + 0.35) * 0.45, 0.0, 0.50)
        # Crisp cuff border near wrist
        wrist_fade = np.clip((0.96 - s_coord) / 0.06, 0.0, 1.0) if not region.startswith("upperarm") else 1.0
        pat = np.maximum(line_ink, np.maximum(band_ink, shade_ink)) * wrist_fade
        alpha = np.where(in_reg, pat, 0.0).astype(np.float32)

    elif region in ("hand_l", "hand_r"):
        side = "l" if region.endswith("_l") else "r"
        el, wr = _bone_seg(rig, f"lowerarm_{side}", f"hand_{side}")
        # Hand direction extends ~14 cm past wrist along forearm axis
        u_dir = (wr - el) / max(float(np.linalg.norm(wr - el)), 1e-6)
        tip = wr + u_dir * 0.14
        t, r, phi = _arm_coords(P, wr, tip)
        # Back of hand: upper/outer facing surface (t in 0.05..0.68)
        in_reg = (t >= 0.04) & (t <= 0.68) & (r < 0.060)
        # Keep mainly on dorsal/outer half (avoid palm interior)
        u = t * 18.0
        v = phi * 3.0
        script = np.abs(np.sin(u * 1.8 + np.cos(v * 2.0)) * np.cos(v * 2.2 - u * 0.9))
        ink = np.clip((0.32 - script) / 0.22, 0.0, 1.0) * 0.85
        # Soft radial vignette so it sits centered on the back of the hand
        edge = np.clip((0.68 - t) / 0.14, 0.0, 1.0) * np.clip((t - 0.04) / 0.10, 0.0, 1.0)
        alpha = np.where(in_reg, ink * edge, 0.0).astype(np.float32)

    elif region == "neck":
        n1, hd = _bone_seg(rig, "neck_01", "head")
        nz, hz = float(n1[2]), float(hd[2])
        # Front and sides of neck between n1 - 0.015 and hd - 0.01
        r_xy = np.hypot(P[..., 0], P[..., 1] - n1[1])
        z_t = (P[..., 2] - (nz - 0.01)) / max(hz - nz + 0.01, 1e-4)
        ang = np.arctan2(P[..., 1] - n1[1], P[..., 0])   # -pi/2 is front (-Y)
        front_side = np.sin(ang) < 0.35                  # front and sides, skip nape
        in_reg = (z_t >= 0.05) & (z_t <= 0.92) & (r_xy < 0.088) & front_side
        # Symmetrical ornamental neck wings / gothic collar motif
        ax = np.abs(P[..., 0])
        wing = np.sin(ax * 110.0 + z_t * 10.0) * np.cos(z_t * 14.0 - ax * 55.0)
        feather = np.abs(np.sin(ax * 160.0 - z_t * 18.0))
        ink = np.maximum(np.clip((0.30 - feather) / 0.20, 0.0, 1.0) * 0.85,
                         np.clip((wing + 0.15) * 0.55, 0.0, 0.65))
        fade = np.clip((0.92 - z_t) / 0.18, 0.0, 1.0) * np.clip((z_t - 0.05) / 0.15, 0.0, 1.0)
        alpha = np.where(in_reg, ink * fade, 0.0).astype(np.float32)

    elif region == "chest":
        sp3 = np.array(rig.data.bones["spine_03"].head_local[:], dtype=np.float64)
        n1 = np.array(rig.data.bones["neck_01"].head_local[:], dtype=np.float64)
        # Upper front chest between collarbones and mid-pec
        in_reg = (P[..., 1] < sp3[1] - 0.02) & (np.abs(P[..., 0]) < 0.13) & (P[..., 2] > sp3[2] + 0.02) & (P[..., 2] < n1[2] - 0.01)
        ax = np.abs(P[..., 0])
        zt = (P[..., 2] - (sp3[2] + 0.02)) / max(n1[2] - sp3[2] - 0.03, 1e-4)
        pat = np.abs(np.sin(ax * 95.0 + np.sin(zt * 12.0)) * np.cos(zt * 16.0))
        ink = np.clip((0.28 - pat) / 0.18, 0.0, 1.0) * 0.80
        fade = np.clip((0.13 - ax) / 0.03, 0.0, 1.0) * np.clip(np.sin(np.clip(zt, 0, 1) * math.pi), 0.0, 1.0)
        alpha = np.where(in_reg, ink * fade, 0.0).astype(np.float32)

    elif region == "face":
        hd = np.array(rig.data.bones["head"].head_local[:], dtype=np.float64)
        # Small cheek cross + brow marks (Baby Canon style) on front-right / front-left cheekbones
        x, y, z = P[..., 0], P[..., 1], P[..., 2]
        front = y < hd[1] - 0.05
        # Small cross under right eye (x ~ -0.036, z ~ hd[2] + 0.042)
        cx, cz = -0.038, hd[2] + 0.042
        bar_v = (np.abs(x - cx) < 0.0022) & (np.abs(z - cz) < 0.0095)
        bar_h = (np.abs(x - cx) < 0.0065) & (np.abs(z - (cz + 0.0025)) < 0.0020)
        # Small brow accent above right brow (x ~ -0.035, z ~ hd[2] + 0.088)
        brow = (np.abs(x - (-0.034)) < 0.010) & (np.abs(z - (hd[2] + 0.088)) < 0.0022)
        alpha = np.where(front & (bar_v | bar_h | brow), 0.85, 0.0).astype(np.float32)

    return alpha


def _project_png_mask(spec, P, N):
    """Project a transparent PNG decal onto the 3D surface using wd_print.py's view/center_m/size_m."""
    import numpy as np
    from PIL import Image
    from scipy.ndimage import map_coordinates

    img = Image.open(ROOT / spec["image"]).convert("RGBA")
    arr = np.asarray(img, dtype=np.float32) / 255.0
    ih, iw = arr.shape[:2]

    axis, facing, flip = VIEWS[spec["view"]]
    mid_u, mid_z = spec["center_m"]
    width, height = spec["size_m"]
    horiz = P[..., 0] * flip if axis == 0 else P[..., 1] * flip
    u = (horiz - (mid_u - width * 0.5)) / width
    v = 1.0 - (P[..., 2] - (mid_z - height * 0.5)) / height
    facing_dot = N[..., 1] * facing if axis == 0 else N[..., 0] * facing
    inside = (u >= 0.0) & (u <= 1.0) & (v >= 0.0) & (v <= 1.0) & (facing_dot > 0.15)

    coords = [np.clip(v, 0, 1) * (ih - 1), np.clip(u, 0, 1) * (iw - 1)]
    sampled = np.stack([map_coordinates(arr[..., c], coords, order=1, mode="constant", cval=0.0) for c in range(4)], axis=-1)
    sampled[..., 3] = np.where(inside, sampled[..., 3], 0.0)
    return sampled


def main():
    import bpy
    import numpy as np

    garment_tools = ROOT / "art/source/hood-hero/protagonist-mc/likeness-v1/pipeline"
    sys.path.insert(0, str(garment_tools))
    import garment_tex

    in_blend, config_p, out_blend = map(Path, sys.argv[sys.argv.index("--") + 1:][:3])
    C = json.loads(config_p.read_text())
    CID = C["id"]
    tattoos = C.get("tattoos") or []
    if not tattoos:
        bpy.ops.wm.open_mainfile(filepath=str(in_blend))
        bpy.ops.wm.save_as_mainfile(filepath=str(out_blend), compress=True)
        print("TATTOOS", json.dumps({"applied": 0}))
        return

    bpy.ops.wm.open_mainfile(filepath=str(in_blend))
    rig = bpy.data.objects["GameRig"]
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()

    tex_dir = config_p.parent / "work" / "textures"
    tex_dir.mkdir(parents=True, exist_ok=True)

    # Group specs by target ("body" or "head")
    by_target = {}
    for idx, spec in enumerate(tattoos):
        by_target.setdefault(spec.get("target", "body"), []).append((idx, spec))

    report = {"applied": 0, "targets": {}}
    for target, specs in by_target.items():
        if target == "body":
            obj = bpy.data.objects["BodyGame"]
            mat = obj.data.materials[0] if obj.data.materials else None
            if mat is None:
                mat = bpy.data.materials.new(f"{CID}_Skin")
                mat.use_nodes = True
                obj.data.materials.append(mat)
            mat = mat.copy(); mat.name = f"{CID}_SkinTattoo"
            obj.data.materials[0] = mat
        else:
            head_objs = [o for o in bpy.data.objects if o.type == "MESH" and o.name.endswith("_Head")]
            if not head_objs:
                raise ValueError("head tattoo requested, but no *_Head mesh found")
            obj = head_objs[0]
            # Find HeadSkin material slot
            skin_mi = next((i for i, m in enumerate(obj.data.materials) if m and "Skin" in m.name), 0)
            mat = obj.data.materials[skin_mi].copy()
            mat.name = f"{obj.data.materials[skin_mi].name}_Tattoo"
            obj.data.materials[skin_mi] = mat

        nt = mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        bc_in = bsdf.inputs["Base Color"]
        size = 1024

        if bc_in.links and bc_in.links[0].from_node.type == "TEX_IMAGE":
            tex_node = bc_in.links[0].from_node
            img = tex_node.image.copy()
            if max(img.size) != size:
                img.scale(size, size)
            px = np.empty(size * size * 4, np.float32)
            img.pixels.foreach_get(px)
            rgba_srgb = px.reshape(size, size, 4)
            rgb_lin = _srgb_to_lin(rgba_srgb[..., :3])
        else:
            # Flat skin colour (e.g. BodyGame's <id>_Skin material) -> promote to 1024x1024 texture
            base_col = np.array(bc_in.default_value[:3], dtype=np.float32)  # already linear in Blender
            rgb_lin = np.broadcast_to(base_col, (size, size, 3)).copy()
            rgba_srgb = np.ones((size, size, 4), dtype=np.float32)
            tex_node = nt.nodes.new("ShaderNodeTexImage")
            nt.links.new(tex_node.outputs["Color"], bc_in)
            img = bpy.data.images.new(f"{CID}_{target}_skin_tattoo", size, size, alpha=False)

        raster = garment_tex.raster(obj, size)
        P, N, mask = raster["P"], raster["N"], raster["mask"]
        applied_here = []

        for idx, spec in specs:
            opacity = float(spec.get("opacity", 0.72))
            ink_lin = _hex_lin(spec.get("ink", "#161e24"))
            if "image" in spec:
                proj = _project_png_mask(spec, P, N)
                a = np.where(mask, proj[..., 3] * opacity, 0.0)[..., None]
                src_lin = _srgb_to_lin(proj[..., :3])
                rgb_lin = rgb_lin * (1.0 - a) + src_lin * a
                px_hit = int((a > 0.02).sum())
            else:
                a_map = _procedural_mask(spec["style"], spec["region"], P, N, rig)
                a = np.where(mask, a_map * opacity, 0.0)[..., None]
                rgb_lin = rgb_lin * (1.0 - a) + ink_lin * a
                px_hit = int((a > 0.02).sum())
            if px_hit == 0:
                raise ValueError(f"tattoo[{idx}] ({spec}) painted 0 pixels on {target}")
            applied_here.append({"index": idx, "pixels": px_hit, "region": spec.get("region", spec.get("view"))})
            report["applied"] += 1

        rgba_srgb[..., :3] = _lin_to_srgb(rgb_lin)
        rgba_srgb[..., 3] = 1.0
        img.pixels.foreach_set(rgba_srgb.ravel())
        out_png = tex_dir / f"{CID}_{target}_tattoo.png"
        img.filepath_raw = str(out_png)
        img.file_format = "PNG"
        img.save()
        img.pack()
        tex_node.image = img
        report["targets"][target] = applied_here

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(out_blend), compress=True)
    print("TATTOOS", json.dumps(report))


if __name__ == "__main__":
    main()
