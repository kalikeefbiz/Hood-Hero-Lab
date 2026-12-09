"""Character step 4: the Blender review sheets of a delivery (from the MC's render_views.py and render_poses.py).

Usage: python ch4_previews.py -- source.blend previews_dir
Writes three sheets, each framed from this character's own skeleton (any height):
  <id>_contact.png  whole body at rest: front, three-quarter, side, back
  <id>_head.png     head and neck at rest: front, three-quarter, side, back
  <id>_motion.png   whole body, three-quarter: Walk and Run contact and passing frames, AimRaised, AimOneHand,
                    Squat (the stress poses for neckline, shoulders, hems and ankles)
The three.js sheets (the renderer the city uses) come from scripts/review-character.mjs, run by
build_character.py after this. Prints PREVIEWS json."""
import bpy, sys, os, math, json, tempfile
from PIL import Image
src, out = sys.argv[sys.argv.index("--") + 1:][:2]
os.makedirs(out, exist_ok=True); tmp = tempfile.mkdtemp(prefix="ch4_")
bpy.ops.wm.open_mainfile(filepath=src); sc = bpy.context.scene; rig = bpy.data.objects["GameRig"]
CID = sc.get("character") or os.path.basename(src).replace("_source.blend", "")
sc.render.engine = os.environ.get("PREVIEW_ENGINE", "BLENDER_EEVEE"); S = 600; sc.render.resolution_x = sc.render.resolution_y = S
if sc.render.engine == "BLENDER_WORKBENCH":
    sc.display.shading.light = "STUDIO"; sc.display.shading.color_type = "TEXTURE"
w = sc.world or bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.42, 0.44, 1)
for i, (rx, rz, e) in enumerate([(55, 20, 3.0), (60, -120, 1.5), (40, 120, 1.2)]):
    L = bpy.data.objects.new(f"L{i}", bpy.data.lights.new(f"L{i}", "SUN")); L.data.energy = e
    L.rotation_euler = (math.radians(rx), 0, math.radians(rz)); sc.collection.objects.link(L)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"
rig.animation_data_create(); rig.animation_data.action = None; rig.data.pose_position = "REST"; bpy.context.view_layer.update()
meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == rig]
H = max((o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices)

def shot(name, cx, cy, cz, yaw, scale):
    cam.data.ortho_scale = scale; r = math.radians(yaw)
    cam.location = (cx + 3 * math.sin(r), cy - 3 * math.cos(r), cz); cam.rotation_euler = (math.radians(90), 0, r)
    p = os.path.join(tmp, name + ".png"); sc.render.filepath = p; bpy.ops.render.render(write_still=True)
    return Image.open(p).convert("RGB")

def sheet(tiles, name):
    o = Image.new("RGB", (S * len(tiles), S))
    for i, t in enumerate(tiles): o.paste(t, (S * i, 0))
    p = os.path.join(out, f"{CID}_{name}.png"); o.save(p); return p

made = []
made.append(sheet([shot(f"c{a}", 0, 0, H / 2, a, H * 1.12) for a in (0, 35, 90, 180)], "contact"))
hz = (rig.matrix_world @ rig.data.bones["head"].head_local).z
made.append(sheet([shot(f"h{a}", 0, 0, hz + 0.04, a, 0.45) for a in (0, 35, 90, 180)], "head"))
rig.data.pose_position = "POSE"; tiles = []
for act, fr in (("Walk", 1), ("Walk", 9), ("Run", 1), ("Run", 6), ("AimRaised", 60), ("AimOneHand", 60), ("Squat", 40)):
    if act not in bpy.data.actions: continue
    rig.animation_data.action = bpy.data.actions[act]
    if rig.animation_data.action.slots: rig.animation_data.action_slot = rig.animation_data.action.slots[0]
    sc.frame_set(fr); bpy.context.view_layer.update()
    tiles.append(shot(f"m{act}{fr}", 0, 0, H / 2, 35, H * 1.12))
made.append(sheet(tiles, "motion"))
print("PREVIEWS", json.dumps(made))
