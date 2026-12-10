"""Finish the MC zip-fleece block for the shared wardrobe.

Build the initial zipped hoodie with c4_hoodie.py on mc_outfit_stack_v2.blend,
then run this step:
python art/wardrobe/hoodie-zip-v1/finish.py -- hoodie.blend finished.blend
Bind MC_Hoodie=hoodie-zip-v1 with wd_extract.py.
"""
from pathlib import Path
import sys

import bpy
import numpy as np
from scipy.spatial import cKDTree


def approach(value, low, high):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def weights(ob, rig_names):
    index = {group.index: rig_names.index(group.name) for group in ob.vertex_groups
             if group.name in rig_names}
    result = np.zeros((len(ob.data.vertices), len(rig_names)))
    for vertex in ob.data.vertices:
        for entry in vertex.groups:
            if entry.group in index:
                result[vertex.index, index[entry.group]] = entry.weight
    return result


def apply_weights(ob, indices, matrices, rig_names):
    groups = {group.name: group for group in ob.vertex_groups}
    for index, row in zip(indices, matrices):
        existing = [entry.group for entry in ob.data.vertices[index].groups]
        for group_index in existing:
            ob.vertex_groups[group_index].remove([int(index)])
        active = np.argsort(row)[-4:]
        total = sum(row[active])
        for column in active:
            value = row[column]
            if value <= 0:
                continue
            name = rig_names[column]
            if name not in groups:
                groups[name] = ob.vertex_groups.new(name=name)
            groups[name].add([int(index)], float(value / total), "REPLACE")


source, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.open_mainfile(filepath=str(source.resolve()))
rig = bpy.data.objects["GameRig"]
rig.data.pose_position = "REST"
bpy.context.view_layer.update()
tee = bpy.data.objects["MC_Tee"]
hoodie = bpy.data.objects["MC_Hoodie"]
tee_points = np.array([vertex.co[:] for vertex in tee.data.vertices])
outer = np.array([vertex.co[:] for vertex in hoodie.data.vertices])
normals = np.array([vertex.normal[:] for vertex in hoodie.data.vertices])
distances, nearest = cKDTree(tee_points).query(outer, k=3)
near_tee = 1 - approach(distances[:, 0], 0.031, 0.071)
x, _, z = outer.T
inner_shoulders = 1 - approach(np.abs(x), 0.13, 0.24)
collar = approach(z, 1.33, 1.46) * inner_shoulders
waist = 1 - approach(z, 0.975, 1.065)
waist *= inner_shoulders
blend = np.maximum(0.94 * collar, 0.91 * waist) * near_tee

rig_names = [bone.name for bone in rig.data.bones]
inner_weights = weights(tee, rig_names)[nearest]
interpolation = 1 / np.maximum(distances, 0.002)
interpolation /= interpolation.sum(axis=1, keepdims=True)
reference = (inner_weights * interpolation[..., None]).sum(axis=1)
original = weights(hoodie, rig_names)
active = np.flatnonzero(blend > 0.01)
adjusted = original * (1 - blend[:, None]) + reference * blend[:, None]
apply_weights(hoodie, active, adjusted[active], rig_names)

# Give the collar and band room to move over the tee. Leave the hanging hood and drawcords in place.
surface_vertices = np.zeros(len(outer), dtype=bool)
for face in hoodie.data.polygons:
    if hoodie.data.attributes["part"].data[face.index].value in (0, 5):
        surface_vertices[list(face.vertices)] = True
extra = near_tee * (0.012 * collar + 0.016 * waist) * surface_vertices
finished = outer + normals * extra[:, None]
# The side of the drop-shoulder fleece must clear the tee's lower rear corner in a run.
side_hem = approach(np.abs(x), 0.104, 0.171) * (1 - approach(z, 0.966, 1.064))
finished[:, 0] += np.sign(x) * 0.014 * side_hem * surface_vertices
hoodie.data.vertices.foreach_set("co", finished.ravel())
hoodie.data.update()
bpy.ops.wm.save_as_mainfile(filepath=str(output.resolve()), compress=True)
