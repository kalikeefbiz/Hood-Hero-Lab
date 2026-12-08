"""Clothing v2: the jeans (reference: ../../ref/garments/jeans-2026-12-07.png).

Usage: python c2_jeans.py -- in.blend out.blend
Env: STAGE=shape stops after the geometry (grey material, weights), for checking the silhouette.

**Shape:**
- **Waist to knee:** the body's own surface, eased 12 mm and smoothed until the anatomy stops showing
  (jeans skim, they don't cling). The waistband top is 1.04 m at the front and 1.06 at the back (mid-rise).
  From mid-thigh it is straightened into a tube about the knee's width.
- **Knee to hem:** built analytically, ring by ring, around the leg's axis:
  - **Straight leg:** radius R = 68 mm, blended from the shell's own section at the cut.
  - **Hem line:** 4.5 cm off the floor at the heel, rising over the instep at the front.
  - **Clearance:** below the ankle, every ring is pushed 8 mm clear of the sneaker, measured on the shoe
    itself at that height in every direction, so the hem can never sit inside it.
  - **Stack:** three soft, tilted, broken rolls over the bottom 13 cm (the reference's stacked hem).
  - **Hem band:** turned up 1.5 cm inside, so the edge has thickness.
- **Why not the cloth simulation here:** it was tried (garment_lib.simulate, with a lengthwise rest
  shape). At game resolution the extra length crumpled into spikes at the hem rather than rolling.
  The tools stay in garment_lib for the hoodie and the tee, where gravity drape matters more."""
import bpy, bmesh, sys, os, json, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garment_lib as G
a = sys.argv[sys.argv.index("--") + 1:]
STAGE = os.environ.get("STAGE", "all")
body, rig = G.open_base(a[0]); B = G.bones(rig)
V = np.array([v.co[:] for v in body.data.vertices]); x, y, z = V.T
side = np.where(x >= 0, 1.0, -1.0); Vl = V * np.c_[side, np.ones(len(V)), np.ones(len(V))]
HIP, KN, AN = B["thigh_l"][0], B["calf_l"][0], B["foot_l"][0]
SH, EL, WR = B["upperarm_l"][0], B["lowerarm_l"][0], B["hand_l"][0]
arm_s, arm_d = G.chain(Vl, [SH - np.array([0.03, 0, 0]), SH, EL, WR])
is_arm = (Vl[:, 0] > 0.165) & (arm_d < 0.09) & (z > 1.0)
fw = (WR - EL) / np.linalg.norm(WR - EL); hand = (Vl[:, 0] > 0.30) & (((Vl - WR) @ fw) > -0.03)
z_top = 1.04 + 0.02 * np.clip((y + 0.05) / 0.12, 0, 1)            # back rises 2 cm
Z_CUT = KN[2] + 0.02                                               # the shell ends just above the knee joint
region = (z < z_top) & (z > Z_CUT - 0.04) & ~is_arm & ~hand & (np.abs(x) < 0.30)

# ---- waist to knee: the shell
bm, src = G.shell(body, region, ease=0.012, smooth_iters=40, name="jeans")
P = np.array([v.co[:] for v in bm.verts]); sg = np.where(P[:, 0] >= 0, 1.0, -1.0)
R = 0.068
def axis_at(zz, sv):
    u = (KN[2] - zz) / (KN[2] - AN[2]); return (KN + (AN - KN) * u) * np.array([sv, 1, 1])
Z0 = KN[2] + 0.16
for i in np.nonzero(P[:, 2] < Z0)[0]:
    t = np.clip((Z0 - P[i, 2]) / 0.14, 0, 1); ax = axis_at(P[i, 2], sg[i])
    r = P[i, :2] - ax[:2]; rad = np.linalg.norm(r) + 1e-6
    P[i, :2] = ax[:2] + r / rad * (rad + (max(rad, R) - rad) * t)
for v, p in zip(bm.verts, P): v.co = Vector(p)
G.subdivide(bm, 1)
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, Z_CUT), plane_no=(0, 0, 1), clear_inner=True)
bm.verts.ensure_lookup_table()

# ---- knee to hem: rings around the leg axis
dg = bpy.context.evaluated_depsgraph_get()
shoe = {s_: BVHTree.FromObject(bpy.data.objects[f"MC_Shoe_{'L' if s_ > 0 else 'R'}"], dg) for s_ in (1, -1)}
def shoe_reach(sv, c, zz, d):
    """Farthest shoe surface along a horizontal ray from the leg axis (0 if none)."""
    o = Vector((c[0], c[1], zz)); dv = Vector((d[0], d[1], 0)); far = 0.0; t0 = 0.0
    for _ in range(10):
        hit, _, _, dist = shoe[sv].ray_cast(o + dv * t0, dv, 0.30 - t0)
        if hit is None: break
        t0 += dist + 1e-4; far = t0
    return far
body_bvh = BVHTree.FromObject(body, dg)
def body_reach(c, zz, d):
    o = Vector((c[0], c[1], zz)); dv = Vector((d[0], d[1], 0)); far = 0.0; t0 = 0.0
    for _ in range(6):
        hit, _, _, dist = body_bvh.ray_cast(o + dv * t0, dv, 0.20 - t0)
        if hit is None: break
        t0 += dist + 1e-4; far = t0
    return far
def hem_z(th): return 0.045 + 0.035 * max(0.0, -math.sin(th)) ** 1.5      # th: 0 lateral, -90 deg front
rng = np.random.default_rng(7)
ROLLS = [(0.026, 0.0065, 0.0140), (0.058, 0.0070, 0.0150), (0.094, 0.0085, 0.0110)]   # height above hem, width, depth
PH = rng.uniform(0, 2 * math.pi, (len(ROLLS), 3))
STEP = 0.008
loops = []
bnd = [e for e in bm.edges if e.is_boundary and all(abs(v.co.z - Z_CUT) < 0.002 for v in e.verts)]
left = set(bnd)
while left:
    e = left.pop(); cv = [e.verts[0], e.verts[1]]
    while True:
        nxt = [f for f in cv[-1].link_edges if f in left]
        if not nxt: break
        left.discard(nxt[0]); cv.append(nxt[0].other_vert(cv[-1]))
    if cv[-1] == cv[0]: cv.pop()
    loops.append(cv)
assert len(loops) == 2, f"expected two leg loops at the knee cut, got {len(loops)}"
hem_rings = 0
for lp in loops:
    sv = 1 if np.mean([v.co.x for v in lp]) > 0 else -1
    c0 = axis_at(Z_CUT, sv)
    ang = []; r0 = []
    for v in lp:
        d = np.array([v.co.x - c0[0], v.co.y - c0[1]]); r0.append(np.linalg.norm(d)); ang.append(math.atan2(d[1], d[0] * sv))
    n_r = int(math.ceil((Z_CUT - 0.04) / STEP))
    # pass 1: required clearance on the whole (ring x angle) grid
    GRID = []
    for k in range(1, n_r + 1):
        f = k / n_r; row = []
        for vi, (v, th, rr0) in enumerate(zip(lp, ang, r0)):
            zh = hem_z(th); zz = Z_CUT + (zh - Z_CUT) * f
            c = axis_at(zz, sv); dvec = np.array([math.cos(th) * sv, math.sin(th)])
            blend = min(1.0, (Z_CUT - zz) / 0.10); rad = rr0 + (R - rr0) * blend
            reach = body_reach(c, zz, dvec) + 0.011                    # calf and shin: never through the cloth
            if zz < 0.16: reach = max(reach, shoe_reach(sv, c, zz, dvec) + 0.011)
            above = zz - zh; dd = 0.0
            for (h0, w_, dep), (p1, p2, p3) in zip(ROLLS, PH):
                zc = h0 + 0.010 * math.sin(th + p1)
                amp = dep * (0.5 + 0.5 * math.cos(2 * th + p2)) * (0.8 + 0.2 * math.sin(3 * th + p3))
                dd += amp * math.exp(-0.5 * ((above - zc) / w_) ** 2)
            row.append((c, dvec, rad, reach, dd, zz))
        GRID.append(row)
    REQ = np.array([[r_[3] for r_ in row] for row in GRID]); BASE = np.array([[r_[2] for r_ in row] for row in GRID])
    # pass 2: a smooth envelope over the clearance. The fabric hangs from the widest point within reach in
    # both directions (15% slope down, 25% up) and around the ring, then is averaged but never pulled inside
    # the requirement. Per-vertex radii from the bumpy laces and shoe collar made the hem fold into shards
    # and gaps (owner review 2026-12-07).
    ENV = REQ.copy(); nk = ENV.shape[0]
    for dk in range(1, nk):
        ENV[dk:] = np.maximum(ENV[dk:], REQ[:-dk] - 0.15 * STEP * dk)
        ENV[:-dk] = np.maximum(ENV[:-dk], REQ[dk:] - 0.25 * STEP * dk)
    ENV = np.max([np.roll(ENV, k_, 1) for k_ in (-3, -2, -1, 0, 1, 2, 3)], axis=0)
    for _ in range(6):
        sm = (np.roll(ENV, 1, 1) + np.roll(ENV, -1, 1) + 2 * ENV) / 4
        sm[1:-1] = 0.5 * sm[1:-1] + 0.25 * (sm[:-2] + sm[2:])
        ENV = np.maximum(REQ, sm)
    RAD = np.maximum(BASE, ENV)
    prev = lp
    for k, row in enumerate(GRID):
        ring = [bm.verts.new((c[0] + dvec[0] * (rs + dd), c[1] + dvec[1] * (rs + dd), zz))
                for (c, dvec, rad, reach, dd, zz), rs in zip(row, RAD[k])]
        for i in range(len(lp)):
            j = (i + 1) % len(lp)
            try: bm.faces.new((prev[i], prev[j], ring[j], ring[i]))
            except ValueError: pass
        prev = ring
    # hem band: turned in 3 mm at the edge, then 1.5 cm up inside
    inner = []
    for v in prev:
        c = axis_at(v.co.z, sv); d = Vector((v.co.x - c[0], v.co.y - c[1], 0)); L = d.length
        inner.append(bm.verts.new(Vector((c[0], c[1], v.co.z)) + d / L * (L - 0.003)))
    top = [bm.verts.new(Vector((v.co.x, v.co.y, v.co.z + 0.015))) for v in inner]
    for ra, rb in ((prev, inner), (inner, top)):
        for i in range(len(ra)):
            j = (i + 1) % len(ra)
            try: bm.faces.new((ra[i], ra[j], rb[j], rb[i]))
            except ValueError: pass
    hem_rings += n_r
# waistband top: the shell's smoothed edge sagged and flapped at the back sides. Snap it to the waist line,
# smooth it along its own loop, then turn it in (3 mm in, 2.5 cm down inside) so the edge has thickness
bm.verts.ensure_lookup_table()
tl = [e for e in bm.edges if e.is_boundary and all(v.co.z > 0.95 for v in e.verts)]
left = set(tl); tops = []
while left:
    e = left.pop(); cv = [e.verts[0], e.verts[1]]
    while True:
        nxt = [f for f in cv[-1].link_edges if f in left]
        if not nxt: break
        left.discard(nxt[0]); cv.append(nxt[0].other_vert(cv[-1]))
    if cv[-1] == cv[0]: cv.pop()
    tops.append(cv)
top_loop = max(tops, key=len)
Q = np.array([v.co[:] for v in top_loop])
for _ in range(20): Q[:, :2] = 0.5 * Q[:, :2] + 0.25 * (np.roll(Q[:, :2], 1, 0) + np.roll(Q[:, :2], -1, 0))
Q[:, 2] = 1.04 + 0.02 * np.clip((Q[:, 1] + 0.05) / 0.12, 0, 1)
for v, q in zip(top_loop, Q): v.co = Vector(q)
ctr = Q[:, :2].mean(0)
def inward(q, d):
    r = q[:2] - ctr; r /= np.linalg.norm(r); return Vector((q[0] - r[0] * d, q[1] - r[1] * d, q[2]))
in1 = [bm.verts.new(inward(q, 0.003)) for q in Q]
in2 = [bm.verts.new(inward(q - np.array([0, 0, 0.025]), 0.004)) for q in Q]
for ra, rb in ((top_loop, in1), (in1, in2)):
    for i in range(len(ra)):
        j = (i + 1) % len(ra)
        try: bm.faces.new((ra[i], ra[j], rb[j], rb[i]))
        except ValueError: pass
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.verts.index_update(); bm.verts.ensure_lookup_table()
jeans = G.to_object(bm, "MC_Jeans"); bm.free()
# blend the knee join (shell meets rings), then keep everything clear of the body and shoes
Pz = np.array([v.co.z for v in jeans.data.vertices])
G.relax(jeans, np.clip(1 - np.abs(Pz - Z_CUT) / 0.06, 0, 1), iters=8)
# the rings below the knee already clear body and shoe along their own rays; a nearest-surface push there
# shoved the turned-in hem band out through the shell on the rough shoe normals (shards, holes)
print("PUSHED", G.relax(jeans, (Pz > Z_CUT - 0.01).astype(float), iters=0, keep_off=[body_bvh], gap=0.007))
Pf = np.array([v.co[:] for v in jeans.data.vertices])
# check: every shoe vertex above the hem line sits inside the jeans (a ray out from the leg axis must hit
# the cloth). Catches laces showing through the front of the hem (owner review 2026-12-07). Target 0.
jb = BVHTree.FromPolygons([tuple(v) for v in Pf], [tuple(p.vertices) for p in jeans.data.polygons])
poke = 0
for sv_, sh in ((s_, bpy.data.objects[f"MC_Shoe_{'L' if s_ > 0 else 'R'}"]) for s_ in (1, -1)):
    for v in sh.data.vertices:
        q = sh.matrix_world @ v.co
        c = axis_at(q.z, sv_); d = Vector((q.x - c[0], q.y - c[1], 0))
        if d.length < 1e-4: continue
        th = math.atan2(d.y, d.x * sv_)
        if not (hem_z(th) + 0.006 < q.z < 0.16): continue
        if jb.ray_cast(q, d.normalized(), 0.2)[0] is None: poke += 1
stat = {"verts": len(Pf), "tris": sum(len(p.vertices) - 2 for p in jeans.data.polygons), "rings_per_leg": hem_rings // 2,
        "hem_z_min": round(float(Pf[:, 2].min()), 4), "shoe_poke": poke}
assert poke == 0, f"{poke} shoe vertices show through the jeans above the hem"

def jeans_remap(Q):
    """Weights looked up higher above the hip crease (blending into the pelvis by the waistband): the front hip
    followed the thigh and rose through the tee's hem in the jog (2026-12-08)."""
    zz = np.maximum(Q[:, 2], 0.15)
    zz = np.where(zz > 0.90, np.minimum(0.90 + (zz - 0.90) * 2.0, 1.06), zz)       # c3_tee uses the same map
    return np.c_[Q[:, 0], Q[:, 1], zz]
if STAGE == "shape":
    mat = bpy.data.materials.new("MC_Jeans"); mat.use_nodes = True; bs = mat.node_tree.nodes["Principled BSDF"]
    bs.inputs["Base Color"].default_value = (0.05, 0.05, 0.06, 1); bs.inputs["Roughness"].default_value = 0.9
    jeans.data.materials.append(mat)
    G.weights_from_body(jeans, body, rig, source_mask=(z > 0.13),
                        remap=jeans_remap)
    rig.data.pose_position = "POSE"; bpy.ops.wm.save_as_mainfile(filepath=a[1])
    print("JEANS", json.dumps(stat)); sys.exit(0)

# ======================================================================================================
# Pattern, surface and finish (reference: washed-black denim, copper topstitching, five pockets)
import garment_tex as T
from scipy import ndimage
OUTDIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "textures")
RES = int(os.environ.get("RES", 2048))
me = jeans.data; FP = np.array([f.center[:] for f in me.polygons])
# each leg's cross-section centre, measured on the jeans themselves in 1 cm slices (the bone runs off-centre
# in the thigh, which put the outseam on the front); above the crotch, the centre of that side's half
PV0 = np.array([v.co[:] for v in me.vertices]); BINS = np.arange(0.0, 1.10, 0.01)
CEN = np.zeros((len(BINS), 2))
for i_, zb in enumerate(BINS):
    m_ = (np.abs(PV0[:, 2] - zb) < 0.012) & (PV0[:, 0] > 0.004)
    CEN[i_] = PV0[m_, :2].mean(0) if m_.sum() > 3 else CEN[i_ - 1]
for i_ in range(len(BINS) - 2, -1, -1):
    if not np.isfinite(CEN[i_]).all() or CEN[i_].sum() == 0: CEN[i_] = CEN[i_ + 1]
CEN[:, 0] = np.convolve(np.pad(CEN[:, 0], 3, mode="edge"), np.ones(7) / 7, "valid"); CEN[:, 1] = np.convolve(np.pad(CEN[:, 1], 3, mode="edge"), np.ones(7) / 7, "valid")
def centre(zz):
    zz = np.asarray(zz); return np.interp(zz, BINS, CEN[:, 0]), np.interp(zz, BINS, CEN[:, 1])
def leg_axis_y(zz): return centre(zz)[1]
# the waistband's real top edge (the shell's hem smoothing lowered it a little from the nominal line)
bmt = bmesh.new(); bmt.from_mesh(me)
tb = np.array([v.co[:] for v in bmt.verts if v.is_boundary and v.co.z > 0.95]); bmt.free()
ZOFF = float(np.median(tb[:, 2] - (1.04 + 0.02 * np.clip((tb[:, 1] + 0.05) / 0.12, 0, 1))))
def ztop(yy): return 1.04 + ZOFF + 0.02 * np.clip((np.asarray(yy) + 0.05) / 0.12, 0, 1)
zt_f = ztop(FP[:, 1])
WB = 0.038                                                         # waistband height
panel = (np.where(FP[:, 0] >= 0, 0, 1) * 2 + (FP[:, 1] > leg_axis_y(FP[:, 2])).astype(int)
         + 4 * (FP[:, 2] > zt_f - WB).astype(int))                  # 0-3 leg panels (L/R x front/back), 4-7 waistband
panel = np.where(panel >= 4, 4 + np.where(FP[:, 0] >= 0, 0, 1), panel)   # waistband: one strip per side
# pattern UVs, explicit: leg panels unroll around their leg's axis (u = arc, v = height), the waistband
# around the body; the grain runs up the leg. (Automatic unwrapping collapsed the ring-built lower legs.)
loop_v = np.array([l.vertex_index for l in me.loops]); PVl = np.array([me.vertices[i].co[:] for i in loop_v])
loop_f = np.zeros(len(me.loops), int)
for f in me.polygons: loop_f[f.loop_start:f.loop_start + f.loop_total] = f.index
lp = panel[loop_f]
side_l = np.where(lp < 4, lp // 2, lp - 4); sv = np.where(side_l == 0, 1.0, -1.0)   # panels 0,1 and 4: wearer's left (+x)
cxy = np.c_[centre(PVl[:, 2])]
th = np.arctan2(PVl[:, 1] - cxy[:, 1], (PVl[:, 0] * sv) - cxy[:, 0])
legp = lp < 4
isfront = legp & (lp % 2 == 0)                                     # panels 0 and 2: front
th = np.where(isfront & (th > np.pi / 2), th - 2 * np.pi, th); th = np.where(legp & ~isfront & (th < -np.pi / 2), th + 2 * np.pi, th)
u_leg = th * 0.085 * np.where(isfront, -1, 1)                       # lateral seam at u = 0 on both panels
thw = np.arctan2(PVl[:, 1], PVl[:, 0] * sv); u_wb = thw * 0.16
UVm = np.c_[np.where(legp, u_leg, u_wb), PVl[:, 2]]
uv_per_m = T.set_uvs(jeans, UVm, panel)
# per-vertex extras: concavity (folds read darker), from the mesh itself
PV = np.array([v.co[:] for v in me.vertices]); NV = np.array([v.normal[:] for v in me.vertices])
E = np.array([e.vertices[:] for e in me.edges]); acc = np.zeros_like(PV); cnt = np.zeros(len(PV))
np.add.at(acc, E[:, 0], PV[E[:, 1]]); np.add.at(acc, E[:, 1], PV[E[:, 0]]); np.add.at(cnt, E[:, 0], 1); np.add.at(cnt, E[:, 1], 1)
conc = ((acc / np.maximum(cnt, 1)[:, None] - PV) * NV).sum(1)       # > 0 in valleys
for _ in range(6):                                                    # smoothed: folds, not mesh facets
    a2 = np.zeros(len(PV)); np.add.at(a2, E[:, 0], conc[E[:, 1]]); np.add.at(a2, E[:, 1], conc[E[:, 0]])
    conc = 0.5 * conc + 0.5 * a2 / np.maximum(cnt, 1)
Rr = T.raster(jeans, RES, {"conc": conc}, panel=panel)
M = Rr["mask"]; P3 = Rr["P"]; N3 = Rr["N"]; pid = Rr["panel"]; mpp = Rr["mpp"]
X, Y, Z = P3[..., 0], P3[..., 1], P3[..., 2]; U = np.abs(X); FR = Y < leg_axis_y(Z)   # front half
H = np.zeros((RES, RES), np.float32)                                # height, metres
light = np.zeros((RES, RES), np.float32)                            # wash: + lighter
COP = np.zeros((RES, RES), np.float32)                              # copper thread coverage
MET = np.zeros((RES, RES), np.float32)                              # metal (button, rivets)
def g(d, s): return np.exp(-0.5 * (d / s) ** 2)
def stitch_rows(dist, rows, along, dash=0.0030, gap=0.0012, w=0.00038):
    """Dashed thread lines at the given distances (m) from a seam/edge; `along` runs along the seam (m)."""
    on = (np.mod(along, dash + gap) < dash).astype(np.float32)
    cov = np.zeros_like(dist)
    for r in rows: cov = np.maximum(cov, g(dist - r, w) * on)
    return cov
# ---- seams: distance to the panel border (metres)
# seam lines from their 3D definition (straight stitching, whatever the panel edge's face steps):
# outseam (lateral) and inseam (medial) around each leg axis, centre seams at x = 0, waistband edges
cx_t, cy_t = centre(Z)
rr_t = np.hypot(U - cx_t, Y - cy_t); th_t = np.abs(np.arctan2(Y - cy_t, U - cx_t))
crotch = 0.86
d_out = th_t * rr_t; d_in = np.where(Z < crotch, (np.pi - th_t) * rr_t, 9.0)
d_ctr = np.where(Z >= crotch - 0.02, U, 9.0)
ZTt = ztop(Y)
d_wb = np.minimum(np.abs(Z - ZTt), np.abs(Z - (ZTt - WB)))
dseam = np.where(pid >= 4, d_wb, np.minimum.reduce([d_out, d_in, d_ctr, np.abs(Z - (ZTt - WB))]))
alongv = Z / 1.0 + 0.3 * X; alongh = X + 0.2 * Z                    # mostly vertical seams; waistband horizontal
isWB = pid >= 4
seam_h = -0.0006 * g(dseam, 0.0006) + 0.0004 * g(dseam - 0.004, 0.002)   # sunk seam line, raised allowance
H += np.where(M, seam_h, 0)
COP = np.maximum(COP, np.where(~isWB & M, stitch_rows(dseam, (0.0016, 0.0072), alongv * 1.0), 0))
COP = np.maximum(COP, np.where(isWB & M, stitch_rows(dseam, (0.0022,), alongh), 0))
# hem band: stitch 1.2 cm above the edge (the turned-up band is the lowest 2 cm of each leg panel)
hemz = 0.045 + 0.035 * np.clip(-(Y - leg_axis_y(Z)) / 0.07, 0, 1) ** 1.5
COP = np.maximum(COP, np.where(M & ~isWB & (Z < 0.2), stitch_rows(np.abs(Z - (hemz + 0.012)), (0.0,), X * 0.7 + Y * 0.7), 0))
# ---- front chart (|x|, z): pockets, coin pocket, fly
ZT = ztop(Y)
def curve_d(Qx, Qz, pts):
    pts = np.array(pts); best = np.full(Qx.shape, 9.0, np.float32); frac = np.zeros(Qx.shape, np.float32)
    for i in range(len(pts) - 1):
        a0, a1 = pts[i], pts[i + 1]; d = a1 - a0; l2 = d @ d
        t = np.clip(((Qx - a0[0]) * d[0] + (Qz - a0[1]) * d[1]) / l2, 0, 1)
        dd = np.hypot(Qx - (a0[0] + t * d[0]), Qz - (a0[1] + t * d[1])); m_ = dd < best; best[m_] = dd[m_]; frac[m_] = (i + t[m_]) / (len(pts) - 1)
    return best, frac
fm = M & FR & ~isWB & (Z > 0.80)
pk, pkf = curve_d(U, ZT - Z, [(0.058, WB), (0.072, WB + 0.035), (0.095, WB + 0.062), (0.135, WB + 0.075), (0.165, WB + 0.078)])
H += np.where(fm, -0.0012 * g(pk, 0.0010) + 0.0007 * g(pk - 0.004, 0.003), 0)          # the pocket mouth
COP = np.maximum(COP, np.where(fm, stitch_rows(pk, (0.0025, 0.0085), pkf * 0.25), 0))
light += np.where(fm, 0.35 * g(pk - 0.003, 0.003), 0)                                    # worn pocket edge
# coin pocket (wearer's right = -x), and rivets at the pocket corners
cm = M & FR & (X < 0) & ~isWB
cx0, cx1, cz0, cz1 = 0.098, 0.135, ZT - WB - 0.004, ZT - WB - 0.048
inside_c = (U > cx0) & (U < cx1) & (Z < cz0) & (Z > cz1)
spanx = (U > cx0 - 0.002) & (U < cx1 + 0.002); spanz = (Z < cz0 + 0.002) & (Z > cz1 - 0.002)
dcp = np.minimum.reduce([np.where(spanz, np.abs(U - cx0), 1.0), np.where(spanz, np.abs(U - cx1), 1.0), np.where(spanx, np.abs(Z - cz1), 1.0)])
H += np.where(cm, 0.0005 * inside_c - 0.0005 * g(dcp, 0.0007), 0)
COP = np.maximum(COP, np.where(cm, stitch_rows(dcp, (0.0018,), U * 0.5 + Z), 0))
def rivet(cx, cz, side_sign):
    d = np.hypot(U - cx, (ZT - Z) - cz); mk = M & FR & ((X * side_sign) > 0)
    return np.where(mk, d, 1.0)
for sgn in (1, -1):
    for cx, cz in ((0.060, WB + 0.004), (0.163, WB + 0.077)):
        d = rivet(cx, cz, sgn); MET = np.maximum(MET, (d < 0.0028).astype(np.float32)); H += 0.0011 * np.clip(1 - d / 0.003, 0, 1) ** 0.5 * (d < 0.003)
# fly: centre seam and the J-stitch on the wearer's left (+x)
flm = M & FR & (Z > 0.86) & ~isWB
dj, djf = curve_d(X, ZT - Z, [(0.034, WB), (0.034, WB + 0.10), (0.018, WB + 0.122), (0.0, WB + 0.127)])
COP = np.maximum(COP, np.where(flm, stitch_rows(dj, (0.0, 0.006), djf * 0.2), 0))
H += np.where(flm, -0.0008 * g(dj, 0.0009) + 0.0006 * ((X > 0) & (X < 0.034) & (Z > ZT - WB - 0.10)) * (1 - g(dj, 0.002)), 0)
H += np.where(M & (Z > 0.86) & ~isWB, -0.0010 * g(np.abs(X), 0.0012), 0)               # centre seams, front and back
# ---- back: yoke and patch pockets
bm_ = M & ~FR & ~isWB & (Z > 0.75)
dy_, dyf = curve_d(U, Z, [(0.0, ZT.mean() - WB - 0.075), (0.165, ZT.mean() - WB - 0.035)])
COP = np.maximum(COP, np.where(bm_, stitch_rows(dy_, (0.0020, 0.0080), dyf * 0.17), 0))
H += np.where(bm_, -0.0008 * g(dy_, 0.0009), 0)
pp = [(0.038, 0.900), (0.128, 0.912), (0.124, 0.800), (0.082, 0.778), (0.042, 0.792), (0.038, 0.900)]   # pentagon (|x|, z)
dpp, dppf = curve_d(U, Z, pp)
inside_p = np.zeros(U.shape, bool)
for (ax_, az_), (bx_, bz_) in zip(pp[:-1], pp[1:]):                 # even-odd rule
    cr = ((az_ > Z) != (bz_ > Z)) & (U < (bx_ - ax_) * (Z - az_) / (bz_ - az_ + 1e-12) + ax_); inside_p ^= cr
H += np.where(bm_, 0.0009 * inside_p * (1 - g(dpp, 0.002)) - 0.0006 * g(dpp, 0.0008), 0)
COP = np.maximum(COP, np.where(bm_, stitch_rows(dpp, (0.0020, 0.0075), dppf * 0.35), 0))
# ---- waistband: button (metal), belt loops
dbut = np.where(M & FR, np.hypot(X, Z - (ZT - WB / 2)), 1.0)
MET = np.maximum(MET, (dbut < 0.0085).astype(np.float32))
H += np.where(dbut < 0.0095, 0.0025 * np.sqrt(np.clip(1 - (dbut / 0.0095) ** 2, 0, 1)) - 0.0006 * g(dbut - 0.006, 0.0005), 0)
ang_b = np.degrees(np.arctan2(Y, X))
for la in (-125, -55, 55, 125, 90):                                 # five loops around the waist (degrees; 90 = centre back)
    dl = np.abs(((ang_b - la + 180) % 360) - 180) * math.pi / 180 * 0.16      # metres around the waist
    lm = M & (Z > ZT - WB - 0.012) & (dl < 0.006)
    H += np.where(lm, 0.0018 * (1 - g(dl - 0.006, 0.0008)), 0)
    COP = np.maximum(COP, np.where(lm, stitch_rows(np.abs(dl - 0.0045), (0.0,), Z), 0))
# ---- denim: twill, mottling and the marbled wash, fades, whiskers, honeycombs
nz = T.value_noise(P3, 0.06, seed=3, octaves=4)
crack = T.voronoi_crackle(P3, 0.020, seed=11); crack2 = T.voronoi_crackle(P3 * 1.7 + 0.31, 0.020, seed=12)
marble = (np.clip(1 - crack / 0.0012, 0, 1) * 0.6 + np.clip(1 - crack2 / 0.0009, 0, 1) * 0.4) * (0.5 + 0.5 * nz)
fade = (0.55 * g(Z - 0.70, 0.11) * FR + 0.45 * g(Z - 0.50, 0.05) * FR + 0.35 * g(Z - 0.90, 0.05) * ~FR
        + 0.25 * g(Z - 0.30, 0.10) * FR) * (0.7 + 0.6 * nz)
sidefade = np.clip(1 - np.abs(np.abs(np.arctan2(Y - leg_axis_y(Z), U - 0.08)) - 1.57) / 1.2, 0, 1)   # centre of the panel lighter
whisk = np.zeros((RES, RES), np.float32)
rngw = np.random.default_rng(5)
for k in range(5):                                                   # hip whiskers, front
    z0 = 0.86 - 0.012 * k + rngw.uniform(-0.003, 0.003); tilt = 0.10 + 0.05 * k
    dz_ = Z - (z0 - tilt * (U - 0.05)); seg = np.clip(1 - np.abs(U - 0.085) / 0.05, 0, 1)
    whisk += 0.6 * g(dz_, 0.0018) * seg
for k in range(4):                                                   # honeycombs behind the knee
    z0 = 0.545 - 0.012 * k; whisk += 0.4 * g(Z - z0 - 0.02 * np.sin(U * 40 + k), 0.0016) * np.clip(1 - np.abs(U - 0.17) / 0.04, 0, 1) * ~FR
light += (fade * (0.6 + 0.4 * sidefade) + 0.5 * whisk * FR + 0.35 * whisk * ~FR) * M
H += np.where(M, -0.0004 * whisk, 0)
cv = Rr["conc"]; crease = np.clip(cv / 0.0015, -1, 1)
light += -0.35 * np.clip(crease, 0, 1) + 0.15 * np.clip(-crease, 0, 1)       # valleys darker, crests lighter
light = np.where(isWB, light * 0.4, light)
light = light + (marble * (0.25 + 0.5 * np.clip(light, 0, 1)) * 0.5)
light += 0.12 * (nz - 0.5)
# ---- colour (sRGB), roughness, metal
base = np.array([0.150, 0.153, 0.170]); lite = np.array([0.36, 0.365, 0.385])
k_ = np.clip(light, -0.6, 1.2)[..., None]
col = np.where(k_ > 0, base + (lite - base) * k_, base * (1 + 0.6 * k_))
COP *= 0.85
col = col * (1 - COP[..., None]) + np.array([0.50, 0.33, 0.19]) * COP[..., None]
col = col * (1 - MET[..., None]) + np.array([0.70, 0.71, 0.72]) * MET[..., None]
col = np.where((Z < 0.2)[..., None] & (pid < 4)[..., None] & (Z < hemz + 0.002)[..., None], col * 0.8, col)
rough = np.clip(0.88 - 0.06 * np.clip(light, 0, 1) - 0.6 * MET, 0.2, 1.0)
nrm = T.height_to_normal(H, mpp, M)
os.makedirs(OUTDIR, exist_ok=True)
paths = {k: os.path.join(OUTDIR, f"mc_jeans_{k}.png") for k in ("basecolor", "normal", "orm")}
T.save_png(paths["basecolor"], col, M)
T.save_png(paths["normal"], nrm * 0.5 + 0.5, M)
T.save_png(paths["orm"], np.dstack([np.ones_like(rough), rough, MET]), M)   # glTF: G roughness, B metallic
# ---- material
mat = bpy.data.materials.new("MC_Jeans"); mat.use_nodes = True; nt = mat.node_tree; bs = nt.nodes["Principled BSDF"]
def img(path, nonc):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color" if nonc else "sRGB"; im.pack(); n = nt.nodes.new("ShaderNodeTexImage"); n.image = im; return n
tc = img(paths["basecolor"], False); tn = img(paths["normal"], True); to = img(paths["orm"], True)
nm = nt.nodes.new("ShaderNodeNormalMap"); sp = nt.nodes.new("ShaderNodeSeparateColor")
nt.links.new(tc.outputs["Color"], bs.inputs["Base Color"]); nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"]); nt.links.new(to.outputs["Color"], sp.inputs["Color"])
nt.links.new(sp.outputs["Green"], bs.inputs["Roughness"]); nt.links.new(sp.outputs["Blue"], bs.inputs["Metallic"])
jeans.data.materials.clear(); jeans.data.materials.append(mat)
unweighted = G.weights_from_body(jeans, body, rig, source_mask=(z > 0.13),
                                 remap=jeans_remap)
rig.data.pose_position = "POSE"; bpy.ops.wm.save_as_mainfile(filepath=a[1])
stat.update({"panels": int(len(np.unique(panel))), "texel_coverage": round(float(M.mean()), 3),
             "mm_per_texel": round(float(np.median(mpp[M]) * 1000), 3), "unweighted": unweighted, "maps": paths})
print("JEANS", json.dumps(stat))
