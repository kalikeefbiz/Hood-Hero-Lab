"""Character step 3: the dressed character as a delivery GLB, its source scene and its manifest.

Usage: python ch3_export.py -- dressed.blend character.json delivery_dir
  dressed.blend: wd_fit.py's output (GameRig, BodyGame with the head grafted, the garments).
  delivery_dir:  art/incoming/<id>/ (made if missing).
Writes:
  <delivery>/source/<id>_source.blend   the full-detail scene, every library clip kept
  <delivery>/<id>_uncompressed.glb      the game copy before compression (build_character.py compresses it
                                        to <id>.glb and deletes this file)
  <delivery>/manifest.json              check-character.mjs's fields, filled from character.json and measured

Steps (generalised from the MC's c8_export.py and c9_game_lod.py):
1. **Regions:** the body is split by each vertex's strongest bone into Body_neck, Body_torso, Body_hips,
   Body_upperarm_l/r, Body_forearm_l/r, Body_hand_l/r, Body_thigh_l/r, Body_shin_l/r, Body_foot_l/r.
2. **Hidden skin removed:** every region a worn garment `covers` (catalogue) is deleted. An NPC's outfit is
   fixed, so skin that can never be seen is neither drawn nor able to poke through.
3. **Budget:** each garment is collapse-decimated by its catalogue `lod` ratio; the body's visible regions by
   `BODY_LOD`. If the total is still over the profile's triangle budget, every ratio but the head's is scaled
   down together until it fits. The head keeps its mesh: its lowest ring is fitted to the neck.
   Weights stay at most 4 per vertex, normalised.
4. **Clips:** only Idle, Walk and Run go in the game copy (the delivery contract); the city plays every other
   motion from the shared library through `retargetClip()`.
5. **Textures:** every garment texture is downscaled to `budget.garment_tex` (default 512), and the head's
   normal maps to `budget.head_normal_tex` (512: at 1024 they were 2 of a 3.6 MB file); the head's colour stays
   at its bake size (1024). Compression (KTX2, meshopt) is build_character.py's next step. Each clip's speed is measured from the planted
   foot (its backward speed while it is the lower foot and on the floor), not typed in.
Prints EXPORT json."""
import bpy, sys, os, json, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
src, cj, out_dir = sys.argv[sys.argv.index("--") + 1:][:3]
C = json.load(open(cj)); CID = C["id"]
CAT = json.load(open(os.path.join(ROOT, "art/wardrobe/catalog.json")))["garments"]
PROFILES = {"npc": 30000, "hero": 80000, "standard": 40000}
PROFILE = C.get("profile", "npc"); BUDGET = int(C.get("budget", {}).get("tris", PROFILES[PROFILE]))
BODY_LOD = float(C.get("budget", {}).get("body_lod", 0.8))
CLIPS = ("Idle", "Walk", "Run")
os.makedirs(os.path.join(out_dir, "source"), exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=src)
rig = bpy.data.objects["GameRig"]; body = bpy.data.objects["BodyGame"]
rig.animation_data_create(); rig.animation_data.action = None; rig.data.pose_position = "REST"; bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, "source", f"{CID}_source.blend"), compress=True)

def only(o):
    for x in bpy.context.view_layer.objects: x.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o
tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)

# ---- 1. regions ------------------------------------------------------------------------------
def region(bone):
    b = bone.lower()
    s = "l" if b.endswith("_l") or "_l_" in b else "r" if b.endswith("_r") or "_r_" in b else ""
    if b.startswith(("neck", "head")): return "neck"
    if b.startswith(("spine", "clavicle", "shoulder")): return "torso"
    if b.startswith(("pelvis", "hip")): return "hips"
    if b.startswith("upperarm"): return f"upperarm_{s}"
    if b.startswith(("lowerarm", "elbow")): return f"forearm_{s}"
    if b.startswith(("hand", "thumb", "index", "middle", "ring", "pinky")): return f"hand_{s}"
    if b.startswith("thigh"): return f"thigh_{s}"
    if b.startswith(("calf", "knee")): return f"shin_{s}"
    if b.startswith(("foot", "ball", "toe")): return f"foot_{s}"
    return "torso"
names = {g.index: g.name for g in body.vertex_groups}
me = body.data
dom = np.array([region(names[max(v.groups, key=lambda e: e.weight).group]) if v.groups else "torso" for v in me.vertices])
face_reg = []
for p in me.polygons:
    regs, cnt = np.unique(dom[list(p.vertices)], return_counts=True); face_reg.append(regs[np.argmax(cnt)])
face_reg = np.array(face_reg)

# ---- 2. hidden skin removed --------------------------------------------------------------------
garments = [o for o in bpy.data.objects if o.type == "MESH" and "garment" in o.keys()]
covered = sorted({r for g in garments for r in json.loads(g["covers"])})
only(body); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="DESELECT"); bpy.ops.object.mode_set(mode="OBJECT")
for p in me.polygons: p.select = face_reg[p.index] in covered
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.delete(type="FACE"); bpy.ops.object.mode_set(mode="OBJECT")
kept = sorted(set(face_reg) - set(covered))
body.name = f"{CID}_Body"

# ---- 3. budget -------------------------------------------------------------------------------
meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == rig]
head = [o for o in meshes if o.name.endswith("_Head")]
before = {o.name: tri(o) for o in meshes}
ratio = {}
for o in meshes:
    if o in head: continue
    gid = o.get("garment")
    ratio[o.name] = float(CAT[gid].get("lod", 0.5)) if gid else BODY_LOD
fixed = sum(before[o.name] for o in head)
want = sum(before[n] * r for n, r in ratio.items())
k = min(1.0, max(0.05, (BUDGET * 0.97 - fixed) / max(1.0, want)))   # 3% headroom: collapse overshoots a little
for o in meshes:
    if o.name not in ratio: continue
    r = min(1.0, ratio[o.name] * k)
    if r < 0.999:
        m = o.modifiers.new("lod", "DECIMATE"); m.decimate_type = "COLLAPSE"; m.ratio = r; m.use_collapse_triangulate = True
        o.modifiers.move(len(o.modifiers) - 1, 0); only(o); bpy.ops.object.modifier_apply(modifier="lod")
    only(o); bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
after = {o.name: tri(o) for o in meshes}
for _ in range(6):                                   # collapse overshoots a little: trim until it fits
    over = sum(after.values()) - BUDGET
    if over <= 0: break
    free = sum(after[n] for n in ratio)
    # A tiny overshoot asks for a ratio so close to 1 that collapse removes nothing on small meshes
    # (Mookie, 2026-12-11: stuck at 30,008): trim at least 0.5% of the decimatable triangles.
    r = max(0.5, 1 - max(over * 1.05, 0.005 * free) / max(1, free))
    for o in meshes:
        if o.name not in ratio: continue
        m = o.modifiers.new("lod", "DECIMATE"); m.decimate_type = "COLLAPSE"; m.ratio = r; m.use_collapse_triangulate = True
        o.modifiers.move(len(o.modifiers) - 1, 0); only(o); bpy.ops.object.modifier_apply(modifier="lod")
        bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    after = {o.name: tri(o) for o in meshes}
assert sum(after.values()) <= BUDGET, f"over budget: {sum(after.values())} > {BUDGET} (the head alone is {fixed})"

# ---- 4. clips and their measured speed --------------------------------------------------------
for a in list(bpy.data.actions):
    if a.name not in CLIPS: bpy.data.actions.remove(a)
missing = [c for c in CLIPS if c not in bpy.data.actions]
assert not missing, f"library body lacks clips {missing}"
fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
rig.data.pose_position = "POSE"; sc = bpy.context.scene
def foot(side):
    # The ball joint: it stays down through the whole stance (heel strike to push-off); the ankle lifts.
    pb = rig.pose.bones[f"ball_{side}"]; return np.array(rig.matrix_world @ pb.head)
clips = {}
for name in CLIPS:
    act = bpy.data.actions[name]; rig.animation_data.action = act
    if act.slots: rig.animation_data.action_slot = act.slots[0]
    f0, f1 = (int(x) for x in act.frame_range); n = f1 - f0
    L = []; R = []
    for f in range(f0, f1 + 1):
        sc.frame_set(f); bpy.context.view_layer.update(); L.append(foot("l")); R.append(foot("r"))
    L, R = np.array(L), np.array(R)
    speed = 0.0
    if name != "Idle":
        floor = min(L[:, 2].min(), R[:, 2].min()); v = []
        for i in range(n):
            P = L if L[i, 2] <= R[i, 2] else R
            # +Y is backward in Blender (glTF +Z is forward): a planted foot sweeps back at the ground speed.
            if P[i, 2] - floor < 0.015: v.append((P[i + 1, 1] - P[i, 1]) * fps)
        # A foot that sits still on the floor and sweeps back in the air (the library Walk) measures ~0 here:
        # no playback rate plants it. Report that honestly rather than the old ankle median (1.99 m/s on Justice).
        speed = round(max(0.0, float(np.median(v))) if v else 0.0, 2)
    clips[name] = {"seconds": round(n / fps, 3), "frames": n, "speedMps": speed}
rig.animation_data.action = None; rig.data.pose_position = "REST"; bpy.context.view_layer.update()

# ---- garment textures at the profile's size (the head keeps its own; build_character compresses) --
GTEX = int(C.get("budget", {}).get("garment_tex", 512))
scaled = set()
for g in garments:
    for m in g.data.materials:
        if not (m and m.node_tree): continue
        for n in m.node_tree.nodes:
            im = getattr(n, "image", None)
            if n.type == "TEX_IMAGE" and im and im.name not in scaled and max(im.size) > GTEX:
                w, h = im.size; f = GTEX / max(w, h); im.scale(max(1, int(w * f)), max(1, int(h * f))); scaled.add(im.name)
HNORM = int(C.get("budget", {}).get("head_normal_tex", 512))   # the head's normal maps: most of the file at 1024
for o in head:
    for m in o.data.materials:
        if not (m and m.node_tree): continue
        for n in m.node_tree.nodes:
            im = getattr(n, "image", None)
            if n.type == "TEX_IMAGE" and im and "normal" in im.name.lower() and im.name not in scaled and max(im.size) > HNORM:
                w, h = im.size; f = HNORM / max(w, h); im.scale(max(1, int(w * f)), max(1, int(h * f))); scaled.add(im.name)

# ---- export ----------------------------------------------------------------------------------
height = max((o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices)
sc["character_wardrobe"] = json.dumps({"garments": {g.get("garment"): g.name for g in garments},
                                       "body": body.name, "body_regions": kept, "removed": covered})
for x in bpy.context.view_layer.objects: x.select_set(False)
rig.select_set(True)
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = rig
glb = os.path.join(out_dir, f"{CID}_uncompressed.glb")
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_extras=True,
    export_animation_mode="ACTIONS", export_force_sampling=False,
    export_def_bones=True, export_skins=True, export_all_influences=False, export_morph=False,
    export_yup=True, export_apply=False, export_texcoords=True, export_normals=True,
    export_vertex_color="MATERIAL", export_materials="EXPORT", export_image_format="JPEG", export_image_quality=88,
    export_optimize_animation_size=False)
mats = sorted({m.name for o in meshes for m in o.data.materials if m})
manifest = {
    "id": CID, "displayName": C.get("displayName", CID), "profile": PROFILE,
    "heightM": round(height, 3), "bindPose": "A", "skeleton": "humanoid_v1", "facing": "+Z",
    "body": C["body"]["id"], "outfit": [g["garment"] for g in C["outfit"]],
    "sourceArt": C["sourceArt"], "approvedBy": C.get("approvedBy", ""),
    "meshyTaskIds": C.get("head", {}).get("meshyTaskIds", []), "meshyCreditsSpent": C.get("head", {}).get("credits", 0),
    **({"headReusedFrom": C["head"]["reused_from"]} if C.get("head", {}).get("reused_from") else {}),
    "clips": clips, "triangles": sum(after.values()), "materials": mats,
    "process": "docs/character-foundation/CHARACTER_LIKENESS_PROCESS.md",
    "thirdParty": C.get("thirdParty", []),
}
json.dump(manifest, open(os.path.join(out_dir, "manifest.json"), "w"), indent=2)
print("EXPORT", json.dumps({"glb": glb, "tris_before": sum(before.values()), "tris": sum(after.values()), "budget": BUDGET,
      "scale": round(k, 3), "removed": covered, "kept": kept, "materials": len(mats), "clips": clips,
      "parts": {n: [before[n], after[n]] for n in after}}))
