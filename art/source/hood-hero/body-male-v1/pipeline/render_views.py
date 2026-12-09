# Deformation captures: Cycles (CPU) clay renders of BodyGame, as one contact sheet.
#   python render_views.py -- in.blend out.png [--action Name --frames 1,10,20] [--views front,side,back,3q] [--size 360] [--focus x,y,z,dist] [--gun]
# --gun: a stand-in pistol in the right hand (review only: barrel along the hand, grip in the palm).
# Renders what the GameRig drives (linear skinning, no B-bones), i.e. what three.js shows.
import bpy, sys, math
from mathutils import Vector
argv = sys.argv[sys.argv.index("--") + 1:]
def opt(k, d=None):
    return argv[argv.index(k) + 1] if k in argv else d
blend, out = argv[0], argv[1]
bpy.ops.wm.open_mainfile(filepath=blend)
sc = bpy.context.scene
size = int(opt("--size", 360))
views = opt("--views", "front,side,back,3q").split(",")
frames = [int(f) for f in opt("--frames", str(sc.frame_current)).split(",")]
rigify = bpy.data.objects.get("BodyRig")
driver = rigify or bpy.data.objects.get("GameRig")   # the game .blend has only the baked GameRig
if opt("--action") and driver:
    driver.animation_data_create(); driver.animation_data.action = bpy.data.actions[opt("--action")]
    if rigify:   # motion-capture clips drive the legs through FK, as step 4 bakes them
        for s_ in "LR": rigify.pose.bones[f"thigh_parent.{s_}"]["IK_FK"] = float(bpy.data.actions[opt("--action")].get("leg_fk", 0))
bg = bpy.data.objects["BodyGame"]
for o in sc.objects:
    o.hide_render = o is not bg
if "--gun" in argv and bpy.data.objects.get("GameRig"):
    import bmesh
    me = bpy.data.meshes.new("gun"); bm = bmesh.new()
    def box(c, s):
        r = bmesh.ops.create_cube(bm, size=1.0)
        for v in r["verts"]: v.co = Vector((c[0] + v.co.x * s[0], c[1] + v.co.y * s[1], c[2] + v.co.z * s[2]))
    # hand_r local axes: +Y along the hand to the knuckles, +Z toward the index/thumb side, -X out of the palm.
    box((-0.03, 0.075, 0.0), (0.03, 0.035, 0.11))        # grip across the palm, along the knuckle line
    box((-0.03, 0.085, 0.07), (0.03, 0.20, 0.035))       # slide and barrel over the thumb web, along the hand
    bm.to_mesh(me); gun = bpy.data.objects.new("gun", me); sc.collection.objects.link(gun)
    gr = bpy.data.objects["GameRig"]; gun.parent = gr; gun.parent_type = "BONE"; gun.parent_bone = "hand_r"
    gun.location = (0, -gr.data.bones["hand_r"].length, 0)                  # bone parenting starts at the tail
    dark = bpy.data.materials.new("gunmat"); dark.use_nodes = True
    dark.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.03, 0.03, 0.03, 1); me.materials.append(dark)
    gun.hide_render = False
clay = bpy.data.materials.new("clay"); clay.use_nodes = True
p = clay.node_tree.nodes["Principled BSDF"]; p.inputs["Base Color"].default_value = (0.55, 0.42, 0.34, 1); p.inputs["Roughness"].default_value = 0.6
bg.data.materials.clear(); bg.data.materials.append(clay)
for poly in bg.data.polygons: poly.use_smooth = True
world = bpy.data.worlds.new("w"); sc.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.32, 0.34, 0.38, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sc.collection.objects.link(sun)
sun.data.energy = 3.5; sun.rotation_euler = (math.radians(50), math.radians(-25), math.radians(-30))
fill = bpy.data.objects.new("fill", bpy.data.lights.new("fill", "SUN")); sc.collection.objects.link(fill)
fill.data.energy = 1.0; fill.rotation_euler = (math.radians(60), math.radians(30), math.radians(150))
floor = bpy.data.objects.new("floor", bpy.data.meshes.new("floor")); sc.collection.objects.link(floor)
floor.data.from_pydata([(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [], [(0, 1, 2, 3)]); floor.hide_render = False
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 50
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = int(opt("--samples", 12)); sc.cycles.use_denoising = True
sc.render.resolution_x = size; sc.render.resolution_y = int(size * 1.4); sc.render.film_transparent = False
YAW = {"front": 0, "side": 90, "back": 180, "3q": 35, "side_r": -90, "3q_back": 145}
focus = [float(x) for x in opt("--focus", "0,0,0.95,4.2").split(",")]
tiles = []
for f in frames:
    sc.frame_set(f)
    # Follow the body: focus offset from the pelvis.
    pel = bpy.data.objects["GameRig"].pose.bones["pelvis"]
    c = bpy.data.objects["GameRig"].matrix_world @ pel.head
    tgt = Vector((c.x + focus[0], c.y + focus[1], focus[2] if opt("--focus") else c.z + focus[2] - 0.95))
    for v in views:
        a = math.radians(YAW[v]); d = focus[3]
        cam.location = tgt + Vector((math.sin(a) * d, -math.cos(a) * d, 0.12 * d))
        cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
        path = f"{out}.f{f}.{v}.png"; sc.render.filepath = path
        bpy.ops.render.render(write_still=True); tiles.append(path)
print("TILES " + " ".join(tiles))
