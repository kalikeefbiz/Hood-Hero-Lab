"""Floor sweep: the lowest point of the skinned body in every clip (sampled every 2nd frame).
Usage: python floor_sweep.py -- game.blend      Prints FLOOR json: per-clip lowest point in mm."""
import bpy, sys, json, numpy as np
f = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.open_mainfile(filepath=f)
import os
rig = bpy.data.objects["GameRig"]; sc = bpy.context.scene
OBJS = [bpy.data.objects[n] for n in os.environ.get("OBJS", "BodyGame").split(",")]   # e.g. OBJS=MC_Shoe_L,MC_Shoe_R once dressed
res = {}
for act in bpy.data.actions:
    rig.animation_data.action = act
    if rig.animation_data.action_slot is None and act.slots: rig.animation_data.action_slot = act.slots[0]
    a, b = map(int, act.frame_range); low = 9.0
    for fr in range(a, b + 1, 2):
        sc.frame_set(fr); dg = bpy.context.evaluated_depsgraph_get()
        for body in OBJS:
            me = body.evaluated_get(dg).to_mesh()
            co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co)
            low = min(low, co.reshape(-1, 3)[:, 2].min()); body.evaluated_get(dg).to_mesh_clear()
    res[act.name] = round(low * 1000, 1)
print("FLOOR", json.dumps(res))
