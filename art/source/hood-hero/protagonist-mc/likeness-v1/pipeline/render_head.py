"""Close-up head renders (front, three-quarter, side) of a body blend, optionally with an extra
object appended from another blend. Usage:
  python render_head.py -- body.blend out_prefix [extra.blend OBJNAME]
Writes <out_prefix>_front.png, _34.png, _side.png (EEVEE, even studio light, orthographic)."""
import bpy, sys, math
from mathutils import Vector
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); pre = a[1]
import os
ZC = float(os.environ.get("ZC", "1.68")); OS = float(os.environ.get("OS", "0.42"))
if len(a) > 3:
    with bpy.data.libraries.load(a[2]) as (src, dst): dst.objects = [a[3]]
    for o in dst.objects: bpy.context.scene.collection.objects.link(o)
sc = bpy.context.scene
ACT = os.environ.get("ACTION"); FR = int(os.environ.get("FRAME", "1"))
for o in sc.objects:
    if o.type == "ARMATURE":
        if ACT:
            o.data.pose_position = "POSE"; o.animation_data.action = bpy.data.actions[ACT]
            if o.animation_data.action_slot is None and o.animation_data.action.slots: o.animation_data.action_slot = o.animation_data.action.slots[0]
        else: o.data.pose_position = "REST"
if ACT: sc.frame_set(FR)
sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = sc.render.resolution_y = 900
sc.render.film_transparent = False
w = bpy.data.worlds.new("w") if not sc.world else sc.world; sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.45, 0.45, 0.47, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 1.0
for i, (rx, rz, e) in enumerate([(50, 30, 3.0), (60, -120, 1.5), (40, 180, 1.0)]):
    L = bpy.data.objects.new(f"L{i}", bpy.data.lights.new(f"L{i}", "SUN")); L.data.energy = e
    L.rotation_euler = (math.radians(rx), 0, math.radians(rz)); sc.collection.objects.link(L)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = OS
c = Vector((0, -0.02, ZC))
VIEWS = [("front", 0), ("34", 35), ("side", 90), ("back", 180)] if os.environ.get("BACK") else [("front", 0), ("34", 35), ("side", 90)]
for tag, yaw in VIEWS:
    r = math.radians(yaw); d = Vector((math.sin(r), -math.cos(r), 0))
    cam.location = c + d * 2.0
    cam.rotation_euler = (math.radians(90), 0, r)
    sc.render.filepath = f"{pre}_{tag}.png"; bpy.ops.render.render(write_still=True)
print("RENDERED", pre)
