"""Render the head straight-on (front, or left profile) with a known orthographic camera, for
landmark fitting.

Usage: python render_cam.py -- model.blend skin.blend out_prefix
Writes <prefix>_front.png, <prefix>_side.png and <prefix>_cam.json (pixel <-> world mapping).
Hair, jewellery and clothes are hidden. The skin material from skin.blend (MC_Skin) is put on the
body so the landmark detector sees a face, not clay."""
import bpy, sys, math, json
from mathutils import Vector
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); pre = a[2]
with bpy.data.libraries.load(a[1]) as (src, dst): dst.materials = ["MC_Skin"]
body = bpy.data.objects["BodyGame"]; body.data.materials.clear(); body.data.materials.append(dst.materials[0])
sc = bpy.context.scene
for o in sc.objects:
    if o.type == "ARMATURE": o.data.pose_position = "REST"
    if o.type == "MESH" and o.name != "BodyGame": o.hide_render = True
RES = 1254; ORTHO = 0.30; C = Vector((0.0, -0.03, 1.665))
sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = sc.render.resolution_y = RES
w = sc.world or bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.42, 0.44, 1)
for i, (rx, rz, e) in enumerate([(55, 20, 3.0), (60, -120, 1.5), (40, 120, 1.2)]):
    L = bpy.data.objects.new(f"L{i}", bpy.data.lights.new(f"L{i}", "SUN")); L.data.energy = e
    L.rotation_euler = (math.radians(rx), 0, math.radians(rz)); sc.collection.objects.link(L)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = ORTHO
views = {"front": (Vector((C.x, -2.0, C.z)), (math.radians(90), 0, 0)),
         # left profile, face pointing to image-left like the owner's side photo: camera on the model's left (+X)
         "side": (Vector((2.0, C.y, C.z)), (math.radians(90), 0, math.radians(90)))}
for tag, (loc, rot) in views.items():
    cam.location = loc; cam.rotation_euler = rot
    sc.render.filepath = f"{pre}_{tag}.png"; bpy.ops.render.render(write_still=True)
json.dump({"res": RES, "ortho": ORTHO, "centre": list(C)}, open(f"{pre}_cam.json", "w"))
print("CAM", pre)
