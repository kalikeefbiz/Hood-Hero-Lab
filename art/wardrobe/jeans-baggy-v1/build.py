"""Build relaxed, low-rise distressed jeans from the approved MC trouser block.

python art/wardrobe/jeans-baggy-v1/build.py -- /absolute/path/to/jeans-source.blend
Bind BaggyJeans=jeans-baggy-v1 with wd_extract.py.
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


def leg_chart(points, bones):
    x, y, z = np.moveaxis(points, -1, 0)
    knee = bones["calf_l"][0]
    ankle = bones["foot_l"][0]
    amount = (knee[2] - z) / (knee[2] - ankle[2])
    x_axis = knee[0] + (ankle[0] - knee[0]) * amount
    y_axis = knee[1] + (ankle[1] - knee[1]) * amount
    return x_axis, y_axis


def broaden(points, bones):
    result = points.copy()
    x, y, z = points.T
    x_axis, y_axis = leg_chart(points, bones)
    taper = np.clip((0.91 - z) / 0.18, 0, 1)
    taper *= np.clip((z - 0.18) / 0.16, 0, 1)
    open_leg = 0.21 + 0.08 * np.sin(np.clip(z, 0, 0.86) * np.pi / 0.86)
    result[:, 0] += (x - np.sign(x) * x_axis) * open_leg * taper
    result[:, 1] += (y - y_axis) * open_leg * taper
    # Blend the lowered rise into the top of the thigh so the shoe hem stays put.
    drop = np.clip((z - 0.84) / 0.20, 0, 1)
    result[:, 2] -= 0.031 * drop * drop
    waist = np.clip((z - 0.94) / 0.09, 0, 1)
    result[:, :2] *= (1 + 0.018 * waist)[:, None]
    return result


def paint(jeans, bones, output):
    material = jeans.data.materials[0].copy()
    material.name = "Washed indigo denim"
    shader = material.node_tree.nodes.get("Principled BSDF")
    node = shader.inputs["Base Color"].links[0].from_node
    original = node.image
    size = 1024
    sample = original.copy()
    sample.scale(size, size)
    pixels = np.empty(size * size * 4, dtype=np.float32)
    sample.pixels.foreach_get(pixels)
    bpy.data.images.remove(sample)
    base = pixels.reshape(size, size, 4)[..., :3]
    intensity = base @ np.array([0.2126, 0.7152, 0.0722])
    color = np.array([0.098, 0.158, 0.245]) + intensity[..., None] * np.array([0.48, 0.57, 0.71])
    stitches = np.clip((base[..., 0] - base[..., 2] - 0.045) * 4, 0, 1)[..., None]
    color = color * (1 - stitches) + np.array([0.52, 0.40, 0.25]) * stitches
    surface = garment_tex.raster(jeans, size)
    x, y, z = np.moveaxis(surface["P"], -1, 0)
    x_axis, y_axis = leg_chart(surface["P"], bones)
    across = np.abs(x) - x_axis
    front = (y < y_axis - 0.032)
    for side, center, width in ((1, 0.540, 0.055), (-1, 0.572, 0.051), (-1, 0.460, 0.035)):
        irregular = center + 0.004 * np.sin(across * 188) + 0.002 * np.sin(across * 373)
        distance = np.abs(z - irregular)
        taper = np.maximum(0, 1 - (across / width) ** 2)
        shin = front & (side * x > 0)
        fray = shin & (distance < 0.009 * taper)
        hole = shin & (distance < 0.004 * taper)
        weave = 0.66 + 0.18 * np.sin(900 * across + 40 * z)
        color[fray] = np.array([0.55, 0.58, 0.61]) * weave[fray, None]
        color[hole] = np.array([0.14, 0.15, 0.18]) * weave[hole, None]
    image_path = output.with_suffix(".png")
    garment_tex.save_png(str(image_path), color, surface["mask"])
    image = bpy.data.images.load(str(image_path))
    image.pack()
    node.image = image
    jeans.data.materials[0] = material


output = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
body, rig = garment_lib.open_base(str(MC / "mc_outfit_stack_v2.blend"))
bones = garment_lib.bones(rig)
original = bpy.data.objects["MC_Jeans"]
jeans = original.copy()
jeans.data = original.data.copy()
jeans.name = "BaggyJeans"
bpy.context.scene.collection.objects.link(jeans)
positions = np.array([vertex.co[:] for vertex in jeans.data.vertices])
jeans.data.vertices.foreach_set("co", broaden(positions, bones).ravel())
jeans.data.update()
paint(jeans, bones, output)
bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
