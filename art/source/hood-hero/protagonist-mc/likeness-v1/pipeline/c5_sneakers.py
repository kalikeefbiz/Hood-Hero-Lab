"""Clothing v2: the MC's white low-tops (reference: ../../ref/garments/sneakers-look-2026-12-07.png).

Usage: python c5_sneakers.py -- body.blend shoe.glb out.blend [tris_per_shoe]
Env: RES (bake size, default 1024).

The shoe is an original, generic white leather court low-top: Meshy text-to-3D (preview
01a25311-1784-72b1-85b3-89ba364336a5, refine 01a25312-0b84-778d-b12f-4bdc6f5391b2), prompted with no logos,
no text, no perforations and no real model. The high-resolution model (1.26 M triangles) stays the source;
the game shoe is built from it:
1. **Weld first, then decimate** to the budget (8,000 triangles per shoe). v1 decimated Meshy's unwelded
   mesh directly: every UV island opened at its border, which is the cracked look the owner flagged.
2. **New UVs and baked maps** from the high model onto the low one: tangent normal, base colour and
   ambient occlusion (multiplied into the colour, so laces, stitching and the sole edge keep their depth).
3. **Placed on the foot:** toe forward (-Y), scaled to the foot's length plus 3 cm, at least 9 mm wider than
   the foot on each side, heel 1.2 cm behind the heel, sole on the floor; mirrored for the right foot.
4. **Weights** from the nearest body surface (foot, ball, calf), at most 4 influences. Bare-foot faces
   inside the shoes (below 9 cm) are removed from this outfit's body.
Prints SHOES json."""
import bpy, bmesh, sys, os, json, math, numpy as np
from mathutils import Matrix
a = sys.argv[sys.argv.index("--") + 1:]
RES = int(os.environ.get("RES", 1024))
OUT_TEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "textures")
bpy.ops.wm.open_mainfile(filepath=a[0]); glb = a[1]; out = a[2]; budget = int(a[3]) if len(a) > 3 else 8000
for n in ("MC_Shoe_L", "MC_Shoe_R"):
    if n in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[n])
body = bpy.data.objects["BodyGame"]; rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"
V = np.array([v.co[:] for v in body.data.vertices])
fl = V[(V[:, 2] < 0.10) & (V[:, 0] > 0.04)]
foot_len = np.ptp(fl[:, 1]); heel_y = fl[:, 1].max(); cx = fl[fl[:, 2] < 0.03, 0].mean(); foot_w = np.ptp(fl[:, 0])

def sel(*objs, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]

# ---- high model, placed on the left foot
bpy.ops.import_scene.gltf(filepath=glb)
hi = [o for o in bpy.context.selected_objects if o.type == "MESH"][0]; hi.parent = None; hi.name = "ShoeHi"
sel(hi); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
S = np.array([v.co[:] for v in hi.data.vertices])
k = (foot_len + 0.03) / np.ptp(S[:, 0])
hi.data.transform(Matrix.Scale(k, 4) @ Matrix.Rotation(math.radians(90), 4, "Z"))       # toe (-X) -> -Y
S = np.array([v.co[:] for v in hi.data.vertices])
kx = max(1.0, (foot_w + 0.018) / np.ptp(S[:, 0]))                                        # never narrower than the foot
hi.data.transform(Matrix.Diagonal((kx, 1, 1, 1)))
S = np.array([v.co[:] for v in hi.data.vertices])
hi.data.transform(Matrix.Translation((cx - S[:, 0].mean(), heel_y + 0.012 - S[:, 1].max(), -S[:, 2].min())))

# ---- low model: weld, decimate
lo = hi.copy(); lo.data = hi.data.copy(); lo.name = lo.data.name = "MC_Shoe_L"
bpy.context.scene.collection.objects.link(lo)
bm = bmesh.new(); bm.from_mesh(lo.data)
n0 = len(bm.verts); bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-5); welded = n0 - len(bm.verts)
bm.to_mesh(lo.data); bm.free()
sel(lo)
d = lo.modifiers.new("dec", "DECIMATE"); d.ratio = budget / len(lo.data.polygons); d.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier="dec")
for p in lo.data.polygons: p.use_smooth = True
while lo.data.uv_layers: lo.data.uv_layers.remove(lo.data.uv_layers[0])
lo.data.uv_layers.new(name="UVMap")
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
bpy.ops.object.mode_set(mode="OBJECT")

# ---- bake high -> low
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 16; sc.cycles.device = "CPU"
lo.data.materials.clear(); mat = bpy.data.materials.new("MC_Sneaker"); mat.use_nodes = True; lo.data.materials.append(mat)
nt = mat.node_tree; bs = nt.nodes["Principled BSDF"]
def bake(kind, name, cs):
    img = bpy.data.images.new(name, RES, RES, float_buffer=False); img.colorspace_settings.name = cs
    tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = img
    for nd in nt.nodes: nd.select = False
    tn.select = True; nt.nodes.active = tn
    sel(hi, lo, active=lo)
    bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.006, max_ray_distance=0.02, margin=8,
                        pass_filter={"COLOR"} if kind == "DIFFUSE" else set())
    px = np.array(img.pixels[:]).reshape(RES, RES, 4); nt.nodes.remove(tn); bpy.data.images.remove(img); return px
NRM = bake("NORMAL", "sh_n", "Non-Color"); COL = bake("DIFFUSE", "sh_c", "sRGB")
# occlusion only from the high shoe itself: the low cage (coincident with it) and the body otherwise shadowed
# random patches of the sole and lining
lo.visible_diffuse = lo.visible_shadow = lo.visible_glossy = lo.visible_transmission = lo.visible_volume_scatter = False
hidden = [o for o in sc.objects if o not in (hi, lo) and not o.hide_render]
for o in hidden: o.hide_render = True
AO = bake("AO", "sh_ao", "Non-Color")
for o in hidden: o.hide_render = False
lo.visible_diffuse = lo.visible_shadow = lo.visible_glossy = lo.visible_transmission = lo.visible_volume_scatter = True
col = COL.copy(); col[..., :3] *= (0.55 + 0.45 * AO[..., :1])
os.makedirs(OUT_TEX, exist_ok=True)
from PIL import Image
paths = {}
for key, arr in (("basecolor", col), ("normal", NRM)):
    paths[key] = os.path.join(OUT_TEX, f"mc_sneaker_{key}.png")
    Image.fromarray(np.flipud((np.clip(arr[..., :3], 0, 1) * 255 + 0.5).astype(np.uint8))).save(paths[key])
def img(path, nonc):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color" if nonc else "sRGB"; im.pack()
    n = nt.nodes.new("ShaderNodeTexImage"); n.image = im; return n
tc = img(paths["basecolor"], False); tnn = img(paths["normal"], True); nm = nt.nodes.new("ShaderNodeNormalMap")
nt.links.new(tc.outputs["Color"], bs.inputs["Base Color"]); nt.links.new(tnn.outputs["Color"], nm.inputs["Color"])
nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"]); bs.inputs["Roughness"].default_value = 0.5
bpy.data.objects.remove(hi)

# ---- right shoe, weights
right = lo.copy(); right.data = lo.data.copy(); right.name = right.data.name = "MC_Shoe_R"
bpy.context.scene.collection.objects.link(right)
right.data.transform(Matrix.Scale(-1, 4, (1, 0, 0))); right.data.flip_normals()
for o in (lo, right):
    o.parent = rig
    for g in body.vertex_groups: o.vertex_groups.new(name=g.name)
    dt = o.modifiers.new("dt", "DATA_TRANSFER"); dt.object = body; dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}; dt.vert_mapping = "NEAREST"
    dt.layers_vgroup_select_src = "ALL"; dt.layers_vgroup_select_dst = "NAME"
    sel(o); bpy.ops.object.modifier_apply(modifier="dt")
    bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    o.modifiers.new("Armature", "ARMATURE").object = rig
# bare feet inside the shoes go
bm = bmesh.new(); bm.from_mesh(body.data)
dead = [f for f in bm.faces if all(v.co.z < 0.09 and abs(v.co.x) > 0.04 for v in f.verts)]
bmesh.ops.delete(bm, geom=dead, context="FACES"); bm.to_mesh(body.data); bm.free()
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("SHOES", json.dumps({"foot_len_m": round(float(foot_len), 3), "foot_w_m": round(float(foot_w), 3), "scale": round(float(k), 4),
      "width_scale": round(float(kx), 3), "welded_verts": welded, "tris_each": sum(len(p.vertices) - 2 for p in lo.data.polygons),
      "foot_faces_removed": len(dead), "maps": paths}))
