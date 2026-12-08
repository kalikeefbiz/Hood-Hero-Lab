"""Support hand in the two-hand aim (2026-12-08): the left hand holds the gun without passing through it.

Usage: python c11_support.py -- in.blend out.blend      (in.blend: c10_grip.py's output)

In AimRaised, 62 of the left hand's vertices were inside the gun: its fingers crossed the grip.
- **Where the hand goes:** as a two-hand pistol grip holds it. The left palm lies flat on the grip's
  left side, and the hand angles forward and down so its fingers wrap over the right hand's fingers.
  - **How it gets there:** the hand is set to that orientation; the wrist is moved there by an IK
    target over the upper arm, lower arm and their twist bones (the twist bones turn only about their
    own length).
  - **Refined:** on a 5 mm grid over ±2 cm, then to 1 mm.
- **What counts:**
  - a left-hand vertex inside the gun or inside the right hand is a fault;
  - a vertex within 4 mm of either is contact.
  The kept move has no faults and the most contact; ties go to the smaller move.
- **Fingers:** the left fingers and thumb then close until they touch, as in `c10_grip.py`.
- **Over the clip:** the move fades in with the arms' raise. It is weighted by how near the left
  hand is to the gun, full within 20 cm and none beyond 40 cm. The arm is baked into the clip's keys
  frame by frame.
Prints SUPPORT json."""
import bpy, sys, json, math
from mathutils import Vector, Quaternion, Matrix
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0])
rig = bpy.data.objects["GameRig"]; gun = bpy.data.objects["Law19"]
hl = bpy.data.objects["Body_hand_l"]; hr = bpy.data.objects["Body_hand_r"]
CLIP = "AimRaised"; act = bpy.data.actions[CLIP]
ARM = ["upperarm_l", "upperarm_twist_l", "lowerarm_l", "lowerarm_twist_l", "hand_l"]
FINGERS = {"thumb": ["thumb_01_l", "thumb_02_l", "thumb_03_l"], "index": ["index_01_l", "index_02_l", "index_03_l"],
           "middle": ["middle_01_l", "middle_02_l", "middle_03_l"], "ring": ["ring_01_l", "ring_02_l", "ring_03_l"],
           "pinky": ["pinky_01_l", "pinky_02_l", "pinky_03_l"]}
sc = bpy.context.scene; rig.data.pose_position = "POSE"; rig.animation_data_create()
rig.animation_data.action = act; rig.animation_data.action_slot = act.slots[0]
F0, F1 = map(int, act.frame_range)
fc = act.layers[0].strips[0].channelbag(act.slots[0]).fcurves

# ---- IK rig: a target empty at the wrist, the hand's world rotation held by a second empty ---------
tgt = bpy.data.objects.new("ik_tgt", None); rot = bpy.data.objects.new("rot_tgt", None)
for o in (tgt, rot): sc.collection.objects.link(o)
pbw = rig.pose.bones["lowerarm_twist_l"]
ik = pbw.constraints.new("IK"); ik.target = tgt; ik.chain_count = 4; ik.use_tail = True; ik.use_stretch = False
for b in ("upperarm_twist_l", "lowerarm_twist_l"):
    p = rig.pose.bones[b]; p.lock_ik_x = p.lock_ik_z = True
cr = rig.pose.bones["hand_l"].constraints.new("COPY_ROTATION"); cr.target = rot
for c in (ik, cr): c.influence = 0.0

names = {g.index: g.name for g in hl.vertex_groups}
finger_of = []
for v in hl.data.vertices:
    g = names[max(v.groups, key=lambda e: e.weight).group] if v.groups else "hand_l"
    finger_of.append(next((f for f, bs in FINGERS.items() if g in bs), "palm"))

def faults(which=None):
    dg = bpy.context.evaluated_depsgraph_get()
    tests = []
    for o in (gun, hr):
        e = o.evaluated_get(dg); M = o.matrix_world
        bvh = BVHTree.FromPolygons([M @ v.co for v in e.data.vertices], [p.vertices[:] for p in e.data.polygons])
        tests.append(bvh)
    e = hl.evaluated_get(dg); M = hl.matrix_world; bad = touch = 0
    for i, v in enumerate(e.data.vertices):
        if which is not None and finger_of[i] not in which: continue
        p = M @ v.co; near = 9.0
        for bvh in tests:
            loc, nrm, _, dist = bvh.find_nearest(p)
            if loc is None: continue
            if (p - loc).dot(nrm) < -0.0005: bad += 1; break
            near = min(near, dist)
        else:
            if near < 0.004: touch += 1
    return bad, touch

sc.frame_set(F1); bpy.context.view_layer.update()
wrist0 = (rig.matrix_world @ rig.pose.bones["hand_l"].head).copy()
hand_rot0 = (rig.matrix_world @ rig.pose.bones["hand_l"].matrix).to_quaternion()
before = faults()

# Where a support hand goes (gun space: +Y barrel, +Z up, +X the gun's right side): the left palm
# flat on the grip's left side, the hand angled forward and down so its fingers wrap over the right
# hand's fingers at the front of the grip.
PALM_AT = Vector((-0.030, -0.018, -0.014)); HAND_DIR = Vector((0.0, 0.70, -0.71)).normalized()
G = gun.matrix_world; Gr = G.to_3x3().normalized()
Hm0 = (rig.matrix_world @ rig.pose.bones["hand_l"].matrix); Hr0 = Hm0.to_3x3().normalized()
dg = bpy.context.evaluated_depsgraph_get(); e = hl.evaluated_get(dg)
palm_w = [hl.matrix_world @ v.co for v, f in zip(e.data.vertices, finger_of) if f == "palm"]
palm_c = sum(palm_w, Vector()) / len(palm_w)
pb_ = lambda b: rig.matrix_world @ rig.pose.bones[b].head
n_w = (pb_("middle_01_l") - pb_("hand_l")).cross(pb_("pinky_01_l") - pb_("index_01_l")).normalized()
if n_w.dot(rig.matrix_world @ rig.pose.bones["middle_03_l"].tail - pb_("middle_01_l")) < 0: n_w = -n_w
L_axis = Vector((0, 1, 0)); L_n = Hr0.transposed() @ n_w
palm_local = Hm0.inverted() @ palm_c
def frame(x, y):
    y = (y - x * y.dot(x)).normalized(); return Matrix((x, y, x.cross(y))).transposed()
A_w = (Gr @ HAND_DIR).normalized(); N_w = (Gr @ Vector((1, 0, 0))).normalized()
Rd = frame(A_w, N_w) @ frame(L_axis, L_n).transposed()
want_palm = G @ PALM_AT
rot.rotation_mode = "QUATERNION"; rot.rotation_quaternion = Rd.to_quaternion()
def set_move(d):
    # palm_local is measured from the hand bone's head: put the head where the palm lands
    tgt.location = want_palm - (Rd @ palm_local) + Vector(d)
    ik.influence = cr.influence = 1.0; bpy.context.view_layer.update()

best = None; d = [0.0, 0.0, 0.0]
def evaluate(d):
    set_move(d); bad, touch = faults(); return (-bad, touch, -sum(abs(x) for x in d))
best = evaluate(d)
R_ = range(-4, 5)                                              # 5 mm grid over ±2 cm
for i in R_:
    for j in R_:
        for k in R_:
            c = [i * 0.005, j * 0.005, k * 0.005]; key = evaluate(c)
            if key > best: best, d = key, c
for step in (0.002, 0.001):
    improved = True
    while improved:
        improved = False
        for i in range(3):
            for sgn in (1, -1):
                d[i] += sgn * step; k = evaluate(d)
                if k > best: best, improved = k, True
                else: d[i] -= sgn * step
set_move(d)
wrist_move = (tgt.location - wrist0)

# ---- fingers: close onto the gun and the right hand -------------------------------------------
held = {b: rig.pose.bones[b].rotation_quaternion.copy() for bs in FINGERS.values() for b in bs}
bend = {}
for f, bones in FINGERS.items():
    choice = None
    for deg in range(-40, 81, 5):
        for b in bones: rig.pose.bones[b].rotation_quaternion = held[b] @ Quaternion((1, 0, 0), math.radians(deg))
        bpy.context.view_layer.update(); bad, touch = faults({f})
        key = (-bad, touch, -abs(deg))
        if choice is None or key > choice[0]: choice = (key, deg, bad, touch)
    for b in bones: rig.pose.bones[b].rotation_quaternion = held[b] @ Quaternion((1, 0, 0), math.radians(choice[1]))
    bend[f] = {"deg": choice[1], "inside": choice[2], "touching": choice[3]}
bpy.context.view_layer.update()
grip_l = {b: rig.pose.bones[b].rotation_quaternion.copy() for bs in FINGERS.values() for b in bs}
after = faults()

# ---- bake the arm over the clip: the move fades in as the hands come together ----------------------
frames = list(range(F0, F1 + 1)); baked = {}
for f in frames:
    ik.influence = cr.influence = 0.0; sc.frame_set(f); bpy.context.view_layer.update()
    w0 = rig.matrix_world @ rig.pose.bones["hand_l"].head
    dist = (w0 - gun.matrix_world.translation).length
    w = max(0.0, min(1.0, (0.40 - dist) / 0.20)); w = w * w * (3 - 2 * w)
    Gf = gun.matrix_world; Rf = Gf.to_3x3().normalized() @ Gr.transposed() @ Rd    # the hand's frame follows the gun
    full = Gf @ (G.inverted() @ (want_palm - (Rd @ palm_local) + Vector(d)))
    tgt.location = w0.lerp(full, w)
    rot.rotation_quaternion = (rig.matrix_world @ rig.pose.bones["hand_l"].matrix).to_quaternion().slerp(Rf.to_quaternion(), w)
    ik.influence = w; cr.influence = w; bpy.context.view_layer.update()
    baked[f] = {b: rig.pose.bones[b].matrix.copy() for b in ARM}
rig.pose.bones["lowerarm_twist_l"].constraints.remove(ik); rig.pose.bones["hand_l"].constraints.remove(cr)
bpy.data.objects.remove(tgt); bpy.data.objects.remove(rot)
paths = {b: f'pose.bones["{b}"].rotation_quaternion' for b in ARM}
keys = {b: {i: [] for i in range(4)} for b in ARM}
rig.animation_data.action = None
for f in frames:
    for pb in rig.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0)
    rig.animation_data.action = act; sc.frame_set(f); vals = {}
    rest = {pb.name: (pb.location.copy(), pb.rotation_quaternion.copy()) for pb in rig.pose.bones}
    rig.animation_data.action = None
    for pb in rig.pose.bones: pb.location, pb.rotation_quaternion = rest[pb.name]
    bpy.context.view_layer.update()
    for b in ARM:                                               # parents first
        rig.pose.bones[b].matrix = baked[f][b]; bpy.context.view_layer.update()
        q = rig.pose.bones[b].rotation_quaternion
        for i in range(4): keys[b][i].append((f, q[i]))
rig.animation_data.action = act
for b in ARM:
    for i in range(4):
        c = fc.find(paths[b], index=i) or fc.new(paths[b], index=i, group_name=b)
        c.keyframe_points.clear()
        for f, v in keys[b][i]:
            k = c.keyframe_points.insert(f, v); k.interpolation = "LINEAR"
for b, q in grip_l.items():
    for i in range(4):
        path = f'pose.bones["{b}"].rotation_quaternion'
        c = fc.find(path, index=i) or fc.new(path, index=i, group_name=b)
        c.keyframe_points.clear()
        for fr in (F0, F1):
            k = c.keyframe_points.insert(fr, q[i]); k.interpolation = "LINEAR"
sc.frame_set(F1); bpy.context.view_layer.update(); final = faults()
bpy.ops.wm.save_as_mainfile(filepath=a[1], compress=True)
print("SUPPORT", json.dumps({"before": before, "after_fit": after, "after_bake": final,
      "wrist_move_mm": [round(x * 1000, 1) for x in wrist_move], "refine_mm": [round(x * 1000, 1) for x in d], "bend": bend}))
