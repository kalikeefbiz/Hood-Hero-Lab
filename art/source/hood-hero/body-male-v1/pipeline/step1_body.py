# Step 1: the base body and its rigs.
#   python step1_body.py out.blend
# A male young adult from MPFB's CC0 base mesh with "ideal" proportions, no clothes, hair,
# eyebrows or textures; the Rigify meta-rig with toes and MPFB's matching weights; a generated
# Rigify control rig. Prints body measurements as JSON.
import os, sys, json
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "mpfb_boot.py")).read())
out = sys.argv[-1]
# Canon: the protagonist is "tall and slim", 1.83 m (docs/handoff/protagonist-mc.md). Height 0.545 gives
# 1.85 m at rest (about 1.84 m in the idle stance); proportions 0.5 (MPFB "regular") instead of 1.0
# ("idealised", a V-taper) brings the shoulders in line with the cast (docs/character-foundation, s.9).
MACROS = {"gender": 1.0, "age": 0.5, "muscle": 0.55, "weight": 0.42, "height": 0.545, "proportions": 0.5,
          "african": 1.0, "asian": 0.0, "caucasian": 0.0}

for o in list(bpy.data.objects): bpy.data.objects.remove(o)  # (factory reset would disable the add-ons)
body = HumanService.create_human()
for k, v in MACROS.items():
    HumanObjectProperties.set_value(k, v, entity_reference=body)
TargetService.reapply_macro_details(body)
body.name = "Body"
metarig = HumanService.add_builtin_rig(body, "rigify.human_toes")
rig = RigService.generate_rigify_rig(metarig, name="BodyRig", meta_rig_action="hide")
dg = bpy.context.evaluated_depsgraph_get()
ev = body.evaluated_get(dg)
zs = [(body.matrix_world @ v.co).z for v in ev.data.vertices]
bones = [b.name for b in rig.data.bones if b.use_deform]
info = {"height": round(max(zs) - min(zs), 3), "minZ": round(min(zs), 3), "verts": len(ev.data.vertices),
        "rig": rig.name, "deformBones": len(bones), "deform": bones, "macros": MACROS}
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("STEP1 " + json.dumps(info))
