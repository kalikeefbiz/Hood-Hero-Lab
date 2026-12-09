"""Step 3v: a walk cycle from owner-supplied video reference, fitted to this body, with a style layer.

Usage: python step3v_video_walk.py in.blend cycle.json out.blend [--name Walk] [--speed 1.5] [--style urban|none]
                                    [--keep-old WalkStroll] [--start left|right]

cycle.json comes from art/reference/motion/tools/recon_cycle.py: one stride measured from a synced side + front
reference video (MediaPipe pose landmarks, near side measured, far side mirrored half a cycle later), as joint
points per sample in units of the walker's hip height (axes: +X walker's left, -Y forward, +Z up; in place).

1. Scale the points to this body's hip height.
2. Time the cycle from its own stride: period = stride length / speed, so the planted foot travels at exactly
   the speed the game moves the character (no foot sliding at that speed).
3. Pose the Rigify FK controls:
   - arms and legs point along the reference's joint-to-joint lines, rolled onto the measured elbow/knee
     bend plane (the step 3m method);
   - pelvis yaw from the hip line, pelvis roll and sway from the front view, bob from the hip height;
   - the chest from the shoulder line (yaw, roll) and the trunk line (lean), spread over the four spine bones;
   - the feet along the heel-to-toe sole line; the toes bend when the heel is up and the toe tip is planted;
   - the head steadied (it carries a share of the chest yaw back, as walkers keep their gaze level).
4. The style layer (STYLES below), applied on top: posture, shoulder roll, arm carriage, stance, hands.
5. Foot plant: the legs are solved by two-bone IK from the posed hip to the reference's ankle path (its height
   above its own planted height, put on this body's ankle height), knees toward the reference's knees. The
   pelvis keeps the reference's smooth bob, lowered by one constant until both legs reach. One constant then
   puts the body's lowest point over the cycle on the floor. (A per-sample ground lock shook the body.)
The action is marked leg_fk = 1 and dense = 2 for step 4, and records its source and speed."""
import bpy, sys, math, json
import numpy as np
from mathutils import Vector, Matrix, Quaternion, Euler

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
def opt(k, d=None):
    return argv[argv.index(k) + 1] if k in argv else d
pos = [a for i, a in enumerate(argv) if not a.startswith("--") and (i == 0 or not argv[i - 1].startswith("--"))]
rig_in, cycle_path, out = pos[-3:]
NAME = opt("--name", "Walk"); SPEED = float(opt("--speed", "1.5")); STYLE = opt("--style", "urban"); KEEP = opt("--keep-old")

# Style layers. Angles in degrees, distances in metres. "none" is the reference as measured.
STYLES = {
    "none": {},
    # Confident urban walk (owner direction 2026-12-07: upright, not slouched; the street reference for feel).
    "urban": {
        "trunk_back": -3.0,       # a slight forward carriage over the rest spine (which already curves back); the chest
                                  # stays open through the shoulders below, not by leaning back
        "lean_gain": 0.5,         # half the reference's trunk wobble
        "chest_yaw_gain": 1.8,    # more shoulder roll against the hips
        "chest_yaw_add": 5.0,     # extra counter-rotation amplitude, in phase with the arm swing
        "pelvis_yaw_gain": 1.2,
        "shoulders_back": 6.0,    # clavicles back and down: open chest
        "shoulders_down": 3.0,
        "arm_out": 6.0,           # arms carried a little wider of the body
        "arm_swing_gain": 0.7,    # the reference pumps its arms (a power walk); urban arms hang and swing from the shoulder
        "elbow_scale": 0.45,      # keep under half the reference's elbow pump...
        "elbow_add": 12.0,        # ...over a relaxed constant bend
        "head_up": 3.0,           # chin up, gaze level
        "head_steady": 0.7,       # share of the chest yaw the head takes back
        "bob_gain": 0.8,          # a contained bounce (the slow-motion reference bobs a lot)
        "width": 0.03,            # each foot this much wider: the reference walks nearly on a line
        "toe_out": 7.0,
        "finger_curl": 22.0,      # loose hands
        "thumb_curl": 12.0,
    },
}
ST = {"trunk_back": 0, "lean_gain": 1, "chest_yaw_gain": 1, "chest_yaw_add": 0, "pelvis_yaw_gain": 1, "shoulders_back": 0, "shoulders_down": 0,
      "arm_out": 0, "arm_swing_gain": 1, "elbow_scale": 1, "elbow_add": 0, "head_up": 0, "head_steady": 0.5, "bob_gain": 1, "width": 0, "toe_out": 0,
      "finger_curl": 15, "thumb_curl": 8}
ST.update(STYLES[STYLE])

bpy.ops.wm.open_mainfile(filepath=rig_in)
sc = bpy.context.scene
rig = bpy.data.objects["BodyRig"]; P = rig.pose.bones; Mw = rig.matrix_world
cyc = json.load(open(cycle_path))

def rest_world(name):
    return (Mw @ rig.data.bones[name].matrix_local).to_3x3().normalized()
def head_of(name): return Mw @ rig.data.bones[name].head_local
def tail_of(name): return Mw @ rig.data.bones[name].tail_local
def frame(y, xhint):
    y = y.normalized(); x = (xhint - y * xhint.dot(y)).normalized(); z = x.cross(y)
    return Matrix((x, y, z)).transposed()

CONTROLS = ["torso", "spine_fk", "spine_fk.001", "spine_fk.002", "spine_fk.003", "neck", "head"]
DRIVES = {"torso": "ORG-spine", "spine_fk": "ORG-spine", "spine_fk.001": "ORG-spine.001", "spine_fk.002": "ORG-spine.002",
          "spine_fk.003": "ORG-spine.003", "neck": "ORG-spine.004", "head": "ORG-spine.006"}
for s in "LR":
    for c, o in (("shoulder", "shoulder"), ("upper_arm_fk", "upper_arm"), ("forearm_fk", "forearm"), ("hand_fk", "hand"),
                 ("thigh_fk", "thigh"), ("shin_fk", "shin"), ("foot_fk", "foot"), ("toe_fk", "toe")):
        CONTROLS.append(f"{c}.{s}"); DRIVES[f"{c}.{s}"] = f"ORG-{o}.{s}"
T0 = {c: rest_world(DRIVES[c]) for c in CONTROLS}      # rest of the deform bone each control drives
C0 = {c: rest_world(c) for c in CONTROLS}              # rest of the control itself
OUR_HIP = head_of("ORG-thigh.L").z
PELVIS0 = head_of("ORG-spine")
TORSO_OFF = head_of("torso") - PELVIS0
FINGERS = [f"{f}.{s}" for s in "LR" for f in ("f_index.01_master", "f_middle.01_master", "f_ring.01_master", "f_pinky.01_master")]
FINGER2 = [f"{f}.{n}.{s}" for s in "LR" for f in ("f_index", "f_middle", "f_ring", "f_pinky") for n in ("02", "03")]
THUMBS = [f"thumb.01_master.{s}" for s in "LR"]

# Limb hinge frames at rest (the step 3m method): each upper/lower bone's rest frame and its bend-plane sign.
CHAINS = []
for s, side in (("L", "l"), ("R", "r")):
    CHAINS += [(("shoulder", "elbow", "wrist"), side, f"upper_arm_fk.{s}", f"forearm_fk.{s}", f"ORG-upper_arm.{s}", f"ORG-forearm.{s}"),
               (("hip", "knee", "ankle"), side, f"thigh_fk.{s}", f"shin_fk.{s}", f"ORG-thigh.{s}", f"ORG-shin.{s}")]
HINGE = {}
for _, _, cu, cl, ou, ol in CHAINS:
    Fu, Fl = rest_world(ou), rest_world(ol)
    Fu = frame(Fu.col[1], Fu.col[0]); Fl = frame(Fl.col[1], Fl.col[0])
    n0 = Fu.col[1].cross(Fl.col[1])
    n0 = n0.normalized() if n0.length > 0.02 else Vector((1, 0, 0))
    HINGE[cu] = (Fu, Fl, 1 if n0.dot(Fu.col[0]) > 0 else -1, 1 if n0.dot(Fl.col[0]) > 0 else -1, n0)

# Rest frames measured from this body's own joints, for the segments posed from point frames.
def foot_rest(s):
    heel = head_of(f"ORG-heel.02.{s}").lerp(tail_of(f"ORG-heel.02.{s}"), 0.5); tip = tail_of(f"ORG-toe.{s}")
    return frame(tip - heel, Vector((1, 0, 0)))
FOOT0 = {s: foot_rest(s) for s in "LR"}
FOOT_LEN = {s: (tail_of(f"ORG-toe.{s}") - head_of(f"ORG-heel.02.{s}").lerp(tail_of(f"ORG-heel.02.{s}"), 0.5)).length for s in "LR"}
BALL_FRAC = {s: (head_of(f"ORG-toe.{s}") - head_of(f"ORG-heel.02.{s}").lerp(tail_of(f"ORG-heel.02.{s}"), 0.5)).length / FOOT_LEN[s] for s in "LR"}
HAND0 = {s: rest_world(f"ORG-hand.{s}") for s in "LR"}

LEG_LEN = {s: ((head_of(f"ORG-thigh.{s}") - tail_of(f"ORG-thigh.{s}")).length, (head_of(f"ORG-shin.{s}") - tail_of(f"ORG-shin.{s}")).length) for s in "LR"}
OUR_ANKLE_Z = head_of("ORG-foot.L").z

# ---- the reference cycle, scaled and timed ----
k = OUR_HIP                                            # reference units are hip heights
Nsrc = cyc["samples"]
pts = {n: np.array(v) * k for n, v in cyc["points"].items()}
nose = np.array(cyc["nose"]) * k
pel_z = np.array(cyc["pelvis"]["z"]) * k; pel_x = np.array(cyc["pelvis"]["x"]) * k
pel_roll = np.radians(np.array(cyc["pelvis"]["roll_deg"])); sh_roll = np.radians(np.array(cyc["shoulder_roll_deg"]))
# Timing: while a foot is planted it travels backward (in place) at the walking speed. Its travel per cycle,
# from the reference, fixes the period at the target speed: period = travel per cycle / speed.
slopes = []
for sd in "lr":
    a = pts[f"ankle_{sd}"]; zmin = a[:, 2].min()
    for i in range(Nsrc):
        j = (i + 1) % Nsrc
        if a[i, 2] < zmin + 0.02 and a[j, 2] < zmin + 0.02:
            slopes.append((a[j, 1] - a[i, 1]) * Nsrc)          # metres per cycle, backward is +Y
travel = float(np.median(slopes))
PSCALE = float(opt("--period-scale", "1"))
period = travel / SPEED * PSCALE
n30 = max(8, round(period * 30))
period = n30 / 30                                             # whole frames; the speed follows
SUB = 4                                                       # keys per frame (dense), linear
step = np.abs(pts["ankle_r"][:, 1] - pts["ankle_l"][:, 1]).max()
def at(arr, ph):        # periodic linear interpolation at phase 0..1
    x = ph * Nsrc; i = int(math.floor(x)) % Nsrc; j = (i + 1) % Nsrc; w = x - math.floor(x)
    return arr[i] * (1 - w) + arr[j] * w
def V(a): return Vector((float(a[0]), float(a[1]), float(a[2])))

# mean posture of the reference (to apply style as a change of posture, not of motion)
mean_trunk = np.mean([((pts["shoulder_r"][i] + pts["shoulder_l"][i]) / 2 - (pts["hip_r"][i] + pts["hip_l"][i]) / 2) for i in range(Nsrc)], 0)
REST_TRUNK = ((head_of("ORG-upper_arm.L") + head_of("ORG-upper_arm.R")) / 2) - ((head_of("ORG-thigh.L") + head_of("ORG-thigh.R")) / 2)

# Leg width: in the front view the rear leg hides behind the front one and the tracker guesses it near the
# centre line, so each leg joint's lateral position is taken from the phases where its foot is forward and
# visible, and held steady through the stride.
LEGX = {}
for sd in "lr":
    fwd = pts[f"ankle_{sd}"][:, 1] < np.median(pts[f"ankle_{sd}"][:, 1])
    for n in ("knee", "ankle", "heel", "toe"):
        LEGX[f"{n}_{sd}"] = float(np.median(pts[f"{n}_{sd}"][fwd, 0]))
# The forward foot is nearer the front camera, so it reads wide: scale the legs to a natural step width
# (ankles 7 cm either side of the line of travel, before the style's width).
_wk = 0.07 / max(1e-3, (abs(LEGX["ankle_l"]) + abs(LEGX["ankle_r"])) / 2)
LEGX = {n: x * _wk for n, x in LEGX.items()}

def sample(ph):
    p = {n: V(at(a, ph)) for n, a in pts.items()}
    sway = float(at(pel_x, ph)); pz = float(at(pel_z, ph))
    for n in p:
        if n not in LEGX: p[n].x += sway         # the upper body rides the pelvis sway; planted feet stay put
    for n, x in LEGX.items(): p[n].x = x
    # stance width and toe-out (style): move each leg's foot points outward
    for s, sg in (("l", 1), ("r", -1)):
        for n in ("knee", "ankle", "heel", "toe"):
            p[f"{n}_{s}"].x += sg * ST["width"] * (0.5 if n == "knee" else 1.0)
    return p, sway, pz, float(at(pel_roll, ph)), float(at(sh_roll, ph)), V(at(nose, ph))

def _pitch(i):
    e = (pts["ear_l"][i] + pts["ear_r"][i]) / 2; n = nose[i]
    return math.atan2(n[2] - e[2], -(n[1] - e[1]))
def _heel_up(side, i):
    h, t = pts[f"heel_{side}"][i], pts[f"toe_{side}"][i]; return math.atan2(h[2] - t[2], math.hypot(t[0] - h[0], t[1] - h[1]))
# the planted sole pitch: the reference's landmarks don't sit exactly on the sole, so measure it flat on the floor
HEEL_UP0 = {sd: float(np.median([_heel_up(sd, i) for i in range(Nsrc) if pts[f"heel_{sd}"][i][2] < pts[f"heel_{sd}"][:, 2].min() + 0.01 * k])) for sd in "lr"}
MEAN_PITCH = float(np.mean([_pitch(i) for i in range(Nsrc)]))
REF_ANK_MIN = {sd: float(pts[f"ankle_{sd}"][:, 2].min()) for sd in "lr"}

def yaw_of(a, b):       # yaw of the line a->b (left minus right) about +Z
    d = a - b; return math.atan2(d.y, d.x)

poses = []
hinge_prev = {}
NS = n30 * SUB
# The cycle file starts on the right heel strike; the library's gaits (Run, Sprint, RunWeaponLow) start on the
# left, and the city syncs walk and run by phase, so the clip starts half a cycle in by default.
PH0 = 0.5 if opt("--start", "left") == "left" else 0.0
for i in range(NS + 1):
    ph = ((i % NS) / NS + PH0) % 1.0
    p, sway, pz, proll, sroll, nz = sample(ph)
    pose = {}
    # pelvis
    pyaw = yaw_of(p["hip_l"], p["hip_r"]) * ST["pelvis_yaw_gain"]
    D_pel = (Matrix.Rotation(pyaw, 3, "Z") @ Matrix.Rotation(proll, 3, "Y"))
    # chest: trunk lean (sagittal, relative to the reference mean), plus the style's chest-up
    trunk = (p["shoulder_l"] + p["shoulder_r"]) / 2 - (p["hip_l"] + p["hip_r"]) / 2
    lean = math.atan2(-trunk.y, trunk.z) - math.atan2(-float(mean_trunk[1]), float(mean_trunk[2]))   # + = more forward
    lean_rest = math.atan2(-REST_TRUNK.y, REST_TRUNK.z)
    mean_lean = math.atan2(-float(mean_trunk[1]), float(mean_trunk[2]))
    # The body keeps its own upright rest posture; the reference supplies only the lean's change over the
    # stride (its landmark posture, shoulders against hips, is not this skeleton's), plus the style's offset.
    total_lean = lean * ST["lean_gain"] - math.radians(ST["trunk_back"])
    syaw_meas = yaw_of(p["shoulder_l"], p["shoulder_r"])
    syaw = syaw_meas * ST["chest_yaw_gain"]
    # extra counter-rotation in phase with the right arm swing (right arm forward -> chest turns left: +Z)
    arm_fwd = -(p["wrist_r"].y - p["shoulder_r"].y) + (p["wrist_l"].y - p["shoulder_l"].y)
    syaw += math.radians(ST["chest_yaw_add"]) * max(-1.0, min(1.0, arm_fwd / max(1e-3, 0.5 * k)))
    D_chest = Matrix.Rotation(syaw, 3, "Z") @ Matrix.Rotation(sroll, 3, "Y") @ Matrix.Rotation(total_lean, 3, "X")   # +X turns up toward -Y: forward lean
    qp, qc = D_pel.to_quaternion(), D_chest.to_quaternion()
    pose["torso"] = D_pel; pose["spine_fk"] = D_pel
    pose["spine_fk.001"] = qp.slerp(qc, 1 / 3).to_matrix()
    pose["spine_fk.002"] = qp.slerp(qc, 2 / 3).to_matrix()
    pose["spine_fk.003"] = D_chest
    # head: level gaze, takes back part of the chest yaw; pitch from the reference nose-to-ear line
    ear = (p["ear_l"] + p["ear_r"]) / 2
    pitch = math.atan2(nz.z - ear.z, -(nz.y - ear.y)) - MEAN_PITCH          # + = chin up, relative to the reference's mean
    D_head = Matrix.Rotation(syaw * (1 - ST["head_steady"]), 3, "Z") @ Matrix.Rotation(-(pitch * 0.5 + math.radians(ST["head_up"])), 3, "X")
    pose["head"] = D_head
    pose["neck"] = qc.slerp(D_head.to_quaternion(), 0.5).to_matrix()
    # clavicles: follow the chest, then back and down (style)
    for s, sg in (("L", 1), ("R", -1)):
        pose[f"shoulder.{s}"] = D_chest @ Matrix.Rotation(sg * math.radians(ST["shoulders_back"]), 3, "Z") @ Matrix.Rotation(sg * math.radians(ST["shoulders_down"]), 3, "Y")
    # limbs from joint lines
    for names, side, cu, cl, ou, ol in CHAINS:
        Fu, Fl, sgu, sgl, n0 = HINGE[cu]
        j1, j2, j3 = (p[f"{n}_{side}"] for n in names)
        d1, d2 = j2 - j1, j3 - j2
        if names[0] == "shoulder":      # style: swing gain about the shoulder, arms carried wider, softer elbow
            sg = 1 if side == "l" else -1
            d1 = Vector((d1.x, d1.y * ST["arm_swing_gain"], d1.z))
            d1 = Matrix.Rotation(-sg * math.radians(ST["arm_out"]), 3, "Y") @ d1
            d2 = Vector((d2.x, d2.y * ST["arm_swing_gain"], d2.z))
            d2 = Matrix.Rotation(-sg * math.radians(ST["arm_out"]), 3, "Y") @ d2
        n = d1.normalized().cross(d2.normalized())
        prev = hinge_prev.get(cu, n0)
        n = prev if n.length < 0.08 else n.normalized()
        if n.dot(prev) < 0: n = -n
        hinge_prev[cu] = n
        if names[0] == "shoulder":       # elbow: a share of the measured flexion plus a constant relaxed bend
            flex = d1.angle(d2)
            d2 = Matrix.Rotation(flex * ST["elbow_scale"] + math.radians(ST["elbow_add"]), 3, n) @ d1.normalized() * d2.length
        pose[cu] = frame(d1, n * sgu) @ Fu.transposed()
        pose[cl] = frame(d2, n * sgl) @ Fl.transposed()
        if names[0] == "hip":
            # Foot plant: the ankle goes where the reference's ankle is (its height above its own planted
            # height, on this body's ankle height); the knee bends toward the reference's knee. The leg is
            # solved at key time from the posed hip (two-bone IK), so a planted foot sits on the floor.
            a = p[f"ankle_{side}"]
            tgt = Vector((a.x, a.y, OUR_ANKLE_Z + a.z - REF_ANK_MIN[side]))
            pose[f"leg.{side}"] = (tgt, (j2 - j1).normalized(), (j3 - j1))
    # feet: the heel-to-toe-tip sole line; toe-out (style); toes bend when the heel is up on a planted tip
    for s, side, sg in (("L", "l", 1), ("R", "r", -1)):
        heel, tip = p[f"heel_{side}"], p[f"toe_{side}"]
        sole = tip - heel
        sole = Matrix.Rotation(sg * math.radians(ST["toe_out"]), 3, "Z") @ sole
        F = frame(sole, Matrix.Rotation(sg * math.radians(ST["toe_out"]), 3, "Z") @ Vector((1, 0, 0)))
        D_foot = F @ FOOT0[s].transposed()
        heel_up = math.atan2(heel.z - tip.z, math.hypot(sole.x, sole.y)) - HEEL_UP0[side]     # sole pitch, heel up +, against the planted pitch
        tip_low = tip.z < 0.06 * k
        bend = 0.0
        if tip_low and heel_up > math.radians(4):
            extra = heel_up * (1 / BALL_FRAC[s] - 1)             # the foot pitches more than the sole line when the toe bends
            bend = min(math.radians(45), heel_up + extra)
            D_foot = Matrix.Rotation(-extra, 3, D_foot @ FOOT0[s].col[0]) @ D_foot
        pose[f"foot_fk.{s}"] = D_foot
        pose[f"toe_fk.{s}"] = Matrix.Rotation(bend, 3, D_foot @ FOOT0[s].col[0]) @ D_foot
        # hands follow the forearm, with a little of the reference's wrist line
        pose[f"hand_fk.{s}"] = pose[f"forearm_fk.{s}"]
    pelvis = Vector((sway, 0.0, (pz - float(np.mean(pel_z))) * ST["bob_gain"] + PELVIS0.z))
    poses.append((pose, pelvis))

# ---- key the controls ----
for pb in P: pb.matrix_basis = Matrix()
for P_ in ("upper_arm_parent", "thigh_parent"):
    for s in "LR": P[f"{P_}.{s}"]["IK_FK"] = 1.0
if KEEP and bpy.data.actions.get(NAME):
    old = bpy.data.actions[NAME]; old.name = KEEP
old = bpy.data.actions.get(NAME)
if old: bpy.data.actions.remove(old)
act = bpy.data.actions.new(NAME); act.use_fake_user = True
act["frame_end"] = n30 + 1; act["leg_fk"] = 1; act["dense"] = SUB
act["source"] = f"owner video reference ({cyc.get('source', '?')}), MediaPipe pose, style {STYLE}"
rig.animation_data_create(); rig.animation_data.action = act
body = bpy.data.objects["BodyGame"]

def lowest():
    dg = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(dg); me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); ev.to_mesh_clear()
    W = np.asarray(body.matrix_world) @ np.c_[co.reshape(-1, 3), np.ones(len(co) // 3)].T
    return W[2].min(), W

SHORT = []; TGT_DZ = [0.0]
def solve_leg(pose, s, side):
    """Two-bone IK from the posed hip to the ankle target; writes the thigh and shin world deltas."""
    tgt, knee_dir, hip_to_ankle_ref = pose[f"leg.{side}"]
    tgt = tgt + Vector((0, 0, TGT_DZ[0]))
    hip = rig.matrix_world @ P[f"thigh_fk.{s}"].head
    Lu, Ll = LEG_LEN[s]
    d = tgt - hip; D = d.length; dn = d.normalized()
    SHORT.append(D - 0.995 * (Lu + Ll))
    D = min(D, 0.995 * (Lu + Ll)); D = max(D, abs(Lu - Ll) + 1e-3)
    b = knee_dir - dn * knee_dir.dot(dn)
    b = b.normalized() if b.length > 1e-4 else Vector((0, -1, 0))
    a_ = (Lu * Lu - Ll * Ll + D * D) / (2 * D); h = math.sqrt(max(0.0, Lu * Lu - a_ * a_))
    knee = hip + dn * a_ + b * h; ank = hip + dn * D
    n = b.cross(dn).normalized()
    Fu, Fl, sgu, sgl, n0 = HINGE[f"thigh_fk.{s}"]
    pose[f"thigh_fk.{s}"] = frame(knee - hip, n * sgu) @ Fu.transposed()
    pose[f"shin_fk.{s}"] = frame(ank - knee, n * sgl) @ Fl.transposed()

def apply(pose, pel, dz):
    for c in CONTROLS:
        if c.startswith("thigh_fk."):
            s = c[-1]; solve_leg(pose, s, s.lower())
        d = pose[c]; rot = (d @ C0[c]); pb = P[c]
        if c == "torso":
            pos_ = Vector((pel.x, pel.y, pel.z + dz)) + d @ TORSO_OFF
            pb.matrix = Matrix.Translation(pos_) @ rot.to_4x4()
        else:
            pb.matrix = Matrix.Translation(pb.matrix.translation.copy()) @ rot.to_4x4()
        bpy.context.view_layer.update()

# pass 1: lower the pelvis curve (one constant) until both legs reach their targets at every sample, with a
# little knee bend to spare; the pelvis keeps the reference's smooth bob. No per-sample ground lock: that
# snapped the body onto whichever part of a foot was lowest and shook it (up to 6 g at the hips).
off = 0.0
for it in range(3):
    SHORT.clear()
    for i, (pose, pel) in enumerate(poses):
        sc.frame_set(1); apply(pose, pel, off)
    worst = max(SHORT)
    if worst <= 0.002: break
    off -= worst + 0.003
# pass 2: measure the lowest point of the body; one constant puts its lowest over the cycle on the floor
lows = []
for i, (pose, pel) in enumerate(poses):
    sc.frame_set(1); apply(pose, pel, off); bpy.context.view_layer.update(); lows.append(lowest()[0])
# the feet are pinned in world space by the IK, so the floor fit moves the targets and the pelvis together
off -= min(lows); TGT_DZ[0] = -min(lows)
dzs = [off] * len(poses)
# pass 2: key, measuring the planted foot's travel for the speed
prev = {}
sole_y = {"L": [], "R": []}
for i, (pose, pel) in enumerate(poses):
    sc.frame_set(1); apply(pose, pel, dzs[i])
    for c in CONTROLS:
        pb = P[c]
        if pb.rotation_mode == "QUATERNION":
            q = pb.rotation_quaternion.copy()
            if c in prev and q.dot(prev[c]) < 0: q.negate(); pb.rotation_quaternion = q
            prev[c] = q; pb.keyframe_insert("rotation_quaternion", frame=1 + i / SUB)
        else:
            e = pb.matrix_basis.to_euler(pb.rotation_mode, prev[c]) if c in prev else pb.rotation_euler.copy()
            pb.rotation_euler = e; prev[c] = e.copy(); pb.keyframe_insert("rotation_euler", frame=1 + i / SUB)
        pb.keyframe_insert("location", frame=1 + i / SUB)
    for f in FINGERS:
        P[f].rotation_euler = (math.radians(ST["finger_curl"]), 0, 0); P[f].keyframe_insert("rotation_euler", frame=1 + i / SUB)
    for f in FINGER2:
        if f in P: P[f].rotation_euler = (math.radians(ST["finger_curl"] * 0.8), 0, 0); P[f].keyframe_insert("rotation_euler", frame=1 + i / SUB)
    for f in THUMBS:
        P[f].rotation_euler = (math.radians(ST["thumb_curl"]), 0, 0); P[f].keyframe_insert("rotation_euler", frame=1 + i / SUB)
    bpy.context.view_layer.update()
    for s in "LR":
        h = rig.matrix_world @ P[f"ORG-foot.{s}"].head
        sole_y[s].append((h.y, h.z))
def fcurves(a):
    try: return a.layers[0].strips[0].channelbags[0].fcurves
    except Exception: return a.fcurves
for fc in fcurves(act):
    for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
# planted-foot speed: while each ankle is at its lowest, how fast it moves backward (+Y) per second
dt = period / NS; speeds = []
for s in "LR":
    yz = np.array(sole_y[s]); zmin = yz[:, 1].min()
    for i in range(NS):
        if yz[i, 1] < zmin + 0.02 and yz[i + 1, 1] < zmin + 0.02:
            speeds.append((yz[i + 1, 0] - yz[i, 0]) / dt)
meas = float(np.median(speeds)) if speeds else float("nan")
act["speed"] = round(meas, 3); act["style"] = STYLE
for s in "LR": P[f"thigh_parent.{s}"]["IK_FK"] = 0.0
rig.animation_data.action = None
if abs(meas / SPEED - 1) > 0.03 and "--period-scale" not in argv and math.isfinite(meas):
    # The body's legs carry the foot a little differently from the reference's: retime once from the measurement.
    import os, subprocess
    print(f"STEP3V retime: planted foot {meas:.3f} m/s against {SPEED}; period x {meas / SPEED:.3f}")
    raise SystemExit(subprocess.call([sys.executable, os.path.abspath(__file__)] + argv + ["--period-scale", f"{meas / SPEED:.4f}"]))
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("STEP3V " + json.dumps({"name": NAME, "style": STYLE, "period_s": round(period, 3), "frames": n30 + 1,
                              "travel_per_cycle_m": round(travel, 3), "target_speed": SPEED, "planted_foot_speed": round(meas, 3),
                              "planted_samples": len(speeds), "pelvis_offset_mm": round(1000 * off, 1), "lowest_mm": [0.0, round(1000 * (max(lows) - min(lows)), 1)],
                              "kept_old_as": KEEP, "leg_x_cm": {n: round(100 * x, 1) for n, x in LEGX.items() if n.startswith("ankle")}}))
