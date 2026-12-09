"""Body v2, step 1: a lean, athletic build for the MC's copy of the body (owner direction 2026-12-07).

Usage: python b1_athletic_build.py -- body.blend out.blend
Env: MUSCLE (default 1.0), WEIGHT (default 0.22), LOCAL (scale of the local muscle shapes, default 1.5; chosen over 0.85/0.30/1.0, which read too soft).

Why: the owner: "His arms and muscle tone, chest, abs, legs... still basic... a body that wasn't sculpted
to have defined biceps, forearms, triceps, collar bone." The approved base was made in MPFB at muscle 0.55,
weight 0.42 (neutral on purpose). The approved base stays frozen; this changes the MC's copy only (00C).

1. **MPFB, twice:** the base body is rebuilt headless in MPFB at the approved macros, then at the athletic
   ones (muscle up, weight down, everything else the same), plus MPFB's local muscle shapes: pecs, lats,
   shoulders (deltoids), upper arms, forearms, thighs, calves and stomach tone. The difference is the
   build change, in MPFB's own anatomy.
2. **Onto the game body:** the MPFB body is matched to BodyGame (same vertex numbering) by a similarity
   transform; the difference is mapped through it and added. Each vertex's change is also carried by its
   skinning, so it is expressed in the rest pose the game rig uses.
3. **Feet stay planted:** the change is zeroed at the soles (fades out over the feet) so floor contact is
   unchanged; the skeleton is not moved (joint centres stay where the clips expect them).
Prints BUILD json: the macro values, the largest change, and the change per region (mm)."""
import bpy, sys, os, json, gzip, numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
BODY, OUT = a[0], a[1]
MUSCLE = float(os.environ.get("MUSCLE", 1.0)); WEIGHT = float(os.environ.get("WEIGHT", 0.22)); LOCAL = float(os.environ.get("LOCAL", 1.5))
BASE = {"gender": 1.0, "age": 0.5, "muscle": 0.55, "weight": 0.42, "height": 0.545, "proportions": 0.5,
        "african": 1.0, "asian": 0.0, "caucasian": 0.0}
# local shapes: name -> value (left/right pairs applied together)
LOCALS = {"torso/torso-muscle-pectoral-incr": 0.45, "torso/torso-muscle-dorsi-incr": 0.35,
          "arms/upperarm-shoulder-muscle-incr": 0.5, "arms/upperarm-muscle-incr": 0.5, "arms/lowerarm-muscle-incr": 0.5,
          "legs/upperleg-muscle-incr": 0.35, "legs/lowerleg-muscle-incr": 0.35, "stomach/stomach-tone-incr": 0.7}

# ---- 1. MPFB, headless: body at the approved macros, then at the athletic ones
sys.argv = [sys.argv[0]]
exec(open("/home/user/Hood-Hero-Lab/art/source/hood-hero/body-male-v1/pipeline/mpfb_boot.py").read())
def mpfb_body(macros):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    body = HumanService.create_human()
    for k, v in macros.items(): HumanObjectProperties.set_value(k, v, entity_reference=body)
    TargetService.reapply_macro_details(body)
    dg = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(dg)
    mw = np.array(body.matrix_world)
    V = np.array([v.co[:] for v in ev.data.vertices]); return (np.c_[V, np.ones(len(V))] @ mw.T)[:, :3], mw
VA, MW = mpfb_body(BASE)
VB, _ = mpfb_body(dict(BASE, muscle=MUSCLE, weight=WEIGHT))
T = "/home/user/makehumancommunity/mpfb2/src/mpfb/data/targets"
def load(path, n):
    D = np.zeros((n, 3))
    for line in gzip.open(os.path.join(T, path), "rt"):
        p = line.split()
        if len(p) < 4 or p[0].startswith("#"): continue
        i = int(p[0])
        if i < n: D[i] = (float(p[1]), float(p[2]), float(p[3]))
    return D
nM = len(VA); DL = np.zeros((nM, 3))
for name, val in LOCALS.items():
    grp, base = name.split("/")
    files = [f for f in (f"{base}.target.gz", f"l-{base}.target.gz", f"r-{base}.target.gz") if os.path.exists(os.path.join(T, grp, f))]
    for f in files: DL += val * LOCAL * load(os.path.join(grp, f), nM)
# target files are MakeHuman units, Y up: into the mesh's Blender space (x, -z, y) x 0.1, then world
DL_b = np.c_[DL[:, 0], -DL[:, 2], DL[:, 1]] * 0.1
DL_w = DL_b @ MW[:3, :3].T
DELTA_M = (VB - VA) + DL_w
MACRO95 = round(float(np.percentile(np.linalg.norm(VB - VA, axis=1), 95) * 1000), 1); LOCAL95 = round(float(np.percentile(np.linalg.norm(DL_w, axis=1), 95) * 1000), 1)

# ---- 2. onto BodyGame
bpy.ops.wm.open_mainfile(filepath=BODY)
body = bpy.data.objects["BodyGame"]; rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"
me = body.data; G = np.array([v.co[:] for v in me.vertices]); n = len(G)
A = VA[:n]; D = DELTA_M[:n]
# similarity MPFB -> game, fitted on the torso and legs (the head was reshaped for v1, the arms may be posed)
sel = (G[:, 2] < 1.40) & (np.abs(G[:, 0]) < 0.17)
def umeyama(src, dst):
    ms, md = src.mean(0), dst.mean(0); xs, xd = src - ms, dst - md
    U, S_, Vt = np.linalg.svd(xd.T @ xs / len(src)); d = np.sign(np.linalg.det(U @ Vt))
    E = np.diag([1, 1, d]); R = U @ E @ Vt; s = (S_ * np.diag(E)).sum() / xs.var(0).sum()
    return s, R, md - s * R @ ms
s, R, t = umeyama(A[sel], G[sel])
Am = (s * (R @ A.T)).T + t
res = np.linalg.norm(Am - G, axis=1)
Dg = s * (R @ D.T).T
arm_res = float(np.median(res[np.abs(G[:, 0]) > 0.22]))   # reported: a large value means the rest poses differ
# feet planted: fade the change to zero below the ankles
z = G[:, 2]; fade = np.clip((z - 0.03) / 0.09, 0, 1)
Dg *= fade[:, None]
me.vertices.foreach_set("co", (G + Dg).ravel()); me.update()
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=OUT)
mag = np.linalg.norm(Dg, axis=1) * 1000
def reg(m): return round(float(np.percentile(mag[m], 95)), 1) if m.any() else None
x, y = G[:, 0], G[:, 1]
print("BUILD", json.dumps({"macro_p95_mm": MACRO95, "local_p95_mm": LOCAL95, "muscle": MUSCLE, "weight": WEIGHT, "local": LOCAL, "scale_game_per_mpfb": round(float(s), 5),
    "fit_median_mm": {"torso_legs": round(float(np.median(res[sel]) * 1000), 2), "arms": round(arm_res * 1000, 2)},
    "change_p95_mm": {"upper_arm": reg((np.abs(x) > 0.18) & (z > 1.2)), "forearm": reg((np.abs(x) > 0.3) & (z < 1.25) & (z > 1.05)),
                      "chest": reg((np.abs(x) < 0.15) & (z > 1.25) & (z < 1.45) & (y < 0)), "abs": reg((np.abs(x) < 0.12) & (z > 1.0) & (z < 1.2) & (y < 0)),
                      "thigh": reg((z > 0.55) & (z < 0.9)), "calf": reg((z > 0.15) & (z < 0.5))},
    "max_mm": round(float(mag.max()), 1)}))
