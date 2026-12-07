"""Head v2: the Meshy head, whole, grafted onto the body (owner direction 2026-12-07).

Usage: python mh1_meshy_head.py -- body.blend scan_aligned.blend out.blend
Env: TRIS (head triangles, default 24000), SKIN_TRIS (of which skin, default 12000), HEAD_TEX (bake size, 2048).

Why: the owner rejected the v1 face (built from the base head, shaped toward the scan) and asked to
use a generated head instead. Facial animation is not planned (dialogue is on-screen text), so a
head with fixed eyes and mouth is fine. The Meshy head made from the owner's two photos already
carries the jaw, lips, curls, ponytail and ear studs.

1. **Cut:** the scan's neck is cut at Z_CUT, only near the body's neck surface, so the ponytail
   behind it is kept.
2. **Join:** the scan's lowest 2.5 cm of neck is drawn onto the body's neck surface (+1 mm), with
   a smooth falloff. The body keeps its neck up to 1 cm above the cut, hidden inside the scan;
   everything of the body's head above that is removed (face, eyes, mouth, scalp).
3. **Game mesh:** decimated (collapse, UVs kept) to TRIS triangles. Meshy's own colour texture
   stays; with BAKE=1 a 2048 normal map from the dense scan restores the curls and jaw edge.
4. **Skinning:** skin near the body's neck takes the body's weights (nearest face, at most 4,
   normalised); everything else (face, hair, ponytail) follows `head`.
Prints HEAD json."""
import bpy, bmesh, sys, os, json, math, numpy as np
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0])
sc = bpy.context.scene; rig = bpy.data.objects["GameRig"]; body = bpy.data.objects["BodyGame"]
rig.data.pose_position = "REST"
for o in list(bpy.data.objects):
    if o.type == "MESH" and o.name != "BodyGame": bpy.data.objects.remove(o)   # v1 hair and extras
with bpy.data.libraries.load(a[1]) as (src, dst): dst.objects = ["SCAN"]
hi = dst.objects[0]; sc.collection.objects.link(hi); hi.name = "MC_HeadHi"
Z_CUT, BAND = 1.555, 0.025
dg = bpy.context.evaluated_depsgraph_get()
bvb = BVHTree.FromObject(body, dg)

# ---- 1. cut the scan's neck (only skin near the body's neck surface)
bpy.context.view_layer.objects.active = hi; hi.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bm = bmesh.new(); bm.from_mesh(hi.data)
# Meshy splits its mesh at every UV seam: weld it (UVs stay per corner) so it decimates as one surface
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.verts.ensure_lookup_table()
# skin or hair, per face, from Meshy's colour texture (warm and not near-black = skin, lips, ears)
_m0 = hi.data.materials[0]
_bc = next(l.from_node.image for l in _m0.node_tree.links if l.to_socket.name == "Base Color" and l.from_node.type == "TEX_IMAGE")
_W, _H = _bc.size; _px = np.empty(_W * _H * 4, np.float32); _bc.pixels.foreach_get(_px); _px = _px.reshape(_H, _W, 4)
def is_skin(u, v):
    r, g, b_, _ = _px[min(_H - 1, max(0, int(v * _H))), min(_W - 1, max(0, int(u * _W)))]
    return (0.2126 * r + 0.7152 * g + 0.0722 * b_) > 0.12 and r > b_ * 1.25 and r - b_ > 0.06
uvk = bm.loops.layers.uv.active
# Brown highlights in the curls pass the colour test too, so only large connected skin regions
# count (face, neck, ears); specks inside the hair stay hair. Stored per face as "is_skin".
lay = bm.faces.layers.int.new("is_skin"); bm.faces.ensure_lookup_table()
raw = {f.index for f in bm.faces if is_skin(sum(l[uvk].uv[0] for l in f.loops) / len(f.loops), sum(l[uvk].uv[1] for l in f.loops) / len(f.loops))}
seen = set()
for i in raw:
    if i in seen: continue
    comp = [i]; st = [i]; seen.add(i)
    while st:
        f = bm.faces[st.pop()]
        for e in f.edges:
            for g in e.link_faces:
                if g.index in raw and g.index not in seen: seen.add(g.index); st.append(g.index); comp.append(g.index)
    if len(comp) >= 3000:
        for j in comp: bm.faces[j][lay] = 1
def face_is_skin(f): return f[lay] == 1
# The neck seam is made of two clean rings, not face-by-face cuts (those left ragged edges and
# let the body poke through): the head's skin and the body are each sliced by a level plane.
# The ponytail and curls are not sliced (hair hangs below the cut).
skin_geom = [f for f in bm.faces if f[lay] == 1]
skin_geom = skin_geom + list({e for f in skin_geom for e in f.edges}) + list({v for f in skin_geom for v in f.verts})
bmesh.ops.bisect_plane(bm, geom=skin_geom, dist=1e-7, plane_co=(0, 0, Z_CUT), plane_no=(0, 0, 1), clear_inner=True)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")

# ---- 2. draw the lowest band of the head's neck onto the body's neck (exactly on it at the ring,
# 1.5 mm proud, fading out by Z_CUT + BAND)
band = {v for f in bm.faces if f[lay] == 1 for v in f.verts if v.co.z < Z_CUT + BAND}
for v in band:
    loc, nrm, fi, d = bvb.find_nearest(v.co)
    if loc is None or d > 0.05: continue
    t = 1.0 - (v.co.z - Z_CUT) / BAND; t = max(0.0, min(1.0, t)); t = t * t * (3 - 2 * t)
    v.co = v.co.lerp(loc + nrm * 0.0015, t)
bm.to_mesh(hi.data); bm.free()
# body: sliced level 5 mm above the head's ring (hidden under the head's band); the head goes
bm = bmesh.new(); bm.from_mesh(body.data)
bmesh.ops.bisect_plane(bm, geom=bm.faces[:] + bm.edges[:] + bm.verts[:], dist=1e-7, plane_co=(0, 0, Z_CUT + 0.005), plane_no=(0, 0, 1), clear_outer=True)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bm.to_mesh(body.data); bm.free()

# ---- 3. game mesh
bpy.ops.object.select_all(action="DESELECT")
lo = hi.copy(); lo.data = hi.data.copy(); sc.collection.objects.link(lo); lo.name = "MC_Head"
bpy.context.view_layer.objects.active = lo; lo.select_set(True)
TRIS = int(os.environ.get("TRIS", 24000))
ntri = sum(len(p.vertices) - 2 for p in lo.data.polygons)
# Curls are dense and noisy, so one collapse over everything spends the budget on them and
# flattens the face: skin and hair are decimated separately, each to its own budget.
fsk = np.zeros(len(lo.data.polygons), np.int32); lo.data.attributes["is_skin"].data.foreach_get("value", fsk)
skin_v = np.zeros(len(lo.data.vertices))
for poly in lo.data.polygons:
    if fsk[poly.index]:
        for vi in poly.vertices: skin_v[vi] = 1.0
# split into skin and hair, decimate each to its own budget, join back (hair overlaps the hairline)
SKIN_T = int(os.environ.get("SKIN_TRIS", 12000)); HAIR_T = TRIS - SKIN_T
bm = bmesh.new(); bm.from_mesh(lo.data); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
face_skin = [bool(fsk[f.index]) for f in bm.faces]
bm.free()
hair = lo.copy(); hair.data = lo.data.copy(); sc.collection.objects.link(hair)
def keep_faces(ob, want):
    b2 = bmesh.new(); b2.from_mesh(ob.data); b2.faces.ensure_lookup_table()
    bmesh.ops.delete(b2, geom=[f for f in b2.faces if face_skin[f.index] != want], context="FACES")
    bmesh.ops.delete(b2, geom=[v for v in b2.verts if not v.link_faces], context="VERTS")
    b2.to_mesh(ob.data); b2.free()
keep_faces(lo, True); keep_faces(hair, False)
for ob, budget in ((lo, SKIN_T), (hair, HAIR_T)):
    nt_ = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    bpy.ops.object.select_all(action="DESELECT"); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    m = ob.modifiers.new("dec", "DECIMATE"); m.ratio = min(1.0, budget / nt_); m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier="dec")
# Meshy's UV atlas is a mass of small islands; collapsing across them smears the colour into flat
# triangles. So each part of the game mesh gets its own UV layout and its own textures, baked from
# the matching part of the dense head only (so curls never get in the way of the face's rays):
# skin 2048 px, hair 2048 px, colour and normal each.
for v in lo.data.vertices:            # re-seat the ring after decimation, which drifts it inward
    if v.co.z < Z_CUT + 0.006:
        loc, nrm, fi, d = bvb.find_nearest(v.co)
        if loc is not None and d < 0.05: v.co = loc + nrm * 0.0015
hi_skin = hi.copy(); hi_skin.data = hi.data.copy(); sc.collection.objects.link(hi_skin); keep_faces(hi_skin, True)
hi_hair = hi.copy(); hi_hair.data = hi.data.copy(); sc.collection.objects.link(hi_hair); keep_faces(hi_hair, False)
RESB = int(os.environ.get("HEAD_TEX", 2048))
sc.render.engine = "CYCLES"; sc.cycles.samples = 1; sc.cycles.device = "CPU"
sc.render.bake.use_pass_direct = False; sc.render.bake.use_pass_indirect = False; sc.render.bake.use_pass_color = True
def bake_part(ob, src, name, rough):
    for p in ob.data.polygons: p.use_smooth = True
    bpy.ops.object.select_all(action="DESELECT"); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    for u in list(ob.data.uv_layers): ob.data.uv_layers.remove(u)
    ob.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.002); bpy.ops.uv.pack_islands(margin=0.002)
    bpy.ops.object.mode_set(mode="OBJECT")
    mat = bpy.data.materials.new(name); mat.use_nodes = True; nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); bsdf.inputs["Roughness"].default_value = rough
    ob.data.materials.clear(); ob.data.materials.append(mat)
    col = bpy.data.images.new(name + "_BaseColor", RESB, RESB, alpha=False)
    nrm = bpy.data.images.new(name + "_Normal", RESB, RESB, alpha=False); nrm.colorspace_settings.name = "Non-Color"
    tc = nt.nodes.new("ShaderNodeTexImage"); tc.image = col; tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = nrm
    for img, node, kind in ((col, tc, "DIFFUSE"), (nrm, tn, "NORMAL")):
        nt.nodes.active = node
        bpy.ops.object.select_all(action="DESELECT"); src.select_set(True); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.004, max_ray_distance=0.010, margin=8)
        img.filepath_raw = os.path.join(os.path.dirname(a[2]), f"{img.name.lower()}.png"); img.file_format = "PNG"; img.save(); img.pack()
    nt.links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(tn.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
bake_part(lo, hi_skin, "MC_HeadSkin", 0.55); bake_part(hair, hi_hair, "MC_HeadHair", 0.8)
for o in (hi_skin, hi_hair): bpy.data.objects.remove(o)
bpy.ops.object.select_all(action="DESELECT"); lo.select_set(True); hair.select_set(True); bpy.context.view_layer.objects.active = lo
bpy.ops.object.join()
for im in bpy.data.images:
    if im.source == "FILE" and not im.packed_file:
        try: im.pack()
        except RuntimeError: pass
bpy.data.objects.remove(hi)

# ---- 4. skinning
lo.parent = rig; lo.matrix_parent_inverse = rig.matrix_world.inverted()
hb = lo.vertex_groups.new(name="head")
for g in body.vertex_groups:
    if g.name not in lo.vertex_groups: lo.vertex_groups.new(name=g.name)
dt = lo.modifiers.new("dt", "DATA_TRANSFER"); dt.object = body; dt.use_vert_data = True
dt.data_types_verts = {"VGROUP_WEIGHTS"}; dt.vert_mapping = "POLYINTERP_NEAREST"
dt.layers_vgroup_select_src = "ALL"; dt.layers_vgroup_select_dst = "NAME"
bpy.context.view_layer.objects.active = lo
bpy.ops.object.modifier_apply(modifier="dt")
am = lo.modifiers.new("Armature", "ARMATURE"); am.object = rig
dg = bpy.context.evaluated_depsgraph_get(); bvb = BVHTree.FromObject(body, dg)
headed = 0
for v in lo.data.vertices:
    p = v.co
    loc, nrm, fi, d = bvb.find_nearest(p)
    if p.z > Z_CUT + 0.045 or loc is None or d > 0.012:
        for g in v.groups: g.weight = 0.0
        hb.add([v.index], 1.0, "REPLACE"); headed += 1
    elif p.z > Z_CUT + 0.025:                     # blend the upper band of neck into head
        t = (p.z - Z_CUT - 0.025) / 0.02
        for g in v.groups: g.weight *= (1 - t)
        hb.add([v.index], t, "ADD")
bpy.ops.object.vertex_group_clean(group_select_mode="ALL", limit=0.001)
bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=a[2])
print("HEAD", json.dumps({"skin_vert_share": round(float(skin_v.mean()), 3), "tris": sum(len(p.vertices) - 2 for p in lo.data.polygons), "verts": len(lo.data.vertices),
                          "head_only_verts": headed, "body_verts_left": len(body.data.vertices), "tex": RESB}))
