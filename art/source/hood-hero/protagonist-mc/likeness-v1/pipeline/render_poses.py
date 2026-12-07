"""Pose sheet: the character in several clip frames, three-quarter view, upper body.

Usage: python render_poses.py -- model.blend out.png ACTION:FRAME [ACTION:FRAME ...]
Env: FULL=1 frames the whole body; TORSO=1 frames head to hips (for the body definition); YAW (default 35) turns the view. Used to check the head graft, hair and neck join in motion."""
import bpy, sys, os, math
from PIL import Image
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); sc = bpy.context.scene; rig = bpy.data.objects["GameRig"]
rig.data.pose_position = "POSE"; rig.animation_data_create()
full = os.environ.get("FULL") == "1"; torso = os.environ.get("TORSO") == "1"; YAW = float(os.environ.get("YAW", 35))
sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = sc.render.resolution_y = 600
w = sc.world or bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.42, 0.44, 1)
for i, (rx, rz, e) in enumerate([(55, 20, 3.0), (60, -120, 1.5), (40, 120, 1.2)]):
    L = bpy.data.objects.new(f"L{i}", bpy.data.lights.new(f"L{i}", "SUN")); L.data.energy = e
    L.rotation_euler = (math.radians(rx), 0, math.radians(rz)); sc.collection.objects.link(L)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = 2.0 if full else 1.0 if torso else 0.6
tiles = []
for spec in a[2:]:
    act, fr = spec.split(":"); rig.animation_data.action = bpy.data.actions[act]
    if rig.animation_data.action.slots: rig.animation_data.action_slot = rig.animation_data.action.slots[0]
    sc.frame_set(int(fr))
    head = rig.matrix_world @ rig.pose.bones["head"].head
    cz = 0.95 if full else 1.25 if torso else head.z - 0.05; cx, cy = (head.x, head.y)
    r = math.radians(YAW); cam.location = (cx + 3 * math.sin(r), cy - 3 * math.cos(r), cz); cam.rotation_euler = (math.radians(90), 0, r)
    p = f"{a[1]}_{act}_{fr}.png"; sc.render.filepath = p; bpy.ops.render.render(write_still=True); tiles.append(Image.open(p).convert("RGB"))
o = Image.new("RGB", (600 * len(tiles), 600))
for i, t in enumerate(tiles): o.paste(t, (600 * i, 0))
o.save(a[1]); print("POSES", a[1])
