"""Build the original cuffed cargo pattern from the MC's fitted trouser block.

Run with bpy, numpy, scipy and Pillow:
python art/wardrobe/cargo-pants-v1/build.py -- /absolute/path/to/cargo-source.blend
Then bind CargoPants=cargo-pants-v1 with art/pipeline/character/wd_extract.py.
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


def cargo_coordinates(points, bones):
    """Outer distance from each leg's axis, forward/back offset, and height."""
    x, y, z = np.moveaxis(points, -1, 0)
    knees = bones["calf_l"][0]
    ankles = bones["foot_l"][0]
    fraction = (knees[2] - z) / (knees[2] - ankles[2])
    axis_x = knees[0] + (ankles[0] - knees[0]) * fraction
    axis_y = knees[1] + (ankles[1] - knees[1]) * fraction
    return np.abs(x) - axis_x, y - axis_y, z


def line_profile(distance, width):
    return np.exp(-0.5 * (distance / width) ** 2)


def shape(points, bones):
    lateral, along, z = cargo_coordinates(points, bones)
    pocket = (np.clip(1 - (np.abs(along) / 0.067) ** 6, 0, 1)
              * np.clip(1 - (np.abs(z - 0.734) / 0.088) ** 6, 0, 1)
              * np.clip((lateral - 0.009) / 0.037, 0, 1))
    flap = line_profile(z - 0.800, 0.012)
    moved = points.copy()
    moved[:, 0] += np.sign(points[:, 0]) * pocket * (0.015 + 0.010 * flap)
    moved[:, 2] += 0.033 * np.clip((0.18 - z) / 0.135, 0, 1) ** 1.5
    return moved


def original_colour(material, size):
    shader = material.node_tree.nodes.get("Principled BSDF")
    original = shader.inputs["Base Color"].links[0].from_node.image
    resized = original.copy()
    resized.scale(size, size)
    rgba = np.empty(size * size * 4, np.float32)
    resized.pixels.foreach_get(rgba)
    bpy.data.images.remove(resized)
    return rgba.reshape(size, size, 4)[..., :3]


def paint(obj, bones, original_points, destination):
    size = 1024
    raster = garment_tex.raster(obj, size, {"baseline_z": original_points[:, 2]})
    mask = raster["mask"]
    lateral, along, z = cargo_coordinates(raster["P"], bones)
    original = original_colour(obj.data.materials[0], size)
    thread = np.clip((original[..., 0] - original[..., 2] - 0.045) * 3.4, 0, 1)
    tone = original @ np.array([0.2126, 0.7152, 0.0722])
    value = np.clip(0.54 * tone + 0.018, 0.07, 0.28)
    color = value[..., None] * np.array([1.01, 1.0, 1.06])

    edge = np.minimum.reduce([0.066 - np.abs(along), z - 0.648, 0.821 - z])
    pocket = (edge > 0) & (lateral > 0.028)
    seam = np.minimum(edge, np.abs(z - 0.787))
    dashes = np.mod(z + np.abs(along), 0.0052) < 0.0036
    thread = np.maximum(thread, np.where(pocket & dashes, line_profile(seam - 0.004, 0.0014), 0))
    cuff_height = 0.045 + 0.035 * np.clip(-along / 0.07, 0, 1) ** 1.5
    edge_from_hem = raster["baseline_z"] - cuff_height
    cuff = edge_from_hem < 0.031
    cuff_dashes = np.mod(lateral + along, 0.0052) < 0.0036
    cuff_thread = line_profile(edge_from_hem - 0.023, 0.0016)
    thread = np.maximum(thread, np.where(cuff & cuff_dashes, cuff_thread, 0))
    color *= np.where(pocket | cuff, 0.85, 1)[..., None]
    color = color * (1 - thread[..., None]) + np.array([0.52, 0.078, 0.085]) * thread[..., None]

    # Backed frays read as distressed cloth while the bottoms still cover the knee.
    x = raster["P"][..., 0]
    for sign, height, width in ((1, 0.545, 0.048), (-1, 0.517, 0.055)):
        contour = height + 0.003 * np.sin(lateral * 235) + 0.003 * np.sin(lateral * 97)
        distance = np.abs(z - contour)
        taper = np.maximum(0, 1 - (lateral / width) ** 2)
        front = (x * sign > 0) & (along < -0.036)
        fringe = front & (distance < 0.010 * taper)
        backing = front & (distance < 0.005 * taper)
        fibers = 0.63 + 0.23 * np.sin(lateral * 1140 + z * 90)
        color[fringe] = np.array([0.33, 0.30, 0.29]) * fibers[fringe, None]
        color[backing] = np.array([0.059, 0.055, 0.059]) * fibers[backing, None]

    garment_tex.save_png(str(destination), color, mask)
    image = bpy.data.images.load(str(destination), check_existing=False)
    image.pack()
    material = obj.data.materials[0].copy()
    material.name = "Cargo twill"
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].links[0].from_node.image = image
    obj.data.materials[0] = material


output = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
body, rig = garment_lib.open_base(str(MC / "mc_outfit_stack_v2.blend"))
cargo = bpy.data.objects["MC_Jeans"].copy()
cargo.data = cargo.data.copy()
cargo.name = "CargoPants"
bpy.context.scene.collection.objects.link(cargo)
bones = garment_lib.bones(rig)
original_points = np.array([vertex.co[:] for vertex in cargo.data.vertices])
cargo.data.vertices.foreach_set("co", shape(original_points, bones).ravel())
cargo.data.update()
paint(cargo, bones, original_points, output.with_suffix(".png"))
bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
