"""Clothing v2: the game copy of the dressed MC, reduced to a city budget.

Usage: python c9_game_lod.py -- in.blend out.glb     (in.blend: c8_export.py's saved scene, BLEND=...)

The full-detail export (c8_export.py, 151k triangles) stays the source. This makes the copy the
game loads.
- **How:** each mesh is collapse-decimated by its own ratio (`RATIO`). The head's hair and skin are
  reduced separately: the hair is most of the head's triangles, and the face needs its detail.
- **The hair is rebuilt and baked; the skin is kept.** The head's hair (41k of its 57k triangles) is
  one welded tangle of curls that neither Blender's collapse nor meshoptimizer will reduce: both stop
  at about 40k. So the hair is:
  - voxel-remeshed (`HAIR_VOXEL`, 2.5 mm) into a clean surface and decimated to `HAIR_TRIS` (12k);
  - given its weights from the original hair (nearest face), a fresh layout (smart UV project), and
    the original's base colour and normal (geometry plus normal map) baked onto it with Cycles,
    selected to active, in the rest pose;
  - saved as `textures/mc_head_hair_{basecolor,normal}_lod.png` (or `TEX_OUT`).
  The skin (15.7k) is left alone: its lowest ring is fitted exactly to the body's neck, and reducing
  it would open the seam.
- **Kept:** the skinning, UVs and textures. Decimation interpolates vertex weights. After it, every
  vertex keeps at most 4 influences, normalised.
- **Unchanged:** the garments stay separate and the body stays in regions, so clothing still changes
  (`mc_wardrobe`, carried over).
- **Not reduced:** the Law-19, which is already light.
Prints LOD json (triangles per mesh, before and after)."""
import bpy, sys, os, json
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0])
rig = bpy.data.objects["GameRig"]
RATIO = {"MC_Puffer": 0.50, "MC_Jeans": 0.45, "MC_Tee": 0.50,
         "MC_Shoe_L": 0.40, "MC_Shoe_R": 0.40, "Body_hand_l": 0.55, "Body_hand_r": 0.55, "Body_torso": 0.75,
         "MC_Chain": 0.30}
SCALE = float(os.environ.get("LOD_SCALE", 1.0))           # one knob for a lighter or heavier copy
tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == rig]
before = {o.name: tri(o) for o in meshes}

def only(o):
    for x in bpy.context.view_layer.objects: x.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o

def decimate(o, ratio):
    if ratio >= 1: return
    m = o.modifiers.new("lod", "DECIMATE"); m.decimate_type = "COLLAPSE"; m.ratio = min(1.0, ratio * SCALE)
    m.use_collapse_triangulate = True
    o.modifiers.move(len(o.modifiers) - 1, 0)                  # before the armature
    only(o); bpy.ops.object.modifier_apply(modifier="lod")

def clean_weights(o):
    only(o); bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)

# the head: hair and skin apart, each reduced on a fresh layout and baked from the original
TEX = os.environ.get("TEX_OUT") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "textures")
BAKE = int(os.environ.get("BAKE", 2048))
HAIR_TRIS = int(os.environ.get("HAIR_TRIS", 12000)); VOXEL = float(os.environ.get("HAIR_VOXEL", 0.0025))
head = bpy.data.objects["MC_Head"]; mats = [m.name for m in head.data.materials]
only(head); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="DESELECT")
bpy.ops.object.mode_set(mode="OBJECT")
hair_i = mats.index("MC_HeadHair")
for p in head.data.polygons: p.select = p.material_index == hair_i
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.separate(type="SELECTED"); bpy.ops.object.mode_set(mode="OBJECT")
hair_src = [o for o in bpy.context.selected_objects if o is not head][0]
skin_src = head
for src in (skin_src, hair_src):                      # drop the unused material slot from each half
    keep = "MC_HeadHair" if src is hair_src else "MC_HeadSkin"
    only(src)
    for i in reversed(range(len(src.material_slots))):
        if src.material_slots[i].name != keep:
            src.active_material_index = i; bpy.ops.object.material_slot_remove()

sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 4
sc.render.bake.use_selected_to_active = True; sc.render.bake.cage_extrusion = 0.006
sc.render.bake.max_ray_distance = 0.02; sc.render.bake.margin = 8
rig.data.pose_position = "REST"; bpy.context.view_layer.update()

def reduce_and_bake(src, key, target):
    low = src.copy(); low.data = src.data.copy(); low.name = f"{src.name}_lod"
    bpy.context.scene.collection.objects.link(low)
    only(low)
    for m in list(low.modifiers): low.modifiers.remove(m)
    rm = low.modifiers.new("rm", "REMESH"); rm.mode = "VOXEL"; rm.voxel_size = VOXEL; rm.adaptivity = 0
    bpy.ops.object.modifier_apply(modifier="rm")
    d = low.modifiers.new("d", "DECIMATE"); d.ratio = min(1.0, target / max(1, 2 * len(low.data.polygons)))
    d.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier="d")
    low.vertex_groups.clear()                                  # weights again from the original hair
    for g in src.vertex_groups: low.vertex_groups.new(name=g.name)
    dt = low.modifiers.new("dt", "DATA_TRANSFER"); dt.object = src; dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}; dt.vert_mapping = "POLYINTERP_NEAREST"
    dt.layers_vgroup_select_src = "ALL"; dt.layers_vgroup_select_dst = "NAME"
    bpy.ops.object.modifier_apply(modifier="dt")
    low.modifiers.new("Armature", "ARMATURE").object = rig
    for p in low.data.polygons: p.use_smooth = True
    only(low); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004); bpy.ops.object.mode_set(mode="OBJECT")
    old = low.data.materials[0]
    mat = old.copy(); mat.name = f"{old.name}_LOD"; low.data.materials[0] = mat
    nt = mat.node_tree; texs = {n.image.name: n for n in nt.nodes if n.type == "TEX_IMAGE"}
    out = {}
    for kind, cs in (("basecolor", "sRGB"), ("normal", "Non-Color")):
        img = bpy.data.images.new(f"mc_head_{key}_{kind}_lod", BAKE, BAKE, alpha=False)
        img.colorspace_settings.name = cs
        node = next(n for name, n in texs.items() if name.endswith("BaseColor" if kind == "basecolor" else "Normal"))
        target = nt.nodes.new("ShaderNodeTexImage"); target.image = img; nt.nodes.active = target
        for x in bpy.context.view_layer.objects: x.select_set(False)
        src.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
        if kind == "basecolor":
            bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"})
        else:
            bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT")
        img.filepath_raw = os.path.join(TEX, f"mc_head_{key}_{kind}_lod.png"); img.file_format = "PNG"; img.save()
        node.image = img; nt.nodes.remove(target); out[kind] = img.filepath_raw
    return low

skin_low = skin_src                                    # the skin keeps its mesh: its ring is fitted to the neck
hair_low = reduce_and_bake(hair_src, "hair", HAIR_TRIS)
bpy.data.objects.remove(hair_src)
for x in bpy.context.view_layer.objects: x.select_set(False)
hair_low.select_set(True); skin_low.select_set(True); bpy.context.view_layer.objects.active = skin_low
bpy.ops.object.join(); head = skin_low; head.name = "MC_Head"; head.data.name = "MC_Head"; clean_weights(head)
meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == rig]
before["MC_Head"] = before.get("MC_Head", 0)

for o in meshes:
    if o.name in RATIO and o is not head:
        decimate(o, RATIO[o.name]); clean_weights(o)

after = {o.name: tri(o) for o in meshes}
for x in bpy.context.view_layer.objects: x.select_set(False)
rig.select_set(True)
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = rig
rig.animation_data_create(); rig.animation_data.action = None; rig.data.pose_position = "REST"
bpy.ops.export_scene.gltf(filepath=a[1], export_format="GLB", use_selection=True, export_extras=True,
    export_animation_mode="ACTIONS", export_force_sampling=False,
    export_def_bones=True, export_skins=True, export_all_influences=False, export_morph=False,
    export_yup=True, export_apply=False, export_texcoords=True, export_normals=True,
    export_vertex_color="MATERIAL", export_materials="EXPORT", export_image_format="JPEG", export_image_quality=88,
    export_optimize_animation_size=False)
print("LOD", json.dumps({"before": sum(before.values()), "after": sum(after.values()),
      "parts": {k: [before.get(k), after[k]] for k in after}}))
