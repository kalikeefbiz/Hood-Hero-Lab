"""Likeness step 1: set the MC's standing height in his copy of the approved body.

Usage: python l1_height.py -- in_game.blend out_game.blend out.glb 1.83

Uniform scale about the floor origin: the GameRig and BodyGame are scaled and applied, and every
location key in every baked clip is multiplied by the same factor (bone translations are in
parent space, so they shrink with the skeleton; rotations and leaf-bone volume scales are untouched).
The frozen base is never opened for writing: this reads the copy and writes new files."""
import bpy, sys, json
args = sys.argv[sys.argv.index("--") + 1:]
inp, out_blend, out_glb, target = args[0], args[1], args[2], float(args[3])
bpy.ops.wm.open_mainfile(filepath=inp)
rig = bpy.data.objects["GameRig"]; body = bpy.data.objects["BodyGame"]

def height():
    return max((body.matrix_world @ v.co).z for v in body.data.vertices)
h0 = height(); k = target / h0

rig.scale = (k, k, k)          # BodyGame is parented to the rig, so it follows (scaling both gave k squared)
bpy.ops.object.select_all(action="DESELECT")
for o in (rig, body): o.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

nkeys = 0
def fcurves(act):
    if hasattr(act, "fcurves") and len(getattr(act, "fcurves", [])):
        return list(act.fcurves)
    out = []
    for layer in getattr(act, "layers", []):
        for strip in layer.strips:
            for bag in strip.channelbags: out += list(bag.fcurves)
    return out
for act in bpy.data.actions:
    for fc in fcurves(act):
        if fc.data_path.endswith(".location"):
            for kp in fc.keyframe_points:
                kp.co.y *= k; kp.handle_left.y *= k; kp.handle_right.y *= k; nkeys += 1
            fc.update()

h1 = height()
bpy.ops.wm.save_as_mainfile(filepath=out_blend, compress=True)
bpy.ops.object.select_all(action="DESELECT")
for o in (rig, body): o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", use_selection=True,
    export_animation_mode="ACTIONS", export_force_sampling=False,
    export_def_bones=True, export_skins=True, export_all_influences=False, export_morph=False,
    export_yup=True, export_apply=False, export_texcoords=True, export_normals=True,
    export_materials="EXPORT", export_image_format="NONE", export_optimize_animation_size=False)
print("L1", json.dumps({"from_m": round(h0, 4), "to_m": round(h1, 4), "k": round(k, 5), "location_keys": nkeys, "clips": len(bpy.data.actions)}))
