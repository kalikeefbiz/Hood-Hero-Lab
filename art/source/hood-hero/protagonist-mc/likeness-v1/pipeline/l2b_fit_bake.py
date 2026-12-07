"""Likeness step 2b: fit the body's face to the aligned scan, then bake his skin and face texture.

Usage: python l2b_fit_bake.py -- body.blend scan_aligned.blend out.blend out_texture.png

1. Face shape: each face vertex of BodyGame (front of the head, chin to brow, with soft edges) moves
   toward the nearest scan surface. Moves over 12 mm are dropped: there the scan shows hair, not skin.
   The move field is smoothed over the mesh so no single vertex jumps. Eyeballs and other
   loose parts move rigidly with the eyelids around them.
2. Texture (2048 px on the body's own UVs). Three Cycles bakes:
   - the scan's colour onto the body (selected to active);
   - where the scan was hit;
   - a head weight that fades out down the neck.
   Final = the scan colour on the head, fading into an even skin tone sampled from his cheeks
   everywhere else.
The skin material goes onto BodyGame. Prints FIT json."""
import bpy, sys, json, numpy as np, bmesh
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
body_blend, scan_blend, out_blend, out_png = a
RES = 2048
bpy.ops.wm.open_mainfile(filepath=body_blend)
with bpy.data.libraries.load(scan_blend) as (src, dst): dst.objects = ["SCAN"]
scan = dst.objects[0]; bpy.context.scene.collection.objects.link(scan)
body = bpy.data.objects["BodyGame"]; rig = bpy.data.objects["GameRig"]
rig.data.pose_position = "REST"
me = body.data; n = len(me.vertices)
V = np.array([v.co[:] for v in me.vertices])
nose = V[np.argmin(np.where(V[:, 2] > 1.55, V[:, 1], 9))]

def ss(x, e0, e1):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

# --- 1. face fit ---------------------------------------------------------------------------
dg = bpy.context.evaluated_depsgraph_get()
bvh = BVHTree.FromObject(scan, dg)
w = ss(V[:, 2], nose[2] - 0.115, nose[2] - 0.09) * (1 - ss(V[:, 2], nose[2] + 0.045, nose[2] + 0.07)) \
    * (1 - ss(V[:, 1], nose[1] + 0.07, nose[1] + 0.10)) * (1 - ss(np.abs(V[:, 0]), 0.055, 0.075))
D = np.zeros_like(V)
for i in np.nonzero(w > 0)[0]:
    hit = bvh.find_nearest(V[i])
    if hit[0] is not None and hit[3] < 0.012: D[i] = np.array(hit[0]) - V[i]
    else: w[i] = 0
# loose parts (eyes, teeth...) move rigidly with the mean move of the face around them
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
comp = -np.ones(n, int); c = 0
for v0 in bm.verts:
    if comp[v0.index] >= 0: continue
    st = [v0]; comp[v0.index] = c
    while st:
        v = st.pop()
        for e in v.link_edges:
            o = e.other_vert(v)
            if comp[o.index] < 0: comp[o.index] = c; st.append(o)
    c += 1
main = np.bincount(comp).argmax()
nbr = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]
Dw = D * w[:, None]
for it in range(6):                                   # smooth the move field (main skin only)
    Dn = Dw.copy()
    for i in np.nonzero((w > 0) | (np.abs(Dw).sum(1) > 0))[0]:
        if comp[i] == main and nbr[i]: Dn[i] = 0.5 * Dw[i] + 0.5 * Dw[nbr[i]].mean(0)
    Dw = Dn
skin = np.nonzero(comp == main)[0]
moved_loose = 0
for k in range(c):
    if k == main: continue
    idx = np.nonzero(comp == k)[0]; ctr = V[idx].mean(0)
    if ctr[2] < nose[2] - 0.12: continue
    near = skin[np.linalg.norm(V[skin] - ctr, axis=1) < 0.03]
    if len(near): Dw[idx] = Dw[near].mean(0); moved_loose += 1
V2 = V + Dw
me.vertices.foreach_set("co", V2.ravel()); me.update()
for kb in (me.shape_keys.key_blocks if me.shape_keys else []): pass

# --- 2. bakes ------------------------------------------------------------------------------
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 4; sc.cycles.device = "CPU"
sc.render.bake.margin = 8
def new_img(name):
    im = bpy.data.images.new(name, RES, RES, alpha=False, float_buffer=False); return im
mat = bpy.data.materials.new("MC_Skin"); mat.use_nodes = True; nt = mat.node_tree
tex = nt.nodes.new("ShaderNodeTexImage"); nt.nodes.active = tex
me.materials.clear(); me.materials.append(mat)
def bake(kind, img, selected):
    tex.image = img; nt.nodes.active = tex
    bpy.ops.object.select_all(action="DESELECT"); body.select_set(True)
    if selected: scan.select_set(True)
    bpy.context.view_layer.objects.active = body
    kw = dict(type=kind, use_selected_to_active=selected, margin=8)
    if selected: kw.update(cage_extrusion=0.012, max_ray_distance=0.03)
    if kind == "DIFFUSE": kw.update(pass_filter={"COLOR"})
    bpy.ops.object.bake(**kw)
    return np.array(img.pixels[:]).reshape(RES, RES, 4)[..., :3]
col = bake("DIFFUSE", new_img("scan_col"), True)
# hit mask: the scan emits white
smats = list(scan.data.materials)
wm = bpy.data.materials.new("white"); wm.use_nodes = True
em = wm.node_tree.nodes.new("ShaderNodeEmission"); em.inputs[0].default_value = (1, 1, 1, 1)
wm.node_tree.links.new(em.outputs[0], wm.node_tree.nodes["Material Output"].inputs[0])
scan.data.materials.clear(); scan.data.materials.append(wm)
hit = bake("EMIT", new_img("hit"), True)[..., 0]
# head weight as a colour attribute, emitted by the body itself
hw = ss(V2[:, 2], nose[2] - 0.115, nose[2] - 0.075)   # fades out well above where the scan is cut off
at = me.color_attributes.new("headw", "FLOAT_COLOR", "POINT")
at.data.foreach_set("color", np.repeat(hw, 4).astype(np.float32))
ca = nt.nodes.new("ShaderNodeVertexColor"); ca.layer_name = "headw"
emb = nt.nodes.new("ShaderNodeEmission"); nt.links.new(ca.outputs[0], emb.inputs[0])
nt.links.new(emb.outputs[0], nt.nodes["Material Output"].inputs[0])
hwi = bake("EMIT", new_img("headw"), False)[..., 0]

# --- 3. compose ----------------------------------------------------------------------------
hitb = (hit > 0.5).astype(float)
for _ in range(12):                                   # soften the scan's edge (box blur, 25 px)
    hitb = (hitb + np.roll(hitb, 2, 0) + np.roll(hitb, -2, 0) + np.roll(hitb, 2, 1) + np.roll(hitb, -2, 1)) / 5
hitb = np.minimum(hitb * (hit > 0.5), 1)
m = np.clip(hwi * hitb, 0, 1)[..., None]
lum = col.mean(-1)
skinlike = (hit > 0.5) & (col[..., 0] > col[..., 1]) & (col[..., 1] > col[..., 2]) & (lum > 0.25) & (lum < 0.75)
# the body tone is taken from the lower face and neck (where it meets the body), not the cheeks
low = (hwi > 0.2) & (hwi < 0.9)
tone = np.median(col[skinlike & low], axis=0) if (skinlike & low).sum() > 500 else np.median(col[skinlike & (hwi > 0.99)], axis=0)
cheek = skinlike
dark = (hit > 0.5) & (hwi > 0.99) & (lum < 0.12)
hair_col = np.median(col[dark], axis=0) if dark.sum() > 100 else np.array([0.05, 0.035, 0.03])
rng = np.random.default_rng(7)
base = tone[None, None, :] * (1 + 0.025 * rng.standard_normal((RES, RES, 1)))
# scalp the scan never reached (inside the ponytail): hair colour, so no bare skin shows through
scalp = ((hwi > 0.99) & (hit < 0.5))[..., None]
base = np.where(scalp, hair_col[None, None, :], base)
final = np.clip(base * (1 - m) + col * m, 0, 1)
out = new_img("MC_Skin_BaseColor")
out.pixels.foreach_set(np.concatenate([final, np.ones((RES, RES, 1))], -1).ravel().astype(np.float32))
out.filepath_raw = out_png; out.file_format = "PNG"; out.save()
# --- 4. the shipping material -------------------------------------------------------------
for nd in list(nt.nodes):
    if nd.type not in ("OUTPUT_MATERIAL",): nt.nodes.remove(nd)
bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled"); t2 = nt.nodes.new("ShaderNodeTexImage")
t2.image = bpy.data.images.load(out_png); bsdf.inputs["Roughness"].default_value = 0.55
nt.links.new(t2.outputs[0], bsdf.inputs["Base Color"]); nt.links.new(bsdf.outputs[0], nt.nodes["Material Output"].inputs[0])
me.color_attributes.remove(me.color_attributes["headw"])
bpy.data.objects.remove(scan)
for im in list(bpy.data.images):
    if im.users == 0: bpy.data.images.remove(im)
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=out_blend, compress=True)
mv = np.linalg.norm(Dw, axis=1)
print("FIT", json.dumps({"face_verts_moved": int((mv > 1e-4).sum()), "max_move_mm": round(float(mv.max()) * 1000, 1),
      "mean_move_mm": round(float(mv[mv > 1e-4].mean()) * 1000, 2), "loose_parts_moved": moved_loose,
      "skin_tone_rgb": [round(float(x), 3) for x in tone], "skin_hex": "#%02x%02x%02x" % tuple(int(x * 255) for x in tone),
      "texels_from_scan": int((m[..., 0] > 0.5).sum())}))
