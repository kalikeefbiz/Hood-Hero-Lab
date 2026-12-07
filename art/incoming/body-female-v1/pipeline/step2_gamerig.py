# Step 2: the game deformation skeleton, bound to the Rigify control rig.
#   python step2_gamerig.py step1.blend out.blend
# Builds "GameRig" (clean deform-only hierarchy, game names, see SKELETON below) and "BodyGame"
# (the body with helper geometry removed, shape keys applied, weights moved onto GameRig, at most
# 4 influences per vertex, linear skinning) so Blender shows exactly what three.js will draw.
# Every GameRig bone copies its Rigify DEF bone (world space); animation is authored on Rigify's
# controls and baked onto GameRig for export. Prints the skeleton as JSON.
import bpy, sys, json, re
from mathutils import Vector
src, out = sys.argv[-2], sys.argv[-1]
exec(open(__file__.rsplit("/", 1)[0] + "/mpfb_boot.py").read())
bpy.ops.wm.open_mainfile(filepath=src)
rig = bpy.data.objects["BodyRig"]; body = bpy.data.objects["Body"]

def game_name(d):
    """Rigify DEF bone -> game bone name, or None (merged)."""
    n = d[4:]
    side = ""
    m = re.match(r"(.*)\.([LR])((\.\d+)?)$", n)
    if m:
        n, side, suf = m.group(1) + (m.group(3) or ""), "_" + m.group(2).lower(), ""
    fixed = {"spine": "pelvis", "spine.001": "spine_01", "spine.002": "spine_02", "spine.003": "spine_03",
             "spine.004": "neck_01", "spine.005": "neck_02", "spine.006": "head"}
    if n in fixed: return fixed[n]
    if not side: return None
    table = {"pelvis": "pelvis_side", "pelvis-helper": "hip_helper", "pelvis-helper.front": "hip_helper_front",
             "thigh": "thigh", "thigh.001": "thigh_twist", "shin": "calf", "shin.001": "calf_twist",
             "knee-helper": "knee_helper", "foot": "foot", "toe": "ball",
             "shoulder": "clavicle", "shoulder-helper": "shoulder_helper", "upper_arm": "upperarm",
             "upper_arm.001": "upperarm_twist", "elbow-helper": "elbow_helper", "forearm": "lowerarm",
             "forearm.001": "lowerarm_twist", "hand": "hand"}
    if n in table: return table[n] + side
    m = re.match(r"(f_index|f_middle|f_ring|f_pinky|thumb|palm)\.(\d\d)$", n)
    if m:
        base = {"f_index": "index", "f_middle": "middle", "f_ring": "ring", "f_pinky": "pinky", "thumb": "thumb", "palm": "metacarpal"}[m.group(1)]
        return f"{base}_{m.group(2)}{side}"
    return None

def merge_target(d):
    """Where a dropped DEF bone's weights go."""
    if re.match(r"DEF-toe\d", d): return "DEF-toe" + d[-2:]
    if d.startswith("DEF-breast"): return "DEF-spine.003"
    return "DEF-spine.006"  # face, eyes, jaw, tongue, ears: the head

defs = [b.name for b in rig.data.bones if b.use_deform]
keep = {d: game_name(d) for d in defs if game_name(d)}
names = set(keep.values())
assert len(names) == len(keep), "duplicate game names"

# Parent: walk up the Rigify hierarchy (ORG-x stands for DEF-x) to the nearest kept bone.
OVERRIDE = {"elbow_helper": "upperarm_twist", "knee_helper": "thigh_twist", "clavicle": "spine_03"}  # clavicles off the neck: head turns leave the shoulders
def game_parent(d):
    g = keep[d]
    for k, v in OVERRIDE.items():
        if g.startswith(k): return v + ("" if v in ("spine_03",) else g[-2:])
    b = rig.data.bones[d].parent
    while b:
        cand = b.name if b.name.startswith("DEF-") else "DEF-" + b.name.split("-", 1)[-1]
        if cand in keep and cand != d: return keep[cand]
        b = b.parent
    return "root"

# Runtime parity: straight bones (three.js has no B-bones).
for b in rig.data.bones: b.bbone_segments = 1

# GameRig rest pose = Rigify DEF rest pose.
arm = bpy.data.armatures.new("GameRig"); grig = bpy.data.objects.new("GameRig", arm)
bpy.context.scene.collection.objects.link(grig)
grig.matrix_world = rig.matrix_world.copy()
bpy.context.view_layer.objects.active = grig
bpy.ops.object.mode_set(mode="EDIT")
eb = arm.edit_bones.new("root"); eb.head = (0, 0, 0); eb.tail = (0, 0.2, 0); eb.roll = 0  # forward = -Y, root points back
for d, g in keep.items():
    b = rig.data.bones[d]; e = arm.edit_bones.new(g)
    e.head, e.tail = b.head_local.copy(), b.tail_local.copy()
    e.align_roll(b.matrix_local.to_3x3() @ Vector((0, 0, 1)))
for d, g in keep.items():
    arm.edit_bones[g].parent = arm.edit_bones[game_parent(d)]
    arm.edit_bones[g].use_connect = False
bpy.ops.object.mode_set(mode="OBJECT")
for d, g in keep.items():
    c = grig.pose.bones[g].constraints.new("COPY_TRANSFORMS")
    c.target, c.subtarget = rig, d
    grig.pose.bones[g].rotation_mode = "QUATERNION"
grig.pose.bones["root"].constraints.new("COPY_TRANSFORMS").target = rig
grig.pose.bones["root"].constraints[0].subtarget = "root"

# BodyGame: shape keys applied, helper geometry removed, weights moved.
bg = body.copy(); bg.data = body.data.copy(); bg.name = bg.data.name = "BodyGame"
bpy.context.scene.collection.objects.link(bg)
bpy.ops.object.select_all(action="DESELECT")
bpy.context.view_layer.objects.active = bg; bg.select_set(True)
if bg.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
for m in list(bg.modifiers):
    if m.type == "MASK": bpy.ops.object.modifier_apply(modifier=m.name)
    else: bg.modifiers.remove(m)
vg = {g.name: g for g in bg.vertex_groups}
nv = len(bg.data.vertices)
acc = {g: [0.0] * nv for g in names}
for v in bg.data.vertices:
    for ge in v.groups:
        n = bg.vertex_groups[ge.group].name
        if not n.startswith("DEF-"): continue
        t = n if n in keep else merge_target(n)
        acc[keep[t]][v.index] += ge.weight
for g in list(bg.vertex_groups): bg.vertex_groups.remove(g)
# At most 4 influences, normalized (glTF/three.js skinning).
infl = [[] for _ in range(nv)]
for g, ws in acc.items():
    for i, w in enumerate(ws):
        if w > 1e-4: infl[i].append((w, g))
groups = {g: bg.vertex_groups.new(name=g) for g in sorted(names)}
unweighted = 0
for i, lst in enumerate(infl):
    lst.sort(reverse=True); lst = lst[:4]; s = sum(w for w, _ in lst)
    if s <= 0: unweighted += 1; continue
    for w, g in lst: groups[g].add([i], w / s, "REPLACE")
mod = bg.modifiers.new("GameRig", "ARMATURE"); mod.object = grig; mod.use_deform_preserve_volume = False
bg.parent = grig
body.hide_viewport = body.hide_render = True
for o in bpy.data.objects:
    if o.name.startswith("WGT-"): o.hide_viewport = o.hide_render = True

skel = {g: {"parent": arm.bones[g].parent.name if arm.bones[g].parent else None,
            "head": [round(x, 4) for x in arm.bones[g].head_local], "length": round(arm.bones[g].length, 4)} for g in ["root"] + sorted(names)}
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("STEP2 " + json.dumps({"bones": len(skel), "verts": nv, "unweighted": unweighted, "skeleton": skel}))
