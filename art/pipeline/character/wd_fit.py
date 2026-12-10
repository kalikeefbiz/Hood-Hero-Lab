"""Wardrobe: dress a library body from the wardrobe catalogue.

Usage: python wd_fit.py -- body.blend character.json out.blend
  body.blend: the character's working body (GameRig + an hm08 BodyGame, possibly with the head grafted).
  character.json: its `outfit` list, e.g. [{"garment": "tee-crew-v1", "tint": "#1b1b1b"}, ...].
Env: HM08_SRC (the hm08 body whose positions the garments are rebuilt on; default: character.json `body.file`).

Steps, per garment in layer order (`art/wardrobe/catalog.json`):
1. **Follow the body:** the change from the garment's source body to this body (per hm08 vertex,
   smoothed `fit.body_smooth` passes, default 30) moves each garment vertex through its anchors
   (`wardrobe_lib.body_field`, `follow`). Every garment from one source body gets the same field, so
   layers keep their spacing.
2. **Clear:** pushed out to the garment's clearance from the body and every lower layer (`push_clear`).
3. **Tint** (optional): the base colour is recoloured keeping its light and dark detail (value relative
   to the texture's median times the tint). Normal and ORM maps are kept.
4. **Skin:** trouser hems marked `hem_follow_foot` [rise, share] blend onto the foot (a flexing shoe
   stays under the stacked hem). Otherwise the garment keeps its own vertex groups (bone names are the canonical skeleton's) and gets
   an Armature modifier on GameRig.
Prints FIT json with, per garment, the vertices still too close after clearing and the vertices inside
the body, measured independently of the clearing (both must be 0)."""
import bpy, sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wardrobe_lib as W
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
body_blend, char_json, out = sys.argv[sys.argv.index("--") + 1:][:3]
C = json.load(open(char_json)); CAT = json.load(open(os.path.join(ROOT, "art/wardrobe/catalog.json")))["garments"]
cid = C["id"]; TEXDIR = os.path.join(os.path.dirname(os.path.abspath(char_json)), "work", "textures"); os.makedirs(TEXDIR, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=body_blend)
rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"; bpy.context.view_layer.update()
body = bpy.data.objects["BodyGame"]
hm08 = os.environ.get("HM08_SRC") or os.path.join(ROOT, C["body"]["file"])
if os.path.abspath(hm08) == os.path.abspath(bpy.data.filepath):
    ref = body.copy(); ref.data = body.data.copy(); ref.modifiers.clear()
else:
    with bpy.data.libraries.load(hm08) as (s, d): d.objects = ["BodyGame"]
    ref = d.objects[0]
ref.name = "_HM08"
assert len(ref.data.vertices) == W.HM08_VERTS
mw = np.array(ref.matrix_world)
P = W.mesh_arrays(ref) @ mw[:3, :3].T + mw[:3, 3]
P = P * float(bpy.context.scene.get("height_scale", 1.0))          # the same scale ch0_body.py applied
Tall = W.triangles(ref); Ebody = W.edges(ref)
BODY_SMOOTH = int(C.get("fit", {}).get("body_smooth", 30))

def hex_rgb(h):
    h = h.lstrip("#"); c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)       # sRGB -> linear

def tint_image(img, rgb, name):
    w, h = img.size; px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(-1, 4)
    lin = np.where(px[:, :3] <= 0.04045, px[:, :3] / 12.92, ((px[:, :3] + 0.055) / 1.055) ** 2.4)
    lum = lin @ np.array([0.2126, 0.7152, 0.0722]); m = np.median(lum[lum > 0.002]) if (lum > 0.002).any() else 1
    rel = np.clip(lum / m, 0, 3)[:, None]
    new = np.clip(rel * rgb, 0, 1)
    srgb = np.where(new <= 0.0031308, new * 12.92, 1.055 * new ** (1 / 2.4) - 0.055)
    out = bpy.data.images.new(name, w, h, alpha=True); px[:, :3] = srgb; out.pixels.foreach_set(px.ravel())
    out.filepath_raw = os.path.join(TEXDIR, name + ".png"); out.file_format = "PNG"; out.save(); out.pack()
    return out

def clear_garment(garment, obstacles, gap, **limits):
    left = W.push_clear(garment, obstacles, gap, **limits)
    if left:
        # Give crowded seams a second solve at the same separation distance.
        left = W.push_clear(garment, obstacles, gap, iters=28, spread=5, **limits)
    return left


placed = []; report = {}; FIELDS = {}
BONES = [b.name for b in rig.data.bones]; BODY_FW = W.face_weights(body, BONES)
outfit = sorted(enumerate(C["outfit"]), key=lambda entry: CAT[entry[1]["garment"]]["layer"])
for index, item in outfit:
    gid = item["garment"]; meta = CAT[gid]; folder = os.path.join(ROOT, "art/wardrobe", gid)
    B = np.load(os.path.join(folder, "binding.npz"))
    with bpy.data.libraries.load(os.path.join(folder, f"{gid}.blend")) as (s, d): d.objects = list(meta["objects"])
    objs = []
    for g in d.objects:
        bpy.context.scene.collection.objects.link(g)
        b = {k: B[f"{g.name}:{k}"] for k in ("tri", "bary", "loc", "w")}
        G0 = W.mesh_arrays(g) @ np.array(g.matrix_world)[:3, :3].T + np.array(g.matrix_world)[:3, 3]
        if gid not in FIELDS: FIELDS[gid] = W.body_field(B["srcP"].astype(np.float64), P, Ebody, BODY_SMOOTH)
        D = W.follow(b, FIELDS[gid])
        G = G0 + D
        g.matrix_world.identity(); g.data.vertices.foreach_set("co", G.ravel()); g.data.update()
        g.name = f"{cid}_{g.name.split('_', 1)[1] if g.name.startswith('MC_') else g.name}"
        objs.append(g)
    if item.get("tint"):
        rgb = hex_rgb(item["tint"]); done = {}
        for g in objs:
            for mi, mat in enumerate(g.data.materials):
                key = mat.name
                if key not in done:
                    m2 = mat.copy(); m2.name = f"{cid}_{gid}_{mat.name}"
                    for n in m2.node_tree.nodes:
                        if n.type == "TEX_IMAGE" and any(l.to_socket.name == "Base Color" for l in n.outputs[0].links):
                            n.image = tint_image(n.image, rgb, f"{cid}_{gid}_basecolor")
                    done[key] = m2
                g.data.materials[mi] = done[key]
    left = 0
    under = [o for o in placed if CAT[o["garment"]]["kind"] in meta["over"]]
    clear_by_kind = meta.get("clear_over_by_kind", {})
    lower_layers = {}
    for obstacle in under:
        kind = CAT[obstacle["garment"]]["kind"]
        gap = clear_by_kind.get(kind, meta.get("clear_over", 0.002))
        lower_layers.setdefault(gap, []).append(obstacle)
    for g in (objs if not os.environ.get("NOPUSH") else []):
        left += clear_garment(g, [body], meta["clear"], compat=(W.weight_matrix(g, BONES), [BODY_FW]))
        for gap, obstacles in lower_layers.items():
            left += clear_garment(g, obstacles, gap, faces_ok=[W.outward_faces(o, body) for o in obstacles])
        # A thin lower layer (a chain under a jacket collar) has faces pointing every way, so clearing it can
        # nudge a vertex back into the neck. The body has the last word.
        if lower_layers and W.inside_count(g, body):
            left += clear_garment(g, [body], meta["clear"], compat=(W.weight_matrix(g, BONES), [BODY_FW]))
    hf = item.get("hem_follow_foot", meta.get("hem_follow_foot"))      # a character may override it
    if meta["kind"] == "bottoms" and hf:
        for g in objs: W.hem_follow_foot(g, rig, *hf)
    if meta["kind"] == "bottoms":
        for layer in under:
            if CAT[layer["garment"]]["kind"] == "underwear":
                for g in objs:
                    W.follow_covering_layer(layer, g, BONES)
    # A belt cinches what it goes over (catalogue `carry_under`): the trousers' waistband under it takes the
    # belt's weights, so the two move as one, and underwear covered by the trousers follows them again. Without
    # it the baggy jeans' waist rode out through the belt (33 verts in Idle) and the boxers through the jeans
    # in Run (27), on Quanny.
    if meta.get("carry_under"):
        for layer in under:
            for g in objs: W.follow_covering_layer(layer, g, BONES)
            for uw in placed:
                if CAT[uw["garment"]]["kind"] == "underwear" and "underwear" in CAT[layer["garment"]].get("over", []):
                    W.follow_covering_layer(uw, layer, BONES, near_gap=0.04)
    for source_name, g in zip(meta["objects"], objs):
        g.parent = rig; m = g.modifiers.new("Armature", "ARMATURE"); m.object = rig
        g["garment"] = gid; g["covers"] = json.dumps(meta["covers"])
        if item.get("prints"):
            g["print_outfit_entry"] = index
            g["print_source_object"] = source_name
    # Catalogue `hide_under`: a garment (the chain) loses the parts that a worn garment of those kinds (an
    # open jacket) covers behind the front of the neck, i.e. under its collar, which otherwise poke through it.
    # Either order: this garment hides under one already worn, or covers one already worn that hides under it.
    hidden = {}
    # The neck's centre line (neck_01 runs up and forward from the shoulders): behind it, at each height, is
    # the back of the neck, where a collar hides a chain.
    n0 = rig.matrix_world @ rig.data.bones["neck_01"].head_local; n1 = rig.matrix_world @ rig.data.bones["neck_01"].tail_local
    neck_y = lambda z: n0.y + (n1.y - n0.y) * min(1.0, max(0.0, (z - n0.z) / max(1e-6, n1.z - n0.z)))
    # `hide_under`: {"kinds": [...], "behind_neck": bool, "reach", "margin", "keep_band"} (wardrobe_lib.hide_covered).
    def hide(me, cover, rule):
        return W.hide_covered(me, cover, body, reach=rule.get("reach", 0.06), margin=rule.get("margin", 0.025),
                              keep_band=rule.get("keep_band", 0.0), front_y=neck_y if rule.get("behind_neck") else None)
    rule = meta.get("hide_under")
    for cover in [o for o in placed if rule and CAT[o["garment"]]["kind"] in rule["kinds"]]:
        for g in objs: hidden[f"{g.name} under {cover.name}"] = hide(g, cover, rule)
    for under_me in [o for o in placed if meta["kind"] in (CAT[o["garment"]].get("hide_under") or {}).get("kinds", [])]:
        for g in objs: hidden[f"{under_me.name} under {g.name}"] = hide(under_me, g, CAT[under_me["garment"]]["hide_under"])
    placed += objs
    report[gid] = {"objects": [g.name for g in objs], "too_close_after": left,
                   "inside_body": sum(W.inside_count(g, body) for g in objs)}
    if hidden: report[gid]["hidden_under"] = hidden
bpy.data.objects.remove(ref)
bpy.context.scene["outfit"] = json.dumps(C["outfit"])
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("FIT", json.dumps(report))
