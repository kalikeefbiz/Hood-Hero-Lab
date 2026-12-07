"""Step 3m: replace the hand-keyed Walk, and add a Jog, from 100STYLE motion capture, fitted to this body.

Usage: python step3m_mocap.py step3.blend Neutral_FW.bvh Neutral_FR.bvh out.blend

Walk replaces the hand-keyed Walk. The 100STYLE "forward run" take is a jog (at most ~1.9 m/s), so
it becomes a new Jog clip; the hand-keyed Run, Sprint and RunWeaponLow stay for game speeds.

Source: 100STYLE (Mason, Starke & Komura 2022, https://doi.org/10.5281/zenodo.8127870), CC BY 4.0.
Credit is required wherever the motion ships (docs/character-foundation/BODY_MALE_V1.md).

For each take:
1. Find the cleanest stride: footfall to footfall of the left foot, travelling straight at a steady
   speed, with the best loop closure (end pose against start pose).
2. Retarget it onto the Rigify FK controls, bone by bone, by world rotation, after swinging each
   target bone to point the way its source bone points at rest (the source rests in a T-pose,
   this body in an A-pose with bent elbows). Rigify then drives the twist and helper bones as it
   does for every other clip.
3. Turn it to face -Y, take the forward travel out (in place) and scale hip motion by hip height.
4. Close the loop: spread whatever the end pose still differs from the start over the cycle.
5. Resample at 30 fps.
Each action is marked leg_fk = 1 so step 4 bakes it with the legs on FK."""
import bpy, sys, math, json
from mathutils import Vector, Matrix, Quaternion

rig_in, bvh_walk, bvh_run, out = sys.argv[-4:]
bpy.ops.wm.open_mainfile(filepath=rig_in)
sc = bpy.context.scene
rig = bpy.data.objects["BodyRig"]; P = rig.pose.bones

# source -> target (Rigify FK controls, in parent-to-child order). Target ORG bone gives the rest.
MAP = [("Hips", "torso", "ORG-spine"),
       ("Hips", "spine_fk", "ORG-spine"),
       ("Chest", "spine_fk.001", "ORG-spine.001"),
       ("Chest2", "spine_fk.002", "ORG-spine.002"),
       ("Chest4", "spine_fk.003", "ORG-spine.003"),
       ("Neck", "neck", "ORG-spine.004"),
       ("Head", "head", "ORG-spine.006")]
for s, S in (("L", "Left"), ("R", "Right")):
    MAP += [(f"{S}Collar", f"shoulder.{s}", f"ORG-shoulder.{s}"),
            (f"{S}Shoulder", f"upper_arm_fk.{s}", f"ORG-upper_arm.{s}"),
            (f"{S}Elbow", f"forearm_fk.{s}", f"ORG-forearm.{s}"),
            (f"{S}Wrist", f"hand_fk.{s}", f"ORG-hand.{s}"),
            (f"{S}Hip", f"thigh_fk.{s}", f"ORG-thigh.{s}"),
            (f"{S}Knee", f"shin_fk.{s}", f"ORG-shin.{s}"),
            (f"{S}Ankle", f"foot_fk.{s}", f"ORG-foot.{s}"),
            (f"{S}Toe", f"toe_fk.{s}", f"ORG-toe.{s}")]
CONTROLS = list(dict.fromkeys(t for _, t, _ in MAP))
# Arms and legs are retargeted from joint positions instead: each upper and lower bone points along
# the source's joint-to-joint line, and is rolled so its hinge axis (local X) lies on the source's
# elbow or knee bend plane. Swing alignment alone leaves the roll free, which bent the elbows in the
# wrong plane (forearms swinging across the body).
CHAINS = []
for s, S in (("L", "Left"), ("R", "Right")):
    CHAINS += [(f"{S}Shoulder", f"{S}Elbow", f"{S}Wrist", f"upper_arm_fk.{s}", f"forearm_fk.{s}", f"ORG-upper_arm.{s}", f"ORG-forearm.{s}"),
               (f"{S}Hip", f"{S}Knee", f"{S}Ankle", f"thigh_fk.{s}", f"shin_fk.{s}", f"ORG-thigh.{s}", f"ORG-shin.{s}")]
def frame(y, xhint):
    y = y.normalized(); x = (xhint - y * xhint.dot(y)).normalized(); z = x.cross(y)
    return Matrix((x, y, z)).transposed()

FINGERS = [f"{f}.{s}" for s in "LR" for f in ("f_index.01_master", "f_middle.01_master", "f_ring.01_master", "f_pinky.01_master", "thumb.01_master")]

def rest_world(arm, name):
    return (arm.matrix_world @ arm.data.bones[name].matrix_local).to_3x3().normalized()

T0 = {t: rest_world(rig, org) for _, t, org in MAP}       # rest of the deform bone each control drives
C0 = {t: rest_world(rig, t) for _, t, _ in MAP}           # rest of the control itself
OUR_HIP = (rig.matrix_world @ rig.data.bones["ORG-thigh.L"].head_local).z           # hip joint height
OUR_PELVIS = rig.matrix_world @ rig.data.bones["ORG-spine"].head_local
TORSO_OFF = (rig.matrix_world @ rig.data.bones["torso"].head_local) - OUR_PELVIS
HINGE = {}
for *_, cu, cl, ou, ol in CHAINS:
    Fu, Fl = rest_world(rig, ou), rest_world(rig, ol)
    Fu = frame(Fu.col[1], Fu.col[0]); Fl = frame(Fl.col[1], Fl.col[0])
    n0 = Fu.col[1].cross(Fl.col[1])
    n0 = n0.normalized() if n0.length > 0.02 else Vector((1, 0, 0))      # straight leg: knee bends forward (-Y)
    HINGE[cu] = (Fu, Fl, 1 if n0.dot(Fu.col[0]) > 0 else -1, 1 if n0.dot(Fl.col[0]) > 0 else -1, n0)

def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_anim.bvh(filepath=path, global_scale=0.01, frame_start=1, use_fps_scale=False,
                            rotate_mode="NATIVE", axis_forward="-Z", axis_up="Y")
    arm = [o for o in bpy.data.objects if o not in before][0]
    return arm

def analyse(arm, a, b, contact_speed, target):
    """Per-frame hips position and left-ankle contact; returns candidate cycles, best first."""
    PB = arm.pose.bones; M = arm.matrix_world
    hips, ank, toe = [], [], []
    for f in range(a, b + 1):
        sc.frame_set(f)
        hips.append(M @ PB["Hips"].head); ank.append(M @ PB["LeftAnkle"].head); toe.append(M @ PB["LeftToe"].head)
    floor = min(min(p.z for p in toe), min(p.z for p in ank) - 0.08)
    fps = 60
    def hspeed(seq, i):
        j, k = max(0, i - 1), min(len(seq) - 1, i + 1)
        d = seq[k] - seq[j]; d.z = 0; return d.length * fps / (k - j)
    lowA = min(p.z for p in ank)
    contact = [ank[i].z < lowA + 0.04 and hspeed(ank, i) < contact_speed for i in range(len(ank))]
    strikes = [i for i in range(1, len(contact)) if contact[i] and not contact[i - 1]]
    cands = []
    for i0, i1 in zip(strikes, strikes[1:]):
        n = i1 - i0
        if not (0.45 * fps < n < 1.6 * fps): continue
        v = hips[i1] - hips[i0]; v.z = 0
        speed = v.length / (n / fps)
        # straightness: heading of travel over each half of the cycle
        m = (i0 + i1) // 2
        d1 = hips[m] - hips[i0]; d2 = hips[i1] - hips[m]; d1.z = d2.z = 0
        turn = abs(math.degrees(d1.angle(d2))) if d1.length > 1e-3 and d2.length > 1e-3 else 99
        # pose closure: summed local rotation difference, start vs end
        sc.frame_set(a + i0); q0 = [pb.matrix_basis.to_quaternion() for pb in PB]
        sc.frame_set(a + i1); q1 = [pb.matrix_basis.to_quaternion() for pb in PB]
        close = sum(math.degrees(x.rotation_difference(y).angle) for x, y in zip(q0[1:], q1[1:]))
        cands.append({"start": a + i0, "end": a + i1, "frames60": n, "speed": round(speed, 3),
                      "turn": round(turn, 1), "closure_deg": round(close, 1)})
    if not cands: raise SystemExit("no cycles found")
    # Prefer straight, well-closing strides as near the game's speed as the take goes (the takes run
    # slower than the game: walk ~0.8-1.2 m/s, jog up to ~1.9 m/s).
    top = sorted(c["speed"] for c in cands)[int(len(cands) * 0.95)]
    goal = min(target, top)
    for c in cands:
        c["score"] = c["turn"] * 2 + c["closure_deg"] * 0.15 + abs(c["speed"] - goal) * 40
    cands.sort(key=lambda c: c["score"])
    return cands, floor, len(strikes)

def retarget(arm, cyc, floor, name):
    PB = arm.pose.bones; M = arm.matrix_world
    S0 = {s: rest_world(arm, s) for s, _, _ in MAP}
    # Swing each target bone so it points where its source bone points at rest.
    A = {}
    for s, t, _ in MAP:
        ys, yt = S0[s] @ Vector((0, 1, 0)), T0[t] @ Vector((0, 1, 0))
        A[t] = yt.rotation_difference(ys).to_matrix()
    src_hip = (M @ arm.data.bones["LeftHip"].head_local).z - (M @ arm.data.bones["LeftToe"].tail_local).z
    k = OUR_HIP / max(0.5, src_hip)
    # Travel: start/end hips (horizontal), facing it to -Y.
    sc.frame_set(cyc["start"]); h0 = M @ PB["Hips"].head
    sc.frame_set(cyc["end"]); h1 = M @ PB["Hips"].head
    trav = h1 - h0; trav.z = 0
    yaw = -math.atan2(trav.x, -trav.y)           # rotate travel onto -Y
    R = Matrix.Rotation(yaw, 3, "Z")
    n60 = cyc["frames60"]; dur = n60 / 60
    n30 = max(2, round(dur * 30))
    act = bpy.data.actions.new(name); act.use_fake_user = True; act["frame_end"] = n30 + 1; act["leg_fk"] = 1
    act["source"] = "100STYLE Neutral (CC BY 4.0)"; act["speed"] = round(trav.length * k / dur, 3)
    rig.animation_data_create(); rig.animation_data.action = act
    # Keep every control's rotation mode as step 3 set it (forearm, hand and fingers are Euler there):
    # one bone has one mode for all clips, so changing it here would void the hand-keyed clips' keys.
    frames = []; hinge_prev = {}
    for i in range(n30 + 1):
        t = i / n30
        fsrc = cyc["start"] + t * n60
        sc.frame_set(int(fsrc), subframe=fsrc - int(fsrc))
        pose = {}
        for s, tname, _ in MAP:
            Sw = (M @ PB[s].matrix).to_3x3().normalized()
            pose[tname] = R @ Sw @ S0[s].inverted() @ A[tname]          # world delta from rest
        for su, sl, se, cu, cl, ou, ol in CHAINS:
            Fu, Fl, sgu, sgl, n0 = HINGE[cu]
            j1, j2, j3 = (R @ (M @ PB[x].head) for x in (su, sl, se))
            d1, d2 = j2 - j1, j3 - j2
            n = d1.normalized().cross(d2.normalized())
            prev = hinge_prev.get(cu, n0)
            n = prev if n.length < 0.08 else n.normalized()
            if n.dot(prev) < 0: n = -n                                   # keep the roll continuous
            hinge_prev[cu] = n
            pose[cu] = frame(d1, n * sgu) @ Fu.transposed()
            pose[cl] = frame(d2, n * sgl) @ Fl.transposed()
        hp = R @ ((M @ PB["Hips"].head) - h0 - trav * t)         # in place
        hp.z = (M @ PB["Hips"].head).z - floor
        pelvis = Vector((hp.x * k, hp.y * k, hp.z * k))
        frames.append((pose, pelvis))
    # Loop closure: spread the end-vs-start difference over the cycle.
    p0, l0 = frames[0]; pN, lN = frames[-1]
    dq = {tn: (p0[tn].to_quaternion() @ pN[tn].to_quaternion().inverted()) for tn in p0}
    dl = l0 - lN
    for i, (pose, pel) in enumerate(frames):
        w = i / n30
        for tn in pose:
            pose[tn] = (Quaternion().slerp(dq[tn], w).to_matrix() @ pose[tn])
        frames[i] = (pose, pel + dl * w)
    # Key the controls. Pelvis height: the k-scaled source hips height, then one constant shift so
    # the lowest point of the body over the cycle sits exactly on the floor (as it does at rest).
    body = bpy.data.objects["BodyGame"]
    import numpy as np
    def lowest():
        dg = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(dg); me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); ev.to_mesh_clear()
        return (np.asarray(body.matrix_world) @ np.c_[co.reshape(-1, 3), np.ones(len(co) // 3)].T)[2].min()
    def key_all(dz, measure=False):
        prev, lows = {}, []
        for i, (pose, pel) in enumerate(frames):
            sc.frame_set(1)
            for c in CONTROLS:
                d = pose[c]; rot = d @ C0[c]; pb = P[c]
                if c == "torso":
                    pos = Vector((pel.x, pel.y, pel.z + dz)) + d @ TORSO_OFF
                    pb.matrix = Matrix.Translation(pos) @ rot.to_4x4()
                else:
                    pb.matrix = Matrix.Translation(pb.matrix.translation.copy()) @ rot.to_4x4()
                bpy.context.view_layer.update()
            for c in CONTROLS:
                pb = P[c]
                if pb.rotation_mode == "QUATERNION":
                    q = pb.rotation_quaternion.copy()
                    if c in prev and q.dot(prev[c]) < 0: q.negate(); pb.rotation_quaternion = q
                    prev[c] = q
                    pb.keyframe_insert("rotation_quaternion", frame=i + 1)
                else:                                              # Euler: stay continuous with the last key
                    e = pb.matrix_basis.to_euler(pb.rotation_mode, prev[c]) if c in prev else pb.rotation_euler.copy()
                    pb.rotation_euler = e; prev[c] = e.copy()
                    pb.keyframe_insert("rotation_euler", frame=i + 1)
                pb.keyframe_insert("location", frame=i + 1)
            for fgr in FINGERS:
                curl = 15
                P[fgr].rotation_euler = (math.radians(curl), 0, 0); P[fgr].keyframe_insert("rotation_euler", frame=i + 1)
            if measure:
                bpy.context.view_layer.update(); lows.append(lowest())
        return lows
    lows = key_all(0.0, measure=True)
    act["floor_shift"] = round(-min(lows), 4)
    key_all(-min(lows))
    return act, k, trav.length * k / dur

report = {}
for pb in P: pb.matrix_basis = Matrix()
for P_ in ("upper_arm_parent", "thigh_parent"):
    for s in "LR": P[f"{P_}.{s}"]["IK_FK"] = 1.0
for name, path, rng, cs, target in (("Walk", bvh_walk, (327, 7445), 0.35, 1.4), ("Jog", bvh_run, (357, 4227), 0.8, 4.2)):
    arm = load(path)
    cands, floor, nstrikes = analyse(arm, *rng, cs, target)
    old = bpy.data.actions.get(name)
    if old: bpy.data.actions.remove(old)
    act, k, speed = retarget(arm, cands[0], floor, name)
    report[name] = {"cycle": cands[0], "strikes": nstrikes, "candidates": len(cands), "scale": round(k, 3), "speed": round(speed, 3),
                    "frames": int(act["frame_end"])}
    src_action = arm.animation_data.action if arm.animation_data else None
    bpy.data.objects.remove(arm)
    if src_action: bpy.data.actions.remove(src_action)
for s in "LR": P[f"thigh_parent.{s}"]["IK_FK"] = 0.0
rig.animation_data.action = None
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("STEP3M " + json.dumps(report))
