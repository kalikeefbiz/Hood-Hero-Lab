"""Clip authoring on the canonical GameRig, without constraints: sample clips, edit poses, write clips.

A pose is a dict bone -> local basis Matrix (what Blender stores as loc / rot / scale keys).
`Rig.fk` turns it into armature-space matrices; `Rig.set_world` changes one bone so it lands on a
given armature-space matrix while its children keep their local pose (fingers follow the hand).

Volume helpers and twist bones are not authored by hand. `Helpers` learns them from the approved
clips (nearest neighbours on the joint rotations that drive them: clavicle-upper arm-lower arm-hand,
pelvis-thigh-calf-foot), so a new or edited clip shades and twists like the approved ones. Twist
bones carry the lower arm and the hand (the calf and the foot), so after they are replaced their
children are put back where they were."""
import math
import numpy as np
from mathutils import Matrix, Quaternion, Vector

# Volume helpers: each follows one joint, learned from the approved clips by nearest neighbours.
HELPER = {}
for _s in "lr":
    HELPER.update({f"shoulder_helper_{_s}": (f"clavicle_{_s}", f"upperarm_{_s}"),
                   f"elbow_helper_{_s}": (f"upperarm_{_s}", f"lowerarm_{_s}"),
                   f"hip_helper_{_s}": ("pelvis", f"thigh_{_s}"),
                   f"hip_helper_front_{_s}": ("pelvis", f"thigh_{_s}"),
                   f"knee_helper_{_s}": (f"thigh_{_s}", f"calf_{_s}")})
# Twist bones: half the twist (about the bone's length) between the bone above them and the one
# below them, as Rigify set them (measured on the approved clips: 0.48-0.51).
TWIST = {}
for _s in "lr":
    TWIST.update({f"upperarm_twist_{_s}": (f"upperarm_{_s}", f"lowerarm_{_s}"),
                  f"lowerarm_twist_{_s}": (f"lowerarm_{_s}", f"hand_{_s}"),
                  f"thigh_twist_{_s}": (f"thigh_{_s}", f"calf_{_s}"),
                  f"calf_twist_{_s}": (f"calf_{_s}", f"foot_{_s}")})
TWIST_SHARE = 0.5
DERIVED = set(HELPER) | set(TWIST)


def fcurves(act):
    return act.layers[0].strips[0].channelbag(act.slots[0]).fcurves


def ease(t):
    t = min(1.0, max(0.0, t)); return t * t * (3 - 2 * t)


class Rig:
    def __init__(self, obj):
        self.obj = obj
        bones = list(obj.data.bones)
        depth = lambda b: 0 if b.parent is None else 1 + depth(b.parent)
        bones.sort(key=depth)
        self.order = [b.name for b in bones]
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in bones}
        self.children = {n: [] for n in self.order}
        for n, p in self.parent.items():
            if p: self.children[p].append(n)
        self.rest = {b.name: (b.parent.matrix_local.inverted() @ b.matrix_local if b.parent else b.matrix_local.copy()) for b in bones}
        self.rest_inv = {n: m.inverted() for n, m in self.rest.items()}

    # ---- poses
    def identity(self):
        return {n: Matrix() for n in self.order}

    def fk(self, pose):
        M = {}
        for n in self.order:
            p = self.parent[n]
            M[n] = (M[p] @ self.rest[n] if p else self.rest[n]) @ pose[n]
        return M

    def subtree(self, n):
        out = [n]
        for c in self.children[n]: out += self.subtree(c)
        return out

    def refresh(self, pose, M, n):
        """Recompute M for n and everything under it."""
        for b in self.subtree(n):
            p = self.parent[b]
            M[b] = (M[p] @ self.rest[b] if p else self.rest[b]) @ pose[b]

    def set_world(self, pose, M, n, target):
        p = self.parent[n]
        pose[n] = self.rest_inv[n] @ (M[p].inverted() if p else Matrix()) @ target
        self.refresh(pose, M, n)

    def swing(self, pose, M, n, direction):
        """Turn bone n (about its head) the least amount that points its Y axis along direction."""
        m = M[n]; loc, rot, _ = m.decompose()
        y = (rot @ Vector((0, 1, 0)))
        q = y.rotation_difference(direction.normalized())
        self.set_world(pose, M, n, Matrix.Translation(loc) @ (q @ rot).to_matrix().to_4x4())

    def set_rot(self, pose, M, n, quat):
        loc = M[n].translation.copy()
        self.set_world(pose, M, n, Matrix.Translation(loc) @ quat.to_matrix().to_4x4())

    # ---- clips
    def sampler(self, act):
        fc = fcurves(act); table = {}
        for c in fc:
            if '"' not in c.data_path: continue
            b = c.data_path.split('"')[1]; prop = c.data_path.rsplit(".", 1)[1]
            table.setdefault(b, {})[(prop, c.array_index)] = c
        def at(frame):
            pose = {}
            for n in self.order:
                t = table.get(n, {})
                g = lambda prop, i, d: t[(prop, i)].evaluate(frame) if (prop, i) in t else d
                loc = Vector([g("location", i, 0.0) for i in range(3)])
                q = Quaternion([g("rotation_quaternion", i, 1.0 if i == 0 else 0.0) for i in range(4)]).normalized()
                s = Vector([g("scale", i, 1.0) for i in range(3)])
                pose[n] = Matrix.LocRotScale(loc, q, s)
            return pose
        return at

    def write(self, bpy, name, poses, start=1):
        """A new action (replacing one of the same name) keyed LINEAR on every frame. Scale is keyed
        only on volume helpers that scale."""
        old = bpy.data.actions.get(name)
        if old: bpy.data.actions.remove(old)
        act = bpy.data.actions.new(name); act.use_fake_user = True
        self.obj.animation_data_create(); self.obj.animation_data.action = act
        slot = act.slots[0] if act.slots else act.slots.new("OBJECT", self.obj.name)
        self.obj.animation_data.action_slot = slot
        if not act.layers: act.layers.new("Layer")
        layer = act.layers[0]
        strip = layer.strips[0] if layer.strips else layer.strips.new(type="KEYFRAME")
        cb = strip.channelbag(slot, ensure=True)
        frames = [start + i for i in range(len(poses))]
        for n in self.order:
            path = f'pose.bones["{n}"]'
            locs, rots, scs = [], [], []
            prev = None
            for p in poses:
                l, r, s = p[n].decompose()
                if prev is not None and prev.dot(r) < 0: r = -r
                prev = r; locs.append(l); rots.append(r); scs.append(s)
            # scale is keyed only where a bone scales (the volume helpers): the standard forbids
            # animated scale on core bones, so it is snapped to exactly 1 everywhere else
            scaled = any(abs(v[i] - 1) > 1e-4 for v in scs for i in range(3)) and n in HELPER
            chans = [("location", locs, 3), ("rotation_quaternion", rots, 4)] + ([("scale", scs, 3)] if scaled else [])
            for prop, vals, k in chans:
                for i in range(k):
                    c = cb.fcurves.new(f"{path}.{prop}", index=i, group_name=n)
                    c.keyframe_points.add(len(frames))
                    co = []
                    for f, v in zip(frames, vals): co += [f, v[i]]
                    c.keyframe_points.foreach_set("co", co)
                    for kp in c.keyframe_points: kp.interpolation = "LINEAR"
                    c.update()
        act.frame_range = (frames[0], frames[-1])
        return act


def _q(m):
    q = m.to_quaternion()
    return q if q.w >= 0 else -q


def _twist_y(q):
    return 2 * math.atan2(q.y, q.w)


class Helpers:
    """Learns the volume helpers from approved clips and sets them, with the twist bones, on a pose."""
    K = 6

    def __init__(self, rig, actions, step=1, exclude=()):
        self.rig = rig; X = {b: [] for b in HELPER}; Y = {b: [] for b in HELPER}
        for act in actions:
            if act.name in exclude: continue
            at = rig.sampler(act); f0, f1 = act.frame_range
            for f in range(int(f0), int(f1) + 1, step):
                pose = at(f); M = rig.fk(pose)
                for b, (a, c) in HELPER.items():
                    X[b].append(list(_q(M[a].inverted() @ M[c]))); Y[b].append(self._pack(pose[b]))
        self.X = {b: np.array(v) for b, v in X.items()}; self.Y = {b: np.array(v) for b, v in Y.items()}

    @staticmethod
    def _pack(m):
        l, r, s = m.decompose()
        if r.w < 0: r = -r
        return list(l) + list(r) + list(s)

    def predict(self, M, b):
        a, c = HELPER[b]; f = np.array(list(_q(M[a].inverted() @ M[c])))
        X, V = self.X[b], self.Y[b]
        d = np.sqrt(((X - f) ** 2).sum(1)); idx = np.argsort(d)[: self.K]
        w = 1.0 / (d[idx] + 1e-3) ** 2; w /= w.sum(); v = V[idx]
        q = v[:, 3:7].copy(); q[(q @ q[0]) < 0] *= -1
        l = (v[:, 0:3] * w[:, None]).sum(0); qq = (q * w[:, None]).sum(0); s = (v[:, 7:10] * w[:, None]).sum(0)
        return Matrix.LocRotScale(Vector(l), Quaternion(qq).normalized(), Vector(s))

    def apply(self, pose):
        rig = self.rig; M = rig.fk(pose)
        for b in rig.order:
            if b not in DERIVED: continue
            keep = {c: M[c].copy() for c in rig.children[b]}
            if b in TWIST:
                a, c = TWIST[b]
                ang = _twist_y((M[a].inverted() @ M[c]).to_quaternion()) * TWIST_SHARE
                pose[b] = Matrix.Rotation(ang, 4, "Y")
            else:
                pose[b] = self.predict(M, b)
            p = rig.parent[b]; M[b] = M[p] @ rig.rest[b] @ pose[b]
            for c, mc in keep.items():
                pose[c] = rig.rest_inv[c] @ M[b].inverted() @ mc
                rig.refresh(pose, M, c)
        return pose


def two_bone(rig, pose, M, upper, lower, end, target, pole=None):
    """Analytic two-bone IK: swing upper and lower (twist bones between them ride along) so end's
    head reaches target, keeping the elbow (knee) on the side of `pole` (default: where it is)."""
    S = M[upper].translation.copy(); E = M[lower].translation.copy(); W = M[end].translation.copy()
    l1 = (E - S).length; l2 = (W - E).length
    d = target - S; dist = max(abs(l1 - l2) + 1e-4, min(l1 + l2 - 1e-4, d.length)); dn = d.normalized()
    if pole is None:
        axis = (W - S).normalized(); pole = (E - S) - axis * (E - S).dot(axis)
    pp = pole - dn * pole.dot(dn)
    if pp.length < 1e-6: pp = Vector((0, 0, -1)) - dn * (-dn.z)
    pp.normalize()
    ca = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist); a = math.acos(max(-1, min(1, ca)))
    En = S + dn * (l1 * math.cos(a)) + pp * (l1 * math.sin(a))
    rot_end = M[end].to_quaternion()
    rig.swing(pose, M, upper, En - S)
    rig.swing(pose, M, lower, (S + dn * dist) - M[lower].translation)
    rig.set_rot(pose, M, end, rot_end)
    return pose


def blend(a, b, t, bones=None):
    """Per-bone blend of two local poses (t=0: a, t=1: b)."""
    out = dict(a)
    for n in (bones or a.keys()):
        la, ra, sa = a[n].decompose(); lb, rb, sb = b[n].decompose()
        out[n] = Matrix.LocRotScale(la.lerp(lb, t), ra.slerp(rb, t), sa.lerp(sb, t))
    return out
