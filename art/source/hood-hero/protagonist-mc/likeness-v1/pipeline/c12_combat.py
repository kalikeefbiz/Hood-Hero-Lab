"""Combat clips on the canonical skeleton, from the gripped scene (c11_support.py's output).

Usage: python c12_combat.py -- in.blend out.blend  (prints COMBAT json: clip lengths and prop times)

Every clip is posed with clip_lib (no constraints) and finished by its Helpers, so the volume helpers
and twist bones move as in the approved clips. Timing follows the 5 December MC's (build-report.json),
so the game's prop show/hide moments keep their meaning.

- **AimOneHand, fixed:** the free left arm no longer folds into the chest. It eases into the idle's
  hanging arm over the raise.
- **AimRaised:** helpers and twists recomputed after c11 moved the left arm.
- **DrawOneHand / DrawTwoHand:** the right hand reaches the front-right waistband, takes the gun
  (the game shows it at that moment), lifts it clear, turns the muzzle forward and extends to the aim.
  The legs keep the idle stance; the upper body eases into the aim's. Two hands: the left hand
  joins on the way up and ends in c11's support grip.
- **Holster / HolsterTwoHand:** the reverse path, gun away at the waistband, back to the idle.
- **IdleArmed / WalkArmed / RunArmed:** the idle, walk and run with the right arm carrying the gun
  low (RunWeaponLow's carry), keeping a quarter of the clip's own arm swing. They still loop.
- **RecoilOneHand / RecoilRaised:** one shot: the muzzle kicks up 14 degrees and the hand comes back
  3 cm, then settles to the aim in 0.3 s.
- **Stop:** the run's stride slows into the walk's and settles into the idle stance (1.5 s), for the
  game's let-go-of-a-run one-shot.
- **Reload:** from the two-hand aim: the gun comes in to the chest, the left hand fetches a magazine
  from the left hip, seats it in the grip and returns to the support grip (1.6 s)."""
import bpy, sys, os, math, json
from mathutils import Matrix, Quaternion, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import clip_lib as L

inp, out = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.open_mainfile(filepath=inp)
ob = bpy.data.objects["GameRig"]; R = L.Rig(ob)
A = bpy.data.actions
H = L.Helpers(R, [a for a in A], step=1, exclude=("AimRaised",))
FPS = 30
report = {}

RARM = [n for n in R.subtree("clavicle_r") if n not in L.DERIVED and n != "prop_weapon_r"]
LARM = [n for n in R.subtree("clavicle_l") if n not in L.DERIVED]
RFING = [n for n in R.subtree("hand_r") if n not in ("hand_r", "prop_weapon_r")]
LFING = [n for n in R.subtree("hand_l") if n != "hand_l"]
UPPER = ["spine_01", "spine_02", "spine_03", "neck_01", "neck_02", "head"]


def frames(act):
    f0, f1 = act.frame_range; return range(int(f0), int(f1) + 1)


def copy(p):
    return {n: m.copy() for n, m in p.items()}


# ---------------------------------------------------------------- AimOneHand: free arm at the side
aim1 = R.sampler(A["AimOneHand"]); idle = R.sampler(A["Idle"])
poses = []
for f in frames(A["AimOneHand"]):
    p = aim1(f); q = idle(f)
    p = L.blend(p, q, L.ease((f - 1) / 18.0), LARM)
    poses.append(H.apply(p))
R.write(bpy, "AimOneHand", poses)
aim1 = R.sampler(A["AimOneHand"])

# ---------------------------------------------------------------- AimRaised: helpers after c11
aim2 = R.sampler(A["AimRaised"])
R.write(bpy, "AimRaised", [H.apply(aim2(f)) for f in frames(A["AimRaised"])])
aim2 = R.sampler(A["AimRaised"])

# ---------------------------------------------------------------- shared states
STANCE = idle(1)
AIM1 = aim1(int(A["AimOneHand"].frame_range[1])); AIM2 = aim2(int(A["AimRaised"].frame_range[1]))
M_aim1 = R.fk(AIM1); M_aim2 = R.fk(AIM2)
OFF = M_aim1["hand_r"].inverted() @ M_aim1["prop_weapon_r"]          # hand -> gun, rigid
OFF_INV = OFF.inverted()
L_REL = M_aim2["prop_weapon_r"].inverted() @ M_aim2["hand_l"]       # gun -> support hand
G_AIM1 = M_aim1["prop_weapon_r"].copy(); G_AIM2 = M_aim2["prop_weapon_r"].copy()


def gun_frame(x, y, z, at):
    """A gun pose from its axes in world space (x: the gun's right side, y: barrel, z: top)."""
    m = Matrix((x.normalized(), y.normalized(), z.normalized())).transposed().to_4x4()
    m.translation = at; return m


# In the waistband (appendix, front right): flat against the jacket, left side in, muzzle down,
# top toward the navel, grip pointing out to the right.
GRAB = gun_frame(Vector((0, -1, 0)), Vector((0, 0, -1)), Vector((1, 0, 0)), Vector((-0.085, -0.215, 1.05)))
HOVER = GRAB.copy(); HOVER.translation += Vector((-0.02, -0.04, 0.07))
LIFT = GRAB.copy(); LIFT.translation += Vector((0, -0.03, 0.13))


def mid(a, b, t, at=None):
    la, ra, _ = a.decompose(); lb, rb, _ = b.decompose()
    m = ra.slerp(rb, t).to_matrix().to_4x4(); m.translation = at if at is not None else la.lerp(lb, t); return m


CLEAR1 = mid(LIFT, G_AIM1, 0.5, Vector((-0.13, -0.36, 1.22)))
CLEAR2 = mid(LIFT, G_AIM2, 0.5, Vector((-0.10, -0.34, 1.24)))
LOW2 = mid(G_AIM2, G_AIM2 @ Matrix.Rotation(math.radians(-50), 4, "X"), 1.0, Vector((-0.06, -0.38, 1.05)))
STANCE_HAND = R.fk(STANCE)["hand_r"] @ OFF                           # the gun where the idle hand is


class Track:
    """Keyed gun poses (frame, Matrix): positions on a cubic through the keys, rotations slerped."""
    def __init__(self, keys): self.k = keys

    def __call__(self, f):
        k = self.k
        if f <= k[0][0]: return k[0][1].copy()
        if f >= k[-1][0]: return k[-1][1].copy()
        i = max(j for j in range(len(k) - 1) if k[j][0] <= f)
        (f0, a), (f1, b) = k[i], k[i + 1]; t = (f - f0) / (f1 - f0)
        pa, pb = a.translation, b.translation; span = f1 - f0
        def tan(j):
            if j <= 0 or j >= len(k) - 1: return Vector()
            p, n = k[j - 1], k[j + 1]
            if (k[j][1].translation - p[1].translation).length < 1e-4 or (n[1].translation - k[j][1].translation).length < 1e-4: return Vector()
            return (n[1].translation - p[1].translation) / (n[0] - p[0])
        ma, mb = tan(i) * span, tan(i + 1) * span
        h00, h10, h01, h11 = 2*t**3 - 3*t**2 + 1, t**3 - 2*t**2 + t, -2*t**3 + 3*t**2, t**3 - t**2
        pos = pa * h00 + ma * h10 + pb * h01 + mb * h11
        return mid(a, b, L.ease(t), pos)


def ramp(f, a, b):
    """0 before frame a, 1 after b, eased between (a > b ramps down)."""
    if a == b: return 1.0 if f >= b else 0.0
    return L.ease((f - a) / (b - a))


def finger_pose(name_set, src):
    return {n: src[n].copy() for n in name_set}


OPEN = {n: Matrix() for n in RFING}
GRIPF = finger_pose(RFING, AIM1); SUPF = finger_pose(LFING, AIM2)
POLE_GRAB = Vector((-1.0, 0.6, 0.3))


def compose(f, gun, wb, aim, wl=0.0, rf=None, lhand=None, lf=None, base=None, pole_w=0.0):
    """One frame: body from `base` (default the idle stance) blended by wb toward `aim` above the
    hips, right hand on `gun`, optional left hand (world matrix) with weight wl."""
    p = copy(base if base is not None else STANCE)
    p = L.blend(p, aim, wb, UPPER + LARM + ["clavicle_r"])
    for n in RARM:
        if n != "clavicle_r": p[n] = L.blend(p, aim, wb, [n])[n]
    M = R.fk(p)
    hand = gun @ OFF_INV
    cur = M["lowerarm_r"].translation - M["upperarm_r"].translation
    pole = None
    if pole_w > 0:
        axis = (hand.translation - M["upperarm_r"].translation).normalized()
        own = cur - axis * cur.dot(axis)
        pole = own.normalized().lerp(POLE_GRAB.normalized(), pole_w)
    L.two_bone(R, p, M, "upperarm_r", "lowerarm_r", "hand_r", hand.translation, pole)
    R.set_rot(p, M, "hand_r", hand.to_quaternion())
    if rf: p.update({n: m.copy() for n, m in rf.items()}); R.refresh(p, M, "hand_r")
    if lhand is not None and wl > 0:
        cur_l = M["hand_l"]
        tgt = mid(cur_l, lhand, wl)
        L.two_bone(R, p, M, "upperarm_l", "lowerarm_l", "hand_l", tgt.translation)
        R.set_rot(p, M, "hand_l", tgt.to_quaternion())
        if lf: p.update({n: L.blend(p, lf, wl, [n])[n] for n in lf}); R.refresh(p, M, "hand_l")
    return H.apply(p)


def fingers(f, keys):
    """Right fingers from keyed finger sets [(frame, set)], blended."""
    if f <= keys[0][0]: return keys[0][1]
    for (fa, a), (fb, b) in zip(keys, keys[1:]):
        if f <= fb: return L.blend(a, b, L.ease((f - fa) / max(1, fb - fa)))
    return keys[-1][1]


STF = finger_pose(RFING, STANCE)


def build(name, n, gun_keys, wb_fn, aim, finger_keys, wl_fn=None, pole_fn=None, left=None):
    tr = Track(gun_keys); poses = []
    for f in range(1, n + 1):
        lh = left(f) if left else (tr(f) @ L_REL)
        poses.append(compose(f, tr(f), wb_fn(f), aim, wl_fn(f) if wl_fn else 0.0, fingers(f, finger_keys),
                             lh, SUPF, pole_w=pole_fn(f) if pole_fn else 0.0))
    R.write(bpy, name, poses)
    return poses


# ---------------------------------------------------------------- draws and holsters
# DrawOneHand 1.933 s, gun out at 1.033 s (frame 32).
build("DrawOneHand", 59,
      [(1, STANCE_HAND), (20, HOVER), (30, GRAB), (32, GRAB), (40, LIFT), (48, CLEAR1), (56, G_AIM1)],
      lambda f: ramp(f, 34, 56), AIM1,
      [(1, STF), (18, OPEN), (24, OPEN), (31, GRIPF)],
      pole_fn=lambda f: ramp(f, 4, 20) * (1 - ramp(f, 40, 52)))
report["DrawOneHand"] = {"seconds": round(58 / FPS, 3), "show": round(31 / FPS, 3)}
# Holster 2.267 s, gun away at 1.067 s (frame 33).
build("Holster", 69,
      [(1, G_AIM1), (12, CLEAR1), (24, LIFT), (33, GRAB), (37, GRAB), (44, HOVER), (69, STANCE_HAND)],
      lambda f: 1 - ramp(f, 1, 26), AIM1,
      [(1, GRIPF), (33, GRIPF), (38, OPEN), (56, STF)],
      pole_fn=lambda f: ramp(f, 12, 24) * (1 - ramp(f, 46, 62)))
report["Holster"] = {"seconds": round(68 / FPS, 3), "hide": round(32 / FPS, 3)}
# DrawTwoHand 2.967 s, gun out at 0.467 s (frame 15).
build("DrawTwoHand", 90,
      [(1, STANCE_HAND), (10, HOVER), (14, GRAB), (15, GRAB), (22, LIFT), (30, CLEAR2), (40, G_AIM2)],
      lambda f: ramp(f, 16, 40), AIM2,
      [(1, STF), (8, OPEN), (10, OPEN), (14, GRIPF)],
      wl_fn=lambda f: ramp(f, 24, 38), pole_fn=lambda f: ramp(f, 2, 10) * (1 - ramp(f, 22, 34)))
report["DrawTwoHand"] = {"seconds": round(89 / FPS, 3), "show": round(14 / FPS, 3)}
# HolsterTwoHand 3.5 s, gun away at 2.867 s (frame 87).
build("HolsterTwoHand", 106,
      [(1, G_AIM2), (20, G_AIM2), (40, LOW2), (64, LOW2), (78, LIFT), (87, GRAB), (91, GRAB), (96, HOVER), (106, STANCE_HAND)],
      lambda f: 1 - ramp(f, 64, 100), AIM2,
      [(1, GRIPF), (87, GRIPF), (92, OPEN), (104, STF)],
      wl_fn=lambda f: 1 - ramp(f, 62, 74), pole_fn=lambda f: ramp(f, 70, 80) * (1 - ramp(f, 94, 104)))
report["HolsterTwoHand"] = {"seconds": round(105 / FPS, 3), "hide": round(86 / FPS, 3)}

# ---------------------------------------------------------------- recoil
def kick(g, deg, back, up):
    m = g @ Matrix.Rotation(math.radians(deg), 4, "X")
    m.translation = g.translation - g.col[1].to_3d().normalized() * back + Vector((0, 0, up)); return m


for name, g, aim, two in (("RecoilOneHand", G_AIM1, AIM1, False), ("RecoilRaised", G_AIM2, AIM2, True)):
    build(name, 10, [(1, g), (3, kick(g, 14, 0.03, 0.02)), (10, g)], lambda f: 1.0, aim,
          [(1, GRIPF)], wl_fn=(lambda f: 1.0) if two else None, left=None)
    report[name] = {"seconds": round(9 / FPS, 3)}

# ---------------------------------------------------------------- reload (from the two-hand aim)
RL = mid(G_AIM2, G_AIM2 @ Matrix.Rotation(math.radians(20), 4, "X") @ Matrix.Rotation(math.radians(-30), 4, "Y"), 1.0,
         Vector((-0.06, -0.36, 1.20)))
gun_rl = Track([(1, G_AIM2), (10, RL), (38, RL), (46, G_AIM2), (49, G_AIM2)])
M0 = R.fk(STANCE)
POUCH = Matrix.Translation(Vector((0.12, -0.24, 1.02))) @ M0["hand_l"].to_quaternion().to_matrix().to_4x4()


def palm_frame(gun):
    """Left hand under the grip, palm up against the magazine base, fingers along the barrel."""
    rest = R.fk(R.identity())
    hb = lambda n: rest[n].translation
    n_l = (hb("middle_01_l") - rest["hand_l"].translation).cross(hb("pinky_01_l") - hb("index_01_l")).normalized()
    if n_l.x > 0: n_l = -n_l                                   # A-pose: the left palm faces the body (-x)
    Hr = rest["hand_l"].to_3x3().normalized(); n_loc = Hr.transposed() @ n_l
    def fr(x, y):
        y = (y - x * y.dot(x)).normalized(); return Matrix((x, y, x.cross(y))).transposed()
    gz = gun.col[2].to_3d().normalized(); gy = gun.col[1].to_3d().normalized()
    rot = fr(gy, gz) @ fr(Vector((0, 1, 0)), n_loc).transposed()
    m = rot.to_4x4(); m.translation = gun @ Vector((0, -0.03, -0.07)) - rot @ Vector((0, 0.05, 0)); return m


def left_rl(f):
    g = gun_rl(f); sup = g @ L_REL
    if f <= 8: return sup
    if f <= 16: return mid(sup, POUCH, L.ease((f - 8) / 8))
    if f <= 21: return POUCH
    well = palm_frame(g); seat = well.copy(); seat.translation += g.col[2].to_3d().normalized() * 0.018
    if f <= 30: return mid(POUCH, well, L.ease((f - 21) / 9))
    if f <= 34: return mid(well, seat, L.ease((f - 30) / 4))
    return mid(seat, sup, L.ease((f - 34) / 10))


poses = []
for f in range(1, 50):
    poses.append(compose(f, gun_rl(f), 1.0, AIM2, 1.0, GRIPF, left_rl(f), None))
R.write(bpy, "Reload", poses)
report["Reload"] = {"seconds": round(48 / FPS, 3)}

# ---------------------------------------------------------------- armed locomotion
low = R.sampler(A["RunWeaponLow"]); CARRY = low(int(A["RunWeaponLow"].frame_range[0]))
ARM_SWING = ["clavicle_r", "upperarm_r", "lowerarm_r"]
for base_name, name in (("Idle", "IdleArmed"), ("Walk", "WalkArmed"), ("Run", "RunArmed")):
    src = R.sampler(A[base_name]); poses = []
    for f in frames(A[base_name]):
        p = src(f)
        for n in RARM:
            p[n] = CARRY[n].copy()
        for n in ARM_SWING:
            p[n] = L.blend(CARRY, src(f), 0.25, [n])[n]
        poses.append(H.apply(p))
    R.write(bpy, name, poses)
    report[name] = {"seconds": round((len(poses) - 1) / FPS, 3), "loop": True}

# ---------------------------------------------------------------- stop (run-out to the idle)
# The run's stride slows and hands over to the walk's (both loops start on the left heel strike, so
# one phase drives both), then settles into the idle's stance: 1.5 s, which the game plays when the
# player lets go of a run.
run_s = R.sampler(A["Run"]); walk_s = R.sampler(A["Walk"])
nr, nw = A["Run"].frame_range[1] - 1, A["Walk"].frame_range[1] - 1
u = 0.0; poses = []; N = 46
for i in range(N):
    p = L.blend(run_s(1 + u * nr), walk_s(1 + u * nw), L.ease(i / 14.0))
    p = L.blend(p, STANCE, L.ease((i - 8) / 26.0))
    poses.append(H.apply(p))
    u = (u + (1.0 / nr) * (1 - L.ease(i / 24.0)) + (1.0 / nw) * 0.6 * L.ease(i / 24.0) * (1 - L.ease((i - 10) / 18.0))) % 1.0
R.write(bpy, "Stop", poses)
report["Stop"] = {"seconds": round((N - 1) / FPS, 3)}

ob.animation_data.action = A["Idle"]; ob.animation_data.action_slot = A["Idle"].slots[0]
bpy.ops.wm.save_as_mainfile(filepath=out)
print("COMBAT", json.dumps(report))
