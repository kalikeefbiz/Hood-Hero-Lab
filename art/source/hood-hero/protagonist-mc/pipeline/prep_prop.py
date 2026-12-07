# Prepare a Meshy handgun model as a hand prop: real length, barrel along +Y (Blender), top up,
# origin at the palm point on the grip, textures downsized (it is a few dozen pixels on a phone).
#   prep_prop.py meshy_model.glb out.glb [length_m=0.19] [tex=512]
# The palm point is the middle of the grip: the rear-bottom part of the silhouette.
import bpy, sys, math
import numpy as np
from mathutils import Matrix, Vector

src, out = sys.argv[1], sys.argv[2]
length = float(sys.argv[3]) if len(sys.argv) > 3 else 0.19
tex = int(sys.argv[4]) if len(sys.argv) > 4 else 512
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
ob = [o for o in bpy.data.objects if o.type == "MESH"][0]
for o in list(bpy.data.objects):
    if o is not ob: bpy.data.objects.remove(o)
ob.parent = None
bpy.context.view_layer.objects.active = ob; ob.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
v = np.array([tuple(p.co) for p in ob.data.vertices])
ext = v.max(0) - v.min(0)
# Long axis = barrel; the thinnest = width; the remaining = height.
order = np.argsort(ext)
w_ax, h_ax, l_ax = order[0], order[1], order[2]
# Which way is up: the grip hangs below the slide, so the half of the height with fewer
# vertices spread over the full length is the bottom... simpler: the slide spans the whole
# length at the top; the grip only covers the rear part at the bottom.
def span(mask): return np.ptp(v[mask, l_ax]) if mask.any() else 0
mid_h = (v[:, h_ax].max() + v[:, h_ax].min()) / 2
up_sign = 1 if span(v[:, h_ax] > mid_h) > span(v[:, h_ax] < mid_h) else -1
lo = v[:, h_ax] * up_sign < np.percentile(v[:, h_ax] * up_sign, 25)   # bottom quarter: the grip
mid_l = (v[:, l_ax].max() + v[:, l_ax].min()) / 2
fwd_sign = -1 if v[lo, l_ax].mean() > mid_l else 1                      # barrel points away from the grip
R = np.zeros((3, 3))
R[1, l_ax] = fwd_sign; R[2, h_ax] = up_sign
R[0] = np.cross(R[1], R[2])                                             # right-handed
M = Matrix(R.tolist()).to_4x4()
ob.data.transform(M)
s = length / ext[l_ax]
ob.data.transform(Matrix.Scale(s, 4))
v = np.array([tuple(p.co) for p in ob.data.vertices])
# Palm point: middle of the grip = centroid of the vertices between 20% and 55% of the height,
# in the rear 45% of the length.
z0, z1 = v[:, 2].min(), v[:, 2].max(); y0, y1 = v[:, 1].min(), v[:, 1].max()
band = (v[:, 2] > z0 + 0.2 * (z1 - z0)) & (v[:, 2] < z0 + 0.55 * (z1 - z0)) & (v[:, 1] < y0 + 0.45 * (y1 - y0))
palm = v[band].mean(0); palm[0] = (v[:, 0].max() + v[:, 0].min()) / 2
ob.data.transform(Matrix.Translation(-Vector(palm)))
ob.name = "Law19"
for img in bpy.data.images:
    if img.size[0] > tex: img.scale(tex, tex)
for img in bpy.data.images: img.pack()
d = ob.dimensions
print(f"prop L={d.y:.3f} H={d.z:.3f} W={d.x:.3f} tris={sum(len(p.vertices) - 2 for p in ob.data.polygons)} up={up_sign} fwd={fwd_sign}")
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True)
