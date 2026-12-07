"""Floor sweep: the lowest point of the skinned body in every clip (sampled every 2nd frame).
Usage: python floor_sweep.py -- game.blend      Prints FLOOR json: per-clip lowest point in mm."""
import bpy, sys, json, numpy as np
f = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.open_mainfile(filepath=f)
rig = bpy.data.objects["GameRig"]; body = bpy.data.objects["BodyGame"]; sc = bpy.context.scene
res = {}
for act in bpy.data.actions:
    rig.animation_data.action = act
    a, b = map(int, act.frame_range); low = 9.0
    for fr in range(a, b + 1, 2):
        sc.frame_set(fr); dg = bpy.context.evaluated_depsgraph_get()
        me = body.evaluated_get(dg).to_mesh()
        co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co)
        low = min(low, co.reshape(-1, 3)[:, 2].min()); body.evaluated_get(dg).to_mesh_clear()
    res[act.name] = round(low * 1000, 1)
print("FLOOR", json.dumps(res))
