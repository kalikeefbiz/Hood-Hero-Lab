"""Model a black belt and plain buckle on the approved MC body.

python art/wardrobe/belt-leather-v1/build.py -- /absolute/path/to/belt-source.blend
Bind LeatherBelt=belt-leather-v1 with wd_extract.py.
"""
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[3]
MC = ROOT / "art/source/hood-hero/protagonist-mc/likeness-v1"
sys.path.insert(0, str(MC / "pipeline"))
import garment_lib
import garment_tex

SEGMENTS = 96


def belt_mesh(body):
    terrain = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    n = SEGMENTS
    angle = np.arange(n) * (2 * np.pi / n)
    center_z = 1.010 + 0.014 * np.sin(angle)
    belt_radii = []
    for a, z in zip(angle, center_z):
        direction = Vector((np.cos(a), np.sin(a), 0))
        hit, _, _, _ = terrain.ray_cast(Vector((0, -0.020, z)) + direction * 0.32, -direction, 0.30)
        assert hit is not None, "Waist section did not enclose the belt axis"
        belt_radii.append(np.hypot(hit.x, hit.y + 0.020) + 0.026)
    radius = np.asarray(belt_radii)
    for _ in range(9):
        radius = (2 * radius + np.roll(radius, 1) + np.roll(radius, -1)) / 4
    points, faces, panel = [], [], []
    for dr, dz in ((0, -0.017), (0, 0.017), (-0.004, 0.017), (-0.004, -0.017)):
        for a, r, z in zip(angle, radius, center_z):
            points.append(((r + dr) * np.cos(a), -0.020 + (r + dr) * np.sin(a), z + dz))
    for ring in range(4):
        start = ring * n
        next_ring = ((ring + 1) % 4) * n
        for i in range(n):
            nxt = (i + 1) % n
            faces.append((start + i, start + nxt, next_ring + nxt, next_ring + i))
            panel.append(ring)

    def bar(center, dims):
        start = len(points)
        for a,b,c in ((-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),
                      (-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)):
            points.append(tuple(np.array(center) + 0.5 * np.array(dims) * np.array([a,b,c])))
        for face in ((0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)):
            faces.append(tuple(start + i for i in face))
            panel.append(4)

    front_i = 3 * n // 4
    y = -0.020 - radius[front_i] - 0.005
    z = center_z[front_i]
    for dz in (-0.018, 0.018):
        bar((0, y, z + dz), (0.058, 0.009, 0.006))
    for dx in (-0.026, 0.026):
        bar((dx, y, z), (0.006, 0.009, 0.037))
    bar((0, y - 0.005, z), (0.049, 0.005, 0.003))
    mesh = bpy.data.meshes.new("Belt and buckle")
    mesh.from_pydata(points, [], faces)
    mesh.update()
    belt = bpy.data.objects.new("LeatherBelt", mesh)
    bpy.context.scene.collection.objects.link(belt)
    return belt, np.asarray(panel)


def strap_uvs(mesh):
    """Unfold each strap edge into its own strip and pack the buckle faces beside them."""
    uv = mesh.uv_layers.new(name="Belt atlas").uv
    for polygon in mesh.polygons:
        if polygon.index < 4 * SEGMENTS:
            ring, index = divmod(polygon.index, SEGMENTS)
            left = 0.02 + 0.80 * index / SEGMENTS
            right = left + 0.80 / SEGMENTS
            bottom = 0.03 + 0.23 * ring
            top = bottom + 0.18
        else:
            column, row = divmod(polygon.index - 4 * SEGMENTS, 15)
            left = 0.85 + 0.067 * column
            right = left + 0.047
            bottom = 0.02 + 0.063 * row
            top = bottom + 0.041
        for index, pair in zip(polygon.loop_indices, ((left, bottom), (right, bottom), (right, top), (left, top))):
            uv[index].vector = pair


def paint(belt, panel, output):
    strap_uvs(belt.data)
    surface = garment_tex.raster(belt, 512, panel=panel)
    x, y, z = np.moveaxis(surface["P"], -1, 0)
    angle = np.arctan2(y + 0.020, x)
    level = z - (1.010 + 0.014 * np.sin(angle))
    stitch = (np.abs(np.abs(level) - 0.012) < 0.0009) & (np.mod(angle, 0.024) < 0.016)
    mottled = garment_tex.value_noise(surface["P"], 0.014, seed=26, octaves=4)
    value = 0.09 + 0.063 * mottled + 0.058 * stitch
    color = value[..., None] * np.array([1.05, 1.0, 1.02])
    clasp = surface["panel"] == 4
    color[clasp] = np.array([0.57, 0.59, 0.62]) * (0.81 + 0.19 * mottled[clasp, None])
    maps = {"color": color, "orm": np.stack([np.ones_like(value), np.where(clasp, 0.32, 0.66),
                                         np.where(clasp, 0.80, 0.0)], axis=-1)}
    material = bpy.data.materials.new("Belt leather and pewter")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    shader = nodes.get("Principled BSDF")
    for label, data in maps.items():
        path = output.with_name(f"{output.stem}-{label}.png")
        garment_tex.save_png(str(path), data, surface["mask"])
        texture = nodes.new("ShaderNodeTexImage")
        texture.image = bpy.data.images.load(str(path))
        if label == "orm":
            texture.image.colorspace_settings.name = "Non-Color"
        texture.image.pack()
        if label == "color":
            links.new(texture.outputs["Color"], shader.inputs["Base Color"])
        else:
            channels = nodes.new("ShaderNodeSeparateColor")
            links.new(texture.outputs["Color"], channels.inputs["Color"])
            links.new(channels.outputs["Green"], shader.inputs["Roughness"])
            links.new(channels.outputs["Blue"], shader.inputs["Metallic"])
    belt.data.materials.append(material)


output = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
body, rig = garment_lib.open_base(str(MC / "mc_outfit_stack_v2.blend"))
belt, panel = belt_mesh(body)
paint(belt, panel, output)
source_z = np.array([vertex.co.z for vertex in body.data.vertices])


def waist_lookup(samples):
    """Use the upper hip like the low-rise jeans, including the buckle at the front."""
    points = samples.copy()
    centers = np.array([0, -0.020])
    radial = points[:, :2] - centers
    length = np.linalg.norm(radial, axis=1, keepdims=True)
    points[:, :2] -= radial / length * 0.024
    points[:, 2] = np.minimum(samples[:, 2] + 0.049, 1.06)
    return points


assert garment_lib.weights_from_body(belt, body, rig, source_mask=(source_z > 1.016) & (source_z < 1.15),
                                     remap=waist_lookup) == 0
bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
