"""Likeness step 5c: the hoodie's hood, down, lying on the MC's upper back.

Usage: python l5c_hood.py -- in.blend out.blend full_body.blend

The outfit body has holes under the clothes, so the region and weights come from the full body
in full_body.blend (the jewellery step). The hood sits on the hoodie's surface, not the skin.

Like the other garments, it is derived from the body surface:
- **Region:** the upper back from the collar down to a rounded edge (lowest at the spine, rising
  toward the shoulders).
- **Shape:** pushed out more toward the neck, where the folded fabric gathers (12 mm at the edge
  up to 45 mm at the collar), then smoothed and kept off the skin.
- **Finish:** the hoodie's fleece colour and the body's weights. Prints HOOD json."""
import bpy, bmesh, sys, json, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); out = a[1]
body = bpy.data.objects["BodyGame"]; rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"
bpy.context.view_layer.update()
with bpy.data.libraries.load(a[2]) as (sf, df): df.objects = ["BodyGame"]
full = df.objects[0]; full.name = "BodyFull"; bpy.context.scene.collection.objects.link(full)
full.parent = rig; full.matrix_world = body.matrix_world
hoodie = bpy.data.objects["MC_Hoodie"]
bpy.context.view_layer.update()
me = full.data
V = np.array([v.co[:] for v in me.vertices]); N = np.array([v.normal[:] for v in me.vertices])
dg = bpy.context.evaluated_depsgraph_get(); bvh = BVHTree.FromObject(hoodie, dg)   # sits on the hoodie
bvh_b = BVHTree.FromObject(full, dg)
def on_hoodie(p):
    """Nearest hoodie point with its normal facing away from the body (the hoodie is solidified,
    so its inner wall faces inward; the outer wall is 3 mm further out)."""
    loc, n_, _, _ = bvh.find_nearest(p); nb = bvh_b.find_nearest(loc)[1]
    if n_.dot(nb) < 0: n_ = -n_; loc = loc + n_ * 0.003
    return loc, n_
x, y, z = V[:, 0], V[:, 1], V[:, 2]
z_top = 1.555; z_bot = 1.33 + 2.0 * x ** 2
reg = (y > -0.035) & (np.abs(x) < 0.17) & (z > z_bot) & (z < z_top + 0.01)
bm0 = bmesh.new(); bm0.from_mesh(me); bm0.verts.ensure_lookup_table()
bm = bmesh.new(); vmap = {}
for f in bm0.faces:
    if all(reg[v.index] for v in f.verts):
        vs = []
        for v in f.verts:
            if v.index not in vmap: vmap[v.index] = bm.verts.new(v.co)
            vs.append(vmap[v.index])
        try: bm.faces.new(vs)
        except ValueError: pass
bm.verts.index_update(); bm.verts.ensure_lookup_table()
src = np.array(list(vmap.keys()))
w = np.clip((z[src] - z_bot[src]) / (z_top - z_bot[src]), 0, 1) ** 0.7
dmin = 0.004
P = np.empty((len(src), 3))
for k_, i in enumerate(src):               # start on the hoodie's surface, gather toward the neck
    loc, n_ = on_hoodie(Vector(V[i])); P[k_] = np.array(loc + n_ * (dmin + 0.033 * w[k_]))
nbr = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]
bnd = np.array([v.is_boundary for v in bm.verts])
bnbr = [[e.other_vert(v).index for e in v.link_edges if e.is_boundary] for v in bm.verts]
for it in range(30):
    Pn = P.copy()
    for i in np.nonzero(bnd)[0]:
        if len(bnbr[i]) == 2: Pn[i] = 0.5 * P[i] + 0.25 * (P[bnbr[i][0]] + P[bnbr[i][1]])
    P = Pn
for it in range(12):
    Pn = P.copy()
    for i in range(len(P)):
        if nbr[i] and not bnd[i]: Pn[i] = 0.5 * P[i] + 0.5 * P[nbr[i]].mean(0)
    P = Pn
    for i in range(len(P)):
        loc, n_ = on_hoodie(Vector(P[i]))
        if (Vector(P[i]) - loc).dot(n_) < dmin: P[i] = np.array(loc + n_ * dmin)
for v, p in zip(bm.verts, P): v.co = Vector(p)
hm = bpy.data.meshes.new("MC_Hood"); bm.to_mesh(hm); bm.free()
hood = bpy.data.objects.new("MC_Hood", hm); bpy.context.scene.collection.objects.link(hood)
for p in hm.polygons: p.use_smooth = True
hm.materials.append(bpy.data.materials["MC_Hoodie"])
# the hoodie material reads vertex colour "Col": give the hood the same fleece black
ca = hm.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
ca.data.foreach_set("color", np.tile([0.025, 0.025, 0.028, 1.0], len(hm.loops)).astype(np.float32))
bpy.context.view_layer.objects.active = hood
for o in bpy.context.selected_objects: o.select_set(False)
hood.select_set(True)
so = hood.modifiers.new("thick", "SOLIDIFY"); so.thickness = 0.003; so.offset = -1; bpy.ops.object.modifier_apply(modifier="thick")
hood.parent = rig
for g in full.vertex_groups: hood.vertex_groups.new(name=g.name)
dt = hood.modifiers.new("dt", "DATA_TRANSFER"); dt.object = full; dt.use_vert_data = True
dt.data_types_verts = {"VGROUP_WEIGHTS"}; dt.vert_mapping = "POLYINTERP_NEAREST"
dt.layers_vgroup_select_src = "ALL"; dt.layers_vgroup_select_dst = "NAME"
bpy.ops.object.modifier_apply(modifier="dt")
bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
hood.modifiers.new("Armature", "ARMATURE").object = rig
bpy.data.objects.remove(full)
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("HOOD", json.dumps({"verts": len(hm.vertices), "tris": sum(len(p.vertices) - 2 for p in hm.polygons)}))
