"""Build all three paisley bandana wear modes on body-male-v1:
  - bandana-face-v1   (WD_Bandana_Face):   folded triangle over nose/mouth, knotted behind neck
  - bandana-waist-v1  (WD_Bandana_Waist):  folded triangle hanging from front-right waistband
  - bandana-pocket-v1 (WD_Bandana_Pocket): folded triangle hanging from back-right pocket

All three share a procedural high-contrast yellow paisley cotton texture (1024x1024)
that tints cleanly via wd_fit.py into any faction colour (yellow, royal blue, black, red).

Usage:
  blender --background --python build_bandanas.py -- <out_root>
"""
import bpy, bmesh, sys, os, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
if not os.path.exists(os.path.join(ROOT, "art/source/hood-hero/body-male-v1/approved/body_male_v1_game.blend")):
    ROOT = "/home/antigravity/kalikeefbiz/Hood-Hero-Lab"
BODY_BLEND = os.path.join(ROOT, "art/source/hood-hero/body-male-v1/approved/body_male_v1_game.blend")
OUT_ROOT = sys.argv[sys.argv.index("--") + 1]


def make_paisley_textures(tex_dir):
    """Generate 1024x1024 yellow paisley cotton baseColor + subtle woven normal map."""
    os.makedirs(tex_dir, exist_ok=True)
    W = 1024
    # Base mustard-gold cotton (sRGB #e2a416)
    img = Image.new("RGB", (W, W), (226, 164, 22))
    draw = ImageDraw.Draw(img)

    # Ornamental paisley border frame (classic bandana double-border scrollwork)
    ink = (28, 22, 12)
    cream = (248, 240, 210)
    dark_gold = (176, 118, 12)

    for pad, col, w in [(18, ink, 10), (34, cream, 6), (48, ink, 6), (86, ink, 8), (102, cream, 5), (114, ink, 4)]:
        draw.rectangle([pad, pad, W - pad, W - pad], outline=col, width=w)

    # Border scallops & dots between pad=48 and pad=86
    for i in range(60, W - 60, 28):
        for y in (67, W - 67):
            draw.ellipse([i - 9, y - 9, i + 9, y + 9], fill=cream, outline=ink, width=3)
            draw.ellipse([i - 3, y - 3, i + 3, y + 3], fill=ink)
        for x in (67, W - 67):
            draw.ellipse([x - 9, i - 9, x + 9, i + 9], fill=cream, outline=ink, width=3)
            draw.ellipse([x - 3, i - 3, x + 3, i + 3], fill=ink)

    def draw_paisley(cx, cy, scale, angle_deg):
        """Draw a crisp stylized paisley teardrop motif."""
        ang = math.radians(angle_deg)
        ca, sa = math.cos(ang), math.sin(ang)

        def rot(px, py):
            return (cx + (px * ca - py * sa) * scale, cy + (px * sa + py * ca) * scale)

        # Outer teardrop silhouette
        pts = []
        for k in range(36):
            t = 2 * math.pi * k / 36
            # Teardrop curve with curled tip
            r_x = 0.55 * math.sin(t) * (1.0 - 0.35 * math.cos(t))
            r_y = -0.85 * math.cos(t)
            if r_y < -0.2:
                r_x += 0.28 * ((-0.2 - r_y) ** 1.6)
            pts.append(rot(r_x, r_y))
        draw.polygon(pts, fill=cream, outline=ink)
        # Bold ink outline
        draw.line(pts + [pts[0]], fill=ink, width=max(2, int(scale * 0.08)))

        # Inner dark gold teardrop
        pts_in = []
        for k in range(32):
            t = 2 * math.pi * k / 32
            r_x = 0.34 * math.sin(t) * (1.0 - 0.30 * math.cos(t))
            r_y = -0.52 * math.cos(t) + 0.08
            pts_in.append(rot(r_x, r_y))
        draw.polygon(pts_in, fill=dark_gold, outline=ink)
        draw.line(pts_in + [pts_in[0]], fill=ink, width=max(2, int(scale * 0.05)))

        # Center floral dot
        c0 = rot(0.0, 0.14)
        rr = max(3, int(scale * 0.16))
        draw.ellipse([c0[0] - rr, c0[1] - rr, c0[0] + rr, c0[1] + rr], fill=cream, outline=ink, width=2)
        rr2 = max(2, int(scale * 0.07))
        draw.ellipse([c0[0] - rr2, c0[1] - rr2, c0[0] + rr2, c0[1] + rr2], fill=ink)

    # Interior paisley grid + corner flourishes
    rng = np.random.default_rng(42)
    grid = [
        (230, 230, 72, 35), (512, 220, 68, 180), (794, 230, 72, -35),
        (220, 512, 68, 90), (512, 512, 92, 0),   (804, 512, 68, -90),
        (230, 794, 72, 145),(512, 804, 68, 0),   (794, 794, 72, -145),
        (370, 370, 52, -45),(654, 370, 52, 45),
        (370, 654, 52, -135),(654, 654, 52, 135),
    ]
    for cx, cy, sc, ang in grid:
        draw_paisley(cx, cy, sc, ang)

    # Fine floral dots between paisleys
    for _ in range(90):
        px = int(rng.integers(140, W - 140))
        py = int(rng.integers(140, W - 140))
        r = int(rng.integers(4, 9))
        draw.ellipse([px - r, py - r, px + r, py + r], fill=cream, outline=ink, width=2)

    # Subtle woven cotton grain
    arr = np.array(img, dtype=np.float32)
    yy, xx = np.mgrid[0:W, 0:W]
    weave = 0.5 * np.sin(xx * 2 * math.pi / 4.0) + 0.5 * np.sin(yy * 2 * math.pi / 4.0)
    arr = np.clip(arr + weave[:, :, None] * 6.0, 0, 255).astype(np.uint8)
    bc_path = os.path.join(tex_dir, "bandana_paisley_basecolor.png")
    Image.fromarray(arr).save(bc_path)

    # Subtle woven normal map (tangent space, +Z = 255)
    nx = (0.5 + 0.08 * np.cos(xx * 2 * math.pi / 4.0)) * 255.0
    ny = (0.5 + 0.08 * np.cos(yy * 2 * math.pi / 4.0)) * 255.0
    nz = np.full((W, W), 250.0)
    nrm = np.stack([nx, ny, nz], axis=-1).clip(0, 255).astype(np.uint8)
    nrm_path = os.path.join(tex_dir, "bandana_paisley_normal.png")
    Image.fromarray(nrm).save(nrm_path)
    return bc_path, nrm_path


def make_bandana_material(name, bc_path, nrm_path):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.86
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25

    tc = nt.nodes.new("ShaderNodeTexImage")
    im_c = bpy.data.images.load(bc_path); im_c.pack()
    tc.image = im_c
    nt.links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])

    tn = nt.nodes.new("ShaderNodeTexImage")
    im_n = bpy.data.images.load(nrm_path); im_n.colorspace_settings.name = "Non-Color"; im_n.pack()
    tn.image = im_n
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 0.45
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_grid_mesh(name, verts_2d, uvs_2d, wrap_u=False, thickness=0.0025):
    """Build a smooth solidified quad-grid cloth mesh from a (nu, nv, 3) vertex array."""
    nu, nv, _ = verts_2d.shape
    bm = bmesh.new()
    grid = [[bm.verts.new(Vector(verts_2d[i, j])) for j in range(nv)] for i in range(nu)]
    uv_layer = bm.loops.layers.uv.new("UVMap")
    u_lim = nu if wrap_u else nu - 1
    for i in range(u_lim):
        i2 = (i + 1) % nu
        for j in range(nv - 1):
            f = bm.faces.new((grid[i][j], grid[i2][j], grid[i2][j + 1], grid[i][j + 1]))
            uvs = (uvs_2d[i, j], uvs_2d[i2, j], uvs_2d[i2, j + 1], uvs_2d[i, j + 1])
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = (float(uv[0]), float(uv[1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    for p in obj.data.polygons: p.use_smooth = True
    bpy.context.view_layer.objects.active = obj; obj.select_set(True)
    if thickness > 0:
        sol = obj.modifiers.new("sol", "SOLIDIFY")
        sol.thickness = thickness
        sol.offset = 0.0
        sol.use_even_offset = True
        bpy.ops.object.modifier_apply(modifier="sol")
    return obj


def transfer_weights_from_body(obj, body, rig):
    """Transfer bone weights from BodyGame using nearest-surface projection, max 4 normalized."""
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj; obj.select_set(True)
    dt = obj.modifiers.new("wt", "DATA_TRANSFER")
    dt.object = body
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    bpy.ops.object.datalayout_transfer(modifier="wt")
    bpy.ops.object.modifier_apply(modifier="wt")
    bpy.ops.object.vertex_group_limit_total(limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    arm = obj.modifiers.new("Armature", "ARMATURE")
    arm.object = rig
    obj.parent = rig


def _smooth_circular_radius(R_raw, min_clear, u_passes=8, v_passes=3):
    """Smooth a (nu, nv) radius grid circularly along u and linearly along v while preserving >= R_raw + min_clear."""
    R = R_raw + min_clear
    for _ in range(u_passes):
        R_sm = 0.25 * np.roll(R, -1, axis=0) + 0.50 * R + 0.25 * np.roll(R, 1, axis=0)
        R = np.maximum(R_raw + min_clear, R_sm)
    for _ in range(v_passes):
        R_sm = R.copy()
        R_sm[:, 1:-1] = 0.25 * R[:, :-2] + 0.50 * R[:, 1:-1] + 0.25 * R[:, 2:]
        R = np.maximum(R_raw + min_clear, R_sm)
    return R


def build_face_bandana(body, rig, mat):
    """Triangular paisley bandana over nose/mouth/chin, ending at top of sternum, smooth knot at occiput."""
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(body, dg)
    bn = rig.data.bones
    hz = bn["head"].head_local.z
    nz = bn["neck_01"].head_local.z
    V = np.array([v.co[:] for v in body.data.vertices])
    nk = V[(V[:, 2] > nz) & (V[:, 2] < hz + 0.04) & (np.abs(V[:, 0]) < 0.09)]
    cy = float(0.5 * (nk[:, 1].min() + nk[:, 1].max()))

    nu, nv = 48, 18
    R_raw = np.zeros((nu, nv), np.float64)
    Z_grid = np.zeros((nu, nv), np.float64)
    TH = np.zeros(nu, np.float64)
    FRONT = np.zeros(nu, np.float64)
    BACK = np.zeros(nu, np.float64)
    uvs = np.zeros((nu, nv, 2), np.float64)

    for i in range(nu):
        u = i / nu
        theta = 0.5 * math.pi + u * 2.0 * math.pi    # u=0.5 -> front (-Y), seam hidden at back (+Y)
        TH[i] = theta
        front_fac = max(0.0, -math.sin(theta))
        back_fac = max(0.0, math.sin(theta))
        FRONT[i] = front_fac
        BACK[i] = back_fac
        # Upper edge: sits cleanly across nose bridge below the eyes (hz + 0.026), slopes gently to occiput (hz + 0.018)
        z_top = (hz + 0.018) + 0.008 * (front_fac ** 1.2)
        # Lower edge: shortened triangular point ending at upper throat / top of sternum (hz - 0.082), narrow tie at occiput (hz - 0.004)
        z_bot = (hz - 0.004) - 0.078 * (front_fac ** 1.55)
        dx, dy = math.cos(theta), math.sin(theta)
        for j in range(nv):
            v = j / (nv - 1)
            z = z_bot + v * (z_top - z_bot)
            Z_grid[i, j] = z
            origin = Vector((0.0, cy, z))
            direction = Vector((dx, dy, 0.0))
            hit, _, _, _ = bvh.ray_cast(origin + direction * 0.25, -direction, 0.25)
            r = math.hypot(hit.x, hit.y - cy) if hit is not None else 0.075
            # Cap sudden ear-tip spikes on the sides so the band wraps smoothly over the cheek/jawline
            if front_fac < 0.35 and back_fac < 0.35:
                r = min(r, 0.088)
            if front_fac > 0.35 and v < 0.65:
                r = max(r, 0.108 * front_fac + 0.068 * (1.0 - front_fac))
            R_raw[i, j] = r
            uvs[i, j] = (0.08 + 0.84 * u, 0.08 + 0.84 * v)

    # Smooth circularly so ear transitions and back knot are 100% shard-free
    R_smooth = _smooth_circular_radius(R_raw, min_clear=0.009, u_passes=10, v_passes=4)
    verts = np.zeros((nu, nv, 3), np.float64)
    for i in range(nu):
        dx, dy = math.cos(TH[i]), math.sin(TH[i])
        for j in range(nv):
            v = j / (nv - 1)
            fold = 0.0018 * math.sin(v * 4.0 * math.pi) * (0.2 + 0.8 * FRONT[i])
            # Smooth rounded knot cushion at back (C2 cosine bell, no sharp edges)
            knot = 0.007 * (BACK[i] ** 6) * math.sin(v * math.pi)
            r_final = R_smooth[i, j] + fold + knot
            verts[i, j] = (dx * r_final, cy + dy * r_final, Z_grid[i, j])

    obj = make_grid_mesh("WD_Bandana_Face", verts, uvs, wrap_u=True, thickness=0.0025)
    obj.data.materials.append(mat)
    vg_h = obj.vertex_groups.new(name="head")
    for vert in obj.data.vertices:
        vg_h.add([vert.index], 1.0, "REPLACE")
    bpy.context.view_layer.objects.active = obj; obj.select_set(True)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    arm = obj.modifiers.new("Armature", "ARMATURE"); arm.object = rig
    obj.parent = rig
    return obj


def build_head_bandana(body, rig, mat):
    """Folded paisley headband around forehead & temples above the ears, smoothly knotted at back (Quanny)."""
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(body, dg)
    bn = rig.data.bones
    hz = bn["head"].head_local.z
    V = np.array([v.co[:] for v in body.data.vertices])
    hd = V[(V[:, 2] > hz + 0.04) & (V[:, 2] < hz + 0.15) & (np.abs(V[:, 0]) < 0.12)]
    cy = float(0.5 * (hd[:, 1].min() + hd[:, 1].max()))

    nu, nv = 48, 12
    R_raw = np.zeros((nu, nv), np.float64)
    Z_grid = np.zeros((nu, nv), np.float64)
    TH = np.zeros(nu, np.float64)
    BACK = np.zeros(nu, np.float64)
    uvs = np.zeros((nu, nv, 2), np.float64)

    for i in range(nu):
        u = i / nu
        theta = 0.5 * math.pi + u * 2.0 * math.pi    # u=0.5 -> forehead (-Y), seam hidden at back knot (+Y)
        TH[i] = theta
        front_fac = max(0.0, -math.sin(theta))
        back_fac = max(0.0, math.sin(theta))
        BACK[i] = back_fac
        # Sits cleanly across forehead above brows (hz + 0.088..0.130), sloping slightly down at back occiput (hz + 0.058..0.094)
        z_bot = (hz + 0.062) + 0.026 * front_fac - 0.008 * back_fac
        z_top = z_bot + 0.044 - 0.008 * back_fac
        dx, dy = math.cos(theta), math.sin(theta)
        for j in range(nv):
            v = j / (nv - 1)
            z = z_bot + v * (z_top - z_bot)
            Z_grid[i, j] = z
            origin = Vector((0.0, cy, z))
            direction = Vector((dx, dy, 0.0))
            hit, _, _, _ = bvh.ray_cast(origin + direction * 0.25, -direction, 0.25)
            r = math.hypot(hit.x, hit.y - cy) if hit is not None else 0.095
            R_raw[i, j] = r
            uvs[i, j] = (0.08 + 0.84 * u, 0.15 + 0.70 * v)

    R_smooth = _smooth_circular_radius(R_raw, min_clear=0.008, u_passes=10, v_passes=3)
    verts = np.zeros((nu, nv, 3), np.float64)
    for i in range(nu):
        dx, dy = math.cos(TH[i]), math.sin(TH[i])
        for j in range(nv):
            v = j / (nv - 1)
            # Subtle folded headband ridge + smooth rounded knot at back
            fold = 0.0014 * math.sin(v * 3.0 * math.pi)
            knot = 0.008 * (BACK[i] ** 6) * math.sin(v * math.pi)
            r_final = R_smooth[i, j] + fold + knot
            verts[i, j] = (dx * r_final, cy + dy * r_final, Z_grid[i, j])

    obj = make_grid_mesh("WD_Bandana_Head", verts, uvs, wrap_u=True, thickness=0.0025)
    obj.data.materials.append(mat)
    vg_h = obj.vertex_groups.new(name="head")
    for vert in obj.data.vertices:
        vg_h.add([vert.index], 1.0, "REPLACE")
    bpy.context.view_layer.objects.active = obj; obj.select_set(True)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    arm = obj.modifiers.new("Armature", "ARMATURE"); arm.object = rig
    obj.parent = rig
    return obj


def build_hanging_bandana(body, rig, mat, name, side="waist"):
    """Build a folded triangular bandana hanging from either front-right waist or back-right pocket."""
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(body, dg)
    bn = rig.data.bones
    pelvis_z = bn["pelvis"].head_local.z
    thigh_r = bn["thigh_r"].head_local

    nu, nv = 18, 28
    verts = np.zeros((nu, nv, 3), np.float64)
    uvs = np.zeros((nu, nv, 2), np.float64)

    if side == "waist":
        # Front-right hip waistband (Joker reference): hangs from z=pelvis_z+0.015 down ~30 cm
        z_top = pelvis_z + 0.012
        z_bot = pelvis_z - 0.295
        x_center = thigh_r.x - 0.025     # slightly outer front-right hip (negative X is right in +Y-back/-Y-front)
        theta_c = -0.62 * math.pi        # front-right angle around right thigh axis
        base_half_w = 0.055
        out_clear = 0.026                # clears cargo pants / jeans cleanly
    else:
        # Back-right pocket (Lil Deuce / Quanny): hangs from z=pelvis_z-0.05 down ~27 cm
        z_top = pelvis_z - 0.050
        z_bot = pelvis_z - 0.320
        x_center = thigh_r.x - 0.015
        theta_c = 0.56 * math.pi         # back-right angle
        base_half_w = 0.052
        out_clear = 0.028

    for j in range(nv):
        v = j / (nv - 1)                 # 0 at bottom tip, 1 at top tuck
        z = z_bot + v * (z_top - z_bot)
        # Width profile: narrow tuck at top, wide mid-panel, sharp triangular tip at bottom
        if v < 0.72:
            half_w = base_half_w * (0.06 + 0.94 * (v / 0.72) ** 0.85)
        else:
            half_w = base_half_w * (1.0 - 0.38 * ((v - 0.72) / 0.28))
        for i in range(nu):
            u = i / (nu - 1)             # 0..1 across width
            s = (u - 0.5) * 2.0          # -1..1
            ang = theta_c + s * (half_w / 0.115)
            dx, dy = math.cos(ang), math.sin(ang)
            origin = Vector((x_center * 0.5, 0.0, z))
            hit, _, _, _ = bvh.ray_cast(origin + Vector((dx, dy, 0.0)) * 0.35, -Vector((dx, dy, 0.0)), 0.35)
            if hit is not None:
                p_surf = hit
            else:
                p_surf = origin + Vector((dx, dy, 0.0)) * 0.12
            # Natural hanging cloth folds (vertical pleats + slight flare at bottom tip)
            pleat = 0.004 * math.sin(u * 3.0 * math.pi) * (1.0 - 0.5 * v)
            flare = 0.008 * (1.0 - v) ** 1.4
            p = p_surf + Vector((dx, dy, 0.0)) * (out_clear + pleat + flare)
            verts[i, j] = (p.x, p.y, z)
            uvs[i, j] = (0.08 + 0.84 * u, 0.08 + 0.84 * v)

    obj = make_grid_mesh(name, verts, uvs, wrap_u=False, thickness=0.0028)
    obj.data.materials.append(mat)
    transfer_weights_from_body(obj, body, rig)
    return obj


def save_single(mode_id, obj_name, build_fn):
    bpy.ops.wm.open_mainfile(filepath=BODY_BLEND)
    body = bpy.data.objects["BodyGame"]
    rig = bpy.data.objects["GameRig"]
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()

    out_dir = os.path.join(OUT_ROOT, mode_id)
    os.makedirs(out_dir, exist_ok=True)
    bc_path, nrm_path = make_paisley_textures(os.path.join(out_dir, "_tex"))
    mat = make_bandana_material(f"WD_{mode_id}_Paisley", bc_path, nrm_path)
    obj = build_fn(body, rig, mat)
    assert obj.name == obj_name

    # Remove temp textures from disk now that they are packed
    for p in (bc_path, nrm_path):
        if os.path.exists(p): os.remove(p)
    try: os.rmdir(os.path.join(out_dir, "_tex"))
    except OSError: pass

    out_blend = os.path.join(out_dir, f"{mode_id}_src.blend")
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend, compress=True)
    print(f"BUILT {mode_id}: {obj.name}, tris={sum(len(p.vertices)-2 for p in obj.data.polygons)} -> {out_blend}")


save_single("bandana-face-v1", "WD_Bandana_Face", build_face_bandana)
save_single("bandana-head-v1", "WD_Bandana_Head", build_head_bandana)
save_single("bandana-waist-v1", "WD_Bandana_Waist", lambda b, r, m: build_hanging_bandana(b, r, m, "WD_Bandana_Waist", "waist"))
save_single("bandana-pocket-v1", "WD_Bandana_Pocket", lambda b, r, m: build_hanging_bandana(b, r, m, "WD_Bandana_Pocket", "pocket"))
