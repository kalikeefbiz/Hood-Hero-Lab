"""Likeness step 5: the MC's default outfit as separate garments fitted to his body.

Usage: python l5_outfit.py -- in.blend out.blend

Every garment is derived from the body's own surface (the 00C rule: no floating shells):
1. The body faces of the garment's region are copied.
2. They are pushed out along the normals by the garment's ease.
3. They are smoothed until the anatomy no longer shows through, then pushed back out wherever
   they came closer to the skin than the ease allows.
4. The fit is shaped: straight legs below the knee, stacked at the ankle; a relaxed hoodie body;
   ribbed cuffs and hem.
5. Skin weights come from the nearest body surface (at most 4 influences).

Garments:
- **MC_Tee:** white crew-neck tee, short sleeves.
- **MC_Jeans:** washed-black straight jeans, from the natural waist, stacked over the shoe.
- **MC_Hoodie:** black full-zip fleece, open, relaxed, ribbed cuffs and hem. The hood is a
  follow-up.

**Poke-through:** body faces fully hidden under clothing are removed from the outfit's body copy
(BodyGame). The full body stays in the earlier step files for other outfits.
The garments carry the body's UVs; colour fades (worn denim, cuff and hem bands) are vertex colours.
Prints OUTFIT json."""
import bpy, bmesh, sys, json, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); out = a[1]
body = bpy.data.objects["BodyGame"]; rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"
bpy.context.view_layer.update()
me = body.data
V = np.array([v.co[:] for v in me.vertices]); NRM = np.array([v.normal[:] for v in me.vertices])
B = {b.name: (np.array(b.head_local[:]), np.array(b.tail_local[:])) for b in rig.data.bones}
dg = bpy.context.evaluated_depsgraph_get(); bvh = BVHTree.FromObject(body, dg)

def seg_param(P, p0, p1):
    d = p1 - p0; t = np.clip(((P - p0) @ d) / (d @ d), 0, 1); return t, np.linalg.norm(P - (p0 + t[:, None] * d), axis=1)
def chain(P, pts):
    """Parameter along a polyline (0 at start, 1 per segment) and distance to it."""
    best_d = np.full(len(P), 9.0); best_s = np.zeros(len(P))
    for i in range(len(pts) - 1):
        t, d = seg_param(P, pts[i], pts[i + 1]); m = d < best_d; best_d[m] = d[m]; best_s[m] = i + t[m]
    return best_s, best_d
def mirror(p): return p * np.array([-1, 1, 1])
side = np.sign(V[:, 0]); side[side == 0] = 1
Vl = V * np.c_[side, np.ones(len(V)), np.ones(len(V))]           # everything as the left side
SH, EL, WR = B["upperarm_l"][0], B["lowerarm_l"][0], B["hand_l"][0]
HIP, KN, AN, TOE = B["thigh_l"][0], B["calf_l"][0], B["foot_l"][0], B["ball_l"][1]
arm_s, arm_d = chain(Vl, [SH - np.array([0.03, 0, 0]), SH, EL, WR])   # s: 1 shoulder, 2 elbow, 3 wrist
is_arm = (Vl[:, 0] > 0.165) & (arm_d < 0.09) & (Vl[:, 2] > 1.0)
leg_s, leg_d = chain(Vl, [HIP, KN, AN])                               # s: 0 hip, 1 knee, 2 ankle
crotch = 0.84
is_leg = (V[:, 2] < crotch + 0.04) & (Vl[:, 0] > 0.0)
z = V[:, 2]; y = V[:, 1]
# necklines follow the neck: only skin close to the neck's centre line is cut away
yb = np.clip((y + 0.07) / 0.14, 0, 1)                              # 0 at the throat, 1 at the nape
crew = (np.abs(V[:, 0]) < 0.078) & (z > 1.455 + 0.05 * yb)          # tee: crew neck
collar = (np.abs(V[:, 0]) < 0.085) & (z > 1.50 + 0.06 * yb)         # hoodie: sits higher, round the neck
fw = (WR - EL) / np.linalg.norm(WR - EL)
hand = (Vl[:, 0] > 0.35) & (((Vl - WR) @ fw) > -0.012)             # everything past the wrist
foot = z < 0.085
regions = {
    "tee":    (~crew) & (z > 0.93) & (z < 1.62) & (~is_arm | (arm_s < 1.42)) & ~hand,
    "jeans":  (z < 1.02) & (z > 0.07) & ~is_arm & ~foot | (is_leg & (z > 0.07)),
    "hoodie": (~collar) & (z < 1.62) & (z > 0.90) & ~hand & ~(is_arm & (arm_s > 2.93)),
}
regions["jeans"] &= ~is_arm & ~hand & (np.abs(V[:, 0]) < 0.30)   # fingertips hang at hip height
EASE = {"tee": 0.004, "jeans": 0.008, "hoodie": 0.016}
SMOOTH = {"tee": 6, "jeans": 10, "hoodie": 18}

bm0 = bmesh.new(); bm0.from_mesh(me); bm0.verts.ensure_lookup_table(); bm0.faces.ensure_lookup_table()
uvl0 = bm0.loops.layers.uv.active
garments = {}
for name, reg in regions.items():
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap"); vmap = {}
    for f in bm0.faces:
        if all(reg[v.index] for v in f.verts):
            if name == "hoodie":   # open zip: no faces across the front centre line
                c = f.calc_center_median()
                if abs(c.x) < 0.022 and c.y < -0.02 and c.z > 0.9: continue
            vs = []
            for v in f.verts:
                if v.index not in vmap: vmap[v.index] = bm.verts.new(v.co)
                vs.append(vmap[v.index])
            try:
                nf = bm.faces.new(vs)
                for l, l0 in zip(nf.loops, f.loops): l[uvl].uv = l0[uvl0].uv
            except ValueError: pass
    src = np.array(list(vmap.keys())); bm.verts.index_update(); bm.verts.ensure_lookup_table()   # fresh indices (unset ones collapsed every garment)
    P = V[src] + NRM[src] * EASE[name]
    # smooth (keep boundary loops in place along the surface) and push out to the ease
    idx = {v.index: i for i, v in enumerate(bm.verts)}
    nbr = [[idx[e.other_vert(v).index] for e in v.link_edges] for v in bm.verts]
    bnd = np.array([v.is_boundary for v in bm.verts])
    # hems follow the body's grid in steps: smooth each hem along its own edge loop first
    bnbr = [[idx[e.other_vert(v).index] for e in v.link_edges if e.is_boundary] for v in bm.verts]
    for it in range(30):
        Pn = P.copy()
        for i in np.nonzero(bnd)[0]:
            if len(bnbr[i]) == 2: Pn[i] = 0.5 * P[i] + 0.25 * (P[bnbr[i][0]] + P[bnbr[i][1]])
        P = Pn
    for it in range(SMOOTH[name]):
        Pn = P.copy()
        for i in range(len(P)):
            if nbr[i] and not bnd[i]: Pn[i] = 0.5 * P[i] + 0.5 * P[nbr[i]].mean(0)   # hems stay put (no ruffles)
        P = Pn
        for i in range(len(P)):
            loc, n_, _, _ = bvh.find_nearest(Vector(P[i]))
            if (Vector(P[i]) - loc).dot(n_) < EASE[name]: P[i] = np.array(loc + n_ * EASE[name])
    # fit shaping
    Pl = P * np.c_[np.sign(P[:, 0]) + (P[:, 0] == 0), np.ones(len(P)), np.ones(len(P))]
    sgn = np.sign(P[:, 0]); sgn[sgn == 0] = 1
    col = np.ones((len(P), 3))
    if name == "jeans":
        s_, _ = chain(Pl, [HIP, KN, AN])
        below = (P[:, 2] < KN[2] + 0.06)
        for i in np.nonzero(below)[0]:
            t = np.clip((KN[2] + 0.06 - P[i, 2]) / 0.12, 0, 1)
            # leg axis point at this height
            u = np.clip((KN[2] - P[i, 2]) / (KN[2] - AN[2]), 0, 1.2); ax = KN + (AN - KN) * u
            ax = ax * np.array([sgn[i], 1, 1]); ax[2] = P[i, 2]
            r = P[i] - ax; r[2] = 0; rad = np.linalg.norm(r) + 1e-6
            R = 0.060                                    # straight: about the knee's width all the way down
            if P[i, 2] < 0.20:                           # stacked at the ankle (folds, not a flare)
                R += 0.004 * math.sin(P[i, 2] * 2 * math.pi / 0.030) + 0.003
            newr = rad + (max(rad, R) - rad) * t
            P[i, :2] = ax[:2] + r[:2] / rad * newr
        # worn wash: lighter on the thighs and knees, darker at the seams and hems
        fade = np.exp(-((P[:, 2] - 0.72) / 0.12) ** 2) * 0.35 + np.exp(-((P[:, 2] - 0.52) / 0.06) ** 2) * 0.25
        front = np.clip(-(P[:, 1] + 0.0) / 0.08, 0, 1)
        base = np.array([0.075, 0.075, 0.085]); col = base[None] * (1 + (fade * front)[:, None] * 1.4)
    if name == "hoodie":
        s_, d_ = chain(Pl, [SH, EL, WR])
        armv = (Pl[:, 0] > 0.18) & (P[:, 2] > 1.0)
        for i in np.nonzero(armv)[0]:     # relaxed sleeve, gathered into a ribbed cuff
            seg = (s_[i] >= 1); p0, p1 = (EL, WR) if seg else (SH, EL); t = s_[i] - seg
            ax = (p0 + (p1 - p0) * t) * np.array([sgn[i], 1, 1]); r = P[i] - ax; rad = np.linalg.norm(r) + 1e-6
            R = 0.058 if s_[i] < 1.75 else 0.058 - (s_[i] - 1.75) / 0.18 * 0.022
            P[i] = ax + r / rad * max(rad * (1.0 if s_[i] > 1.75 else 1.06), R)
        hem = P[:, 2] < 0.97
        base = np.array([0.025, 0.025, 0.028]); col = np.tile(base, (len(P), 1))
        col[hem | (armv & (s_ > 1.8))] *= 0.75                                   # ribbed bands read darker
    if name == "tee":
        col = np.tile(np.array([0.82, 0.82, 0.80]), (len(P), 1))
    for v, p in zip(bm.verts, P): v.co = Vector(p)
    cl = bm.loops.layers.color.new("Col")
    for f in bm.faces:
        for l in f.loops: l[cl] = (*col[idx[l.vert.index]], 1)
    gm = bpy.data.meshes.new("MC_" + name.capitalize()); bm.to_mesh(gm); bm.free()
    o = bpy.data.objects.new(gm.name, gm); bpy.context.scene.collection.objects.link(o)
    for p in gm.polygons: p.use_smooth = True
    mat = bpy.data.materials.new(gm.name); mat.use_nodes = True; nt = mat.node_tree; bs = nt.nodes["Principled BSDF"]
    vc = nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Col"; nt.links.new(vc.outputs[0], bs.inputs["Base Color"])
    bs.inputs["Roughness"].default_value = {"tee": 0.85, "jeans": 0.8, "hoodie": 0.95}[name]
    mat.use_backface_culling = False; gm.materials.append(mat)
    # thickness so hems and the open zip don't look paper-thin
    so = o.modifiers.new("thick", "SOLIDIFY"); so.thickness = {"tee": 0.0015, "jeans": 0.002, "hoodie": 0.003}[name]; so.offset = -1
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier="thick")
    # weights from the body
    o.parent = rig
    for g in body.vertex_groups: o.vertex_groups.new(name=g.name)
    dt = o.modifiers.new("dt", "DATA_TRANSFER"); dt.object = body; dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}; dt.vert_mapping = "POLYINTERP_NEAREST"
    dt.layers_vgroup_select_src = "ALL"; dt.layers_vgroup_select_dst = "NAME"
    bpy.ops.object.modifier_apply(modifier="dt")
    bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    o.modifiers.new("Armature", "ARMATURE").object = rig
    garments[name] = {"verts": len(gm.vertices), "tris": sum(len(p.vertices) - 2 for p in gm.polygons)}

# --- remove body skin hidden under clothes (2 cm inside every garment edge) ---------------------
covered = (regions["tee"] | regions["jeans"] | regions["hoodie"]).copy()
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
edge = np.zeros(len(V), bool)
for e in bm.edges:
    a_, b_ = e.verts
    if covered[a_.index] != covered[b_.index]: edge[a_.index] = edge[b_.index] = True
near = np.zeros(len(V), bool); front = np.nonzero(edge)[0]
for _ in range(5):                                   # grow the uncovered margin ~5 rings (~2 cm)
    near[front] = True
    nxt = set()
    for i in front:
        for e in bm.verts[i].link_edges: nxt.add(e.other_vert(bm.verts[i]).index)
    front = np.array([i for i in nxt if not near[i]], int)
hide = covered & ~near
# the open zip shows the tee, so the chest under the tee is covered anyway
dead = [f for f in bm.faces if all(hide[v.index] for v in f.verts)]
bmesh.ops.delete(bm, geom=dead, context="FACES"); bm.to_mesh(me); bm.free()
rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print("OUTFIT", json.dumps({"garments": garments, "body_faces_removed": len(dead), "body_faces_left": len(me.polygons)}))
