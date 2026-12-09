"""Face review overlays: the model rendered to match the owner's head photos, side by side and
blended 50/50, eyes lined up.

Usage: python overlay_ref.py -- model.blend out.png

The front photo's eye centres and chin were marked by hand on the 1254 px reference: eyes at
(515, 505) and (785, 505), chin at (650, 975). The model's eye centres come from its eyeball UV
islands. The orthographic camera is scaled so the eye spacing matches, then shifted so the eyes
line up. The side view uses the same scale, aligned on eye height and the front of the eye.
Rows: front (photo | model | 50/50), side (photo | model | 50/50)."""
import bpy, sys, math, numpy as np
from mathutils import Vector
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); out = a[1]
REF = "/home/user/Hood-Hero-Lab/art/source/hood-hero/protagonist-mc/ref/"
sc = bpy.context.scene
for o in sc.objects:
    if o.type == "ARMATURE": o.data.pose_position = "REST"
for n_ in ("MC_Hoodie", "MC_Tee", "MC_Hood", "MC_Chain"):
    if n_ in bpy.data.objects: bpy.data.objects[n_].hide_render = True
body = bpy.data.objects["BodyGame"]; me = body.data
uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
eyev = set()
for p in me.polygons:
    u = uv[list(p.loop_indices)].mean(0)
    if u[0] < 0.17 and 0.52 < u[1] < 0.66: eyev.update(p.vertices)
E = np.array([me.vertices[i].co[:] for i in eyev]); L = E[E[:, 0] > 0].mean(0); R = E[E[:, 0] < 0].mean(0)
eye_mid = (L + R) / 2; ipd = abs(L[0] - R[0])
RES = 1254; px_ipd = 270.0
ortho = ipd * RES / px_ipd
sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = sc.render.resolution_y = RES
w = sc.world or bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.42, 0.44, 1)
for i, (rx, rz, e) in enumerate([(55, 25, 3.0), (60, -110, 1.4), (35, 180, 1.0)]):
    Lo = bpy.data.objects.new(f"L{i}", bpy.data.lights.new(f"L{i}", "SUN")); Lo.data.energy = e
    Lo.rotation_euler = (math.radians(rx), 0, math.radians(rz)); sc.collection.objects.link(Lo)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = ortho
mpp = ortho / RES
# front: the eyes' midpoint goes to pixel (650, 505)
dx = (650 - RES / 2) * mpp; dz = (RES / 2 - 505) * mpp
cam.location = Vector((eye_mid[0] - dx, -2.0, eye_mid[2] + dz)); cam.rotation_euler = (math.radians(90), 0, 0)
sc.render.filepath = "/tmp/claude-0/s/589911164876/scratchpad/ov_front.png"; bpy.ops.render.render(write_still=True)
# side (camera on -X, looking +X, as in the photo: face to the left): eye front at about x px 255, eye height 485
eye_front_y = E[:, 1].min()
cam.rotation_euler = (math.radians(90), 0, math.radians(-90))
cam.location = Vector((-2.0, eye_front_y + (RES / 2 - 255) * mpp, eye_mid[2] + (RES / 2 - 485) * mpp))
sc.render.filepath = "/tmp/claude-0/s/589911164876/scratchpad/ov_side.png"; bpy.ops.render.render(write_still=True)
from PIL import Image
rows = []
for tag, ref in (("front", "mc-head-front-2026-12-07.png"), ("side", "mc-head-side-2026-12-07.png")):
    p = Image.open(REF + ref).convert("RGB").resize((RES, RES)); m = Image.open(f"/tmp/claude-0/s/589911164876/scratchpad/ov_{tag}.png").convert("RGB")
    rows.append([p, m, Image.blend(p, m, 0.5)])
sheet = Image.new("RGB", (3 * 627, 2 * 627))
for r, row in enumerate(rows):
    for c, im in enumerate(row): sheet.paste(im.resize((627, 627)), (627 * c, 627 * r))
sheet.save(out); print("OVERLAY", out, "ipd_m", round(float(ipd), 4))
