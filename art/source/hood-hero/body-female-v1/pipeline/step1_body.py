# Step 1: the neutral female base body and its rigs.
#   blender --background --python step1_body.py -- out.blend
# A neutral young adult female from MPFB's CC0 base mesh (makehumancommunity/mpfb2 @ 3dd4b20),
# no specific likeness, clothes, hair, eyebrows or textures; the Rigify meta-rig with toes and
# MPFB's matching weights; a generated Rigify control rig. Prints body measurements as JSON.
import os, sys, json
from mathutils import Vector
# Steps 2 to 4 and the boot script are Body V1's own (art/source/hood-hero/body-male-v1/pipeline/).
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "body-male-v1", "pipeline", "mpfb_boot.py")).read())
out = sys.argv[-1]

# Neutral, reusable female master asset (no specific character likeness, clothing, hair or textures).
# Same CC0 MPFB hm08 base mesh & 82-bone GameRig as body-male-v1: gender 0.0 (female), age 0.5 (~25 yrs),
# muscle 0.45, weight 0.48, height 0.59 (~1.68 m / 5'6"), proportions 0.5 (MPFB "regular"), balanced neutral
# ethnic blend (1/3 each) so any female character or NPC can be adapted cleanly from this master.
MACROS = {"gender": 0.0, "age": 0.5, "muscle": 0.45, "weight": 0.48, "height": 0.59, "proportions": 0.5,
          "african": 0.3333, "asian": 0.3333, "caucasian": 0.3334}

for o in list(bpy.data.objects): bpy.data.objects.remove(o)  # (factory reset would disable the add-ons)
body = HumanService.create_human()
for k, v in MACROS.items():
    HumanObjectProperties.set_value(k, v, entity_reference=body)
TargetService.reapply_macro_details(body)
body.name = "Body"
metarig = HumanService.add_builtin_rig(body, "rigify.human_toes")

# Align metarig rest directions/rolls of neck_01/02 and elbow/knee volume helpers to canonical
# humanoid_v1 axes (preserving all female joint head positions and bone lengths) so GameRig stays
# well inside HUMANOID_SKELETON_STANDARD.md §1's 25-degree orientation tolerance for shared clips.
bpy.context.view_layer.objects.active = metarig
metarig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
eb = metarig.data.edit_bones
CANON_HELPERS = {
    "elbow-helper.L": (Vector(( 0.5615,  0.5300, -0.6354)), Vector(( 0.3733, -0.8476, -0.3770))),
    "elbow-helper.R": (Vector((-0.5615,  0.5300, -0.6354)), Vector((-0.3733, -0.8476, -0.3770))),
    "knee-helper.L":  (Vector(( 0.1826, -0.9655,  0.1856)), Vector(( 0.0000, -0.1887, -0.9820))),
    "knee-helper.R":  (Vector((-0.1826, -0.9655,  0.1856)), Vector(( 0.0000, -0.1887, -0.9820))),
}
for bname, (bdir, bz) in CANON_HELPERS.items():
    if bname in eb:
        b = eb[bname]
        L = b.length
        b.tail = b.head + bdir.normalized() * L
        b.align_roll(bz.normalized())

# Smoothly align lower/upper neck joint (spine.004 -> spine.005) forward along canonical cervical axis
# so neck_01 and neck_02 remain inside the female neck volume and within <15 deg of humanoid_v1.json.
if "spine.004" in eb and "spine.005" in eb:
    s4, s5 = eb["spine.004"], eb["spine.005"]
    mid = s4.head.lerp(s5.tail, 0.55)
    # Canonical neck_01 points slightly forward (-Y); placing mid at exact lerp keeps cervical curve natural
    s4.tail = mid.copy()
    s5.head = mid.copy()
bpy.ops.object.mode_set(mode="OBJECT")

rig = RigService.generate_rigify_rig(metarig, name="BodyRig", meta_rig_action="hide")

# Align generated DEF-elbow-helper.L/R orientation to canonical humanoid_v1 axes (keeping exact female head pos/len)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
reb = rig.data.edit_bones
for dname, hkey in [("DEF-elbow-helper.L", "elbow-helper.L"), ("DEF-elbow-helper.R", "elbow-helper.R")]:
    if dname in reb:
        b = reb[dname]
        bdir, bz = CANON_HELPERS[hkey]
        b.tail = b.head + bdir.normalized() * b.length
        b.align_roll(bz.normalized())
bpy.ops.object.mode_set(mode="OBJECT")
dg = bpy.context.evaluated_depsgraph_get()
ev = body.evaluated_get(dg)
zs = [(body.matrix_world @ v.co).z for v in ev.data.vertices]
bones = [b.name for b in rig.data.bones if b.use_deform]
info = {"height": round(max(zs) - min(zs), 3), "minZ": round(min(zs), 3), "verts": len(ev.data.vertices),
        "rig": rig.name, "deformBones": len(bones), "deform": bones, "macros": MACROS}
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("STEP1 " + json.dumps(info))
