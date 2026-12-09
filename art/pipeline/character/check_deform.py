"""Deformation check: plays clips on a dressed character and measures poke-through.

Usage: python check_deform.py -- dressed.blend [--json out.json] [--baseline baseline.json]
Env: CLIPS (comma list, default Idle,Walk,Run,AimOneHand,AimRaised,IdleRubHead), SAMPLES (frames
     per clip, default 6). Library bodies get IdleRubHead from the benchmark rig when needed.
Missing requested clips fail the check.

**What counts as poke-through.** For each pair (inner, outer) — skin under a garment, or a garment under
a garment over it (catalogue `over`) — the inner vertices the outer one covers at rest are found first:
a ray along the inner surface's outward normal hits the outer garment within 6 cm. Skin in a region a
worn garment hides (catalogue `covers`) is not checked: the export deletes it. In every sampled frame a
covered vertex pokes through when the outer garment is no longer in front of it (no hit along its
normal within 6 cm) but behind it (a hit against its normal within 4 cm, more than 1 mm away): it has
crossed to the outside. A vertex that is simply uncovered (an open jacket swinging away) does not count, nor one whose
ray re-enters its own surface first (it hit the far side of a trouser leg, not cloth over it).
Ray tests, not nearest-surface tests: linings and turned-in hems face inward and fool the latter.

**Where.** Each poke is filed under the place 00C names, by the inner vertex's strongest bone:
`neckline` (neck, head, clavicle), `shoulders` (shoulder, upper arm), `hems` (spine, pelvis, thigh,
forearm, hand), `ankles` (calf, foot).

**Only what the player can see.** A poke counts only if a ray from it toward a game camera (12 directions
around the character, looking down at about 24°) escapes everything drawn: a crossing deep in a closed
armpit is not counted, one at a hem or collar is.

**Gate.** Per clip and place: pokes ≤ LIMIT (default 25 vertices) and depth ≤ 15 mm. With --baseline
(the benchmark's JSON, art/wardrobe/benchmark_deform.json), the limits are the larger of those and 1.5×
the benchmark's count / 1.25× its depth for that clip and place: a character is held to the benchmark
the owner accepted, and never to a looser bar than the defaults. Prints DEFORM json and
PASS or FAIL; exits 1 on FAIL."""
import bpy, sys, os, json, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
argv = sys.argv[sys.argv.index("--") + 1:]
src = argv[0]; opt = {argv[i]: argv[i + 1] for i in range(1, len(argv) - 1, 2)}
CAT = json.load(open(os.path.join(ROOT, "art/wardrobe/catalog.json")))["garments"]
LIMIT = int(os.environ.get("LIMIT", 25)); MAXD = float(os.environ.get("MAX_DEPTH_MM", 15)) / 1000
CLIPS = os.environ.get("CLIPS", "Idle,Walk,Run,AimOneHand,AimRaised,IdleRubHead").split(",")
SAMPLES = int(os.environ.get("SAMPLES", 6))
bpy.ops.wm.open_mainfile(filepath=src); sc = bpy.context.scene
rig = bpy.data.objects["GameRig"]


def load_idle_rub_head():
    clip = "IdleRubHead"
    if clip not in CLIPS or clip in bpy.data.actions:
        return
    benchmark = os.path.join(ROOT, "art/source/hood-hero/protagonist-mc/likeness-v1/mc_outfit_stack_v2.blend")
    with bpy.data.libraries.load(benchmark) as (source, loaded):
        if clip not in source.actions:
            return
        loaded.actions = [clip]
    scale = float(sc.get("height_scale", 1.0))
    if scale == 1.0:
        return
    for layer in loaded.actions[0].layers:
        for strip in layer.strips:
            for channel in strip.channelbags:
                for curve in channel.fcurves:
                    if curve.data_path.endswith(".location"):
                        for key in curve.keyframe_points:
                            key.co.y *= scale
                            key.handle_left.y *= scale
                            key.handle_right.y *= scale
                        curve.update()


load_idle_rub_head()

def place(bone):
    b = bone.lower()
    if b.startswith(("neck", "head", "clavicle")): return "neckline"
    if b.startswith(("shoulder", "upperarm")): return "shoulders"
    if b.startswith(("calf", "foot", "ball", "toe", "knee")): return "ankles"
    return "hems"

# garments: objects tagged by wd_fit.py ("garment"), or the MC's own (mc_wardrobe scene extras)
garments = [o for o in bpy.data.objects if o.type == "MESH" and "garment" in o.keys()]
if not garments and "mc_wardrobe" in sc.keys():
    mcmap = {"MC_Tee": "tee-crew-v1", "MC_Jeans": "jeans-straight-v1", "MC_Puffer": "puffer-open-v1",
             "MC_Shoe_L": "sneaker-low-v1", "MC_Shoe_R": "sneaker-low-v1", "MC_Chain": "chain-curb-v1"}
    for n, gid in mcmap.items():
        if n in bpy.data.objects: bpy.data.objects[n]["garment"] = gid; garments.append(bpy.data.objects[n])
body_parts = [o for o in bpy.data.objects if o.type == "MESH" and (o.name == "BodyGame" or o.name.startswith("Body_"))]
hidden = set(r for g in garments for r in CAT[g["garment"]]["covers"])

def region(bone):
    b = bone.lower(); s = "l" if b.endswith("_l") or "_l_" in b else "r" if b.endswith("_r") or "_r_" in b else ""
    if b.startswith(("neck", "head")): return "neck"
    if b.startswith(("spine", "clavicle", "shoulder")): return "torso"
    if b.startswith(("pelvis", "hip")): return "hips"
    if b.startswith("upperarm"): return f"upperarm_{s}"
    if b.startswith(("lowerarm", "elbow")): return f"forearm_{s}"
    if b.startswith(("hand", "thumb", "index", "middle", "ring", "pinky")): return f"hand_{s}"
    if b.startswith("thigh"): return f"thigh_{s}"
    if b.startswith(("calf", "knee")): return f"shin_{s}"
    if b.startswith(("foot", "ball", "toe")): return f"foot_{s}"
    return "torso"

def dom_bones(ob):
    names = {g.index: g.name for g in ob.vertex_groups}
    return [names[max(v.groups, key=lambda e: e.weight).group] if v.groups else "spine_01" for v in ob.data.vertices]

def evaluated(ob):
    dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg); me = ev.to_mesh()
    M = np.array(ob.matrix_world)
    P = np.array([v.co[:] for v in me.vertices]) @ M[:3, :3].T + M[:3, 3]
    N = np.array([v.normal[:] for v in me.vertices]) @ M[:3, :3].T
    ev.to_mesh_clear(); return P, N

def tree(ob):
    return BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())

CAM = [Vector((np.cos(a), np.sin(a), 0.45)).normalized() for a in np.radians(np.arange(0, 360, 30))]
def visible(T, p):
    """Seen by the game camera from some side: a ray toward an above-and-around camera escapes."""
    for d in CAM:
        if T.ray_cast(p + d * 0.004, d, 3.0)[0] is None: return True
    return False

# pairs: (inner object, vertex mask, outer object)
pairs = []
for o in body_parts:
    db = dom_bones(o); keep = np.array([region(b) not in hidden for b in db])
    if keep.any():
        for g in garments: pairs.append((o, keep, g, db))
for gi in garments:
    for go in garments:
        if go is gi: continue
        if CAT[gi["garment"]]["kind"] in CAT[go["garment"]]["over"]:
            pairs.append((gi, np.ones(len(gi.data.vertices), bool), go, dom_bones(gi)))

rig.data.pose_position = "REST"; bpy.context.view_layer.update()
covered = []
for inner, keep, outer, db in pairs:
    P, N = evaluated(inner); t = tree(outer); cov = []
    for i in np.nonzero(keep)[0]:
        hit = t.ray_cast(Vector(P[i] + N[i] * 1e-4), Vector(N[i]), 0.06)
        if hit[0] is not None: cov.append(i)
    covered.append(np.array(cov, np.int64))

rig.data.pose_position = "POSE"; rig.animation_data_create()
result = {}; PAIRS = {}
for clip in CLIPS:
    if clip not in bpy.data.actions: continue
    act = bpy.data.actions[clip]; rig.animation_data.action = act
    if act.slots: rig.animation_data.action_slot = act.slots[0]
    f0, f1 = act.frame_range; frames = np.linspace(f0, f1, SAMPLES + 1)[:-1].round().astype(int)
    tally = {}
    for fr in frames:
        sc.frame_set(int(fr))
        ev = {}; selft = {}
        # everything drawn, for the visibility test (skin in hidden regions is deleted, so left out)
        vv, ff, off = [], [], 0
        for o in garments + body_parts:
            Po, _ = evaluated(o); me = o.data
            if o in body_parts:
                db_ = dom_bones(o); polys = [p_.vertices[:] for p_ in me.polygons if region(db_[p_.vertices[0]]) not in hidden]
            else: polys = [p_.vertices[:] for p_ in me.polygons]
            vv.append(Po); ff += [[j + off for j in p_] for p_ in polys]; off += len(Po)
        ALL = BVHTree.FromPolygons(np.concatenate(vv).tolist(), ff)
        for (inner, keep, outer, db), cov in zip(pairs, covered):
            if not len(cov): continue
            if inner.name not in ev: ev[inner.name] = evaluated(inner)
            P, N = ev[inner.name]; t = tree(outer)
            if inner.name not in selft:                       # the inner surface itself (all skin for skin)
                selft[inner.name] = [tree(o) for o in (body_parts if inner in body_parts else [inner])]
            for i in cov:
                p, n = Vector(P[i]), Vector(N[i])
                if t.ray_cast(p + n * 1e-4, n, 0.06)[0] is not None: continue        # still covered
                back = t.ray_cast(p - n * 1e-4, -n, 0.04)                          # outer now beneath it
                if back[0] is None: continue                                       # just uncovered (swung open)
                d = back[3]
                own = [h[3] for h in (st.ray_cast(p - n * 1e-3, -n, d) for st in selft[inner.name]) if h[0] is not None]
                if own and min(own) < d: continue                                  # the far side of a tube
                if d > 0.001 and visible(ALL, p):
                    k = place(db[i]); e = tally.setdefault(k, {"verts": set(), "max_mm": 0.0})
                    pk = f"{inner.name}>{outer.name}"; PAIRS.setdefault(clip, {}).setdefault(pk, set()).add(int(i))
                    if os.environ.get("DIAG") == pk: print("POKE", fr, [round(x, 3) for x in P[i]], round(d * 1000, 1))
                    e["verts"].add((inner.name, int(i))); e["max_mm"] = max(e["max_mm"], d * 1000)
    result[clip] = {k: {"verts": len(v["verts"]), "max_mm": round(v["max_mm"], 1)} for k, v in tally.items()}

base = json.load(open(opt["--baseline"]))["clips"] if "--baseline" in opt else {}
fails = [f"missing clip: {clip}" for clip in CLIPS if clip not in result]
for clip, places in result.items():
    for k, v in places.items():
        b_ = base.get(clip, {}).get(k, {})
        lim = max(LIMIT, int(1.5 * b_.get("verts", 0))); limd = max(MAXD * 1000, 1.25 * b_.get("max_mm", 0))
        if v["verts"] > lim or v["max_mm"] > limd: fails.append(f"{clip}/{k}: {v['verts']} verts (limit {lim}), {v['max_mm']} mm")
out = {"file": os.path.basename(src), "clips": result, "fails": fails, "pairs": len(pairs),
       "by_pair": {c: {k: len(v) for k, v in d.items()} for c, d in PAIRS.items()}}
if "--json" in opt: json.dump(out, open(opt["--json"], "w"), indent=1)
print("DEFORM", json.dumps(out))
print("PASS" if not fails else "FAIL")
sys.exit(1 if fails else 0)
