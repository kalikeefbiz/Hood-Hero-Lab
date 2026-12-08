"""Clothing v2: the black down puffer jacket, worn open over the tee (replaces the hoodie, owner 2026-12-08).

References: four product photos of a boxy retro down puffer the owner sent on 2026-12-08 (front zipped, front
open, back, back three-quarter). They are not committed (retail photos with a real brand's logo). From them:
all black, satin-sheen ripstop nylon, worn open, tall stand collar with the hood stowed (no visible hood).
**No branding:** the references carry a real logo on the chest and back. It is left out, as on the sneakers.

Usage: python c6_puffer.py -- in.blend out.blend      (in.blend: body, sneakers, jeans and tee)
Env: STAGE=shape stops after the geometry (grey material, weights); RES texture size (default 2048).

**Shape:**
- **Lining line:** the hoodie's fit (c4_hoodie.py): the body from the neck to the hips, eased over the chest and
  shoulders and relaxed until the muscles go; below the armpit it hangs straight down from the widest point
  (boxy: no taper), at least 8 mm clear of the tee, jeans and body. Sleeves are tubes round the arm's bones.
- **Down:** the shell is lofted off that line along its smoothed normals: a base thickness, plus the baffles.
  Each baffle is a rounded tube pinched to 0 at its stitch lines, a little fuller below its middle (down settles).
  The loft is capped by the free space in front of each vertex (rays against the jacket itself), so the
  armpit and the inner sleeve never cross.
- **Baffles:** the body has four horizontal tubes of about 10 cm from the hem band to the yoke seam (1.39 m,
  across the upper chest and shoulder blades); the yoke is one big puff over the shoulders. The sleeves have
  five rings from the shoulder cap to the cuff. Stitch lines are edge loops in the mesh (bisected), so the
  silhouette shows them.
- **Edges:** the hem is a 3.5 cm elastic band, drawn in; the cuffs are 3 cm elastic, drawn in under the last
  puff. The front is open, each edge rounding into its zip tape; every edge turns in as a facing, so the
  jacket has visible thickness when it swings open.
- **Collar:** a tall stand collar (8.5 cm), puffed and closed over its top, flaring a little at the open front,
  clear of the neck; behind, it stands off far enough for the hair to lie over it.

**Surface:** black ripstop nylon with a satin sheen (roughness about 0.4, glossier on the crowns of the tubes),
fine ripstop grid and down-proof crinkle in the normal map; tonal stitching in the baffle creases; zipped hand
pockets in the lower front; black zip tape with dark coil teeth, a metal slider and pull at the hem."""
import bpy, bmesh, sys, os, json, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree
from scipy.ndimage import map_coordinates
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as G
a = sys.argv[sys.argv.index("--") + 1:]
STAGE = os.environ.get("STAGE", "all")
body, rig = G.open_base(a[0]); B = G.bones(rig)
jeans = bpy.data.objects["MC_Jeans"]; tee = bpy.data.objects["MC_Tee"]; head = bpy.data.objects["MC_Head"]
V = np.array([v.co[:] for v in body.data.vertices]); x, y, z = V.T
side = np.where(x >= 0, 1.0, -1.0); Vl = V * np.c_[side, np.ones(len(V)), np.ones(len(V))]
SH, EL, WR = B["upperarm_l"][0], B["lowerarm_l"][0], B["hand_l"][0]
arm_s, arm_d = G.chain(Vl, [SH - np.array([0.03, 0, 0]), SH, EL, WR])
fw = (WR - EL) / np.linalg.norm(WR - EL); hand = (Vl[:, 0] > 0.30) & (((Vl - WR) @ fw) > -0.012)
nth = np.arctan2(y + 0.01, x); nr = np.hypot(x, y + 0.01); sn = np.sin(nth)
collar = (nr < 0.115) & (z > 1.555 - np.where(sn < 0, 0.06, 0.02) * np.abs(sn))      # the collar's base, round the neck
region = ~collar & (z > 0.92) & (z < 1.64) & ~hand
HEM_Z = 0.960; BAND = 0.035                                    # the tee (94.5) shows below it, as in the references
YOKE = 1.39
STITCH_Z = list(np.linspace(HEM_Z + BAND, YOKE, 5))           # band top, three baffle seams, the yoke seam
L_UP = np.linalg.norm(EL - SH); L_LO = np.linalg.norm(WR - EL)
CUFF_S = 2.84                                                  # elastic cuff from here to the sleeve's end
def arc_of(s): return np.where(s < 2, (s - 1) * L_UP, L_UP + (s - 2) * L_LO)
RING_A0 = 0.10; RING_A1 = float(arc_of(np.array(CUFF_S)))       # sleeve rings: shoulder cap to the cuff
RINGS = list(np.linspace(RING_A0, RING_A1, 6))
def yc(zz): return np.full(np.shape(zz), -0.025) if np.ndim(zz) else -0.025
def gap(zz):                                                          # half-width of the open front
    return 0.055 - 0.015 * np.clip((np.asarray(zz) - HEM_Z) / (1.40 - HEM_Z), 0, 1)

bm, src = G.shell(body, region, ease=0.016, smooth_iters=30, name="puffer")
dg = bpy.context.evaluated_depsgraph_get()
body_bvh = BVHTree.FromObject(body, dg); jeans_bvh = BVHTree.FromObject(jeans, dg); tee_bvh = BVHTree.FromObject(tee, dg)
head_bvh = BVHTree.FromObject(head, dg)

def chain_foot(Pl):
    """Nearest point on the arm's bone chain (left coords): foot point and s (1 shoulder, 2 elbow, 3 wrist)."""
    best = np.full(len(Pl), 9.0); foot = np.zeros_like(Pl); s = np.zeros(len(Pl))
    for i, (p0, p1) in enumerate(((SH, EL), (EL, WR))):
        d = p1 - p0; t = np.clip(((Pl - p0) @ d) / (d @ d), 0, 1); f = p0 + t[:, None] * d
        dist = np.linalg.norm(Pl - f, axis=1); m = dist < best
        best[m] = dist[m]; foot[m] = f[m]; s[m] = 1 + i + t[m]
    pre = ((Pl - SH) @ (EL - SH)) < 0                                 # before the shoulder joint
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
Rs = np.interp(s_, [1.0, 2.0, 2.70, 2.80, 2.84, 3.2], [0.070, 0.064, 0.058, 0.052, 0.044, 0.044])
r_ = dch; newr = r_ + (np.maximum(np.where(s_ > 2.80, 0, r_), Rs) - r_) * sl_w
newr = np.where((s_ > 2.80) & (sl_w > 0), np.maximum(Rs * sl_w + r_ * (1 - sl_w), r_ + 0.004), newr)
P = (foot + (Pl - foot) / np.maximum(r_, 1e-6)[:, None] * newr[:, None]) * M3

# ---- torso: hangs straight down (boxy) over the tee and jeans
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
    ENV[:-dk] = np.maximum(ENV[:-dk], REQ[dk:] - 0.0 * 0.005 * dk)           # no taper: a boxy fall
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

# ---- cuts: hem, open front, then the stitch lines as edge loops
def cut(faces, co, no, clear=False):
    geo = list({e for f in faces for e in f.edges} | {v for f in faces for v in f.verts}) + list(faces)
    bmesh.ops.bisect_plane(bm, geom=geo, plane_co=co, plane_no=no, clear_inner=clear)
cut([f for f in bm.faces if f.calc_center_median().z < 1.10], (0, 0, HEM_Z), (0, 0, 1), True)
for sv in (1, -1):
    zc = 1.20
    cut([f for f in bm.faces if f.calc_center_median().y < -0.04 and -0.005 < f.calc_center_median().x * sv < 0.12
         and f.calc_center_median().z < 1.60], (sv * float(gap(zc)), 0, zc),
        Vector((sv, 0, 0.015 / (1.40 - HEM_Z))).normalized(), True)
def face_sleeve(f):
    c = np.array([f.calc_center_median()[:]]); w_, s__ = sleeve_weight(c); return float(w_[0]), float(s__[0])
for zs in STITCH_Z:                                                  # body baffles (not the sleeves)
    cut([f for f in bm.faces if abs(f.calc_center_median().z - zs) < 0.03 and face_sleeve(f)[0] < 0.5], (0, 0, zs), (0, 0, 1))
def ring_plane(arc):
    if arc <= L_UP: s = 1 + arc / L_UP
    else: s = 2 + (arc - L_UP) / L_LO
    du = (EL - SH) / L_UP; dl = (WR - EL) / L_LO
    t = np.clip((s - 1.85) / 0.30, 0, 1); n = du * (1 - t) + dl * t; n /= np.linalg.norm(n)   # bisector near the elbow
    p = SH + du * (s - 1) * L_UP if s < 2 else EL + dl * (s - 2) * L_LO
    return s, p, n
for arc in RINGS + [float(arc_of(np.array(CUFF_S + 0.02)))]:
    s_r, p_r, n_r = ring_plane(arc)
    for sv in (1, -1):
        m_ = np.array([sv, 1, 1.0])
        fs = []
        for f in bm.faces:
            c = np.array(f.calc_center_median()[:])
            if c[0] * sv < 0.15: continue
            w_, s__ = face_sleeve(f)
            if w_ > 0.5 and abs(s__ - s_r) < 0.25: fs.append(f)
        cut(fs, tuple(p_r * m_), tuple(n_r * m_))
bm.verts.ensure_lookup_table(); bm.verts.index_update(); bm.faces.ensure_lookup_table()

# ---- the down: loft along smoothed normals, baffle profile, capped by free space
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
def tube(u, stitches):
    """0 at each stitch line, a rounded crown between (slightly below the middle); 0 outside."""
    out = np.zeros_like(u)
    for a0, a1 in zip(stitches[:-1], stitches[1:]):
        f = np.clip((u - a0) / (a1 - a0), 0, 1); m = (u > a0) & (u < a1)
        g_ = f ** 0.85 if a1 > a0 else f
        out[m] = np.sin(np.pi * g_[m]) ** 0.40
    return out
zv = P[:, 2]
p_body = np.where(zv < YOKE, tube(zv, STITCH_Z), 0.0)
neck_top = 1.56
p_yoke = np.where(zv >= YOKE, np.clip((zv - YOKE) / 0.035, 0, 1) ** 0.6 * (0.55 + 0.45 * np.clip((neck_top - zv) / 0.08, 0, 1)), 0.0)
p_sl = tube(arcv, RINGS)
p_sl = np.where(arcv < RINGS[0], np.clip(1 - (RINGS[0] - arcv) / 0.05, 0, 1) * 0 + p_yoke.clip(0.6, 1) * (zv >= YOKE) + 0.8 * (zv < YOKE), p_sl)
p = np.where(slw > 0.5, p_sl, np.where(zv >= YOKE, p_yoke, p_body))
T_BASE = np.where(slw > 0.5, 0.013, 0.022); AMP = np.where(slw > 0.5, 0.015, np.where(zv >= YOKE, 0.016, 0.017))
hemband = (zv < HEM_Z + BAND - 0.001) & (slw < 0.5)
cuffband = (slw > 0.5) & (sv_ > CUFF_S + 0.02)
# distance to the open edges (front, hem, cuffs, neck): the down thins into each edge
bidx = np.nonzero(bnd)[0]; kd_b = cKDTree(P[bidx]); dB, _ = kd_b.query(P)
edge_f = np.clip(dB / 0.035, 0, 1) ** 0.5
off = (T_BASE + AMP * p) * (0.30 + 0.70 * edge_f)
off = np.where(hemband, 0.006 + 0.010 * np.clip((zv - HEM_Z) / BAND, 0, 1) ** 2, off)
off = np.where(cuffband, 0.005, off)
# free space in front of each vertex: rays against the lining surface itself
tmp = G.to_object(bm, "tmp_free"); dgt = bpy.context.evaluated_depsgraph_get(); free_bvh = BVHTree.FromObject(tmp, dgt)
free = np.full(nV, 0.2)
for i in range(nV):
    h, _, _, dist = free_bvh.ray_cast(Vector(P[i] + NRM[i] * 0.002), Vector(NRM[i]), 0.2)
    if h is not None: free[i] = dist + 0.002
bpy.data.objects.remove(tmp)
cap = np.minimum(off, 0.42 * free)
crowd = lap((off - cap) / np.maximum(off, 1e-6), 4)               # squeezed areas lose their crowns softly
off = np.minimum(off * (1 - 0.8 * np.clip(crowd, 0, 1)), 0.42 * free)
off = np.maximum(off, 0.002)
LINING = P.copy(); PUFF = p.copy()
P = P + NRM * off[:, None]
# the hem band: a smooth elastic ring 9 mm inside the outer line at the band's top seam (the lining line there
# zigzags with the body's faces, which faceted the band)
zt = HEM_Z + BAND; NBIN = 96
thP = np.arctan2(P[:, 1] - yc(P[:, 2]), P[:, 0]); rP = np.hypot(P[:, 0], P[:, 1] - yc(P[:, 2]))
seam = (np.abs(P[:, 2] - zt) < 0.004) & (slw < 0.5)
bins = ((thP + np.pi) / (2 * np.pi) * NBIN).astype(int) % NBIN
rb = np.zeros(NBIN); cntb = np.zeros(NBIN); np.add.at(rb, bins[seam], rP[seam]); np.add.at(cntb, bins[seam], 1)
okb = cntb > 0; ang_b = (np.arange(NBIN) + 0.5) / NBIN * 2 * np.pi - np.pi
rb = np.interp(ang_b, ang_b[okb], rb[okb] / cntb[okb], period=2 * np.pi)
for _ in range(6): rb = 0.5 * rb + 0.25 * (np.roll(rb, 1) + np.roll(rb, -1))
rband = np.interp(thP, ang_b, rb, period=2 * np.pi)
tz = np.clip((zt - P[:, 2]) / 0.010, 0, 1)                             # eases from the seam into the band
rn_ = rband - 0.009 * tz
# gentle smoothing of the down (facet noise from the body's triangles), the stitch lines and edges kept
on_stitch = np.zeros(nV, bool)
for zs in STITCH_Z: on_stitch |= (np.abs(P[:, 2] - zs) < 0.0015) & (slw < 0.5)
on_stitch |= (np.min(np.abs(arcv[:, None] - np.array(RINGS)[None]), 1) < 0.002) & (slw > 0.5)
P = lap(P, 3, keep=on_stitch | bnd)
P[hemband, 0] = np.cos(thP[hemband]) * rn_[hemband]; P[hemband, 1] = yc(P[hemband, 2]) + np.sin(thP[hemband]) * rn_[hemband]   # after the smoothing: the ring stays exact
off[hemband] = np.maximum(((P - LINING)[hemband] * NRM[hemband]).sum(1), 0.003)
for v, q in zip(bm.verts, P): v.co = Vector(q)
stat = {"hem_z": HEM_Z, "yoke": YOKE, "stitch_z": [round(float(s), 3) for s in STITCH_Z],
        "rings_arc": [round(float(r), 3) for r in RINGS], "loft_mm": {"max": round(float(off.max() * 1000), 1),
        "median_body": round(float(np.median(off[(slw < 0.5) & ~hemband]) * 1000), 1),
        "median_sleeve": round(float(np.median(off[(slw > 0.5) & ~cuffband]) * 1000), 1),
        "capped": int((off < (T_BASE + AMP * p) * (0.30 + 0.70 * edge_f) - 1e-4).sum())}}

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
part = bm.faces.layers.int.new("part")          # 0 shell, 1 collar, 2 zip tape, 3 (unused), 4 metal, 5 facing
for f in bm.faces: f[part] = 0
def quad(a_, b_, c_, d_, tag):
    try: f = bm.faces.new((a_, b_, c_, d_)); f[part] = tag; return f
    except ValueError: return None
loops = [l for l in loops_of([e for e in bm.edges if e.is_boundary]) if len(l) > 10]
cuffs = [l for l in loops if abs(np.mean([v.co.x for v in l])) > 0.30]
main = max(loops, key=len)
def kind(v):
    c = v.co
    if c.z < HEM_Z + 0.004: return "hem"
    if c.y < -0.03 and abs(abs(c.x) - float(gap(c.z))) < 0.012 and c.z < 1.50: return "zip"
    return "neck"
K = [kind(v) for v in main]
nIn = {}
def facing(v, inward_dir, depth, rows_tag=5, roll=0.004):
    """Rows behind an edge vertex: roll over the edge, back through the thickness, then `depth` along inward_dir."""
    key = v.index
    if key in nIn: return nIn[key]
    i = v.index; c = P[i]; n = NRM[i]; t = off[i]
    r0 = c - n * t * 0.5 - inward_dir * 0.0 + (c - LINING[i]) * 0 + (-inward_dir) * roll
    r1 = c - n * (t + 0.003)
    r2 = r1 + inward_dir * depth
    out = [bm.verts.new(Vector(q)) for q in (r0, r1, r2)]; nIn[key] = out; return out
zip_edges = {1: [], -1: []}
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
        A_ = facing(va, zip_in(va), 0.035); B_ = facing(vb, zip_in(vb), 0.035)
        quad(va, vb, B_[0], A_[0], 2); quad(A_[0], B_[0], B_[1], A_[1], 5); quad(A_[1], B_[1], B_[2], A_[2], 5)
        zip_edges[1 if va.co.x > 0 else -1].append(1)
# the zip tape itself: a thin strip out of the rounded edge toward the centre
for sv in (1, -1):
    ed = [v for v, k in zip(main, K) if k == "zip" and (v.co.x > 0) == (sv > 0)]
    ed.sort(key=lambda v: v.co.z)
    tape = []
    for v in ed:
        r0 = nIn[v.index][0]; q = np.array(r0.co[:]) + np.array([-sv * 0.011, -0.001, 0])
        tape.append((r0, bm.verts.new(Vector(q)), bm.verts.new(Vector(q + np.array([0, 0.0025, 0])))))
    for (a0, a1, a2), (b0, b1, b2) in zip(tape[:-1], tape[1:]):
        quad(a0, b0, b1, a1, 2); quad(a1, b1, b2, a2, 2)
for lp_ in cuffs:
    Q = np.array([v.co[:] for v in lp_]); Mq = mirror(Q)
    up_arm = -(WR - EL) / np.linalg.norm(WR - EL)
    rows = [facing(v, up_arm * np.array([1 if v.co.x > 0 else -1, 1, 1]), 0.03) for v in lp_]
    for i in range(len(lp_)):
        j = (i + 1) % len(lp_)
        quad(lp_[i], lp_[j], rows[j][0], rows[i][0], 5); quad(rows[i][0], rows[j][0], rows[j][1], rows[i][1], 5)
        quad(rows[i][1], rows[j][1], rows[j][2], rows[i][2], 5)
neck_pts = np.array([v.co[:] for v, k in zip(main, K) if k == "neck"])
neck_nrm = np.array([NRM[v.index] for v, k in zip(main, K) if k == "neck"])
bm.verts.index_update()
puffer = G.to_object(bm, "MC_Puffer"); bm.free()

# ---- the stand collar: a puffed band round the neckline, closed over its top
nc = neck_pts[:, :2].mean(0)
phi_n = np.mod(np.arctan2(neck_pts[:, 1] - nc[1], neck_pts[:, 0] - nc[0]) + np.pi / 2, 2 * np.pi)   # 0 at the front centre
order = np.argsort(phi_n); NPh = neck_pts[order]; ph_s = phi_n[order]
NU = 110; ph_u = np.linspace(ph_s.min(), ph_s.max(), NU)
base = np.c_[[np.interp(ph_u, ph_s, NPh[:, k]) for k in range(3)]].T
for _ in range(30): base[1:-1] = 0.5 * base[1:-1] + 0.25 * (base[:-2] + base[2:])
# (outward, up) around the band: outer face up, round the top, inner face down, tucked under the shell
PROF = [(-0.012, -0.020), (0.004, -0.004), (0.012, 0.015), (0.015, 0.040), (0.013, 0.064), (0.008, 0.080),
        (0.000, 0.086), (-0.008, 0.082), (-0.012, 0.066), (-0.013, 0.040), (-0.013, 0.012), (-0.014, -0.012)]
bm2 = bmesh.new(); part2 = bm2.faces.layers.int.new("part")
grid = []
for b_, ph in zip(base, ph_u):
    d = b_[:2] - nc; d /= np.linalg.norm(d); bk = 0.5 + 0.5 * math.sin(math.atan2(d[1], d[0]))   # 0 front, 1 spine
    e = min(1.0, (ph - ph_u[0]) / 0.30, (ph_u[-1] - ph) / 0.30); e = 0.80 + 0.20 * (0.5 - 0.5 * math.cos(math.pi * max(e, 0)))
    e *= 1.0 - 0.12 * max(0.0, (bk - 0.5) / 0.5)                                            # a little lower behind
    flare = 0.08 + 0.18 * (1 - bk) ** 2                                                    # opens at the front
    row = []
    for po, pu in PROF:
        pu_ = pu * e; po_ = po + flare * max(pu_, 0)
        row.append(b_ + np.r_[d * po_, pu_])
    grid.append(row)
grid = np.array(grid)
for k in range(grid.shape[1]):
    for _ in range(3): grid[1:-1, k] = 0.5 * grid[1:-1, k] + 0.25 * (grid[:-2, k] + grid[2:, k])
# clear of the neck, head and hair: per column, the band moves out radially as a whole (smoothed round the
# collar) until its inner face is outside everything of the head and neck in its height range. A per-vertex
# nearest-surface push caught the hair cards and shredded the back of the collar; this tucks the hair inside.
Hm = np.array([v.co[:] for v in head.data.vertices]); mwh = np.array(head.matrix_world); Hm = Hm @ mwh[:3, :3].T + mwh[:3, 3]
OBST = np.r_[Hm[Hm[:, 2] < 1.70], V[V[:, 2] > 1.48]]
dirs = grid[:, 0, :2] - nc; dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
oth = np.arctan2(OBST[:, 1] - nc[1], OBST[:, 0] - nc[0]); orad = np.hypot(OBST[:, 0] - nc[0], OBST[:, 1] - nc[1])
shift = np.zeros(NU)
for i in range(NU):
    th_i = math.atan2(dirs[i, 1], dirs[i, 0]); dth = np.abs(np.angle(np.exp(1j * (oth - th_i))))
    zlo, zhi = grid[i, :, 2].min(), grid[i, :, 2].max() - 0.025     # the hair may lie over the collar's top
    bk_i = 0.5 + 0.5 * dirs[i, 1]
    m = (dth < 0.10) & (OBST[:, 2] > zlo) & (OBST[:, 2] < zhi) & ((bk_i > 0.35) | (OBST[:, 2] < 1.50))
    if not m.any(): continue
    req = (orad[m] * np.cos(dth[m])).max() + 0.010
    rin = ((grid[i, :, :2] - nc) @ dirs[i]).min()
    shift[i] = min(max(0.0, req - rin), 0.025)
for _ in range(25):                                                    # a smooth band, never less than needed
    sm = shift.copy(); sm[1:-1] = 0.5 * shift[1:-1] + 0.25 * (shift[:-2] + shift[2:]); shift = np.maximum(sm, shift * 0.98)
grid[:, :, :2] += (dirs * shift[:, None])[:, None, :] * np.linspace(0.35, 1.0, grid.shape[1])[None, :, None] ** 0 \
                  * np.clip((grid[:, :, 2:3] - grid[:, :1, 2:3] + 0.02) / 0.04, 0, 1)   # the base stays on the neckline
pushed_collar = int((shift > 0.001).sum()); collar_shift_mm = round(float(shift.max() * 1000), 1)
GV = [[bm2.verts.new(Vector(grid[i, k])) for k in range(grid.shape[1])] for i in range(NU)]
for i in range(NU - 1):
    for k in range(grid.shape[1] - 1):
        try: f = bm2.faces.new((GV[i][k], GV[i + 1][k], GV[i + 1][k + 1], GV[i][k + 1])); f[part2] = 1
        except ValueError: pass
for i in (0, NU - 1):                                                   # square ends at the zip
    try: f = bm2.faces.new(GV[i][1:-1]); f[part2] = 1
    except ValueError: pass
collar_base = base.copy()

# ---- the zip's slider and pull, at the hem on the wearer's right
zx = -float(gap(HEM_Z)) - 0.002
Pp = np.array([v.co[:] for v in puffer.data.vertices])
near = Pp[(np.abs(Pp[:, 0] - zx) < 0.012) & (np.abs(Pp[:, 2] - HEM_Z - 0.015) < 0.012)]
zy = (near[:, 1].min() if len(near) else -0.16) - 0.004
def plate(cx, cz, w_, h_, yy, tag, th=0.003):
    vs = [bm2.verts.new(Vector((cx + dx, yy, cz + dz))) for dx, dz in ((-w_, -h_), (w_, -h_), (w_, h_), (-w_, h_))]
    vb = [bm2.verts.new(Vector((cx + dx, yy + th, cz + dz))) for dx, dz in ((-w_, -h_), (w_, -h_), (w_, h_), (-w_, h_))]
    for qd in ((vs[0], vs[1], vs[2], vs[3]), (vb[3], vb[2], vb[1], vb[0]), (vs[0], vb[0], vb[1], vs[1]),
               (vs[1], vb[1], vb[2], vs[2]), (vs[2], vb[2], vb[3], vs[3]), (vs[3], vb[3], vb[0], vs[0])):
        try: f = bm2.faces.new(qd); f[part2] = tag
        except ValueError: pass
plate(zx, HEM_Z + 0.012, 0.0060, 0.010, zy, 4); plate(zx, HEM_Z - 0.012, 0.0040, 0.014, zy - 0.0015, 4, 0.002)
bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces[:])
extra = G.to_object(bm2, "MC_PufferParts"); bm2.free()
for o_ in bpy.context.view_layer.objects: o_.select_set(False)
puffer.select_set(True); extra.select_set(True); bpy.context.view_layer.objects.active = puffer
bpy.ops.object.join()
me = puffer.data; PART = np.array([d.value for d in me.attributes["part"].data])
PV = np.array([v.co[:] for v in me.vertices])

# ---- checks (rest pose): nothing of the tee, body or jeans shows through the shell
dg = bpy.context.evaluated_depsgraph_get(); puf_bvh = BVHTree.FromObject(puffer, dg)
def uncovered(obj, zmin, zmax, skip=None):
    """Vertices of `obj` in the jacket's height range, outside the open front, that the jacket does not hide:
    a ray from the vertex straight out from the torso axis meets nothing of the jacket. (A nearest-surface test
    miscounted where the sleeve passes close to the side.)"""
    Q = np.array([v.co[:] for v in obj.data.vertices])
    m = (Q[:, 2] > zmin) & (Q[:, 2] < zmax) & ~((Q[:, 1] < yc(Q[:, 2])) & (np.abs(Q[:, 0]) < gap(Q[:, 2]) + 0.03))
    if skip is not None: m &= ~skip
    bad = 0
    Mq = mirror(Q); fq, sq, dq = chain_foot(Q * Mq); on_arm = ((Q * Mq)[:, 0] > 0.17) & (sq > 1.3) & (dq < 0.10)
    on_arm &= (sq > 1.9) | (((Q * Mq) - fq)[:, 0] > 0)              # under the upper arm the torso ray is the right one
    for q, f_, arm_ in zip(Q[m], (fq * Mq)[m], on_arm[m]):
        # arm skin looks straight out from the arm's bone (a ray from the torso axis runs down the sleeve)
        d = Vector(q - f_).normalized() if arm_ else Vector((q[0], q[1] - float(yc(q[2])), 0.0)).normalized()
        h, _, _, _ = puf_bvh.ray_cast(Vector(q), d, 0.5)
        if h is None:
            bad += 1
            if os.environ.get("DEBUG"): print("UNCOVERED", obj.name, np.round(q, 3))
    return bad
pt_tee = uncovered(tee, HEM_Z + 0.005, 1.50); pt_body = uncovered(body, HEM_Z + 0.005, 1.48, skip=hand | ((Vl[:, 0] > 0.30) & (((Vl - WR) @ fw) > -0.06)))   # hands, and the wrist the cuff leaves bare
assert pt_tee == 0 and pt_body == 0, (pt_tee, pt_body)
stat.update({"verts": len(me.vertices), "tris": sum(len(p.vertices) - 2 for p in me.polygons),
             "parts": {k: int((PART == i).sum()) for i, k in enumerate(["shell", "collar", "zip", "-", "metal", "facing"])},
             "zip_edges": {k: len(v) for k, v in zip_edges.items()}, "collar_columns_moved": pushed_collar, "collar_shift_mm": collar_shift_mm,
             "tee_uncovered": pt_tee, "body_uncovered": pt_body})

def weights():
    """Nearest body weights; the hem as the tee and jeans under it; the collar and yoke top from below the neck
    (they must not follow the head); the cuffs from before the wrist (not the hand)."""
    def remap(Q):
        Q = Q.copy()
        Q[:nV] = LINING                    # the shell's own vertices: looked up on the lining line, not 4 cm out
        zz = Q[:, 2]
        zz = np.where((np.abs(Q[:, 0]) < 0.25) & (zz < 1.06), np.minimum(0.90 + (np.maximum(zz, 0.90) - 0.90) * 2.0 + 0.01, 1.06), zz)
        zz = np.where((np.abs(Q[:, 0]) < 0.17) & (zz > 1.47), 1.47, zz)
        Q[:, 2] = zz
        Mq = mirror(Q); Ql = Q * Mq
        f_, s_q, d_q = chain_foot(Ql); cuff = (Ql[:, 0] > 0.28) & (s_q > 2.80) & (d_q < 0.13)
        Ql[cuff] -= ((s_q[cuff] - 2.80)[:, None]) * (WR - EL)
        # the puff stands far off the arm: look the weights up on the bone's surface, not the nearest torso
        # (2.5 cm: deep enough that the underarm's nearest body vertex is the arm's, not the chest wall's;
        # at 4.5 cm the underarm took the torso's weights and spread into a wing with the arm raised)
        arm = (Ql[:, 0] > 0.17) & (s_q > 1.0) & (d_q < 0.16)
        Ql[arm] = f_[arm] + (Ql[arm] - f_[arm]) / np.maximum(d_q[arm], 1e-6)[:, None] * 0.025
        return Ql * Mq
    unw = G.weights_from_body(puffer, body, rig, remap=remap)
    PW = np.array([v.co[:] for v in puffer.data.vertices]); PW[:nV] = LINING
    zt = PW[:, 2]; keep = 1 - 0.6 * np.clip((zt - 1.40) / 0.06, 0, 1)
    # the body's side under the arm keeps no arm weight (the weight smoothing carried it across the armpit
    # from the sleeve, and the side lifted into a wing with the arm raised); full arm weight from half-sleeve
    slw_all, _ = sleeve_weight(PW)
    arm_keep = np.where(zt < 1.40, np.clip(slw_all / 0.5, 0, 1), 1.0)
    gi = {g.index: g for g in puffer.vertex_groups}; neckish = {g.index for g in puffer.vertex_groups if g.name.startswith(("neck", "head"))}
    armish = {g.index for g in puffer.vertex_groups if g.name.startswith(("upperarm", "lowerarm", "elbow", "hand"))}
    for v in puffer.data.vertices:
        ws0 = {e_.group: e_.weight for e_ in v.groups}
        ws = {k: w_ * (keep[v.index] if k in neckish else arm_keep[v.index] if k in armish else 1.0) for k, w_ in ws0.items()}
        if sum(ws.values()) < 1e-4: ws = ws0
        tot = sum(ws.values())
        if tot <= 0: continue
        for gidx, w_ in ws.items(): gi[gidx].add([v.index], w_ / tot, "REPLACE")
    return unw

if STAGE == "shape":
    mat = bpy.data.materials.new("MC_Puffer"); mat.use_nodes = True; bs = mat.node_tree.nodes["Principled BSDF"]
    bs.inputs["Base Color"].default_value = (0.02, 0.02, 0.022, 1); bs.inputs["Roughness"].default_value = 0.4
    me.materials.clear(); me.materials.append(mat); stat["unweighted"] = weights()
    print("PUFFER", json.dumps(stat))
    rig.data.pose_position = "POSE"; bpy.ops.wm.save_as_mainfile(filepath=a[1]); sys.exit(0)

# ======================================================================================================
# Pattern, surface and finish
import garment_tex as T
OUTDIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "textures")
RES = int(os.environ.get("RES", 2048))
nAll = len(me.vertices)
PW = np.array([v.co[:] for v in me.vertices]); PW[:nV] = LINING
slwV, sV = sleeve_weight(PW); arcV = arc_of(sV)
pfV = np.zeros(nAll); pfV[:nV] = PUFF; pfV[nV:] = 0.6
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
panel = np.where(PART == 4, 13 + np.arange(len(FP)) % 1, panel)
bmt = bmesh.new(); bmt.from_mesh(me); bmt.faces.ensure_lookup_table()              # metal: one island per face group
FN = np.array([f.normal[:] for f in me.polygons]); seen = np.full(len(FP), -1); nxt = 13
for f in bmt.faces:
    if PART[f.index] != 4 or seen[f.index] >= 0: continue
    seen[f.index] = nxt; nxt += 1
bmt.free(); panel = np.where(seen >= 0, seen, panel)
T.pattern_uvs(puffer, panel)
PV = np.array([v.co[:] for v in me.vertices]); NV = np.array([v.normal[:] for v in me.vertices])
E_ = np.array([e_.vertices[:] for e_ in me.edges]); acc = np.zeros_like(PV); cnt = np.zeros(len(PV))
np.add.at(acc, E_[:, 0], PV[E_[:, 1]]); np.add.at(acc, E_[:, 1], PV[E_[:, 0]]); np.add.at(cnt, E_[:, 0], 1); np.add.at(cnt, E_[:, 1], 1)
conc = ((acc / np.maximum(cnt, 1)[:, None] - PV) * NV).sum(1)
for _ in range(4):
    a2 = np.zeros(len(PV)); np.add.at(a2, E_[:, 0], conc[E_[:, 1]]); np.add.at(a2, E_[:, 1], conc[E_[:, 0]])
    conc = 0.5 * conc + 0.5 * a2 / np.maximum(cnt, 1)
Rr = T.raster(puffer, RES, {"conc": conc, "slw": slwV, "arc": arcV, "pf": pfV, "lz": PW[:, 2], "lx": PW[:, 0], "ly": PW[:, 1]}, panel=panel)
M = Rr["mask"]; P3 = Rr["P"]; pid = Rr["panel"]; mpp = Rr["mpp"]
pmap = np.zeros(max(panel.max() + 1, 1), int)
for pi_ in np.unique(panel): pmap[pi_] = int(np.bincount(PART[panel == pi_]).argmax())
PT = np.where(M, pmap[np.clip(pid, 0, None)], -1)
X, Y, Z = P3[..., 0], P3[..., 1], P3[..., 2]; LZ = Rr["lz"]
H = np.zeros((RES, RES), np.float32); THR = np.zeros((RES, RES), np.float32); MET = np.zeros((RES, RES), np.float32)
dark = np.zeros((RES, RES), np.float32)
def g(d, s_): return np.exp(-0.5 * (d / s_) ** 2)
def stitch_rows(dist, rows, along, dash=0.0028, gap_=0.0012, w=0.00032):
    on = (np.mod(along, dash + gap_) < dash).astype(np.float32); cov = np.zeros_like(dist)
    for r_ in rows: cov = np.maximum(cov, g(dist - r_, w) * on)
    return cov
nylon = M & np.isin(PT, [0, 5]); shell_t = M & (PT == 0); collar_t = M & (PT == 1)
on_sl = nylon & (Rr["slw"] > 0.5); body_t = nylon & ~on_sl
ARC = Rr["arc"]
# grain coordinates (metres) for the ripstop grid: round the body / round the arm, and along
sgT = np.where(X >= 0, 1.0, -1.0); PlT = P3 * np.dstack([sgT, np.ones_like(X), np.ones_like(X)])
fT, sT, dT = chain_foot(PlT.reshape(-1, 3)); fT = fT.reshape(PlT.shape)
NAf = (WR - EL) / np.linalg.norm(WR - EL); UPp = np.array([0, 0, 1.0])
e1 = np.cross(NAf, UPp); e1 /= np.linalg.norm(e1); e2 = np.cross(e1, NAf); pT = PlT - fT
u_round = np.where(on_sl, np.arctan2(pT @ e2, pT @ e1) * 0.09, np.arctan2(Y - yc(Z), X) * 0.20)
v_along = np.where(on_sl, ARC, Z)
# ---- baffle stitch lines: a sunk crease with the thread in it (the crease itself is in the geometry)
d_st = np.full(X.shape, 9.0, np.float32)
for zs in STITCH_Z: d_st = np.minimum(d_st, np.where(body_t, np.abs(LZ - zs), 9.0))
for ra in RINGS: d_st = np.minimum(d_st, np.where(on_sl, np.abs(ARC - ra), 9.0))
H += np.where(nylon, -0.0007 * g(d_st, 0.0011), 0)
THR = np.maximum(THR, np.where(nylon, stitch_rows(d_st, (0.0,), u_round), 0))
dark += np.where(nylon, 0.35 * g(d_st, 0.0016), 0)
# ---- armhole seam, side seams (3D planes)
xs = 0.205 - 0.10 * np.clip(1.50 - LZ, 0, 0.30)
D_arm = np.where(nylon & (LZ > 1.33) & (LZ < 1.60), np.abs(np.abs(Rr["lx"]) - xs), 9.0)
D_side = np.where(body_t & (LZ > HEM_Z + BAND), np.abs(Rr["ly"] - yc(LZ) - 0.005), 9.0)
for D_ in (D_arm, D_side):
    H += np.where(nylon, -0.0005 * g(D_, 0.0008) + 0.0003 * g(D_ - 0.003, 0.0015), 0)
THR = np.maximum(THR, np.where(nylon, stitch_rows(D_arm, (0.0030,), Z + X), 0))
# ---- down-proof crinkle: fine creases that gather toward the stitch lines (where the shell is pulled in)
pf = np.clip(Rr["pf"], 0, 1)
ridge = 1 - 2 * np.abs(T.value_noise(P3 * np.array([1.0, 1.0, 2.2]), 0.010, seed=31, octaves=3) - 0.5)
ridge2 = 1 - 2 * np.abs(T.value_noise(P3, 0.004, seed=37, octaves=2) - 0.5)
crink = (0.6 * ridge ** 3 + 0.4 * ridge2 ** 4)
gather = np.clip(1.0 - pf, 0.25, 1.0)
H += np.where(nylon | collar_t, 0.00028 * crink * gather, 0)
# ---- ripstop: a 5 mm grid of slightly heavier threads
def gridline(u): return g(np.abs(np.mod(u + 0.0025, 0.005) - 0.0025), 0.00028)
rip = np.maximum(gridline(u_round), gridline(v_along))
H += np.where(nylon | collar_t, 0.000035 * rip, 0)
# ---- elastic: the hem band and cuffs gathered into fine pleats
hemb = body_t & (LZ < HEM_Z + BAND); cufft = on_sl & (ARC > float(arc_of(np.array(CUFF_S + 0.02))) - 0.002)
pleat = np.sin(2 * np.pi * u_round / 0.0075)
H += np.where(hemb | cufft, 0.0005 * pleat, 0); dark += np.where(hemb | cufft, 0.06 * (0.5 - 0.5 * pleat), 0)
THR = np.maximum(THR, np.where(body_t, stitch_rows(np.abs(LZ - (HEM_Z + BAND)), (0.003,), u_round), 0))
# ---- collar: a stitch round its middle, outer face only
cz0 = np.interp(np.arctan2(Y - nc[1], X - nc[0]), np.arctan2(collar_base[:, 1] - nc[1], collar_base[:, 0] - nc[0])[np.argsort(np.arctan2(collar_base[:, 1] - nc[1], collar_base[:, 0] - nc[0]))],
                collar_base[np.argsort(np.arctan2(collar_base[:, 1] - nc[1], collar_base[:, 0] - nc[0])), 2])
d_cs = np.where(collar_t, np.abs(Z - (cz0 + 0.045)), 9.0)
H += np.where(collar_t, -0.0006 * g(d_cs, 0.0011), 0); THR = np.maximum(THR, np.where(collar_t, stitch_rows(d_cs, (0.0,), X + Y), 0))
dark += np.where(collar_t, 0.3 * g(d_cs, 0.0015), 0)
# ---- zipped hand pockets: a slanted welt on each lower front, tape and dark coil teeth
front_t = body_t & (Y < yc(Z)) & (PT == 0)
U_ = np.abs(X); pa = np.array([0.128, 1.135]); pb = np.array([0.148, 1.015])
def seg_d(px, pz, a_, b_):
    d_ = b_ - a_; t_ = np.clip(((px - a_[0]) * d_[0] + (pz - a_[1]) * d_[1]) / (d_ @ d_), 0, 1)
    return np.hypot(px - a_[0] - t_ * d_[0], pz - a_[1] - t_ * d_[1]), t_
d_pk, t_pk = seg_d(U_, LZ, pa, pb); d_pk = np.where(front_t, d_pk, 9.0)
teethp = front_t & (d_pk < 0.0028); welt = front_t & (d_pk < 0.0075)
H += np.where(welt, 0.0005 * g(d_pk, 0.004) - 0.0009 * g(d_pk, 0.0012), 0)
H += np.where(teethp, 0.0002 * (np.mod(t_pk * 0.13 / 0.0022, 1.0) < 0.6), 0)
dark += np.where(teethp, 0.5, 0)
THR = np.maximum(THR, np.where(front_t, stitch_rows(d_pk, (0.0065,), LZ), 0))
puller = front_t & (np.hypot(U_ - (pa[0] + 0.002), LZ - (pa[1] - 0.012)) < 0.004)
MET = np.maximum(MET, puller.astype(np.float32)); H += np.where(puller, 0.0008, 0)
# ---- front zip tape: black tape, dark coil teeth on its inner half
tape = M & (PT == 2)
inner = np.clip(np.abs(gap(Z)) - np.abs(X) + 0.012, 0, 0.03)
teeth_band = tape & (np.abs(X) < gap(Z) - 0.003)
tooth = (np.mod(Z / 0.0026 + np.where(X > 0, 0.5, 0.0), 1.0) < 0.6)
H += np.where(teeth_band & tooth, 0.0005, 0) + np.where(tape, -0.0001, 0)
THR = np.maximum(THR, np.where(front_t, stitch_rows(np.abs(np.abs(X) - gap(Z)), (0.004,), Z), 0))
metal = M & (PT == 4); MET = np.maximum(MET, metal.astype(np.float32))
# ---- colour, roughness: black nylon with a satin sheen, glossier on the crowns of the tubes
cv = Rr["conc"]; crease = np.clip(cv / 0.002, -1, 1)
mt = T.value_noise(P3, 0.03, seed=41, octaves=2) - 0.5
light = 0.05 * mt - 0.25 * np.clip(crease, 0, 1) - dark - 0.06 * crink * gather
base_c = np.array([0.030, 0.030, 0.033])
col = base_c[None, None] * (1 + np.clip(light, -0.8, 1.0))[..., None]
col = np.where(tape[..., None], np.array([0.022, 0.022, 0.024]), col)
col = np.where((teeth_band & tooth)[..., None], np.array([0.045, 0.045, 0.05]), col)
col = col * (1 - 0.5 * THR[..., None]) + np.array([0.05, 0.05, 0.055]) * (0.5 * THR[..., None])
col = col * (1 - MET[..., None]) + np.where(puller[..., None], np.array([0.12, 0.12, 0.13]), np.array([0.55, 0.55, 0.57])) * MET[..., None]   # gunmetal pocket pulls
rough = 0.36 + 0.14 * (1 - pf) + 0.10 * crink * gather + 0.15 * np.clip(crease, 0, 1)
rough = np.where(M & (PT == 5), 0.50, rough)
rough = np.where(hemb | cufft, 0.46 + 0.04 * pleat, rough); rough = np.where(tape, 0.55, rough)
rough = np.where(MET > 0.5, 0.30, rough); rough = np.clip(rough, 0.25, 0.8)
nrm = T.height_to_normal(H, mpp, M)
os.makedirs(OUTDIR, exist_ok=True)
paths = {k: os.path.join(OUTDIR, f"mc_puffer_{k}.png") for k in ("basecolor", "normal", "orm")}
T.save_png(paths["basecolor"], np.clip(col, 0, 1), M)
T.save_png(paths["normal"], nrm * 0.5 + 0.5, M)
T.save_png(paths["orm"], np.dstack([np.ones_like(rough), rough, MET]), M)
mat = bpy.data.materials.new("MC_Puffer"); mat.use_nodes = True; nt = mat.node_tree; bs = nt.nodes["Principled BSDF"]
def img(path, nonc):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color" if nonc else "sRGB"; im.pack(); n_ = nt.nodes.new("ShaderNodeTexImage"); n_.image = im; return n_
tc = img(paths["basecolor"], False); tn = img(paths["normal"], True); to = img(paths["orm"], True)
nm = nt.nodes.new("ShaderNodeNormalMap"); sp = nt.nodes.new("ShaderNodeSeparateColor")
nt.links.new(tc.outputs["Color"], bs.inputs["Base Color"]); nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"]); nt.links.new(to.outputs["Color"], sp.inputs["Color"])
nt.links.new(sp.outputs["Green"], bs.inputs["Roughness"]); nt.links.new(sp.outputs["Blue"], bs.inputs["Metallic"])
me.materials.clear(); me.materials.append(mat)
unweighted = weights()
assert unweighted == 0, "unweighted vertices"
rig.data.pose_position = "POSE"; bpy.ops.wm.save_as_mainfile(filepath=a[1])
stat.update({"panels": int(len(np.unique(panel))), "texel_coverage": round(float(M.mean()), 3),
             "mm_per_texel": round(float(np.median(mpp[M & nylon]) * 1000), 3), "unweighted": unweighted, "maps": paths})
print("PUFFER", json.dumps(stat))
