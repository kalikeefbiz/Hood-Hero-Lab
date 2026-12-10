"""Character step 0: the character's own working copy of its library body (never the frozen base).

Usage: python ch0_body.py -- character.json out.blend
Opens `body.file` (a library body's game .blend), and when `body.height_m` is set scales it to that
standing height: rig and mesh uniformly about the floor origin, every location key by the same factor
(as the MC's l1_height.py). The factor is stored in the scene as `height_scale` (wd_fit.py reads it).
The clips are the approved animation library's, unless `body.clips_from` is "body" (see below).
Prints BODY json."""
import bpy, sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
cj, out = sys.argv[sys.argv.index("--") + 1:][:2]
C = json.load(open(cj))
bpy.ops.wm.open_mainfile(filepath=os.path.join(ROOT, C["body"]["file"]))
rig = bpy.data.objects["GameRig"]; body = bpy.data.objects["BodyGame"]
rig.data.pose_position = "REST"; bpy.context.view_layer.update()

# ---- clips from the one animation library (AGENTS.md 00C) -------------------------------------
# The NPC library bodies carry their own early clips (a 0.79 m/s stroll with the head hung, which the owner
# called a "sad boy walk" on Justice, 2026-12-10). Every character instead takes the approved library the
# MC plays: the approved base body of the same sex (body-male-v1 or body-female-v1). Its translation keys
# are scaled by the ratio of the two rest hip heights, so the feet stay on the floor of a shorter or taller
# body. `body.clips_from: "body"` keeps the library body's own clips.
LIBRARY = {"male": "art/source/hood-hero/body-male-v1/approved/body_male_v1_game.blend",
           "female": "art/source/hood-hero/body-female-v1/approved/body_female_v1_game.blend"}
CLIPS_FROM = C["body"].get("clips_from", "library")
clips_src = None
if CLIPS_FROM == "library":
    sex = "female" if "female" in C["body"]["id"] else "male"
    clips_src = LIBRARY[sex]
    with bpy.data.libraries.load(os.path.join(ROOT, clips_src), link=False) as (src, dst):
        dst.objects = ["GameRig"]; dst.actions = list(src.actions)
    lib_rig = dst.objects[0]
    ratio = rig.data.bones["pelvis"].head_local.z / lib_rig.data.bones["pelvis"].head_local.z
    bpy.data.armatures.remove(lib_rig.data) if lib_rig.data.users <= 1 else None
    for new in dst.actions:
        name = new.name.rsplit(".", 1)[0] if new.name.rsplit(".", 1)[-1].isdigit() else new.name
        old = bpy.data.actions.get(name)
        if old is not None and old != new: bpy.data.actions.remove(old)
        new.name = name; new.use_fake_user = True
        for layer in new.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for fc in bag.fcurves:
                        if fc.data_path.endswith(".location"):
                            for kp in fc.keyframe_points:
                                kp.co.y *= ratio; kp.handle_left.y *= ratio; kp.handle_right.y *= ratio
                            fc.update()
    if rig.animation_data: rig.animation_data.action = None
elif CLIPS_FROM != "body":
    raise SystemExit(f"body.clips_from must be 'library' or 'body', not {CLIPS_FROM!r}")

# ---- the walk: planted Walk v2 or the library's ------------------------------------------------
# Measured in the city runtime (2026-12-10, Claude): the approved library Walk never sweeps a planted foot
# back. A foot rests still on the floor, then flicks back 6-8 m/s in the air, so it slides at the full
# ground speed whatever the playback rate (the MC's too). Walk v2 (art/incoming/anim-walk-idle-v2, CC0,
# hand-keyed on body-male-v1) plants its stance foot with no slide (1.6 m/s, 0.6 stance). `body.walk: "v2"`
# swaps it in, its translation keys scaled by the hip-height ratio like the library's.
WALK = C["body"].get("walk", "library")
walk_src = None
if WALK == "v2":
    walk_src = "art/incoming/anim-walk-idle-v2/source/anim-walk-idle-v2_game.blend"
    with bpy.data.libraries.load(os.path.join(ROOT, walk_src), link=False) as (src, dst):
        dst.objects = ["GameRig"]; dst.actions = ["Walk"]
    v2_rig = dst.objects[0]
    r2 = rig.data.bones["pelvis"].head_local.z / v2_rig.data.bones["pelvis"].head_local.z
    bpy.data.armatures.remove(v2_rig.data) if v2_rig.data.users <= 1 else None
    new = dst.actions[0]
    old = bpy.data.actions.get("Walk")
    if old is not None and old != new: bpy.data.actions.remove(old)
    new.name = "Walk"; new.use_fake_user = True
    for layer in new.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    if fc.data_path.endswith(".location"):
                        for kp in fc.keyframe_points:
                            kp.co.y *= r2; kp.handle_left.y *= r2; kp.handle_right.y *= r2
                        fc.update()
elif WALK != "library":
    raise SystemExit(f"body.walk must be 'library' or 'v2', not {WALK!r}")
h0 = max((body.matrix_world @ v.co).z for v in body.data.vertices); k = 1.0
if C["body"].get("height_m"):
    k = C["body"]["height_m"] / h0
    rig.scale = (k, k, k)
    bpy.ops.object.select_all(action="DESELECT")
    for o in (rig, body): o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for act in bpy.data.actions:
        for layer in act.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for fc in bag.fcurves:
                        if fc.data_path.endswith(".location"):
                            for kp in fc.keyframe_points:
                                kp.co.y *= k; kp.handle_left.y *= k; kp.handle_right.y *= k
                            fc.update()
h1 = max((body.matrix_world @ v.co).z for v in body.data.vertices)
bpy.context.scene["height_scale"] = k; bpy.context.scene["character"] = C["id"]
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("BODY", json.dumps({"body": C["body"]["id"], "from_m": round(h0, 4), "to_m": round(h1, 4), "scale": round(k, 5), "clips": len(bpy.data.actions),
                    "clips_from": clips_src or "body", "walk_from": walk_src or WALK}))
