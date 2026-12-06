# Build the playable MC runtime GLB from the Meshy rig, our step-2 textures and the chosen clips.
#   build_mc.py config.json
# config: { "rigged", "textured", "out", "texSize", "skinWarm",
#           "clips": { Name: { "file", "kind": "loop"|"oneshot", "root": "keep"|"strip"|"trend"|"anchor",
#                              "yaw": bool, "cycle": bool, "start": s, "end": s, "phase": "left",
#                              "reverse": bool, "speed": x,        (play backwards / retime)
#                              "exaggerate": {bone-name-part: factor}, "lean": {bone: [axis, deg]},
#                              "bounce": factor } },               (loosen a stiff loop)
#           "plant": {"contact": [ankle_z, toe_z], "speed": m/s|null, "threshold": m},  (ground + foot lock)
#           "grip": ["Right", "Left"], "carry": {"dirs": {bone: world dir}, "sway": k},
#           "prop": { "file", "name", "bone", "fit": clip name, "palm": m, "depth": m } }
# reverse: a draw played backwards is its holster: same waistband, same path, no new motion.
# exaggerate: each bone's rotation is pushed away from its mean pose over the clip by the factor
#   (1 = unchanged), which widens arm swing and counter-rotation without moving the feet's rhythm.
# plant: in-place loops. Lower the hips until the lowest foot reaches the standing contact heights
#   (ankle and toe joint heights in the idle), then pin each stance foot to a straight backward sweep
#   at one speed (the measured mean of both feet, or `speed`), by a two-bone IK on the leg baked to
#   keys. Removes floating feet, foot wobble and left/right stride mismatch, so one playback rate
#   plants both feet. Reports the ground drop and the speed the feet now sweep at.
# grip: once the hand is out in front, line the named hands up with their forearms, thumb up (a
#   pistol grip), twist mostly on the forearm.
# carry: armed locomotion; the right arm holds the gun low, muzzle down, with a share of the
#   clip's own arm swing (see carry_pass).
# prop: a rigid mesh parented to a bone, placed in the palm (barrel along the hand, top toward the
#   thumb); fit names the clip whose last frame is posed while parenting. Clips report "waistband": when the right hand passes
#   the front-right waistband, i.e. when a drawn weapon appears or a holstered one goes away.
# Paths may be relative to the config file. Prints a JSON report: per clip duration, measured ground speed, root removed, loop error.
import bpy, sys, json, math
import numpy as np
from mathutils import Matrix, Quaternion, Vector

import os
cfg = json.load(open(sys.argv[1]))
# Relative paths in the config are relative to the config file.
_here = os.path.dirname(os.path.abspath(sys.argv[1]))
_abs = lambda p: p if os.path.isabs(p) else os.path.normpath(os.path.join(_here, p))
for k in ("rigged", "textured", "out", "blend", "report"):
    if cfg.get(k): cfg[k] = _abs(cfg[k])
if cfg.get("prop"): cfg["prop"]["file"] = _abs(cfg["prop"]["file"])
for c in cfg["clips"].values(): c["file"] = _abs(c["file"])
report = {}
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
FPS = 30
sc.render.fps = FPS

# ---------------------------------------------------------------- material (textures + fixes)
bpy.ops.import_scene.gltf(filepath=cfg["textured"])
mat = [o for o in bpy.data.objects if o.type == "MESH"][0].data.materials[0]
mat.name = "MC"
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
size = cfg.get("texSize", 2048)
for img in bpy.data.images:
    if img.size[0] > size: img.scale(size, size)
bsdf = [n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"][0]
mr_size = cfg.get("mrSize")
if mr_size:
    orm = bsdf.inputs["Roughness"].links[0].from_node.inputs[0].links[0].from_node.image
    if orm.size[0] > mr_size: orm.scale(mr_size, mr_size); orm.pack()
base = bsdf.inputs["Base Color"].links[0].from_node.image
b = np.array(base.pixels[:], dtype=np.float32).reshape(-1, 4)
r, g, bl = b[:, 0].copy(), b[:, 1].copy(), b[:, 2].copy()
lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl
skin = ((r > g * 1.08) & (g > bl * 1.02) & (lum > 0.3) & (lum < 0.85)).astype(np.float32)
w = cfg.get("skinWarm", [0.04, 0.08, 0.16])
b[:, 0] = r * (1 - w[0] * skin); b[:, 1] = g * (1 - w[1] * skin); b[:, 2] = bl * (1 - w[2] * skin)
base.pixels.foreach_set(b.ravel()); base.pack()
report["skinShare"] = round(float(skin.mean()), 3)

# ---------------------------------------------------------------- rigged body
bpy.ops.import_scene.gltf(filepath=cfg["rigged"])
arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
body = [o for o in bpy.data.objects if o.type == "MESH" and o.vertex_groups][0]
for o in list(bpy.data.objects):
    if o not in (arm, body): bpy.data.objects.remove(o)
arm.name = "MC_Rig"; body.name = "Body"
body.data.materials.clear(); body.data.materials.append(mat)
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
arm.animation_data_clear()
bones = [pb.name for pb in arm.pose.bones]
for pb in arm.pose.bones: pb.rotation_mode = "QUATERNION"
hips = arm.pose.bones["Hips"]
M_obj = arm.matrix_world.to_quaternion()
M_hip = arm.data.bones["Hips"].matrix_local.to_quaternion()
B = (M_obj @ M_hip)                       # hips local -> world rotation (rest frame)
Bm = arm.matrix_world.to_3x3() @ arm.data.bones["Hips"].matrix_local.to_3x3()  # with scale, for locations

def sample(path):
    """Import a clip file and sample every bone's local rot and hips loc at 30 fps."""
    before, objs = set(bpy.data.actions), set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    src = [o for o in set(bpy.data.objects) - objs if o.type == "ARMATURE"][0]
    act = [a for a in bpy.data.actions if a not in before][0]
    # glTF import keys at scene fps; read the action's real duration in seconds.
    f0, f1 = act.frame_range
    dur = (f1 - f0) / sc.render.fps
    n = int(round(dur * FPS)) + 1
    rots = np.zeros((n, len(bones), 4)); loc = np.zeros((n, 3)); feet = np.zeros((n, 2, 3)); waist = np.zeros((n, 2, 3))
    for i in range(n):
        sc.frame_set(int(f0), subframe=0.0)
        fr = f0 + i * (f1 - f0) / max(1, n - 1)
        sc.frame_set(int(fr), subframe=fr - int(fr))
        for j, bn in enumerate(bones):
            pb = src.pose.bones.get(bn)
            q = pb.rotation_quaternion if pb else Quaternion()
            rots[i, j] = tuple(q)
        loc[i] = tuple(src.pose.bones["Hips"].location)
        for k, f in enumerate(("LeftFoot", "RightFoot")):
            feet[i, k] = tuple(src.matrix_world @ src.pose.bones[f].head)
        # Distance from the right hand to the front-right waistband (forward is -Y, up +Z).
        hand = src.matrix_world @ src.pose.bones["RightHand"].head
        hip = src.matrix_world @ src.pose.bones["RightUpLeg"].head
        waist[i] = (tuple(hand), tuple(hip))
    for o in set(bpy.data.objects) - objs: bpy.data.objects.remove(o)
    bpy.data.actions.remove(act)
    return rots, loc, feet, dur, waist

def world_loc(loc):  # hips local location -> world-space offset (metres)
    return np.array([tuple(Bm @ Vector(l)) for l in loc])

def local_loc(wl):
    inv = Bm.inverted()
    return np.array([tuple(inv @ Vector(v)) for v in wl])

def yaw_of(q):
    """Facing yaw (radians about world Z) of the hips for a local rotation q."""
    W = B @ Quaternion(q)
    f = W @ (B.inverted() @ Vector((0, -1, 0)))
    return math.atan2(f.x, -f.y)

def pose_err(rots, i, j):
    return float(np.mean(np.minimum(np.linalg.norm(rots[i] - rots[j], axis=1), np.linalg.norm(rots[i] + rots[j], axis=1))))

clips_out = {}
for name, c in cfg["clips"].items():
    rots, loc, feet, dur, waist = sample(c["file"])
    n = len(rots)
    t = np.arange(n) / FPS
    wl = world_loc(loc)
    info = {"source": c["file"].split("/")[-1], "sourceSeconds": round(dur, 3)}
    # Optional window.
    a = int(round(c.get("start", 0) * FPS)); e = int(round(c.get("end", dur) * FPS)) + 1
    rots, wl, feet, t, waist = rots[a:e], wl[a:e], feet[a:e], t[a:e] - t[a], waist[a:e]
    if c.get("reverse"):
        rots, wl, feet, waist = rots[::-1].copy(), wl[::-1].copy(), feet[::-1].copy(), waist[::-1].copy()
        info["reversed"] = True
    if c.get("speed", 1) != 1:
        # Resample at the new rate: nlerp between neighbouring frames (sign-matched), lerp the rest.
        n0 = len(rots); src_t = np.linspace(0, n0 - 1, int(round((n0 - 1) / c["speed"])) + 1)
        i0 = np.floor(src_t).astype(int).clip(0, n0 - 1); i1 = (i0 + 1).clip(0, n0 - 1); f = (src_t - i0)[:, None]
        q1 = rots[i1] * np.sign(np.sum(rots[i0] * rots[i1], axis=2, keepdims=True) + 1e-9)
        rots = rots[i0] * (1 - f[:, :, None]) + q1 * f[:, :, None]
        rots /= np.linalg.norm(rots, axis=2, keepdims=True)
        wl = wl[i0] * (1 - f) + wl[i1] * f
        feet = feet[i0] * (1 - f[:, :, None]) + feet[i1] * f[:, :, None]
        waist = waist[i0] * (1 - f[:, :, None]) + waist[i1] * f[:, :, None]
        info["speed"] = c["speed"]
    travel = wl[-1, :2] - wl[0, :2]
    if c.get("cycle"):
        # Find the period: the frame offset (0.4-1.4 s) where the pose best repeats, from the middle.
        n = len(rots); best = None
        for p in range(int(0.4 * FPS), min(int(1.4 * FPS), n // 2)):
            for s in range(int(c.get('cycleFrom', 0.3) * FPS), n - p, 2):
                err = pose_err(rots, s, s + p)
                if best is None or err < best[0]: best = (err, s, p)
        err, s, p = best
        speed = float(np.linalg.norm(wl[s + p, :2] - wl[s, :2]) / (p / FPS))
        rots, wl, feet, t = rots[s:s + p + 1], wl[s:s + p + 1], feet[s:s + p + 1], t[s:s + p + 1] - t[s]
        info.update(cycleFrames=p, cycleError=round(err, 4), travelSpeed=round(speed, 3))
    # Root motion.
    root = c.get("root", "keep")
    if root == "anchor":      # standing actions: keep the pelvis shift, start at the rest position
        info["rootTravel"] = [round(float(v), 2) for v in travel]
        wl[:, :2] -= wl[0, :2]
    if root in ("strip", "trend"):
        n = len(wl)
        if root == "trend":   # remove steady travel only, keep bounce and sway
            lin = wl[0, :2] + np.outer(np.arange(n) / max(1, n - 1), wl[-1, :2] - wl[0, :2])
            wl[:, :2] -= lin - wl[0, :2]
        else:                 # remove all horizontal hips travel
            wl[:, :2] = wl[0, :2]
        wl[:, :2] -= wl[0, :2]  # centre on the rest position (hips local location 0)
        info["rootRemoved"] = [round(float(v), 2) for v in travel]
    if c.get("yaw"):
        y0 = yaw_of(rots[0, bones.index("Hips")])
        hi = bones.index("Hips")
        for i in range(len(rots)):
            dy = yaw_of(rots[i, hi]) - y0
            Rz = Quaternion((0, 0, 1), -dy)
            rots[i, hi] = tuple(B.inverted() @ Rz @ B @ Quaternion(rots[i, hi]))
        info["yawRemovedDeg"] = round(math.degrees(dy), 1)
    if c.get("exaggerate") or c.get("lean"):
        for j, bn in enumerate(bones):
            fct = max([v for k, v in (c.get("exaggerate") or {}).items() if k in bn] or [1.0])
            lean = (c.get("lean") or {}).get(bn)
            if fct == 1.0 and not lean: continue
            q = rots[:, j] * np.sign(rots[:, j] @ rots[0, j] + 1e-9)[:, None]
            mean = Quaternion(q.mean(axis=0)).normalized()
            for i in range(len(rots)):
                d = mean.inverted() @ Quaternion(rots[i, j])
                ax, ang = d.to_axis_angle()
                if ang > math.pi: ang -= 2 * math.pi
                out = mean @ Quaternion(ax, ang * fct)
                if lean: out = out @ Quaternion(Vector(lean[0]), math.radians(lean[1]))
                rots[i, j] = tuple(out)
        info["exaggerated"] = c.get("exaggerate")
    if c.get("bounce"):
        z = wl[:, 2]; wl[:, 2] = z.mean() + (z - z.mean()) * c["bounce"]
    # Loops: start on the left foot's forward-most frame, so walk and run blend in phase.
    if c.get("kind") == "loop":
        if c.get("phase") == "left":
            core = len(rots) - 1
            k = int(np.argmin(feet[:core, 0, 1]))  # forward is -Y
            idx = list(range(k, core)) + list(range(0, k)) + [k]
            rots, wl = rots[idx], wl[idx]
            if root != "keep":
                pass
            info["phaseShiftFrames"] = k
        # Make last == first exactly (blend the final 4 frames toward frame 0).
        m = min(4, len(rots) - 1)
        for i in range(1, m + 1):
            f = i / m
            rots[-1 - m + i] = rots[-1 - m + i] * (1 - f) + rots[0] * f * np.sign(np.sum(rots[-1 - m + i] * rots[0]) or 1)
            wl[-1 - m + i] = wl[-1 - m + i] * (1 - f) + wl[0] * f
        rots /= np.linalg.norm(rots, axis=2, keepdims=True)
        info["loopSeam"] = round(pose_err(rots, 0, len(rots) - 1), 5)
    # Ground speed for loops: planted foot's backward speed (in-place clips) or travel (moving clips).
    if c.get("kind") == "loop" and "travelSpeed" not in info:
        fz = feet[:, :, 2]; fy = feet[:, :, 1]
        v = []
        for k in range(2):
            low = fz[:, k] < fz[:, k].min() + 0.03
            d = np.diff(fy[:, k]) * FPS
            pl = low[1:] & low[:-1]
            if pl.any(): v.append(float(np.median(d[pl])))
        info["footSpeed"] = round(abs(np.mean(v)), 3) if v else None
    info["seconds"] = round((len(rots) - 1) / FPS, 3)
    if c.get("kind") == "oneshot" and name.startswith(("Draw", "Holster")):
        # The grab: where the hand pauses at the waistband just before it moves out in front of the
        # body (more than 30 cm forward of the hip; forward is -Y). A holster is searched on its
        # time-reversed frames, so its moment is the hand's arrival back at the waistband.
        hand, hip = waist[:, 0], waist[:, 1]
        hold = name.startswith("Holster")
        out = hip[:, 1] - hand[:, 1]
        out = out[::-1] if hold else out
        hv = np.linalg.norm(np.diff(hand[::-1] if hold else hand, axis=0), axis=1) * FPS
        rise = int(np.argmax(out > 0.3)) if (out > 0.3).any() else len(out) - 1
        lo = max(0, rise - int(0.8 * FPS))
        k = lo + int(np.argmin(hv[lo:max(lo + 1, rise)]))
        if hold: k = len(out) - 1 - k
        info["waistband"] = round(k / FPS, 3)
    # Write the action.
    act = bpy.data.actions.new(name); act.use_fake_user = True
    arm.animation_data_create(); arm.animation_data.action = act
    ll = local_loc(wl)
    for i in range(len(rots)):
        for j, bn in enumerate(bones):
            pb = arm.pose.bones[bn]
            pb.rotation_quaternion = Quaternion(rots[i, j])
            pb.keyframe_insert("rotation_quaternion", frame=i)
        hips.location = Vector(ll[i])
        hips.keyframe_insert("location", frame=i)
    for fc in act.fcurves if hasattr(act, "fcurves") else []:
        for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
    clips_out[name] = act
    report[name] = info


def plant_pass(name, act, pc):
    """Ground an in-place loop and lock its stance feet (see header)."""
    arm.animation_data.action = act
    f0, f1 = (int(v) for v in act.frame_range)
    frames = list(range(f0, f1 + 1)); n = len(frames)
    ca, ct = pc.get("contact", [0.138, 0.008])
    thr = pc.get("threshold", 0.025)
    def feet():
        A, T = {"Left": [], "Right": []}, {"Left": [], "Right": []}
        for f in frames:
            sc.frame_set(f)
            for sd in A:
                A[sd].append((arm.matrix_world @ arm.pose.bones[sd + "Foot"].head).copy())
                T[sd].append((arm.matrix_world @ arm.pose.bones[sd + "ToeBase"].head).copy())
        return A, T
    A, T = feet()
    drop = min(min(a.z - ca, t.z - ct) for sd in A for a, t in zip(A[sd], T[sd]))
    dl = Bm.inverted() @ Vector((0, 0, -drop))
    for f in frames:
        sc.frame_set(f)
        hips.location = hips.location + dl
        hips.keyframe_insert("location", frame=f)
    A, T = feet()
    # Contact windows per foot (cyclic: the last frame repeats the first).
    m = n - 1
    win = {}
    for sd in A:
        low = [min(A[sd][i].z - ca, T[sd][i].z - ct) < thr for i in range(m)]
        if all(low) or not any(low): win[sd] = []; continue
        k = low.index(False); runs, cur = [], []
        for j in range(m):
            i = (k + j) % m
            if low[i]: cur.append(k + j)
            elif cur: runs.append(cur); cur = []
        if cur: runs.append(cur)
        win[sd] = [r for r in runs if len(r) >= 3]
    sweep = []
    for sd in A:
        for r in win[sd]:
            ys = [A[sd][i % m].y for i in r]
            sweep.append((ys[-1] - ys[0]) / ((len(r) - 1) / FPS))  # +Y is backward
    v = pc.get("speed") or float(np.mean(sweep))
    # IK targets: ankle on a straight backward line through its mid-stance spot; original height.
    tgt = {sd: [None] * n for sd in A}; wt = {sd: [0.0] * n for sd in A}
    ease = 3
    for sd in A:
        for r in win[sd]:
            mid = r[len(r) // 2]; am = A[sd][mid % m]
            xs = float(np.mean([A[sd][i % m].x for i in r]))
            for j in range(r[0] - ease, r[-1] + ease + 1):
                i = j % m
                w = 1.0 if r[0] <= j <= r[-1] else 1 - (min(abs(j - r[0]), abs(j - r[-1])) / (ease + 1))
                z = A[sd][i].z
                if pc.get("press"): z = ca + max(0.0, z - ca) * (1 - pc["press"])  # stance ankle onto the ground
                p = Vector((xs, am.y + v * (j - mid) / FPS, z))
                if w > wt[sd][i]: wt[sd][i], tgt[sd][i] = w, p
        wt[sd][m], tgt[sd][m] = wt[sd][0], tgt[sd][0]
    # Analytic two-bone IK in armature space (the object carries a 0.01 scale, so never world):
    # keep the knee's bend plane, then restore the foot's own orientation so it lands as it did.
    Wi = arm.matrix_world.inverted()
    for i, f in enumerate(frames):
        sc.frame_set(f)
        for sd in A:
            w = wt[sd][i]
            if w <= 0 or tgt[sd][i] is None: continue
            ct = pc.get("contact", [0.138, 0.008])[1]
            up, lg, ft = (arm.pose.bones[sd + k] for k in ("UpLeg", "Leg", "Foot"))
            Mfoot = ft.matrix.copy()
            H, K, An = up.head.copy(), lg.head.copy(), ft.head.copy()
            T = An.lerp(Wi @ tgt[sd][i], w)
            l1, l2 = (K - H).length, (An - K).length
            d = min(max((T - H).length, abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4)
            u = (T - H).normalized()
            pole = (K - H) - u * (K - H).dot(u)
            if pole.length < 1e-6: continue
            pole.normalize()
            ka = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
            K2 = H + u * ka + pole * math.sqrt(max(0.0, l1 * l1 - ka * ka))
            def turn(pb, pivot, v0, v1):
                R = v0.rotation_difference(v1).to_matrix().to_4x4()
                pb.matrix = Matrix.Translation(pivot) @ R @ Matrix.Translation(-pivot) @ pb.matrix
                bpy.context.view_layer.update()
            turn(up, H, K - H, K2 - H)
            turn(lg, K2, ft.head - K2, (H + u * d) - K2)
            Mf = Mfoot.copy(); Mf.translation = ft.head
            ft.matrix = Mf
            bpy.context.view_layer.update()
            if pc.get("flatten"):
                # Bring the toe joint down toward its standing height: pitch the foot about the ankle.
                W3 = arm.matrix_world.to_3x3(); toe = arm.pose.bones[sd + "ToeBase"]
                vw = W3 @ (toe.head - ft.head); tz = (arm.matrix_world @ toe.head).z
                dz = w * pc["flatten"] * max(0.0, tz - ct)
                r = math.hypot(vw.y, vw.z)
                if dz > 0 and r > 1e-6:
                    vz = max(-r * 0.98, vw.z - dz)
                    th = math.atan2(vz, math.copysign(math.sqrt(r * r - vz * vz), vw.y)) - math.atan2(vw.z, vw.y)
                    Rw = Matrix.Rotation(th, 3, "X")
                    Ra = (W3.inverted() @ Rw @ W3).to_4x4()
                    ft.matrix = Matrix.Translation(ft.head) @ Ra @ Matrix.Translation(-ft.head) @ ft.matrix
                    bpy.context.view_layer.update()
            for pb in (up, lg, ft):
                pb.keyframe_insert("rotation_quaternion", frame=f)
    A, T = feet()
    res = []
    for sd in A:
        for r in win[sd]:
            ys = [A[sd][i % m].y for i in r]
            res.append(float(np.std(np.diff(ys) * FPS - v)))
    report[name]["plant"] = {"drop": round(drop, 3), "speed": round(v, 3), "sweepBefore": [round(x, 2) for x in sweep],
                             "contacts": {sd: len(win[sd]) for sd in win}, "residual": round(float(np.mean(res or [0])), 3)}

def smooth(a, b, x):
    x = min(1.0, max(0.0, (x - a) / (b - a))); return x * x * (3 - 2 * x)

def grip_pass(name, act, sides):
    # Pistol grip: the source motion had no weapon, so its wrists end flat or bent up. Once the
    # hand is out in front of the body (blended in from 15 to 35 cm forward of the hip, so a
    # reversed draw blends out the same way), the hand lines up with the forearm, thumb up, palm
    # facing in. Most of the twist goes on the forearm, under the sleeve, not the bare wrist.
    arm.animation_data.action = act
    # Bone matrices are in armature space (the armature object carries a scale), so solve there.
    W = arm.matrix_world
    up = (W.inverted().to_3x3() @ Vector((0, 0, 1))).normalized()
    for i in range(int(act.frame_range[0]), int(act.frame_range[1]) + 1):
        sc.frame_set(i); bpy.context.view_layer.update()
        hip = W @ arm.pose.bones["RightUpLeg"].head
        for side in sides:
            fa, hd = arm.pose.bones[side + "ForeArm"], arm.pose.bones[side + "Hand"]
            w = smooth(0.15, 0.35, hip.y - (W @ hd.head).y)
            if w <= 0: continue
            Rf = fa.matrix.to_quaternion(); Rh = hd.matrix.to_quaternion()
            aim = (Rf @ Vector((0, 1, 0))).normalized()
            thumb = (up - aim * up.dot(aim)).normalized()
            # Meshy hands: Y along the hand, Z the thumb side, X the back of the hand.
            Z = thumb; X = aim.cross(Z)
            want = Matrix((X, aim, Z)).transposed().to_quaternion()
            if want.dot(Rh) < 0: want.negate()
            target = Rh.slerp(want, w)
            # Move 60% of the hand's twist (about the forearm's axis) onto the forearm.
            rest = (fa.bone.matrix_local.to_quaternion().inverted() @ hd.bone.matrix_local.to_quaternion())
            d = rest.inverted() @ (Rf.inverted() @ target)
            tw = Quaternion((d.w, 0, d.y, 0)).normalized()
            ax, ang = tw.to_axis_angle()
            if ang > math.pi: ang -= 2 * math.pi
            Mf = (Rf @ Quaternion(ax, ang * 0.6)).to_matrix().to_4x4(); Mf.translation = fa.matrix.translation
            fa.matrix = Mf; bpy.context.view_layer.update()
            Mh = target.to_matrix().to_4x4(); Mh.translation = hd.matrix.translation
            hd.matrix = Mh; bpy.context.view_layer.update()
            fa.keyframe_insert("rotation_quaternion", frame=i); hd.keyframe_insert("rotation_quaternion", frame=i)
    report[name]["grip"] = sides

def carry_pass(name, act, cc):
    # Armed locomotion: the right arm carries the gun low at the side, muzzle down. Upper arm and
    # forearm are swung to fixed carry directions (world, the character faces -Y, his right is
    # -X) keeping a share ("sway") of the clip's own swing so the arm still moves with the stride;
    # then the hand lines up with the forearm, thumb forward, so the barrel points down the arm.
    arm.animation_data.action = act
    W = arm.matrix_world; Wi3 = W.inverted().to_3x3()
    dirs = {b: (Wi3 @ Vector(v)).normalized() for b, v in cc["dirs"].items()}
    fwd = (Wi3 @ Vector((0, -1, 0))).normalized()
    sway = cc.get("sway", 0.3)
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    orig = {b: [] for b in dirs}
    for i in range(f0, f1 + 1):
        sc.frame_set(i); bpy.context.view_layer.update()
        for b in dirs: orig[b].append(arm.pose.bones[b].matrix.col[1].to_3d().normalized())
    mean = {b: sum(v, Vector()).normalized() for b, v in orig.items()}
    for k, i in enumerate(range(f0, f1 + 1)):
        sc.frame_set(i); bpy.context.view_layer.update()
        for b in dirs:                                   # parent first (config order)
            pb = arm.pose.bones[b]
            want = (dirs[b] + (orig[b][k] - mean[b]) * sway).normalized()
            M = pb.matrix.copy(); cur = M.col[1].to_3d().normalized()
            R = cur.rotation_difference(want).to_matrix().to_4x4()
            N = R @ M.to_3x3().to_4x4(); N.translation = M.translation
            pb.matrix = N; bpy.context.view_layer.update()
            pb.keyframe_insert("rotation_quaternion", frame=i)
        fa, hd = arm.pose.bones["RightForeArm"], arm.pose.bones["RightHand"]
        aim = fa.matrix.col[1].to_3d().normalized()
        aim = (aim + fwd * cc.get("tip", 0.0)).normalized()           # wrist tips the muzzle forward
        Z = (fwd - aim * fwd.dot(aim)).normalized(); X = aim.cross(Z)   # thumb forward
        Mh = Matrix((X, aim, Z)).transposed().to_4x4(); Mh.translation = hd.matrix.translation
        hd.matrix = Mh; bpy.context.view_layer.update()
        hd.keyframe_insert("rotation_quaternion", frame=i)
    report[name]["carry"] = True

for name, c in cfg["clips"].items():
    if c.get("plant") is not None: plant_pass(name, clips_out[name], c["plant"])
    if c.get("grip"): grip_pass(name, clips_out[name], c["grip"])
    if c.get("carry"): carry_pass(name, clips_out[name], c["carry"])

prop = cfg.get("prop")
if prop:
    # Pose the fit clip's last frame, put the prop in the palm (barrel along the hand, top up),
    # then parent it to the bone keeping that placement.
    act = clips_out[prop["fit"]]
    arm.animation_data.action = act
    sc.frame_set(int(act.frame_range[1]))
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=prop["file"])
    gun = [o for o in set(bpy.data.objects) - before if o.type == "MESH"][0]
    for o in set(bpy.data.objects) - before:
        if o is not gun: bpy.data.objects.remove(o)
    gun.name = prop.get("name", gun.name)
    # In the hand's frame (Y along the hand, Z the thumb side, -X the palm): barrel along the
    # hand, top toward the thumb, grip centre just off the palm.
    pb = arm.pose.bones[prop["bone"]]
    Mh = arm.matrix_world @ pb.matrix
    Xh, Yh, Zh = (Mh.col[k].to_3d().normalized() for k in range(3))
    fwd, up = Yh, Zh; side = fwd.cross(up)
    M = Matrix((side, fwd, up)).transposed().to_4x4()      # gun +X side, +Y barrel, +Z up
    M.translation = Mh.translation + Yh * prop.get("palm", 0.07) - Xh * prop.get("depth", 0.025)
    gun.parent = arm; gun.parent_type = "BONE"; gun.parent_bone = prop["bone"]
    bpy.context.view_layer.update()
    gun.matrix_world = M
    report["prop"] = {"name": gun.name, "bone": prop["bone"], "fit": prop["fit"]}
arm.animation_data.action = None
for name, act in clips_out.items():
    tr = arm.animation_data.nla_tracks.new(); tr.name = name
    tr.strips.new(name, 0, act); tr.mute = True
# Rest pose for export.
for pb in arm.pose.bones:
    pb.rotation_quaternion = Quaternion(); pb.location = Vector()
for img in list(bpy.data.images):
    if img.users == 0: bpy.data.images.remove(img)
bpy.ops.export_scene.gltf(filepath=cfg["out"], export_format="GLB", export_animation_mode="NLA_TRACKS",
                          export_image_format="AUTO", export_def_bones=False, export_yup=True)
if cfg.get("blend"):
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=cfg["blend"], compress=True)
print("REPORT " + json.dumps(report))
if cfg.get("report"): json.dump(report, open(cfg["report"], "w"), indent=2)
