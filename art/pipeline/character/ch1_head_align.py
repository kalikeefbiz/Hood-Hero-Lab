"""Character step 1a: line the Meshy head up with the body's head (from the MC's l2a_align_scan.py).

Usage: python ch1_head_align.py -- body.blend head.glb out_head.blend

The head (Meshy multi-image-to-3D from the character's approved head-front and head-side references) arrives at an
arbitrary scale and position. It is decimated to a working density, then a similarity transform
(scale, rotation, translation) is solved by ICP: the body's central face (eyes, nose, mouth, chin;
no forehead, sides or hair, which the scan covers with curls) against the nearest scan surface.
Several starting scales are tried and the lowest residual wins. Writes the aligned, decimated scan
with its textures as SCAN in out_scan.blend and prints ALIGN json."""
import bpy, sys, os, json, numpy as np
from mathutils import Matrix
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
body_blend, scan_glb, out = a
bpy.ops.wm.open_mainfile(filepath=body_blend)
body = bpy.data.objects["BodyGame"]
B = np.array([v.co[:] for v in body.data.vertices])
HZ = bpy.data.objects["GameRig"].data.bones["head"].head_local.z      # the face sits around the head bone
nose_b = B[np.argmin(np.where((B[:, 2] > HZ - 0.03) & (B[:, 2] < HZ + 0.12), B[:, 1], 9))]
face = B[(B[:, 1] < nose_b[1] + 0.075) & (B[:, 2] > nose_b[2] - 0.085) & (B[:, 2] < nose_b[2] + 0.045) & (np.abs(B[:, 0]) < 0.055)]

bpy.ops.object.select_all(action="DESELECT")
bpy.ops.import_scene.gltf(filepath=scan_glb)
scan = [o for o in bpy.context.selected_objects if o.type == "MESH"][0]
scan.name = "SCAN"; scan.parent = None
bpy.context.view_layer.objects.active = scan
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# glTF splits the mesh at every UV seam; weld it first (UVs stay per corner), or decimation pulls
# the pieces apart and leaves cracks and shards (seen on the head graft, 2026-12-07)
import bmesh
bm = bmesh.new(); bm.from_mesh(scan.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bm.to_mesh(scan.data); bm.free()
if len(scan.data.polygons) > 400000:
    mod = scan.modifiers.new("dec", "DECIMATE"); mod.ratio = 400000 / len(scan.data.polygons)
    bpy.ops.object.modifier_apply(modifier="dec")
S = np.array([v.co[:] for v in scan.data.vertices])
z_min, z_max = S[:, 2].min(), S[:, 2].max()
x_mid = 0.5 * (S[:, 0].min() + S[:, 0].max()); x_span = S[:, 0].max() - S[:, 0].min()
head_band = (S[:, 2] > z_min + 0.45 * (z_max - z_min)) & (np.abs(S[:, 0] - x_mid) < 0.20 * x_span)
nose_s = S[head_band][np.argmin(S[head_band, 1])] if head_band.any() else S[np.argmin(S[:, 1])]
bvh = BVHTree.FromObject(scan, bpy.context.evaluated_depsgraph_get())

def umeyama(src, dst):
    ms, md = src.mean(0), dst.mean(0); xs, xd = src - ms, dst - md
    U, D, Vt = np.linalg.svd(xd.T @ xs / len(src)); d = np.sign(np.linalg.det(U @ Vt))
    E = np.diag([1, 1, d]); R = U @ E @ Vt; s = (D * np.diag(E)).sum() / xs.var(0).sum()
    return s, R, md - s * R @ ms

def icp(s0, pitch):
    R = np.array(Matrix.Rotation(pitch, 3, "X"))
    s, t = s0, nose_s - s0 * (R @ nose_b)              # body -> scan
    for it in range(60):
        P = (s * (R @ face.T)).T + t
        Q = np.array([bvh.find_nearest(p)[0][:] for p in P])
        d = np.linalg.norm(P - Q, axis=1); keep = d < np.percentile(d, 90)
        s, R, t = umeyama(face[keep], Q[keep])
    P = (s * (R @ face.T)).T + t; Q = np.array([bvh.find_nearest(p)[0][:] for p in P])
    return s, R, t, float(np.median(np.linalg.norm(P - Q, axis=1)) / s)
# scale search: Gemini's wider band (#166) plus Codex's head-width estimate, each at three pitches (#173)
head_band = B[(B[:, 2] > HZ) & (B[:, 2] < HZ + 0.12)]
width_ratio = np.ptp(S[:, 0]) / max(np.ptp(head_band[:, 0]), 1e-6)
scales = np.unique(np.r_[np.linspace(2.0, 8.0, 13), width_ratio * np.array([0.8, 1.0, 1.2])])
if os.environ.get("HEAD_ALIGN_SCALE"):                 # character.json head.align_scale (body per scan)
    _s0 = 1.0 / float(os.environ["HEAD_ALIGN_SCALE"]); scales = _s0 * np.linspace(0.85, 1.15, 7)
pitches = np.radians([-16, 0, 16])
best = min((icp(s0, pitch) for s0 in scales for pitch in pitches), key=lambda r: r[3])
s, R, t, res = best
# Move the scan into body space: x_body = R^T (x_scan - t) / s
M = np.eye(4); M[:3, :3] = R.T / s; M[:3, 3] = -R.T @ t / s
scan.matrix_world = Matrix(M.tolist())
bpy.context.view_layer.objects.active = scan; scan.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(bpy.data.objects):
    if o.name != "SCAN": bpy.data.objects.remove(o)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
ang = float(np.degrees(np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1))))
print("ALIGN", json.dumps({"scale_body_per_scan": round(1 / s, 5), "rotation_deg": round(ang, 2), "face_points": int(len(face)), "median_residual_mm": round(res * 1000, 2), "scan_faces": len(scan.data.polygons)}))
