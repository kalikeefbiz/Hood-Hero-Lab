"""Bake transparent PNG graphics into wardrobe base-color atlases.

Usage: python wd_print.py -- dressed.blend character.json printed.blend
Placement is measured on each catalogue garment's source geometry. The baked UVs
then follow the fitted garment through decimation and animation.
"""
from pathlib import Path
from io import BytesIO
import json
import math
import sys

ROOT = Path(__file__).resolve().parents[3]
VIEWS = {"front": (0, -1, 1), "back": (0, 1, -1),
         "left": (1, 1, 1), "right": (1, -1, -1)}


def validate_prints(prints, prefix):
    errors = []
    if not isinstance(prints, list) or not prints:
        return [f"{prefix}: prints must be a nonempty list"]
    for index, spec in enumerate(prints):
        label = f"{prefix} print {index + 1}"
        required = {"image", "view", "center_m", "size_m"}
        if not isinstance(spec, dict) or spec.keys() != required:
            errors.append(f"{label}: expected exactly {', '.join(sorted(required))}")
            continue
        name = spec["image"]
        if not isinstance(name, str):
            errors.append(f"{label}: image must be a repository-relative PNG path")
        else:
            image = (ROOT / name).resolve()
            if Path(name).is_absolute() or not image.is_relative_to(ROOT) or image.suffix.lower() != ".png" or not image.is_file():
                errors.append(f"{label}: image {name!r} must be an existing repository-relative PNG")
        if not isinstance(spec["view"], str) or spec["view"] not in VIEWS:
            errors.append(f"{label}: view must be front, back, left or right")
        for field in ("center_m", "size_m"):
            pair = spec[field]
            if (not isinstance(pair, list) or len(pair) != 2
                    or any(type(value) not in (int, float) or not math.isfinite(value) for value in pair)):
                errors.append(f"{label}: {field} must be a pair of finite numbers")
            elif field == "size_m" and min(pair) <= 0:
                errors.append(f"{label}: size_m must be positive")
    return errors


def main():
    import bpy
    import numpy as np
    from PIL import Image
    from scipy.ndimage import map_coordinates

    garment_tools = ROOT / "art/source/hood-hero/protagonist-mc/likeness-v1/pipeline"
    sys.path.insert(0, str(garment_tools))
    import garment_tex

    dressed, config, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
    character = json.loads(config.read_text())
    wardrobe = ROOT / "art/wardrobe"
    catalog = json.loads((wardrobe / "catalog.json").read_text())["garments"]
    bpy.ops.wm.open_mainfile(filepath=str(dressed))
    report = {}

    for outfit_index, outfit in enumerate(character["outfit"]):
        prints = outfit.get("prints")
        if not prints:
            continue
        garment = outfit["garment"]
        names = catalog[garment]["objects"]
        source_path = wardrobe / garment / f"{garment}.blend"
        with bpy.data.libraries.load(str(source_path)) as (source, loaded):
            loaded.objects = list(names)

        fitted_by_source = {obj["print_source_object"]: obj for obj in bpy.context.scene.objects
                            if obj.get("print_outfit_entry") == outfit_index}
        applied = np.zeros(len(prints), dtype=int)
        for name, source in zip(names, loaded.objects):
            fitted = fitted_by_source[name]
            if len(source.data.materials) != 1 or len(fitted.data.materials) != 1:
                raise ValueError(f"{garment}: garment prints require a single base-color atlas")

            material = fitted.data.materials[0].copy()
            shader = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
            color_link = shader.inputs["Base Color"].links
            if not color_link or color_link[0].from_node.type != "TEX_IMAGE":
                raise ValueError(f"{garment}: garment prints require a base-color image")
            target_node = color_link[0].from_node
            base = target_node.image.copy()
            size = min(1024, max(base.size))
            base.scale(size, size)
            rgba = np.empty(size * size * 4, np.float32)
            base.pixels.foreach_get(rgba)
            rgba = rgba.reshape(size, size, 4)
            raster = garment_tex.raster(source, size)
            x, y, z = np.moveaxis(raster["P"], -1, 0)

            for index, spec in enumerate(prints):
                axis, facing, flip = VIEWS[spec["view"]]
                mid_u, mid_z = spec["center_m"]
                width, height = spec["size_m"]
                u = ((x if axis == 0 else y) * flip - mid_u) / width + 0.5
                v = (z - mid_z) / height + 0.5
                normal_axis = 1 - axis
                front = raster["mask"] & (raster["N"][..., normal_axis] * facing > 0.30)
                pixels = front & (u >= 0) & (u <= 1) & (v >= 0) & (v <= 1)
                with Image.open(ROOT / spec["image"]) as png:
                    graphic = np.asarray(png.convert("RGBA"), dtype=np.float32) / 255
                # Interpolate premultiplied samples so transparent edge RGB cannot bleed into ink.
                graphic[..., :3] *= graphic[..., 3:4]
                coordinates = [(1 - v[pixels]) * (graphic.shape[0] - 1),
                               u[pixels] * (graphic.shape[1] - 1)]
                ink = np.column_stack([map_coordinates(graphic[..., c], coordinates, order=1)
                                       for c in range(4)])
                opacity = ink[:, 3:4]
                cloth = rgba[pixels, :3]
                relief = 0.78 + 0.22 * np.clip(cloth.max(axis=1, keepdims=True) * 2, 0, 1)
                rgba[pixels, :3] = cloth * (1 - opacity) + ink[:, :3] * relief
                applied[index] += np.count_nonzero(opacity > 0.05)

            # Persist the new atlas even when the source image itself was already packed.
            encoded = BytesIO()
            png_pixels = np.flipud(np.rint(np.clip(rgba, 0, 1) * 255).astype(np.uint8))
            Image.fromarray(png_pixels).save(encoded, format="PNG")
            contents = encoded.getvalue()
            image = bpy.data.images.new(f"{fitted.name}_printed_basecolor.png", size, size, alpha=True)
            image.filepath = f"//{image.name}"
            image.source = "FILE"
            image.pack(data=contents, data_len=len(contents))
            target_node.image = image
            bpy.data.images.remove(base)
            fitted.data.materials[0] = material
            bpy.data.objects.remove(source)

        if not applied.all():
            missing = (np.flatnonzero(applied == 0) + 1).tolist()
            raise ValueError(f"{garment}: prints {missing} miss the selected garment surface")
        report[f"{garment}[{outfit_index}]"] = applied.tolist()

    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
    print("PRINTS", json.dumps(report))


if __name__ == "__main__":
    main()
