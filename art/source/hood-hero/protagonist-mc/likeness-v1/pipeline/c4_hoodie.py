"""Clothing v2: the black full-zip fleece hoodie, worn open (reference: ../../ref/garments/hoodie-2026-12-07.png;
worn as in ../../ref/mc-body-front-2026-12-07.png).

Usage: python c4_hoodie.py -- in.blend out.blend      (in.blend: body, sneakers, jeans and tee)
Env: STAGE=shape stops after the geometry (grey material, weights); RES texture size (default 2048).

**Shape:**
- **Body:** the body's surface from the neck to the hips, eased 16 mm over the chest and shoulders (about
  1 cm of fleece over the tee), then hanging like the tee: at the widest point above (3% taper), never
  closer than 8 mm to the tee, jeans or body.
- **Hem:** a 5 cm rib band from 93.5 cm, drawn in 6 mm, its edge turned in.
- **Sleeves:** full length, a tube round the arm's bones (74 mm at the shoulder, 66 at the elbow, 60 on
  the forearm), gathered into a 7 cm rib cuff (42 mm) at the wrist.
- **Open front:** cut from hem to neck, 5 cm either side of centre at the hem and 3.5 cm at the chest
  (an unzipped hoodie hangs open). Each edge carries its zip tape and teeth and turns in as a facing.
- **Hood, down:** a band rising 4 cm round the neck from the zip top, folding over; at the sides it is
  only that collar, and behind it hangs down the back as a flattened bag, longest at the spine. Eyelets on the band; flat drawcords hang to the chest
  and end in metal aglets. The zip's slider and pull sit at the hem.

**Surface:** black brushed fleece; rib knit on the cuffs and hem band; tonal topstitching at the zip,
pocket, armholes, cuff and hem seams; a kangaroo pocket split by the zip; silver zip teeth, eyelets and
aglets (metallic)."""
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
jeans = bpy.data.objects["MC_Jeans"]; tee = bpy.data.objects["MC_Tee"]
V = np.array([v.co[:] for v in body.data.vertices]); x, y, z = V.T
side = np.where(x >= 0, 1.0, -1.0); Vl = V * np.c_[side, np.ones(len(V)), np.ones(len(V))]
SH, EL, WR = B["upperarm_l"][0], B["lowerarm_l"][0], B["hand_l"][0]
arm_s, arm_d = G.chain(Vl, [SH - np.array([0.03, 0, 0]), SH, EL, WR])
is_arm = (Vl[:, 0] > 0.165) & (arm_d < 0.10) & (z > 1.0)
fw = (WR - EL) / np.linalg.norm(WR - EL); hand = (Vl[:, 0] > 0.30) & (((Vl - WR) @ fw) > -0.005)
nth = np.arctan2(y + 0.01, x); nr = np.hypot(x, y + 0.01); sn = np.sin(nth)
collar = (nr < 0.115) & (z > 1.555 - np.where(sn < 0, 0.06, 0.02) * np.abs(sn))      # the hood's base, round the neck
region = ~collar & (z > 0.90) & (z < 1.64) & ~hand
HEM_Z = 0.935; BAND = 0.05                                     # covers the tee's hem (94.5)
def yc(zz): return np.full(np.shape(zz), -0.025) if np.ndim(zz) else -0.025
def gap(zz):                                                          # half-width of the open front
    return 0.050 - 0.015 * np.clip((np.asarray(zz) - HEM_Z) / (1.40 - HEM_Z), 0, 1)

bm, src = G.shell(body, region, ease=0.016, smooth_iters=30, name="hoodie")
dg = bpy.context.evaluated_depsgraph_get()
body_bvh = BVHTree.FromObject(body, dg); jeans_bvh = BVHTree.FromObject(jeans, dg); tee_bvh = BVHTree.FromObject(tee, dg)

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

# ---- sleeves: a tube round the bones, gathered into the cuff
P = np.array([v.co[:] for v in bm.verts]); sg = np.where(P[:, 0] >= 0, 1.0, -1.0); M3 = np.c_[sg, np.ones(len(P)), np.ones(len(P))]
Pl = P * M3; foot, s_, dch = chain_foot(Pl)
sl_w = np.clip((s_ - 0.97) / 0.12, 0, 1) * np.clip((0.12 - dch) / 0.02, 0, 1) * (Pl[:, 0] > 0.15)
Rs = np.interp(s_, [1.0, 2.0, 2.62, 2.74, 2.76, 3.2], [0.074, 0.066, 0.060, 0.052, 0.042, 0.042])
r_ = dch; newr = r_ + (np.maximum(np.where(s_ > 2.74, 0, r_), Rs) - r_) * sl_w      # the cuff can pull in
newr = np.where((s_ > 2.74) & (sl_w > 0), np.maximum(Rs * sl_w + r_ * (1 - sl_w), r_ + 0.004), newr)
Pl2 = foot + (Pl - foot) / np.maximum(r_, 1e-6)[:, None] * newr[:, None]
P = Pl2 * M3

# ---- torso drape over the tee and jeans
ZB = np.arange(0.90, 1.305, 0.005); NB = 144                       # below the armpit: above it the rays catch the arm
def reach(zz, th):
    # the body stops at its first gap (the arms); the tee and jeans count up to 8 cm past it (the tee hangs
    # well off the body below the chest, so one gap rule for all skipped it)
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
    ENV[:-dk] = np.maximum(ENV[:-dk], REQ[dk:] - 0.03 * 0.005 * dk)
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
wq = (P[:, 2] < ZB[-1]) * (1 - np.clip(sl_w * 4, 0, 1))              # clearance in full, even where the drape blends in
rn = np.where(wq > 0, np.maximum(rn, grid_at(REQP, P[:, 2], thv) * wq + rn * (1 - wq)), rn)
w = np.maximum(w, wq)
# the rib hem band: drawn in 6 mm, but never onto the tee or jeans
band = np.clip((HEM_Z + BAND - P[:, 2]) / 0.01, 0, 1) * w
rn = np.maximum(rn - 0.006 * band, grid_at(REQP, P[:, 2], thv) - 0.003 * band)
P[:, 0] = np.where(w > 0, np.cos(thv) * rn, P[:, 0]); P[:, 1] = np.where(w > 0, yc(P[:, 2]) + np.sin(thv) * rn, P[:, 1])
for v, p in zip(bm.verts, P): v.co = Vector(p)
G.subdivide(bm, 1)
tmp = G.to_object(bm, "tmp_relax")                                    # above the drape: clear of the tee and body
Pz_ = np.array([v.co.z for v in tmp.data.vertices])
# fleece is thick: the chest, shoulder and arm muscles must not read through it
G.relax(tmp, ((Pz_ > 1.18) & (Pz_ < 1.52)).astype(float) * 0.5, iters=14, keep_off=[body_bvh], gap=0.014)
G.relax(tmp, ((Pz_ > 1.18) & (Pz_ < 1.44)).astype(float), iters=0, keep_off=[tee_bvh], gap=0.008)
for v, q in zip(bm.verts, tmp.data.vertices): v.co = q.co
bpy.data.objects.remove(tmp)

# ---- hem, open front
geo = [f for f in bm.faces if f.calc_center_median().z < 1.10]
bmesh.ops.bisect_plane(bm, geom=list({e for f in geo for e in f.edges} | {v for f in geo for v in f.verts}) + geo,
                       plane_co=(0, 0, HEM_Z), plane_no=(0, 0, 1), clear_inner=True)
for sv in (1, -1):                                                   # the zip lines, straight
    geo = [f for f in bm.faces if f.calc_center_median().y < -0.04 and -0.005 < f.calc_center_median().x * sv < 0.12
           and f.calc_center_median().z < 1.60]
    zc = 1.20
    bmesh.ops.bisect_plane(bm, geom=list({e for f in geo for e in f.edges} | {v for f in geo for v in f.verts}) + geo,
                           plane_co=(sv * float(gap(zc)), 0, zc), plane_no=Vector((sv, 0, 0.015 / (1.40 - HEM_Z))).normalized(),   # x = sv*gap(z), both sides
                           clear_inner=True)
bm.verts.ensure_lookup_table(); bm.verts.index_update()
# ---- edges: turned-in hem band and cuffs, zip tapes on the open front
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
part = bm.faces.layers.int.new("part")          # 0 body, 1 hood, 2 zip tape, 3 drawcord, 4 metal, 5 turned-in edge
def quad(a_, b_, c_, d_, tag):
    try: f = bm.faces.new((a_, b_, c_, d_)); f[part] = tag; return f
    except ValueError: return None
loops = [l for l in loops_of([e for e in bm.edges if e.is_boundary]) if len(l) > 10]
cuffs = [l for l in loops if abs(np.mean([v.co.x for v in l])) > 0.30]
main = max(loops, key=len)
def kind(v):
    c = v.co
    if c.z < HEM_Z + 0.004: return "hem"
    if c.y < -0.03 and abs(abs(c.x) - float(gap(c.z))) < 0.008 and c.z < 1.50: return "zip"
    return "neck"
K = [kind(v) for v in main]
new_in = {}
def inner_of(v, how):
    key = (v.index, how)
    if key in new_in: return new_in[key]
    c = np.array(v.co[:])
    if how == "hem1":
        d = c[:2] - np.array([0.0, yc(c[2])]); d /= np.linalg.norm(d); q = np.r_[c[:2] - d * 0.004, c[2]]
    elif how == "hem2":
        d = c[:2] - np.array([0.0, yc(c[2])]); d /= np.linalg.norm(d); q = np.r_[c[:2] - d * 0.005, c[2] + 0.04]
    elif how == "zip":
        sv = 1 if c[0] > 0 else -1; q = c + np.array([-sv * 0.011, -0.001, 0])
    nv = bm.verts.new(Vector(q)); new_in[key] = nv; return nv
zip_edges = {1: [], -1: []}
nM = len(main)
for i in range(nM):
    j = (i + 1) % nM; va, vb = main[i], main[j]
    if K[i] == "hem" and K[j] == "hem":
        quad(va, vb, inner_of(vb, "hem1"), inner_of(va, "hem1"), 5)
        quad(inner_of(va, "hem1"), inner_of(vb, "hem1"), inner_of(vb, "hem2"), inner_of(va, "hem2"), 5)
    elif K[i] == "zip" and K[j] == "zip":
        quad(va, vb, inner_of(vb, "zip"), inner_of(va, "zip"), 2)
        zip_edges[1 if va.co.x > 0 else -1].append((np.array(va.co[:]), np.array(vb.co[:])))
for lp_ in cuffs:
    Q = np.array([v.co[:] for v in lp_]); sgq = np.where(Q[:, 0] >= 0, 1.0, -1.0); Mq = np.c_[sgq, np.ones(len(Q)), np.ones(len(Q))]
    f_, _, _ = chain_foot(Q * Mq); dirn = (Q * Mq - f_); dirn /= np.linalg.norm(dirn, axis=1, keepdims=True)
    up_arm = -(WR - EL) / np.linalg.norm(WR - EL)
    r1 = [bm.verts.new(Vector((q * m_ - d * 0.004) * m_)) for q, d, m_ in zip(Q, dirn, Mq)]
    r2 = [bm.verts.new(Vector((q * m_ - d * 0.005 + up_arm * 0.03) * m_)) for q, d, m_ in zip(Q, dirn, Mq)]
    for i in range(len(lp_)):
        j = (i + 1) % len(lp_)
        quad(lp_[i], lp_[j], r1[j], r1[i], 5); quad(r1[i], r1[j], r2[j], r2[i], 5)
neck_pts = np.array([v.co[:] for v, k in zip(main, K) if k == "neck"])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.verts.index_update()
hoodie = G.to_object(bm, "MC_Hoodie"); bm.free()
dg = bpy.context.evaluated_depsgraph_get(); hoodie_bvh = BVHTree.FromObject(hoodie, dg)

# ---- the hood, down: a collar round the neck; behind, the hood hangs flat down the back
nc = neck_pts[:, :2].mean(0); zb0 = float(np.median(neck_pts[:, 2]))
phi_n = np.mod(np.arctan2(neck_pts[:, 1] - nc[1], neck_pts[:, 0] - nc[0]) + np.pi / 2, 2 * np.pi)   # 0 at the front centre
order = np.argsort(phi_n); NPh = neck_pts[order]; ph_s = phi_n[order]
NU = 120; ph_u = np.linspace(ph_s.min(), ph_s.max(), NU)
base = np.c_[[np.interp(ph_u, ph_s, NPh[:, k]) for k in range(3)]].T
for _ in range(30): base[1:-1] = 0.5 * base[1:-1] + 0.25 * (base[:-2] + base[2:])
span = ph_u[-1] - ph_u[0]
bm2 = bmesh.new(); part2 = bm2.faces.layers.int.new("part")
PROF = [(-0.004, -0.014), (0.000, 0.012), (0.001, 0.028), (0.005, 0.038), (0.012, 0.041), (0.018, 0.035), (0.022, 0.025)]
KF = 8
grid = []; eyelet = {}
for i, (b_, ph) in enumerate(zip(base, ph_u)):
    d = b_[:2] - nc; d /= np.linalg.norm(d); D3 = np.r_[d, 0.0]; U3 = np.array([0, 0, 1.0])
    th = math.atan2(d[1], d[0]); bk = 0.5 + 0.5 * math.sin(th)                     # 0 at the front, 1 at the spine
    e = min(1.0, (ph - ph_u[0]) / 0.45, (ph_u[-1] - ph) / 0.45); e = max(e, 0.08)  # tapers into the zip top
    e = 0.5 - 0.5 * math.cos(math.pi * e)
    row = [b_ + D3 * po * e + U3 * pu * e for po, pu in PROF]
    # the hood is a flattened bag hanging down the back, not a cape: away from the spine it falls back
    # toward it (rays lean backward), and at the sides it is only the collar folded over
    dh = np.array([d[0] * 0.80, d[1] + 0.40]); dh /= np.linalg.norm(dh)
    if bk < 0.5: dh = d                                                          # the front collar stays radial
    hb = 0.5 - 0.5 * math.cos(math.pi * min(1.0, max(0.0, (bk - 0.42) / 0.42)))
    C = np.r_[nc - dh * 0.05 * hb, b_[2] - 0.01 - 0.03 * hb]; last = row[-1]
    ph0 = math.atan2(last[2] - C[2], np.linalg.norm(last[:2] - C[:2])); L = (0.10 + 1.10 * hb + 0.32 * max(0.0, (bk - 0.78) / 0.22) ** 1.2) * e        # rounding to the centre seam at the spine
    d = dh
    prev = last
    for k in range(1, KF + 1):
        t = k / KF; ang = ph0 - L * t
        dirv = Vector((d[0] * math.cos(ang), d[1] * math.cos(ang), math.sin(ang)))
        hit, nrm, _, _ = hoodie_bvh.ray_cast(Vector(C), dirv, 0.5)
        if hit is None: q = prev
        else:
            th_ = (0.006 + 0.018 * (1 - t) ** 1.3 * hb) * e + 0.004   # two layers of fleece; fuller at the fold on the back
            q = np.array(hit + nrm * th_) if nrm.dot(dirv) > 0 else np.array(hit - nrm * th_)
        row.append(q); prev = q
    # the hood's edge: a rolled fold lying on the back, then tucked to the surface
    hit, nrm, _, _ = hoodie_bvh.ray_cast(Vector(C), Vector((d[0] * math.cos(ph0 - L * 1.04), d[1] * math.cos(ph0 - L * 1.04), math.sin(ph0 - L * 1.04))), 0.5)
    tuck = prev if hit is None else np.array(hit) + (np.array(nrm) if np.array(nrm) @ (np.array(hit) - C) > 0 else -np.array(nrm)) * 0.003
    row.append(tuck)
    grid.append(row)
    for sv_, phe in ((1, 0.62), (-1, 2 * np.pi - 0.62)):                    # eyelets mirrored about the front centre
        if abs(ph - phe) < span / NU * 0.51: eyelet[sv_] = row[4]
grid = np.array(grid); nP = grid.shape[1]
for k in range(nP):                                                   # smooth along the band
    for _ in range(4): grid[1:-1, k] = 0.5 * grid[1:-1, k] + 0.25 * (grid[:-2, k] + grid[2:, k])
GV = [[bm2.verts.new(Vector(grid[i, k])) for k in range(nP)] for i in range(NU)]
for i in range(NU - 1):
    for k in range(nP - 1):
        try: f = bm2.faces.new((GV[i][k], GV[i + 1][k], GV[i + 1][k + 1], GV[i][k + 1])); f[part2] = 1
        except ValueError: pass

# ---- drawcords from the eyelets, flat, ending in metal aglets
def on_front(zz, xy_dir, off):
    o = Vector((0.0, float(yc(zz)), zz)); dv = Vector((xy_dir[0], xy_dir[1], 0)).normalized()
    hit, nrm, _, _ = hoodie_bvh.ray_cast(o, dv, 0.4); t0 = 0.0; last = None
    for _ in range(4):
        if hit is None: break
        last = hit; t0 = (hit - o).length + 1e-4
        hit, nrm, _, _ = hoodie_bvh.ray_cast(o + dv * t0, dv, 0.4 - t0)
    return None if last is None else np.array(last) + np.r_[xy_dir / np.linalg.norm(xy_dir), 0] * off
cord_info = []
for sv, E in eyelet.items():
    xy = np.array([E[0], E[1] - yc(E[2])])
    pts = [E + np.array([0, -0.004, -0.004])]
    for zz in np.arange(E[2] - 0.02, 1.215, -0.012):
        q = on_front(zz, xy, 0.008)
        if q is not None: pts.append(q)
    pts = np.array(pts)
    for _ in range(6): pts[1:-1] = 0.5 * pts[1:-1] + 0.25 * (pts[:-2] + pts[2:])
    W = 0.0045; side_v = np.array([1.0, 0, 0])
    Lf = [bm2.verts.new(Vector(p - side_v * W)) for p in pts]; Rf = [bm2.verts.new(Vector(p + side_v * W)) for p in pts]
    nb = np.array([0, 0.0028, 0])
    Lb = [bm2.verts.new(Vector(p - side_v * W + nb)) for p in pts]; Rb = [bm2.verts.new(Vector(p + side_v * W + nb)) for p in pts]
    for i in range(len(pts) - 1):
        for (a0, a1, b0_, b1_) in ((Lf[i], Lf[i + 1], Rf[i + 1], Rf[i]), (Rb[i], Rb[i + 1], Lb[i + 1], Lb[i])):
            try: f = bm2.faces.new((a0, a1, b0_, b1_)); f[part2] = 3
            except ValueError: pass
    end = pts[-1]; top = end + np.array([0, 0.0014, 0.028]); bot = end + np.array([0, 0.0014, -0.004])
    ring_t = []; ring_b = []
    for k in range(10):
        an = 2 * math.pi * k / 10; off = np.array([math.cos(an) * 0.0034, math.sin(an) * 0.0034, 0])
        ring_t.append(bm2.verts.new(Vector(top + off))); ring_b.append(bm2.verts.new(Vector(bot + off)))
    for k in range(10):
        k2 = (k + 1) % 10
        try: f = bm2.faces.new((ring_b[k], ring_b[k2], ring_t[k2], ring_t[k])); f[part2] = 4
        except ValueError: pass
    for rr in (ring_t, ring_b[::-1]):
        try: f = bm2.faces.new(rr); f[part2] = 4
        except ValueError: pass
    cord_info.append({"side": sv, "top": E.round(3).tolist(), "end_z": round(float(bot[2]), 3)})

# ---- the zip's slider and pull, at the hem on the wearer's right
zx = -float(gap(HEM_Z)) + 0.004; zy = on_front(HEM_Z + 0.02, np.array([zx, -0.08 - yc(HEM_Z + 0.02)]), 0.0)
zy = -0.12 if zy is None else zy[1] - 0.004
def plate(cx, cz, w_, h_, yy, tag):
    vs = [bm2.verts.new(Vector((cx + dx, yy, cz + dz))) for dx, dz in ((-w_, -h_), (w_, -h_), (w_, h_), (-w_, h_))]
    try: f = bm2.faces.new(vs); f[part2] = tag
    except ValueError: pass
    vb = [bm2.verts.new(Vector((cx + dx, yy + 0.003, cz + dz))) for dx, dz in ((-w_, h_), (w_, h_), (w_, -h_), (-w_, -h_))]
    try: f = bm2.faces.new(vb); f[part2] = tag
    except ValueError: pass
plate(zx, HEM_Z + 0.014, 0.0055, 0.009, zy, 4); plate(zx, HEM_Z - 0.006, 0.0035, 0.011, zy - 0.0015, 4)
bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces[:])
extra = G.to_object(bm2, "MC_HoodieParts"); bm2.free()
for o_ in bpy.context.view_layer.objects: o_.select_set(False)
hoodie.select_set(True); extra.select_set(True); bpy.context.view_layer.objects.active = hoodie
bpy.ops.object.join()
me = hoodie.data; PART = np.array([d.value for d in me.attributes["part"].data])
stat = {"verts": len(me.vertices), "tris": sum(len(p.vertices) - 2 for p in me.polygons), "hem_z": HEM_Z,
        "parts": {k: int((PART == i).sum()) for i, k in enumerate(["body", "hood", "zip", "cord", "metal", "edge"])},
        "cords": cord_info, "zip_edges": {k: len(v) for k, v in zip_edges.items()}}
eyelets = {k: np.array(v) for k, v in eyelet.items()}
hood_base = base.copy()

def weights():
    """Nearest body weights; the hem as the tee and jeans under it; the hood and collar from below the neck
    (they must not follow the head); the cuffs from before the wrist (not the hand)."""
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
    return unw

if STAGE == "shape":
    print("HOODIE", json.dumps(stat))
    mat = bpy.data.materials.new("MC_Hoodie"); mat.use_nodes = True; bs = mat.node_tree.nodes["Principled BSDF"]
    bs.inputs["Base Color"].default_value = (0.03, 0.03, 0.033, 1); bs.inputs["Roughness"].default_value = 0.95
    me.materials.clear(); me.materials.append(mat); weights()
    rig.data.pose_position = "POSE"; bpy.ops.wm.save_as_mainfile(filepath=a[1]); sys.exit(0)

# ======================================================================================================
# Pattern, surface and finish
import garment_tex as T
OUTDIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "textures")
RES = int(os.environ.get("RES", 2048))
FP = np.array([f.center[:] for f in me.polygons]); FN = np.array([f.normal[:] for f in me.polygons])
sgF = np.where(FP[:, 0] >= 0, 1.0, -1.0); FPl = FP * np.c_[sgF, np.ones(len(FP)), np.ones(len(FP))]
footF, sF, dF = chain_foot(FPl)
is_sl = (FPl[:, 0] > 0.17) & (sF > 1.02) & (dF < 0.12) & np.isin(PART, [0, 5])
perpF = FPl - footF
panel = np.where(FP[:, 1] < yc(FP[:, 2]), np.where(FP[:, 0] > 0, 0, 1), 2)              # front L, front R, back
panel = np.where(is_sl, 3 + 2 * (sgF < 0) + (perpF[:, 1] > 0), panel)                   # sleeves L/R, front/back halves
panel = np.where(PART == 1, np.where(FP[:, 0] > 0, 7, 8), panel)                         # hood halves
panel = np.where(PART == 2, np.where(FP[:, 0] > 0, 9, 10), panel)                        # zip tapes
# cords and metal: one island per connected strip side (closed tubes cannot be unwrapped whole)
bmt = bmesh.new(); bmt.from_mesh(me); bmt.faces.ensure_lookup_table()
seen = np.full(len(FP), -1); nxt = 11
for f in bmt.faces:
    if PART[f.index] not in (3, 4) or seen[f.index] >= 0: continue
    stack = [f]; seen[f.index] = nxt
    while stack:
        g_ = stack.pop()
        for e_ in g_.edges:
            for h_ in e_.link_faces:
                if seen[h_.index] < 0 and PART[h_.index] == PART[f.index] and abs(Vector(FN[h_.index]).dot(Vector(FN[f.index]))) > 0.2 \
                        and Vector(FN[h_.index]).dot(Vector(FN[f.index])) > 0.2:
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
partf = PART.astype(float)
Rr = T.raster(hoodie, RES, {"conc": conc}, panel=panel)
M = Rr["mask"]; P3 = Rr["P"]; pid = Rr["panel"]; mpp = Rr["mpp"]
pmap = np.zeros(max(panel.max() + 1, 1), int)
for pi_ in np.unique(panel): pmap[pi_] = int(np.bincount(PART[panel == pi_]).argmax())
PT = np.where(M, pmap[np.clip(pid, 0, None)], -1)
X, Y, Z = P3[..., 0], P3[..., 1], P3[..., 2]
H = np.zeros((RES, RES), np.float32); THR = np.zeros((RES, RES), np.float32); MET = np.zeros((RES, RES), np.float32)
dark = np.zeros((RES, RES), np.float32)
def g(d, s_): return np.exp(-0.5 * (d / s_) ** 2)
def stitch_rows(dist, rows, along, dash=0.0030, gap_=0.0012, w=0.00036):
    on = (np.mod(along, dash + gap_) < dash).astype(np.float32); cov = np.zeros_like(dist)
    for r_ in rows: cov = np.maximum(cov, g(dist - r_, w) * on)
    return cov
fleece = M & np.isin(PT, [0, 1, 5])
sgT = np.where(X >= 0, 1.0, -1.0); PlT = P3 * np.dstack([sgT, np.ones_like(X), np.ones_like(X)])
flat = PlT.reshape(-1, 3); fT, sT, dT = chain_foot(flat); fT = fT.reshape(PlT.shape); sT = sT.reshape(X.shape); dT = dT.reshape(X.shape)
on_sl = fleece & (PlT[..., 0] > 0.17) & (sT > 1.02) & (dT < 0.12)
# ---- rib knit: hem band and cuffs
arc_t = np.arctan2(Y - yc(Z), X) * 0.17
UPp = np.array([0, 0, 1.0]); NAf = (WR - EL) / np.linalg.norm(WR - EL)
pT = PlT - fT; e1 = np.cross(NAf, UPp); e1 /= np.linalg.norm(e1); e2 = np.cross(e1, NAf)
arc_a = np.arctan2(pT @ e2, pT @ e1) * 0.045
hemband = fleece & ~on_sl & (Z < HEM_Z + BAND); cuff = on_sl & (sT > 2.74)
rib = np.where(hemband, np.sin(2 * np.pi * arc_t / 0.0030), np.where(cuff, np.sin(2 * np.pi * arc_a / 0.0026), 0))
H += 0.00030 * rib; dark += np.where(hemband | cuff, 0.10 * (0.5 - 0.5 * rib), 0)
# ---- seams (3D): side and shoulder plane, armhole, band and cuff joins, hood base
xs = 0.205 - 0.10 * np.clip(1.50 - Z, 0, 0.30)
D = {}
D["side"] = np.where(fleece & ~on_sl & (Z < 1.52) & (Z > HEM_Z + BAND), np.abs(Y - yc(Z)), 9.0)
D["arm"] = np.where(fleece & (Z > 1.33) & (Z < 1.58), np.abs(PlT[..., 0] - xs), 9.0)
D["band"] = np.where(fleece & ~on_sl, np.abs(Z - (HEM_Z + BAND)), 9.0)
D["cuffj"] = np.where(on_sl, np.abs(sT - 2.74) * np.linalg.norm(WR - EL), 9.0)
hb = T if False else None
kd_base = cKDTree(hood_base); D["hoodj"] = np.full(X.shape, 9.0, np.float32); D["hoodj"][M] = kd_base.query(P3[M])[0]
for k_ in ("side", "arm", "band", "cuffj"):
    H += np.where(M, -0.0005 * g(D[k_], 0.0007) + 0.00035 * g(D[k_] - 0.004, 0.0020), 0)
along_v = Z + 0.3 * X; along_h = X + 0.6 * Y
THR = np.maximum(THR, np.where(fleece & ~on_sl, stitch_rows(D["band"], (0.0030,), along_h), 0))
THR = np.maximum(THR, np.where(on_sl, stitch_rows(D["cuffj"], (0.0030,), arc_a), 0))
THR = np.maximum(THR, np.where(fleece, stitch_rows(D["arm"], (0.0040,), along_v), 0))
# ---- zip: topstitch on the fleece beside it; tape and silver teeth
zipd = np.abs(np.abs(X) - gap(Z))
front_body = fleece & ~on_sl & (Y < -0.03)
THR = np.maximum(THR, np.where(front_body & (Z > HEM_Z), stitch_rows(zipd, (0.0045,), Z), 0))
tape = M & (PT == 2)
inner = np.clip(gap(Z) - np.abs(X), 0, 0.02)                         # 0 at the fleece edge, 11 mm at the teeth
teeth_band = tape & (inner > 0.0072)
tooth = (np.mod(Z / 0.0030 + np.where(X > 0, 0.5, 0.0), 1.0) < 0.62)
MET = np.maximum(MET, (teeth_band & tooth).astype(np.float32))
H += np.where(teeth_band & tooth, 0.0006, 0) + np.where(tape, -0.0002, 0)
# ---- kangaroo pocket, split by the zip: top edge at 1.165, a slanted opening on the outside
U_ = np.abs(X); Ztop = 1.165; Zb = HEM_Z + BAND
op_a = np.array([0.105, Ztop]); op_b = np.array([0.150, Zb + 0.02])  # the opening's slant (|x|, z)
def seg_d(px, pz, a_, b_):
    d_ = b_ - a_; t_ = np.clip(((px - a_[0]) * d_[0] + (pz - a_[1]) * d_[1]) / (d_ @ d_), 0, 1)
    return np.hypot(px - a_[0] - t_ * d_[0], pz - a_[1] - t_ * d_[1])
slant_x = op_a[0] + (op_b[0] - op_a[0]) * np.clip((Ztop - Z) / (Ztop - op_b[1]), 0, 1)
pocket = front_body & (Z > Zb) & (Z < Ztop) & (U_ > gap(Z) + 0.012) & (U_ < np.where(Z > op_b[1], slant_x, op_b[0]))
d_top = np.where(front_body & (U_ < op_a[0]) & (U_ > gap(Z) + 0.012), np.abs(Z - Ztop), 9.0)
d_open = np.where(front_body, seg_d(U_, Z, op_a, op_b), 9.0)
d_low = np.where(front_body & (Z > Zb) & (Z < op_b[1]), np.abs(U_ - op_b[0]), 9.0)
H += np.where(pocket, 0.0006, 0)
H += np.where(front_body, -0.0010 * g(d_open, 0.0008) + 0.0006 * g(d_open - 0.0025, 0.0015), 0)
dark += np.where(front_body, 0.5 * g(d_open, 0.0009), 0)
for dd_ in (d_top, d_low): H += np.where(front_body, -0.0004 * g(dd_, 0.0007), 0)
THR = np.maximum(THR, np.where(front_body, stitch_rows(d_top, (0.0025, 0.0085), X), 0))
THR = np.maximum(THR, np.where(front_body, stitch_rows(d_open, (0.0050,), Z), 0))
THR = np.maximum(THR, np.where(front_body, stitch_rows(d_low, (0.0025,), Z), 0))
# ---- hood: base seam topstitch, eyelets
hood = M & (PT == 1)
THR = np.maximum(THR, np.where(fleece, stitch_rows(D["hoodj"], (0.0060,), along_h), 0))
for E in eyelets.values():
    de = np.linalg.norm(P3 - E[None, None], axis=-1)
    ring = M & (de > 0.0040) & (de < 0.0068)
    MET = np.maximum(MET, ring.astype(np.float32)); H += np.where(ring, 0.0008, 0); dark += np.where(M & (de <= 0.0040), 0.9, 0)
# ---- cords, metal parts
cord = M & (PT == 3); metal = M & (PT == 4)
MET = np.maximum(MET, metal.astype(np.float32))
weave = np.sin(2 * np.pi * (Z / 0.0018 + X / 0.0018))
H += np.where(cord, 0.0002 * weave, 0)
# ---- fleece surface: brushed fuzz and mottling
fz = T.value_noise(P3, 0.0009, seed=21, octaves=2) - 0.5
mt = T.value_noise(P3, 0.012, seed=23, octaves=2) - 0.5
H += np.where(fleece | hood, 0.00006 * fz, 0)
cv = Rr["conc"]; crease = np.clip(cv / 0.002, -1, 1)
light = 0.10 * fz + 0.06 * mt - 0.20 * np.clip(crease, 0, 1) + 0.10 * np.clip(-crease, 0, 1) - dark
base_c = np.array([0.058, 0.058, 0.062])
col = base_c[None, None] * (1 + np.clip(light, -0.8, 1.5))[..., None]
col = np.where(tape[..., None], np.array([0.040, 0.040, 0.044]) * (1 + 0.1 * fz[..., None]), col)
col = np.where(cord[..., None], np.array([0.050, 0.050, 0.054]) * (1 + 0.25 * weave[..., None]), col)
col = col * (1 - 0.7 * THR[..., None]) + np.array([0.11, 0.11, 0.115]) * (0.7 * THR[..., None])
col = col * (1 - MET[..., None]) + np.array([0.78, 0.78, 0.80]) * MET[..., None]
rough = np.where(MET > 0.5, 0.28, np.where(cord, 0.85, 0.95 + 0.03 * fz))
nrm = T.height_to_normal(H, mpp, M)
os.makedirs(OUTDIR, exist_ok=True)
paths = {k: os.path.join(OUTDIR, f"mc_hoodie_{k}.png") for k in ("basecolor", "normal", "orm")}
T.save_png(paths["basecolor"], np.clip(col, 0, 1), M)
T.save_png(paths["normal"], nrm * 0.5 + 0.5, M)
T.save_png(paths["orm"], np.dstack([np.ones_like(rough), rough, MET]), M)
mat = bpy.data.materials.new("MC_Hoodie"); mat.use_nodes = True; nt = mat.node_tree; bs = nt.nodes["Principled BSDF"]
def img(path, nonc):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color" if nonc else "sRGB"; im.pack(); n_ = nt.nodes.new("ShaderNodeTexImage"); n_.image = im; return n_
tc = img(paths["basecolor"], False); tn = img(paths["normal"], True); to = img(paths["orm"], True)
nm = nt.nodes.new("ShaderNodeNormalMap"); sp = nt.nodes.new("ShaderNodeSeparateColor")
nt.links.new(tc.outputs["Color"], bs.inputs["Base Color"]); nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"]); nt.links.new(to.outputs["Color"], sp.inputs["Color"])
nt.links.new(sp.outputs["Green"], bs.inputs["Roughness"]); nt.links.new(sp.outputs["Blue"], bs.inputs["Metallic"])
me.materials.clear(); me.materials.append(mat)
unweighted = weights()
rig.data.pose_position = "POSE"; bpy.ops.wm.save_as_mainfile(filepath=a[1])
stat.update({"panels": int(len(np.unique(panel))), "texel_coverage": round(float(M.mean()), 3),
             "mm_per_texel": round(float(np.median(mpp[M & fleece]) * 1000), 3), "unweighted": unweighted, "maps": paths})
print("HOODIE", json.dumps(stat))
