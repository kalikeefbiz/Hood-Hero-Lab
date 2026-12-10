"""Wardrobe item: the distressed black leather bomber (bomber-leather-v1), worn open over the tee.

Reference: Justice's owner-approved card (art/reference/characters/justice/justice-front.png, -back, -side):
an open black leather bomber with a turn-down shirt collar, a silver zip, red piping (front edges, raglan seams,
the sleeves' outer seam, the collar's edge, slanted pockets), black rib knit at the hem and the cuffs with red
stripes, sleeves pushed up to mid-forearm. Its chest, back and sleeve marks are prints (character.json), not
part of the garment: the panels are left blank for them.

Rebuilt by Claude (2026-12-10) on the construction of the MC's open puffer
(art/source/hood-hero/protagonist-mc/likeness-v1/pipeline/c6_puffer.py), replacing Codex's first version
(#165), whose collar edge was jagged, whose armholes crumpled and whose surface read as fur.

Usage:
  python art/wardrobe/bomber-leather-v1/build.py -- [in.blend] out.blend
  in.blend defaults to the MC outfit stack (body-male-v1 with the tee, jeans and head).
  Bind with: python art/pipeline/character/wd_extract.py -- out.blend BomberJacket=bomber-leather-v1
Env: RES (texture size, default 1024), TEX_OUT (where the maps are written, default beside out.blend).

**Shape:**
- **Lining line:** the body from the neck to the hips, eased; below the armpit it falls straight (a bomber
  blouses over its band), at least 8 mm clear of the tee, jeans and body. Sleeves are tubes round the arm.
- **Leather:** a thin even shell (7 mm body, 6 mm sleeves) off the lining line along smoothed normals, capped by
  the free space in front of each vertex so the armpit and inner sleeve never cross.
- **Edges:** a 5 cm rib hem band drawn in under the body; 4 cm rib cuffs at mid-forearm (the sleeves are pushed
  up, as on the card), drawn in round the forearm; the open front rounds into a facing and a zip tape.
- **Collar:** a turn-down shirt collar: a 3 cm stand round the neckline, folded over into a fall that lies on
  the shoulders and the stand, longer and pointed at the front. The fall is kept clear of the jacket under it.

**Surface:** smooth black leather with a slight gloss, a fine pebble grain, soft creases, and wear (lighter,
duller) at the edges, the seams and the elbows. Red piping as a raised bead. Silver zip teeth and slider."""
import bpy, bmesh, sys, os, json, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree
from scipy.ndimage import map_coordinates

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
MC = os.path.join(ROOT, "art/source/hood-hero/protagonist-mc/likeness-v1")
sys.path.insert(0, os.path.join(MC, "pipeline"))
import garment_lib as G
import garment_tex as T

a = sys.argv[sys.argv.index("--") + 1:]
if len(a) == 1: a = [os.path.join(MC, "mc_outfit_stack_v2.blend"), a[0]]
RES = int(os.environ.get("RES", 1024))
OUTDIR = os.environ.get("TEX_OUT", os.path.dirname(os.path.abspath(a[1])))
os.makedirs(OUTDIR, exist_ok=True)

body, rig = G.open_base(a[0]); B = G.bones(rig)
jeans = bpy.data.objects["MC_Jeans"]; tee = bpy.data.objects["MC_Tee"]; head = bpy.data.objects["MC_Head"]
V = np.array([v.co[:] for v in body.data.vertices]); x, y, z = V.T
side = np.where(x >= 0, 1.0, -1.0); Vl = V * np.c_[side, np.ones(len(V)), np.ones(len(V))]
SH, EL, WR = B["upperarm_l"][0], B["lowerarm_l"][0], B["hand_l"][0]
arm_s, arm_d = G.chain(Vl, [SH - np.array([0.03, 0, 0]), SH, EL, WR])
fw = (WR - EL) / np.linalg.norm(WR - EL)
CUFF_END = 2.52                                                # sleeve end (1 shoulder, 2 elbow, 3 wrist): pushed up
CUFF_S = CUFF_END - 0.13                                       # the rib cuff, about 4 cm
hand = (Vl[:, 0] > 0.30) & (((Vl - WR) @ fw) > -0.012)
on_forearm = ((Vl[:, 0] > 0.25) & (arm_s > CUFF_END + 0.10) & (arm_d < 0.12)) | hand
nth = np.arctan2(y + 0.01, x); nr = np.hypot(x, y + 0.01); sn = np.sin(nth)
collar = (nr < 0.115) & (z > 1.555 - np.where(sn < 0, 0.06, 0.02) * np.abs(sn))      # the collar's base, round the neck
region = ~collar & (z > 0.92) & (z < 1.64) & ~on_forearm
HEM_Z = 0.965; BAND = 0.050
L_UP = np.linalg.norm(EL - SH); L_LO = np.linalg.norm(WR - EL)
def arc_of(s): return np.where(s < 2, (s - 1) * L_UP, L_UP + (s - 2) * L_LO)
def yc(zz): return np.full(np.shape(zz), -0.025) if np.ndim(zz) else -0.025
def gap(zz):                                                          # half-width of the open front
    return 0.060 - 0.018 * np.clip((np.asarray(zz) - HEM_Z) / (1.40 - HEM_Z), 0, 1)

bm, src = G.shell(body, region, ease=0.016, smooth_iters=30, name="bomber")
dg = bpy.context.evaluated_depsgraph_get()
body_bvh = BVHTree.FromObject(body, dg); jeans_bvh = BVHTree.FromObject(jeans, dg); tee_bvh = BVHTree.FromObject(tee, dg)

def chain_foot(Pl):
    """Nearest point on the arm's bone chain (left coords): foot point and s (1 shoulder, 2 elbow, 3 wrist)."""
    best = np.full(len(Pl), 9.0); foot = np.zeros_like(Pl); s = np.zeros(len(Pl))
    for i, (p0, p1) in enumerate(((SH, EL), (EL, WR))):
        d = p1 - p0; t = np.clip(((Pl - p0) @ d) / (d @ d), 0, 1); f = p0 + t[:, None] * d
        dist = np.linalg.norm(Pl - f, axis=1); m = dist < best
        best[m] = dist[m]; foot[m] = f[m]; s[m] = 1 + i + t[m]
    pre = ((Pl - SH) @ (EL - SH)) < 0
    s[pre] = 1 + ((Pl[pre] - SH) @ (EL - SH)) / np.linalg.norm(EL - SH) ** 2
    return foot, s, best
def mirror(P): sg = np.where(P[:, 0] >= 0, 1.0, -1.0); return np.c_[sg, np.ones(len(P)), np.ones(len(P))]
def sleeve_weight(P):
    M3 = mirror(P); _, s_, dch = chain_foot(P * M3)
    return np.clip((s_ - 0.97) / 0.12, 0, 1) * np.clip((0.13 - dch) / 0.02, 0, 1) * ((P * M3)[:, 0] > 0.15), s_

# ---- sleeves: a tube round the bones (the lining line), gathered into the cuff
P = np.array([v.co[:] for v in bm.verts]); M3 = mirror(P)
Pl = P * M3; foot, s_, dch = chain_foot(Pl)
sl_w, _ = sleeve_weight(P)
Rs = np.interp(s_, [1.0, 2.0, CUFF_S - 0.06, CUFF_S, CUFF_S + 0.03, 3.2], [0.068, 0.064, 0.062, 0.060, 0.054, 0.054])
r_ = dch; newr = r_ + (np.maximum(np.where(s_ > CUFF_S, 0, r_), Rs) - r_) * sl_w
newr = np.where((s_ > CUFF_S) & (sl_w > 0), np.maximum(Rs * sl_w + r_ * (1 - sl_w), r_ + 0.004), newr)
P = (foot + (Pl - foot) / np.maximum(r_, 1e-6)[:, None] * newr[:, None]) * M3

# ---- torso: falls straight from the widest point over the tee and jeans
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
    ENV[:-dk] = np.maximum(ENV[:-dk], REQ[dk:] - 0.10 * 0.005 * dk)          # a little taper toward the band
    ENV[dk:] = np.maximum(ENV[dk:], REQ[:-dk] - 0.40 * 0.005 * dk)
ENV = np.max([np.roll(ENV, k_, 1) for k_ in (-3, -2, -1, 0, 1, 2, 3)], axis=0)
for _ in range(10):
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
P[:, 0] = np.where(w > 0, np.cos(thv) * rn, P[:, 0]); P[:, 1] = np.where(w > 0, yc(P[:, 2]) + np.sin(thv) * rn, P[:, 1])
for v, p in zip(bm.verts, P): v.co = Vector(p)
G.subdivide(bm, 1)
tmp = G.to_object(bm, "tmp_relax")
Pz_ = np.array([v.co.z for v in tmp.data.vertices])
G.relax(tmp, ((Pz_ > 1.18) & (Pz_ < 1.52)).astype(float) * 0.5, iters=14, keep_off=[body_bvh], gap=0.014)
G.relax(tmp, ((Pz_ > 1.18) & (Pz_ < 1.44)).astype(float), iters=0, keep_off=[tee_bvh], gap=0.008)
for v, q in zip(bm.verts, tmp.data.vertices): v.co = q.co
bpy.data.objects.remove(tmp)

# ---- cuts: hem, open front, the band seam, the sleeve ends and the cuff seams
def cut(faces, co, no, clear=False, inner=True):
    geo = list({e for f in faces for e in f.edges} | {v for f in faces for v in f.verts}) + list(faces)
    bmesh.ops.bisect_plane(bm, geom=geo, plane_co=co, plane_no=no, clear_inner=clear and inner, clear_outer=clear and not inner)
cut([f for f in bm.faces if f.calc_center_median().z < 1.10], (0, 0, HEM_Z), (0, 0, 1), True)
for sv in (1, -1):
    zc = 1.20
    cut([f for f in bm.faces if f.calc_center_median().y < -0.04 and -0.005 < f.calc_center_median().x * sv < 0.12
         and f.calc_center_median().z < 1.60], (sv * float(gap(zc)), 0, zc),
        Vector((sv, 0, 0.018 / (1.40 - HEM_Z))).normalized(), True)
def face_sleeve(f):
    c = np.array([f.calc_center_median()[:]]); w_, s__ = sleeve_weight(c); return float(w_[0]), float(s__[0])
cut([f for f in bm.faces if abs(f.calc_center_median().z - HEM_Z - BAND) < 0.03 and face_sleeve(f)[0] < 0.5], (0, 0, HEM_Z + BAND), (0, 0, 1))
def ring_plane(s):
    du = (EL - SH) / L_UP; dl = (WR - EL) / L_LO
    t = np.clip((s - 1.85) / 0.30, 0, 1); n = du * (1 - t) + dl * t; n /= np.linalg.norm(n)
    p = SH + du * (s - 1) * L_UP if s < 2 else EL + dl * (s - 2) * L_LO
    return p, n
for s_r, clear in ((CUFF_END, True), (CUFF_S, False)):
    p_r, n_r = ring_plane(s_r)
    for sv in (1, -1):
        m_ = np.array([sv, 1, 1.0])
        fs = [f for f in bm.faces if f.calc_center_median().x * sv > 0.15 and face_sleeve(f)[0] > 0.5
              and abs(face_sleeve(f)[1] - s_r) < 0.30]
        cut(fs, tuple(p_r * m_), tuple(n_r * m_), clear, inner=False)
# the hem cut and the sleeve-end cut can leave slivers: keep the one big island
bm.verts.ensure_lookup_table(); left = set(bm.verts); isl = []
while left:
    st = [left.pop()]; comp = [st[0]]
    while st:
        v = st.pop()
        for e in v.link_edges:
            o = e.other_vert(v)
            if o in left: left.discard(o); st.append(o); comp.append(o)
    isl.append(comp)
big = max(isl, key=len)
bmesh.ops.delete(bm, geom=[v for c in isl if c is not big for v in c], context="VERTS")
bm.verts.ensure_lookup_table(); bm.verts.index_update(); bm.faces.ensure_lookup_table()

# ---- the leather: a thin even shell off the lining line, capped by free space
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
P = np.array([v.co[:] for v in bm.verts]); nV = len(P)
NRM = np.array([v.normal[:] for v in bm.verts])
ctr_axis = np.c_[np.zeros(nV), yc(P[:, 2]) * np.ones(nV), P[:, 2]]
if ((P - ctr_axis) * NRM).sum(1).mean() < 0: NRM = -NRM; bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
E = np.array([[e.verts[0].index, e.verts[1].index] for e in bm.edges])
def lap(F, iters, keep=None):
    F = F.copy(); cnt = np.zeros(nV); np.add.at(cnt, E[:, 0], 1); np.add.at(cnt, E[:, 1], 1)
    for _ in range(iters):
        acc = np.zeros_like(F); np.add.at(acc, E[:, 0], F[E[:, 1]]); np.add.at(acc, E[:, 1], F[E[:, 0]])
        Fn = 0.5 * F + 0.5 * acc / np.maximum(cnt, 1).reshape((-1,) + (1,) * (F.ndim - 1))
        F = Fn if keep is None else np.where(keep.reshape((-1,) + (1,) * (F.ndim - 1)), F, Fn)
    return F
NRM = lap(NRM, 6); NRM /= np.linalg.norm(NRM, axis=1, keepdims=True)
bnd = np.array([v.is_boundary for v in bm.verts])
M3 = mirror(P); Pl = P * M3; footv, sv_, dv_ = chain_foot(Pl)
slw, _ = sleeve_weight(P); arcv = arc_of(sv_)
zv = P[:, 2]
hemband = (zv < HEM_Z + BAND - 0.001) & (slw < 0.5)
cuffband = (slw > 0.5) & (sv_ > CUFF_S + 0.005)
off = np.where(slw > 0.5, 0.006, 0.007).astype(float)
off = np.where(hemband, 0.004 + 0.006 * np.clip((zv - HEM_Z) / BAND, 0, 1) ** 2, off)
off = np.where(cuffband, 0.004, off)
# round the armhole the leather stands a little further off (Codex's armhole ease, #165): the tee's underarm
# folds there when the arm swings forward, and the jacket must stay outside it
ax_, az_ = np.abs(P[:, 0]), P[:, 2]
arm_ease = np.clip((ax_ - 0.150) / 0.030, 0, 1) * np.clip((0.35 - ax_) / 0.085, 0, 1)    # the armhole, not the chest
arm_ease *= np.clip((az_ - 1.20) / 0.10, 0, 1) * np.clip((1.55 - az_) / 0.13, 0, 1)
arm_ease *= np.clip((P[:, 1] + 0.11) / 0.03, 0, 1)                                # the underarm and side, not the front
off = off + 0.010 * arm_ease
tmp = G.to_object(bm, "tmp_free"); dgt = bpy.context.evaluated_depsgraph_get(); free_bvh = BVHTree.FromObject(tmp, dgt)
free = np.full(nV, 0.2)
for i in range(nV):
    h, _, _, dist = free_bvh.ray_cast(Vector(P[i] + NRM[i] * 0.002), Vector(NRM[i]), 0.2)
    if h is not None: free[i] = dist + 0.002
bpy.data.objects.remove(tmp)
off = np.maximum(np.minimum(off, 0.42 * free), 0.002)
LINING = P.copy()
P = P + NRM * off[:, None]
# the hem band: a smooth ring drawn in under the body at its top seam (the bomber blouses over it)
zt = HEM_Z + BAND; NBIN = 96
thP = np.arctan2(P[:, 1] - yc(P[:, 2]), P[:, 0]); rP = np.hypot(P[:, 0], P[:, 1] - yc(P[:, 2]))
seam = (np.abs(P[:, 2] - zt) < 0.004) & (slw < 0.5)
bins = ((thP + np.pi) / (2 * np.pi) * NBIN).astype(int) % NBIN
rb = np.zeros(NBIN); cntb = np.zeros(NBIN); np.add.at(rb, bins[seam], rP[seam]); np.add.at(cntb, bins[seam], 1)
okb = cntb > 0; ang_b = (np.arange(NBIN) + 0.5) / NBIN * 2 * np.pi - np.pi
rb = np.interp(ang_b, ang_b[okb], rb[okb] / cntb[okb], period=2 * np.pi)
for _ in range(6): rb = 0.5 * rb + 0.25 * (np.roll(rb, 1) + np.roll(rb, -1))
rband = np.interp(thP, ang_b, rb, period=2 * np.pi)
tz = np.clip((zt - P[:, 2]) / 0.012, 0, 1)
rn_ = np.maximum(rband - 0.010 * tz, grid_at(REQP, P[:, 2], thP) + 0.008)       # drawn in, 16 mm clear of the tee and jeans (it moves over them; 12 let the tee hem out at the older female's hip in IdleRubHead)
on_seam = ((np.abs(P[:, 2] - zt) < 0.0015) & (slw < 0.5)) | ((np.abs(sv_ - CUFF_S) < 0.004) & (slw > 0.5))
P = lap(P, 4, keep=on_seam | bnd)
P[hemband, 0] = np.cos(thP[hemband]) * rn_[hemband]; P[hemband, 1] = yc(P[hemband, 2]) + np.sin(thP[hemband]) * rn_[hemband]
off[hemband] = np.maximum(((P - LINING)[hemband] * NRM[hemband]).sum(1), 0.003)
for v, q in zip(bm.verts, P): v.co = Vector(q)
# the lining position travels with each shell vertex as an attribute: vertices made later reuse the slots the
# island clean-up freed, so the mesh's vertex order is not the shell's (an index slice scrambled the lookups)
lin_l = bm.verts.layers.float_vector.new("lining")
for v in bm.verts: v[lin_l] = Vector(LINING[v.index])
stat = {"hem_z": HEM_Z, "cuff_s": [round(CUFF_S, 3), CUFF_END], "shell_mm": {"max": round(float(off.max() * 1000), 1),
        "median_body": round(float(np.median(off[(slw < 0.5) & ~hemband]) * 1000), 1)}}

# ---- edges: rounded into a facing (hem, cuffs), zip tape and facing on the open front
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
part = bm.faces.layers.int.new("part")          # 0 shell, 1 collar, 2 zip tape, 4 metal, 5 facing
for f in bm.faces: f[part] = 0
def quad(a_, b_, c_, d_, tag):
    try: f = bm.faces.new((a_, b_, c_, d_)); f[part] = tag; return f
    except ValueError: return None
loops = [l for l in loops_of([e for e in bm.edges if e.is_boundary]) if len(l) > 10]
cuffs = [l for l in loops if abs(np.mean([v.co.x for v in l])) > 0.30]
main = max(loops, key=len)
stat["edge_loops"] = {"all": len(loops), "cuffs": len(cuffs), "main": len(main)}
def kind(v):
    c = v.co
    if c.z < HEM_Z + 0.004: return "hem"
    if c.y < -0.03 and abs(abs(c.x) - float(gap(c.z))) < 0.012 and c.z < 1.50: return "zip"
    return "neck"
K = [kind(v) for v in main]
nIn = {}
def facing(v, inward_dir, depth, roll=0.003):
    """Rows behind an edge vertex: roll over the edge, back through the thickness, then `depth` along inward_dir."""
    key = v.index
    if key in nIn: return nIn[key]
    i = v.index; c = P[i]; n = NRM[i]; t = off[i]
    r0 = c - n * t * 0.5 - inward_dir * roll
    r1 = c - n * (t + 0.002)
    r2 = r1 + inward_dir * depth
    out = [bm.verts.new(Vector(q)) for q in (r0, r1, r2)]; nIn[key] = out; return out
nM = len(main)
hem_in = lambda v: np.array([0, 0, 1.0])
def zip_in(v):
    sv = 1 if v.co.x > 0 else -1; return np.array([sv, 0.15, 0.0]) / np.linalg.norm([1, 0.15, 0])
for i in range(nM):
    j = (i + 1) % nM; va, vb = main[i], main[j]
    if K[i] == K[j] == "hem":
        A_ = facing(va, hem_in(va), 0.04); B_ = facing(vb, hem_in(vb), 0.04)
        quad(va, vb, B_[0], A_[0], 5); quad(A_[0], B_[0], B_[1], A_[1], 5); quad(A_[1], B_[1], B_[2], A_[2], 5)
    elif K[i] == K[j] == "zip":
        A_ = facing(va, zip_in(va), 0.022); B_ = facing(vb, zip_in(vb), 0.022)
        quad(va, vb, B_[0], A_[0], 2); quad(A_[0], B_[0], B_[1], A_[1], 5); quad(A_[1], B_[1], B_[2], A_[2], 5)
for sv in (1, -1):                                  # the zip tape: a thin strip out of the edge toward the centre
    ed = [v for v, k in zip(main, K) if k == "zip" and (v.co.x > 0) == (sv > 0)]
    ed.sort(key=lambda v: v.co.z)
    tape = []
    for v in ed:
        r0 = nIn[v.index][0]; q = np.array(r0.co[:]) + np.array([-sv * 0.010, -0.001, 0])
        tape.append((r0, bm.verts.new(Vector(q)), bm.verts.new(Vector(q + np.array([0, 0.0025, 0])))))
    for (a0, a1, a2), (b0, b1, b2) in zip(tape[:-1], tape[1:]):
        quad(a0, b0, b1, a1, 2); quad(a1, b1, b2, a2, 2)
for lp_ in cuffs:
    up_arm = -(WR - EL) / np.linalg.norm(WR - EL)
    rows = [facing(v, up_arm * np.array([1 if v.co.x > 0 else -1, 1, 1]), 0.03) for v in lp_]
    for i in range(len(lp_)):
        j = (i + 1) % len(lp_)
        quad(lp_[i], lp_[j], rows[j][0], rows[i][0], 5); quad(rows[i][0], rows[j][0], rows[j][1], rows[i][1], 5)
        quad(rows[i][1], rows[j][1], rows[j][2], rows[i][2], 5)
neck_pts = np.array([v.co[:] for v, k in zip(main, K) if k == "neck"])
bm.verts.index_update()
jacket = G.to_object(bm, "BomberJacket"); bm.free()

# ---- the shirt collar: a stand round the neckline folded over into a fall that lies on the shoulders
nc = neck_pts[:, :2].mean(0)
phi_n = np.mod(np.arctan2(neck_pts[:, 1] - nc[1], neck_pts[:, 0] - nc[0]) + np.pi / 2, 2 * np.pi)   # 0 at the front centre
order = np.argsort(phi_n); NPh = neck_pts[order]; ph_s = phi_n[order]
NU = 110; ph_u = np.linspace(ph_s.min(), ph_s.max(), NU)
base = np.c_[[np.interp(ph_u, ph_s, NPh[:, k]) for k in range(3)]].T
for _ in range(30): base[1:-1] = 0.5 * base[1:-1] + 0.25 * (base[:-2] + base[2:])
# (outward, up): tucked under the shell, the stand up its inner face, over the fold, the fall down and out
STAND = [(-0.010, -0.016), (-0.006, 0.000), (-0.004, 0.014), (-0.002, 0.026), (0.002, 0.033), (0.008, 0.034)]
FALL = [(0.014, 0.026), (0.020, 0.014), (0.026, 0.001), (0.032, -0.012), (0.037, -0.025), (0.041, -0.036)]
NS = len(STAND)
grid = []
for b_, ph in zip(base, ph_u):
    d = b_[:2] - nc; d /= np.linalg.norm(d); bk = 0.5 + 0.5 * math.sin(math.atan2(d[1], d[0]))   # 0 front, 1 spine
    end = min(1.0, (ph - ph_u[0]) / 0.45, (ph_u[-1] - ph) / 0.45)                           # 0 at the collar's ends
    point = (1 - max(end, 0)) ** 2                                                         # the front points
    row = []
    for po, pu in STAND: row.append(b_ + np.r_[d * po, pu])
    for k, (po, pu) in enumerate(FALL):
        f_ = (k + 1) / len(FALL); ln = 1 + 0.9 * point * f_                                   # longer toward the point
        po_ = 0.008 + (po - 0.008) * ln; pu_ = 0.034 + (pu - 0.034) * ln
        row.append(b_ + np.r_[d * po_, pu_])
    grid.append(row)
grid = np.array(grid)
for k in range(grid.shape[1]):
    for _ in range(3): grid[1:-1, k] = 0.5 * grid[1:-1, k] + 0.25 * (grid[:-2, k] + grid[2:, k])
# the stand clear of the neck, head and hair: per column, moved out radially as a whole (puffer, c6)
Hm = np.array([v.co[:] for v in head.data.vertices]); mwh = np.array(head.matrix_world); Hm = Hm @ mwh[:3, :3].T + mwh[:3, 3]
OBST = np.r_[Hm[Hm[:, 2] < 1.70], V[V[:, 2] > 1.48]]
dirs = grid[:, 0, :2] - nc; dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
oth = np.arctan2(OBST[:, 1] - nc[1], OBST[:, 0] - nc[0]); orad = np.hypot(OBST[:, 0] - nc[0], OBST[:, 1] - nc[1])
shift = np.zeros(NU)
for i in range(NU):
    th_i = math.atan2(dirs[i, 1], dirs[i, 0]); dth = np.abs(np.angle(np.exp(1j * (oth - th_i))))
    zlo, zhi = grid[i, :NS, 2].min(), grid[i, :NS, 2].max()
    m = (dth < 0.10) & (OBST[:, 2] > zlo) & (OBST[:, 2] < zhi)
    if not m.any(): continue
    req = (orad[m] * np.cos(dth[m])).max() + 0.008
    rin = ((grid[i, :NS, :2] - nc) @ dirs[i]).min()
    shift[i] = min(max(0.0, req - rin), 0.025)
for _ in range(25):
    sm = shift.copy(); sm[1:-1] = 0.5 * shift[1:-1] + 0.25 * (shift[:-2] + shift[2:]); shift = np.maximum(sm, shift * 0.98)
grid[:, :, :2] += (dirs * shift[:, None])[:, None, :] * np.clip((grid[:, :, 2:3] - grid[:, :1, 2:3] + 0.02) / 0.04, 0, 1)
# the fall lies on the jacket: anything of it under the jacket's surface (or within 3 mm) is lifted out,
# then smoothed along the collar and down each column, repeatedly (no step where it rests on the shoulder)
dgj = bpy.context.evaluated_depsgraph_get(); jk_bvh = BVHTree.FromObject(jacket, dgj)
lifted = 0
for it in range(12):
    moved = 0
    for i in range(NU):
        for k in range(NS, grid.shape[1]):
            q = Vector(grid[i, k]); loc, n_, _, dist = jk_bvh.find_nearest(q, 0.08)
            if loc is not None and (q - loc).dot(n_) < 0.003:
                grid[i, k] = np.array(loc + n_ * 0.0035); moved += 1
    lifted = max(lifted, moved)
    if it < 11:
        for k in range(NS, grid.shape[1]):
            grid[1:-1, k] = 0.5 * grid[1:-1, k] + 0.25 * (grid[:-2, k] + grid[2:, k])
        grid[:, NS:-1] = 0.6 * grid[:, NS:-1] + 0.2 * (grid[:, NS - 1:-2] + grid[:, NS + 1:])
bm2 = bmesh.new(); part2 = bm2.faces.layers.int.new("part")
GV = [[bm2.verts.new(Vector(grid[i, k])) for k in range(grid.shape[1])] for i in range(NU)]
for i in range(NU - 1):
    for k in range(grid.shape[1] - 1):
        try: f = bm2.faces.new((GV[i][k], GV[i + 1][k], GV[i + 1][k + 1], GV[i][k + 1])); f[part2] = 1
        except ValueError: pass
collar_base = base.copy()
stat["collar"] = {"columns_moved": int((shift > 0.001).sum()), "shift_mm": round(float(shift.max() * 1000), 1), "fall_lifted": lifted}

# ---- the zip's slider and pull (silver), at the hem on the wearer's right
zx = -float(gap(HEM_Z)) - 0.002
Pp = np.array([v.co[:] for v in jacket.data.vertices])
near = Pp[(np.abs(Pp[:, 0] - zx) < 0.012) & (np.abs(Pp[:, 2] - HEM_Z - 0.015) < 0.012)]
zy = (near[:, 1].min() if len(near) else -0.16) - 0.004
def plate(cx, cz, w_, h_, yy, tag, th=0.003):
    vs = [bm2.verts.new(Vector((cx + dx, yy, cz + dz))) for dx, dz in ((-w_, -h_), (w_, -h_), (w_, h_), (-w_, h_))]
    vb = [bm2.verts.new(Vector((cx + dx, yy + th, cz + dz))) for dx, dz in ((-w_, -h_), (w_, -h_), (w_, h_), (-w_, h_))]
    for qd in ((vs[0], vs[1], vs[2], vs[3]), (vb[3], vb[2], vb[1], vb[0]), (vs[0], vb[0], vb[1], vs[1]),
               (vs[1], vb[1], vb[2], vs[2]), (vs[2], vb[2], vb[3], vs[3]), (vs[3], vb[3], vb[0], vs[0])):
        try: f = bm2.faces.new(qd); f[part2] = tag
        except ValueError: pass
plate(zx, HEM_Z + 0.012, 0.0055, 0.009, zy, 4); plate(zx, HEM_Z - 0.010, 0.0035, 0.012, zy - 0.0015, 4, 0.002)
bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces[:])
extra = G.to_object(bm2, "BomberParts"); bm2.free()
for o_ in bpy.context.view_layer.objects: o_.select_set(False)
jacket.select_set(True); extra.select_set(True); bpy.context.view_layer.objects.active = jacket
bpy.ops.object.join()
me = jacket.data; PART = np.array([d.value for d in me.attributes["part"].data])
LIN = np.array([d.vector[:] for d in me.attributes["lining"].data]); SHELL = np.linalg.norm(LIN, axis=1) > 0.1
def on_lining(Q): Q = Q.copy(); Q[SHELL] = LIN[SHELL]; return Q

# ---- checks (rest pose): nothing of the tee or body shows through the jacket
dg = bpy.context.evaluated_depsgraph_get(); jk_bvh = BVHTree.FromObject(jacket, dg)
def uncovered(obj, zmin, zmax, skip=None):
    """Vertices of `obj` in the jacket's height range, outside the open front, that the jacket does not hide
    (a ray straight out from the torso axis, or from the arm's bone, meets nothing of the jacket)."""
    Q = np.array([v.co[:] for v in obj.data.vertices])
    m = (Q[:, 2] > zmin) & (Q[:, 2] < zmax) & ~((Q[:, 1] < yc(Q[:, 2])) & (np.abs(Q[:, 0]) < gap(Q[:, 2]) + 0.03))
    if skip is not None: m &= ~skip
    bad = 0
    Mq = mirror(Q); fq, sq, dq = chain_foot(Q * Mq); on_arm = ((Q * Mq)[:, 0] > 0.17) & (sq > 1.3) & (dq < 0.10)
    on_arm &= (sq > 1.9) | (((Q * Mq) - fq)[:, 0] > 0)
    for q, f_, arm_ in zip(Q[m], (fq * Mq)[m], on_arm[m]):
        d = Vector(q - f_).normalized() if arm_ else Vector((q[0], q[1] - float(yc(q[2])), 0.0)).normalized()
        h, _, _, _ = jk_bvh.ray_cast(Vector(q), d, 0.5)
        if h is None:
            bad += 1
            if os.environ.get("DEBUG"): print("UNCOVERED", obj.name, np.round(q, 3))
    return bad
bare = ((Vl[:, 0] > 0.25) & (arm_s > CUFF_END - 0.06) & (arm_d < 0.14)) | ((Vl[:, 0] > 0.30) & (((Vl - WR) @ fw) > -0.03))   # the forearm the pushed-up sleeve leaves bare, the hand
Tq = np.array([v.co[:] for v in tee.data.vertices]); Tl = Tq * mirror(Tq)
t_s, t_d = G.chain(Tl, [SH - np.array([0.03, 0, 0]), SH, EL, WR])
pt_tee = uncovered(tee, HEM_Z + 0.005, 1.50, skip=(Tl[:, 0] > 0.25) & (t_s > CUFF_END - 0.06) & (t_d < 0.14))
pt_body = uncovered(body, HEM_Z + 0.005, 1.48, skip=bare)
assert (pt_tee == 0 and pt_body == 0) or os.environ.get("NOCHECK"), (pt_tee, pt_body)
stat.update({"verts": len(me.vertices), "tris": sum(len(p.vertices) - 2 for p in me.polygons),
             "parts": {k: int((PART == i).sum()) for i, k in enumerate(["shell", "collar", "zip", "-", "metal", "facing"])},
             "tee_uncovered": pt_tee, "body_uncovered": pt_body})

def weights():
    """Nearest body weights looked up on the lining line; the hem as the tee and jeans under it; the collar from
    below the neck (it must not follow the head); the cuffs from the forearm, not the hand."""
    def remap(Q):
        Q = Q.copy()
        Q = on_lining(Q)
        zz = Q[:, 2]
        zz = np.where((np.abs(Q[:, 0]) < 0.25) & (zz < 1.06), np.minimum(0.90 + (np.maximum(zz, 0.90) - 0.90) * 2.0 + 0.01, 1.06), zz)
        zz = np.where((np.abs(Q[:, 0]) < 0.17) & (zz > 1.47), 1.47, zz)
        Q[:, 2] = zz
        Mq = mirror(Q); Ql = Q * Mq
        f_, s_q, d_q = chain_foot(Ql)
        arm = (Ql[:, 0] > 0.17) & (s_q > 1.0) & (d_q < 0.16)
        Ql[arm] = f_[arm] + (Ql[arm] - f_[arm]) / np.maximum(d_q[arm], 1e-6)[:, None] * 0.025
        return Ql * Mq
    unw = G.weights_from_body(jacket, body, rig, remap=remap)
    PW = on_lining(np.array([v.co[:] for v in jacket.data.vertices]))
    zt_ = PW[:, 2]; keep = 1 - 0.6 * np.clip((zt_ - 1.40) / 0.06, 0, 1)
    slw_all, _ = sleeve_weight(PW)
    arm_keep = np.where(zt_ < 1.40, np.clip(slw_all / 0.5, 0, 1), 1.0)
    gi = {g.index: g for g in jacket.vertex_groups}; neckish = {g.index for g in jacket.vertex_groups if g.name.startswith(("neck", "head"))}
    armish = {g.index for g in jacket.vertex_groups if g.name.startswith(("upperarm", "lowerarm", "elbow", "hand"))}
    for v in jacket.data.vertices:
        ws0 = {e_.group: e_.weight for e_ in v.groups}
        ws = {k: w_ * (keep[v.index] if k in neckish else arm_keep[v.index] if k in armish else 1.0) for k, w_ in ws0.items()}
        if sum(ws.values()) < 1e-4: ws = ws0
        tot = sum(ws.values())
        if tot <= 0: continue
        for gidx, w_ in ws.items(): gi[gidx].add([v.index], w_ / tot, "REPLACE")
    return unw

def follow_tee(jacket, tee, PWl):
    """Round the armhole, over the chest and at the hem band, the jacket takes on the weights of the tee under it, so the two
    layers move as one where they lie close (Codex's step from the first bomber, #165, widened to the chest:
    the arm weights alone carried the front of the armhole through the tee in every clip)."""
    inner_points = np.array([v.co[:] for v in tee.data.vertices])
    distances, nearest = cKDTree(inner_points).query(PWl, k=3)
    ax, _, az = np.abs(PWl).T
    region = np.clip((ax - 0.05) / 0.05, 0, 1) * np.clip((0.34 - ax) / 0.07, 0, 1)
    region *= np.clip((az - 1.12) / 0.10, 0, 1) * np.clip((1.64 - az) / 0.08, 0, 1)        # up to the collarbone
    # the waist and the ribbed hem band below the chest region follow it too (the two overlap from 1.12
    # to 1.17 m): on the hip weights alone the waist crossed the tee's side when the older female raised
    # an arm (IdleRubHead, 15.3 mm, limit 15)
    hem = np.clip((1.17 - az) / 0.05, 0, 1) * np.clip((0.34 - ax) / 0.07, 0, 1)
    region = np.maximum(region, hem)
    blend = region * np.clip((0.090 - distances[:, 0]) / 0.040, 0, 1)        # full within 5 cm (the body hangs off the tee)
    groups = {gr.name: gr for gr in jacket.vertex_groups}
    for index in np.flatnonzero(blend > 0.01):
        vertex = jacket.data.vertices[index]
        existing = [(jacket.vertex_groups[e_.group].name, e_.weight) for e_ in vertex.groups]
        wts = {name: value * (1 - blend[index]) for name, value in existing}
        prox = 1 / np.maximum(distances[index], 0.002); prox /= prox.sum()
        for ii, infl in zip(nearest[index], prox):
            for e_ in tee.data.vertices[ii].groups:
                name = tee.vertex_groups[e_.group].name
                wts[name] = wts.get(name, 0) + e_.weight * infl * blend[index]
        strongest = sorted(wts.items(), key=lambda kv: kv[1], reverse=True)[:4]
        total = sum(v_ for _, v_ in strongest)
        for name, _ in existing: groups[name].remove([int(index)])
        for name, v_ in strongest:
            if name not in groups: groups[name] = jacket.vertex_groups.new(name=name)
            groups[name].add([int(index)], float(v_ / total), "REPLACE")
    return int((blend > 0.01).sum())

# ======================================================================================================
# Pattern, surface and finish
nAll = len(me.vertices)
PW = on_lining(np.array([v.co[:] for v in me.vertices]))
slwV, sV = sleeve_weight(PW); arcV = arc_of(sV)
FP = np.array([f.center[:] for f in me.polygons])
fslw = np.array([slwV[list(f.vertices)].mean() for f in me.polygons])
is_sl = (fslw > 0.5) & np.isin(PART, [0, 5])
sgF = np.where(FP[:, 0] >= 0, 1.0, -1.0); FPl = FP * np.c_[sgF, np.ones(len(FP)), np.ones(len(FP))]
footF, _, _ = chain_foot(FPl); perpF = FPl - footF
panel = np.where(FP[:, 1] < yc(FP[:, 2]), np.where(FP[:, 0] > 0, 0, 1), 2)              # front L, front R, back
panel = np.where(is_sl, 3 + 2 * (sgF < 0) + (perpF[:, 1] > 0), panel)                   # sleeves L/R, front/back halves
panel = np.where(PART == 1, np.where(FP[:, 0] > 0, 7, 8), panel)                         # collar halves
panel = np.where(PART == 2, np.where(FP[:, 0] > 0, 9, 10), panel)                        # zip tapes
panel = np.where((PART == 5) & ~is_sl, 11 + (FP[:, 0] < 0), panel)                       # body facings
seen = np.full(len(FP), -1); mf = np.nonzero(PART == 4)[0]
seen[mf] = int(panel.max()) + 1 + np.arange(len(mf))                                      # metal: each flat face its own island
panel = np.where(seen >= 0, seen, panel)
T.pattern_uvs(jacket, panel)
# concavity (creases), and distance to the jacket's open edges (wear)
PV = np.array([v.co[:] for v in me.vertices]); NV = np.array([v.normal[:] for v in me.vertices])
E_ = np.array([e_.vertices[:] for e_ in me.edges]); acc = np.zeros_like(PV); cnt = np.zeros(len(PV))
np.add.at(acc, E_[:, 0], PV[E_[:, 1]]); np.add.at(acc, E_[:, 1], PV[E_[:, 0]]); np.add.at(cnt, E_[:, 0], 1); np.add.at(cnt, E_[:, 1], 1)
conc = ((acc / np.maximum(cnt, 1)[:, None] - PV) * NV).sum(1)
for _ in range(4):
    a2 = np.zeros(len(PV)); np.add.at(a2, E_[:, 0], conc[E_[:, 1]]); np.add.at(a2, E_[:, 1], conc[E_[:, 0]])
    conc = 0.5 * conc + 0.5 * a2 / np.maximum(cnt, 1)
bmc = bmesh.new(); bmc.from_mesh(me); edge_v = np.array([v.co[:] for v in bmc.verts if v.is_boundary]); bmc.free()
dEdge, _ = cKDTree(edge_v).query(PV)
Rr = T.raster(jacket, RES, {"conc": conc, "slw": slwV, "arc": arcV, "lz": PW[:, 2], "lx": PW[:, 0], "ly": PW[:, 1], "de": dEdge}, panel=panel)
M = Rr["mask"]; P3 = Rr["P"]; pid = Rr["panel"]; mpp = Rr["mpp"]
pmap = np.zeros(max(panel.max() + 1, 1), int)
for pi_ in np.unique(panel): pmap[pi_] = int(np.bincount(PART[panel == pi_]).argmax())
PT = np.where(M, pmap[np.clip(pid, 0, None)], -1)
X, Y, Z = P3[..., 0], P3[..., 1], P3[..., 2]; LZ = Rr["lz"]; ARC = Rr["arc"]
H = np.zeros((RES, RES), np.float32); MET = np.zeros((RES, RES), np.float32)
RED = np.zeros((RES, RES), np.float32); dark = np.zeros((RES, RES), np.float32); wear = np.zeros((RES, RES), np.float32)
def g(d, s_): return np.exp(-0.5 * (d / s_) ** 2)
leather = M & np.isin(PT, [0, 1, 5]); shell_t = M & (PT == 0); collar_t = M & (PT == 1)
on_sl = M & np.isin(PT, [0, 5]) & (Rr["slw"] > 0.5); body_t = M & np.isin(PT, [0, 5]) & ~on_sl
hemb = body_t & (LZ < HEM_Z + BAND); cufft = on_sl & (ARC > float(arc_of(np.array(CUFF_S))) - 0.002)
rib = hemb | cufft; hide = leather & ~rib
sgT = np.where(X >= 0, 1.0, -1.0); PlT = P3 * np.dstack([sgT, np.ones_like(X), np.ones_like(X)])
fT, sT, dT = chain_foot(PlT.reshape(-1, 3)); fT = fT.reshape(PlT.shape)
NAf = (WR - EL) / np.linalg.norm(WR - EL); UPp = np.array([0, 0, 1.0])
e1 = np.cross(NAf, UPp); e1 /= np.linalg.norm(e1); e2 = np.cross(e1, NAf); pT = PlT - fT
ang_arm = np.arctan2(pT @ e2, pT @ e1)                                      # round the arm: +pi/2 on top
u_round = np.where(on_sl, ang_arm * 0.06, np.arctan2(Y - yc(Z), X) * 0.20)
def bead(dist, w=0.0028, h=0.0007):                                         # piping: a raised round cord
    c = np.clip(1 - (dist / w) ** 2, 0, 1); return np.sqrt(c), h * np.sqrt(c)
PIPES = []
def add_piping(dist, where):
    cov, hh = bead(np.where(where, dist, 9.0)); RED[:] = np.maximum(RED, cov); H[:] += hh; PIPES.append(cov)
    H[:] += np.where(where, -0.0003 * g(dist - 0.0040, 0.0009), 0)
    wear[:] = np.maximum(wear, np.where(where, 0.6 * g(dist, 0.006), 0))
# ---- red piping: the front edges, the raglan seams, the sleeves' outer seam, the collar's edge
add_piping(np.abs(np.abs(X) - (gap(Z) + 0.008)), shell_t & (Y < yc(Z)) & (Z > HEM_Z + BAND) & (Z < 1.52))
nck = np.array([0.075, 1.53]); arp = np.array([0.205, 1.30])                    # raglan line: neck to underarm (|x|, z)
def seg_d(px, pz, a_, b_):
    d_ = b_ - a_; t_ = np.clip(((px - a_[0]) * d_[0] + (pz - a_[1]) * d_[1]) / (d_ @ d_), 0, 1)
    return np.hypot(px - a_[0] - t_ * d_[0], pz - a_[1] - t_ * d_[1]), t_
d_rag, _ = seg_d(np.abs(X), Z, nck, arp)
add_piping(d_rag, M & (PT == 0) & (LZ > 1.28) & ~collar_t)
add_piping(np.where((pT @ e2) > 0, np.abs(pT @ e1), 9.0), on_sl & (PT == 0) & ~cufft)              # the top of the arm
edge_line = np.r_[grid[0, NS:][::-1], grid[:, -1], grid[-1, NS:]]                      # the collar's free edge: point, fall, point
edge_line = np.concatenate([np.linspace(p0, p1, 8, endpoint=False) for p0, p1 in zip(edge_line[:-1], edge_line[1:])])
d_ce, _ = cKDTree(edge_line).query(P3.reshape(-1, 3)); d_ce = d_ce.reshape(X.shape)
add_piping(np.abs(d_ce - 0.004), collar_t)
# ---- slanted welt pockets with red piping
front_t = body_t & (Y < yc(Z)) & (PT == 0)
pa = np.array([0.118, 1.150]); pb = np.array([0.152, 1.030])
d_pk, t_pk = seg_d(np.abs(X), Z, pa, pb); d_pk = np.where(front_t, d_pk, 9.0)
add_piping(np.abs(d_pk - 0.004), front_t & (d_pk < 0.010))
H += np.where(front_t & (d_pk < 0.0025), -0.0008, 0); dark += np.where(front_t & (d_pk < 0.0025), 0.6, 0)
# ---- rib knit: hem band and cuffs, black with two red stripes
ribs = 0.5 + 0.5 * np.cos(2 * np.pi * u_round / 0.0042)
H += np.where(rib, 0.00045 * ribs, 0); dark += np.where(rib, 0.25 * (1 - ribs), 0)
yb = np.where(hemb, LZ - HEM_Z, np.where(cufft, ARC - float(arc_of(np.array(CUFF_S))), 9.0))
band_h = np.where(hemb, BAND, float(arc_of(np.array(CUFF_END)) - arc_of(np.array(CUFF_S))))
for fr in (0.42, 0.58):
    RED = np.maximum(RED, np.where(rib, np.clip(1 - np.abs(yb - fr * band_h) / 0.0032, 0, 1) ** 0.5, 0))
# ---- leather: pebble grain, soft creases, wear at the edges, seams and elbows, a little distressing
# (no pebble grain in the normal map: at the game's 512 px it is noise, and it cost the map 40% of its size)
crease_n = 1 - 2 * np.abs(T.value_noise(P3 * np.array([1.0, 1.0, 2.6]), 0.022, seed=5, octaves=3) - 0.5)
on_elbow = on_sl & (np.abs(sT.reshape(X.shape) - 2.0) < 0.22)
cre = crease_n ** 6 * (0.5 + 1.2 * on_elbow + 0.6 * (body_t & (LZ < HEM_Z + BAND + 0.08)))
H += np.where(hide, -0.00035 * cre, 0)
cv = Rr["conc"]; crease = np.clip(cv / 0.002, -1, 1)
wear = np.maximum(wear, np.where(hide, g(Rr["de"], 0.010) * 0.9, 0))
wear = np.maximum(wear, np.where(on_elbow, 0.5 * crease_n ** 2, 0))
scuff = T.value_noise(P3, 0.012, seed=23, octaves=4)
crack = g(T.voronoi_crackle(P3, 0.006, seed=17), 0.00025)
distress = np.where(hide, np.clip((scuff - 0.62) / 0.20, 0, 1) * (0.3 + 0.4 * crack), 0)
wear = np.clip(np.maximum(wear, distress) * np.where(hide, 1, 0), 0, 1)
# ---- zip: silver teeth on black tape, silver slider
tape = M & (PT == 2)
teeth_band = tape & (np.abs(X) < gap(Z) - 0.002)
tooth = (np.mod(Z / 0.0030 + np.where(X > 0, 0.5, 0.0), 1.0) < 0.55)
H += np.where(teeth_band & tooth, 0.0005, 0) + np.where(tape, -0.0001, 0)
MET = np.maximum(MET, (M & (PT == 4)).astype(np.float32))            # the slider; the teeth are silver in colour only (a
# per-tooth metal mask is fine noise that made the packed roughness/metal map hard to compress)
# ---- colour and roughness
mt = T.value_noise(P3, 0.05, seed=41, octaves=3) - 0.5
base_c = np.array([0.026, 0.023, 0.023])
light = 0.25 * mt - 0.30 * np.clip(crease, 0, 1) - dark - 0.4 * cre
col = base_c[None, None] * (1 + np.clip(light, -0.8, 1.0))[..., None]
col = col * (1 - wear[..., None]) + np.array([0.075, 0.068, 0.066]) * wear[..., None]          # worn: greyer, lighter
col = np.where(rib[..., None], np.array([0.020, 0.020, 0.021]) * (0.75 + 0.5 * ribs)[..., None], col)
red_c = np.array([0.42, 0.035, 0.045]) * (1 - 0.35 * wear)[..., None] + np.array([0.20, 0.06, 0.06]) * (0.35 * wear)[..., None]
col = col * (1 - RED[..., None]) + red_c * RED[..., None]
col = np.where(tape[..., None] & ~(teeth_band & tooth)[..., None], np.array([0.018, 0.018, 0.019]), col)
col = np.where((teeth_band & tooth)[..., None], np.array([0.50, 0.50, 0.52]), col)
col = col * (1 - MET[..., None]) + np.array([0.62, 0.62, 0.64]) * MET[..., None]
# no roughness/metal map: one roughness for the whole jacket. A varied map was the jacket's heaviest texture
# once compressed (110-275 KB of a 2.6 MB NPC, even piecewise) for differences the game's 512 px barely shows;
# wear and creases read through the colour and the normal map, the zip through its colour
ROUGH = 0.52
nrm = T.height_to_normal(H, mpp, M)
if os.environ.get("DEBUG_MAPS"):
    for nm_, arr in [(f"pipe{i}", c_) for i, c_ in enumerate(PIPES)] + [("red", RED), ("wear", wear), ("dark", np.clip(dark, 0, 1)), ("part", (PT + 1) / 6.0)]:
        T.save_png(os.path.join(OUTDIR, f"debug_{nm_}.png"), np.dstack([arr] * 3).astype(np.float32), M)
paths = {k: os.path.join(OUTDIR, f"bomber-leather-v1_{k}.png") for k in ("basecolor", "normal")}
T.save_png(paths["basecolor"], np.clip(col, 0, 1), M)
T.save_png(paths["normal"], nrm * 0.5 + 0.5, M)
mat = bpy.data.materials.new("Bomber leather"); mat.use_nodes = True; nt = mat.node_tree; bs = nt.nodes["Principled BSDF"]
def img(path, nonc):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color" if nonc else "sRGB"; im.pack(); n_ = nt.nodes.new("ShaderNodeTexImage"); n_.image = im; return n_
tc = img(paths["basecolor"], False); tn = img(paths["normal"], True)
nm = nt.nodes.new("ShaderNodeNormalMap")
nt.links.new(tc.outputs["Color"], bs.inputs["Base Color"]); nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"])
bs.inputs["Roughness"].default_value = ROUGH; bs.inputs["Metallic"].default_value = 0.0
me.materials.clear(); me.materials.append(mat)
unweighted = weights()
assert unweighted == 0, "unweighted vertices"
stat["tee_weighted"] = follow_tee(jacket, tee, on_lining(np.array([v.co[:] for v in me.vertices])))
me.attributes.remove(me.attributes["lining"])
rig.data.pose_position = "POSE"; bpy.ops.wm.save_as_mainfile(filepath=a[1], compress=True)
stat.update({"panels": int(len(np.unique(panel))), "texel_coverage": round(float(M.mean()), 3),
             "mm_per_texel": round(float(np.median(mpp[M & leather]) * 1000), 3), "unweighted": unweighted})
print("BOMBER", json.dumps(stat))
