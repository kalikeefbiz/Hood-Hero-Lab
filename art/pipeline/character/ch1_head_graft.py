"""Character step 1b: the Meshy head, whole, grafted onto the character's body.

Generalised from the MC's mh1_meshy_head.py (owner direction 2026-12-07, the method behind the approved
MC head). Changes for any character: the neck cut is placed from the skeleton, not a fixed height; skin
and hair are told apart by colours sampled on this head (face centre, crown), not fixed thresholds, so
dark and light skin and any hair colour work, and a bald head stays all skin; the body (an untextured
library body) gets a skin material in the face's own skin colour (sampled round the nose); names and texture paths come from
character.json.

Usage: python ch1_head_graft.py -- body.blend head_aligned.blend out.blend character.json
Env: TRIS (head triangles, default character.json head.tris or 16000), SKIN_TRIS (of which skin,
     default head.skin_tris or 9000), HEAD_TEX (bake size, default 1024).

Why: the owner rejected the v1 face (built from the base head, shaped toward the scan) and asked to
use a generated head instead. Facial animation is not planned (dialogue is on-screen text), so a
head with fixed eyes and mouth is fine. The Meshy head made from the owner's two photos already
carries the jaw, lips, curls, ponytail and ear studs.

1. **Cut:** the scan's neck is cut at Z_CUT. Below it only long hair is kept, and only when
   character.json sets `head.long_hair` (the MC's ponytail); otherwise everything Meshy put under the
   head (collar, hood, shoulders) is removed.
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
C = json.load(open(a[3])); CID = C["id"]; HCFG = C.get("head", {})
TEXDIR = os.path.join(os.path.dirname(os.path.abspath(a[3])), "work", "textures"); os.makedirs(TEXDIR, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=a[0])
sc = bpy.context.scene; rig = bpy.data.objects["GameRig"]; body = bpy.data.objects["BodyGame"]
rig.data.pose_position = "REST"
for o in list(bpy.data.objects):
    if o.type == "MESH" and o.name != "BodyGame": bpy.data.objects.remove(o)   # v1 hair and extras
with bpy.data.libraries.load(a[1]) as (src, dst): dst.objects = ["SCAN"]
hi = dst.objects[0]; sc.collection.objects.link(hi); hi.name = f"{CID}_HeadHi"
# the cut, from the skeleton: 61% of the way from neck_01 to head (the MC's approved 1.555 m on his rig)
_bn = rig.data.bones; _n1, _hd = _bn["neck_01"].head_local.z, _bn["head"].head_local.z
Z_CUT, BAND = float(os.environ.get("Z_CUT", _n1 + 0.611 * (_hd - _n1) + float(HCFG.get("z_cut_offset", 0.0)))), 0.025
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
uvk = bm.loops.layers.uv.active
def _col(f):
    u = sum(l[uvk].uv[0] for l in f.loops) / len(f.loops); v = sum(l[uvk].uv[1] for l in f.loops) / len(f.loops)
    return _px[min(_H - 1, max(0, int(v * _H))), min(_W - 1, max(0, int(u * _W))), :3]
# reference colours sampled on this head: skin at the face centre (around the tip of the nose: the
# front-most point in the face's height band), hair on the crown (the top 3 cm)
bm.faces.ensure_lookup_table()
_FC = np.array([f.calc_center_median()[:] for f in bm.faces])
_band = (_FC[:, 2] > _hd - 0.02) & (_FC[:, 2] < _hd + 0.10)
_nose = _FC[np.argmin(np.where(_band, _FC[:, 1], 9))]
_near = np.nonzero(np.linalg.norm(_FC - _nose, axis=1) < 0.025)[0]
SKIN_REF = np.median([_col(bm.faces[i]) for i in _near], 0)
_top = np.nonzero(_FC[:, 2] > _FC[:, 2].max() - 0.03)[0]
HAIR_REF = np.median([_col(bm.faces[i]) for i in _top], 0)
BALD = float(np.linalg.norm(SKIN_REF - HAIR_REF)) < 0.08 or HCFG.get("bald", False)
def is_skin_f(f):
    if BALD: return True
    c = _col(f); return np.linalg.norm(c - SKIN_REF) < np.linalg.norm(c - HAIR_REF)
# Brown highlights in the curls pass the colour test too, so only large connected skin regions
# count (face, neck, ears); specks inside the hair stay hair. Stored per face as "is_skin".
lay = bm.faces.layers.int.new("is_skin"); bm.faces.ensure_lookup_table()
raw = {f.index for f in bm.faces if is_skin_f(f)}
MIN_SKIN = max(500, int(0.0075 * len(bm.faces)))         # the MC's 3000 of a 400k-face head
seen = set()
for i in raw:
    if i in seen: continue
    comp = [i]; st = [i]; seen.add(i)
    while st:
        f = bm.faces[st.pop()]
        for e in f.edges:
            for g in e.link_faces:
                if g.index in raw and g.index not in seen: seen.add(g.index); st.append(g.index); comp.append(g.index)
    if len(comp) >= MIN_SKIN:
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
# A scan made chin-up ends its neck high at the back once its face is lined up with the body's
# (Justice, 2026-12-10: 5-10 cm above the cut), which left an open hole between the nape and the body.
# Every stretch of the neck's lower rim above the cut is extended straight down onto the body's neck,
# to just below the cut, in plain face skin (its UVs on a skin texel by the nose); the cut, the seam band
# and the seam colour then treat it like the rest of the neck. A rim that already reaches the cut is untouched.
_ZEND = Z_CUT - 0.010
bm.faces.ensure_lookup_table()      # (face indices of _near still hold: nothing deleted yet)
_uv_skin = min((bm.faces[i] for i in _near), key=lambda f: float(np.linalg.norm(_col(f) - SKIN_REF)))
_uv_skin = tuple(sum((l[uvk].uv for l in _uv_skin.loops), Vector((0.0, 0.0))) / len(_uv_skin.loops))
# Meshy closes the neck with a cap. Tilted, the cap rises across the back of the neck and is all there is
# below the hairline (it carries a skin and ink texture, so it read as a nape: the dark patch and shards
# at the nape). The cap is a plane through the neck's middle: fitted to the downward-facing faces near
# the neck's axis, then every downward-facing face on that plane is removed, which opens the rim.
_cand = [f for f in bm.faces if f.normal.z < -0.25 and f.calc_center_median().z < _hd - 0.03
         and math.hypot(f.calc_center_median().x, f.calc_center_median().y - NECK_Y) < 0.045]
NECK_CAP = 0
# `head.capped: false`: the head was cut from a body (a character's earlier model), so it ends in an open neck
# with no Meshy cap; the search would take the jaw's underside and twists for one (Quanny: a glassy throat patch).
# A Meshy bust (head and shoulders in a hoodie, Mookie and Lil Deuce) has no cap either: the search takes the
# hood's inside and opens a hole at the nape.
if len(_cand) >= 8 and HCFG.get("capped", True):
    # the cap's plane from its faces' own normals (area-weighted, the outliers dropped twice): a fit
    # to positions alone is skewed by the throat end, where most small faces sit
    _N = np.array([f.normal[:] for f in _cand]); _A = np.array([f.calc_area() for f in _cand])
    _P = np.array([f.calc_center_median()[:] for f in _cand])
    _w = np.ones(len(_cand), bool)
    for _ in range(3):
        _nrm = (_N[_w] * _A[_w, None]).sum(0); _nrm /= np.linalg.norm(_nrm)
        _w = _N @ _nrm > 0.85
    _c0 = (_P[_w] * _A[_w, None]).sum(0) / _A[_w].sum()
    if _nrm[2] < -0.5:                                    # facing down (tilted at most 60 degrees)
        _cap = [f for f in bm.faces if f.calc_center_median().z < _hd - 0.02
                and abs(float(np.dot(np.array(f.calc_center_median()[:]) - _c0, _nrm))) < 0.008
                and float(np.dot(np.array(f.normal[:]), _nrm)) > 0.8]
        # the cap is not quite flat (it bends down behind the chin): grown from the plane over its
        # neighbours that still face down and lie inside the neck's column, never out to the chin
        _cs = set(_cap); _st = list(_cap)
        while _st:
            for e in _st.pop().edges:
                for g in e.link_faces:
                    if g in _cs or g.normal.z > -0.2: continue
                    gc = g.calc_center_median()
                    if gc.z > _hd - 0.03 or gc.y < NECK_Y - 0.05 or math.hypot(gc.x, gc.y - NECK_Y) > 0.07: continue
                    _cs.add(g); _st.append(g)
        _cap = list(_cs)
        NECK_CAP = len(_cap)
        bmesh.ops.delete(bm, geom=_cap, context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bm.faces.ensure_lookup_table(); bm.verts.ensure_lookup_table()
_rim = []
for e in bm.edges:
    if not e.is_boundary: continue
    v0, v1 = e.verts
    if max(v0.co.z, v1.co.z) > _hd + 0.02 or max(v0.co.z, v1.co.z) < Z_CUT + 0.004: continue
    if max(math.hypot(v.co.x, v.co.y - NECK_Y) for v in e.verts) > 0.11: continue
    _rim.append(e)      # (the scan was closed: an open edge this low is the rim the cap left)
NSTEP = 8
_chain = {}
def chain(v):
    if v in _chain: return _chain[v]
    if v.co.z < _ZEND + 0.004: _chain[v] = [v] * (NSTEP + 1); return _chain[v]
    q_top = seat(v.co, off=0.0)
    off_top = 0.0 if q_top is None else math.hypot(v.co.x, v.co.y - NECK_Y) - math.hypot(q_top.x, q_top.y - NECK_Y)
    out = [v]
    for k in range(1, NSTEP + 1):
        t = k / NSTEP; s = t * t * (3 - 2 * t)
        p = v.co.copy(); p.z = v.co.z + (_ZEND - v.co.z) * t
        q = seat(p, off=0.0)
        if q is None: out.append(out[-1]); continue
        d = Vector((q.x, q.y - NECK_Y, 0.0)); d.normalize()
        r_here = math.hypot(q.x, q.y - NECK_Y) + off_top * (1 - s) + 0.0015 * s
        out.append(bm.verts.new((d.x * r_here, NECK_Y + d.y * r_here, p.z)))
    _chain[v] = out; return out
_new_faces = []
for e in _rim:
    f = e.link_faces[0]
    lp = next(l for l in f.loops if l.edge == e)        # the face runs a -> b along the edge
    va, vb = lp.vert, lp.link_loop_next.vert
    A, Bc = chain(va), chain(vb)
    for k in range(NSTEP):
        ring = [Bc[k], A[k], A[k + 1], Bc[k + 1]]
        uniq = []
        for v in ring:
            if v not in uniq: uniq.append(v)
        if len(uniq) < 3: continue
        try: nf = bm.faces.new(uniq)
        except ValueError: continue
        nf[lay] = 1; _new_faces.append(nf)
        for l in nf.loops: l[uvk].uv = _uv_skin
NECK_EXTENDED = {"cap_faces": NECK_CAP, "rim_edges": len(_rim), "faces": len(_new_faces)}
bm.faces.ensure_lookup_table(); bm.verts.ensure_lookup_table()
skin_geom = [f for f in bm.faces if f[lay] == 1]
skin_geom = skin_geom + list({e for f in skin_geom for e in f.edges}) + list({v for f in skin_geom for v in f.verts})
bmesh.ops.bisect_plane(bm, geom=skin_geom, dist=1e-7, plane_co=(0, 0, Z_CUT), plane_no=(0, 0, 1), clear_inner=True)
# Below the cut only long hair may stay (head.long_hair, e.g. the MC's ponytail). Anything else down there is
# what Meshy put under the head (a collar, a hood, shoulders) and would hang over the outfit.
LONG_HAIR = bool(HCFG.get("long_hair", False))
if not LONG_HAIR:
    collar = []
    for f in bm.faces:
        c = f.calc_center_median()
        if c.z < Z_CUT:
            collar.append(f)
        elif c.z < _hd - 0.005 and c.y > NECK_Y - 0.01:
            q = seat(c, off=0.0)
            # standing off the body's neck: a collar or hood (not skin coloured), or, when skin coloured,
            # only far off (5 cm). A thick neck's real nape stands 3-4.5 cm off the library body's neck
            # (Justice, 2026-12-10): dropping it as collar left a hole at the back of the neck.
            ex = None if q is None else math.hypot(c.x, c.y - NECK_Y) - math.hypot(q.x, q.y - NECK_Y)
            if ex is not None and ex > (0.050 if f[lay] == 1 else 0.018):
                collar.append(f)
    bmesh.ops.delete(bm, geom=collar, context="FACES")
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
lo = hi.copy(); lo.data = hi.data.copy(); sc.collection.objects.link(lo); lo.name = f"{CID}_Head"
bpy.context.view_layer.objects.active = lo; lo.select_set(True)
TRIS = int(os.environ.get("TRIS", HCFG.get("tris", 16000)))
ntri = sum(len(p.vertices) - 2 for p in lo.data.polygons)
# Curls are dense and noisy, so one collapse over everything spends the budget on them and
# flattens the face: skin and hair are decimated separately, each to its own budget.
fsk = np.zeros(len(lo.data.polygons), np.int32); lo.data.attributes["is_skin"].data.foreach_get("value", fsk)
skin_v = np.zeros(len(lo.data.vertices))
for poly in lo.data.polygons:
    if fsk[poly.index]:
        for vi in poly.vertices: skin_v[vi] = 1.0
# split into skin and hair, decimate each to its own budget, join back (hair overlaps the hairline)
SKIN_T = int(os.environ.get("SKIN_TRIS", HCFG.get("skin_tris", 9000))); HAIR_T = TRIS - SKIN_T
bm = bmesh.new(); bm.from_mesh(lo.data); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
face_skin = [bool(fsk[f.index]) for f in bm.faces]
# Expand skin 2 topological rings under the hairline (above head bone) so separate skin/hair decimation
# never opens triangular sky-slits or temple shards between the skin and hair boundaries.
skin_expand = list(face_skin)
for _ in range(2):
    edge_v = {v.index for f in bm.faces if skin_expand[f.index] for v in f.verts}
    for f in bm.faces:
        if not skin_expand[f.index] and f.calc_center_median().z > _hd + 0.015:
            if any(v.index in edge_v for v in f.verts):
                skin_expand[f.index] = True
bm.free()
hair = lo.copy(); hair.data = lo.data.copy(); sc.collection.objects.link(hair)
def keep_faces(ob, want, mask=None):
    m_ = face_skin if mask is None else mask
    b2 = bmesh.new(); b2.from_mesh(ob.data); b2.faces.ensure_lookup_table()
    bmesh.ops.delete(b2, geom=[f for f in b2.faces if m_[f.index] != want], context="FACES")
    bmesh.ops.delete(b2, geom=[v for v in b2.verts if not v.link_faces], context="VERTS")
    b2.to_mesh(ob.data); b2.free()
keep_faces(lo, True, mask=skin_expand); keep_faces(hair, False, mask=face_skin)
# Clean stray hair scraps before decimation: drop low nape/behind-ear specks when not long_hair,
# and drop small disconnected islands (<250 faces) that otherwise create shards at temples and ears.
if len(hair.data.polygons):
    bh = bmesh.new(); bh.from_mesh(hair.data); bh.faces.ensure_lookup_table()
    if not LONG_HAIR:
        low_h = [f for f in bh.faces if f.calc_center_median().z < _hd - 0.010]
        if low_h: bmesh.ops.delete(bh, geom=low_h, context="FACES")
    bh.faces.ensure_lookup_table()
    seen_h = set(); drop_h = []
    for f0 in bh.faces:
        if f0.index in seen_h: continue
        comp = [f0]; st = [f0]; seen_h.add(f0.index)
        while st:
            f = st.pop()
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen_h: seen_h.add(g.index); st.append(g); comp.append(g)
        if len(comp) < 250: drop_h.extend(comp)
    if drop_h: bmesh.ops.delete(bh, geom=drop_h, context="FACES")
    bmesh.ops.delete(bh, geom=[v for v in bh.verts if not v.link_faces], context="VERTS")
    bh.to_mesh(hair.data); bh.free()
for ob, budget in ((lo, SKIN_T), (hair, HAIR_T)):
    nt_ = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if nt_ == 0: continue
    bpy.ops.object.select_all(action="DESELECT"); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    m = ob.modifiers.new("dec", "DECIMATE"); m.ratio = min(1.0, budget / nt_); m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier="dec")
    # Dense Meshy curl shells have many non-manifold seams/islands that stall collapse well above budget.
    # Gently weld close curl vertices and re-decimate; if still over budget, voxel-remesh into a clean
    # manifold curl cap (color + normals are baked from hi_hair right below) and decimate to exact budget.
    remeshed_hair = False
    if ob is hair:
        for weld_d in (0.0015, 0.0025):
            nt_now = sum(len(p.vertices) - 2 for p in ob.data.polygons)
            if nt_now <= int(budget * 1.08): break
            b_w = bmesh.new(); b_w.from_mesh(ob.data)
            bmesh.ops.remove_doubles(b_w, verts=b_w.verts, dist=weld_d)
            b_w.to_mesh(ob.data); b_w.free()
            nt_now = sum(len(p.vertices) - 2 for p in ob.data.polygons)
            if nt_now > int(budget * 1.05):
                m2 = ob.modifiers.new("dec2", "DECIMATE"); m2.ratio = min(1.0, budget / nt_now); m2.use_collapse_triangulate = True
                bpy.ops.object.modifier_apply(modifier="dec2")
        nt_now = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        # `head.hair_remesh: true` forces the voxel cap: tight coils collapse into shards at any game budget
        # (Mookie, 2026-12-11), while the voxel cap keeps the volume and the baked normal map keeps the coils.
        if nt_now > int(budget * 1.15) or HCFG.get("hair_remesh", False):
            rm = ob.modifiers.new("rm", "REMESH"); rm.mode = "VOXEL"; rm.voxel_size = 0.004; rm.use_smooth_shade = True
            bpy.ops.object.modifier_apply(modifier="rm")
            remeshed_hair = True
            nt_now = sum(len(p.vertices) - 2 for p in ob.data.polygons)
            if nt_now > budget:
                m3 = ob.modifiers.new("dec3", "DECIMATE"); m3.ratio = min(1.0, budget / nt_now); m3.use_collapse_triangulate = True
                bpy.ops.object.modifier_apply(modifier="dec3")
        # Drop any tiny stray islands left after decimation/remesh (clean hairline & temple edges)
        bh2 = bmesh.new(); bh2.from_mesh(ob.data); bh2.faces.ensure_lookup_table()
        seen2 = set(); drop2 = []
        for f0 in bh2.faces:
            if f0.index in seen2: continue
            comp = [f0]; st = [f0]; seen2.add(f0.index)
            while st:
                f = st.pop()
                for e in f.edges:
                    for g in e.link_faces:
                        if g.index not in seen2: seen2.add(g.index); st.append(g); comp.append(g)
            if len(comp) < 40: drop2.extend(comp)
        if drop2:
            bmesh.ops.delete(bh2, geom=drop2, context="FACES")
            bmesh.ops.delete(bh2, geom=[v for v in bh2.verts if not v.link_faces], context="VERTS")
        bh2.to_mesh(ob.data); bh2.free()
    # all triangles (the plane cut leaves quads and n-gons on the ring; the seam fade paints triangles)
    b3 = bmesh.new(); b3.from_mesh(ob.data); bmesh.ops.triangulate(b3, faces=b3.faces[:])
    if ob is lo:
        # Remove needle-like boundary sliver triangles above the neck seam (prevents nape/ear shards)
        slivers = []
        for f in b3.faces:
            if any(e.is_boundary for e in f.edges) and f.calc_center_median().z > Z_CUT + 0.015:
                lens = [e.calc_length() for e in f.edges]
                if max(lens) > 4.5 * max(min(lens), 1e-6):
                    slivers.append(f)
        if slivers:
            bmesh.ops.delete(b3, geom=slivers, context="FACES")
            bmesh.ops.delete(b3, geom=[v for v in b3.verts if not v.link_faces], context="VERTS")
    b3.to_mesh(ob.data); b3.free()
    # glTF import marks Meshy's old normal splits as sharp edges; after welding they facet the skin
    for at in ("sharp_edge", "sharp_face"):
        if at in ob.data.attributes: ob.data.attributes.remove(ob.data.attributes[at])
    hs = float(os.environ.get("HAIR_SMOOTH", HCFG.get("hair_smooth", 0.45 if remeshed_hair else 0.0)))
    if ob is hair and hs > 0:
        # decimated curls are thin, sharp-edged sheets (read as shards): rounded off, volume kept;
        # the curl detail comes back from the baked normal map
        sm = ob.modifiers.new("sm", "LAPLACIANSMOOTH"); sm.lambda_factor = hs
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
RESB = int(os.environ.get("HEAD_TEX", 1024))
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
        img.filepath_raw = os.path.join(TEXDIR, f"{img.name.lower()}.png"); img.file_format = "PNG"; img.save()
    nt.links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(tn.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
bake_part(lo, hi_skin, f"{CID}_HeadSkin", 0.55)
if len(hair.data.polygons): bake_part(hair, hi_hair, f"{CID}_HeadHair", 0.8)
for o in (hi_skin, hi_hair): bpy.data.objects.remove(o)
# ---- seam colour: over the lowest 3 cm of the head's neck, its colour fades into the body's own
# skin colour at the ring (painted into the head's colour texture, triangle by triangle)
def img_arr(img):
    w_, h_ = img.size; a_ = np.empty(w_ * h_ * 4, np.float32); img.pixels.foreach_get(a_); return a_.reshape(h_, w_, 4)
# the body's skin is this face's own colour (library bodies are untextured): read from the baked
# skin texture just above the cut, and given to the body as a flat skin material
_HI0 = img_arr(bpy.data.images[f"{CID}_HeadSkin_BaseColor"]); _hh0, _hw0 = _HI0.shape[:2]; _huv0 = lo.data.uv_layers.active.data
_ring = [_HI0[min(_hh0 - 1, int(_huv0[li].uv[1] * _hh0)), min(_hw0 - 1, int(_huv0[li].uv[0] * _hw0)), :3]
         for poly in lo.data.polygons if Z_CUT + 0.01 < poly.center.z < Z_CUT + 0.04 for li in poly.loop_indices]
# only ring pixels that look like this face's skin count (a collar or hair at the ring must not set the
# body's colour): the reference is the baked skin round the nose
_face = [_HI0[min(_hh0 - 1, int(_huv0[li].uv[1] * _hh0)), min(_hw0 - 1, int(_huv0[li].uv[0] * _hw0)), :3]
         for poly in lo.data.polygons if (poly.center - Vector(_nose)).length < 0.035 for li in poly.loop_indices]
_fref = np.median(np.array(_face), 0) if _face else None
_ring = np.array(_ring); _n_ring = len(_ring)
if _fref is not None:
    _ok = np.linalg.norm(_ring - _fref, axis=1) < max(0.06, 0.35 * float(np.linalg.norm(_fref)))
    _ring = _ring[_ok] if _ok.mean() > 0.2 else np.array([_fref])
SKIN_FROM = {"face_px": len(_face), "ring_px": int(len(_ring))}
# The face's own skin sets the body's colour (the acceptance criterion: body skin matches the face). The neck
# ring is only the fallback: on the dry run it read lighter than the face even after filtering.
# Blender's pixel buffer of a byte (PNG) image holds the stored sRGB values, not linear ones (measured
# 2026-12-09: buffer median 0.467 vs PNG 0.482). Reading it as linear made the body's neck and the seam
# fade about 50% lighter than the face, the pale band at every grafted neck.
BODY_RGB = _fref if _fref is not None else np.median(_ring, 0)        # sRGB, as the PNG stores it
_lin = np.where(BODY_RGB <= 0.04045, BODY_RGB / 12.92, ((BODY_RGB + 0.055) / 1.055) ** 2.4)   # material: linear
skin_mat = bpy.data.materials.new(f"{CID}_Skin"); skin_mat.use_nodes = True
_b = next(n for n in skin_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
_b.inputs["Base Color"].default_value = (*_lin, 1.0); _b.inputs["Roughness"].default_value = 0.55
body.data.materials.clear(); body.data.materials.append(skin_mat)
# the fade is done on the saved PNG (sRGB, rows top-down) with PIL and reloaded: Blender's in-memory
# bake buffer is linear and writing it back changed the whole head's brightness
from PIL import Image as PILImage
himg = bpy.data.images[f"{CID}_HeadSkin_BaseColor"]; HPATH = bpy.path.abspath(himg.filepath_raw)
HI = np.asarray(PILImage.open(HPATH).convert("RGB")).astype(np.float32) / 255.0; hh, hw = HI.shape[:2]
nimg = bpy.data.images[f"{CID}_HeadSkin_Normal"]; NPATH = bpy.path.abspath(nimg.filepath_raw)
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
bpy.ops.object.select_all(action="DESELECT"); lo.select_set(True); bpy.context.view_layer.objects.active = lo
if len(hair.data.polygons): hair.select_set(True); bpy.ops.object.join()
else: bpy.data.objects.remove(hair)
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
HAIR_V = {vi for poly in lo.data.polygons if lo.data.materials[poly.material_index].name.startswith(f"{CID}_HeadHair") for vi in poly.vertices}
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
print("HEAD", json.dumps({"z_cut": round(Z_CUT, 4), "neck_extended": NECK_EXTENDED, "skin_ref": np.round(SKIN_REF, 3).tolist(), "hair_ref": np.round(HAIR_REF, 3).tolist(), "bald": bool(BALD), "painted": NPAINT[:2], "nontri": len(NPAINT) - 2, "lo_name": lo.name, "zmin": round(min(v.co.z for v in lo.data.vertices), 4), "body_ring_rgb": np.round(BODY_RGB, 3).tolist(), "skin_from": {**SKIN_FROM, "ring_all": _n_ring}, "skin_vert_share": round(float(skin_v.mean()), 3), "tris": sum(len(p.vertices) - 2 for p in lo.data.polygons), "verts": len(lo.data.vertices),
                          "head_only_verts": headed, "mesh_fixed": bool(INVALID), "unweighted_verts": sum(1 for v in lo.data.vertices if not any(g.weight > 0 for g in v.groups)), "body_verts_left": len(body.data.vertices), "tex": RESB}))
