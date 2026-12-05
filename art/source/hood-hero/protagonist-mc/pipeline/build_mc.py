# Build the playable MC runtime GLB from the Meshy rig, our step-2 textures and the chosen clips.
#   build_mc.py config.json
# config: { "rigged", "textured", "out", "texSize", "skinWarm",
#           "clips": { Name: { "file", "kind": "loop"|"oneshot", "root": "keep"|"strip"|"trend"|"anchor",
#                              "yaw": bool, "cycle": bool, "start": s, "end": s, "phase": "left" } } }
# Paths may be relative to the config file. Prints a JSON report: per clip duration, measured ground speed, root removed, loop error.
import bpy, sys, json, math
import numpy as np
from mathutils import Matrix, Quaternion, Vector

import os
cfg = json.load(open(sys.argv[1]))
# Relative paths in the config are relative to the config file.
_here = os.path.dirname(os.path.abspath(sys.argv[1]))
_abs = lambda p: p if os.path.isabs(p) else os.path.normpath(os.path.join(_here, p))
for k in ("rigged", "textured", "out", "blend", "report"):
    if cfg.get(k): cfg[k] = _abs(cfg[k])
for c in cfg["clips"].values(): c["file"] = _abs(c["file"])
report = {}
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
FPS = 30
sc.render.fps = FPS

# ---------------------------------------------------------------- material (textures + fixes)
bpy.ops.import_scene.gltf(filepath=cfg["textured"])
mat = [o for o in bpy.data.objects if o.type == "MESH"][0].data.materials[0]
mat.name = "MC"
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
size = cfg.get("texSize", 2048)
for img in bpy.data.images:
    if img.size[0] > size: img.scale(size, size)
bsdf = [n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"][0]
mr_size = cfg.get("mrSize")
if mr_size:
    orm = bsdf.inputs["Roughness"].links[0].from_node.inputs[0].links[0].from_node.image
    if orm.size[0] > mr_size: orm.scale(mr_size, mr_size); orm.pack()
base = bsdf.inputs["Base Color"].links[0].from_node.image
b = np.array(base.pixels[:], dtype=np.float32).reshape(-1, 4)
r, g, bl = b[:, 0].copy(), b[:, 1].copy(), b[:, 2].copy()
lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl
skin = ((r > g * 1.08) & (g > bl * 1.02) & (lum > 0.3) & (lum < 0.85)).astype(np.float32)
w = cfg.get("skinWarm", [0.04, 0.08, 0.16])
b[:, 0] = r * (1 - w[0] * skin); b[:, 1] = g * (1 - w[1] * skin); b[:, 2] = bl * (1 - w[2] * skin)
base.pixels.foreach_set(b.ravel()); base.pack()
report["skinShare"] = round(float(skin.mean()), 3)

# ---------------------------------------------------------------- rigged body
bpy.ops.import_scene.gltf(filepath=cfg["rigged"])
arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
body = [o for o in bpy.data.objects if o.type == "MESH" and o.vertex_groups][0]
for o in list(bpy.data.objects):
    if o not in (arm, body): bpy.data.objects.remove(o)
arm.name = "MC_Rig"; body.name = "Body"
body.data.materials.clear(); body.data.materials.append(mat)
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
arm.animation_data_clear()
bones = [pb.name for pb in arm.pose.bones]
for pb in arm.pose.bones: pb.rotation_mode = "QUATERNION"
hips = arm.pose.bones["Hips"]
M_obj = arm.matrix_world.to_quaternion()
M_hip = arm.data.bones["Hips"].matrix_local.to_quaternion()
B = (M_obj @ M_hip)                       # hips local -> world rotation (rest frame)
Bm = arm.matrix_world.to_3x3() @ arm.data.bones["Hips"].matrix_local.to_3x3()  # with scale, for locations

def sample(path):
    """Import a clip file and sample every bone's local rot and hips loc at 30 fps."""
    before, objs = set(bpy.data.actions), set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    src = [o for o in set(bpy.data.objects) - objs if o.type == "ARMATURE"][0]
    act = [a for a in bpy.data.actions if a not in before][0]
    # glTF import keys at scene fps; read the action's real duration in seconds.
    f0, f1 = act.frame_range
    dur = (f1 - f0) / sc.render.fps
    n = int(round(dur * FPS)) + 1
    rots = np.zeros((n, len(bones), 4)); loc = np.zeros((n, 3)); feet = np.zeros((n, 2, 3))
    for i in range(n):
        sc.frame_set(int(f0), subframe=0.0)
        fr = f0 + i * (f1 - f0) / max(1, n - 1)
        sc.frame_set(int(fr), subframe=fr - int(fr))
        for j, bn in enumerate(bones):
            pb = src.pose.bones.get(bn)
            q = pb.rotation_quaternion if pb else Quaternion()
            rots[i, j] = tuple(q)
        loc[i] = tuple(src.pose.bones["Hips"].location)
        for k, f in enumerate(("LeftFoot", "RightFoot")):
            feet[i, k] = tuple(src.matrix_world @ src.pose.bones[f].head)
    for o in set(bpy.data.objects) - objs: bpy.data.objects.remove(o)
    bpy.data.actions.remove(act)
    return rots, loc, feet, dur

def world_loc(loc):  # hips local location -> world-space offset (metres)
    return np.array([tuple(Bm @ Vector(l)) for l in loc])

def local_loc(wl):
    inv = Bm.inverted()
    return np.array([tuple(inv @ Vector(v)) for v in wl])

def yaw_of(q):
    """Facing yaw (radians about world Z) of the hips for a local rotation q."""
    W = B @ Quaternion(q)
    f = W @ (B.inverted() @ Vector((0, -1, 0)))
    return math.atan2(f.x, -f.y)

def pose_err(rots, i, j):
    return float(np.mean(np.minimum(np.linalg.norm(rots[i] - rots[j], axis=1), np.linalg.norm(rots[i] + rots[j], axis=1))))

clips_out = {}
for name, c in cfg["clips"].items():
    rots, loc, feet, dur = sample(c["file"])
    n = len(rots)
    t = np.arange(n) / FPS
    wl = world_loc(loc)
    info = {"source": c["file"].split("/")[-1], "sourceSeconds": round(dur, 3)}
    # Optional window.
    a = int(round(c.get("start", 0) * FPS)); e = int(round(c.get("end", dur) * FPS)) + 1
    rots, wl, feet, t = rots[a:e], wl[a:e], feet[a:e], t[a:e] - t[a]
    travel = wl[-1, :2] - wl[0, :2]
    if c.get("cycle"):
        # Find the period: the frame offset (0.4-1.4 s) where the pose best repeats, from the middle.
        n = len(rots); best = None
        for p in range(int(0.4 * FPS), min(int(1.4 * FPS), n // 2)):
            for s in range(int(c.get('cycleFrom', 0.3) * FPS), n - p, 2):
                err = pose_err(rots, s, s + p)
                if best is None or err < best[0]: best = (err, s, p)
        err, s, p = best
        speed = float(np.linalg.norm(wl[s + p, :2] - wl[s, :2]) / (p / FPS))
        rots, wl, feet, t = rots[s:s + p + 1], wl[s:s + p + 1], feet[s:s + p + 1], t[s:s + p + 1] - t[s]
        info.update(cycleFrames=p, cycleError=round(err, 4), travelSpeed=round(speed, 3))
    # Root motion.
    root = c.get("root", "keep")
    if root == "anchor":      # standing actions: keep the pelvis shift, start at the rest position
        info["rootTravel"] = [round(float(v), 2) for v in travel]
        wl[:, :2] -= wl[0, :2]
    if root in ("strip", "trend"):
        n = len(wl)
        if root == "trend":   # remove steady travel only, keep bounce and sway
            lin = wl[0, :2] + np.outer(np.arange(n) / max(1, n - 1), wl[-1, :2] - wl[0, :2])
            wl[:, :2] -= lin - wl[0, :2]
        else:                 # remove all horizontal hips travel
            wl[:, :2] = wl[0, :2]
        wl[:, :2] -= wl[0, :2]  # centre on the rest position (hips local location 0)
        info["rootRemoved"] = [round(float(v), 2) for v in travel]
    if c.get("yaw"):
        y0 = yaw_of(rots[0, bones.index("Hips")])
        hi = bones.index("Hips")
        for i in range(len(rots)):
            dy = yaw_of(rots[i, hi]) - y0
            Rz = Quaternion((0, 0, 1), -dy)
            rots[i, hi] = tuple(B.inverted() @ Rz @ B @ Quaternion(rots[i, hi]))
        info["yawRemovedDeg"] = round(math.degrees(dy), 1)
    # Loops: start on the left foot's forward-most frame, so walk and run blend in phase.
    if c.get("kind") == "loop":
        if c.get("phase") == "left":
            core = len(rots) - 1
            k = int(np.argmin(feet[:core, 0, 1]))  # forward is -Y
            idx = list(range(k, core)) + list(range(0, k)) + [k]
            rots, wl = rots[idx], wl[idx]
            if root != "keep":
                pass
            info["phaseShiftFrames"] = k
        # Make last == first exactly (blend the final 4 frames toward frame 0).
        m = min(4, len(rots) - 1)
        for i in range(1, m + 1):
            f = i / m
            rots[-1 - m + i] = rots[-1 - m + i] * (1 - f) + rots[0] * f * np.sign(np.sum(rots[-1 - m + i] * rots[0]) or 1)
            wl[-1 - m + i] = wl[-1 - m + i] * (1 - f) + wl[0] * f
        rots /= np.linalg.norm(rots, axis=2, keepdims=True)
        info["loopSeam"] = round(pose_err(rots, 0, len(rots) - 1), 5)
    # Ground speed for loops: planted foot's backward speed (in-place clips) or travel (moving clips).
    if c.get("kind") == "loop" and "travelSpeed" not in info:
        fz = feet[:, :, 2]; fy = feet[:, :, 1]
        v = []
        for k in range(2):
            low = fz[:, k] < fz[:, k].min() + 0.03
            d = np.diff(fy[:, k]) * FPS
            pl = low[1:] & low[:-1]
            if pl.any(): v.append(float(np.median(d[pl])))
        info["footSpeed"] = round(abs(np.mean(v)), 3) if v else None
    info["seconds"] = round((len(rots) - 1) / FPS, 3)
    # Write the action.
    act = bpy.data.actions.new(name); act.use_fake_user = True
    arm.animation_data_create(); arm.animation_data.action = act
    ll = local_loc(wl)
    for i in range(len(rots)):
        for j, bn in enumerate(bones):
            pb = arm.pose.bones[bn]
            pb.rotation_quaternion = Quaternion(rots[i, j])
            pb.keyframe_insert("rotation_quaternion", frame=i)
        hips.location = Vector(ll[i])
        hips.keyframe_insert("location", frame=i)
    for fc in act.fcurves if hasattr(act, "fcurves") else []:
        for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
    clips_out[name] = act
    report[name] = info

arm.animation_data.action = None
for name, act in clips_out.items():
    tr = arm.animation_data.nla_tracks.new(); tr.name = name
    tr.strips.new(name, 0, act); tr.mute = True
# Rest pose for export.
for pb in arm.pose.bones:
    pb.rotation_quaternion = Quaternion(); pb.location = Vector()
for img in list(bpy.data.images):
    if img.users == 0: bpy.data.images.remove(img)
bpy.ops.export_scene.gltf(filepath=cfg["out"], export_format="GLB", export_animation_mode="NLA_TRACKS",
                          export_image_format="AUTO", export_def_bones=False, export_yup=True)
if cfg.get("blend"):
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=cfg["blend"], compress=True)
print("REPORT " + json.dumps(report))
if cfg.get("report"): json.dump(report, open(cfg["report"], "w"), indent=2)
