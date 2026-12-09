"""Clothing v2: export the dressed MC as one game GLB with swappable clothing (owner 2026-12-08: the clothes
must stay changeable, so nothing is merged or deleted).

Usage: python c8_export.py -- in.blend out.glb       (in.blend: the dressed MC, e.g. c6_puffer.py's output)

- **Every garment stays its own skinned mesh** on the one skeleton: tee, jeans, sneakers, puffer and the
  chain (`c7_chain.py`). The game shows or hides a mesh to change clothes.
- **The body is split into regions, not cut:** each face goes to the region of its vertices' strongest bone:
  `Body_neck` (neck and the skin round the head graft), `Body_torso`, `Body_hips`, `Body_upperarm_l/r`,
  `Body_forearm_l/r`, `Body_hand_l/r`, `Body_thigh_l/r`, `Body_shin_l/r`, `Body_foot_l/r`. A garment
  lists the regions it hides (`COVERS` below, written into the GLB's scene extras as `mc_wardrobe`), so
  skin under clothing is not drawn (no poke-through) and comes back when the garment comes off.
- **The Law-19:** the same model the 12-05 MC carries (`../../props/law19.glb`), fixed to `hand_r` in the
  palm on AimOneHand's last frame: barrel along the hand, top toward the thumb, as in `build_mc.py`.
  Hidden by default (node `Law19`); the game shows it while armed.
Prints EXPORT json. Then compress and run check-skeleton."""
import bpy, sys, os, json, numpy as np
from mathutils import Matrix, Vector
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0])
rig = bpy.data.objects["GameRig"]; body = bpy.data.objects["BodyGame"]
HERE = os.path.dirname(os.path.abspath(__file__))

# ---- body regions ---------------------------------------------------------------------------
def region(bone):
    b = bone.lower()
    for side in ("_l", "_r"):
        if b.endswith(side) or side + "_" in b or b.endswith(side.replace("_", "")):
            pass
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
me.attributes.new("reg", "INT", "FACE")
REGS = sorted(set(face_reg))
me.attributes["reg"].data.foreach_set("value", np.array([REGS.index(r) for r in face_reg], np.int32))
for o in bpy.context.view_layer.objects: o.select_set(False)
bpy.context.view_layer.objects.active = body; body.select_set(True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="DESELECT"); bpy.ops.object.mode_set(mode="OBJECT")
parts = {}
for i, r in enumerate(REGS[1:], 1):
    cur = np.zeros(len(body.data.polygons), np.int32); body.data.attributes["reg"].data.foreach_get("value", cur)
    for p in body.data.polygons: p.select = bool(cur[p.index] == i)      # the tag moves with the faces
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.separate(type="SELECTED"); bpy.ops.object.mode_set(mode="OBJECT")
    new = [o for o in bpy.context.selected_objects if o is not body][-1]; new.name = f"Body_{r}"; parts[r] = new
    new.select_set(False); bpy.context.view_layer.objects.active = body; body.select_set(True)
body.name = f"Body_{REGS[0]}"; parts[REGS[0]] = body
for o in parts.values():
    if "reg" in o.data.attributes: o.data.attributes.remove(o.data.attributes["reg"])

# ---- which garment hides which skin -----------------------------------------------------------
COVERS = {
    "MC_Tee": ["torso", "hips"],
    "MC_Jeans": ["hips", "thigh_l", "thigh_r", "shin_l", "shin_r"],
    "MC_Shoe_L": ["foot_l"], "MC_Shoe_R": ["foot_r"],
    "MC_Puffer": ["torso", "upperarm_l", "upperarm_r", "forearm_l", "forearm_r"],
    "MC_Chain": [],                                  # an accessory: hides no skin
}
garments = {k: v for k, v in COVERS.items() if k in bpy.data.objects}

# ---- the Law-19 in the right hand (fitted on AimOneHand's last frame) -------------------------
act = bpy.data.actions["AimOneHand"]; rig.animation_data_create(); rig.animation_data.action = act
if act.slots: rig.animation_data.action_slot = act.slots[0]
rig.data.pose_position = "POSE"; sc = bpy.context.scene; sc.frame_set(int(act.frame_range[1])); bpy.context.view_layer.update()
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, "..", "..", "props", "law19.glb"))
gun = [o for o in set(bpy.data.objects) - before if o.type == "MESH"][0]
for o in set(bpy.data.objects) - before:
    if o is not gun: bpy.data.objects.remove(o)
gun.name = "Law19"
pb = rig.pose.bones["hand_r"]; Mh = rig.matrix_world @ pb.matrix
hand_head = Mh.translation.copy(); fwd = Mh.col[1].to_3d().normalized()
thumb = (rig.matrix_world @ rig.pose.bones["thumb_01_r"].head) - hand_head
up = (thumb - fwd * thumb.dot(fwd)).normalized()                  # toward the thumb, across the hand
palm_n = fwd.cross(up).normalized()
mid = (rig.matrix_world @ rig.pose.bones["middle_01_r"].head)
if (mid - hand_head).dot(palm_n) > 0: palm_n = -palm_n             # palm_n points out of the back of the hand
PALM = float(os.environ.get("PALM", 0.06)); DEPTH = float(os.environ.get("DEPTH", 0.028))
side = fwd.cross(up)
M = Matrix((side, fwd, up)).transposed().to_4x4()                  # gun +X side, +Y barrel, +Z up (as build_mc.py)
M.translation = hand_head + fwd * PALM - palm_n * DEPTH
gun.parent = rig; gun.parent_type = "BONE"; gun.parent_bone = "hand_r"; bpy.context.view_layer.update()
gun.matrix_world = M
rig.animation_data.action = None; rig.data.pose_position = "REST"; bpy.context.view_layer.update()

# ---- export ---------------------------------------------------------------------------------
sc["mc_wardrobe"] = json.dumps({"covers": {k.replace("MC_", "").lower(): v for k, v in garments.items()},
                                 "meshes": {k.replace("MC_", "").lower(): k for k in garments},
                                 "body": sorted(f"Body_{r}" for r in parts), "prop": "Law19"})
out_objs = [o for o in bpy.data.objects if o.parent == rig and o.type == "MESH"]
for o in bpy.context.view_layer.objects: o.select_set(False)
rig.select_set(True)
for o in out_objs: o.select_set(True)
bpy.context.view_layer.objects.active = rig
if os.environ.get("BLEND"): bpy.ops.wm.save_as_mainfile(filepath=os.environ["BLEND"])
bpy.ops.export_scene.gltf(filepath=a[1], export_format="GLB", use_selection=True, export_extras=True,
    export_animation_mode="ACTIONS", export_force_sampling=False,
    export_def_bones=True, export_skins=True, export_all_influences=False, export_morph=False,
    export_yup=True, export_apply=False, export_texcoords=True, export_normals=True,
    export_vertex_color="MATERIAL", export_materials="EXPORT", export_image_format="JPEG", export_image_quality=88,
    export_optimize_animation_size=False)
tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
print("EXPORT", json.dumps({"parts": {o.name: tri(o) for o in out_objs}, "total_tris": sum(tri(o) for o in out_objs),
      "regions": sorted(parts), "gun_at": [round(x, 3) for x in M.translation], "clips": len(bpy.data.actions)}))
