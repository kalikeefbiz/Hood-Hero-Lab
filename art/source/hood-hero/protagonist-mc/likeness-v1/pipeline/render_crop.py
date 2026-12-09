"""Close-up review renders of a region (garment work).

Usage: python render_crop.py -- model.blend out.png CZ SCALE YAW [YAW ...]
Env: ACTION and FRAME pose the rig (default: the rest pose the garments were simulated in); CX (default 0).
Ortho camera centred at height CZ, SCALE metres across; one tile per yaw (0 = front, 180 = back)."""
import bpy, sys, os, math
from PIL import Image
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); sc = bpy.context.scene; rig = bpy.data.objects["GameRig"]
if os.environ.get("ACTION"):
    rig.data.pose_position = "POSE"; rig.animation_data_create(); rig.animation_data.action = bpy.data.actions[os.environ["ACTION"]]
    if rig.animation_data.action.slots: rig.animation_data.action_slot = rig.animation_data.action.slots[0]
    sc.frame_set(int(os.environ.get("FRAME", 1)))
else:
    rig.data.pose_position = "REST"
sc.render.engine = "BLENDER_EEVEE"; R = int(os.environ.get("RES", 700)); sc.render.resolution_x = sc.render.resolution_y = R
w = sc.world or bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.42, 0.44, 1)
for i, (rx, rz, e) in enumerate([(50, 25, 3.0), (60, -120, 1.4), (35, 150, 1.2)]):
    L = bpy.data.objects.new(f"L{i}", bpy.data.lights.new(f"L{i}", "SUN")); L.data.energy = e
    L.rotation_euler = (math.radians(rx), 0, math.radians(rz)); sc.collection.objects.link(L)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cz, scl = float(a[2]), float(a[3]); cam.data.ortho_scale = scl; cx = float(os.environ.get("CX", 0))
tiles = []
for yaw in a[4:]:
    r = math.radians(float(yaw)); cam.location = (cx + 3 * math.sin(r), -3 * math.cos(r), cz); cam.rotation_euler = (math.radians(90), 0, r)
    p = f"{a[1]}_{yaw}.png"; sc.render.filepath = p; bpy.ops.render.render(write_still=True); tiles.append(Image.open(p).convert("RGB"))
o = Image.new("RGB", (R * len(tiles), R))
for i, t in enumerate(tiles): o.paste(t, (R * i, 0))
o.save(a[1]); print("CROP", a[1])
