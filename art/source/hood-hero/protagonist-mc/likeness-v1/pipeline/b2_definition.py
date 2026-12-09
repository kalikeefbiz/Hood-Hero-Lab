"""Body v2, step 2: muscle definition, baked into a normal map (owner direction 2026-12-07).

Usage: python b2_definition.py -- body.blend out.blend textures_dir
Env: RES (texture size, default 2048), DEPTH (scale of every feature, default 1.0).

The game body has ~13k vertices: enough for the masses (step 1), not for the lines between muscles.
Those lines are what read as "sculpted": the collarbone, the pec's lower edge, the split between the
deltoid and the arm, biceps and triceps, the forearm's flexor and extensor groups, the abs and their
outer edge, the serratus, the V at the hips, the quads, the calf heads, the spine and the shoulder blades.

1. A high-resolution copy (Catmull-Clark x2, ~210k vertices) is displaced along its normals by an
   anatomical field: grooves (Gaussian cross-section along a curve) and ridges/bulges. Every feature is
   placed from measured landmarks on this body in its rest A-pose (front/back grid renders), in a chart:
   the torso in (|x|, z) seen from the front or back; each limb in (distance along its bone, angle around it).
   Each feature is masked by the skin weights of the bones it belongs to, so it cannot spill elsewhere.
2. The detail is baked into a tangent-space normal map on BodyGame's own UVs. The same bake without the
   displacement is subtracted, so the map holds only the definition, not subdivision smoothing.
3. The same field darkens the grooves slightly in a copy of the skin colour texture (cavity: at most -6%),
   which keeps the lines visible in flat light.
Mirrored: one side is authored, the other is the same feature at -x.
Prints DEFINITION json: vertex counts, the displacement range per region, texture paths."""
import bpy, bmesh, sys, os, json, math, numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT, TEX = a[0], a[1], a[2]
RES = int(os.environ.get("RES", 2048)); K = float(os.environ.get("DEPTH", 1.0))
MM = 0.001

bpy.ops.wm.open_mainfile(filepath=SRC)
rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"
low = bpy.data.objects["BodyGame"]
for o in bpy.context.scene.objects: o.select_set(False)
hi = low.copy(); hi.data = low.data.copy(); hi.name = "DefHi"; bpy.context.scene.collection.objects.link(hi)
for m in list(hi.modifiers): hi.modifiers.remove(m)
sub = hi.modifiers.new("s", "SUBSURF"); sub.levels = sub.render_levels = 2; sub.uv_smooth = "PRESERVE_BOUNDARIES"
bpy.context.view_layer.objects.active = hi; hi.select_set(True); bpy.ops.object.modifier_apply(modifier="s")
me = hi.data; n = len(me.vertices)
P = np.array([v.co[:] for v in me.vertices]); me.calc_normals() if hasattr(me, "calc_normals") else None
N = np.array([v.normal[:] for v in me.vertices])
GN = {g.index: g.name for g in hi.vertex_groups}
W = {}
for v in me.vertices:
    for g in v.groups:
        nm = GN[g.group]
        if g.weight > 0: W.setdefault(nm, np.zeros(n))[v.index] = g.weight
def grp(*names, side=None):
    m = np.zeros(n)
    for nm in names:
        for s in ("l", "r") if side is None else (side,):
            m += W.get(f"{nm}_{s}" if not nm.endswith("!") else nm[:-1], np.zeros(n))
    return np.clip(m, 0, 1)
def grp0(*names):
    m = np.zeros(n)
    for nm in names: m += W.get(nm, np.zeros(n))
    return np.clip(m, 0, 1)

X, Y, Z = P[:, 0], P[:, 1], P[:, 2]; U = np.abs(X)
front = np.clip((-N[:, 1] - 0.05) / 0.35, 0, 1); back = np.clip((N[:, 1] - 0.05) / 0.35, 0, 1)
side = np.clip((np.abs(N[:, 0]) - 0.25) / 0.35, 0, 1)

def seg_dist(Q, pts):
    """Distance from 2D points Q (n,2) to a polyline; also the along-curve fraction (0..1)."""
    pts = np.asarray(pts, float); best = np.full(len(Q), 1e9); frac = np.zeros(len(Q))
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; tot = L[-1]
    for i in range(len(pts) - 1):
        a0, a1 = pts[i], pts[i + 1]; d = a1 - a0; l2 = d @ d
        t = np.clip(((Q - a0) @ d) / l2, 0, 1); C = a0 + t[:, None] * d
        dist = np.linalg.norm(Q - C, axis=1); m = dist < best
        best[m] = dist[m]; frac[m] = (L[i] + t[m] * math.sqrt(l2)) / tot
    return best, frac
def line(Q, pts, depth_mm, sigma_mm, taper=0.15, depth_end=None):
    """Groove (negative depth) or ridge (positive) along a polyline in a metric 2D chart."""
    d, f = seg_dist(Q, pts)
    dep = depth_mm if depth_end is None else depth_mm + (depth_end - depth_mm) * f
    end = np.clip(np.minimum(f, 1 - f) / taper, 0, 1) if taper > 0 else 1.0
    end = end * end * (3 - 2 * end)
    return dep * MM * np.exp(-0.5 * (d / (sigma_mm * MM)) ** 2) * end
def blob(Q, c, amp_mm, sx_mm, sy_mm):
    q = (Q - np.asarray(c)) / np.array([sx_mm * MM, sy_mm * MM])
    return amp_mm * MM * np.exp(-0.5 * (q ** 2).sum(1))

D = np.zeros(n); REG = {}
# per-feature gain, tuned on review renders (first pass: the arms read too soft at 1.0, the ab lines a little strong)
GAIN = {"deltoid": 1.6, "arm_": 1.8, "bicep": 1.7, "tricep": 1.7, "forearm": 1.8, "brachioradialis": 1.8, "abs": 0.8,
        "quad": 1.3, "sartorius": 1.2, "vastus": 1.3, "gastrocnemius": 1.2}
def add(name, val, mask):
    global D
    v = val * mask * next((g for k, g in GAIN.items() if name.startswith(k)), 1.0); D += v; REG[name] = REG.get(name, 0) + v

# ---- torso, front: chart (|x|, z)
Qf = np.c_[U, Z]
torso = grp0("spine_01", "spine_02", "spine_03", "pelvis") + grp("clavicle")
torso = np.clip(torso, 0, 1)
ft = front * torso
add("collarbone", line(Qf, [(0.025, 1.478), (0.09, 1.476), (0.165, 1.49)], +1.6, 5) +
    line(Qf, [(0.03, 1.462), (0.09, 1.46), (0.15, 1.47)], -0.9, 6) +
    blob(Qf, (0.0, 1.49), -2.5, 11, 9), front * np.clip(torso + grp0("neck_01"), 0, 1))
add("pec_edge", line(Qf, [(0.012, 1.34), (0.05, 1.318), (0.10, 1.312), (0.145, 1.33), (0.178, 1.372)], -3.2, 7, 0.08), ft)
add("sternum", line(Qf, [(0.0, 1.46), (0.0, 1.33)], -1.8, 6, 0.2), ft)
add("deltopectoral", line(Qf, [(0.125, 1.475), (0.162, 1.435), (0.178, 1.39)], -2.0, 6), front * np.clip(torso + grp("shoulder_helper", "upperarm", "clavicle"), 0, 1))
add("linea_alba", line(Qf, [(0.0, 1.31), (0.0, 1.15), (0.0, 1.0)], -2.6, 5.5, 0.12, depth_end=-1.0), ft)
for z0, dep in ((1.262, -2.0), (1.205, -2.2), (1.152, -1.8)):
    add("abs", line(Qf, [(0.0, z0 - 0.004), (0.035, z0), (0.07, z0 + 0.006)], dep, 4.5, 0.12), ft * np.clip((0.082 - U) / 0.015, 0, 1))
add("semilunaris", line(Qf, [(0.088, 1.30), (0.085, 1.22), (0.077, 1.12), (0.055, 1.00)], -2.6, 7), ft)
add("abs_block", blob(np.c_[U, Z], (0.04, 1.2), 1.0, 30, 60), ft)
add("serratus", sum(line(Qf, [(0.135, z0), (0.168, z0 + 0.028)], -1.6, 4.5, 0.3) for z0 in (1.235, 1.268, 1.30)),
    np.clip(front + side, 0, 1) * torso)
add("v_line", line(Qf, [(0.135, 1.07), (0.10, 1.0), (0.055, 0.935)], -3.0, 8), front * np.clip(torso + grp("thigh", "hip_helper_front"), 0, 1))
# ---- torso, back
bt = back * torso
add("spine_groove", line(Qf, [(0.0, 1.47), (0.0, 1.2), (0.0, 0.98)], -3.0, 8, 0.1), bt)
add("erectors", line(Qf, [(0.032, 1.27), (0.035, 1.12), (0.03, 1.0)], +1.6, 11), bt)
add("scapula_border", line(Qf, [(0.06, 1.455), (0.072, 1.37), (0.09, 1.30)], +1.5, 7), bt)
add("scapula_spine", line(Qf, [(0.075, 1.445), (0.13, 1.46), (0.175, 1.475)], +1.4, 6), bt)
add("lat_edge", line(Qf, [(0.165, 1.37), (0.15, 1.27), (0.13, 1.16)], -1.8, 8), np.clip(back + side, 0, 1) * torso)

# ---- limbs: chart (distance along the bone, arc around it); theta 0 = front (-y), 90 = lateral (+x)
def limb_chart(A, E, r_avg, outward=+1):
    A, E = np.array(A), np.array(E); ax = E - A; ln = np.linalg.norm(ax); ax /= ln
    f = np.array([0, -1.0, 0]); f -= (f @ ax) * ax; f /= np.linalg.norm(f)
    l = np.cross(ax, f)
    if l[0] * outward < 0: l = -l
    Pm = np.c_[U, Y, Z]; r = Pm - A; t = r @ ax; rr = r - t[:, None] * ax
    th = np.degrees(np.arctan2(rr @ l, rr @ f))
    return t / ln, th, ln, r_avg
def pt(ch, t, th): return (t * ch[2], math.radians(th) * ch[3])
def chartQ(ch, th0=0.0):
    t, th, ln, r = ch; thw = (th - th0 + 180) % 360 - 180 + th0
    return np.c_[t * ln, np.radians(thw) * r]
UA = limb_chart((0.196, -0.022, 1.468), (0.371, -0.021, 1.266), 0.045)
FA = limb_chart((0.371, -0.021, 1.266), (0.518, -0.234, 1.124), 0.040)
TH = limb_chart((0.114, 0.004, 0.981), (0.158, -0.032, 0.551), 0.075)
CF = limb_chart((0.158, -0.032, 0.551), (0.217, -0.017, 0.075), 0.055)
upper = grp("upperarm", "upperarm_twist", "shoulder_helper"); fore = grp("lowerarm", "lowerarm_twist", "elbow_helper")
deltm = np.clip(upper + grp("clavicle") * (U > 0.15), 0, 1)
Qa = chartQ(UA, 90)
P_ = lambda th_list, ch=UA: [pt(ch, t, th) for t, th in th_list]
add("deltoid_front", line(Qa, P_([(0.0, 15), (0.22, 40), (0.47, 85)]), -2.6, 6.5), deltm)
add("deltoid_back", line(Qa, P_([(0.0, 160), (0.22, 135), (0.47, 95)]), -2.4, 6.5), deltm)
add("deltoid_mass", blob(Qa, pt(UA, 0.18, 90), 1.4, 45, 45), deltm)
add("arm_lateral", line(Qa, P_([(0.47, 92), (0.75, 98), (0.95, 102)]), -2.0, 5.5), upper)
Qm = chartQ(UA, -90)
add("arm_medial", line(Qm, P_([(0.3, -75), (0.6, -82), (0.92, -88)]), -2.4, 6.5), upper)
Q0 = chartQ(UA, 0)
add("bicep", blob(Q0, pt(UA, 0.64, 0), 2.0, 32, 22), upper)
Q180 = chartQ(UA, 180)
add("tricep", blob(Q180, pt(UA, 0.45, 140), 1.5, 30, 18) + blob(Q180, pt(UA, 0.45, 215), 1.2, 30, 18) +
    blob(Q180, pt(UA, 0.78, 180), -1.2, 28, 18), upper)
# forearm: flexor/extensor split along the side that faces up-out in the A-pose, a full proximal belly
Qfa = chartQ(FA, 60)
add("forearm_split", line(Qfa, P_([(0.08, 55), (0.4, 65), (0.75, 75)], FA), -1.8, 5.5), fore)
add("forearm_belly", blob(chartQ(FA, 0), pt(FA, 0.28, 0), 1.2, 40, 60), fore)
add("brachioradialis", blob(Qfa, pt(FA, 0.2, 20), 1.5, 35, 14), fore)
# thigh
thigh = grp("thigh", "thigh_twist"); calf = grp("calf", "calf_twist", "knee_helper")
Qt = chartQ(TH, 0)
add("quad_lateral_split", line(Qt, P_([(0.18, 48), (0.5, 58), (0.85, 52)], TH), -2.0, 8), thigh)
add("sartorius", line(Qt, P_([(0.05, 25), (0.45, -40), (0.92, -95)], TH), -1.6, 7), thigh)
add("vastus_medialis", blob(Qt, pt(TH, 0.86, -42), 2.2, 28, 22), thigh)
add("it_band", line(chartQ(TH, 100), P_([(0.3, 100), (0.9, 100)], TH), -1.2, 8), thigh)
# calf
Qc = chartQ(CF, 180)
add("gastrocnemius", blob(Qc, pt(CF, 0.27, 148), 2.4, 40, 18) + blob(Qc, pt(CF, 0.25, 212), 2.6, 40, 18) +
    line(Qc, P_([(0.12, 180), (0.45, 180)], CF), -1.5, 5.5), calf)
add("shin", line(chartQ(CF, 0), P_([(0.15, -5), (0.8, -5)], CF), +0.9, 6) + blob(chartQ(CF, 0), pt(CF, 0.32, 35), 1.2, 50, 14), calf)

D *= K
hi_plain = hi.copy(); hi_plain.data = hi.data.copy(); hi_plain.name = "DefHiPlain"; bpy.context.scene.collection.objects.link(hi_plain)
me.vertices.foreach_set("co", (P + N * D[:, None]).ravel()); me.update()
# displacement also as an attribute, for the cavity bake
att = me.attributes.new("defd", "FLOAT", "POINT"); att.data.foreach_set("value", D.astype(np.float32))

# ---- bake
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 1; sc.cycles.device = "CPU"
mat = low.data.materials[0]; nt = mat.node_tree
def bake(src, kind, name, colorspace):
    img = bpy.data.images.new(name, RES, RES, float_buffer=False); img.colorspace_settings.name = colorspace
    tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = img
    for nd in nt.nodes: nd.select = False
    tn.select = True; nt.nodes.active = tn
    for o in sc.objects: o.select_set(False)
    src.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.008, max_ray_distance=0.02, margin=8,
                        pass_filter={"COLOR"} if kind == "DIFFUSE" else set())
    nt.nodes.remove(tn); return img
ImgA = bake(hi, "NORMAL", "def_with", "Non-Color")
ImgB = bake(hi_plain, "NORMAL", "def_plain", "Non-Color")
a_ = np.array(ImgA.pixels[:]).reshape(RES, RES, 4)[..., :3] * 2 - 1
b_ = np.array(ImgB.pixels[:]).reshape(RES, RES, 4)[..., :3] * 2 - 1
cover = np.linalg.norm(a_, axis=2) > 0.5
nrm = np.zeros_like(a_); nrm[..., :2] = a_[..., :2] - b_[..., :2]
nrm[..., 2] = np.sqrt(np.clip(1 - (nrm[..., :2] ** 2).sum(2), 0.05, 1)); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
nrm[~cover] = (0, 0, 1)
# cavity: bake the displacement attribute as emission
dm = bpy.data.materials.new("defd_emit"); dm.use_nodes = True; dn = dm.node_tree
for nd in list(dn.nodes): dn.nodes.remove(nd)
at = dn.nodes.new("ShaderNodeAttribute"); at.attribute_name = "defd"; mth = dn.nodes.new("ShaderNodeMath"); mth.operation = "MULTIPLY_ADD"
mth.inputs[1].default_value = 100.0; mth.inputs[2].default_value = 0.5
em = dn.nodes.new("ShaderNodeEmission"); outn = dn.nodes.new("ShaderNodeOutputMaterial")
dn.links.new(at.outputs["Fac"], mth.inputs[0]); dn.links.new(mth.outputs[0], em.inputs[0]); dn.links.new(em.outputs[0], outn.inputs[0])
hi.data.materials.clear(); hi.data.materials.append(dm)
ImgC = bake(hi, "EMIT", "def_cav", "Non-Color")
cav = (np.array(ImgC.pixels[:]).reshape(RES, RES, 4)[..., 0] - 0.5) / 100.0     # metres
cav[~cover] = 0
from PIL import Image
os.makedirs(TEX, exist_ok=True)
npath = os.path.join(TEX, "mc_body_normal.png")
Image.fromarray(np.flipud(((nrm * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8))).save(npath)
skin_img = next(nd.image for nd in nt.nodes if nd.type == "TEX_IMAGE")
sp = np.array(skin_img.pixels[:]).reshape(skin_img.size[1], skin_img.size[0], 4)
if sp.shape[0] != RES:
    sp = np.array(Image.fromarray((np.flipud(sp) * 255).astype(np.uint8)).resize((RES, RES), Image.LANCZOS)).astype(float) / 255; sp = np.flipud(sp)
shade = np.clip(1 + np.clip(cav, -0.004, 0.002) * 15.0, 0.94, 1.02)      # -4 mm -> -6%, ridges +2% at most
col = sp.copy(); col[..., :3] = np.clip(sp[..., :3] * shade[..., None], 0, 1)
cpath = os.path.join(TEX, "mc_body_basecolor.png")
Image.fromarray(np.flipud((col * 255 + 0.5).astype(np.uint8))).save(cpath)

# ---- material: the new colour + the normal map on BodyGame
ci = bpy.data.images.load(cpath); ni = bpy.data.images.load(npath); ni.colorspace_settings.name = "Non-Color"
tex = next(nd for nd in nt.nodes if nd.type == "TEX_IMAGE"); tex.image = ci
bsdf = next(nd for nd in nt.nodes if nd.type == "BSDF_PRINCIPLED")
nn = nt.nodes.new("ShaderNodeTexImage"); nn.image = ni; nm = nt.nodes.new("ShaderNodeNormalMap"); nm.uv_map = low.data.uv_layers[0].name
nt.links.new(nn.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
for o in (hi, hi_plain): bpy.data.objects.remove(o)
bpy.data.materials.remove(dm)
for im in (ImgA, ImgB, ImgC): bpy.data.images.remove(im)
ci.pack(); ni.pack()
sc.render.engine = "BLENDER_EEVEE"; rig.data.pose_position = "POSE"
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("DEFINITION", json.dumps({"hi_verts": n, "res": RES, "depth": K, "texel_coverage": round(float(cover.mean()), 3),
    "disp_mm": {k: [round(float(v.min() * 1000), 2), round(float(v.max() * 1000), 2)] for k, v in REG.items()},
    "normal": npath, "basecolor": cpath}))
