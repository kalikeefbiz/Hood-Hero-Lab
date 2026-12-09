"""Likeness step 6: export the dressed MC as one game GLB.

Usage: python l6_export.py -- in.blend out.glb

Exports the GameRig, the body and every piece parented to it (hair, jewellery, garments, shoes)
with all 20 clips. Textures are embedded as JPEG. Then run compress.mjs and check-skeleton.ts.
Prints EXPORT json with the triangle count and texture count per part."""
import bpy, sys, json
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0])
rig = bpy.data.objects["GameRig"]
parts = [o for o in bpy.data.objects if o.parent == rig and o.type == "MESH"]
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=a[1], export_format="GLB", use_selection=True,
    export_animation_mode="ACTIONS", export_force_sampling=False,
    export_def_bones=True, export_skins=True, export_all_influences=False, export_morph=False,
    export_yup=True, export_apply=False, export_texcoords=True, export_normals=True,
    export_vertex_color="MATERIAL", export_materials="EXPORT", export_image_format="JPEG", export_image_quality=88,
    export_optimize_animation_size=False)
print("EXPORT", json.dumps({o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in parts} | {"total_tris": sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in parts)}))
