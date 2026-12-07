"""Step 3g: idle and fidget clips from Meshy text-to-motion, retargeted onto this body.

Usage: python step3g_meshy_motion.py in.blend out.blend Name=clip.fbx[:loop] [Name=clip.fbx ...]

Meshy's text-to-motion (prime mode) returns an FBX on the SMPL-H skeleton: 52 bones, fingers
included, a T-pose rest, 30 fps, facing -Y once imported (the same way this body faces). Its joints
map one to one onto Body V1's Rigify FK controls, so the retarget follows step 3m:

1. Spine, neck, collars and head: each target control turns by the source bone's world rotation
   from rest, after swinging its rest direction onto the source's (head and toes, which have no
   child bone in the source and so no meaningful rest direction, take the world rotation alone).
2. Arms and legs: from joint positions, each upper and lower bone pointing along the source's
   joint-to-joint line and rolled onto its bend plane (step 3m's CHAINS). This is what takes the
   arms from this body's A-pose rest to the source's hanging arms.
3. Fingers: curl per joint, measured as the bend between each source finger bone and its parent
   (less the source's rest bend), keyed on the FK finger controls.
4. In place: the pelvis keeps the source's sway relative to the frame-1 feet, scaled by hip height.
   Facing is taken from the frame-1 hips and turned to face -Y.
5. Feet: two-bone leg IK onto the source ankle paths (scaled); planted feet are pinned in place and
   kept flat (generated motion skates and tilts); where the body still dips into the floor, the
   pelvis and foot targets lift by the dip at that key.
6. Clips marked :loop get the end-vs-start difference spread over the clip so they loop.
Each action is marked leg_fk = 1 so step 4 bakes it with the legs on FK."""
import bpy, sys, math, json
import numpy as np
from mathutils import Vector, Matrix, Quaternion

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[-3:]
rig_in, out, *specs = args
bpy.ops.wm.open_mainfile(filepath=rig_in)
sc = bpy.context.scene
rig = bpy.data.objects["BodyRig"]; P = rig.pose.bones
body = bpy.data.objects["BodyGame"]

# (source, target control, target ORG bone, mode): "swing" aligns rest directions first;
# "delta" applies the source's world rotation from rest directly (hands: after their forearm's swing).
MAP = [("Pelvis", "torso", "ORG-spine", "swing"),
       ("Pelvis", "spine_fk", "ORG-spine", "swing"),
       ("Spine1", "spine_fk.001", "ORG-spine.001", "swing"),
       ("Spine2", "spine_fk.002", "ORG-spine.002", "swing"),
       ("Spine3", "spine_fk.003", "ORG-spine.003", "swing"),
       ("Neck", "neck", "ORG-spine.004", "swing"),
       ("Head", "head", "ORG-spine.006", "delta")]
for s in "LR":
    MAP += [(f"{s}_Collar", f"shoulder.{s}", f"ORG-shoulder.{s}", "swing"),
            (f"{s}_Shoulder", f"upper_arm_fk.{s}", f"ORG-upper_arm.{s}", "swing"),
            (f"{s}_Elbow", f"forearm_fk.{s}", f"ORG-forearm.{s}", "swing"),
            (f"{s}_Wrist", f"hand_fk.{s}", f"ORG-hand.{s}", "delta"),
            (f"{s}_Hip", f"thigh_fk.{s}", f"ORG-thigh.{s}", "swing"),
            (f"{s}_Knee", f"shin_fk.{s}", f"ORG-shin.{s}", "swing"),
            (f"{s}_Ankle", f"foot_fk.{s}", f"ORG-foot.{s}", "delta")]
CONTROLS = list(dict.fromkeys(t for _, t, _, _ in MAP))
CHAINS = []
for s in "LR":
    CHAINS += [(f"{s}_Shoulder", f"{s}_Elbow", f"{s}_Wrist", f"upper_arm_fk.{s}", f"forearm_fk.{s}", f"ORG-upper_arm.{s}", f"ORG-forearm.{s}"),
               (f"{s}_Hip", f"{s}_Knee", f"{s}_Ankle", f"thigh_fk.{s}", f"shin_fk.{s}", f"ORG-thigh.{s}", f"ORG-shin.{s}")]
CHILD = {"Pelvis": "Spine1", "Spine1": "Spine2", "Spine2": "Spine3", "Spine3": "Neck", "Neck": "Head"}
for s in "LR":
    CHILD.update({f"{s}_Collar": f"{s}_Shoulder", f"{s}_Shoulder": f"{s}_Elbow", f"{s}_Elbow": f"{s}_Wrist",
                  f"{s}_Hip": f"{s}_Knee", f"{s}_Knee": f"{s}_Ankle"})
FINGER_SRC = {"f_index": "Index", "f_middle": "Middle", "f_ring": "Ring", "f_pinky": "Pinky", "thumb": "Thumb"}

def frame(y, xhint):
    y = y.normalized(); x = (xhint - y * xhint.dot(y)).normalized(); z = x.cross(y)
    return Matrix((x, y, z)).transposed()
def rest_world(arm, name):
    return (arm.matrix_world @ arm.data.bones[name].matrix_local).to_3x3().normalized()

T0 = {t: rest_world(rig, org) for _, t, org, _ in MAP}
C0 = {t: rest_world(rig, t) for _, t, _, _ in MAP}
OUR_HIP = (rig.matrix_world @ rig.data.bones["ORG-thigh.L"].head_local).z
OUR_PELVIS_Z = (rig.matrix_world @ rig.data.bones["ORG-spine"].head_local).z
OUR_ANKLE_Z = (rig.matrix_world @ rig.data.bones["ORG-foot.L"].head_local).z
LEG = (rig.data.bones["ORG-thigh.L"].length, rig.data.bones["ORG-shin.L"].length)
LOCK_SPEED, EASE = 0.15, 3   # foot lock: planted below 0.15 m/s; blend over 3 keys (0.2 s)
COLLAR_GAIN = 0.5    # the body's shoulder skinning tears at a full SMPL collar raise
TORSO_OFF = (rig.matrix_world @ rig.data.bones["torso"].head_local) - (rig.matrix_world @ rig.data.bones["ORG-spine"].head_local)
HINGE = {}
for *_, cu, cl, ou, ol in CHAINS:
    Fu, Fl = rest_world(rig, ou), rest_world(rig, ol)
    Fu = frame(Fu.col[1], Fu.col[0]); Fl = frame(Fl.col[1], Fl.col[0])
    n0 = Fu.col[1].cross(Fl.col[1])
    n0 = n0.normalized() if n0.length > 0.02 else Vector((1, 0, 0))
    HINGE[cu] = (Fu, Fl, 1 if n0.dot(Fu.col[0]) > 0 else -1, 1 if n0.dot(Fl.col[0]) > 0 else -1, n0)

def load(path):
    before = set(bpy.data.objects); acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False)
    new = [o for o in bpy.data.objects if o not in before]
    arm = [o for o in new if o.type == "ARMATURE"][0]
    return arm, new, [a for a in bpy.data.actions if a not in acts]

def lowest():
    dg = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(dg); me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); ev.to_mesh_clear()
    return (np.asarray(body.matrix_world) @ np.c_[co.reshape(-1, 3), np.ones(len(co) // 3)].T)[2].min()

def retarget(arm, name, loop):
    PB = arm.pose.bones; M = arm.matrix_world
    act_src = arm.animation_data.action
    f0, f1 = (int(round(x)) for x in act_src.frame_range)
    sc.frame_set(f0)
    S0 = {s: rest_world(arm, s) for s, _, _, _ in MAP}
    hd = lambda b: M @ arm.data.bones[b].head_local
    # The FBX bone axes do not point at the child joint, so rest directions come from joint
    # positions. "swing" bones align their own direction; hands align their forearm's (the rests
    # differ: T-pose against A-pose); head and feet rest alike, so take the world rotation alone.
    A = {}
    for s, t, org, mode in MAP:
        if mode == "swing":
            ys = (hd(CHILD[s]) - hd(s)).normalized(); yt = T0[t] @ Vector((0, 1, 0))
            A[t] = yt.rotation_difference(ys).to_matrix()
        elif s.endswith("_Wrist"):
            side = s[0]
            ys = (hd(s) - hd(f"{side}_Elbow")).normalized(); yt = T0[f"forearm_fk.{side}"] @ Vector((0, 1, 0))
            A[t] = yt.rotation_difference(ys).to_matrix()
        else:
            A[t] = Matrix.Identity(3)
    src_floor = min(hd("L_Foot").z, hd("R_Foot").z, hd("L_Ankle").z - 0.08)
    k = OUR_HIP / max(0.3, hd("L_Hip").z - src_floor)
    # rest finger bends (source), to subtract
    def bends(get):
        out = {}
        for s in "LR":
            hand = (get(f"{s}_Middle1") - get(f"{s}_Wrist")).normalized()
            for tf, sf in FINGER_SRC.items():
                j = [get(f"{s}_{sf}{i}") for i in (1, 2, 3)]
                d1, d2 = (j[1] - j[0]).normalized(), (j[2] - j[1]).normalized()
                base = hand if sf != "Thumb" else (j[0] - get(f"{s}_Wrist")).normalized()
                out[(tf, s)] = (math.degrees(base.angle(d1)), math.degrees(d1.angle(d2)))
        return out
    rest_b = bends(hd)
    # facing and the frame-1 feet
    sc.frame_set(f0)
    pw = lambda b: M @ PB[b].head
    lr = pw("L_Hip") - pw("R_Hip"); lr.z = 0
    R = Matrix.Rotation(-math.atan2(lr.y, lr.x), 3, "Z")       # left hip onto +X: face -Y
    feet0 = (pw("L_Ankle") + pw("R_Ankle")) / 2; feet0.z = 0
    ank0 = {s_: pw(f"{s_}_Ankle").z for s_ in "LR"}
    pel0 = pw("Pelvis").z
    # how far the source legs extend at frame 1 (hip-to-ankle over leg length): ours match it
    ext = []
    for s_ in "LR":
        h_, k_, a_ = pw(f"{s_}_Hip"), pw(f"{s_}_Knee"), pw(f"{s_}_Ankle")
        ext.append((a_ - h_).length / ((k_ - h_).length + (a_ - k_).length))
    EXT = min(0.995, sum(ext) / 2)
    n = f1 - f0
    STEP = 2                                                    # keys every 2 source frames (15 fps)
    idx = list(range(0, n + 1, STEP))
    if idx[-1] != n: idx.append(n)
    act = bpy.data.actions.new(name); act.use_fake_user = True; act["frame_end"] = n + 1; act["leg_fk"] = 1
    act["source"] = "Meshy text-to-motion (prime), generated for Hood Hero"
    rig.animation_data_create(); rig.animation_data.action = act
    frames = []; hinge_prev = {}
    for i in idx:
        sc.frame_set(f0 + i)
        pose = {}
        for s, tname, _, _ in MAP:
            Sw = (M @ PB[s].matrix).to_3x3().normalized()
            pose[tname] = R @ Sw @ S0[s].inverted() @ A[tname]
        for su, sl, se, cu, cl, ou, ol in CHAINS:
            Fu, Fl, sgu, sgl, n0 = HINGE[cu]
            j1, j2, j3 = (R @ pw(x) for x in (su, sl, se))
            d1, d2 = j2 - j1, j3 - j2
            nn = d1.normalized().cross(d2.normalized())
            prev = hinge_prev.get(cu, n0)
            nn = prev if nn.length < 0.08 else nn.normalized()
            if nn.dot(prev) < 0: nn = -nn
            hinge_prev[cu] = nn
            pose[cu] = frame(d1, nn * sgu) @ Fu.transposed()
            pose[cl] = frame(d2, nn * sgl) @ Fl.transposed()
        for s_ in "LR":   # half the collar rotation
            q = pose[f"shoulder.{s_}"].to_quaternion()
            pose[f"shoulder.{s_}"] = Quaternion().slerp(q, COLLAR_GAIN).to_matrix()
        # legs: IK targets on the source ankle paths, scaled; knee toward the source's knee
        legs = {}
        for s_ in "LR":
            a_ = pw(f"{s_}_Ankle"); h_ = pw(f"{s_}_Hip"); kn = pw(f"{s_}_Knee")
            rel = R @ (a_ - feet0)
            tgt = Vector((rel.x * k, rel.y * k, OUR_ANKLE_Z + (a_.z - ank0[s_]) * k))
            u_ = (a_ - h_).normalized(); kd = (kn - h_) - u_ * (kn - h_).dot(u_)
            legs[s_] = (tgt, R @ kd, hinge_prev[f"thigh_fk.{s_}"].copy())
        b = bends(pw)
        curls = {key: (b[key][0] - rest_b[key][0], b[key][1] - rest_b[key][1]) for key in b}
        hp = R @ (pw("Pelvis") - feet0)
        pel = Vector((hp.x * k, hp.y * k, OUR_PELVIS_Z + (pw("Pelvis").z - pel0) * k))
        frames.append((i, pose, pel, curls, legs))
    if loop:
        _, p0, l0, c0, g0 = frames[0]; _, pN, lN, cN, gN = frames[-1]
        dq = {tn: (p0[tn].to_quaternion() @ pN[tn].to_quaternion().inverted()) for tn in p0}
        dl = l0 - lN
        for j, (i, pose, pel, curls, legs) in enumerate(frames):
            w = i / n
            legs = {s_: (legs[s_][0] + (g0[s_][0] - gN[s_][0]) * w, legs[s_][1], legs[s_][2]) for s_ in legs}
            for tn in pose: pose[tn] = Quaternion().slerp(dq[tn], w).to_matrix() @ pose[tn]
            curls = {kk: (v[0] + (c0[kk][0] - cN[kk][0]) * w, v[1] + (c0[kk][1] - cN[kk][1]) * w) for kk, v in curls.items()}
            frames[j] = (i, pose, pel + dl * w, curls, legs)
    # Foot lock: generated motion skates. Where a source foot is planted (slow and near its lowest),
    # pin its target at the segment's mean position; ease the correction in and out over EASE keys.
    locked = {}; PLANT = {}
    for s_ in "LR":
        T = [fr_[4][s_][0].copy() for fr_ in frames]; ts = [fr_[0] / 30 for fr_ in frames]
        zmin = min(t.z for t in T)
        sp = []
        for j in range(len(T)):
            j0, j1 = max(0, j - 1), min(len(T) - 1, j + 1)
            sp.append((T[j1] - T[j0]).to_2d().length / max(1e-6, ts[j1] - ts[j0]))
        plant = [sp[j] < LOCK_SPEED and T[j].z < zmin + 0.025 for j in range(len(T))]
        off = [Vector((0, 0, 0)) for _ in T]; segs = []
        j = 0
        while j < len(T):
            if plant[j]:
                e = j
                while e + 1 < len(T) and plant[e + 1]: e += 1
                segs.append((j, e)); j = e + 1
            else: j += 1
        wsum = [0.0] * len(T); pw_ = [0.0] * len(T)
        for a_, e_ in segs:
            m = sum((T[x] for x in range(a_, e_ + 1)), Vector()) / (e_ - a_ + 1)
            for x in range(max(0, a_ - EASE), min(len(T), e_ + EASE + 1)):
                dist = (a_ - x) if x < a_ else (x - e_) if x > e_ else 0
                w = 0.5 + 0.5 * math.cos(math.pi * dist / (EASE + 1)) if dist else 1.0
                d = Vector((m.x - T[x].x, m.y - T[x].y, 0))
                off[x] += d * w; wsum[x] += w; pw_[x] = max(pw_[x], w)
        for x in range(len(T)):
            if wsum[x] > 1: off[x] /= wsum[x]
        PLANT[s_] = pw_
        locked[s_] = sum(e_ - a_ + 1 for a_, e_ in segs) / len(T)
        for x, fr_ in enumerate(frames):
            tgt, kd, ns = fr_[4][s_]
            fr_[4][s_] = (tgt + off[x], kd, ns)
        if loop:   # the lock can leave the first and last plants apart: close the loop again
            dT = frames[0][4][s_][0] - frames[-1][4][s_][0]
            for fr_ in frames:
                tgt, kd, ns = fr_[4][s_]
                fr_[4][s_] = (tgt + dT * (fr_[0] / n), kd, ns)
    for j, fr_ in enumerate(frames):   # a planted foot stays flat: keep only its turn about the vertical
        pose = fr_[1]
        for s_ in "LR":
            c = f"foot_fk.{s_}"; w = PLANT[s_][j]
            if w > 0:
                f = pose[c] @ T0[c] @ Vector((0, 1, 0)); f0_ = T0[c] @ Vector((0, 1, 0)); f.z = f0_.z = 0
                flat = f0_.rotation_difference(f).to_matrix() if f.length > 1e-4 else Matrix.Identity(3)
                pose[c] = pose[c].to_quaternion().slerp(flat.to_quaternion(), w).to_matrix()
    def solve_leg(pose, s_, legs):
        """Two-bone IK from the posed hip to the target, knee in the source's bend direction."""
        tgt, kdir, nsrc = legs[s_]
        Fu, Fl, sgu, sgl, _ = HINGE[f"thigh_fk.{s_}"]
        H = rig.matrix_world @ P[f"thigh_fk.{s_}"].head
        Lu, Ll = LEG
        dv = tgt - H; d = min(dv.length, (Lu + Ll) * 0.9995); u_ = dv.normalized()
        a_ = (Lu * Lu - Ll * Ll + d * d) / (2 * d); h_ = math.sqrt(max(0.0, Lu * Lu - a_ * a_))
        vp = kdir - u_ * kdir.dot(u_)
        vp = vp.normalized() if vp.length > 1e-4 else u_.cross(nsrc).normalized()
        knee = H + u_ * a_ + vp * h_
        d1, d2 = knee - H, H + u_ * d - knee
        nn = d1.normalized().cross(d2.normalized())
        nn = nsrc if nn.length < 0.05 else nn.normalized()
        if nn.dot(nsrc) < 0: nn = -nn
        pose[f"thigh_fk.{s_}"] = frame(d1, nn * sgu) @ Fu.transposed()
        pose[f"shin_fk.{s_}"] = frame(d2, nn * sgl) @ Fl.transposed()
        return dv.length - d                                    # > 0: target out of reach
    def key_all(dz, measure=False, only=None):
        prev, lows, short = {}, [], []
        for j, (i, pose, pel, curls, legs) in enumerate(frames):
            if only is not None and j not in only: continue
            fr = i + 1
            for c in CONTROLS:
                if c.startswith("thigh_fk."): short.append(solve_leg(pose, c[-1], legs))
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
                    pb.keyframe_insert("rotation_quaternion", frame=fr)
                else:
                    e = pb.matrix_basis.to_euler(pb.rotation_mode, prev[c]) if c in prev else pb.rotation_euler.copy()
                    pb.rotation_euler = e; prev[c] = e.copy()
                    pb.keyframe_insert("rotation_euler", frame=fr)
                pb.keyframe_insert("location", frame=fr)
            for (tf, s), (cb, cm) in curls.items():
                g = 0.6 if tf == "thumb" else 1.0
                base = max(-5.0, min(80.0, cb * g)); mid = max(-5.0, min(95.0, cm * g))
                P[f"{tf}.01_master.{s}"].rotation_euler = (0, 0, 0)
                P[f"{tf}.01.{s}"].rotation_euler = (math.radians(base), 0, 0)
                P[f"{tf}.02.{s}"].rotation_euler = (math.radians(mid), 0, 0)
                P[f"{tf}.03.{s}"].rotation_euler = (math.radians(mid * 0.8), 0, 0)
                for nm in (f"{tf}.01_master.{s}", f"{tf}.01.{s}", f"{tf}.02.{s}", f"{tf}.03.{s}"):
                    P[nm].keyframe_insert("rotation_euler", frame=fr)
            if measure:
                bpy.context.view_layer.update(); lows.append(lowest())
        return lows, short
    for pb in P: pb.matrix_basis = Matrix()
    # Pelvis height: at frame 1 our hip-to-ankle distance matches the source's extension.
    key_all(0.0, only={0})
    dzs = []
    for s_ in "LR":
        H = rig.matrix_world @ P[f"thigh_fk.{s_}"].head; tgt = frames[0][4][s_][0]
        hxy = (H - tgt).to_2d().length; want = EXT * (LEG[0] + LEG[1])
        dzs.append(math.sqrt(max(0.0, want * want - hxy * hxy)) - (H.z - tgt.z))
    dz = sum(dzs) / 2
    lows, short = key_all(dz, measure=True)
    # Where the body still dips into the floor (generated foot tilts, steps), lift the pelvis and
    # both foot targets by the dip at that key, spread over the neighbouring keys so it stays smooth.
    if min(lows) < -0.002:
        nk = len(frames); dip = [max(0.0, -l) for l in lows]
        spread = [max(dip[max(0, x - 2):x + 3]) for x in range(nk)]
        lift = [sum(spread[max(0, x - 2):x + 3]) / len(spread[max(0, x - 2):x + 3]) for x in range(nk)]
        lift = [max(a_, b_) for a_, b_ in zip(lift, dip)]
        for x, fr_ in enumerate(frames):
            up = Vector((0, 0, lift[x] + 0.001))
            fr_[2].z += up.z
            for s_ in "LR":
                tgt, kd, ns = fr_[4][s_]; fr_[4][s_] = (tgt + up, kd, ns)
        lows, short = key_all(dz, measure=True)
    act["pelvis_dz"] = round(dz, 4)
    return {"frames": n + 1, "seconds": round(n / 30, 2), "scale": round(k, 3), "pelvis_dz_mm": round(dz * 1000, 1),
            "leg_extension": round(EXT, 3), "lowest_mm": [round(min(lows) * 1000, 1), round(max(lows) * 1000, 1)],
            "max_short_mm": round(max(short) * 1000, 1), "planted": {k_: round(v, 2) for k_, v in locked.items()}, "loop": loop}

report = {}
for P_ in ("upper_arm_parent", "thigh_parent"):
    for s in "LR": P[f"{P_}.{s}"]["IK_FK"] = 1.0
for spec in specs:
    name, rest = spec.split("=", 1)
    loop = rest.endswith(":loop"); path = rest[:-5] if loop else rest
    arm, new, acts = load(path)
    old = bpy.data.actions.get(name)
    if old: bpy.data.actions.remove(old)
    report[name] = retarget(arm, name, loop)
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
    for a in acts: bpy.data.actions.remove(a)
    rig.animation_data.action = None
    print("STEP3G clip", name, json.dumps(report[name]), flush=True)
for s in "LR": P[f"thigh_parent.{s}"]["IK_FK"] = 0.0
for pb in P: pb.matrix_basis = Matrix()
bpy.data.orphans_purge(do_recursive=True)   # the imported FBX meshes, materials and images
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("STEP3G " + json.dumps(report))
