"""Wardrobe item: pullover fleece hoodie (hoodie-pullover-v1), closed front with intact kangaroo pocket,
hood down, drawcords with metal aglets, rib knit cuffs and hem band.

Adapted from art/source/hood-hero/protagonist-mc/likeness-v1/pipeline/c4_hoodie.py (Claude) on
body-male-v1 (mc_outfit_stack_v2.blend). Shared by Gemini (Baby Canon) and Codex (Mookie).

Usage:
  blender -b --factory-startup --python art/wardrobe/hoodie-pullover-v1/build_hoodie_pullover.py -- \
    art/source/hood-hero/protagonist-mc/likeness-v1/mc_outfit_stack_v2.blend /tmp/hoodie_dressed.blend
"""
import bpy, bmesh, sys, os, json, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree
from scipy.ndimage import map_coordinates

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
MC_PIPE = os.path.join(ROOT, "art/source/hood-hero/protagonist-mc/likeness-v1/pipeline")
sys.path.insert(0, MC_PIPE); sys.path.insert(0, os.path.join(ROOT, "art/pipeline/character"))
import garment_lib as G
import garment_tex as T

a = sys.argv[sys.argv.index("--") + 1:]
RES = int(os.environ.get("RES", 1024))
OUTDIR = os.environ.get("TEX_OUT", "/home/antigravity/g4_work/wardrobe_hoodie/tex")
os.makedirs(OUTDIR, exist_ok=True)

body, rig = G.open_base(a[0]); B = G.bones(rig)
jeans = bpy.data.objects["MC_Jeans"]; tee = bpy.data.objects["MC_Tee"]
V = np.array([v.co[:] for v in body.data.vertices]); x, y, z = V.T
side = np.where(x >= 0, 1.0, -1.0); Vl = V * np.c_[side, np.ones(len(V)), np.ones(len(V))]
SH, EL, WR = B["upperarm_l"][0], B["lowerarm_l"][0], B["hand_l"][0]
arm_s, arm_d = G.chain(Vl, [SH - np.array([0.03, 0, 0]), SH, EL, WR])
fw = (WR - EL) / np.linalg.norm(WR - EL); hand = (Vl[:, 0] > 0.30) & (((Vl - WR) @ fw) > -0.005)
nth = np.arctan2(y + 0.01, x); nr = np.hypot(x, y + 0.01); sn = np.sin(nth)
collar = (nr < 0.115) & (z > 1.555 - np.where(sn < 0, 0.055, 0.02) * np.abs(sn))
region = ~collar & (z > 0.90) & (z < 1.64) & ~hand
HEM_Z = 0.935; BAND = 0.055
def yc(zz): return np.full(np.shape(zz), -0.025) if np.ndim(zz) else -0.025

bm, src = G.shell(body, region, ease=0.016, smooth_iters=30, name="hoodie_pullover")
dg = bpy.context.evaluated_depsgraph_get()
body_bvh = BVHTree.FromObject(body, dg); jeans_bvh = BVHTree.FromObject(jeans, dg); tee_bvh = BVHTree.FromObject(tee, dg)

def chain_foot(Pl):
    best = np.full(len(Pl), 9.0); foot = np.zeros_like(Pl); s = np.zeros(len(Pl))
    for i, (p0, p1) in enumerate(((SH, EL), (EL, WR))):
        d = p1 - p0; t = np.clip(((Pl - p0) @ d) / (d @ d), 0, 1); f = p0 + t[:, None] * d
        dist = np.linalg.norm(Pl - f, axis=1); m = dist < best
        best[m] = dist[m]; foot[m] = f[m]; s[m] = 1 + i + t[m]
    pre = ((Pl - SH) @ (EL - SH)) < 0
    s[pre] = 1 + ((Pl[pre] - SH) @ (EL - SH)) / np.linalg.norm(EL - SH) ** 2
    return foot, s, best

# ---- sleeves: relaxed fleece tube gathered into rib cuff
P = np.array([v.co[:] for v in bm.verts]); sg = np.where(P[:, 0] >= 0, 1.0, -1.0); M3 = np.c_[sg, np.ones(len(P)), np.ones(len(P))]
Pl = P * M3; foot, s_, dch = chain_foot(Pl)
sl_w = np.clip((s_ - 0.97) / 0.12, 0, 1) * np.clip((0.12 - dch) / 0.02, 0, 1) * (Pl[:, 0] > 0.15)
Rs = np.interp(s_, [1.0, 2.0, 2.62, 2.74, 2.76, 3.2], [0.075, 0.067, 0.061, 0.052, 0.042, 0.042])
r_ = dch; newr = r_ + (np.maximum(np.where(s_ > 2.74, 0, r_), Rs) - r_) * sl_w
newr = np.where((s_ > 2.74) & (sl_w > 0), np.maximum(Rs * sl_w + r_ * (1 - sl_w), r_ + 0.004), newr)
Pl2 = foot + (Pl - foot) / np.maximum(r_, 1e-6)[:, None] * newr[:, None]
P = Pl2 * M3

# ---- torso drape over jeans (closed front, no zip split)
ZB = np.arange(0.90, 1.305, 0.005); NB = 144
def reach(zz, th):
    o = Vector((0.0, float(yc(zz)), zz)); d = Vector((math.cos(th), math.sin(th), 0.0))
    def hits_of(bvh):
        out = []; t0 = 0.0
        for _ in range(10):
            h, _, _, dist = bvh.ray_cast(o + d * t0, d, 0.30 - t0)
            if h is None: break
            t0 += dist + 1e-4; out.append(t0)
        return out
    far = 0.0
    for hh in hits_of(body_bvh):
        if far > 0 and hh - far > 0.025: break
        far = hh
    cloth = [hh for bvh in (jeans_bvh, tee_bvh) for hh in hits_of(bvh) if hh < far + 0.08]
    return max([far] + cloth)

TH = (np.arange(NB) + 0.5) / NB * 2 * np.pi - np.pi
REQ = np.array([[reach(zb, th) + 0.008 for th in TH] for zb in ZB])
tor = (sl_w < 0.01) & (P[:, 2] < ZB[-1])
thv = np.arctan2(P[:, 1] - yc(P[:, 2]), P[:, 0]); rv = np.hypot(P[:, 0], P[:, 1] - yc(P[:, 2]))
ki = np.clip(np.round((P[:, 2] - ZB[0]) / 0.005).astype(int), 0, len(ZB) - 1)
ji = np.clip(((thv + np.pi) / (2 * np.pi) * NB).astype(int), 0, NB - 1)
np.maximum.at(REQ, (ki[tor], ji[tor]), rv[tor])
ENV = REQ.copy(); nk = len(ZB)
for dk in range(1, nk):
    ENV[:-dk] = np.maximum(ENV[:-dk], REQ[dk:] - 0.025 * 0.005 * dk)
    ENV[dk:] = np.maximum(ENV[dk:], REQ[:-dk] - 0.40 * 0.005 * dk)
ENV = np.max([np.roll(ENV, k_, 1) for k_ in (-2, -1, 0, 1, 2)], axis=0)
for _ in range(8):
    sm = (np.roll(ENV, 1, 1) + np.roll(ENV, -1, 1) + 2 * ENV) / 4
    sm[1:-1] = 0.5 * sm[1:-1] + 0.25 * (sm[:-2] + sm[2:])
    ENV = np.maximum(REQ, sm)
REQP = np.pad(REQ, ((0, 0), (1, 1)), mode="wrap"); ENVP = np.pad(ENV, ((0, 0), (1, 1)), mode="wrap")
def grid_at(Gp, zz, th):
    return map_coordinates(Gp, [(zz - ZB[0]) / 0.005, (th + np.pi) / (2 * np.pi) * NB - 0.5 + 1], order=1, mode="nearest")
envv = grid_at(ENVP, P[:, 2], thv)
w = np.clip((1.30 - P[:, 2]) / 0.06, 0, 1) * (1 - np.clip(sl_w * 4, 0, 1))
rn = rv + (np.maximum(rv, envv) - rv) * w
wq = (P[:, 2] < ZB[-1]) * (1 - np.clip(sl_w * 4, 0, 1))
rn = np.where(wq > 0, np.maximum(rn, grid_at(REQP, P[:, 2], thv) * wq + rn * (1 - wq)), rn)
w = np.maximum(w, wq)
band = np.clip((HEM_Z + BAND - P[:, 2]) / 0.01, 0, 1) * w
rn = np.maximum(rn - 0.006 * band, grid_at(REQP, P[:, 2], thv) - 0.003 * band)
P[:, 0] = np.where(w > 0, np.cos(thv) * rn, P[:, 0]); P[:, 1] = np.where(w > 0, yc(P[:, 2]) + np.sin(thv) * rn, P[:, 1])
for v, p in zip(bm.verts, P): v.co = Vector(p)
G.subdivide(bm, 1)
tmp = G.to_object(bm, "tmp_relax")
Pz_ = np.array([v.co.z for v in tmp.data.vertices])
G.relax(tmp, ((Pz_ > 1.18) & (Pz_ < 1.52)).astype(float) * 0.5, iters=14, keep_off=[body_bvh], gap=0.014)
G.relax(tmp, ((Pz_ > 1.18) & (Pz_ < 1.44)).astype(float), iters=0, keep_off=[tee_bvh], gap=0.008)
for v, q in zip(bm.verts, tmp.data.vertices): v.co = q.co
bpy.data.objects.remove(tmp)

# ---- hem cut (NO front zip cut!)
geo = [f for f in bm.faces if f.calc_center_median().z < 1.10]
bmesh.ops.bisect_plane(bm, geom=list({e for f in geo for e in f.edges} | {v for f in geo for v in f.verts}) + geo,
                       plane_co=(0, 0, HEM_Z), plane_no=(0, 0, 1), clear_inner=True)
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

part = bm.faces.layers.int.new("part")   # 0 body, 1 hood, 3 drawcord, 4 metal, 5 turned-in edge
def quad(a_, b_, c_, d_, tag):
    try: f = bm.faces.new((a_, b_, c_, d_)); f[part] = tag; return f
    except ValueError: return None

loops = [l for l in loops_of([e for e in bm.edges if e.is_boundary]) if len(l) > 10]
cuffs = [l for l in loops if abs(np.mean([v.co.x for v in l])) > 0.30]
hem_loop = min([l for l in loops if l not in cuffs], key=lambda l: np.mean([v.co.z for v in l]))
neck_loop = max([l for l in loops if l not in cuffs], key=lambda l: np.mean([v.co.z for v in l]))

# Turned-in hem band
new_in = {}
def inner_of(v, how):
    key = (v.index, how)
    if key in new_in: return new_in[key]
    c = np.array(v.co[:])
    d = c[:2] - np.array([0.0, yc(c[2])]); d /= np.linalg.norm(d)
    q = np.r_[c[:2] - d * (0.004 if how == "hem1" else 0.005), c[2] + (0.0 if how == "hem1" else 0.04)]
    nv = bm.verts.new(Vector(q)); new_in[key] = nv; return nv

for i in range(len(hem_loop)):
    j = (i + 1) % len(hem_loop); va, vb = hem_loop[i], hem_loop[j]
    quad(va, vb, inner_of(vb, "hem1"), inner_of(va, "hem1"), 5)
    quad(inner_of(va, "hem1"), inner_of(vb, "hem1"), inner_of(vb, "hem2"), inner_of(va, "hem2"), 5)

# Turned-in cuffs
for lp_ in cuffs:
    Q = np.array([v.co[:] for v in lp_]); sgq = np.where(Q[:, 0] >= 0, 1.0, -1.0); Mq = np.c_[sgq, np.ones(len(Q)), np.ones(len(Q))]
    f_, _, _ = chain_foot(Q * Mq); dirn = (Q * Mq - f_); dirn /= np.linalg.norm(dirn, axis=1, keepdims=True)
    up_arm = -(WR - EL) / np.linalg.norm(WR - EL)
    r1 = [bm.verts.new(Vector((q * m_ - d * 0.004) * m_)) for q, d, m_ in zip(Q, dirn, Mq)]
    r2 = [bm.verts.new(Vector((q * m_ - d * 0.005 + up_arm * 0.03) * m_)) for q, d, m_ in zip(Q, dirn, Mq)]
    for i in range(len(lp_)):
        j = (i + 1) % len(lp_)
        quad(lp_[i], lp_[j], r1[j], r1[i], 5); quad(r1[i], r1[j], r2[j], r2[i], 5)

neck_pts = np.array([v.co[:] for v in neck_loop])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.verts.index_update()
hoodie = G.to_object(bm, "WD_HoodiePullover"); bm.free()
dg = bpy.context.evaluated_depsgraph_get(); hoodie_bvh = BVHTree.FromObject(hoodie, dg)

# ---- closed 360-degree hood, down behind neck/back
nc = neck_pts[:, :2].mean(0)
phi_n = np.mod(np.arctan2(neck_pts[:, 1] - nc[1], neck_pts[:, 0] - nc[0]) + np.pi / 2, 2 * np.pi)
order = np.argsort(phi_n); NPh = neck_pts[order]; ph_s = phi_n[order]
# Periodic wrap for smooth 360-degree interpolation
ph_w = np.r_[ph_s[-1] - 2 * np.pi, ph_s, ph_s[0] + 2 * np.pi]
NP_w = np.vstack([NPh[-1:], NPh, NPh[:1]])
NU = 120; ph_u = np.linspace(0.0, 2 * np.pi, NU, endpoint=False)
base = np.c_[[np.interp(ph_u, ph_w, NP_w[:, k]) for k in range(3)]].T
for _ in range(30):
    base = 0.5 * base + 0.25 * (np.roll(base, 1, 0) + np.roll(base, -1, 0))

# The hood is modelled as a real two-panel hood up round the head (the rest shape), swung back off the
# head and dropped with the cloth solver (wd_drape.py) onto the hoodie's back, so it folds like fleece
# instead of being drawn flat onto the back (the hood read as a flat V down the back before, 2026-12-09).
import wd_drape as D
HB, HT = B["head"]; Hc = HB + (HT - HB) * 0.45 + np.array([0.0, 0.012, 0.0])
RX, RY, RZ = 0.120, 0.140, 0.160                 # hood-up ease round the head (half-widths, m)
def on_ell(P, w):
    d = P - Hc; L = np.linalg.norm(d, axis=-1, keepdims=True); u = d / L
    r = 1.0 / np.sqrt((u[..., :1] / RX) ** 2 + (u[..., 1:2] / RY) ** 2 + (u[..., 2:] / RZ) ** 2)
    return Hc + u * (L + (r - L) * w[..., None])
def mid(al):                                      # mid-plane direction: 0 back, 90 up, 180 front (deg)
    a_ = math.radians(al); return np.array([0.0, math.cos(a_), math.sin(a_)])
def ell_pt(d):
    d = d / np.linalg.norm(d); return Hc + d / math.sqrt((d[0] / RX) ** 2 + (d[1] / RY) ** 2 + (d[2] / RZ) ** 2)
# the collar roll round the neckline is kept from the previous build (it stands off the neck and passed
# check_deform on three bodies); the hood is sewn to its top edge
PROF = [(-0.004, -0.014), (0.000, 0.012), (0.001, 0.028), (0.005, 0.038), (0.012, 0.041), (0.018, 0.035), (0.022, 0.025)]
crow = []
for b_ in base:
    d = b_[:2] - nc; d /= np.linalg.norm(d); D3 = np.r_[d, 0.0]; bk = 0.5 + 0.5 * math.sin(math.atan2(d[1], d[0])); e = 0.65 + 0.35 * bk
    crow.append([b_ + D3 * po * e + np.array([0, 0, 1.0]) * pu * e for po, pu in PROF])
crow = np.array(crow)
for k in range(crow.shape[1]):
    for _ in range(4): crow[:, k] = 0.5 * crow[:, k] + 0.25 * (np.roll(crow[:, k], 1, 0) + np.roll(crow[:, k], -1, 0))
ring = crow[:, -1]
NS, NT = 22, 26
ring_y = ring[:, 1]; bk_i = int(np.argmax(ring_y)); fr_i = int(np.argmin(ring_y))
CB = ell_pt(mid(32)); PK = ell_pt(mid(128))
def side_arc(sg):
    # neckline half from back centre to front centre on side sg, resampled by arc length
    order = [(bk_i + k * (1 if (ring[(bk_i + 1) % NU, 0] * sg) > 0 else -1)) % NU for k in range(NU)]
    pts = [ring[order[0]]]
    for j in order[1:]:
        pts.append(ring[j])
        if j == fr_i: break
    pts = np.array(pts); pts[0, 0] = 0.0; pts[-1, 0] = 0.0
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    return np.c_[[np.interp(np.linspace(0, L[-1], NS + 1), L, pts[:, k]) for k in range(3)]].T
def panel_pts(sg):
    s_ = np.linspace(0, 1, NS + 1)[:, None]; t_ = np.linspace(0, 1, NT + 1)[:, None]
    Bt = side_arc(sg)                                                        # bottom, s: back -> front
    Tp = np.array([ell_pt(mid(32 + 96 * s)) for s in s_[:, 0]])              # top seam, crown-back -> peak
    Lf = Bt[0] + (CB - Bt[0]) * t_                                           # back seam, neck -> crown-back
    SD = ell_pt(np.array([sg * 1.0, -0.30, 0.05])) + np.array([sg * 0.006, -0.01, 0])
    Rr = ((1 - t_) ** 2) * Bt[-1] + 2 * (1 - t_) * t_ * SD + (t_ ** 2) * PK  # face rim, chin -> peak
    S, Tt = np.meshgrid(s_[:, 0], t_[:, 0], indexing="ij")
    P = ((1 - Tt)[..., None] * Bt[:, None] + Tt[..., None] * Tp[:, None] + (1 - S)[..., None] * Lf[None] + S[..., None] * Rr[None]
         - ((1 - S) * (1 - Tt))[..., None] * Bt[0] - (S * (1 - Tt))[..., None] * Bt[-1]
         - ((1 - S) * Tt)[..., None] * Tp[0] - (S * Tt)[..., None] * Tp[-1])
    w = np.clip(Tt / 0.4, 0, 1); w = w * w * (3 - 2 * w); w[:, 0] = 0
    return on_ell(P, w)
hb = bmesh.new(); vid = {}
for sg in (1.0, -1.0):
    P = panel_pts(sg)
    for i in range(NS + 1):
        for k in range(NT + 1):
            key = (0.0, i, k) if (i == 0 or k == NT) else (sg, i, k)       # back and top seams are shared
            if key not in vid: vid[key] = hb.verts.new(Vector(P[i, k]))
    for i in range(NS):
        for k in range(NT):
            q_ = [vid[(0.0, a_, c_) if (a_ == 0 or c_ == NT) else (sg, a_, c_)] for a_, c_ in ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1))]
            if sg < 0: q_ = q_[::-1]
            try: hb.faces.new(q_)
            except ValueError: pass
hb.verts.index_update(); hb.normal_update()
HUP = np.array([v.co[:] for v in hb.verts])
tparam = np.zeros(len(HUP)); sparam = np.zeros(len(HUP)); sside = np.zeros(len(HUP))
for (sg, i, k), v in vid.items(): tparam[v.index] = k / NT; sparam[v.index] = i / NS; sside[v.index] = sg
VIDX = {key: v.index for key, v in vid.items()}
EYE = {sg: vid[(float(sg), NS, max(1, round(0.12 * NT)))].index for sg in (1, -1)}
hood_ob = G.to_object(hb, "WD_HoodTmp"); hb.free()
# start: swung back about the back of the neckline, more the further from the neckline
piv = ring[bk_i]; th = np.radians(float(os.environ.get("HOOD_SWING", 130))) * np.clip(tparam / 0.35, 0, 1) ** 1.5
dy, dz = HUP[:, 1] - piv[1], HUP[:, 2] - piv[2]
START = HUP.copy(); START[:, 1] = piv[1] + dy * np.cos(th) + dz * np.sin(th); START[:, 2] = piv[2] - dy * np.sin(th) + dz * np.cos(th)
# ...and pressed flat against the back (a hood lying down is two layers with the opening up, not a dome
# standing off the back: swung back unflattened, the solver kept it as a sack, 2026-12-09)
# taken off: tipped back about 95 degrees so the crown hangs down the back and the opening faces up against
# the back of the head (a neutral head-shaped collider: the library body file has no head); stiff fleece then
# holds it as the rounded shape a real hood makes there (owner's reference, 2026-12-09)
th = np.radians(float(os.environ.get("HOOD_SWING", 95))) * np.clip(tparam / 0.35, 0, 1) ** 1.5
START = HUP.copy(); START[:, 1] = piv[1] + dy * np.cos(th) + dz * np.sin(th); START[:, 2] = piv[2] - dy * np.sin(th) + dz * np.cos(th)
_fw = np.zeros_like(tparam); _y0 = piv[1] + 0.025
START[:, 1] = _y0 + (START[:, 1] - _y0) * (1 - 0.65 * _fw); START[:, 0] *= 1 + 0.15 * _fw
pin = np.where(tparam == 0, 1.0, np.where(tparam <= 1.5 / NT, 0.5, 0.0))
# the neutral body only: a character's own hair must not shape a library garment
_cache = os.environ.get("HOOD_CACHE")                                          # dev: reuse a drape while tuning
if _cache and os.path.exists(_cache) and np.load(_cache).shape == HUP.shape:
    hood_ob.data.vertices.foreach_set("co", np.load(_cache).ravel()); hood_ob.data.update()
else:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1.0, location=(0.0, float(HB[1]) + 0.028, float(HB[2]) + 0.02))   # skull, from the head bone
    headp = bpy.context.active_object; headp.scale = (0.078, 0.100, 0.120); bpy.ops.object.transform_apply(scale=True)
    colliders = [body, hoodie, headp]
    DR = D.drape(hood_ob, colliders, pin, start=START, frames=int(os.environ.get("HOOD_FRAMES", 90)))
    if _cache: np.save(_cache, DR)
    bpy.data.objects.remove(headp)
# a hood balanced on the spine rolls off to one side in the solver: the two panels are averaged with their
# mirror images, so it hangs centred with the same folds on both sides
MIR = np.arange(len(HUP))
for (sg, i, k), ix in VIDX.items():
    if sg != 0.0: MIR[ix] = VIDX[(-sg, i, k)]
_co = np.array([v.co[:] for v in hood_ob.data.vertices]); _m = _co[MIR] * np.array([-1.0, 1.0, 1.0])
_co = 0.5 * (_co + _m)
# the hood's lower part stands off the neck like the old collar roll did (the throat poked through the
# hood's front edges in Walk and Run, 39 mm, check_deform 2026-12-09)
NECK_CLR = 0.018
for j in np.nonzero(tparam < 0.4)[0]:
    q = body_bvh.find_nearest(Vector(_co[j]))
    if q[0] is None: continue
    d_ = Vector(_co[j]) - q[0]; sgn = 1.0 if d_.dot(q[1]) >= 0 else -1.0; dist = d_.length * sgn
    if dist < NECK_CLR: _co[j] = np.array(q[0] + q[1] * NECK_CLR)
hood_ob.data.vertices.foreach_set("co", _co.ravel()); hood_ob.data.update()
# thickness: a fleece double layer, so the opening shows its lining
sol = hood_ob.modifiers.new("sol", "SOLIDIFY"); sol.thickness = 0.005; sol.offset = 1.0; sol.use_even_offset = False; sol.thickness_clamp = 1.0   # even offset spiked creases
bpy.context.view_layer.objects.active = hood_ob; bpy.ops.object.modifier_apply(modifier="sol")
# eyelets: on the face rim a little above the neckline, each side
eyelet = {}
for sg, ph_e in ((1, 0.38), (-1, 2 * np.pi - 0.38)):                      # front of the neckline, as before
    eyelet[sg] = base[int(round(ph_e / (2 * np.pi / NU))) % NU] + np.array([0.0, -0.012, 0.028])
bm2 = bmesh.new(); bm2.from_mesh(hood_ob.data); part2 = bm2.faces.layers.int.new("part")
for f in bm2.faces: f[part2] = 1
CV = [[bm2.verts.new(Vector(crow[i, k])) for k in range(crow.shape[1])] for i in range(NU)]
for i in range(NU):
    for k in range(crow.shape[1] - 1):
        try: f = bm2.faces.new((CV[i][k], CV[(i + 1) % NU][k], CV[(i + 1) % NU][k + 1], CV[i][k + 1])); f[part2] = 1
        except ValueError: pass
bpy.data.objects.remove(hood_ob)

# ---- drawcords from eyelets with metal aglets
def on_front(zz, xy_dir, off):
    o = Vector((0.0, float(yc(zz)), zz)); dv = Vector((xy_dir[0], xy_dir[1], 0)).normalized()
    hit, nrm, _, _ = hoodie_bvh.ray_cast(o, dv, 0.4); last = None
    for _ in range(4):
        if hit is None: break
        last = hit; t0 = (hit - o).length + 1e-4
        hit, nrm, _, _ = hoodie_bvh.ray_cast(o + dv * t0, dv, 0.4 - t0)
    return None if last is None else np.array(last) + np.r_[xy_dir / np.linalg.norm(xy_dir), 0] * off

for sv, E in eyelet.items():
    xy = np.array([E[0], E[1] - yc(E[2])])
    pts = [E + np.array([0, -0.004, -0.004])]
    for zz in np.arange(E[2] - 0.02, 1.24, -0.012):
        q = on_front(zz, xy, 0.008)
        if q is not None: pts.append(q)
    pts = np.array(pts)
    for _ in range(6): pts[1:-1] = 0.5 * pts[1:-1] + 0.25 * (pts[:-2] + pts[2:])
    W = 0.0042; side_v = np.array([1.0, 0, 0]); nb = np.array([0, 0.0028, 0])
    Lf = [bm2.verts.new(Vector(p - side_v * W)) for p in pts]; Rf = [bm2.verts.new(Vector(p + side_v * W)) for p in pts]
    Lb = [bm2.verts.new(Vector(p - side_v * W + nb)) for p in pts]; Rb = [bm2.verts.new(Vector(p + side_v * W + nb)) for p in pts]
    for i in range(len(pts) - 1):
        for (a0, a1, b0_, b1_) in ((Lf[i], Lf[i + 1], Rf[i + 1], Rf[i]), (Rb[i], Rb[i + 1], Lb[i + 1], Lb[i])):
            try: f = bm2.faces.new((a0, a1, b0_, b1_)); f[part2] = 3
            except ValueError: pass
    end = pts[-1]; top = end + np.array([0, 0.0014, 0.026]); bot = end + np.array([0, 0.0014, -0.004])
    ring_t = []; ring_b = []
    for k in range(10):
        an = 2 * math.pi * k / 10; off = np.array([math.cos(an) * 0.0032, math.sin(an) * 0.0032, 0])
        ring_t.append(bm2.verts.new(Vector(top + off))); ring_b.append(bm2.verts.new(Vector(bot + off)))
    for k in range(10):
        k2 = (k + 1) % 10
        try: f = bm2.faces.new((ring_b[k], ring_b[k2], ring_t[k2], ring_t[k])); f[part2] = 4
        except ValueError: pass
    for rr in (ring_t, ring_b[::-1]):
        try: f = bm2.faces.new(rr); f[part2] = 4
        except ValueError: pass

bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces[:])
extra = G.to_object(bm2, "WD_HoodieParts"); bm2.free()
for o_ in bpy.context.view_layer.objects: o_.select_set(False)
hoodie.select_set(True); extra.select_set(True); bpy.context.view_layer.objects.active = hoodie
bpy.ops.object.join()
me = hoodie.data; PART = np.array([d.value for d in me.attributes["part"].data])
eyelets = {k: np.array(v) for k, v in eyelet.items()}
hood_base = base.copy()

# ---- UVs and neutral fleece texture (tintable to black or any colour via wd_fit.py)
FP = np.array([f.center[:] for f in me.polygons]); FN = np.array([f.normal[:] for f in me.polygons])
sgF = np.where(FP[:, 0] >= 0, 1.0, -1.0); FPl = FP * np.c_[sgF, np.ones(len(FP)), np.ones(len(FP))]
footF, sF, dF = chain_foot(FPl)
is_sl = (FPl[:, 0] > 0.17) & (sF > 1.02) & (dF < 0.12) & np.isin(PART, [0, 5])
perpF = FPl - footF
panel = np.where(FP[:, 1] < yc(FP[:, 2]), 0, 1)  # closed single front panel, back panel
panel = np.where(is_sl, 2 + 2 * (sgF < 0) + (perpF[:, 1] > 0), panel)
panel = np.where(PART == 1, np.where(FP[:, 0] > 0, 6, 7), panel)
bmt = bmesh.new(); bmt.from_mesh(me); bmt.faces.ensure_lookup_table()
seen = np.full(len(FP), -1); nxt = 8
for f in bmt.faces:
    if PART[f.index] not in (3, 4) or seen[f.index] >= 0: continue
    stack = [f]; seen[f.index] = nxt
    while stack:
        g_ = stack.pop()
        for e_ in g_.edges:
            for h_ in e_.link_faces:
                if seen[h_.index] < 0 and PART[h_.index] == PART[f.index] and Vector(FN[h_.index]).dot(Vector(FN[f.index])) > 0.2:
                    seen[h_.index] = nxt; stack.append(h_)
    nxt += 1
bmt.free()
panel = np.where(seen >= 0, seen, panel)
T.pattern_uvs(hoodie, panel)

PV = np.array([v.co[:] for v in me.vertices]); NV = np.array([v.normal[:] for v in me.vertices])
E_ = np.array([e_.vertices[:] for e_ in me.edges]); acc = np.zeros_like(PV); cnt = np.zeros(len(PV))
np.add.at(acc, E_[:, 0], PV[E_[:, 1]]); np.add.at(acc, E_[:, 1], PV[E_[:, 0]]); np.add.at(cnt, E_[:, 0], 1); np.add.at(cnt, E_[:, 1], 1)
conc = ((acc / np.maximum(cnt, 1)[:, None] - PV) * NV).sum(1)
for _ in range(6):
    a2 = np.zeros(len(PV)); np.add.at(a2, E_[:, 0], conc[E_[:, 1]]); np.add.at(a2, E_[:, 1], conc[E_[:, 0]])
    conc = 0.5 * conc + 0.5 * a2 / np.maximum(cnt, 1)

Rr = T.raster(hoodie, RES, {"conc": conc}, panel=panel)
M = Rr["mask"]; P3 = Rr["P"]; pid = Rr["panel"]; mpp = Rr["mpp"]
pmap = np.zeros(max(panel.max() + 1, 1), int)
for pi_ in np.unique(panel): pmap[pi_] = int(np.bincount(PART[panel == pi_]).argmax())
PT = np.where(M, pmap[np.clip(pid, 0, None)], -1)
X, Y, Z = P3[..., 0], P3[..., 1], P3[..., 2]
H = np.zeros((RES, RES), np.float32); THR = np.zeros((RES, RES), np.float32); MET = np.zeros((RES, RES), np.float32)
dark = np.zeros((RES, RES), np.float32)
def g(d, s_): return np.exp(-0.5 * (d / s_) ** 2)
def stitch_rows(dist, rows, along, dash=0.0030, gap_=0.0012, w=0.00038):
    on = (np.mod(along, dash + gap_) < dash).astype(np.float32); cov = np.zeros_like(dist)
    for r_ in rows: cov = np.maximum(cov, g(dist - r_, w) * on)
    return cov

fleece = M & np.isin(PT, [0, 1, 5])
sgT = np.where(X >= 0, 1.0, -1.0); PlT = P3 * np.dstack([sgT, np.ones_like(X), np.ones_like(X)])
flat = PlT.reshape(-1, 3); fT, sT, dT = chain_foot(flat); fT = fT.reshape(PlT.shape); sT = sT.reshape(X.shape); dT = dT.reshape(X.shape)
on_sl = fleece & (PlT[..., 0] > 0.17) & (sT > 1.02) & (dT < 0.12)

arc_t = np.arctan2(Y - yc(Z), X) * 0.17
UPp = np.array([0, 0, 1.0]); NAf = (WR - EL) / np.linalg.norm(WR - EL)
pT = PlT - fT; e1 = np.cross(NAf, UPp); e1 /= np.linalg.norm(e1); e2 = np.cross(e1, NAf)
arc_a = np.arctan2(pT @ e2, pT @ e1) * 0.045
hemband = fleece & ~on_sl & (Z < HEM_Z + BAND); cuff = on_sl & (sT > 2.74)
rib = np.where(hemband, np.sin(2 * np.pi * arc_t / 0.0030), np.where(cuff, np.sin(2 * np.pi * arc_a / 0.0026), 0))
H += 0.00030 * rib; dark += np.where(hemband | cuff, 0.10 * (0.5 - 0.5 * rib), 0)

xs = 0.205 - 0.10 * np.clip(1.50 - Z, 0, 0.30)
D = {
    "side": np.where(fleece & ~on_sl & (Z < 1.52) & (Z > HEM_Z + BAND), np.abs(Y - yc(Z)), 9.0),
    "arm":  np.where(fleece & (Z > 1.33) & (Z < 1.58), np.abs(PlT[..., 0] - xs), 9.0),
    "band": np.where(fleece & ~on_sl, np.abs(Z - (HEM_Z + BAND)), 9.0),
    "cuffj": np.where(on_sl, np.abs(sT - 2.74) * np.linalg.norm(WR - EL), 9.0),
}
kd_base = cKDTree(hood_base); D["hoodj"] = np.full(X.shape, 9.0, np.float32); D["hoodj"][M] = kd_base.query(P3[M])[0]
for k_ in ("side", "arm", "band", "cuffj"):
    H += np.where(M, -0.0005 * g(D[k_], 0.0007) + 0.00035 * g(D[k_] - 0.004, 0.0020), 0)
along_v = Z + 0.3 * X; along_h = X + 0.6 * Y
THR = np.maximum(THR, np.where(fleece & ~on_sl, stitch_rows(D["band"], (0.0030,), along_h), 0))
THR = np.maximum(THR, np.where(on_sl, stitch_rows(D["cuffj"], (0.0030,), arc_a), 0))
THR = np.maximum(THR, np.where(fleece, stitch_rows(D["arm"], (0.0040,), along_v), 0))

# ---- intact kangaroo pocket across center (no zip split)
front_body = fleece & ~on_sl & (Y < -0.03)
U_ = np.abs(X); Ztop = 1.165; Zb = HEM_Z + BAND
op_a = np.array([0.110, Ztop]); op_b = np.array([0.155, Zb + 0.02])
def seg_d(px, pz, a_, b_):
    d_ = b_ - a_; t_ = np.clip(((px - a_[0]) * d_[0] + (pz - a_[1]) * d_[1]) / (d_ @ d_), 0, 1)
    return np.hypot(px - a_[0] - t_ * d_[0], pz - a_[1] - t_ * d_[1])
slant_x = op_a[0] + (op_b[0] - op_a[0]) * np.clip((Ztop - Z) / (Ztop - op_b[1]), 0, 1)
pocket = front_body & (Z > Zb) & (Z < Ztop) & (U_ < np.where(Z > op_b[1], slant_x, op_b[0]))
d_top = np.where(front_body & (U_ < op_a[0]), np.abs(Z - Ztop), 9.0)
d_open = np.where(front_body, seg_d(U_, Z, op_a, op_b), 9.0)
d_low = np.where(front_body & (Z > Zb) & (Z < op_b[1]), np.abs(U_ - op_b[0]), 9.0)
H += np.where(pocket, 0.0007, 0)
H += np.where(front_body, -0.0010 * g(d_open, 0.0008) + 0.0006 * g(d_open - 0.0025, 0.0015), 0)
dark += np.where(front_body, 0.45 * g(d_open, 0.0009), 0)
for dd_ in (d_top, d_low): H += np.where(front_body, -0.0004 * g(dd_, 0.0007), 0)
THR = np.maximum(THR, np.where(front_body, stitch_rows(d_top, (0.0025, 0.0085), X), 0))
THR = np.maximum(THR, np.where(front_body, stitch_rows(d_open, (0.0050,), Z), 0))
THR = np.maximum(THR, np.where(front_body, stitch_rows(d_low, (0.0025,), Z), 0))

hood = M & (PT == 1)
THR = np.maximum(THR, np.where(fleece, stitch_rows(D["hoodj"], (0.0060,), along_h), 0))
for E in eyelets.values():
    de = np.linalg.norm(P3 - E[None, None], axis=-1)
    ring = M & (de > 0.0040) & (de < 0.0068)
    MET = np.maximum(MET, ring.astype(np.float32)); H += np.where(ring, 0.0008, 0); dark += np.where(M & (de <= 0.0040), 0.9, 0)

cord = M & (PT == 3); metal = M & (PT == 4)
MET = np.maximum(MET, metal.astype(np.float32))
weave = np.sin(2 * np.pi * (Z / 0.0018 + X / 0.0018))
H += np.where(cord, 0.0002 * weave, 0)

fz = T.value_noise(P3, 0.0009, seed=21, octaves=2) - 0.5
mt = T.value_noise(P3, 0.012, seed=23, octaves=2) - 0.5
H += np.where(fleece | hood, 0.00006 * fz, 0)
cv = Rr["conc"]; crease = np.clip(cv / 0.002, -1, 1)
light = 0.10 * fz + 0.06 * mt - 0.20 * np.clip(crease, 0, 1) + 0.10 * np.clip(-crease, 0, 1) - dark
# Neutral charcoal-grey base so untinted reads dark and wd_fit.py tint works for black or bright colours
base_c = np.array([0.22, 0.22, 0.23])
col = base_c[None, None] * (1 + np.clip(light, -0.75, 1.3))[..., None]
col = np.where(cord[..., None], np.array([0.16, 0.16, 0.17]) * (1 + 0.25 * weave[..., None]), col)
col = col * (1 - 0.65 * THR[..., None]) + np.array([0.30, 0.30, 0.31]) * (0.65 * THR[..., None])
col = col * (1 - MET[..., None]) + np.array([0.78, 0.78, 0.80]) * MET[..., None]
rough = np.where(MET > 0.5, 0.28, np.where(cord, 0.85, 0.94 + 0.03 * fz))
nrm = T.height_to_normal(H, mpp, M)

paths = {k: os.path.join(OUTDIR, f"hoodie_pullover_{k}.png") for k in ("basecolor", "normal", "orm")}
T.save_png(paths["basecolor"], np.clip(col, 0, 1), M)
T.save_png(paths["normal"], nrm * 0.5 + 0.5, M)
T.save_png(paths["orm"], np.dstack([np.ones_like(rough), rough, MET]), M)

mat = bpy.data.materials.new("WD_HoodiePullover"); mat.use_nodes = True; nt = mat.node_tree; bs = nt.nodes["Principled BSDF"]
def img(path, nonc):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color" if nonc else "sRGB"; im.pack()
    n_ = nt.nodes.new("ShaderNodeTexImage"); n_.image = im; return n_
tc = img(paths["basecolor"], False); tn = img(paths["normal"], True); to = img(paths["orm"], True)
nm = nt.nodes.new("ShaderNodeNormalMap"); sp = nt.nodes.new("ShaderNodeSeparateColor")
nt.links.new(tc.outputs["Color"], bs.inputs["Base Color"]); nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"]); nt.links.new(to.outputs["Color"], sp.inputs["Color"])
nt.links.new(sp.outputs["Green"], bs.inputs["Roughness"]); nt.links.new(sp.outputs["Blue"], bs.inputs["Metallic"])
me.materials.clear(); me.materials.append(mat)

# ---- weights from body (same proven remap as c4_hoodie.py)
def remap(Q):
    Q = Q.copy(); zz = Q[:, 2]
    zz = np.where((np.abs(Q[:, 0]) < 0.25) & (zz < 1.06), np.minimum(0.90 + (np.maximum(zz, 0.90) - 0.90) * 2.0 + 0.01, 1.06), zz)
    zz = np.where((np.abs(Q[:, 0]) < 0.17) & (zz > 1.47), 1.47, zz)
    Q[:, 2] = zz
    sgq = np.where(Q[:, 0] >= 0, 1.0, -1.0); Mq = np.c_[sgq, np.ones(len(Q)), np.ones(len(Q))]; Ql = Q * Mq
    f_, s_q, d_q = chain_foot(Ql); cuff = (Ql[:, 0] > 0.28) & (s_q > 2.80) & (d_q < 0.10)
    Ql[cuff] -= ((s_q[cuff] - 2.80)[:, None]) * (WR - EL)
    return Ql * Mq

unw = G.weights_from_body(hoodie, body, rig, remap=remap)
zt = np.array([v.co.z for v in hoodie.data.vertices]); keep = 1 - 0.6 * np.clip((zt - 1.40) / 0.06, 0, 1)
gi = {g.index: g for g in hoodie.vertex_groups}; neckish = {g.index for g in hoodie.vertex_groups if g.name.startswith(("neck", "head"))}
for v in hoodie.data.vertices:
    ws = {e_.group: e_.weight * (keep[v.index] if e_.group in neckish else 1.0) for e_ in v.groups}
    tot = sum(ws.values())
    if tot <= 0: continue
    for gidx, w_ in ws.items(): gi[gidx].add([v.index], w_ / tot, "REPLACE")

rig.data.pose_position = "POSE"
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=a[1], compress=True)
print("HOODIE_PULLOVER", json.dumps({
    "verts": len(me.vertices),
    "tris": sum(len(p.vertices) - 2 for p in me.polygons),
    "unweighted": unw,
    "texel_coverage": round(float(M.mean()), 3),
}))
