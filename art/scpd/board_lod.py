"""The board instances exactly one primitive and forces front-side rendering.
Reduce the patrol SUV to its exterior and bake the finishes into one atlas."""

from io import BytesIO
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image, ImageDraw

from coachwork import OUT, accessory, export, lens, materials, metric, olive, parts, tread, trim


def flank_uv(points, left):
    """Allocate one albedo strip to each side. Keep type upright on both."""
    x, y, _ = points.T
    u = 256 + (x - 344) * (0.83 if left else -0.83)
    return np.stack([u, (136 if left else 296) + (y - 100)], axis=1)


def bake_flanks(atlas, ink):
    # Bake the two thin pinstripes and decals onto the actual panel UVs.
    # Otherwise simplification can merge a stripe into its fender.
    for (part, material), chunks in parts.items():
        if not part.endswith((" L", " R")) or material not in ("Gold leaf", "Unit", "Reflective tape"):
            continue
        for xyz, _, uv, _ in chunks:
            points = flank_uv(xyz, part.endswith(" L"))
            if material == "Reflective tape":
                a, b = np.split(points, 2)
                ImageDraw.Draw(atlas).polygon([tuple(q) for q in np.vstack([a, b[::-1]])], fill="#ffca58")
            else:
                crop = np.round(np.hstack([uv.min(0), uv.max(0)]) * [1024, 512, 1024, 512]).astype(int)
                start = np.round(points.min(0)).astype(int)
                size = np.maximum(1, np.round(points.max(0)).astype(int) - start)
                atlas.alpha_composite(
                    ink.crop(tuple(crop)).resize(tuple(size), Image.Resampling.LANCZOS), tuple(start)
                )


def board_vehicle(ink):
    atlas = Image.new("RGBA", (512, 512), "#535530")
    atlas.paste(ink.resize((512, 128), Image.Resampling.LANCZOS))
    bake_flanks(atlas, ink)
    pen = ImageDraw.Draw(atlas)
    palette = {}
    samples = {olive: "#535530", trim: "#343535", tread: "#191a1b"}
    for i, (name, m) in enumerate(materials.items()):
        x, y = i % 16 * 32, i // 16 * 32 + 448
        rgb = m["pbrMetallicRoughness"]["baseColorFactor"][:3]
        pen.rectangle(
            (x, y, x + 31, y + 31), fill=samples.get(name, tuple(round(v ** (1 / 2.2) * 255) for v in rgb))
        )
        palette[name] = ((x + 16) / 512, (y + 16) / 512)
    buf = BytesIO()
    atlas.save(buf, "PNG", optimize=True)
    skin = []
    for (part, material), chunks in parts.items():
        if (
            material == lens
            or part == accessory
            or any(
                k in part
                for k in (
                    "suspension",
                    "seat",
                    "Door cards",
                    "Firewall",
                    "Cargo floor",
                    "Prisoner",
                    "Dashboard",
                    "Radiator",
                    "Powertrain",
                    "Concealed",
                    "Cowl",
                )
            )
        ):
            continue
        for xyz, tri, uv, shade in chunks:
            # The lofted panel on the right and its reflection have opposite winding.
            # Orient the sheet on each side toward the exterior for board culling.
            p = metric(xyz)
            a, b, c = p[tri].transpose(1, 0, 2)
            normal = np.cross(b - a, c - a)
            centre = p.mean(0) - [0, 0.94, 0]
            if "wheel " in part or "door" in part or "wing" in part or "Quarter" in part:
                centre[:2] = 0
            elif part in ("Hood", "Roof panel", "Rear spoiler"):
                centre = np.array([0, 1, 0])
            elif "bumper" in part or "grille" in part or "intake" in part or "lamp" in part or "Liftgate" in part:
                centre[1:] = 0
            if normal.sum(0) @ centre < 0 and not (" wheel " in part and "housing" not in part):
                tri = tri[:, ::-1]
            if part == "Liftgate lettering":
                coords = uv * [1, 0.25]
                xyz = xyz + [1.8, 0, 0]
            elif material in ("Gold leaf", "Unit", "Reflective tape"):
                continue
            elif material == olive and part.endswith((" L", " R")) and xyz[:, 1].min() > 110:
                coords = flank_uv(xyz, part.endswith(" L")) / 512
            else:
                coords = np.broadcast_to(palette[material], (len(p), 2))
            if " wheel " in part and "housing" not in part:
                # Orient the sidewall toward the outside of the axle, and
                # the circumferential tread outward on the radial section.
                radial = (a + b + c) / 3 - p.mean(0)
                radial[:, 2] = np.sign(p[:, 2].mean()) * 0.44
                if np.sum(normal * radial) < 0:
                    tri = tri[:, ::-1]
            skin.append((xyz, tri, coords, shade))
            if part == "Push bumper":
                skin.append((xyz, tri[:, ::-1], coords, shade))
    name = "SCPD 214"
    paint = dict(
        name=name,
        alphaMode="MASK",
        alphaCutoff=0.38,
        pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0.22, roughnessFactor=0.39),
    )
    with TemporaryDirectory() as folder:
        raw = Path(folder) / "skin.glb"
        export(raw, source={(name, name): skin}, paints={name: paint}, pictures=[(buf.getvalue(), "image/png")])
        run(
            [
                "gltfpack",
                "-i",
                str(raw),
                "-o",
                str(OUT / "police-cruiser.glb"),
                "-c",
                "-si",
                "0.12",
                "-se",
                "0.006",
                "-sv",
                "-v",
            ],
            check=True,
        )
