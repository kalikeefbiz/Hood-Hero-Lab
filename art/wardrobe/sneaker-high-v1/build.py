"""Raise the original court-shoe block into an unbranded high-top.

python art/wardrobe/sneaker-high-v1/build.py -- /absolute/path/to/high-top-source.blend
Bind HighTopLeft=sneaker-high-v1 HighTopRight=sneaker-high-v1 with wd_extract.py.
"""
from pathlib import Path
import sys

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
MC = ROOT / "art/source/hood-hero/protagonist-mc/likeness-v1"
sys.path.insert(0, str(MC / "pipeline"))
import garment_lib
import garment_tex


def smooth(lower, upper, values):
    t = np.clip((values - lower) / (upper - lower), 0, 1)
    return t * t * (3 - 2 * t)


def raise_upper(points):
    moved = points.copy()
    x, y, z = points.T
    rise = smooth(0.046, 0.110, z) * smooth(-0.127, -0.042, y)
    ankle_x = np.sign(x) * 0.220
    moved[:, 0] += (x - ankle_x) * 0.14 * rise
    moved[:, 2] += 0.056 * rise
    moved[:, 1] += 0.009 * rise
    return moved


def paint(left, output):
    material = left.data.materials[0].copy()
    material.name = "High-top black leather and red rubber"
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = 0.66
    color_node = shader.inputs["Base Color"].links[0].from_node
    original = color_node.image
    size = original.size[0]
    original_pixels = np.empty(size * size * 4, dtype=np.float32)
    original.pixels.foreach_get(original_pixels)
    luminance = original_pixels.reshape(size, size, 4)[..., :3].mean(axis=-1)
    surface = garment_tex.raster(left, size)
    x, y, z = np.moveaxis(surface["P"], -1, 0)

    # Keep the original molded sole and laces legible in the new palette.
    black = (0.045 + 0.141 * luminance)[..., None] * np.array([1.04, 1.0, 1.08])
    red = (0.48 + 0.45 * luminance)[..., None] * np.array([0.46, 0.057, 0.066])
    sole = smooth(0.006, 0.011, z) * (1 - smooth(0.026, 0.034, z))
    collar_height = 0.146 + 0.012 * smooth(-0.09, 0.028, y)
    collar = smooth(collar_height - 0.006, collar_height, z)
    toe = (1 - smooth(-0.214, -0.178, y)) * smooth(0.030, 0.035, z) * (1 - smooth(0.045, 0.050, z))
    panel = smooth(0.046, 0.061, z) * (1 - smooth(0.081, 0.093, z))
    panel *= smooth(0.040, 0.056, np.abs(x - 0.220)) * smooth(-0.118, 0.012, y)
    red_panels = np.maximum.reduce([sole, collar, toe, panel])[..., None]
    color = black * (1 - red_panels) + red * red_panels

    png = output.with_suffix(".png")
    garment_tex.save_png(str(png), color, surface["mask"])
    image = bpy.data.images.load(str(png))
    image.pack()
    color_node.image = image
    return material


output = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
body, rig = garment_lib.open_base(str(MC / "mc_outfit_stack_v2.blend"))
shoes = []
for side, name in (("L", "HighTopLeft"), ("R", "HighTopRight")):
    shoe = bpy.data.objects[f"MC_Shoe_{side}"].copy()
    shoe.data = shoe.data.copy()
    shoe.name = name
    bpy.context.scene.collection.objects.link(shoe)
    shoe.modifiers.clear()
    source = np.array([vertex.co[:] for vertex in shoe.data.vertices])
    shoe.data.vertices.foreach_set("co", raise_upper(source).ravel())
    shoe.data.update()
    assert garment_lib.weights_from_body(shoe, body, rig,
                                         source_mask=np.array([v.co.z < 0.24 for v in body.data.vertices])) == 0
    shoes.append(shoe)
material = paint(shoes[0], output)
for shoe in shoes:
    shoe.data.materials[0] = material
bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
