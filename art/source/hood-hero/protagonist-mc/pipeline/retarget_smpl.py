# Retarget a Meshy text-to-motion clip (SMPL-H skeleton, T-pose rest) onto the Meshy humanoid rig
# (24 bones, A-pose rest). Each target bone takes the source bone's world rotation change from rest,
# applied to the target's rest rotated into the source's rest direction (per-bone swing alignment), so
# a T-pose source drives an A-pose target without arms ending up 45 degrees low. Hips translation is
# scaled by the hips-height ratio. Output: armature-only GLB with one action.
# usage: retarget_smpl.py rigged.glb motion.fbx out.glb Name [--in-place]
import bpy, sys
from mathutils import Matrix, Vector, Quaternion
rigged, motion, out, name = sys.argv[1:5]
in_place = '--in-place' in sys.argv
MAP = {  # target: (source, source child for direction, target child or None for tail)
    'Hips': ('Pelvis', None, None), 'Spine02': ('Spine1', 'Spine2', 'Spine01'), 'Spine01': ('Spine2', 'Spine3', 'Spine'),
    'Spine': ('Spine3', 'Neck', 'neck'), 'neck': ('Neck', 'Head', 'Head'), 'Head': ('Head', None, None),
}
for s, S in (('Left', 'L'), ('Right', 'R')):
    MAP.update({
        f'{s}Shoulder': (f'{S}_Collar', f'{S}_Shoulder', f'{s}Arm'), f'{s}Arm': (f'{S}_Shoulder', f'{S}_Elbow', f'{s}ForeArm'),
        f'{s}ForeArm': (f'{S}_Elbow', f'{S}_Wrist', f'{s}Hand'), f'{s}Hand': (f'{S}_Wrist', f'{S}_Middle1', None),
        f'{s}UpLeg': (f'{S}_Hip', f'{S}_Knee', f'{s}Leg'), f'{s}Leg': (f'{S}_Knee', f'{S}_Ankle', f'{s}Foot'),
        f'{s}Foot': (f'{S}_Ankle', f'{S}_Foot', f'{s}ToeBase'), f'{s}ToeBase': (f'{S}_Foot', None, None),
    })
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=rigged)
tgt = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
for o in list(bpy.data.objects):
    if o.type != 'ARMATURE': bpy.data.objects.remove(o)
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
tgt.animation_data_clear()
before = set(bpy.data.objects)
bpy.ops.import_scene.fbx(filepath=motion)
src = [o for o in set(bpy.data.objects) - before if o.type == 'ARMATURE'][0]
for o in set(bpy.data.objects) - before:
    if o is not src: bpy.data.objects.remove(o)
sc = bpy.context.scene
act = src.animation_data.action
f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
sc.render.fps = 30
def rest_world(arm, bone):
    return arm.matrix_world @ arm.data.bones[bone].matrix_local
def rot(m): return m.to_quaternion().normalized()
def head_w(arm, bone): return arm.matrix_world @ arm.data.bones[bone].head_local
# Per-bone alignment: rotate the target's rest direction onto the source's rest direction.
align, trest = {}, {}
for t, (s, sc_, tc) in MAP.items():
    q = Quaternion()
    if sc_:
        sv = head_w(src, sc_) - head_w(src, s)
        tb = tgt.data.bones[t]
        tv = (head_w(tgt, tc) if tc else tgt.matrix_world @ tb.tail_local) - head_w(tgt, t)
        q = tv.normalized().rotation_difference(sv.normalized())
    align[t] = q
    trest[t] = q @ rot(rest_world(tgt, t))
srest = {s: rot(rest_world(src, s)) for (s, _, _) in MAP.values()}
# Hips height ratio from rest: target hips z over source pelvis height above its lowest foot.
ground_s = min(head_w(src, b).z for b in ('L_Foot', 'R_Foot')) - 0.04
ratio = head_w(tgt, 'Hips').z / (head_w(src, 'Pelvis').z - ground_s)
order = [b.name for b in tgt.data.bones if b.name in MAP]  # parents before children
new = bpy.data.actions.new(name); new.use_fake_user = True
tgt.animation_data_create(); tgt.animation_data.action = new
p0 = None
for b in tgt.pose.bones: b.rotation_mode = 'QUATERNION'
for fr in range(f0, f1 + 1):
    sc.frame_set(fr)
    for t in order:
        s = MAP[t][0]
        sw = src.matrix_world @ src.pose.bones[s].matrix
        delta = rot(sw) @ srest[s].inverted()
        want = delta @ trest[t]
        pb = tgt.pose.bones[t]
        if t == 'Hips':
            sp = sw.translation
            if p0 is None: p0 = sp.copy()
            d = (sp - p0) * ratio
            if in_place: d.x = d.y = 0
            pos = head_w(tgt, 'Hips') + d
        else:
            pos = (tgt.matrix_world @ pb.matrix).translation
        mw = Matrix.Translation(pos) @ want.to_matrix().to_4x4()
        # Keep the bone's own world scale (armature object scale) by composing through the inverse.
        m = tgt.matrix_world.inverted() @ mw
        loc, r, _ = m.decompose()
        pb.matrix = Matrix.LocRotScale(loc, r, Vector((1, 1, 1)))
        bpy.context.view_layer.update()
        pb.keyframe_insert('rotation_quaternion', frame=fr - f0)
        if t == 'Hips': pb.keyframe_insert('location', frame=fr - f0)
bpy.data.objects.remove(src)
for a in list(bpy.data.actions):
    if a is not new: bpy.data.actions.remove(a)
tgt.select_set(True); bpy.context.view_layer.objects.active = tgt
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_animation_mode='ACTIVE_ACTIONS', export_def_bones=False)
print('wrote', out, 'frames', f0, f1, 'ratio', round(ratio, 3))
