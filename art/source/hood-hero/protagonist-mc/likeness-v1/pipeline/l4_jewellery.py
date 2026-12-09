"""Likeness step 4: the MC's everyday jewellery, a stud in each ear and a simple silver chain.

Usage: python l4_jewellery.py -- in.blend out.blend

- **Studs:** one at each earlobe, found as the lowest point of the outermost 12 mm of the head at
  ear height. Small glossy stones skinned 100% to `head`.
- **Chain:** a loop of real interlocking links (alternating 90°), laid on the skin:
  - It runs from the base of the neck at the back down to the top of the chest at the front, as in
    the references.
  - Each point is found by a ray from the neck's centre line out to the skin, plus 3 mm.
  - Weights come from the nearest body surface, so it moves with the neck, chest and shoulders.
Prints JEWEL json."""
import bpy, bmesh, sys, json, math, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); out = a[1]
body = bpy.data.objects["BodyGame"]; rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get(); bvh = BVHTree.FromObject(body, dg)
V = np.array([v.co[:] for v in body.data.vertices]); N = np.array([v.normal[:] for v in body.data.vertices])
nose = V[np.argmin(np.where(V[:, 2] > 1.55, V[:, 1], 9))]

def metal(name, col, rough, metallic=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic; return m

# --- studs ---------------------------------------------------------------------------------
band = (V[:, 2] > nose[2] - 0.045) & (V[:, 2] < nose[2] + 0.04)
studs = []
for side in (1, -1):
    sv = band & (V[:, 0] * side > 0)
    xs = V[sv, 0] * side; lim = xs.max() - 0.012
    ear = np.nonzero(sv & (V[:, 0] * side > lim))[0]
    lobe = ear[np.argmin(V[ear, 2])]
    hit = bvh.find_nearest(Vector(V[lobe]) + Vector((0, 0, 0.004)))
    pos = Vector(hit[0]) + hit[1] * 0.0012
    studs.append((pos, hit[1]))
bm = bmesh.new()
for pos, nrm in studs:
    r = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.0022)
    for v in r["verts"]: v.co = v.co + pos
em = bpy.data.meshes.new("MC_Earrings"); bm.to_mesh(em); bm.free()
ear_o = bpy.data.objects.new("MC_Earrings", em); bpy.context.scene.collection.objects.link(ear_o)
em.materials.append(metal("MC_Stone", (0.95, 0.96, 1.0), 0.04))
for p in em.polygons: p.use_smooth = False

# --- chain path ----------------------------------------------------------------------------
z_back, z_front = nose[2] - 0.155, nose[2] - 0.225
def centre_y(z):
    s = (np.abs(V[:, 2] - z) < 0.01) & (np.abs(V[:, 0]) < 0.05); return 0.5 * (V[s, 1].min() + V[s, 1].max())
pts = []
K = 96
z_neck = nose[2] - 0.11  # mid-neck: below this the trapezius flares out
def neck_r(th):        # the neck's radius at mid-neck, in direction th
    o = Vector((0, centre_y(z_neck), z_neck)); d = Vector((math.sin(th), -math.cos(th), 0))
    h = bvh.ray_cast(o, d, 0.3); return (h[0] - o).length if h[0] else 0.06
for i in range(K):
    th = 2 * math.pi * i / K
    w = ((1 + math.cos(th)) / 2) ** 1.6
    z = z_back + (z_front - z_back) * w
    o = Vector((0, centre_y(z), z)); d = Vector((math.sin(th), -math.cos(th), 0))
    hit = bvh.ray_cast(o, d, 0.4)
    rmax = neck_r(th) * 1.3
    if w < 0.7 and (hit[0] is None or (Vector(hit[0]) - o).length > rmax):
        # the sides and back: lie on top of the trapezius close to the neck, not out at the shoulder
        top = Vector((0, centre_y(z_neck), 0)) + d * rmax; top.z = z_back + 0.05
        hit = bvh.ray_cast(top, Vector((0, 0, -1)), 0.3)
    if hit[0] is None: continue
    pts.append(Vector(hit[0]) + hit[1] * 0.003)
# smooth and resample to even link spacing
P = np.array([p[:] for p in pts])
# a chain hangs in a smooth curve: smooth hard, then push any point that sank into the body back
# out to 3 mm above the skin (repeat so the two settle together)
for rnd in range(6):
    for _ in range(25): P = 0.5 * P + 0.25 * (np.roll(P, 1, 0) + np.roll(P, -1, 0))
    for j in range(len(P)):
        loc, nrm, _, dist = bvh.find_nearest(Vector(P[j]))
        if (Vector(P[j]) - loc).dot(nrm) < 0.003: P[j] = np.array(loc + nrm * 0.003)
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
    # torus by hand: 8 around the ring, 4 around the wire, stretched along the chain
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

# --- skinning ------------------------------------------------------------------------------
ear_o.parent = rig; vg = ear_o.vertex_groups.new(name="head"); vg.add(range(len(em.vertices)), 1.0, "REPLACE")
ear_o.modifiers.new("Armature", "ARMATURE").object = rig
chain.parent = rig
for g in body.vertex_groups: chain.vertex_groups.new(name=g.name)
dt = chain.modifiers.new("dt", "DATA_TRANSFER"); dt.object = body; dt.use_vert_data = True
dt.data_types_verts = {"VGROUP_WEIGHTS"}; dt.vert_mapping = "POLYINTERP_NEAREST"
dt.layers_vgroup_select_src = "ALL"; dt.layers_vgroup_select_dst = "NAME"
bpy.context.view_layer.objects.active = chain; bpy.ops.object.modifier_apply(modifier="dt")
# at most 4 influences, normalised
bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
chain.modifiers.new("Armature", "ARMATURE").object = rig
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("JEWEL", json.dumps({"studs": [[round(x, 4) for x in s[0]] for s in studs], "chain_links": n, "chain_length_m": round(float(L), 3),
      "chain_tris": len(cm.polygons) * 2, "stud_tris": len(em.polygons)}))
