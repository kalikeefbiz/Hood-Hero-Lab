"""Build a curved-brim fitted cap on the approved body head.

python art/wardrobe/cap-fitted-v1/build.py -- /absolute/path/to/cap-source.blend
Bind FittedCap=cap-fitted-v1 with wd_extract.py.
"""
from pathlib import Path
import sys

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
MC = ROOT / "art/source/hood-hero/protagonist-mc/likeness-v1"
BODY = ROOT / "art/source/hood-hero/body-male-v1/approved/body_male_v1_game.blend"
sys.path.insert(0, str(MC / "pipeline"))
import garment_lib
import garment_tex


def crown(front, back, half_width, base, top):
    points, faces, panels = [], [], []
    angles = np.arange(48) * (2 * np.pi / 48)
    y_center = (front + back) / 2
    depth = (back - front) / 2
    for ring, elevation in enumerate(np.linspace(0, np.pi / 2 - 0.045, 13)):
        fullness = np.cos(elevation) ** 0.67
        for azimuth in angles:
            x = half_width * fullness * np.cos(azimuth)
            y = y_center + depth * fullness * np.sin(azimuth)
            z = base + (top - base) * np.sin(elevation) + 0.011 * np.sin(azimuth) * fullness
            points.append((x, y, z))
        if ring:
            for index in range(48):
                after = (index + 1) % 48
                offset = 48 * ring
                faces.append((offset - 48 + index, offset - 48 + after, offset + after, offset + index))
                panels.append(index // 8)
    points.append((0, y_center, top))
    crown_tip = len(points) - 1
    for index in range(48):
        faces.append((576 + index, 576 + (index + 1) % 48, crown_tip))
        panels.append(index // 8)
    return points, faces, panels


def brim(vertices, faces, panels, front, back, half_width, base):
    depth = (back - front) / 2
    y_center = (back + front) / 2
    count = 25
    origin = len(vertices)
    for thickness in (0, -0.004):
        for row in range(6):
            t = row / 5
            for angle in np.linspace(-1.03, 1.03, count):
                center = np.cos(angle) ** 0.8
                x = np.sin(angle) * (half_width + t * 0.013)
                y = y_center - depth * np.cos(angle) - t * (0.020 + 0.051 * center)
                y += 0.009 * (1 - t)
                z = base - 0.011 * np.cos(angle) - t * (0.010 + 0.008 * center)
                z += 0.009 * (1 - t) - 0.004 * (abs(x) / half_width) ** 2
                vertices.append((x, y, z + thickness))
    layer = 6 * count
    for face_layer in range(2):
        offset = origin + layer * face_layer
        for row in range(5):
            for index in range(count - 1):
                current = offset + count * row + index
                face = (current, current + count, current + count + 1, current + 1)
                faces.append(face if face_layer == 0 else face[::-1])
                panels.append(6 + face_layer)
    rim = (list(range(count))
           + [count - 1 + count * row for row in range(1, 6)]
           + list(range(layer - 2, layer - 1 - count, -1))
           + [count * row for row in range(4, 0, -1)])
    for index, first in enumerate(rim):
        second = rim[(index + 1) % len(rim)]
        a, b = origin + first, origin + second
        faces.append((a, b, b + layer, a + layer))
        panels.append(8)


def build(body, rig):
    skull = np.array([vertex.co[:] for vertex in body.data.vertices])
    full_height = float(skull[:, 2].max())
    base = full_height - 0.113
    slice_ = skull[(np.abs(skull[:, 2] - base) < 0.026) & (np.abs(skull[:, 0]) < 0.087)]
    front = float(slice_[:, 1].min()) - 0.014
    back = float(slice_[:, 1].max()) + 0.012
    width = max(0.082, float(np.abs(slice_[:, 0]).max())) + 0.011
    points, faces, panels = crown(front, back, width, base, full_height + 0.026)
    brim(points, faces, panels, front, back, width, base)
    mesh = bpy.data.meshes.new("Fitted cap mesh")
    mesh.from_pydata(points, [], faces)
    mesh.update()
    cap = bpy.data.objects.new("FittedCap", mesh)
    bpy.context.scene.collection.objects.link(cap)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    group = cap.vertex_groups.new(name="head")
    group.add(list(range(len(mesh.vertices))), 1.0, "REPLACE")
    cap.modifiers.new("Armature", "ARMATURE").object = rig
    return cap, panels, base


def paint(cap, panels, base, output):
    garment_tex.pattern_uvs(cap, np.asarray(panels))
    surface = garment_tex.raster(cap, 1024, panel=panels)
    points = surface["P"]
    x, y, z = np.moveaxis(points, -1, 0)
    weave = garment_tex.value_noise(points, 0.014, seed=19, octaves=4)
    strand = 0.03 * np.sin((3 * x + y + z) * 720)
    value = 0.71 + 0.26 * weave + strand
    color = value[..., None] * np.array([0.150, 0.278, 0.66])
    lower_edge = (surface["panel"] < 6) & (z < base - 0.006)
    brim_underside = surface["panel"] == 7
    color *= np.where(lower_edge | brim_underside, 0.75, 1)[..., None]
    brim_trim = surface["panel"] == 8
    color[brim_trim] *= 0.82
    png = output.with_suffix(".png")
    garment_tex.save_png(str(png), color, surface["mask"])
    material = bpy.data.materials.new("Royal blue cap twill")
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = 0.94
    texture = material.node_tree.nodes.new("ShaderNodeTexImage")
    texture.image = bpy.data.images.load(str(png))
    texture.image.pack()
    material.node_tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
    cap.data.materials.append(material)


output = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
body, rig = garment_lib.open_base(str(BODY))
cap, panels, base = build(body, rig)
paint(cap, panels, base, output)
bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
