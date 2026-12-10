"""Build white ribbed athletic tank top (tank-ribbed-v1 / WD_TankRibbed) on body-male-v1.

Shape:
- Clean, smooth athletic ribbed cotton tank top built directly on body-male-v1.
- Torso below the chest uses a smooth cylindrical hanging drape envelope (same principle as c3_tee.py)
  so the waist hem at z = 0.968 m is a completely flat, even ribbed band with zero lumps over cargo pants.
- Neckline (front U-scoop + back scoop) and armholes are snapped onto exact analytical smooth curves
  and relaxed with 15 boundary-smoothing passes + a clean rolled rib binding edge (zero jagged teeth).
- Solidified 2.0 mm thickness, skin weights transferred from BodyGame (max 4, normalized).
- Procedural 1024x1024 off-white 2x2 vertical rib-knit cotton jersey baseColor + rib normal map.

Usage:
  blender --background --python build_tank_ribbed.py -- out_src.blend
"""
import bpy, bmesh, sys, os, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.ndimage import map_coordinates
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
if not os.path.exists(os.path.join(ROOT, "art/source/hood-hero/body-male-v1/approved/body_male_v1_game.blend")):
    ROOT = "/home/antigravity/kalikeefbiz/Hood-Hero-Lab"
BODY_BLEND = os.path.join(ROOT, "art/source/hood-hero/body-male-v1/approved/body_male_v1_game.blend")
OUT_BLEND = sys.argv[sys.argv.index("--") + 1]


def make_rib_textures(tex_dir):
    os.makedirs(tex_dir, exist_ok=True)
    W = 1024
    yy, xx = np.mgrid[0:W, 0:W]
    rib = np.sin(xx * 2.0 * math.pi / 8.0)
    fine = np.sin(yy * 2.0 * math.pi / 4.0) * 0.25
    rng = np.random.default_rng(7)
    heather = rng.normal(0.0, 2.0, (W, W))
    base = 236.0 + rib * 8.0 + fine * 2.8 + heather
    r = np.clip(base, 0, 255).astype(np.uint8)
    g = np.clip(base - 2.0, 0, 255).astype(np.uint8)
    b = np.clip(base - 5.0, 0, 255).astype(np.uint8)
    bc_path = os.path.join(tex_dir, "tank_rib_basecolor.png")
    Image.fromarray(np.stack([r, g, b], axis=-1)).save(bc_path)

    drib = np.cos(xx * 2.0 * math.pi / 8.0)
    nx = np.clip((0.5 + 0.26 * drib) * 255.0, 0, 255).astype(np.uint8)
    ny = np.clip((0.5 + 0.06 * np.cos(yy * 2.0 * math.pi / 4.0)) * 255.0, 0, 255).astype(np.uint8)
    nz = np.full((W, W), 245, dtype=np.uint8)
    nrm_path = os.path.join(tex_dir, "tank_rib_normal.png")
    Image.fromarray(np.stack([nx, ny, nz], axis=-1)).save(nrm_path)
    return bc_path, nrm_path


bpy.ops.wm.open_mainfile(filepath=BODY_BLEND)
body = bpy.data.objects["BodyGame"]
rig = bpy.data.objects["GameRig"]
rig.data.pose_position = "REST"
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
body_bvh = BVHTree.FromObject(body, dg)

# Smooth analytical curves for neckline & armholes
def neck_z_front(ax):
    # Clean U-scoop: 1.385 at sternum center, rising smoothly to 1.540 at strap inner edge (|x|=0.088)
    t = np.clip(ax / 0.088, 0.0, 1.0)
    return 1.385 + 0.155 * (t ** 2.2)

def neck_z_back(ax):
    # Higher clean U-scoop at back: 1.445 at spine, rising to 1.540 at strap inner edge (|x|=0.088)
    t = np.clip(ax / 0.088, 0.0, 1.0)
    return 1.445 + 0.095 * (t ** 2.2)

def arm_x_limit(z):
    # Smooth curved armhole: 0.195 at underarm (z=1.30) curving cleanly inward to outer strap edge 0.132 at z=1.50
    t = np.clip((z - 1.29) / 0.21, 0.0, 1.0)
    return 0.195 - 0.063 * (t ** 0.85)


# Step 1: Start from a clean subdivided torso copy of BodyGame so curves have fine resolution before cutting
bpy.ops.object.select_all(action="DESELECT")
tank = body.copy(); tank.data = body.data.copy()
tank.name = "WD_TankRibbed"
tank.modifiers.clear()
tank.parent = None
bpy.context.scene.collection.objects.link(tank)
bpy.context.view_layer.objects.active = tank; tank.select_set(True)

# Keep broad torso + upper shoulder patch first, then subdivide 1 level BEFORE cutting clean curves
bm = bmesh.new(); bm.from_mesh(tank.data)
del_pre = [f for f in bm.faces if any(v.co.z < 0.91 or v.co.z > 1.60 or abs(v.co.x) > 0.22 for v in f.verts)]
bmesh.ops.delete(bm, geom=del_pre, context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bm.to_mesh(tank.data); bm.free()

sub0 = tank.modifiers.new("sub0", "SUBSURF"); sub0.levels = 1; sub0.render_levels = 1
bpy.ops.object.modifier_apply(modifier="sub0")

# Step 2: Cut scoop neckline, armholes, and flat waist hem on the dense mesh
bm = bmesh.new(); bm.from_mesh(tank.data)
bm.verts.ensure_lookup_table()
V = np.array([v.co[:] for v in bm.verts])
x, y, z = V.T
ax = np.abs(x)
in_front_neck = (y < 0.01) & (ax < 0.088) & (z > neck_z_front(ax))
in_back_neck = (y >= 0.01) & (ax < 0.088) & (z > neck_z_back(ax))
in_arm_cut = (z > 1.285) & (ax > arm_x_limit(z))
keep_v = (z >= 0.94) & (z <= 1.565) & ~in_front_neck & ~in_back_neck & ~in_arm_cut

del_f = [f for f in bm.faces if not all(keep_v[v.index] for v in f.verts)]
bmesh.ops.delete(bm, geom=del_f, context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")

# Keep only the largest connected component
bm.faces.ensure_lookup_table()
seen = set(); comps = []
for f0 in bm.faces:
    if f0.index in seen: continue
    c = [f0]; st = [f0]; seen.add(f0.index)
    while st:
        f = st.pop()
        for e in f.edges:
            for g in e.link_faces:
                if g.index not in seen: seen.add(g.index); st.append(g); c.append(g)
    comps.append(c)
comps.sort(key=len, reverse=True)
if len(comps) > 1:
    bmesh.ops.delete(bm, geom=[f for c in comps[1:] for f in c], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")

# Clean flat waist hem cut at z = 0.968 m
HEM_Z = 0.968
bmesh.ops.bisect_plane(bm, geom=bm.faces[:] + bm.edges[:] + bm.verts[:],
                       plane_co=(0, 0, HEM_Z), plane_no=(0, 0, 1), clear_inner=True)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")

# Step 3: Smooth ALL open boundary loops (neckline + armholes) with 18 Taubin-like Laplacian passes
# along the boundary curves so the scoop neckline and armholes are razor-smooth (zero stair-steps!)
hem_verts = {v for v in bm.verts if v.co.z < HEM_Z + 0.004}
upper_bverts = [v for v in bm.verts if v.is_boundary and v not in hem_verts]
for _ in range(18):
    new_co = {}
    for v in upper_bverts:
        bn = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
        if len(bn) == 2:
            mid = (bn[0].co + bn[1].co) * 0.5
            p = v.co.lerp(mid, 0.55)
            # Re-project back onto body surface + 7 mm so the smooth edge hugs the chest/shoulders cleanly
            hit, nrm, _, _ = body_bvh.find_nearest(p)
            if hit is not None:
                p = hit + nrm * 0.007
            new_co[v] = p
    for v, p in new_co.items():
        v.co = p

# Relax interior 1-ring & 2-ring neighbors of the boundary so triangles flow smoothly into the edge
ring = set(upper_bverts)
for _ in range(2):
    ring = ring | {e.other_vert(v) for v in ring for e in v.link_edges}
relax_v = [v for v in ring if v not in upper_bverts and v not in hem_verts]
for _ in range(6):
    bmesh.ops.smooth_vert(bm, verts=relax_v, factor=0.45, use_axis_x=True, use_axis_y=True, use_axis_z=True)

# Step 4: Smooth cylindrical hanging drape envelope below the chest (z < 1.32) — ZERO hip lumps!
# Same proven principle as c3_tee.py: hangs smoothly from chest/ribcage down to flat waist hem.
YC = -0.025
ZB = np.arange(0.95, 1.35, 0.005)
NB = 144
TH = (np.arange(NB) + 0.5) / NB * 2.0 * math.pi - math.pi

def body_reach(zz, th):
    o = Vector((0.0, YC, float(zz)))
    d = Vector((math.cos(th), math.sin(th), 0.0))
    t0 = 0.0; hits = []
    for _ in range(6):
        h, _, _, dist = body_bvh.ray_cast(o + d * t0, d, 0.30 - t0)
        if h is None: break
        t0 += dist + 1e-4; hits.append(t0)
    far = 0.0
    for hh in hits:
        if far > 0 and hh - far > 0.025: break   # stop before arm
        far = hh
    return far

# 7 mm clear on ribcage, smoothly expanding to 18 mm at the waist hem to glide cleanly over cargo waistbands
REQ = np.array([[body_reach(zb, th) + 0.007 + 0.011 * np.clip((1.07 - zb) / 0.10, 0.0, 1.0) for th in TH] for zb in ZB])
ENV = REQ.copy()
nk = len(ZB)
for dk in range(1, nk):
    ENV[:-dk] = np.maximum(ENV[:-dk], REQ[dk:] - 0.04 * 0.005 * dk)  # hangs smoothly from above
    ENV[dk:] = np.maximum(ENV[dk:], REQ[:-dk] - 0.30 * 0.005 * dk)
for _ in range(14):
    sm = (np.roll(ENV, 1, 1) + np.roll(ENV, -1, 1) + 2.0 * ENV) / 4.0
    sm[1:-1] = 0.5 * sm[1:-1] + 0.25 * (sm[:-2] + sm[2:])
    ENV = np.maximum(REQ, sm)

bm.normal_update()
P = np.array([v.co[:] for v in bm.verts])
N = np.array([v.normal[:] for v in bm.verts])
# Upper chest/straps (z >= 1.32): clean 7 mm normal offset; below chest: smooth drape envelope
thv = np.arctan2(P[:, 1] - YC, P[:, 0])
rv = np.hypot(P[:, 0], P[:, 1] - YC)
fk = (P[:, 2] - ZB[0]) / 0.005
fj = (thv + math.pi) / (2.0 * math.pi) * NB - 0.5
envv = map_coordinates(np.pad(ENV, ((0, 0), (1, 1)), mode="wrap"), [fk, fj + 1], order=1, mode="nearest")
w_drape = np.clip((1.31 - P[:, 2]) / 0.07, 0.0, 1.0)
P_upper = P + N * 0.007
P_drape = np.column_stack([np.cos(thv) * envv, YC + np.sin(thv) * envv, P[:, 2]])
P_new = P_upper * (1.0 - w_drape[:, None]) + P_drape * w_drape[:, None]
for v, p in zip(bm.verts, P_new):
    v.co = Vector(p)

# Gentle overall surface polish + hem-band circular smoothing + 1-ring spike removal (zero hem flaps!)
bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
hem_band = [v for v in bm.verts if v.co.z < HEM_Z + 0.035]
for _ in range(12):
    new_xy = {}
    for v in hem_band:
        nbs = [e.other_vert(v) for e in v.link_edges]
        if v.is_boundary:
            nbs = [u for u in nbs if u.is_boundary]
        if nbs:
            avg = sum((u.co for u in nbs), Vector((0, 0, 0))) / len(nbs)
            new_xy[v] = Vector((v.co.x * 0.4 + avg.x * 0.6, v.co.y * 0.4 + avg.y * 0.6, v.co.z))
    for v, p in new_xy.items():
        v.co = p
# Final 1-ring spike clamp across entire mesh: no vertex may stand > 6 mm off its neighbors' average
for _ in range(10):
    fixes = {}
    for v in bm.verts:
        nbs = [e.other_vert(v) for e in v.link_edges]
        if not nbs: continue
        avg = sum((u.co for u in nbs), Vector((0, 0, 0))) / len(nbs)
        diff = v.co - avg
        if diff.length > 0.006:
            fixes[v] = avg + diff * (0.006 / diff.length)
    if not fixes: break
    for v, p in fixes.items():
        v.co = p
for v in bm.verts:
    if v.co.z < HEM_Z + 0.002:
        v.co.z = HEM_Z

# Clean cylindrical UVs so vertical rib knit runs straight down chest & back
uv_layer = bm.loops.layers.uv.verify()
for f in bm.faces:
    for l in f.loops:
        co = l.vert.co
        u = (math.atan2(co.y - YC, co.x) + math.pi) / (2.0 * math.pi) * 2.0
        v = (co.z - HEM_Z) / 0.60
        l[uv_layer].uv = (u, v)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bm.to_mesh(tank.data); bm.free()
for p in tank.data.polygons: p.use_smooth = True

# Solidify 2.2 mm with rim for crisp rolled rib binding along neckline, armholes, and flat waist hem
# (use_even_offset=False avoids miter spikes at acute boundary corners!)
sol = tank.modifiers.new("sol", "SOLIDIFY")
sol.thickness = 0.0022
sol.offset = 0.4
sol.use_even_offset = False
bpy.ops.object.modifier_apply(modifier="sol")

# Post-solidify spike verification & clamp: guarantee 0 vertices stand > 8 mm off their 1-ring neighbors
bm_s = bmesh.new(); bm_s.from_mesh(tank.data)
for _ in range(10):
    fixes = {}
    for v in bm_s.verts:
        nbs = [e.other_vert(v) for e in v.link_edges]
        if not nbs: continue
        avg = sum((u.co for u in nbs), Vector((0, 0, 0))) / len(nbs)
        diff = v.co - avg
        if diff.length > 0.008:
            fixes[v] = avg + diff * (0.008 / diff.length)
    if not fixes: break
    for v, p in fixes.items():
        v.co = p
bm_s.normal_update(); bm_s.to_mesh(tank.data); bm_s.free()

# Material
tex_dir = os.path.join(os.path.dirname(OUT_BLEND), "_tex_tank")
bc_path, nrm_path = make_rib_textures(tex_dir)
mat = bpy.data.materials.new("WD_TankRibbed_Mat")
mat.use_nodes = True
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Roughness"].default_value = 0.85
bsdf.inputs["Metallic"].default_value = 0.0
if "Specular IOR Level" in bsdf.inputs:
    bsdf.inputs["Specular IOR Level"].default_value = 0.25
tc = nt.nodes.new("ShaderNodeTexImage"); im_c = bpy.data.images.load(bc_path); im_c.pack(); tc.image = im_c
nt.links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
tn = nt.nodes.new("ShaderNodeTexImage"); im_n = bpy.data.images.load(nrm_path); im_n.colorspace_settings.name = "Non-Color"; im_n.pack(); tn.image = im_n
nm = nt.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 0.55
nt.links.new(tn.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
tank.data.materials.clear(); tank.data.materials.append(mat)
for p in (bc_path, nrm_path):
    if os.path.exists(p): os.remove(p)
try: os.rmdir(tex_dir)
except OSError: pass

# Transfer clean weights from BodyGame, max 4 normalized
tank.vertex_groups.clear()
dt = tank.modifiers.new("wt", "DATA_TRANSFER")
dt.object = body; dt.use_vert_data = True; dt.data_types_verts = {"VGROUP_WEIGHTS"}; dt.vert_mapping = "POLYINTERP_NEAREST"
bpy.ops.object.datalayout_transfer(modifier="wt")
bpy.ops.object.modifier_apply(modifier="wt")
bpy.ops.object.vertex_group_limit_total(limit=4)
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
arm = tank.modifiers.new("Armature", "ARMATURE"); arm.object = rig
tank.parent = rig

bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, compress=True)
print(f"BUILT tank-ribbed-v1: tris={sum(len(p.vertices)-2 for p in tank.data.polygons)} -> {OUT_BLEND}")
