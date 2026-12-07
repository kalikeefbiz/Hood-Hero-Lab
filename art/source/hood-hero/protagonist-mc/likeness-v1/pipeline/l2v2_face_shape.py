"""Face v2, step 1: the whole head reshaped with MPFB's own face shapes, solved against the scan.

Usage: python l2v2_face_shape.py -- body_l1.blend scan_aligned.blend out.blend

Why: v1 nudged only the central face by up to 7 mm, so the generic jaw and chin stayed. The owner
asked for a squarer face with a defined jaw and chin.

1. **Shapes:** MPFB's CC0 targets are loaded straight onto BodyGame (same vertex numbering as the
   MPFB base mesh): head shape and scale, jaw and chin (width, height, prominence, bones,
   prognathism), cheekbones and cheek volume, mouth, lips, nose and neck.
2. **Solve:** a bounded least-squares fit of their weights (0 to 1 each, incr and decr as separate
   shapes) to the scan, iterated on nearest points (ICP). It covers face, jaw, chin and the front
   of the neck. Scalp and ears are left out: the scan's curls cover them there.
3. **Residual wrap:** what the shapes cannot express moves toward the scan, by up to 10 mm, over
   the whole face and jaw, smoothed.

Prints SHAPE json with each weight used and the fit before and after."""
import bpy, sys, json, gzip, os, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0])
with bpy.data.libraries.load(a[1]) as (src, dst): dst.objects = ["SCAN"]
scan = dst.objects[0]; bpy.context.scene.collection.objects.link(scan)
body = bpy.data.objects["BodyGame"]; rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"
me = body.data; V0 = np.array([v.co[:] for v in me.vertices]); n = len(V0)
dg = bpy.context.evaluated_depsgraph_get(); bvh = BVHTree.FromObject(scan, dg)
T = "/home/user/makehumancommunity/mpfb2/src/mpfb/data/targets"
UNIT = 0.1 * 1.0588 * 0.98913      # MPFB units -> this body's metres (head scale of the game mesh, then the 1.83 m step)
NAMES = []
for grp, pref in (("head", ["head-square", "head-rectangular", "head-oval", "head-round", "head-scale-horiz", "head-scale-vert", "head-scale-depth", "head-fat", "head-age"]),
                  ("chin", ["chin-width", "chin-height", "chin-prominent", "chin-bones", "chin-prognathism", "chin-triangle", "chin-cleft"]),
                  ("cheek", ["cheek-bones", "cheek-volume", "cheek-inner", "cheek-trans"]),
                  ("mouth", ["mouth-scale-horiz", "mouth-scale-vert", "mouth-scale-depth", "mouth-lowerlip-volume", "mouth-upperlip-volume", "mouth-trans"]),
                  ("nose", ["nose-scale-horiz", "nose-scale-vert", "nose-scale-depth", "nose-nostrils-width", "nose-point-width", "nose-width1", "nose-width2", "nose-width3", "nose-hump", "nose-trans"]),
                  ("neck", ["neck-scale-horiz", "neck-scale-depth"]),
                  ("eyebrows", ["eyebrows-trans", "eyebrows-angle"])):
    for f in sorted(os.listdir(os.path.join(T, grp))):
        base = f.replace(".target.gz", "")
        key = base[2:] if base[:2] in ("l-", "r-") else base
        if any(key.startswith(p) for p in pref): NAMES.append(os.path.join(grp, f))
def load(path):
    D = np.zeros((n, 3))
    for line in gzip.open(os.path.join(T, path), "rt"):
        p = line.split()
        if len(p) < 4 or p[0].startswith("#"): continue
        i = int(p[0])
        if i < n: D[i] = (float(p[1]), -float(p[3]), float(p[2]))
    return D * UNIT
# left/right pairs act together (a symmetric face)
groups = {}
for p in NAMES:
    b = os.path.basename(p).replace(".target.gz", "")
    k = b[2:] if b[:2] in ("l-", "r-") else b
    groups.setdefault(k, []).append(p)
keys = sorted(groups); Ds = [sum(load(p) for p in groups[k]) for k in keys]

nose = V0[np.argmin(np.where(V0[:, 2] > 1.55, V0[:, 1], 9))]
# fit region: face, jaw, chin and front of neck; not the scalp or ears (curls in the scan)
x, y, z = V0[:, 0], V0[:, 1], V0[:, 2]
reg = (z > nose[2] - 0.17) & (z < nose[2] + 0.07) & (y < nose[1] + 0.13) & ~((np.abs(x) > 0.062) & (z > nose[2] - 0.05) & (y > nose[1] + 0.08))
reg &= ~((z > nose[2] + 0.04) & (y > nose[1] + 0.09))
idx = np.nonzero(reg)[0]
A = np.stack([D[idx].ravel() for D in Ds], 1)              # (3m, k)
w = np.zeros(len(keys)); lam = 1e-4
def cur(w): return V0 + sum(wi * D for wi, D in zip(w, Ds))
def corr(V):
    Q = np.empty((len(idx), 3)); ok = np.ones(len(idx), bool)
    for j, i in enumerate(idx):
        loc, nrm, _, d = bvh.find_nearest(Vector(V[i]))
        Q[j] = loc; ok[j] = d < 0.015
    return Q, ok
Q, ok = corr(V0); before = float(np.median(np.linalg.norm(V0[idx][ok] - Q[ok], axis=1)))
for it in range(10):
    V = cur(w); Q, ok = corr(V)
    m = np.repeat(ok, 3)
    r = (Q - V0[idx]).ravel()
    Am, rm = A[m], r[m]
    # projected gradient on the bounded problem min |Am w - rm|^2 + lam |w|^2, 0 <= w <= 1
    H = Am.T @ Am + lam * np.eye(len(w)) * len(rm); g0 = Am.T @ rm
    L = np.linalg.eigvalsh(H).max()
    for _ in range(3000):
        w = np.clip(w - (H @ w - g0) / L, 0, 1)
V = cur(w); Q, ok = corr(V); after_shapes = float(np.median(np.linalg.norm(V[idx][ok] - Q[ok], axis=1)))
# residual wrap over the region, capped and smoothed, fading out at its edges
D = np.zeros_like(V)
for j, i in enumerate(idx):
    if ok[j]:
        d = Q[j] - V[i]; L_ = np.linalg.norm(d)
        D[i] = d * min(1.0, 0.010 / max(L_, 1e-9))
import bmesh
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
nbr = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]
wt = reg.astype(float)
for _ in range(4):
    wt = np.array([0.5 * wt[i] + 0.5 * wt[nbr[i]].mean() if nbr[i] else wt[i] for i in range(n)])
wt = np.minimum(wt * reg, 1)
for _ in range(5):
    Dn = D.copy()
    for i in idx: Dn[i] = 0.5 * D[i] + 0.5 * D[nbr[i]].mean(0)
    D = Dn
V2 = V + D * wt[:, None]
me.vertices.foreach_set("co", V2.ravel()); me.update()
Q2, ok2 = corr(V2); final = float(np.median(np.linalg.norm(V2[idx][ok2] - Q2[ok2], axis=1)))
bpy.data.objects.remove(scan)
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=a[2], compress=True)
print("SHAPE", json.dumps({"weights": {k: round(float(v), 3) for k, v in zip(keys, w) if v > 0.01}, "region_verts": int(len(idx)),
      "median_mm": {"start": round(before * 1000, 2), "after_shapes": round(after_shapes * 1000, 2), "after_wrap": round(final * 1000, 2)}}))
