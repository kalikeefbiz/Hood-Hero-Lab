"""Build Quanny's visible plaid boxer briefs on the approved body.

python art/wardrobe/boxers-plaid-v1/build.py -- /absolute/path/to/boxers-source.blend
Bind PlaidBoxers=boxers-plaid-v1 with wd_extract.py.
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

output = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
body, rig = garment_lib.open_base(str(MC / "mc_outfit_stack_v2.blend"))
points = np.array([vertex.co[:] for vertex in body.data.vertices])
x, y, z = points.T
bones = garment_lib.bones(rig)
shoulder, elbow, wrist = (bones[name][0] for name in ("upperarm_l", "lowerarm_l", "hand_l"))
folded = points * np.c_[np.sign(x), np.ones((len(points), 2))]
progress, arm_distance = garment_lib.chain(folded, [shoulder, elbow, wrist])
arm = (np.abs(x) > 0.16) & (arm_distance < 0.11) & (progress > 0.3)
region = (z > 0.791) & (z < 1.092) & (np.abs(x) < 0.24) & ~arm
mesh, _ = garment_lib.shell(body, region, ease=0.004, smooth_iters=13, name="plaid boxers")
garment_lib.subdivide(mesh)
boxers = garment_lib.to_object(mesh, "PlaidBoxers")
mesh.free()

centers = np.array([face.center[:] for face in boxers.data.polygons])
panel = ((centers[:, 0] < 0) * 2 + (centers[:, 1] > 0)).astype(int)
garment_tex.pattern_uvs(boxers, panel)
surface = garment_tex.raster(boxers, 1024, panel=panel)
px, py, pz = np.moveaxis(surface["P"], -1, 0)
angle = np.arctan2(py + 0.018, px)
around = np.mod((angle + np.pi) * 14 / (2 * np.pi), 1)
up = np.mod((pz - 0.72) / 0.048, 1)
major = ((around > 0.25) & (around < 0.56)).astype(float) + ((up > 0.24) & (up < 0.55))
minor = ((np.abs(around - 0.70) < 0.035) | (np.abs(up - 0.72) < 0.045))
base = np.array([0.082, 0.158, 0.29]) + major[..., None] * np.array([0.054, 0.085, 0.154])
base += minor[..., None] * np.array([0.13, 0.16, 0.21])
waist = pz > 1.066
rubber = 0.83 + 0.17 * np.sin(angle * 144) ** 2
base = np.where(waist[..., None], rubber[..., None] * np.array([0.10, 0.15, 0.26]), base)
path = output.with_suffix(".png")
garment_tex.save_png(str(path), base, surface["mask"])
material = bpy.data.materials.new("Royal blue plaid cotton")
material.use_nodes = True
shader = material.node_tree.nodes.get("Principled BSDF")
shader.inputs["Roughness"].default_value = 0.91
texture = material.node_tree.nodes.new("ShaderNodeTexImage")
texture.image = bpy.data.images.load(str(path))
texture.image.pack()
material.node_tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
boxers.data.materials.append(material)


# The underwear follows the body across the pelvis and the top of each thigh.
# The fitter matches the part covered by trousers to those trousers after layering.
assert garment_lib.weights_from_body(boxers, body, rig, source_mask=(z > 0.76) & ~arm) == 0
bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
