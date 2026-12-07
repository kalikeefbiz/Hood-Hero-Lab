"""Render the character's head (or whole body) from front, three-quarter and side, everything visible.

Usage: python render_views.py -- model.blend out.png
Env: FULL=1 frames the whole body; ACTION/FRAME pose it from a clip."""
import bpy, sys, os, math
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); sc = bpy.context.scene
rig = bpy.data.objects["GameRig"]
if os.environ.get("ACTION"):
    rig.animation_data_create(); rig.animation_data.action = bpy.data.actions[os.environ["ACTION"]]
    if rig.animation_data.action.slots and not rig.animation_data.action_slot: rig.animation_data.action_slot = rig.animation_data.action.slots[0]
    sc.frame_set(int(os.environ.get("FRAME", 1)))
else: rig.data.pose_position = "REST"
full = os.environ.get("FULL") == "1"
C = (0, -0.02, 0.95) if full else (0, -0.01, 1.66); OS = 2.1 if full else 0.42
sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = sc.render.resolution_y = 700
w = sc.world or bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.42, 0.44, 1)
for i, (rx, rz, e) in enumerate([(55, 20, 3.0), (60, -120, 1.5), (40, 120, 1.2)]):
    L = bpy.data.objects.new(f"L{i}", bpy.data.lights.new(f"L{i}", "SUN")); L.data.energy = e
    L.rotation_euler = (math.radians(rx), 0, math.radians(rz)); sc.collection.objects.link(L)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = OS
from PIL import Image
tiles = []
for ang in (0, 35, 90, 180):
    r = math.radians(ang); cam.location = (C[0] + 3 * math.sin(r), C[1] - 3 * math.cos(r), C[2]); cam.rotation_euler = (math.radians(90), 0, r)
    p = f"{a[1]}_{ang}.png"; sc.render.filepath = p; bpy.ops.render.render(write_still=True); tiles.append(Image.open(p).convert("RGB"))
o = Image.new("RGB", (700 * len(tiles), 700))
for i, t in enumerate(tiles): o.paste(t, (700 * i, 0))
o.save(a[1]); print("VIEWS", a[1])
