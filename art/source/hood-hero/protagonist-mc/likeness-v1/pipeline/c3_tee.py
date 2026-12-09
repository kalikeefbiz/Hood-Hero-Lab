"""Clothing v2: the white crew-neck tee (reference: ../../ref/garments/tee-2026-12-07.png).

Usage: python c3_tee.py -- in.blend out.blend      (in.blend: the body with the sneakers and jeans)
Env: STAGE=shape stops after the geometry (grey material, weights); RES texture size (default 2048).

**Shape:**
- **Shell:** the body's own surface from the crew neckline to below the waist and halfway down the upper
  arm, eased 6 mm and smoothed (standard fit: it skims the chest and shoulders).
- **Sleeves:** loose set-in short sleeves, a tube at least 60 mm round the arm's axis (narrowing 4 mm to
  the hem), cut square to the arm 12.5 cm below the shoulder joint.
- **Drape:** below the chest the tee hangs. On a grid of angle round the torso by height, the cloth sits
  at the widest point above it (a 5% taper), smoothed round the body, and never closer than
  6 mm to the body or the jeans' waistband it covers. Arms are ignored: a ray stops at the first gap.
- **Hem:** straight at 94.5 cm, over the jeans; the hem and sleeve bands are turned in (2.2 and 1.8 cm).
- **Collar:** a rib band rises 1.7 cm from the neckline, leans 4 mm into the neck, folds over and comes
  back down inside, so the collar has thickness.

**Surface** (painted per texel from real 3D positions, see garment_tex): off-white cotton jersey with a
faint heather, soft drape folds, sunk seams with raised allowances (side and shoulder, armhole,
underarm, collar), twin-needle stitching at both hems and below the collar, and rib knit on the collar."""
import bpy, bmesh, sys, os, json, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as G
a = sys.argv[sys.argv.index("--") + 1:]
STAGE = os.environ.get("STAGE", "all")
body, rig = G.open_base(a[0]); B = G.bones(rig)
jeans = bpy.data.objects["MC_Jeans"]
V = np.array([v.co[:] for v in body.data.vertices]); x, y, z = V.T
side = np.where(x >= 0, 1.0, -1.0); Vl = V * np.c_[side, np.ones(len(V)), np.ones(len(V))]
SH, EL, WR = B["upperarm_l"][0], B["lowerarm_l"][0], B["hand_l"][0]
arm_s, arm_d = G.chain(Vl, [SH - np.array([0.03, 0, 0]), SH, EL, WR])
is_arm = (Vl[:, 0] > 0.165) & (arm_d < 0.09) & (z > 1.0)
fw = (WR - EL) / np.linalg.norm(WR - EL); hand = (Vl[:, 0] > 0.30) & (((Vl - WR) @ fw) > -0.03)
yb = np.clip((y + 0.07) / 0.14, 0, 1)                               # 0 at the throat, 1 at the nape
# crew neckline: a smooth line round the neck axis, 1.472 m at the throat, 1.545 at the sides (this body's
# trapezius runs flat at about 1.54 m out to the shoulder; cutting lower left a step that read as horns),
# 1.525 at the nape. A box in x left tabs up the sides of the neck; v1's lower cut read as a scoop.
nth = np.arctan2(y + 0.01, x); nr = np.hypot(x, y + 0.01); sn = np.sin(nth)
crew = (nr < 0.11) & (z > 1.545 - np.where(sn < 0, 0.073, 0.020) * np.abs(sn))
region = ~crew & (z > 0.90) & (z < 1.62) & (~is_arm | (arm_s < 1.62)) & ~hand
NA = (EL - SH) / np.linalg.norm(EL - SH)                            # upper arm direction (left)
SLEEVE_T = 0.125; HEM_Z = 0.945

bm, src = G.shell(body, region, ease=0.006, smooth_iters=25, name="tee")
dg = bpy.context.evaluated_depsgraph_get()
body_bvh = BVHTree.FromObject(body, dg); jeans_bvh = BVHTree.FromObject(jeans, dg)

def arm_frame(P):
    """t along the upper arm from the shoulder joint, perpendicular offset and its length (left-side coords)."""
    sg = np.where(P[:, 0] >= 0, 1.0, -1.0); Pl = P * np.c_[sg, np.ones(len(P)), np.ones(len(P))]
    t = (Pl - SH) @ NA; perp = Pl - SH - t[:, None] * NA
    return sg, Pl, t, perp, np.linalg.norm(perp, axis=1)

# ---- sleeves: a loose tube round the arm
P = np.array([v.co[:] for v in bm.verts])
sg, Pl, t, perp, r = arm_frame(P)
sl_w = np.clip(t / 0.04, 0, 1) * np.clip((0.095 - r) / 0.02, 0, 1) * (Pl[:, 0] > 0.15)
Rs = 0.060 - 0.004 * np.clip(t / 0.12, 0, 1)
newr = r + (np.maximum(r, Rs) - r) * sl_w
Pl2 = SH + t[:, None] * NA + perp / np.maximum(r, 1e-6)[:, None] * newr[:, None]
P = Pl2 * np.c_[sg, np.ones(len(P)), np.ones(len(P))]

# ---- torso drape
ZB = np.arange(0.90, 1.365, 0.005); NB = 144
# one fixed vertical axis: a per-height section centre jumped (the waist's slices are not closed rings),
# which put bands, a hole and the navel into the drape
def yc(zz): return np.full(np.shape(zz), -0.025) if np.ndim(zz) else -0.025
def reach(zz, th):
    """Distance from the torso axis to the outside of the body (and jeans), stopping at the first gap."""
    o = Vector((0.0, float(yc(zz)), zz)); d = Vector((math.cos(th), math.sin(th), 0.0))
    hits = []
    for bvh in (body_bvh, jeans_bvh):
        t0 = 0.0
        for _ in range(8):
            h, _, _, dist = bvh.ray_cast(o + d * t0, d, 0.30 - t0)
            if h is None: break
            t0 += dist + 1e-4; hits.append(t0)
    hits.sort(); far = 0.0
    for hh in hits:
        if far > 0 and hh - far > 0.025: break                     # the arm, past a gap
        far = hh
    return far
TH = (np.arange(NB) + 0.5) / NB * 2 * np.pi - np.pi
# 6 mm clear, 12 mm over the jeans at the hem: the jeans' front hip rises through it when the thigh lifts (jog)
REQ = np.array([[reach(zb, th) + 0.006 + 0.006 * np.clip((1.02 - zb) / 0.06, 0, 1) for th in TH] for zb in ZB])
tor = (sl_w < 0.01) & (P[:, 2] < ZB[-1])
thv = np.arctan2(P[:, 1] - yc(P[:, 2]), P[:, 0]); rv = np.hypot(P[:, 0], P[:, 1] - yc(P[:, 2]))
ki = np.clip(np.round((P[:, 2] - ZB[0]) / 0.005).astype(int), 0, len(ZB) - 1)
ji = np.clip(((thv + np.pi) / (2 * np.pi) * NB).astype(int), 0, NB - 1)
np.maximum.at(REQ, (ki[tor], ji[tor]), rv[tor])
ENV = REQ.copy(); nk = len(ZB)
for dk in range(1, nk):                                              # rows run bottom (0) to top
    ENV[:-dk] = np.maximum(ENV[:-dk], REQ[dk:] - 0.05 * 0.005 * dk)  # hangs from above, 5% taper
    ENV[dk:] = np.maximum(ENV[dk:], REQ[:-dk] - 0.40 * 0.005 * dk)
ENV = np.max([np.roll(ENV, k_, 1) for k_ in (-2, -1, 0, 1, 2)], axis=0)
for _ in range(8):
    sm = (np.roll(ENV, 1, 1) + np.roll(ENV, -1, 1) + 2 * ENV) / 4
    sm[1:-1] = 0.5 * sm[1:-1] + 0.25 * (sm[:-2] + sm[2:])
    ENV = np.maximum(REQ, sm)
from scipy.ndimage import map_coordinates
fk = (P[:, 2] - ZB[0]) / 0.005; fj = (thv + np.pi) / (2 * np.pi) * NB - 0.5
envv = map_coordinates(np.pad(ENV, ((0, 0), (1, 1)), mode="wrap"), [fk, fj + 1], order=1, mode="nearest")
w = np.clip((1.33 - P[:, 2]) / 0.06, 0, 1) * (1 - np.clip(sl_w * 4, 0, 1))
rn = rv + (np.maximum(rv, envv) - rv) * w
P[:, 0] = np.cos(thv) * rn; P[:, 1] = yc(P[:, 2]) + np.sin(thv) * rn
for v, p in zip(bm.verts, P): v.co = Vector(p)
G.subdivide(bm, 1)

# ---- hems: straight at the waist, square to the arm at the sleeve
geo = [f for f in bm.faces if f.calc_center_median().z < 1.10]
bmesh.ops.bisect_plane(bm, geom=list({e for f in geo for e in f.edges} | {v for f in geo for v in f.verts}) + geo,
                       plane_co=(0, 0, HEM_Z), plane_no=(0, 0, 1), clear_inner=True)
for sv in (1, -1):
    m_ = np.array([sv, 1, 1]); co = (SH + NA * SLEEVE_T) * m_; no = NA * m_
    geo = [f for f in bm.faces if f.calc_center_median().x * sv > 0.19 and f.calc_center_median().z > 1.15]
    bmesh.ops.bisect_plane(bm, geom=list({e for f in geo for e in f.edges} | {v for f in geo for v in f.verts}) + geo,
                           plane_co=Vector(co), plane_no=Vector(no), clear_outer=True)
bm.verts.ensure_lookup_table(); bm.verts.index_update()

def loops_of(edges):
    left = set(edges); out = []
    while left:
        e = left.pop(); cv = [e.verts[0], e.verts[1]]
        while True:
            nxt = [f for f in cv[-1].link_edges if f in left]
            if not nxt: break
            left.discard(nxt[0]); cv.append(nxt[0].other_vert(cv[-1]))
        if cv[-1] == cv[0]: cv.pop()
        out.append(cv)
    return out
loops = [l for l in loops_of([e for e in bm.edges if e.is_boundary]) if len(l) > 12]
def lc(l): return np.array([v.co[:] for v in l]).mean(0)
neck = [l for l in loops if lc(l)[2] > 1.40 and abs(lc(l)[0]) < 0.12]
hem = [l for l in loops if lc(l)[2] < 1.0]
sleeves = [l for l in loops if abs(lc(l)[0]) > 0.19 and lc(l)[2] > 1.15]
assert len(neck) == 1 and len(hem) == 1 and len(sleeves) == 2, (len(loops), [lc(l).round(2).tolist() for l in loops])
neck = neck[0]; hem = hem[0]
# smooth the edges along their own loops (the shell's boundary is stepped by the body's faces)
# the neckline: low-passed to its first 4 harmonics (repeated averaging left horns where it meets the shoulders)
Q = np.array([v.co[:] for v in neck]); arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([Q, Q[:1]]), axis=0), axis=1))]
ph = arc[:-1] / arc[-1] * 2 * np.pi; Bm = np.column_stack([np.ones_like(ph)] + [f(k * ph) for k in range(1, 5) for f in (np.cos, np.sin)])
Q = Bm @ np.linalg.lstsq(Bm, Q, rcond=None)[0]
for v, q in zip(neck, Q): v.co = Vector(q)
for lp_, it in ((hem, 6), (sleeves[0], 6), (sleeves[1], 6)):
    Q = np.array([v.co[:] for v in lp_])
    for _ in range(it): Q = 0.5 * Q + 0.25 * (np.roll(Q, 1, 0) + np.roll(Q, -1, 0))
    for v, q in zip(lp_, Q): v.co = Vector(q)

part = bm.faces.layers.int.new("part")                              # 0 shell, 1 collar, 2 hem band, 3 sleeve band
def strip(ra, rb, tag):
    for i in range(len(ra)):
        j = (i + 1) % len(ra)
        try: f = bm.faces.new((ra[i], ra[j], rb[j], rb[i])); f[part] = tag
        except ValueError: pass
folds = {}
# body hem: in 2.5 mm, up 2.2 cm
Q = np.array([v.co[:] for v in hem]); cq = np.c_[np.zeros(len(Q)), yc(Q[:, 2])]
dq = Q[:, :2] - cq; dq /= np.linalg.norm(dq, axis=1, keepdims=True)
r1 = [bm.verts.new((q[0] - d[0] * 0.0025, q[1] - d[1] * 0.0025, q[2])) for q, d in zip(Q, dq)]
r2 = [bm.verts.new((q[0] - d[0] * 0.0035, q[1] - d[1] * 0.0035, q[2] + 0.022)) for q, d in zip(Q, dq)]
strip(hem, r1, 2); strip(r1, r2, 2); folds["hem"] = Q
# sleeve hems: in 2.5 mm toward the arm, back up the arm 1.8 cm
folds["sleeve"] = []
for lp_ in sleeves:
    Q = np.array([v.co[:] for v in lp_]); sg_, Ql, t_, pp, rr = arm_frame(Q)
    dirn = pp / rr[:, None]; mm = np.c_[sg_, np.ones(len(Q)), np.ones(len(Q))]
    r1 = [bm.verts.new(Vector(((ql - d * 0.0025) * m)[0:3])) for ql, d, m in zip(Ql, dirn, mm)]
    r2 = [bm.verts.new(Vector(((ql - d * 0.0035 - NA * 0.018) * m)[0:3])) for ql, d, m in zip(Ql, dirn, mm)]
    strip(lp_, r1, 3); strip(r1, r2, 3); folds["sleeve"].append(Q)
# collar: up 1.7 cm leaning 4 mm into the neck, over, and back down inside
Q = np.array([v.co[:] for v in neck]); nc = Q[:, :2].mean(0)
dq = Q[:, :2] - nc; dq /= np.linalg.norm(dq, axis=1, keepdims=True)
def out_of_body(p, gap=0.003):
    loc, n_, _, _ = body_bvh.find_nearest(Vector(p), 0.03)
    if loc is not None and (Vector(p) - loc).dot(n_) < gap: return np.array(loc + n_ * gap)
    return p
def neck_at(q, d, up):
    # the band's top edge hugs the neck: 5 mm off its surface, found by a ray from the neck axis at that height
    o_ = Vector((nc[0], nc[1], q[2] + up)); dv = Vector((d[0], d[1], 0)); t0 = 0.0; far = 0.0
    for _ in range(4):
        h, _, _, dist = body_bvh.ray_cast(o_ + dv * t0, dv, 0.15 - t0)
        if h is None: break
        t0 += dist + 1e-4; far = t0
        if far > 0.04: break
    rr = np.linalg.norm(q[:2] - nc); target = min(rr - 0.002, max(far + 0.005, rr - 0.012))
    return np.r_[nc + d * target, q[2] + up]
c1 = np.array([neck_at(q, d, 0.017) for q, d in zip(Q, dq)])
c1 = Bm @ np.linalg.lstsq(Bm, c1, rcond=None)[0]                     # low-passed too (the push raised horns)
c1 = np.array([out_of_body(p_, 0.002) for p_ in c1])
c2 = c1 - np.c_[dq * 0.0025, np.zeros(len(Q))]
c3 = Q - np.c_[dq * 0.0030, np.full(len(Q), 0.002)]
v1 = [bm.verts.new(Vector(p)) for p in c1]; v2 = [bm.verts.new(Vector(p)) for p in c2]; v3 = [bm.verts.new(Vector(p)) for p in c3]
strip(neck, v1, 1); strip(v1, v2, 1); strip(v2, v3, 1); folds["collar_top"] = c1; folds["neckline"] = Q
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.verts.index_update(); bm.verts.ensure_lookup_table()
tee = G.to_object(bm, "MC_Tee"); bm.free()
# light smoothing of the shell, then clear of the body and the jeans
me = tee.data; PART = np.array([d.value for d in me.attributes["part"].data])
shell_v = np.ones(len(me.vertices), bool)
for p in me.polygons:
    if PART[p.index] != 0:
        for vi in p.vertices: shell_v[vi] = False
print("PUSHED", G.relax(tee, (shell_v & (np.array([v.co.z for v in me.vertices]) > HEM_Z + 0.03)).astype(float) * 0.6,
                        iters=3, keep_off=[body_bvh], gap=0.005))   # jeans: by rays (their turned-in band faces inward)
# checks: nothing of the shell inside the body or the jeans
Pf = np.array([v.co[:] for v in me.vertices]); inside = {"body": 0, "jeans": 0}
for i in np.nonzero(shell_v)[0]:
    loc, n_, _, _ = body_bvh.find_nearest(Vector(Pf[i]), 0.02)
    if loc is not None and (Vector(Pf[i]) - loc).dot(n_) < 0.001: inside["body"] += 1
    if Pf[i, 2] < 1.08 and np.hypot(Pf[i, 0], Pf[i, 1] - yc(Pf[i, 2])) < reach(Pf[i, 2], math.atan2(Pf[i, 1] - yc(Pf[i, 2]), Pf[i, 0])) + 0.001:
        inside["jeans"] += 1                                         # the jeans' outside, along the same rays
stat = {"verts": len(Pf), "tris": sum(len(p.vertices) - 2 for p in me.polygons), "hem_z": round(float(np.array(folds["hem"])[:, 2].mean()), 4),
        "inside_body": inside["body"], "inside_jeans": inside["jeans"]}

def weights():          # the hem follows the pelvis, not the thighs (it flipped up at the hip in the jog)
    # and the collar follows the chest and shoulders, not the neck (it opened into a V when the head dropped)
    def remap(Q):
        zz = np.where((np.abs(Q[:, 0]) < 0.25) & (Q[:, 2] < 1.06),
                      np.minimum(0.90 + (np.maximum(Q[:, 2], 0.90) - 0.90) * 2.0 + 0.01, 1.06), Q[:, 2])   # as the jeans under it
        return np.c_[Q[:, 0], Q[:, 1], zz]
    unw = G.weights_from_body(tee, body, rig, remap=remap)
    # neck_01 starts at 1.36 m, so the body's upper chest follows the head; the collar keeps 60% of that (a third let neck skin through when the head turned)
    # (moving the lookup point instead spiked the collar, or pulled skin through the chest)
    zt = np.array([v.co.z for v in tee.data.vertices]); keep = 1 - 0.40 * np.clip((zt - 1.38) / 0.05, 0, 1)
    gi = {g.index: g for g in tee.vertex_groups}; neckish = {g.index for g in tee.vertex_groups if g.name.startswith(("neck", "head"))}
    for v in tee.data.vertices:
        ws = {e.group: e.weight * (keep[v.index] if e.group in neckish else 1.0) for e in v.groups}
        tot = sum(ws.values())
        if tot <= 0: continue
        for gidx, w_ in ws.items(): gi[gidx].add([v.index], w_ / tot, "REPLACE")
    return unw
if STAGE == "shape":
    mat = bpy.data.materials.new("MC_Tee"); mat.use_nodes = True; bs = mat.node_tree.nodes["Principled BSDF"]
    bs.inputs["Base Color"].default_value = (0.85, 0.85, 0.83, 1); bs.inputs["Roughness"].default_value = 0.9
    tee.data.materials.append(mat); weights()
    rig.data.pose_position = "POSE"; bpy.ops.wm.save_as_mainfile(filepath=a[1])
    print("TEE", json.dumps(stat)); sys.exit(0)

# ======================================================================================================
# Pattern, surface and finish
import garment_tex as T
OUTDIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "textures")
RES = int(os.environ.get("RES", 2048))
FP = np.array([f.center[:] for f in me.polygons])
sgF, FPl, tF, perpF, rF = arm_frame(FP)
is_sl = ((FPl[:, 0] > 0.165) & (rF < 0.10) & (tF > 0.005)) | (PART == 3)
panel = np.where(FP[:, 1] < yc(np.clip(FP[:, 2], ZB[0], ZB[-1])), 0, 1)                 # torso front / back
slp = 2 + 2 * (sgF < 0) + (perpF[:, 1] > 0)                                             # sleeve L/R, front/back
panel = np.where(is_sl, slp, panel)
panel = np.where(PART == 1, np.where(FP[:, 1] < nc[1], 6, 7), panel)
T.pattern_uvs(tee, panel)
# seam polylines, from the panel borders in 3D
bmt = bmesh.new(); bmt.from_mesh(me); bmt.faces.ensure_lookup_table()
seam_pts = {"side": [], "arm": [], "under": [], "collar": []}
for e in bmt.edges:
    fs = e.link_faces
    if len(fs) != 2: continue
    p0, p1 = panel[fs[0].index], panel[fs[1].index]
    if p0 == p1: continue
    a0, a1 = sorted((p0, p1)); A_ = np.array(e.verts[0].co[:]); B_ = np.array(e.verts[1].co[:])
    if a1 >= 6: k = "collar" if a0 < 6 else None
    elif a0 <= 1 and a1 <= 1: k = "side"
    elif a0 <= 1 and a1 >= 2: k = "arm"
    else:
        mid = (A_ + B_) / 2; _, ml, mt, mp, _ = arm_frame(mid[None]); k = "under" if mp[0, 2] < 0 else None
    if k is None: continue
    n_ = max(2, int(np.linalg.norm(B_ - A_) / 0.0008))
    seam_pts[k].extend(list(A_ + (B_ - A_) * np.linspace(0, 1, n_)[:, None]))
bmt.free()
def poly_pts(Q, closed=True, step=0.0008):
    Q = np.asarray(Q); Q2 = np.vstack([Q, Q[:1]]) if closed else Q; out = []
    for p0, p1 in zip(Q2[:-1], Q2[1:]):
        n_ = max(2, int(np.linalg.norm(p1 - p0) / step)); out.extend(list(p0 + (p1 - p0) * np.linspace(0, 1, n_)[:, None]))
    return np.array(out)
# concavity, for the folds' shading
PV = np.array([v.co[:] for v in me.vertices]); NV = np.array([v.normal[:] for v in me.vertices])
E = np.array([e.vertices[:] for e in me.edges]); acc = np.zeros_like(PV); cnt = np.zeros(len(PV))
np.add.at(acc, E[:, 0], PV[E[:, 1]]); np.add.at(acc, E[:, 1], PV[E[:, 0]]); np.add.at(cnt, E[:, 0], 1); np.add.at(cnt, E[:, 1], 1)
conc = ((acc / np.maximum(cnt, 1)[:, None] - PV) * NV).sum(1)
for _ in range(6):
    a2 = np.zeros(len(PV)); np.add.at(a2, E[:, 0], conc[E[:, 1]]); np.add.at(a2, E[:, 1], conc[E[:, 0]])
    conc = 0.5 * conc + 0.5 * a2 / np.maximum(cnt, 1)
Rr = T.raster(tee, RES, {"conc": conc}, panel=panel)
M = Rr["mask"]; P3 = Rr["P"]; pid = Rr["panel"]; mpp = Rr["mpp"]
X, Y, Z = P3[..., 0], P3[..., 1], P3[..., 2]
H = np.zeros((RES, RES), np.float32); TH_ = np.zeros((RES, RES), np.float32)   # height (m), thread coverage
def g(d, s): return np.exp(-0.5 * (d / s) ** 2)
def stitch_rows(dist, rows, along, dash=0.0026, gap=0.0010, w=0.00034):
    on = (np.mod(along, dash + gap) < dash).astype(np.float32); cov = np.zeros_like(dist)
    for r_ in rows: cov = np.maximum(cov, g(dist - r_, w) * on)
    return cov
Pm = P3[M]
def dist_to(pts):
    out = np.full((RES, RES), 9.0, np.float32)
    if len(pts): out[M] = cKDTree(np.asarray(pts)).query(Pm)[0]
    return out
# seam lines from their 3D definition, not the panel borders (those step with the faces: zigzag seams)
D = {}
sgT = np.where(X >= 0, 1.0, -1.0); PlT = P3 * np.dstack([sgT, np.ones_like(X), np.ones_like(X)])
tT = (PlT - SH) @ NA; perpT = PlT - SH - tT[..., None] * NA; rT = np.linalg.norm(perpT, axis=-1)
UPp = np.array([0, 0, 1.0]) - NA[2] * NA; UPp /= np.linalg.norm(UPp); FWp = np.cross(NA, UPp)
phi = np.arctan2(perpT @ FWp, perpT @ UPp)                           # 0 on top of the arm, +-pi underneath
near_arm = (PlT[..., 0] > 0.14) & (rT < 0.11)
# armhole: drops near-vertically from the shoulder point (x 0.19 at 1.50 m) to the armpit (0.172 at 1.32 m)
# (a plane square to the A-posed arm tilted in toward the neck)
xs = 0.19 - 0.10 * np.clip(1.50 - Z, 0, 0.30)
in_sl = (PlT[..., 0] > xs) & (Z > 1.335) & (rT < 0.11)          # above the armpit (1.20 cut the side seam off square)
D["arm"] = np.where(M & (Z > 1.335) & (Z < 1.56), np.abs(PlT[..., 0] - xs), 9.0)
D["side"] = np.where(M & ~in_sl & (Z < 1.52), np.abs(Y - yc(Z)), 9.0)          # side and shoulder: one plane
D["under"] = np.where(M & in_sl & near_arm, rT * (np.pi - np.abs(phi)), 9.0)
D["collar"] = dist_to(poly_pts(folds["neckline"]))
D["hem"] = dist_to(poly_pts(folds["hem"])); D["sleeve"] = dist_to(np.vstack([poly_pts(q) for q in folds["sleeve"]]))
D["ctop"] = dist_to(poly_pts(folds["collar_top"]))
torso = M & (pid <= 1); sleeve = M & (pid >= 2) & (pid <= 5); collar = M & (pid >= 6)
along_h = X * 1.0 + Y * 0.6; along_v = Z + 0.3 * X
# seams: sunk line, raised allowance either side
for k in ("side", "arm", "under", "collar"):
    H += np.where(M, -0.00045 * g(D[k], 0.0006) + 0.00030 * g(D[k] - 0.0035, 0.0018), 0)
# twin-needle hems: double layer raised, two dashed rows near the band's top
H += np.where(torso, 0.00025 * (D["hem"] < 0.022), 0) + np.where(sleeve, 0.00025 * (D["sleeve"] < 0.018), 0)
TH_ = np.maximum(TH_, np.where(torso & (Z < 1.0), stitch_rows(D["hem"], (0.0155, 0.0215), along_h), 0))
TH_ = np.maximum(TH_, np.where(sleeve, stitch_rows(D["sleeve"], (0.0120, 0.0180), along_h + Z), 0))
TH_ = np.maximum(TH_, np.where(torso, stitch_rows(D["collar"], (0.0030, 0.0085), along_h), 0))     # below the collar
H -= 0.00018 * TH_
# rib knit on the collar
thn = np.arctan2(Y - nc[1], X - nc[0]) * 0.075
H += np.where(collar, 0.00022 * np.sin(2 * np.pi * thn / 0.0018), 0)
# drape folds: soft, long and mostly vertical on the torso, shorter on the sleeves
nf = T.value_noise(P3 * np.array([1.0, 1.0, 0.22]), 0.045, seed=3, octaves=2)
fade = np.clip(np.minimum.reduce([D["side"], D["arm"], D["hem"]]) / 0.02, 0, 1)
H += np.where(torso, 0.0016 * (nf - 0.5) * np.clip((1.34 - Z) / 0.15, 0, 1) * fade, 0)
ns = T.value_noise(P3 * np.array([0.6, 0.6, 1.0]), 0.020, seed=5, octaves=2)
H += np.where(sleeve, 0.0008 * (ns - 0.5) * np.clip(D["sleeve"] / 0.02, 0, 1), 0)
# jersey: a fine knit grain and a faint heather
kn = T.value_noise(P3, 0.0012, seed=11, octaves=1)
H += np.where(M, 0.00003 * (kn - 0.5), 0)
heat = T.value_noise(P3, 0.004, seed=13, octaves=2) - 0.5
# ---- colour (sRGB), roughness
cv = Rr["conc"]; crease = np.clip(cv / 0.0015, -1, 1)
shade = 1.0 - 0.07 * np.clip(crease, 0, 1) + 0.02 * np.clip(-crease, 0, 1) + 0.025 * heat
shade -= 0.05 * np.where(M, g(np.minimum.reduce([D["side"], D["arm"], D["under"], D["collar"]]), 0.0007), 0)
shade -= 0.06 * np.where(torso | sleeve, (nf - 0.5) * np.where(torso, np.clip((1.34 - Z) / 0.15, 0, 1), 0), 0)
base = np.array([0.925, 0.920, 0.900])
col = base[None, None] * shade[..., None]
col = col * (1 - 0.6 * TH_[..., None]) + np.array([0.80, 0.80, 0.78]) * (0.6 * TH_[..., None])
col = np.where(collar[..., None], col * 0.985, col)
rough = np.clip(0.92 + 0.03 * heat, 0.8, 1.0); MET = np.zeros_like(rough)
nrm = T.height_to_normal(H, mpp, M)
os.makedirs(OUTDIR, exist_ok=True)
paths = {k: os.path.join(OUTDIR, f"mc_tee_{k}.png") for k in ("basecolor", "normal", "orm")}
T.save_png(paths["basecolor"], np.clip(col, 0, 1), M)
T.save_png(paths["normal"], nrm * 0.5 + 0.5, M)
T.save_png(paths["orm"], np.dstack([np.ones_like(rough), rough, MET]), M)
# ---- material
mat = bpy.data.materials.new("MC_Tee"); mat.use_nodes = True; nt = mat.node_tree; bs = nt.nodes["Principled BSDF"]
def img(path, nonc):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color" if nonc else "sRGB"; im.pack(); n = nt.nodes.new("ShaderNodeTexImage"); n.image = im; return n
tc = img(paths["basecolor"], False); tn = img(paths["normal"], True); to = img(paths["orm"], True)
nm = nt.nodes.new("ShaderNodeNormalMap"); sp = nt.nodes.new("ShaderNodeSeparateColor")
nt.links.new(tc.outputs["Color"], bs.inputs["Base Color"]); nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"]); nt.links.new(to.outputs["Color"], sp.inputs["Color"])
nt.links.new(sp.outputs["Green"], bs.inputs["Roughness"]); nt.links.new(sp.outputs["Blue"], bs.inputs["Metallic"])
tee.data.materials.clear(); tee.data.materials.append(mat)
unweighted = weights()
rig.data.pose_position = "POSE"; bpy.ops.wm.save_as_mainfile(filepath=a[1])
stat.update({"panels": int(len(np.unique(panel))), "texel_coverage": round(float(M.mean()), 3),
             "mm_per_texel": round(float(np.median(mpp[M]) * 1000), 3), "unweighted": unweighted, "maps": paths})
print("TEE", json.dumps(stat))
