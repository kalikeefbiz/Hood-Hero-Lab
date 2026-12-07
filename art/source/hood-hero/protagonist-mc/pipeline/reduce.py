# Step 2: game weight. Merge split seam vertices, decimate with the face and hands protected,
# scale to height, ground the feet, fix fabric roughness, export a textured GLB for rigging.
import bpy, sys, bmesh, numpy as np
src, out, height, target = sys.argv[1], sys.argv[2], float(sys.argv[3]), int(sys.argv[4])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src, merge_vertices=True)
ob = [o for o in bpy.data.objects if o.type == 'MESH'][0]
ob.name = 'Body'
bpy.context.view_layer.objects.active = ob; ob.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = ob.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
zmin, zmax = co[:, 2].min(), co[:, 2].max(); h = zmax - zmin
print('verts after merge', len(me.vertices), 'height', round(h, 3))
# Protection weights: head 1.0, hands 0.8, feet 0.4, rest 0.
rel = (co[:, 2] - zmin) / h
w = np.zeros(len(co))
w[rel > 0.83] = float(sys.argv[6]) if len(sys.argv) > 6 else 0.7
xs = np.abs(co[:, 0]); half = xs.max()
w[(xs > half * 0.72) & (rel > 0.45) & (rel < 0.65)] = 0.5
w[rel < 0.06] = np.maximum(w[rel < 0.06], 0.3)
vg = ob.vertex_groups.new(name='protect')
for val in sorted(set(w.tolist()) - {0.0}):
    idx = np.where(np.isclose(w, val))[0].tolist()
    if idx: vg.add(idx, val, 'REPLACE')
me.calc_loop_triangles(); tris0 = len(me.loop_triangles)
mod = ob.modifiers.new('dec', 'DECIMATE')
mod.decimate_type = 'COLLAPSE'; mod.ratio = target / tris0
mod.vertex_group = 'protect'; mod.invert_vertex_group = True; mod.vertex_group_factor = float(sys.argv[5]) if len(sys.argv) > 5 else 1.0
mod.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier='dec')
me = ob.data; me.calc_loop_triangles()
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
rel = (co[:, 2] - co[:, 2].min()) / (co[:, 2].max() - co[:, 2].min())
head_tris = sum(1 for t in me.loop_triangles if rel[t.vertices[0]] > 0.83)
print('tris', tris0, '->', len(me.loop_triangles), 'head tris', head_tris)
# Loose bits and degenerate faces.
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)
bm.to_mesh(me); bm.free()
# Scale to height, feet on z=0, centred.
s = height / (co[:, 2].max() - co[:, 2].min())
ob.scale = (s, s, s); bpy.ops.object.transform_apply(scale=True)
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
ob.location = (-(co[:, 0].max() + co[:, 0].min()) / 2, -(co[:, 1].max() + co[:, 1].min()) / 2, -co[:, 2].min())
bpy.ops.object.transform_apply(location=True)
ob.vertex_groups.clear()
# Fabric roughness: black cloth (hoodie, jeans, hair) reads as leather at Meshy's ~0.5. Raise the
# roughness floor where the base colour is dark; leave skin, tee, sneakers and metal alone.
mat = me.materials[0]; nodes = mat.node_tree.nodes
bsdf = [n for n in nodes if n.type == 'BSDF_PRINCIPLED'][0]
base = bsdf.inputs['Base Color'].links[0].from_node.image
orm = bsdf.inputs['Roughness'].links[0].from_node.inputs[0].links[0].from_node.image
bw, bh = base.size; ow, oh = orm.size
b = np.array(base.pixels[:], dtype=np.float32).reshape(bh, bw, 4)
o = np.array(orm.pixels[:], dtype=np.float32).reshape(oh, ow, 4)
step = bw // ow
lum = (0.2126 * b[..., 0] + 0.7152 * b[..., 1] + 0.0722 * b[..., 2])[::step, ::step][:oh, :ow]
# sRGB-encoded floats: dark cloth is below ~0.25.
t = np.clip((0.30 - lum) / 0.12, 0, 1)
o[..., 1] = np.maximum(o[..., 1], 0.9) * t + o[..., 1] * (1 - t)
orm.pixels.foreach_set(o.ravel()); orm.pack()
print('roughness mean', round(float(o[..., 1].mean()), 3), 'dark share', round(float((t > 0.5).mean()), 3))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=False, export_image_format='AUTO')
print('wrote', out)
