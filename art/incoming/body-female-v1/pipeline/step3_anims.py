# Step 3: rig-validation animations, authored on the Rigify controls (legs IK, arms FK).
#   python step3_anims.py step2.blend out.blend
#   python step3_anims.py --only AimOneHand,AimRaised rig.blend out.blend
# --only rebuilds just the named clips on an existing rig file (e.g. source/body_male_v1_rig.blend,
# which already holds the motion-capture clips) and keeps every other action as it is.
# These are rig and deformation tests, not gameplay content. Locomotion loops are in place: each
# stance foot sweeps back in a straight line at the clip's ground speed, so a host that moves the
# character at that speed keeps the feet planted. 30 fps.
# Axes: forward -Y, up +Z, the character's left +X. FK limb controls bend forward on +X.
import bpy, sys, math, json
from mathutils import Matrix, Quaternion, Vector, Euler
src, out = sys.argv[-2], sys.argv[-1]
ONLY = set(sys.argv[sys.argv.index("--only") + 1].split(",")) if "--only" in sys.argv else None
SKIP = [False]
exec(open(__file__.rsplit("/", 1)[0] + "/mpfb_boot.py").read())
bpy.ops.wm.open_mainfile(filepath=src)
sc = bpy.context.scene; sc.render.fps = 30
rig = bpy.data.objects["BodyRig"]; P = rig.pose.bones
for s in "LR":
    P[f"upper_arm_parent.{s}"]["IK_FK"] = 1.0; P[f"upper_arm_parent.{s}"]["IK_Stretch"] = 0.0
    P[f"thigh_parent.{s}"]["IK_FK"] = 0.0; P[f"thigh_parent.{s}"]["IK_Stretch"] = 0.0
P["torso"]["head_follow"] = 1.0; P["torso"]["neck_follow"] = 1.0
CTRL = ["torso", "hips", "chest", "neck", "head"] + [f"{b}.{s}" for s in "LR" for b in (
    "shoulder", "upper_arm_fk", "forearm_fk", "hand_fk", "foot_ik", "foot_heel_ik", "thigh_ik_target")]
FINGERS = [f"{f}.{s}" for s in "LR" for f in ("f_index.01_master", "f_middle.01_master", "f_ring.01_master", "f_pinky.01_master", "thumb.01_master")]
# The masters bend only the base knuckle; the .02 and .03 controls curl the rest (positive X flexes).
FINGERS += [f"{f}.0{j}.{s}" for s in "LR" for f in ("f_index", "f_middle", "f_ring", "f_pinky", "thumb") for j in (2, 3)]
def grip(p, side, base, mid, tip, fingers=("f_index", "f_middle", "f_ring", "f_pinky")):
    """Curl fingers: base knuckle (master), middle and end joints, in degrees."""
    for f_ in fingers:
        p[f"{f_}.01_master.{side}"] = {"eul": (base, 0, 0)}; p[f"{f_}.02.{side}"] = {"eul": (mid, 0, 0)}; p[f"{f_}.03.{side}"] = {"eul": (tip, 0, 0)}
def gun_hand(p):
    """Right hand on a pistol: three fingers round the grip, index along the frame, thumb down the side."""
    grip(p, "R", 75, 80, 50, fingers=("f_middle", "f_ring", "f_pinky"))
    grip(p, "R", 8, 15, 10, fingers=("f_index",))
    grip(p, "R", 0, 20, 15, fingers=("thumb",))
for c in CTRL + FINGERS:
    P[c].rotation_mode = "XYZ" if c.split(".")[0] in ("forearm_fk", "hand_fk") or c in FINGERS else "QUATERNION"
REST = {c: P[c].bone.matrix_local.to_3x3() for c in CTRL}
MIRROR = {"L": 1, "R": -1}

def wq(c, rots):
    """World-axis rotations [(axis, deg), ...] as the control's local quaternion."""
    R = Matrix.Identity(3)
    for ax, d in rots: R = Matrix.Rotation(math.radians(d), 3, ax) @ R
    q = (REST[c].inverted() @ R @ REST[c]).to_quaternion()
    return q

def dirq(c, d, twist=0.0):
    """Upper arm aimed along body-frame direction d (left-side convention), twisted about itself."""
    y = REST[c] @ Vector((0, 1, 0))
    q = y.rotation_difference(Vector(d).normalized()).to_matrix()
    return (REST[c].inverted() @ q @ REST[c]).to_quaternion() @ Quaternion((0, 1, 0), math.radians(twist))

def swing(a, out=0.14):
    """Hanging arm swung forward by a degrees (negative: back)."""
    r = math.radians(a)
    return (out, -math.sin(r), -math.cos(r))

def _rest_bend(a, b):
    A = rig.data.bones[a]; B = rig.data.bones[b]
    return math.degrees((A.tail_local - A.head_local).angle(B.tail_local - B.head_local))
ELBOW_REST = _rest_bend("ORG-upper_arm.L", "ORG-forearm.L")   # MPFB rest arms are bent ~46 deg

# ------------------------------------------------------------ reach: place a hand, solve the arm
# A pose may give "upper_arm_fk.X": {"reach": {"wrist": (x, y, z), "pole": elbow direction,
#   "hand_y": where the hand points (for a gun hand: the barrel), "hand_x": the hand's local X (for
#   the right hand -X is out of the palm, the left hand +X; +Z toward the thumb on both)}}, all in body space (armature, metres).
# The arm is solved as a two-bone chain and set on the FK controls by world rotation.
def _frame(y, xhint):
    y = Vector(y).normalized(); x = Vector(xhint); x = (x - y * x.dot(y)).normalized(); z = x.cross(y)
    return Matrix((x, y, z)).transposed()
ARM = {}
for s_ in "LR":
    U, F, H = (rig.data.bones[f"ORG-{b}.{s_}"] for b in ("upper_arm", "forearm", "hand"))
    Fu = _frame(U.matrix_local.col[1].to_3d(), U.matrix_local.col[0].to_3d())
    Ff = _frame(F.matrix_local.col[1].to_3d(), F.matrix_local.col[0].to_3d())
    Fh = _frame(H.matrix_local.col[1].to_3d(), H.matrix_local.col[0].to_3d())
    n0 = Fu.col[1].cross(Ff.col[1]).normalized()
    ARM[s_] = dict(Fu=Fu, Ff=Ff, Fh=Fh, L1=U.length, L2=F.length, su=1 if n0.dot(Fu.col[0]) > 0 else -1,
                   sf=1 if n0.dot(Ff.col[0]) > 0 else -1)
LANDMARK = {"eye_z": rig.data.bones["ORG-spine.006"].head_local.z + 0.09,
            "shoulder_R": rig.data.bones["ORG-upper_arm.R"].head_local.copy(),
            "shoulder_L": rig.data.bones["ORG-upper_arm.L"].head_local.copy()}
SOLVED = {}
def _solve(side, S, r):
    A = ARM[side]; W = S + Vector(r["wrist"]) if r.get("rel") else Vector(r["wrist"]); d = W - S; L = min(d.length, A["L1"] + A["L2"] - 1e-3)
    u = d.normalized(); a = (A["L1"] ** 2 - A["L2"] ** 2 + L * L) / (2 * L); h = math.sqrt(max(0.0, A["L1"] ** 2 - a * a))
    p = Vector(r["pole"]); q = (p - u * p.dot(u)).normalized(); E = S + u * a + q * h
    d1, d2 = E - S, S + u * L - E
    n = d1.normalized().cross(d2.normalized()).normalized()
    SOLVED[f"upper_arm_fk.{side}"] = _frame(d1, n * A["su"]) @ A["Fu"].transposed()
    SOLVED[f"forearm_fk.{side}"] = _frame(d2, n * A["sf"]) @ A["Ff"].transposed()
    SOLVED[f"hand_fk.{side}"] = _frame(r["hand_y"], r["hand_x"]) @ A["Fh"].transposed()

def key(f, pose, interp="BEZIER"):
    """pose: {ctrl: {"loc": world (x, y, z) offset, "rot": [(world axis, deg)], "eul": local (x, y, z) deg}}.
    Controls not named go back to rest. Side "s" controls: write "upper_arm_fk.S" for both, mirrored."""
    if SKIP[0]: return
    # Evaluate at this frame: the reach solver reads the posed parents after a depsgraph update, which
    # re-applies the action at the scene's frame. At any other frame it read that frame's torso and chest.
    sc.frame_set(f)
    full = {}
    for c, v in pose.items():
        if c.endswith(".S"):
            for s in "LR":
                m = MIRROR[s]; vv = dict(v)
                if "loc" in v: x, y, z = v["loc"]; vv["loc"] = (x * m, y, z)
                if "rot" in v: vv["rot"] = [(a, d if a == "X" else d * m) for a, d in v["rot"]]
                if "eul" in v: x, y, z = v["eul"]; vv["eul"] = (x, y * m, z * m)
                if "dir" in v: x, y, z = v["dir"]; vv["dir"] = (x * m, y, z); vv["twist"] = v.get("twist", 0) * m
                full.setdefault(c[:-2] + "." + s, vv)
        else: full[c] = v
    SOLVED.clear()
    for c in CTRL + FINGERS:
        pb = P[c]; v = full.get(c, {})
        pb.location = REST[c].inverted() @ Vector(v.get("loc", (0, 0, 0))) if c in REST else Vector((0, 0, 0))
        if "reach" in v:                                   # solve this arm from its shoulder as posed now
            bpy.context.view_layer.update(); _solve(c[-1], P[c].head.copy(), v["reach"])
        if c in SOLVED:
            bpy.context.view_layer.update()
            pb.matrix = Matrix.Translation(pb.matrix.translation.copy()) @ (SOLVED[c] @ REST[c]).to_4x4()
            pb.keyframe_insert("rotation_quaternion" if pb.rotation_mode == "QUATERNION" else "rotation_euler", frame=f)
            pb.keyframe_insert("location", frame=f)
            continue
        if pb.rotation_mode == "QUATERNION":
            pb.rotation_quaternion = dirq(c, v["dir"], v.get("twist", 0)) if "dir" in v else wq(c, v.get("rot", []))
            pb.keyframe_insert("rotation_quaternion", frame=f)
        else:
            e = list(v.get("eul", (0, 0, 0)))
            if c.startswith("forearm_fk"): e[0] -= ELBOW_REST   # authored values are true elbow bend
            pb.rotation_euler = Euler([math.radians(a) for a in e])
            pb.keyframe_insert("rotation_euler", frame=f)
        pb.keyframe_insert("location", frame=f)
    act = rig.animation_data.action
    for fc in fcurves(act):
        for kp in fc.keyframe_points:
            if int(round(kp.co.x)) == f: kp.interpolation = interp

def fcurves(act):
    try: return act.layers[0].strips[0].channelbags[0].fcurves
    except Exception: return act.fcurves

def begin(name, frames, dense=1):
    """dense: samples per frame in step 4 (1 = once a frame). Fast clips also take in-between samples: three.js interpolates joint angles
    linearly between samples, and a knee turning 40+ degrees a frame lets a planted foot sink."""
    SKIP[0] = ONLY is not None and name not in ONLY
    if SKIP[0]: return None
    if bpy.data.actions.get(name): bpy.data.actions.remove(bpy.data.actions[name])
    for pb in rig.pose.bones: pb.matrix_basis = Matrix()   # no control left posed by the previous clip
    act = bpy.data.actions.new(name); act.use_fake_user = True
    rig.animation_data_create(); rig.animation_data.action = act
    act["frame_end"] = frames
    if dense > 1: act["dense"] = dense
    return act

# ------------------------------------------------------------ standing helpers
FEET_IN = 0.10      # A-pose feet stand 43 cm apart; a natural stance is ~25 cm
STAND = {"foot_ik.S": {"loc": (-FEET_IN, 0, 0), "rot": [("Z", -8)]}, "torso": {"loc": (0, 0, -0.01)},
         "upper_arm_fk.S": {"dir": swing(0)}, "forearm_fk.S": {"eul": (12, 0, 0)}}  # arms hanging at the sides
def stand(**over):
    p = {k: dict(v) for k, v in STAND.items()}
    for k, v in over.items(): p[k.replace("__", ".").replace("_S", ".S")] = v
    return p
def merge(*ps):
    out = {}
    for p in ps:
        for k, v in p.items(): out[k] = {**out.get(k, {}), **v}
    return out

clips = {}
# ------------------------------------------------------------ squat
begin("Squat", 80)
key(1, stand())
key(12, stand())
bottom = merge(stand(), {"torso": {"loc": (0, 0.16, -0.52)}, "chest": {"rot": [("X", 28)]}, "hips": {"rot": [("X", -12)]},
                         "head": {"rot": [("X", -22)]}, "foot_ik.S": {"loc": (-0.06, 0, 0), "rot": [("Z", -16)]},
                         "upper_arm_fk.S": {"dir": swing(80, 0.18)}, "forearm_fk.S": {"eul": (8, 0, 0)}})
key(34, bottom); key(46, bottom); key(70, stand()); key(80, stand())
clips["Squat"] = 80
# ------------------------------------------------------------ jump
begin("Jump", 76, dense=2)
key(1, stand())
key(10, merge(stand(), {"torso": {"loc": (0, 0.06, -0.24)}, "chest": {"rot": [("X", 24)]}, "upper_arm_fk.S": {"dir": swing(-45)}, "forearm_fk.S": {"eul": (18, 0, 0)}}))
key(16, merge(stand(), {"torso": {"loc": (0, -0.02, 0.06)}, "chest": {"rot": [("X", -4)]}, "foot_heel_ik.S": {"rot": [("X", 38)]},
                         "upper_arm_fk.S": {"dir": swing(155, 0.12)}, "forearm_fk.S": {"eul": (10, 0, 0)}}))
apex = merge(stand(), {"torso": {"loc": (0, 0, 0.42)}, "foot_ik.S": {"loc": (-FEET_IN, 0.04, 0.30), "rot": [("Z", -8)]},
                       "foot_heel_ik.S": {"rot": [("X", 25)]}, "upper_arm_fk.S": {"dir": swing(135, 0.2)}, "forearm_fk.S": {"eul": (25, 0, 0)}})
key(28, apex)
key(38, merge(stand(), {"torso": {"loc": (0, 0, 0.12)}, "foot_ik.S": {"loc": (-FEET_IN, 0, 0.06), "rot": [("Z", -8)]}, "foot_heel_ik.S": {"rot": [("X", 15)]},
                         "upper_arm_fk.S": {"dir": swing(70, 0.25)}, "forearm_fk.S": {"eul": (25, 0, 0)}}))
key(42, merge(stand(), {"torso": {"loc": (0, 0, -0.02)}, "upper_arm_fk.S": {"dir": swing(50, 0.25)}}))
key(50, merge(stand(), {"torso": {"loc": (0, 0.08, -0.30)}, "chest": {"rot": [("X", 26)]}, "head": {"rot": [("X", -15)]},
                         "upper_arm_fk.S": {"dir": swing(55, 0.2)}, "forearm_fk.S": {"eul": (30, 0, 0)}}))
key(66, stand()); key(76, stand())
clips["Jump"] = 76

# ------------------------------------------------------------ locomotion generator
def gait(name, v, cycle, stance, lift, bob, lean, arm, elbow, heel_up, knee_drive, carry=False, width=0.085, frames_per_s=30,
         heel_kick=0.0, crouch=0.06, arm_fwd=0.0, fist=0.0):
    """In-place loop. v m/s, cycle s (two steps), stance fraction of the cycle on the ground."""
    n = int(round(cycle * frames_per_s)); begin(name, n + 1, dense=4 if v >= 4 else 1)
    sweep = v * cycle * stance                       # how far the foot travels back while down
    pose_at = {}
    def foot(ph):
        """(y, z, heel roll deg) for a foot at cycle phase ph (0 = heel strike)."""
        ph %= 1.0
        if ph < stance:
            k = ph / stance
            y = -sweep / 2 + sweep * k
            push = max(0, (k - 0.6) / 0.4) ** 1.5
            roll = -14 * max(0, 1 - k / 0.18) + heel_up * push
            # Rolling over the ball sinks the toe pads a few millimetres between keys; lift to match.
            return y, 0.008 * push * heel_up / 45, roll
        k = (ph - stance) / (1 - stance)            # swing: up behind, through, reach forward
        y = sweep / 2 - sweep * (0.5 - 0.5 * math.cos(math.pi * k)) * 1.0
        y += knee_drive * math.sin(math.pi * k) * -0.25
        y += heel_kick * math.sin(math.pi * min(1, k * 1.7)) * (1 - k)   # heel comes up behind first
        z = lift * math.sin(math.pi * min(1, k * 1.15)) ** 1.2
        roll = heel_up * (1 - k) ** 2 - 14 * max(0, (k - 0.75) / 0.25)
        return y, z, roll
    keys_at = sorted(set([0, n] + [int(round(n * x)) for x in (stance / 2, stance, (stance + 1) / 2, 0.5, 0.5 + stance / 2, 0.5 + stance, 0.5 + (stance + 1) / 2)] +
                         list(range(0, n + 1, 2))))
    for f in keys_at:
        ph = f / n
        p = {}
        for s, off in (("L", 0.0), ("R", 0.5)):
            m = MIRROR[s]
            y, z, roll = foot(ph + (1 - off) % 1 if off else ph)
            p[f"foot_ik.{s}"] = {"loc": (-(0.215 - width) * m, y, z), "rot": [("Z", -6 * m)]}
            p[f"foot_heel_ik.{s}"] = {"rot": [("X", roll)]}
        # Pelvis: lowest just after each contact, highest mid-stance (walk) / mid-flight (run).
        w = math.cos(4 * math.pi * ph)
        h = -bob * w if stance > 0.5 else bob * -math.cos(4 * math.pi * (ph - stance / 2))
        sway = 0.022 * math.sin(2 * math.pi * ph) * (1 if stance > 0.5 else 0.4)
        yaw = 5 * math.sin(2 * math.pi * ph + math.pi / 2)
        p["torso"] = {"loc": (sway, 0, -0.04 - (crouch if stance < 0.5 else 0) + h)}
        p["hips"] = {"rot": [("Z", yaw), ("Y", 3.5 * math.sin(2 * math.pi * ph))]}
        p["chest"] = {"rot": [("X", lean), ("Z", -yaw * 1.4)]}
        p["head"] = {"rot": [("X", -lean * 0.8), ("Z", yaw * 0.4)]}
        sw = math.sin(2 * math.pi * ph + math.pi / 2)    # left leg forward at 0 -> right arm forward
        for s in "LR":
            m = MIRROR[s]; a = arm * sw * (-1 if s == "L" else 1) + arm_fwd
            d = list(swing(a, 0.12 if stance > 0.5 else 0.16)); d[0] *= m
            p[f"upper_arm_fk.{s}"] = {"dir": tuple(d), "twist": 0}
            p[f"forearm_fk.{s}"] = {"eul": (elbow + max(0, a) * 0.6, 0, 0)}
            p[f"hand_fk.{s}"] = {"eul": (0, 0, 0)}
            if fist:                                     # loose running fist
                grip(p, s, fist, fist * 1.3, fist * 0.8); grip(p, s, 0, 25, 20, fingers=("thumb",))
        if carry:  # right hand holds a pistol low at the side: arm nearly straight, muzzle down, little swing
            p["upper_arm_fk.R"] = {"reach": {"rel": True, "wrist": (-0.05, -0.07 - 0.025 * sw, -0.53), "pole": (-0.3, 1, -0.2),
                                             "hand_y": (0.03, -0.20, -1), "hand_x": (-1, 0, 0)}}
            gun_hand(p)
        key(f + 1, p, "BEZIER")
    # stance segments are linear in y by construction (keys every 2 frames); close the loop exactly
    clips[name] = n + 1
    return {"speed": v, "cycle": cycle, "stance": stance, "sweep": round(sweep, 3)}

loco = {}
loco["Walk"] = gait("Walk", 1.4, 1.06, 0.62, 0.13, 0.018, 4, 17, 18, 32, 0.0)
# Run and RunWeaponLow follow the owner's reference (2026-12-06): upright torso, head up, big arm pump
# with the elbow near 90 degrees, heels kicked up behind.
loco["Run"] = gait("Run", 4.2, 0.68, 0.36, 0.33, 0.03, 5, 36, 85, 50, 0.15, heel_kick=0.22, crouch=0.0, fist=50)
loco["Sprint"] = gait("Sprint", 6.2, 0.62, 0.29, 0.40, 0.04, 13, 48, 88, 55, 0.3)
loco["RunWeaponLow"] = gait("RunWeaponLow", 4.2, 0.68, 0.36, 0.33, 0.03, 5, 36, 85, 50, 0.15, carry=True, heel_kick=0.22, crouch=0.0, fist=50)

# ------------------------------------------------------------ turns (in place, step round 90 degrees)
for name, sgn in (("TurnLeft", 1), ("TurnRight", -1)):
    begin(name, 50)
    lead, trail = ("L", "R") if sgn > 0 else ("R", "L")
    def turned(deg, lead_deg, trail_deg, lead_up=0.0, trail_up=0.0):
        p = stand()
        p["torso"] = {"loc": (0, 0, -0.03), "rot": [("Z", deg)]}
        for s, d, up in ((lead, lead_deg, lead_up), (trail, trail_deg, trail_up)):
            m = MIRROR[s]; base = Vector((-FEET_IN * m + 0.215 * m, 0, 0))
            pos = Matrix.Rotation(math.radians(d), 3, "Z") @ base - Vector((0.215 * m, 0, 0))
            p[f"foot_ik.{s}"] = {"loc": (pos.x, pos.y, up), "rot": [("Z", d - 8 * m)]}
        p["head"] = {"rot": [("Z", sgn * 12 if 0 < abs(deg) < 85 else 0)]}
        return p
    key(1, turned(0, 0, 0)); key(6, turned(sgn * 12, 0, 0))
    key(14, turned(sgn * 40, sgn * 30, 0, lead_up=0.09)); key(20, turned(sgn * 55, sgn * 70, 0))
    key(28, turned(sgn * 80, sgn * 80, sgn * 45, trail_up=0.08)); key(36, turned(sgn * 90, sgn * 90, sgn * 90))
    key(50, turned(sgn * 90, sgn * 90, sgn * 90))
    clips[name] = 50

# ------------------------------------------------------------ idle: standing, slow breath (city player idle)
begin("Idle", 121)
for f, b in ((1, 0), (61, 1), (121, 0)):
    key(f, stand(chest={"rot": [("X", -1.2 * b)]}, torso={"loc": (0, 0, -0.01 + 0.004 * b)}))
clips["Idle"] = 121

# ------------------------------------------------------------ head and neck, independent
begin("HeadNeck", 150)
for f, n_, h in ((1, [], []), (20, [("Z", 35)], [("Z", 35)]), (40, [("Z", -35)], [("Z", -35)]), (55, [], []),
                 (70, [("X", 25)], [("X", 20)]), (85, [("X", -20)], [("X", -25)]), (100, [], []),
                 (115, [("Y", 18)], [("Y", 15)]), (130, [("Y", -18)], [("Y", -15)]), (150, [], [])):
    key(f, stand(neck={"rot": n_}, head={"rot": h}))
clips["HeadNeck"] = 150

# ------------------------------------------------------------ arms, independent; shoulder and elbow
begin("Arms", 200)
A = lambda l, r, le=12, re_=12, sh_l=None, sh_r=None, tw_l=0, tw_r=0: stand(**{
    "upper_arm_fk__L": {"dir": l, "twist": tw_l}, "upper_arm_fk__R": {"dir": (-r[0], r[1], r[2]), "twist": -tw_r},
    "forearm_fk__L": {"eul": (le, 0, 0)}, "forearm_fk__R": {"eul": (re_, 0, 0)},
    **({"shoulder__L": {"rot": sh_l}} if sh_l else {}), **({"shoulder__R": {"rot": sh_r}} if sh_r else {})})
HANG, FWD, BACK, SIDE, UP = swing(0), (0.12, -1, 0), (0.12, 0.6, -0.8), (1, 0, -0.05), (0.12, -0.1, 1)
seq = [(1, A(HANG, HANG)),
       (25, A(FWD, HANG)),                                  # left arm forward, right still
       (45, A(FWD, BACK, le=10, re_=60)),                   # right back, elbow bent
       (65, A(SIDE, UP, le=15, re_=10)),                    # left out sideways, right overhead
       (85, A((0.45, -0.75, -0.45), (0.45, -0.75, -0.45), le=125, re_=115)),   # elbows deep, hands clear of the face
       (105, A(SIDE, SIDE, le=10, re_=10, tw_l=70, tw_r=-60)),  # upper-arm twist, arms out
       (125, A(SIDE, SIDE, le=10, re_=10, sh_l=[("Y", 14)], sh_r=[("Y", -14)])),  # shrug
       (145, A((0.75, -0.1, 0.65), (0.75, -0.1, 0.65), le=5, re_=5)),          # arms raised high to the sides
       (170, A(BACK, BACK, le=20, re_=20)),                 # both back
       (200, A(HANG, HANG))]
for f, p in seq: key(f, p)
clips["Arms"] = 200

# ------------------------------------------------------------ hips and knees (balance on the other leg)
begin("HipKnee", 180)
H = lambda fl=(0, 0, 0), fr=(0, 0, 0), roll_l=0, lean=0, sway=0: stand(**{
    "foot_ik__L": {"loc": (-FEET_IN + fl[0], fl[1], fl[2]), "rot": [("Z", -8), ("X", roll_l)]},
    "foot_ik__R": {"loc": (FEET_IN + fr[0], fr[1], fr[2]), "rot": [("Z", 8)]},
    "torso": {"loc": (sway, 0, -0.04)}, "chest": {"rot": [("X", lean)]}})
for f, p in ((1, H()), (12, H(sway=-0.06)), (30, H(fl=(0, -0.38, 0.45), sway=-0.07, lean=-4)),  # high knee
             (48, H(fl=(0, 0.10, 0.52), roll_l=60, sway=-0.07, lean=8)),                          # heel to seat
             (66, H(fl=(0, 0.42, 0.18), sway=-0.07, lean=14)),                                    # hip extension
             (84, H(fl=(0.36, 0, 0.22), sway=-0.08)),                                             # abduction
             (100, H(sway=-0.06)), (110, H()), (124, H(sway=0.0)),
             (150, merge(H(), {"torso": {"loc": (0, 0.14, -0.42)}, "chest": {"rot": [("X", 34)]}, "foot_ik.S": {"loc": (-0.03, 0, 0), "rot": [("Z", -25)]}})),  # deep wide crouch
             (180, H())):
    key(f, p)
clips["HipKnee"] = 180

# ------------------------------------------------------------ raised-weapon aim (two hands)
begin("AimRaised", 60)
# Two-hand aim after the owner's reference still: gun at eye level just right of centre, arms long with
# soft elbows, support hand cupped under the gun hand, torso upright and square, head level behind it.
# EYE is the eye height at rest; in this stance the body stands about 5 cm lower, so the wrist sits about
# 14 cm under the eyes and the sights at eye level (the pose the owner reviewed on 2026-12-06).
EYE = LANDMARK["eye_z"]; GR = Vector((-0.05, -0.51, EYE - 0.192))
aim = stand(**{"chest": {"rot": [("X", 4)]}, "head": {"rot": [("X", -3)]},
               "foot_ik__L": {"loc": (-0.07, -0.10, 0), "rot": [("Z", -12)]}, "foot_ik__R": {"loc": (0.09, 0.08, 0), "rot": [("Z", 18)]},
               "torso": {"loc": (0, -0.02, -0.05)}})
aim["upper_arm_fk.R"] = {"reach": {"wrist": tuple(GR), "pole": (-1, 0.3, -1), "hand_y": (0, -1, -0.02), "hand_x": (-1, 0, 0)}}
aim["upper_arm_fk.L"] = {"reach": {"wrist": tuple(GR + Vector((0.035, 0.035, -0.075))), "pole": (1, 0.3, -1),
                                   "hand_y": (-0.55, -0.83, 0.05), "hand_x": (0, 0, 1)}}
gun_hand(aim)
grip(aim, "L", 62, 55, 35)                              # support hand cupped round the gun hand
breath = lambda dz: merge(aim, {"torso": {"loc": (0, -0.02, -0.05 + dz)}})
key(1, stand()); key(18, breath(0)); key(40, breath(0.006)); key(60, breath(0))
clips["AimRaised"] = 60

# ------------------------------------------------------------ one-hand aim (untrained street stance)
# After the owner's security-camera references (2026-12-06, posture only): gun arm straight out at
# shoulder height, body turned side-on and leaning back away from the line of fire, head turned to look
# along the arm, free fist tucked up at the gun-side shoulder, feet wide. The target is straight ahead
# (-Y), like every other clip, so the game turns the character to face what it aims at.
def aim_one_hand(t):
    """Pose t: dict of tunables (degrees and metres)."""
    p = stand(**{"torso": {"loc": (0.02, 0.01, t["drop"]), "rot": [("Z", t["yaw"])]},
                 "hips": {"rot": [("Z", t["hip_yaw"])]},
                 "chest": {"rot": [("Z", t["chest_yaw"]), ("Y", t["lean_side"]), ("X", -t["lean_back"])]},
                 "neck": {"rot": [("Z", -t["neck_yaw"])]},
                 "head": {"rot": [("Z", -t["head_yaw"]), ("Y", -t["head_tilt"])]},
                 "shoulder__R": {"rot": [("Y", t["shrug"])]},   # gun shoulder lifted a little (also clears a skin crease)
                 "foot_ik__R": {"loc": t["foot_r"], "rot": [("Z", t["foot_r_yaw"])]},
                 "foot_ik__L": {"loc": t["foot_l"], "rot": [("Z", t["foot_l_yaw"])]}})
    d = Vector(t["aim"]).normalized(); reach = (ARM["R"]["L1"] + ARM["R"]["L2"]) * t["reach"]
    p["upper_arm_fk.R"] = {"reach": {"rel": True, "wrist": tuple(d * reach), "pole": (-0.4, 0.3, -1),
                                     "hand_y": tuple(d), "hand_x": tuple(d.cross(Vector((0, 0, 1))))}}   # slide up
    gun_hand(p)
    grip(p, "L", *t["fist"]); grip(p, "L", *t["thumb"], fingers=("thumb",))   # closed fist
    return p
ONE_HAND = {"yaw": 48, "hip_yaw": 6, "chest_yaw": 20, "lean_side": 11, "lean_back": 7, "neck_yaw": 30, "head_yaw": 34,
            "head_tilt": 5, "foot_r": (-0.02, -0.17, 0), "foot_r_yaw": 35, "foot_l": (0.06, 0.17, 0), "foot_l_yaw": 45,
            "aim": (0, -1, -0.06), "reach": 0.95, "drop": -0.07, "shrug": 6, "fist": (80, 95, 60), "thumb": (0, 30, 30),
            "free_fwd": 0.15, "free_down": 0.10, "free_in": 0.05}
if begin("AimOneHand", 60) is not None:
    t = ONE_HAND; one = aim_one_hand(t)
    # Free arm: the wrist sits just below and in front of the gun-side shoulder, placed from the posed
    # chest, so key the body once to read where the shoulders and chest ended up.
    key(18, one); bpy.context.view_layer.update()
    SR = P["upper_arm_fk.R"].head.copy()
    Rc = P["chest"].matrix.to_3x3() @ REST["chest"].inverted()
    fwd, up, inward = Rc @ Vector((0, -1, 0)), Rc @ Vector((0, 0, 1)), Rc @ Vector((1, 0, 0))
    W = SR + fwd * t["free_fwd"] - up * t["free_down"] + inward * t["free_in"]
    one["upper_arm_fk.L"] = {"reach": {"wrist": tuple(W), "pole": tuple(-up + fwd * 0.2 + inward * 0.4),
                                       "hand_y": tuple((up * 0.75 - inward * 0.45).normalized()), "hand_x": tuple(-fwd)}}
    hold = lambda dz: merge(one, {"torso": {"loc": (0.02, 0.01, t["drop"] + dz)}})
    key(1, stand()); key(18, hold(0)); key(40, hold(0.006)); key(60, hold(0))
    clips["AimOneHand"] = 60

rig.animation_data.action = None
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
if ONLY: clips = {k: v for k, v in clips.items() if k in ONLY}; loco = {k: v for k, v in loco.items() if k in ONLY}
print("STEP3 " + json.dumps({"clips": clips, "locomotion": loco}))
