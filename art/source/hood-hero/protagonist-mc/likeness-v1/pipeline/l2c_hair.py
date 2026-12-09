"""Likeness step 2c: the MC's hair as its own mesh, taken from the aligned head scan.

Usage: python l2c_hair.py -- body_l2.blend scan_aligned.blend out.blend [target_tris]

Scan faces are kept as hair where both are true:
- they stand off the body's skin by more than 2 mm and aren't skin-coloured;
- or they sit above the hairline and are dark.

(A colour-only test shredded the curls.) Specks under 6 faces are dropped. The result is decimated to the game budget (default
30k triangles) and smart-UV-unwrapped. Its colour is baked from the scan to a 1024 px texture.
It is skinned 100% to the `head` bone. The ponytail moves rigidly with the head for now;
`hair_` bones can come later if the owner wants it to swing. Prints HAIR json."""
import bpy, sys, json, numpy as np, bmesh
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
body_blend, scan_blend, out_blend = a[:3]; target = int(a[3]) if len(a) > 3 else 30000
bpy.ops.wm.open_mainfile(filepath=body_blend)
with bpy.data.libraries.load(scan_blend) as (src, dst): dst.objects = ["SCAN"]
scan = dst.objects[0]; bpy.context.scene.collection.objects.link(scan)
body = bpy.data.objects["BodyGame"]; rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"
dg = bpy.context.evaluated_depsgraph_get()
bbvh = BVHTree.FromObject(body, dg)
B = np.array([v.co[:] for v in body.data.vertices]); nose = B[np.argmin(np.where(B[:, 2] > 1.55, B[:, 1], 9))]
hairline_z = nose[2] + 0.075

# texture lookup for the scan's base colour
smat = scan.data.materials[0]
img = next(n.image for n in smat.node_tree.nodes if n.type == "TEX_IMAGE" and any(l.to_socket.name == "Base Color" for l in n.outputs[0].links))
W, H = img.size; px = np.array(img.pixels[:]).reshape(H, W, 4)[..., :3]
me = scan.data; uv = me.uv_layers.active.data
lu = np.empty(len(me.loops) * 2); uv.foreach_get("uv", lu); lu = lu.reshape(-1, 2)
keep = np.zeros(len(me.polygons), bool)
for p in me.polygons:
    u = lu[list(p.loop_indices)].mean(0)
    c = px[min(int(u[1] * H), H - 1), min(int(u[0] * W), W - 1)]
    lum = c @ np.array([0.2126, 0.7152, 0.0722])
    skinlike = c[0] > c[1] > c[2] and c[0] - c[2] > 0.12 and lum > 0.22
    ctr = p.center
    _, _, _, dist = bbvh.find_nearest(ctr)
    # hair: stands off the skin and isn't skin-coloured, or is dark above the hairline
    if (dist > 0.002 and not skinlike and lum < 0.45) or (ctr.z > hairline_z and lum < 0.25): keep[p.index] = True
bm = bmesh.new(); bm.from_mesh(me)
bm.faces.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep[f.index]], context="FACES")
# drop small islands
bm.faces.ensure_lookup_table(); seen = set(); small = []
for f0 in bm.faces:
    if f0.index in seen: continue
    isl = []; st = [f0]; seen.add(f0.index)
    while st:
        f = st.pop(); isl.append(f)
        for e in f.edges:
            for g in e.link_faces:
                if g.index not in seen: seen.add(g.index); st.append(g)
    if len(isl) < 6: small += isl
bmesh.ops.delete(bm, geom=small, context="FACES")
hm = bpy.data.meshes.new("MC_Hair"); bm.to_mesh(hm); bm.free()
hair = bpy.data.objects.new("MC_Hair", hm); bpy.context.scene.collection.objects.link(hair)
hm.materials.clear()
bpy.context.view_layer.objects.active = hair
for o in bpy.context.selected_objects: o.select_set(False)
hair.select_set(True)
tris0 = sum(len(p.vertices) - 2 for p in hm.polygons)
d = hair.modifiers.new("dec", "DECIMATE"); d.ratio = min(1.0, target / max(tris0, 1)); bpy.ops.object.modifier_apply(modifier="dec")
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
for l in list(hm.uv_layers): hm.uv_layers.remove(l)
hm.uv_layers.new(name="UVMap")
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004); bpy.ops.object.mode_set(mode="OBJECT")
# bake colour from the scan
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 4
mat = bpy.data.materials.new("MC_Hair"); mat.use_nodes = True; nt = mat.node_tree
tex = nt.nodes.new("ShaderNodeTexImage"); himg = bpy.data.images.new("MC_Hair_BaseColor", 1024, 1024, alpha=False)
tex.image = himg; nt.nodes.active = tex; hm.materials.append(mat)
scan.select_set(True); hair.select_set(True); bpy.context.view_layer.objects.active = hair
bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, use_selected_to_active=True, cage_extrusion=0.004, max_ray_distance=0.01, margin=8)
import os
pth = os.path.splitext(out_blend)[0] + "_hair.png"; himg.filepath_raw = pth; himg.file_format = "PNG"; himg.save()
bsdf = nt.nodes["Principled BSDF"]; nt.links.new(tex.outputs[0], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.6
mat.use_backface_culling = False   # the scan's curls are open shells: shown from both sides (glTF doubleSided)
# skin to the head bone
hair.parent = rig
vg = hair.vertex_groups.new(name="head"); vg.add(range(len(hm.vertices)), 1.0, "REPLACE")
am = hair.modifiers.new("Armature", "ARMATURE"); am.object = rig
bpy.data.objects.remove(scan)
for im in list(bpy.data.images):
    if im.users == 0: bpy.data.images.remove(im)
bpy.ops.file.pack_all()
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=out_blend, compress=True)
print("HAIR", json.dumps({"scan_faces_kept": int(keep.sum()), "tris_before": tris0, "tris": sum(len(p.vertices) - 2 for p in hm.polygons), "verts": len(hm.vertices), "texture": pth}))
