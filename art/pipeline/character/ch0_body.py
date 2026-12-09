"""Character step 0: the character's own working copy of its library body (never the frozen base).

Usage: python ch0_body.py -- character.json out.blend
Opens `body.file` (a library body's game .blend), and when `body.height_m` is set scales it to that
standing height: rig and mesh uniformly about the floor origin, every location key by the same factor
(as the MC's l1_height.py). The factor is stored in the scene as `height_scale` (wd_fit.py reads it).
Prints BODY json."""
import bpy, sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
cj, out = sys.argv[sys.argv.index("--") + 1:][:2]
C = json.load(open(cj))
bpy.ops.wm.open_mainfile(filepath=os.path.join(ROOT, C["body"]["file"]))
rig = bpy.data.objects["GameRig"]; body = bpy.data.objects["BodyGame"]
rig.data.pose_position = "REST"; bpy.context.view_layer.update()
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
print("BODY", json.dumps({"body": C["body"]["id"], "from_m": round(h0, 4), "to_m": round(h1, 4), "scale": round(k, 5), "clips": len(bpy.data.actions)}))
