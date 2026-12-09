"""Likeness step 5b: the MC's white low-tops on his feet.

Usage: python l5b_shoes.py -- in.blend shoe.glb out.blend [tris_per_shoe]

The shoe is an original generic low-top: Meshy text-to-3D, no logo and no real model. It arrives
toe at -X, heel at +X, Z up, and is:
1. turned toe-forward (-Y);
2. scaled to the foot's length plus 3 cm;
3. set heel-to-heel 1.2 cm behind the foot, with the sole on the floor;
4. decimated to the game budget, then mirrored for the right foot.

Weights come from the nearest body surface (foot, ball, calf). Bare-foot faces inside the shoes
(below 9 cm) are removed from this outfit's body. Prints SHOES json."""
import bpy, bmesh, sys, json, math, numpy as np
from mathutils import Matrix
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); glb = a[1]; out = a[2]; budget = int(a[3]) if len(a) > 3 else 5000
body = bpy.data.objects["BodyGame"]; rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"
V = np.array([v.co[:] for v in body.data.vertices])
fl = V[(V[:, 2] < 0.10) & (V[:, 0] > 0.04)]
foot_len = np.ptp(fl[:, 1]); heel_y = fl[:, 1].max(); cx = fl[fl[:, 2] < 0.03, 0].mean()
bpy.ops.object.select_all(action="DESELECT")
bpy.ops.import_scene.gltf(filepath=glb)
shoe = [o for o in bpy.context.selected_objects if o.type == "MESH"][0]; shoe.parent = None
bpy.context.view_layer.objects.active = shoe; shoe.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
d = shoe.modifiers.new("dec", "DECIMATE"); d.ratio = budget / len(shoe.data.polygons); bpy.ops.object.modifier_apply(modifier="dec")
S = np.array([v.co[:] for v in shoe.data.vertices])
k = (foot_len + 0.03) / np.ptp(S[:, 0])
R = Matrix.Rotation(math.radians(90), 4, "Z")            # toe (-X) -> -Y
shoe.data.transform(Matrix.Scale(k, 4) @ R)
S = np.array([v.co[:] for v in shoe.data.vertices])
shoe.data.transform(Matrix.Translation((cx - S[:, 0].mean(), heel_y + 0.012 - S[:, 1].max(), -S[:, 2].min())))
shoe.name = shoe.data.name = "MC_Shoe_L"
for m in shoe.data.materials:
    if m and m.use_nodes and "Principled BSDF" in m.node_tree.nodes:
        m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.45
right = shoe.copy(); right.data = shoe.data.copy(); right.name = right.data.name = "MC_Shoe_R"
bpy.context.scene.collection.objects.link(right)
right.data.transform(Matrix.Scale(-1, 4, (1, 0, 0))); right.data.flip_normals()
for o in (shoe, right):
    o.parent = rig
    for g in body.vertex_groups: o.vertex_groups.new(name=g.name)
    dt = o.modifiers.new("dt", "DATA_TRANSFER"); dt.object = body; dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}; dt.vert_mapping = "NEAREST"
    dt.layers_vgroup_select_src = "ALL"; dt.layers_vgroup_select_dst = "NAME"
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier="dt")
    bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    o.modifiers.new("Armature", "ARMATURE").object = rig
# bare feet inside the shoes go
bm = bmesh.new(); bm.from_mesh(body.data)
dead = [f for f in bm.faces if all(v.co.z < 0.09 and abs(v.co.x) > 0.04 for v in f.verts)]
bmesh.ops.delete(bm, geom=dead, context="FACES"); bm.to_mesh(body.data); bm.free()
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("SHOES", json.dumps({"foot_len_m": round(float(foot_len), 3), "shoe_len_m": round(float(foot_len + 0.03), 3), "scale": round(float(k), 4),
      "tris_each": sum(len(p.vertices) - 2 for p in shoe.data.polygons), "foot_faces_removed": len(dead)}))
