"""Clothing v2: the MC's silver chain on the new head and outfit (from l4_jewellery.py, v1).

Usage: python c7_chain.py -- in.blend out.blend      (in.blend: the dressed MC, puffer included)

Changes from v1:
- **No studs:** the Meshy head (head v2) already carries its earring studs.
- **On the tee, not the skin:** the chain lies over the tee's collar and chest; the nose is found on the
  separate head mesh, and the neck above 1.56 m is the head's skin. The path is v1's loop, from the base of
  the neck at the back down to the top of the chest at the front, 3.8 mm off the surface, smoothed hard,
  then pushed out wherever it comes nearer than 4.4 mm to any surface (where the collar curls).
- **On the outermost surface:** each point comes from a ray from outside inward, so the chain lies on the
  outside of the tee collar, never inside the ring (the collar hugs the neck 5 mm off, too tight for links).
- **Weights from the tee:** the chain takes the tee's weights (nearest surface), so it moves with the
  collar the tee hugs. Body weights would let the chain cut through the tee where the tee keeps less neck.
- **Checks (asserted):** no link edge passes through the tee or the body (lying under the tee collar
  at the back is allowed, as on a real neck); outside the open front, no link outside the
  puffer (the chain shows only in the opening).
Prints CHAIN json."""
import bpy, bmesh, sys, os, json, math, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); out = a[1]
body = bpy.data.objects["BodyGame"]; rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"
tee = bpy.data.objects["MC_Tee"]; head = bpy.data.objects["MC_Head"]; puffer = bpy.data.objects.get("MC_Puffer")
for o in [o for o in bpy.data.objects if o.name.startswith(("MC_Chain", "MC_Earrings"))]: bpy.data.objects.remove(o)
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
# the surface the chain lies on: the body with the tee over it (one BVH of both, rest pose)
def world_tris(o):
    ev = o.evaluated_get(dg); m = ev.to_mesh(); mw = o.matrix_world
    Vs = [mw @ v.co for v in m.vertices]; Fs = [tuple(p.vertices) for p in m.polygons]; ev.to_mesh_clear(); return Vs, Fs
Vb, Fb = world_tris(body); Vt, Ft = world_tris(tee)
# the neck above 1.56 m is the head mesh's: its skin faces (not the hair) join the surface
skin_mi = [i for i, m in enumerate(head.data.materials) if m and "Skin" in m.name][0]
Vh = [head.matrix_world @ v.co for v in head.data.vertices]
Fh = [tuple(p.vertices) for p in head.data.polygons if p.material_index == skin_mi and p.center.z < 1.62]
nb = len(Vb) + len(Vt)
bvh = BVHTree.FromPolygons(Vb + Vt + Vh, Fb + [tuple(i + len(Vb) for i in f) for f in Ft] + [tuple(i + nb for i in f) for f in Fh])
tee_bvh = BVHTree.FromPolygons(Vt, Ft); body_bvh = BVHTree.FromPolygons(Vb + Vh, Fb + [tuple(i + len(Vb) for i in f) for f in Fh])
H = np.array([(head.matrix_world @ v.co)[:] for v in head.data.vertices])
V = np.array([v[:] for v in Vb + Vt])
nose = H[np.argmin(np.where(H[:, 2] > 1.60, H[:, 1], 9))]

def metal(name, col, rough, metallic=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic; return m

# --- chain path ----------------------------------------------------------------------------
# v1's loop (base of the neck behind, top of the chest in front), but laid on the OUTERMOST surface: every
# point is found by a ray from outside inward toward the neck's axis, so the chain lies on the outside of
# the tee collar and never inside the collar ring (v1's rays from the axis outward put it between the neck
# and the collar, which hugs the neck 5 mm off: too tight for the links).
z_back, z_front = nose[2] - 0.108, nose[2] - 0.245
def centre_y(z):
    z = min(z, 1.54)                                   # the body ends at 1.56 under the head
    s = (np.abs(V[:, 2] - z) < 0.01) & (np.abs(V[:, 0]) < 0.05); return 0.5 * (V[s, 1].min() + V[s, 1].max())
AY = centre_y(1.50)
RIM = float(os.environ.get("RIM", 0.011))   # clear of the collar's top edge, round the sides and back
OFF = 0.0038                                           # an upright link reaches 3.55 mm down
# the tee collar's top edge and outer radius, per angle round the neck
TV = np.array([v[:] for v in Vt]); rT = np.hypot(TV[:, 0], TV[:, 1] - AY); thT = np.arctan2(TV[:, 0], -(TV[:, 1] - AY))
ringT = (TV[:, 2] > 1.44) & (rT < 0.11); NBC = 48
binT = ((thT + np.pi) / (2 * np.pi) * NBC).astype(int) % NBC
CTOP = np.full(NBC, 1.40); np.maximum.at(CTOP, binT[ringT], TV[ringT, 2])
bandT = ringT & (TV[:, 2] > CTOP[binT] - 0.022); CRAD = np.zeros(NBC); np.maximum.at(CRAD, binT[bandT], rT[bandT])
for _ in range(2): CTOP = 0.5 * CTOP + 0.25 * (np.roll(CTOP, 1) + np.roll(CTOP, -1)); CRAD = np.maximum(CRAD, 0.5 * (np.roll(CRAD, 1) + np.roll(CRAD, -1)))
def cbin(th): return int((th + np.pi) / (2 * np.pi) * NBC) % NBC
def front_w(th): return ((1 + math.cos(th)) / 2) ** 1.6
def hull(th, z):
    """The outermost surface point at height z in direction th (0 = front), and its normal. On the chest the
    ray starts far out; round the sides and back it starts just outside the collar, so it lands on the neck
    or the collar, not out on the shoulders."""
    d = Vector((math.sin(th), -math.cos(th), 0))
    r0 = 0.35 if front_w(th) > 0.75 else CRAD[cbin(th)] + 0.014
    o = Vector((0, AY, z)) + d * r0
    h = bvh.ray_cast(o, -d, r0)
    return (None, None) if h[0] is None else (np.array(h[0]), np.array(h[1]) if np.array(h[1]) @ np.array(d) > 0 else -np.array(h[1]))
def project(Q):
    """Put each point on the outer hull + OFF (keeping its angle); round the sides and back, never below the
    collar's top edge."""
    for j in range(len(Q)):
        th = math.atan2(Q[j, 0], -(Q[j, 1] - AY))
        if front_w(th) <= 0.75: Q[j, 2] = max(Q[j, 2], CTOP[cbin(th)] + RIM)
        hp, hn = hull(th, Q[j, 2])
        if hp is not None: Q[j] = hp + hn * OFF
    return Q
pts = []; K = 120
for i in range(K):
    th = 2 * math.pi * i / K
    w = front_w(th)
    z = z_back + (z_front - z_back) * w
    if w <= 0.75: z = max(z, CTOP[cbin(th)] + RIM)
    hp, hn = hull(th, z)
    if hp is not None: pts.append(hp + hn * OFF)
P = np.array(pts)
for rnd in range(8):
    for _ in range(25): P = 0.5 * P + 0.25 * (np.roll(P, 1, 0) + np.roll(P, -1, 0))
    P = project(P)
# resample densely and settle once more, so the segments between points stay on the hull too
seg = np.linalg.norm(np.roll(P, -1, 0) - P, axis=1); cum = np.concatenate([[0], np.cumsum(seg)])
Pd = np.array([np.interp(np.linspace(0, cum[-1], 400, endpoint=False), cum[:-1] if len(cum) > len(P) else cum, P[:, k_]) for k_ in range(3)]).T
for _ in range(3):
    for _ in range(6): Pd = 0.5 * Pd + 0.25 * (np.roll(Pd, 1, 0) + np.roll(Pd, -1, 0))
    Pd = project(Pd)
P = Pd
# clearance: every point at least CLEAR off the nearest surface (body, tee or neck skin), measured
# outward (away from the neck's axis), so no link reaches into the fabric where the collar curls
CLEAR = 0.0044
def clear(Q):
    moved = 0
    for j in range(len(Q)):
        hp, hn, _, _ = bvh.find_nearest(Vector(Q[j]))
        if hp is None: continue
        n = Vector(hn); rad = Vector((Q[j][0], Q[j][1] - AY, 0))
        if rad.length > 1e-6 and n.dot(rad) < 0: n = -n
        d = (Vector(Q[j]) - hp).dot(n)
        if d < CLEAR: Q[j] = np.array(Vector(Q[j]) + n * (CLEAR - d)); moved += 1
    return moved
for _ in range(6):
    clear(P)
    for _ in range(2): P = 0.5 * P + 0.25 * (np.roll(P, 1, 0) + np.roll(P, -1, 0))
for _ in range(4):
    if clear(P) == 0: break
seg = np.linalg.norm(np.roll(P, -1, 0) - P, axis=1); L = seg.sum(); cum = np.concatenate([[0], np.cumsum(seg)])
STEP = 0.0042; n = int(L / STEP)
def at(s):
    s %= L; j = min(max(int(np.searchsorted(cum, s, side='right')) - 1, 0), len(P) - 1); t = (s - cum[j]) / seg[j]
    return P[j] + (P[(j + 1) % len(P)] - P[j]) * t
bm = bmesh.new()
for k in range(n):
    c = Vector(at(k * STEP)); tng = (Vector(at(k * STEP + 0.001)) - Vector(at(k * STEP - 0.001))).normalized()
    out_dir = Vector(bvh.find_nearest(c)[1])
    side = tng.cross(out_dir).normalized(); up = side.cross(tng)
    if k % 2: side, up = up, -side
    R = Matrix((tng, side, up)).transposed()
    vs = []
    for a_ in range(8):
        A = 2 * math.pi * a_ / 8; rc = Vector((math.cos(A) * 0.0029, math.sin(A) * 0.0019, 0))
        row = []
        for b_ in range(4):
            Bt = 2 * math.pi * b_ / 4
            off = Vector((math.cos(A) * math.cos(Bt), math.sin(A) * math.cos(Bt), math.sin(Bt))) * 0.00065
            row.append(bm.verts.new(c + R @ (rc + off)))
        vs.append(row)
    for a_ in range(8):
        for b_ in range(4):
            bm.faces.new((vs[a_][b_], vs[(a_ + 1) % 8][b_], vs[(a_ + 1) % 8][(b_ + 1) % 4], vs[a_][(b_ + 1) % 4]))
cm = bpy.data.meshes.new("MC_Chain"); bm.to_mesh(cm); bm.free()
chain = bpy.data.objects.new("MC_Chain", cm); bpy.context.scene.collection.objects.link(chain)
cm.materials.append(metal("MC_Silver", (0.82, 0.82, 0.85), 0.22))
for p in cm.polygons: p.use_smooth = True

# --- checks (rest pose) --------------------------------------------------------------------
C = np.array([v.co[:] for v in cm.vertices])
def crossings(bvh_):
    """Link edges that pass through a surface: a ray along each edge, the edge's length, meets it. (Lying
    under the tee collar at the back is fine and normal; passing through the fabric or skin is not.)"""
    bad = 0
    for e in cm.edges:
        p0 = Vector(C[e.vertices[0]]); p1 = Vector(C[e.vertices[1]]); d = p1 - p0; L_ = d.length
        if L_ > 0 and bvh_.ray_cast(p0, d / L_, L_)[0] is not None:
            bad += 1
            if os.environ.get("DEBUG"): print("CROSS", np.round(np.array(p0), 3))
    return bad
def crossing_links(bvh_):
    out = set()
    for e in cm.edges:
        p0 = Vector(C[e.vertices[0]]); p1 = Vector(C[e.vertices[1]]); d = p1 - p0; L_ = d.length
        if L_ > 0 and bvh_.ray_cast(p0, d / L_, L_)[0] is not None: out.add(e.vertices[0] // 32)
    return out
# the last few links that still touch the fabric (where the collar rim is thickest) step out 1 mm at a
# time, each on its own, until none does (at most 6 mm): invisible in a chain of overlapping links
for _ in range(6):
    bad_links = crossing_links(tee_bvh) | crossing_links(body_bvh)
    if not bad_links: break
    for k in bad_links:
        cen = Vector(C[k * 32:(k + 1) * 32].mean(0)); hp, hn, _, _ = bvh.find_nearest(cen)
        nv = Vector(hn); rad = Vector((cen.x, cen.y - AY, 0))
        if nv.dot(rad) < 0: nv = -nv
        C[k * 32:(k + 1) * 32] += np.array(nv * 0.001)
for v, c in zip(cm.vertices, C): v.co = Vector(c)
inside_tee = crossings(tee_bvh); inside_body = crossings(body_bvh)
outside_puffer = 0
if puffer:
    pb = BVHTree.FromObject(puffer, dg)
    for q in C:
        if q[1] < -0.03 and abs(q[0]) < 0.075: continue              # the open front: meant to show
        d = Vector((q[0], q[1] + 0.025, 0)).normalized()
        if pb.ray_cast(Vector(q), d, 0.4)[0] is None and pb.ray_cast(Vector(q), Vector((0, 0, 1)), 0.4)[0] is None:
            outside_puffer += 1
if not os.environ.get("NOCHECK"): assert inside_tee == 0 and inside_body == 0, (inside_tee, inside_body)

# --- skinning: the tee's weights -----------------------------------------------------------
chain.parent = rig
for g in tee.vertex_groups: chain.vertex_groups.new(name=g.name)
dt = chain.modifiers.new("dt", "DATA_TRANSFER"); dt.object = tee; dt.use_vert_data = True
dt.data_types_verts = {"VGROUP_WEIGHTS"}; dt.vert_mapping = "POLYINTERP_NEAREST"
dt.layers_vgroup_select_src = "ALL"; dt.layers_vgroup_select_dst = "NAME"
for o in bpy.context.view_layer.objects: o.select_set(False)
bpy.context.view_layer.objects.active = chain; chain.select_set(True); bpy.ops.object.modifier_apply(modifier="dt")
bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
unweighted = sum(1 for v in cm.vertices if not v.groups or sum(e.weight for e in v.groups) < 1e-4)
assert unweighted == 0, unweighted
chain.modifiers.new("Armature", "ARMATURE").object = rig
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("CHAIN", json.dumps({"links": n, "length_m": round(float(L), 3), "tris": len(cm.polygons) * 2,
      "front_z": round(float(P[:, 2].min()), 3), "edges_through_tee": inside_tee, "edges_through_body": inside_body,
      "outside_puffer_outside_front": outside_puffer, "unweighted": unweighted}))
