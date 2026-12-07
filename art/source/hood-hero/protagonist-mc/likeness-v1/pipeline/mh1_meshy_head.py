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
Z_CUT, BAND = float(os.environ.get("Z_CUT", 1.555)), 0.025
dg = bpy.context.evaluated_depsgraph_get()
bvb = BVHTree.FromObject(body, dg)
# an uncut copy of the body: the head's skin takes its weights from it (the cut body ends at the
# seam, so everything above would otherwise snap rigidly to `head` and tear the neck in motion)
body_src = body.copy(); body_src.data = body.data.copy(); body_src.name = "_BodySrc"
body_src.modifiers.clear(); sc.collection.objects.link(body_src)
from mathutils import Vector
_BV = np.array([v.co[:] for v in body.data.vertices])
_nk = _BV[(_BV[:, 2] > Z_CUT - 0.03) & (_BV[:, 2] < Z_CUT) & (np.abs(_BV[:, 0]) < 0.09)]
NECK_Y = float((_nk[:, 1].min() + _nk[:, 1].max()) / 2)
def seat(p, off=0.0015):
    """the point on the body's neck at p's height, straight out from the neck's centre line (a
    nearest-point snap can climb onto the old chin and lift the ring off the body)"""
    d = Vector((p.x, p.y - NECK_Y, 0.0))
    if d.length < 1e-6: return None
    d.normalize(); hit, nrm, fi, dist = bvb.ray_cast(Vector((0.0, NECK_Y, p.z)), d)
    return None if hit is None else hit + d * off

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
# small non-skin patches that sit inside the skin (shadowed stubble under the chin, nostrils, the
# eye corners) are skin too: otherwise they get the hair's material and show as dark triangles.
# Curls are separate pieces or one large mass, so they are not touched.
seen = set()
for f0 in bm.faces:
    if f0[lay] == 1 or f0.index in seen: continue
    comp = [f0]; st = [f0]; seen.add(f0.index); touches = False
    while st and len(comp) < 4000:
        f = st.pop()
        for e in f.edges:
            for g in e.link_faces:
                if g[lay] == 1: touches = True
                elif g.index not in seen: seen.add(g.index); st.append(g); comp.append(g)
    if touches and len(comp) < 4000 and not st:
        for f in comp: f[lay] = 1
def face_is_skin(f): return f[lay] == 1
# The neck seam is made of two clean rings, not face-by-face cuts (those left ragged edges and
# let the body poke through): the head's skin and the body are each sliced by a level plane.
# The ponytail and curls are not sliced (hair hangs below the cut).
# neck = skin faces, plus anything lying on the body's neck (under the ponytail the scan's skin is
# in shadow and reads as hair); those count as skin from here on
for f in bm.faces:
    c = f.calc_center_median()
    if f[lay] == 0 and c.z < Z_CUT + BAND + 0.01 and bvb.find_nearest(c)[3] < 0.012: f[lay] = 1
skin_geom = [f for f in bm.faces if f[lay] == 1]
skin_geom = skin_geom + list({e for f in skin_geom for e in f.edges}) + list({v for f in skin_geom for v in f.verts})
bmesh.ops.bisect_plane(bm, geom=skin_geom, dist=1e-7, plane_co=(0, 0, Z_CUT), plane_no=(0, 0, 1), clear_inner=True)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")

# ---- 2. draw the lowest band of the head's neck onto the body's neck (exactly on it at the ring,
# 1.5 mm proud, fading out by Z_CUT + BAND)
band = {v for f in bm.faces if f[lay] == 1 for v in f.verts if v.co.z < Z_CUT + BAND}
for v in band:
    q = seat(v.co)
    if q is None or (q - v.co).length > 0.05: continue
    t = 1.0 - (v.co.z - Z_CUT) / BAND; t = max(0.0, min(1.0, t)); t = t * t * (3 - 2 * t)
    v.co = v.co.lerp(q, t)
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
    # all triangles (the plane cut leaves quads and n-gons on the ring; the seam fade paints triangles)
    b3 = bmesh.new(); b3.from_mesh(ob.data); bmesh.ops.triangulate(b3, faces=b3.faces[:]); b3.to_mesh(ob.data); b3.free()
    # glTF import marks Meshy's old normal splits as sharp edges; after welding they facet the skin
    for at in ("sharp_edge", "sharp_face"):
        if at in ob.data.attributes: ob.data.attributes.remove(ob.data.attributes[at])
    if ob is hair and float(os.environ.get("HAIR_SMOOTH", 0)) > 0:
        # decimated curls are thin, sharp-edged sheets (read as shards): rounded off, volume kept;
        # the curl detail comes back from the baked normal map
        sm = ob.modifiers.new("sm", "LAPLACIANSMOOTH"); sm.lambda_factor = float(os.environ.get("HAIR_SMOOTH", 0))
        sm.iterations = 3; sm.use_volume_preserve = True; sm.use_normalized = True
        bpy.ops.object.modifier_apply(modifier="sm")
# Meshy's UV atlas is a mass of small islands; collapsing across them smears the colour into flat
# triangles. So each part of the game mesh gets its own UV layout and its own textures, baked from
# the matching part of the dense head only (so curls never get in the way of the face's rays):
# skin 2048 px, hair 2048 px, colour and normal each.
for v in lo.data.vertices:            # re-seat the ring after decimation, which drifts it inward
    if v.co.z < Z_CUT + 0.015:
        q = seat(v.co)
        if q is None or (q - v.co).length > 0.05: continue
        r_v = math.hypot(v.co.x, v.co.y - NECK_Y); r_q = math.hypot(q.x, q.y - NECK_Y)
        # the ring sits on the body; just above it nothing may stay inside the body's neck top
        if v.co.z < Z_CUT + 0.006 or r_v < r_q: v.co = q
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
    if rough >= 0.8: bsdf.inputs["Specular IOR Level"].default_value = 0.25     # hair: matte, no plastic sheen
    ob.data.materials.clear(); ob.data.materials.append(mat)
    col = bpy.data.images.new(name + "_BaseColor", RESB, RESB, alpha=False)
    nrm = bpy.data.images.new(name + "_Normal", RESB, RESB, alpha=False); nrm.colorspace_settings.name = "Non-Color"
    tc = nt.nodes.new("ShaderNodeTexImage"); tc.image = col; tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = nrm
    for img, node, kind in ((col, tc, "DIFFUSE"), (nrm, tn, "NORMAL")):
        nt.nodes.active = node
        bpy.ops.object.select_all(action="DESELECT"); src.select_set(True); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.004, max_ray_distance=0.010, margin=8)
        img.filepath_raw = os.path.join(os.path.dirname(a[2]), f"{img.name.lower()}.png"); img.file_format = "PNG"; img.save()
    nt.links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(tn.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
bake_part(lo, hi_skin, "MC_HeadSkin", 0.55); bake_part(hair, hi_hair, "MC_HeadHair", 0.8)
for o in (hi_skin, hi_hair): bpy.data.objects.remove(o)
# ---- seam colour: over the lowest 3 cm of the head's neck, its colour fades into the body's own
# skin colour at the ring (painted into the head's colour texture, triangle by triangle)
def img_arr(img):
    w_, h_ = img.size; a_ = np.empty(w_ * h_ * 4, np.float32); img.pixels.foreach_get(a_); return a_.reshape(h_, w_, 4)
bmat = body.data.materials[0]
body_img = next(l.from_node.image for l in bmat.node_tree.links if l.to_socket.name == "Base Color" and l.from_node.type == "TEX_IMAGE")
BI = img_arr(body_img); bh, bw = BI.shape[:2]; buv = body.data.uv_layers.active.data
ring = [BI[min(bh - 1, int(buv[li].uv[1] * bh)), min(bw - 1, int(buv[li].uv[0] * bw)), :3]
        for poly in body.data.polygons if poly.center.z > Z_CUT - 0.02 for li in poly.loop_indices]
BODY_RGB = np.median(np.array(ring), 0)
# the fade is done on the saved PNG (sRGB, rows top-down) with PIL and reloaded: Blender's in-memory
# bake buffer is linear and writing it back changed the whole head's brightness
from PIL import Image as PILImage
himg = bpy.data.images["MC_HeadSkin_BaseColor"]; HPATH = bpy.path.abspath(himg.filepath_raw)
HI = np.asarray(PILImage.open(HPATH).convert("RGB")).astype(np.float32) / 255.0; hh, hw = HI.shape[:2]
nimg = bpy.data.images["MC_HeadSkin_Normal"]; NPATH = bpy.path.abspath(nimg.filepath_raw)
NI = np.asarray(PILImage.open(NPATH).convert("RGB")).astype(np.float32) / 255.0      # same layout: faded to flat too
FLAT = np.array([0.5, 0.5, 1.0], np.float32)
huv = lo.data.uv_layers.active.data; FADE = 0.03; NPAINT = [0, 0]
for poly in lo.data.polygons:
    zs = np.array([lo.data.vertices[i].co.z for i in poly.vertices])
    if zs.min() > Z_CUT + FADE: continue
    if len(zs) != 3: NPAINT.append(len(zs)); continue
    P = np.array([[huv[li].uv[0] * hw, (1.0 - huv[li].uv[1]) * hh] for li in poly.loop_indices])
    x0, y0 = np.floor(P.min(0)).astype(int) - 2; x1, y1 = np.ceil(P.max(0)).astype(int) + 2
    xs, ys = np.meshgrid(np.arange(max(x0, 0), min(x1, hw)), np.arange(max(y0, 0), min(y1, hh)))
    if xs.size == 0: continue
    T = np.array([[P[0, 0] - P[2, 0], P[1, 0] - P[2, 0]], [P[0, 1] - P[2, 1], P[1, 1] - P[2, 1]]])
    if abs(np.linalg.det(T)) < 1e-9: continue
    l12 = np.linalg.solve(T, np.stack([xs.ravel() + 0.5 - P[2, 0], ys.ravel() + 0.5 - P[2, 1]]))
    L = np.vstack([l12, 1 - l12.sum(0)]); ok = (L > -0.02).all(0)
    z = (L.T @ zs)[ok]; t = np.clip(1 - (z - Z_CUT) / FADE, 0, 1); t = t * t * (3 - 2 * t)
    yy, xx = ys.ravel()[ok], xs.ravel()[ok]
    HI[yy, xx, :3] = HI[yy, xx, :3] * (1 - t[:, None]) + BODY_RGB * t[:, None]; NI[yy, xx] = NI[yy, xx] * (1 - t[:, None]) + FLAT * t[:, None]; NPAINT[0] += 1; NPAINT[1] += int(ok.sum())
PILImage.fromarray((np.clip(HI, 0, 1) * 255 + 0.5).astype(np.uint8)).save(HPATH); himg.reload()
PILImage.fromarray((np.clip(NI, 0, 1) * 255 + 0.5).astype(np.uint8)).save(NPATH); nimg.reload()
bpy.ops.object.select_all(action="DESELECT"); lo.select_set(True); hair.select_set(True); bpy.context.view_layer.objects.active = lo
bpy.ops.object.join()
# shading: over the lowest 2 cm of the head's neck the surface normals come from the body's neck
# (fading out), so the two meshes catch the light the same way at the ring
rb = lo.vertex_groups.new(name="_ring")
for v in lo.data.vertices:
    if v.co.z < Z_CUT + 0.02:
        t = 1.0 - (v.co.z - Z_CUT) / 0.02; rb.add([v.index], float(t * t * (3 - 2 * t)), "REPLACE")
dtn = lo.modifiers.new("dtn", "DATA_TRANSFER"); dtn.object = body; dtn.use_loop_data = True
dtn.data_types_loops = {"CUSTOM_NORMAL"}; dtn.loop_mapping = "POLYINTERP_NEAREST"; dtn.vertex_group = "_ring"
bpy.context.view_layer.objects.active = lo; bpy.ops.object.modifier_apply(modifier="dtn")
lo.vertex_groups.remove(lo.vertex_groups["_ring"])
# packed once, last (packing earlier froze the pre-blend copy). Not gated on has_data: after reload() an image
# has no data loaded yet, and the head textures were silently left as links to scratch files (fixed 2026-12-07).
for im in bpy.data.images:
    if im.source == "FILE" and not im.packed_file and os.path.exists(bpy.path.abspath(im.filepath_raw)):
        im.reload(); im.pack()
UNPACKED = [im.name for im in bpy.data.images if im.source == "FILE" and not im.packed_file and im.users]
assert not UNPACKED, f"textures left unpacked: {UNPACKED}"
bpy.data.objects.remove(hi)

# ---- 4. skinning
lo.parent = rig; lo.matrix_parent_inverse = rig.matrix_world.inverted()
hb = lo.vertex_groups.new(name="head")
for g in body.vertex_groups:
    if g.name not in lo.vertex_groups: lo.vertex_groups.new(name=g.name)
dt = lo.modifiers.new("dt", "DATA_TRANSFER"); dt.object = body_src; dt.use_vert_data = True
dt.data_types_verts = {"VGROUP_WEIGHTS"}; dt.vert_mapping = "POLYINTERP_NEAREST"
dt.layers_vgroup_select_src = "ALL"; dt.layers_vgroup_select_dst = "NAME"
bpy.context.view_layer.objects.active = lo
bpy.ops.object.modifier_apply(modifier="dt")
hb = lo.vertex_groups["head"]      # re-fetched: applying a modifier leaves older group handles stale (writes went nowhere)
am = lo.modifiers.new("Armature", "ARMATURE"); am.object = rig
# skin on or near the body's surface keeps the body's own weights (the neck bends as before and the
# ring matches the body's ring exactly); hair and the ponytail, away from it, follow `head`; from
# under the jaw up, everything fades fully to `head` so the face and hair move as one
headed = 0; H0, H1 = Z_CUT + 0.045, Z_CUT + 0.075
HAIR_V = {vi for poly in lo.data.polygons if lo.data.materials[poly.material_index].name.startswith("MC_HeadHair") for vi in poly.vertices}
for v in lo.data.vertices:
    p = v.co
    loc, nrm, fi, d = bvb.find_nearest(p)
    # out past the neck's radius (measured at the ring, same direction) = chin, jaw, face, hair
    ring = seat(Vector((p.x, p.y, Z_CUT)), 0.0)
    r_v = math.hypot(p.x, p.y - NECK_Y); r_r = math.hypot(ring.x, ring.y - NECK_Y) if ring is not None else 0.0
    beyond = p.z > Z_CUT + 0.01 and r_v > r_r + 0.015
    if loc is None or beyond or p.z >= H1 or v.index in HAIR_V:
        for g in v.groups: g.weight = 0.0
        hb.add([v.index], 1.0, "REPLACE"); headed += 1
    elif p.z > H0:
        t = (p.z - H0) / (H1 - H0); t = t * t * (3 - 2 * t)
        for g in v.groups: g.weight *= (1 - t)
        hb.add([v.index], t, "ADD")
bpy.data.objects.remove(body_src)
bpy.ops.object.vertex_group_clean(group_select_mode="ALL", limit=0.001)
bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
rig.data.pose_position = "POSE"
INVALID = lo.data.validate(clean_customdata=False)     # degenerate faces from decimation, removed
bpy.ops.wm.save_as_mainfile(filepath=a[2])
print("HEAD", json.dumps({"painted": NPAINT[:2], "nontri": len(NPAINT) - 2, "lo_name": lo.name, "zmin": round(min(v.co.z for v in lo.data.vertices), 4), "body_ring_rgb": np.round(BODY_RGB, 3).tolist(), "skin_vert_share": round(float(skin_v.mean()), 3), "tris": sum(len(p.vertices) - 2 for p in lo.data.polygons), "verts": len(lo.data.vertices),
                          "head_only_verts": headed, "mesh_fixed": bool(INVALID), "unweighted_verts": sum(1 for v in lo.data.vertices if not any(g.weight > 0 for g in v.groups)), "body_verts_left": len(body.data.vertices), "tex": RESB}))
