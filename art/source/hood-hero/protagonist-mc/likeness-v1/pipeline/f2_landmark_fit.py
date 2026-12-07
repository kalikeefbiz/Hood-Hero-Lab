"""Face v2: reshape the head to the owner's front and side photos, measured by face landmarks.

Usage: python f2_landmark_fit.py -- base.blend photo_front.png photo_side.png out.blend work_dir
Env: LMPY (python with mediapipe), LMMODEL (face_landmarker.task), LANDMARKS (landmarks.py).

Why: the owner rejected v1 (2026-12-07): the jaw and chin need far more definition, a squarer face.
The 3D scan behind v1 has a soft, generic jaw, so the photos themselves are the measure now. A
front photo alone only fixes the outline (the first try widened and softened the face), so the
side photo constrains depth: the jawline from chin to ear, the nose angle, lips and chin projection.

1. Render the head front-on and in left profile with known orthographic cameras. MediaPipe finds
   the same 478 landmarks on each photo and its matching render.
2. Each photo's landmarks are aligned to its render's on stable points only (eye corners, nose
   bridge; in profile the eye corner, bridge and the point in front of the ear), so jaw, chin,
   cheek, mouth and nose differences stay as the error to fix.
3. Each render landmark is pinned to a point on the mesh (ray from the camera, barycentric), so
   its position is linear in MPFB's face shapes. Their weights are solved (bounded 0..1) on both
   views at once, most weight on the jaw and chin. Render, detect, repeat.
4. What the shapes cannot express on the jaw and chin is moved directly: a smooth radial-basis
   field (x,z from the front, y,z from the side), mirrored so the face stays symmetric, capped at 8 mm.
Prints FIT json with the weights and the landmark error (mm) before and after."""
import bpy, sys, os, json, gzip, math, subprocess, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
BASE, PHOTO, PHOTO_S, OUT, WD = a[0], a[1], a[2], a[3], a[4]
bpy.ops.wm.open_mainfile(filepath=BASE)
sc = bpy.context.scene
body = bpy.data.objects["BodyGame"]; me = body.data
for o in sc.objects:
    if o.type == "ARMATURE": o.data.pose_position = "REST"
    if o.type == "MESH" and o.name != "BodyGame": o.hide_render = True
V0 = np.array([v.co[:] for v in me.vertices]); n = len(V0)
me.calc_loop_triangles(); TRI = np.array([t.vertices[:] for t in me.loop_triangles])
# ---- camera
RES, ORTHO = 1254, 0.30; C = np.array([0.0, -0.03, 1.665]); MM = ORTHO / RES * 1000
sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = sc.render.resolution_y = RES
w_ = sc.world or bpy.data.worlds.new("w"); sc.world = w_; w_.use_nodes = True
w_.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.42, 0.44, 1)
for i, (rx, rz, e) in enumerate([(55, 20, 3.0), (60, -120, 1.5), (40, 120, 1.2)]):
    L = bpy.data.objects.new(f"L{i}", bpy.data.lights.new(f"L{i}", "SUN")); L.data.energy = e
    L.rotation_euler = (math.radians(rx), 0, math.radians(rz)); sc.collection.objects.link(L)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = ORTHO
# view: camera placement, ray origin/direction, and which world axes the image's x and y show
VIEWS = {"front": dict(loc=(C[0], -2.0, C[2]), rot=(math.radians(90), 0, 0), ax=(0, 2), ray=lambda u, z: (Vector((u, -2.0, z)), Vector((0, 1, 0)))),
         # left profile, face toward image-left like the photo: camera on the model's left (+X), image right = +Y
         "side": dict(loc=(2.0, C[1], C[2]), rot=(math.radians(90), 0, math.radians(90)), ax=(1, 2), ray=lambda u, z: (Vector((2.0, u, z)), Vector((-1, 0, 0))))}
def px2w(view, p):
    i = VIEWS[view]["ax"][0]
    return np.stack([C[i] + (p[:, 0] / RES - 0.5) * ORTHO, C[2] + (0.5 - p[:, 1] / RES) * ORTHO], 1)
def detect(paths):
    out = os.path.join(WD, "lm.json")
    subprocess.run([os.environ["LMPY"], "-I", os.environ["LANDMARKS"], os.environ["LMMODEL"], out] + paths, check=True, capture_output=True)
    d = json.load(open(out)); return [np.array(d[p])[:, :2] for p in paths]
def render(V, tag):
    me.vertices.foreach_set("co", V.ravel()); me.update(); out = []
    for v, cfg in VIEWS.items():
        cam.location = cfg["loc"]; cam.rotation_euler = cfg["rot"]
        p = os.path.join(WD, f"f2_{tag}_{v}.png"); sc.render.filepath = p; bpy.ops.render.render(write_still=True); out.append(p)
    return out
def pin(V, view, pix):
    """barycentric surface point under each landmark pixel"""
    bvh = BVHTree.FromPolygons([Vector(v) for v in V], TRI.tolist())
    W = px2w(view, pix); i0 = VIEWS[view]["ax"][0]; out = []
    for u, z in W:
        hit = None
        for shrink in range(12):   # outline points can sit on the silhouette: step toward the face centre
            uu = u - (np.sign(u - C[i0]) if view == "front" else 1.0) * shrink * 0.0008
            o, d = VIEWS[view]["ray"](uu, z); loc, nrm, ti, dist = bvh.ray_cast(o, d)
            if loc is not None: hit = (loc, ti); break
        if hit is None: out.append(None); continue
        loc, ti = hit; t = TRI[ti]; P = V[t]
        v0, v1, v2 = P[1] - P[0], P[2] - P[0], np.array(loc) - P[0]
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01; b1 = (d11 * d20 - d01 * d21) / den; b2 = (d00 * d21 - d01 * d20) / den
        out.append((t, np.array([1 - b1 - b2, b1, b2])))
    return out
def lmpos(V, view, pins):
    ax = list(VIEWS[view]["ax"])
    return np.array([(V[p[0]] * p[1][:, None]).sum(0)[ax] if p is not None else [np.nan, np.nan] for p in pins])
# ---- MPFB shapes (lean: no fat, round or cheek-volume increase)
T = "/home/user/makehumancommunity/mpfb2/src/mpfb/data/targets"
UNIT = 0.1 * 1.0588 * 0.98913
SH = {"head": ["head-square", "head-rectangular", "head-oval", "head-scale-horiz", "head-scale-vert", "head-scale-depth", "head-fat-decr", "head-diamond", "head-triangular", "head-invertedtriangular"],
      "chin": ["chin-width", "chin-height", "chin-prominent", "chin-bones", "chin-triangle", "chin-prognathism"],
      "cheek": ["cheek-bones", "cheek-volume-decr", "cheek-inner", "cheek-trans"],
      "mouth": ["mouth-scale-horiz", "mouth-scale-vert", "mouth-trans-up", "mouth-trans-down", "mouth-trans-forward", "mouth-trans-backward", "mouth-lowerlip-volume", "mouth-upperlip-volume", "mouth-angles"],
      "nose": ["nose-scale-horiz", "nose-scale-vert", "nose-scale-depth", "nose-nostrils-width", "nose-point-width", "nose-point-up", "nose-point-down", "nose-trans-up", "nose-trans-down",
               "nose-trans-forward", "nose-trans-backward", "nose-septumangle", "nose-base", "nose-flaring", "nose-hump", "nose-curve", "nose-nostrils-angle", "nose-volume"],
      "neck": ["neck-scale-horiz", "neck-scale-depth", "neck-double-decr"], "eyebrows": ["eyebrows-trans"]}
groups = {}
for grp, pref in SH.items():
    for f in sorted(os.listdir(os.path.join(T, grp))):
        b = f.replace(".target.gz", ""); k = b[2:] if b[:2] in ("l-", "r-") else b
        if any(k.startswith(p) for p in pref): groups.setdefault(k, []).append(os.path.join(grp, f))
def load(path):
    D = np.zeros((n, 3))
    for line in gzip.open(os.path.join(T, path), "rt"):
        p = line.split()
        if len(p) < 4 or p[0].startswith("#"): continue
        i = int(p[0])
        if i < n: D[i] = (float(p[1]), -float(p[3]), float(p[2]))
    return D * UNIT
keys = sorted(groups); Ds = [sum(load(p) for p in groups[k]) for k in keys]
# ---- landmark sets and weights, per view
OVAL = [338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109, 10]
UPPER = {10, 338, 297, 332, 109, 67, 103, 54, 284, 21, 251}          # forehead: under the curls in the photo
CHIN = {152, 148, 377, 176, 400, 149, 378, 150, 379, 136, 365, 172, 397, 58, 288}
LIPS = [61, 291, 0, 17, 13, 14, 37, 267, 84, 314, 40, 270, 91, 321]
NOSE = [1, 2, 4, 98, 327, 129, 358, 48, 278, 64, 294]
BROW = [70, 63, 105, 66, 107, 336, 296, 334, 293, 300]
CHEEK = [50, 280, 123, 352, 116, 345, 207, 427, 192, 416]
F_LMS = OVAL + LIPS + NOSE + BROW + CHEEK
F_WT = np.array([5.0 if i in CHIN else (0.3 if i in UPPER else 3.0) if i in OVAL else 1.0 if i in LIPS + NOSE else 0.6 for i in F_LMS])
S_JAW = [152, 377, 400, 378, 379, 365, 397, 288, 361]                 # the visible (left) jawline, chin to ear
S_PROF = [168, 6, 197, 195, 5, 4, 1, 2, 0, 13, 14, 17, 291, 18, 200, 199, 175]
S_LMS = S_JAW + S_PROF
S_WT = np.array([5.0 if i in S_JAW else 2.0 for i in S_LMS])
SET = {"front": (F_LMS, F_WT, [33, 133, 362, 263, 168, 6, 197]), "side": (S_LMS, S_WT, [263, 168, 6, 197, 356, 389])}
def sim(A, B):
    ma, mb = A.mean(0), B.mean(0); a_, b_ = A - ma, B - mb
    U, S_, Vt = np.linalg.svd(b_.T @ a_)
    D_ = np.diag([1, np.sign(np.linalg.det(U @ Vt))]); R = U @ D_ @ Vt; s = (S_ * np.diag(D_)).sum() / (a_ ** 2).sum()
    return s, R, mb - s * R @ ma
photo = None
def step(V, tag):
    """render both views; per view: (aligned photo targets in world, model landmark pins)"""
    global photo
    rp = render(V, tag)
    if photo is None:
        ph_f, ph_s, mf, ms = detect([PHOTO, PHOTO_S] + rp); photo = {"front": ph_f, "side": ph_s}
    else:
        mf, ms = detect(rp)
    out = {}
    for v, mod in (("front", mf), ("side", ms)):
        lms, wt, stab = SET[v]
        s, R, t = sim(photo[v][stab], mod[stab]); tgt = (s * (R @ photo[v].T)).T + t
        out[v] = (px2w(v, tgt[lms]), pin(V, v, mod[lms]), tgt, mod)
    return out
def errs(V, st):
    E, Wt, J = [], [], []
    for v in ("front", "side"):
        T2, pins, _, _ = st[v]; lms, wt, _ = SET[v]
        L = lmpos(V, v, pins); ok = ~np.isnan(L[:, 0])
        E.append((T2 - L)[ok]); Wt.append(wt[ok]); J.append((v, pins, ok))
    return E, Wt, J
def report(V, st, tag):
    E, Wt, _ = errs(V, st); r = {"it": tag}
    for v, e, wt in zip(("front", "side"), E, Wt):
        r[v + "_rms_mm"] = round(float(np.sqrt(((e ** 2).sum(1) * wt).sum() / wt.sum()) * 1000), 2)
    T2, pins, _, _ = st["side"]; L = lmpos(V, "side", pins)
    r["side_chin_dy_dz_mm"] = ((T2 - L)[S_LMS.index(152)] * 1000).round(1).tolist()
    T2, pins, _, _ = st["front"]; L = lmpos(V, "front", pins)
    r["front_chin_dx_dz_mm"] = ((T2 - L)[F_LMS.index(152)] * 1000).round(1).tolist()
    print("IT", r, flush=True); return r
w = np.zeros(len(keys)); log = []
for it in range(5):
    V = V0 + sum(wi * D for wi, D in zip(w, Ds))
    st = step(V, f"it{it}"); log.append(report(V, st, it))
    if it == 4: break
    E, Wt, Jinfo = errs(V, st)
    J = np.concatenate([np.stack([lmpos(D, v, pins)[ok].ravel() for D in Ds], 1) for v, pins, ok in Jinfo], 0)
    e = np.concatenate([x.ravel() for x in E]); sw = np.sqrt(np.repeat(np.concatenate(Wt), 2))
    A_, r_ = J * sw[:, None], e * sw
    H = A_.T @ A_ + 2e-6 * len(r_) * np.eye(len(w)); g0 = A_.T @ r_
    dw = np.zeros(len(w)); stepsz = 1.0 / np.linalg.eigvalsh(H).max()
    for _ in range(4000):
        dw = np.clip(w + dw - stepsz * (H @ dw - g0), 0, 1) - w
    w = w + dw
V = V0 + sum(wi * D for wi, D in zip(w, Ds))
# ---- residual on the jaw and chin: mirrored RBF over the lower face
from mathutils.kdtree import KDTree
kd = KDTree(n)
for i, v in enumerate(V0): kd.insert(v, i)
kd.balance(); MIR = np.array([kd.find((-v[0], v[1], v[2]))[1] for v in V0])
nose = V[np.argmin(np.where(V[:, 2] > 1.55, V[:, 1], 9))]
reg = (V[:, 2] < nose[2] + 0.03) & (V[:, 2] > nose[2] - 0.20) & (V[:, 1] < nose[1] + 0.15)
SIG = 0.018
def rbf(hp, hd):
    K = np.exp(-((hp[:, None, :] - hp[None, :, :]) ** 2).sum(-1) / (2 * SIG ** 2))
    coef = np.linalg.solve(K + 1e-3 * np.eye(len(hp)), hd)
    G = np.exp(-((V[reg][:, None, :] - hp[None, :, :]) ** 2).sum(-1) / (2 * SIG ** 2)); return G @ coef
for v, ids in (("front", [i for i in OVAL if i not in UPPER]), ("side", S_JAW)):
    st = step(V, f"pre_rbf_{v}"); T2, pins, _, _ = st[v]; lms = SET[v][0]
    L = lmpos(V, v, pins); js = [lms.index(i) for i in ids if pins[lms.index(i)] is not None]
    hp = np.array([(V[pins[j][0]] * pins[j][1][:, None]).sum(0) for j in js])
    hd = np.clip(T2[js] - L[js], -0.008, 0.008)
    ax = list(VIEWS[v]["ax"]); dV = np.zeros_like(V); dV[np.nonzero(reg)[0][:, None], ax] = rbf(hp, hd)
    dM = dV[MIR] * np.array([-1, 1, 1]); V = V + (0.5 * (dV + dM) if v == "front" else np.where(np.abs(dV).sum(1, keepdims=True) > np.abs(dM).sum(1, keepdims=True), dV, dM))
st = step(V, "final"); log.append(report(V, st, "final"))
me.vertices.foreach_set("co", V.ravel()); me.update()
for o in list(sc.objects):
    if (o.type == "LIGHT" and o.name.startswith("L")) or o.name == "cam": bpy.data.objects.remove(o)
for o in sc.objects:
    if o.type == "MESH": o.hide_render = False
    if o.type == "ARMATURE": o.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("FIT", json.dumps({"weights": {k: round(float(x), 3) for k, x in zip(keys, w) if x > 0.005}, "log": log}))
