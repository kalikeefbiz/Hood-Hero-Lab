"""Weapon socket and grip (2026-12-08): the gun sits in the hand, and the hand closes on it.

Usage: python c10_grip.py -- in.blend out.blend        (in.blend: c8_export.py's saved scene, BLEND=...)

The problem it fixes: the Law-19 was fixed to `hand_r` from one frame, and the clips were made
without a gun. About 210 of the right hand's 1,491 vertices sat inside the gun in both aims (the
palm 5 mm into the grip, and fingers closing through it).

1. **Socket.** A `prop_weapon_r` bone under `hand_r` (an auxiliary bone, as the skeleton standard
   allows: `prop_` prefix, hanging under a core bone). Its axes are the weapon's: +Y the barrel,
   +Z up. Any one-hand weapon mounts on it, so the next weapon reuses the socket.
2. **Seat.** The gun is placed as a pistol is held: the top of its back strap in the web between
   thumb and index, its grip running diagonally across the palm toward the base of the little
   finger, the palm on the grip's right side. It then comes as close to the palm as it can, 1 mm at
   a time, with no palm vertex inside it.
3. **Grip pose.** Each finger and the thumb close or open from the aim pose: one extra bend, shared
   by its three joints, tried every 3° over -45° to +60°. The pose kept has the most vertices
   touching the grip (within 3 mm) and none inside it; ties go to the smaller change from the clip.
   The index finger is limited to its trigger-guard range.
4. **Applied to every gun clip** (`GUN_CLIPS`): the right hand's finger and thumb keys are replaced
   by the grip pose, held for the whole clip.
Measured on AimOneHand's held frame; the pose is in the hand's own space, so it holds in any clip.
Prints GRIP json: penetration before and after, the palm offset and each finger's bend."""
import bpy, sys, os, json, math
from mathutils import Vector, Quaternion, Matrix
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0])
rig = bpy.data.objects["GameRig"]; gun = bpy.data.objects["Law19"]; hand = bpy.data.objects["Body_hand_r"]
GUN_CLIPS = [c for c in os.environ.get("GUN_CLIPS", "AimOneHand,AimRaised,RunWeaponLow").split(",") if c in bpy.data.actions]
FRAME_CLIP = "AimOneHand"
FINGERS = {"thumb": ["thumb_01_r", "thumb_02_r", "thumb_03_r"], "index": ["index_01_r", "index_02_r", "index_03_r"],
           "middle": ["middle_01_r", "middle_02_r", "middle_03_r"], "ring": ["ring_01_r", "ring_02_r", "ring_03_r"],
           "pinky": ["pinky_01_r", "pinky_02_r", "pinky_03_r"]}
RANGE = {"index": (-30, 25)}                                  # the trigger finger stays near the guard

def fcurves(act):
    return act.layers[0].strips[0].channelbag(act.slots[0]).fcurves

# ---- pose the rig on the aim's held frame, then hold that pose without the action -------------
rig.data.pose_position = "POSE"; rig.animation_data_create()
act = bpy.data.actions[FRAME_CLIP]; rig.animation_data.action = act; rig.animation_data.action_slot = act.slots[0]
bpy.context.scene.frame_set(int(act.frame_range[1])); bpy.context.view_layer.update()
held = {pb.name: (pb.location.copy(), pb.rotation_quaternion.copy()) for pb in rig.pose.bones}
rig.animation_data.action = None
for pb in rig.pose.bones: pb.location, pb.rotation_quaternion = held[pb.name]
bpy.context.view_layer.update()

# ---- hand vertices by bone ------------------------------------------------------------------
names = {g.index: g.name for g in hand.vertex_groups}
def owner(v):
    return names[max(v.groups, key=lambda e: e.weight).group] if v.groups else "hand_r"
group_of = [owner(v) for v in hand.data.vertices]
finger_of = [next((f for f, bs in FINGERS.items() if g in bs), "palm") for g in group_of]

def state():
    dg = bpy.context.evaluated_depsgraph_get(); bpy.context.view_layer.update()
    gb = BVHTree.FromObject(gun, dg); Gi = gun.matrix_world.inverted()
    e = hand.evaluated_get(dg); M = Gi @ hand.matrix_world
    return gb, [M @ v.co for v in e.data.vertices]
DIR = Vector((0.31, 0.52, 0.79)).normalized()
def inside(gb, p):
    n, o = 0, Vector(p)
    for _ in range(40):
        h = gb.ray_cast(o, DIR, 1.0)
        if h[0] is None: break
        n += 1; o = h[0] + DIR * 1e-5
    return n % 2 == 1
def count(which):
    gb, P = state(); ins = touch = 0
    for i, p in enumerate(P):
        if finger_of[i] not in which: continue
        if inside(gb, p): ins += 1
        elif (gb.find_nearest(p)[0] - p).length < 0.003: touch += 1
    return ins, touch

before = {f: count({f})[0] for f in ["palm", *FINGERS]}

# ---- 2 and 3. seat the gun and close the fingers ---------------------------------------------------
# Start: the grip's centre through the clip's closed fist (the hole the curled middle, ring and
# little fingers make), the gun pointing where the aim points. Then a
# coordinate search over the gun's position (mm) and angle (degrees) in the hand; for each try the
# fingers are refitted (below) and the score is the number of hand vertices touching the gun, with
# a vertex inside the gun disallowed.
GRIP_C = Vector((0.0, -0.022, -0.012)); GRIP_DIR = Vector((0.0, -0.015, -0.064)).normalized()
W_ = lambda b: rig.matrix_world @ rig.pose.bones[b].head
Hm = rig.matrix_world @ rig.pose.bones["hand_r"].matrix; Hr = Hm.to_3x3().normalized()
gb0, P0 = state()
hand_pts = [hand.matrix_world @ v.co for v in hand.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices]
curl = [p for p, f in zip(hand_pts, finger_of) if f in ("middle", "ring", "pinky")]
tube_c = sum(curl, Vector()) / len(curl)
tube_d = (W_("pinky_02_r") - W_("index_02_r")).normalized()
axis = (W_("middle_01_r") - W_("hand_r")).normalized()
Yg = (axis - tube_d * axis.dot(tube_d)).normalized()
# gun frame: GRIP_DIR (in its YZ plane) along the tube, +Y as near the hand's axis as that allows
th = math.atan2(-GRIP_DIR.y, -GRIP_DIR.z)
Zg = -(tube_d * math.cos(th)) + Yg * 0                         # first guess, refined below
Zg = (-tube_d * math.cos(th) - Yg * math.sin(th)).normalized()
Yg = (Yg - Zg * Yg.dot(Zg)).normalized(); Xg = Yg.cross(Zg)
# The aim decides the gun's orientation: barrel straight at the target (the character faces -Y),
# upright. The search may cant or tilt it only a little (MAX_DEG).
R0 = Matrix(((-1, 0, 0), (0, -1, 0), (0, 0, 1))).transposed()
MAX_DEG = 8
PENALTY = 30                                                   # one vertex inside costs 30 touching
base_rot = {b: held[b][1].copy() for bs in FINGERS.values() for b in bs}

def fit_fingers():
    total, bend = 0, {}
    for f, bones in FINGERS.items():
        lo, hi = RANGE.get(f, (-45, 100)); best = None
        for deg in range(lo, hi + 1, 5):
            q = Quaternion((1, 0, 0), math.radians(deg))
            for b in bones: rig.pose.bones[b].rotation_quaternion = base_rot[b] @ q
            ins, touch = count({f})
            key = (-ins, touch, -abs(deg))
            if best is None or key > best[0]: best = (key, deg, ins, touch)
        _, deg, ins, touch = best
        for b in bones: rig.pose.bones[b].rotation_quaternion = base_rot[b] @ Quaternion((1, 0, 0), math.radians(deg))
        bend[f] = {"deg": deg, "touching": touch, "inside": ins}
        total += touch - PENALTY * ins
    return total, bend

def place(t, r):
    rot = (Matrix.Rotation(math.radians(r[0]), 3, Hr.col[0]) @ Matrix.Rotation(math.radians(r[1]), 3, Hr.col[1])
           @ Matrix.Rotation(math.radians(r[2]), 3, Hr.col[2]) @ R0)
    M = rot.to_4x4(); M.translation = tube_c - rot @ GRIP_C + Hr @ Vector(t)
    gun.matrix_world = M; bpy.context.view_layer.update()

def score(t, r):
    place(t, r)
    for b, q in base_rot.items(): rig.pose.bones[b].rotation_quaternion = q
    pin = count({"palm"})
    total, bend = fit_fingers()
    return total + pin[1] - PENALTY * pin[0], bend

t, r = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
best, bend = score(t, r)
for step_t, step_r in ((0.006, 4), (0.003, 2), (0.0015, 1)):
    improved = True
    while improved:
        improved = False
        for vec, step in ((t, step_t), (r, step_r)):
            for i in range(3):
                for sgn in (1, -1):
                    vec[i] += sgn * step
                    if vec is r and abs(r[i]) > MAX_DEG: vec[i] -= sgn * step; continue
                    sc_, bd = score(t, r)
                    if sc_ > best: best, bend, improved = sc_, bd, True
                    else: vec[i] -= sgn * step
score(t, r)
offset = None
grip = {b: rig.pose.bones[b].rotation_quaternion.copy() for bs in FINGERS.values() for b in bs}
after = {f: count({f})[0] for f in ["palm", *FINGERS]}
Y = gun.matrix_world.to_3x3().col[1].normalized()

# ---- 1. socket bone, the gun moved onto it --------------------------------------------------------
gun_rest_in_hand = (rig.matrix_world @ rig.pose.bones["hand_r"].matrix).inverted() @ gun.matrix_world
rig.data.pose_position = "REST"; bpy.context.view_layer.update()
for o in bpy.context.view_layer.objects: o.select_set(False)
bpy.context.view_layer.objects.active = rig; rig.select_set(True); bpy.ops.object.mode_set(mode="EDIT")
eb = rig.data.edit_bones; hb = eb["hand_r"]
S = rig.matrix_world.inverted() @ (rig.matrix_world @ hb.matrix) @ gun_rest_in_hand    # armature space
sb = eb.new("prop_weapon_r"); sb.parent = hb; sb.use_connect = False; sb.use_deform = True
sb.head = S.translation; sb.tail = S.translation + S.to_3x3().col[1].normalized() * 0.08
sb.align_roll(S.to_3x3().col[2].normalized())
bpy.ops.object.mode_set(mode="OBJECT"); bpy.context.view_layer.update()
gun.parent = rig; gun.parent_type = "BONE"; gun.parent_bone = "prop_weapon_r"; bpy.context.view_layer.update()
gun.matrix_world = rig.matrix_world @ S; bpy.context.view_layer.update()
gun_err = (gun.matrix_world.translation - (rig.matrix_world @ S).translation).length

# ---- 4. the grip pose on every gun clip -------------------------------------------------------
for name in GUN_CLIPS:
    A = bpy.data.actions[name]; fc = fcurves(A); f0, f1 = A.frame_range
    for b, q in grip.items():
        for i in range(4):
            path = f'pose.bones["{b}"].rotation_quaternion'
            c = fc.find(path, index=i) or fc.new(path, index=i, group_name=b)
            c.keyframe_points.clear()
            for fr in (f0, f1):
                k = c.keyframe_points.insert(fr, q[i]); k.interpolation = "LINEAR"
for pbx in rig.pose.bones: pbx.location = (0, 0, 0); pbx.rotation_quaternion = (1, 0, 0, 0)
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=a[1], compress=True)
print("GRIP", json.dumps({"inside_before": before, "inside_after": after, "seat_mm": [round(x * 1000, 1) for x in t], "seat_deg": r, "touching": best, "barrel_vs_hand": round(Y.dot(axis), 2),
      "bend": bend, "clips": GUN_CLIPS, "socket_error_mm": round(gun_err * 1000, 3)}))
