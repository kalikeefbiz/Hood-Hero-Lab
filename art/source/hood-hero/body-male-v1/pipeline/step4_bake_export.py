"""Step 4: bake every Rigify validation clip onto the clean GameRig and export the game GLB.

Usage: python step4_bake_export.py step3.blend game.blend out.glb

Clips marked dense in step 3 (the fast ones) are sampled 2 or 4 times a frame; the rest once a frame, at 30 fps.

For each action on BodyRig the GameRig's constrained pose is sampled frame by frame and written
as plain local keys (an action per clip, slot on GameRig). Then everything authoring-only is
deleted (Rigify rig, control widgets, MPFB body and metarig, Rigify actions, constraints) and the
result is saved as the game .blend and exported as GLB: GameRig + BodyGame + the baked clips."""
import bpy, sys, json, math
from mathutils import Matrix
inp, out_blend, out_glb = sys.argv[-3:]
bpy.ops.wm.open_mainfile(filepath=inp)
sc = bpy.context.scene
src = bpy.data.objects["BodyRig"]; game = bpy.data.objects["GameRig"]; body = bpy.data.objects["BodyGame"]
rig_actions = [a for a in bpy.data.actions if "frame_end" in a]
GP = game.pose.bones
for pb in GP: pb.rotation_mode = "QUATERNION"

baked = {}
maxdev = [0.0]   # largest scale dropped from a non-leaf bone
for act in rig_actions:
    # Start every clip from the rest pose (a channel one clip leaves unkeyed must not inherit the
    # last clip's value). Motion-capture clips (leg_fk) drive the legs through the FK controls.
    for pb in src.pose.bones: pb.matrix_basis = Matrix()
    for s_ in "LR": src.pose.bones[f"thigh_parent.{s_}"]["IK_FK"] = float(act.get("leg_fk", 0))
    src.animation_data.action = act
    n = int(act["frame_end"]); frames = []
    # Dense clips also take in-between samples (see step 3's begin()); keys stay on scene frame numbers.
    k = int(act.get("dense", 1))
    times = [f + h / k for f in range(1, n + 1) for h in (range(k) if f < n else (0,))]
    for tf in times:
        sc.frame_set(int(tf), subframe=tf - int(tf))
        dg = bpy.context.evaluated_depsgraph_get(); ge = game.evaluated_get(dg)
        # Scale is dropped from the game skeleton (Rigify's stretch bones carry a little), so it is
        # stripped from every world matrix first: each child keeps its exact world position.
        # Leaf bones keep theirs: MPFB's volume helpers (hip front, knee, elbow) work by scaling.
        mats, full = {}, {}
        for pb in GP:
            full[pb.name] = ge.pose.bones[pb.name].matrix.copy()
            l, r_, s_ = full[pb.name].decompose()
            mats[pb.name] = Matrix.LocRotScale(l, r_, None)
            if pb.children: maxdev[0] = max(maxdev[0], max(abs(c - 1) for c in s_))
        local = {}
        for pb in GP:
            m = mats[pb.name] if pb.children else full[pb.name]
            if pb.parent:
                pm = mats[pb.parent.name]
                rest = pb.parent.bone.matrix_local.inverted() @ pb.bone.matrix_local
                local[pb.name] = rest.inverted() @ pm.inverted() @ m
            else:
                local[pb.name] = pb.bone.matrix_local.inverted() @ m
        frames.append((tf, local))
    baked[act.name] = frames

# strip constraints, drop the authoring world
for pb in GP:
    for c in list(pb.constraints): pb.constraints.remove(c)
src.animation_data.action = None
for o in list(bpy.data.objects):
    if o not in (game, body): bpy.data.objects.remove(o, do_unlink=True)
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
for t in list(bpy.data.texts): bpy.data.texts.remove(t)   # Rigify UI script: authoring only
for c in list(bpy.data.collections):
    if not c.objects and c.name != "Collection": bpy.data.collections.remove(c)
body.hide_viewport = body.hide_render = False; body.hide_set(False)
game.hide_viewport = game.hide_render = False; game.hide_set(False)
# neutral clay material, no textures (appearance comes later)
mat = bpy.data.materials.new("BodyClay"); mat.use_nodes = True
bsdf = mat.node_tree.nodes.get("Principled BSDF"); bsdf.inputs["Base Color"].default_value = (0.62, 0.52, 0.46, 1); bsdf.inputs["Roughness"].default_value = 0.6
body.data.materials.clear(); body.data.materials.append(mat)
for poly in body.data.polygons: poly.use_smooth = True

game.animation_data_create()
first = None
for name, frames in baked.items():
    act = bpy.data.actions.new(name); act.use_fake_user = True
    game.animation_data.action = act
    for f, local in frames:
        for pb in GP:
            loc, rot, scl = local[pb.name].decompose()
            if f > 1:   # keep quaternion hemisphere continuous
                prev = pb.rotation_quaternion
                if prev.dot(rot) < 0: rot.negate()
            pb.location = loc; pb.rotation_quaternion = rot
            pb.keyframe_insert("location", frame=f); pb.keyframe_insert("rotation_quaternion", frame=f)
            if not pb.children:
                pb.scale = scl; pb.keyframe_insert("scale", frame=f)
    for fc in act.layers[0].strips[0].channelbags[0].fcurves if act.layers else act.fcurves:
        for kp in fc.keyframe_points: kp.interpolation = "LINEAR"   # what three.js does between samples
    act.frame_range = (1, frames[-1][0])
    first = first or act
game.animation_data.action = None
for pb in GP: pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.scale = (1, 1, 1)
for b in game.data.bones: b.use_deform = True
bpy.data.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=out_blend, compress=True)

bpy.ops.object.select_all(action="DESELECT")
game.select_set(True); body.select_set(True); bpy.context.view_layer.objects.active = game
bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", use_selection=True,
    export_animation_mode="ACTIONS", export_force_sampling=False,
    export_def_bones=True, export_skins=True, export_all_influences=False, export_morph=False,
    export_yup=True, export_apply=False, export_texcoords=True, export_normals=True,
    export_materials="EXPORT", export_image_format="NONE", export_optimize_animation_size=False)
print("STEP4", json.dumps({"clips": {k: frames[-1][0] for k, frames in baked.items()}, "dense": [k for k, v in baked.items() if len(v) > v[-1][0]], "bones": len(GP), "max_scale_dev": round(maxdev[0], 4),
      "verts": len(body.data.vertices)}))
