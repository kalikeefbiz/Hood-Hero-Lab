"""Deformation pass on the clothed MC (c12_combat.py's scene): the puffer's armpits.

Usage: python c13_deform.py -- in.blend out.blend  (prints DEFORM json, before and after)

With the arm raised (IdleRubHead, AimRaised) the puffer's side panel under the arm lifted with it
into a flat sheet down to the waist: the panel's vertices from 1.15 m up carried upper-arm weight
(up to 1.0), so they rose with the sleeve (by up to 41 cm) while the hem stayed put.
Here the side panels (below 1.42 m, and nearer the torso's surface than the arm's bones, so the
sleeves are left alone) give up their arm weight: none below 1.18 m,
easing back to the full weight at the armpit seam. What they give up goes to their other bones (the
chest when there are none). Then three light smoothing passes, 4 influences, normalised.

Checked, before and after, in Idle, Walk, IdleRubHead and AimRaised:
- **stretch:** puffer edges grown more than 1.2 cm and by more than half;
- **poke-through:** tee and torso vertices outside the puffer's surface (the jacket must cover them)."""
import bpy, sys, json
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

inp, out = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.open_mainfile(filepath=inp)
rig = bpy.data.objects["GameRig"]; P = bpy.data.objects["MC_Puffer"]
ITER = 12; MIX = 0.5
POSES = [("Idle", 1), ("Walk", 10), ("IdleRubHead", 75), ("AimRaised", 60), ("AimOneHand", 60)]


def pose_at(act, f):
    a = bpy.data.actions[act]; rig.animation_data.action = a; rig.animation_data.action_slot = a.slots[0]
    bpy.context.scene.frame_set(f); bpy.context.view_layer.update()


def world(o):
    dg = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(dg); m = e.to_mesh()
    c = [o.matrix_world @ v.co for v in m.vertices]; tris = [tuple(p.vertices) for p in m.polygons]
    e.to_mesh_clear(); return c, tris


def rest_coords(o):
    rig.animation_data.action = None
    for pb in rig.pose.bones: pb.matrix_basis.identity()
    bpy.context.view_layer.update(); return np.array([tuple(v) for v in world(o)[0]])


EDGES = np.array([e.vertices[:] for e in P.data.edges])
R0 = rest_coords(P); L0 = np.linalg.norm(R0[EDGES[:, 0]] - R0[EDGES[:, 1]], axis=1)
REST_TORSO = world(bpy.data.objects["Body_torso"])      # still in the rest pose


def measure():
    res = {}
    for act, f in POSES:
        pose_at(act, f)
        c, tris = world(P); C = np.array([tuple(v) for v in c])
        L1 = np.linalg.norm(C[EDGES[:, 0]] - C[EDGES[:, 1]], axis=1)
        st = int(((L1 / np.maximum(L0, 1e-6) > 1.5) & (L1 - L0 > 0.012)).sum())
        bvh = BVHTree.FromPolygons(c, tris)
        poke = 0
        for name in ("MC_Tee", "Body_torso"):
            for v in world(bpy.data.objects[name])[0]:
                hit = bvh.find_nearest(v)
                if hit[0] is not None and hit[3] < 0.03 and (v - hit[0]).dot(hit[1]) > 0.002: poke += 1
        res[f"{act}:{f}"] = {"stretch": st, "poke": poke}
    return res


before = measure()

# ---- the side panels under the arms (rest pose): beside the chest, below the armpit
ARM = {s_: {f"{n}_{s_}" for n in ("shoulder_helper", "upperarm", "upperarm_twist", "elbow_helper", "lowerarm",
                                  "lowerarm_twist", "hand")} for s_ in "lr"}
Z0, Z1, XMAX = 1.18, 1.42, 0.34        # arm weight none below Z0, untouched above Z1
names = [g.name for g in P.vertex_groups]; gi = {n: i for i, n in enumerate(names)}
G = len(names)
W = np.zeros((len(P.data.vertices), G))
for v in P.data.vertices:
    for g in v.groups: W[v.index, g.group] = g.weight
arm_idx = {s_: [gi[n] for n in ARM[s_] if n in gi] for s_ in "lr"}
# sleeve or body panel: nearer the arm's bone line, or nearer the torso's surface (rest pose)
TB = BVHTree.FromPolygons(*REST_TORSO)
rb = {b.name: (b.head_local, b.tail_local) for b in rig.data.bones}
def seg_dist(p, a, b):
    ab = b - a; t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared)); return (p - (a + ab * t)).length
def arm_dist(p, s_):
    a = rb[f"upperarm_{s_}"][0]; e = rb[f"lowerarm_{s_}"][0]; h = rb[f"hand_{s_}"][0]
    return min(seg_dist(p, a, e), seg_dist(p, e, h))
zone = []
for i, (x, y, z) in enumerate(R0):
    if z >= Z1 or abs(x) > XMAX or abs(x) < 0.08: continue
    p = Vector((x, y, z))
    if arm_dist(p, "l" if x > 0 else "r") < TB.find_nearest(p)[3]: continue      # a sleeve vertex
    s_ = "l" if x > 0 else "r"; ai = arm_idx[s_]
    armw = W[i, ai].sum()
    if armw < 1e-4: continue
    keep = 0.0 if z <= Z0 else float(((z - Z0) / (Z1 - Z0)) ** 2 * (3 - 2 * (z - Z0) / (Z1 - Z0)))
    moved = armw * (1 - keep); W[i, ai] *= keep
    rest = [j for j in range(G) if W[i, j] > 1e-4 and j not in ai]
    if rest:
        tot = W[i, rest].sum(); W[i, rest] += moved * W[i, rest] / tot
    else:
        W[i, gi["spine_03"]] += moved
    zone.append(i)
zone = np.array(zone, int)
# a light smoothing inside the band so the change has no step
nbr = [[] for _ in range(len(P.data.vertices))]
for a, b in EDGES: nbr[a].append(b); nbr[b].append(a)
for _ in range(3):
    N = W.copy()
    for i in zone:
        if nbr[i]: N[i] = 0.5 * W[i] + 0.5 * W[nbr[i]].mean(0)
    W = N
for i in zone:
    w = W[i]; k = np.argsort(w)[-4:]; m = np.zeros(G); m[k] = w[k]; m /= max(m.sum(), 1e-9); W[i] = m
for i in zone:
    for g in range(G):
        vg = P.vertex_groups[g]
        if W[i, g] > 1e-4: vg.add([int(i)], float(W[i, g]), "REPLACE")
        else: vg.remove([int(i)])

after = measure()
rig.animation_data.action = bpy.data.actions["Idle"]; rig.animation_data.action_slot = bpy.data.actions["Idle"].slots[0]
bpy.ops.wm.save_as_mainfile(filepath=out)
print("DEFORM", json.dumps({"zone_verts": int(len(zone)), "before": before, "after": after}))
