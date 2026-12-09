"""Wardrobe: take finished garments off the body they were made on and store them as library items.

Usage: python wd_extract.py -- dressed.blend GARMENT_OBJECT=garment-id [GARMENT_OBJECT=garment-id ...]
Env: BODY_REF (an hm08 library body's game .blend, default the frozen body-male-v1),
     OUT (wardrobe folder, default art/wardrobe).

For each garment: `art/wardrobe/<garment-id>/<garment-id>.blend` (the mesh, its materials, packed
textures and vertex groups, in rest pose, unparented) and `binding.npz` (its binding to the hm08
surface, `wardrobe_lib.bind`). Two objects may share a garment id (a pair of shoes): both are stored.
The source body is every mesh named BodyGame or Body_* in dressed.blend, joined. Prints EXTRACT json."""
import bpy, sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wardrobe_lib as W
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
args = sys.argv[sys.argv.index("--") + 1:]
src_blend, pairs = args[0], [p.split("=") for p in args[1:]]
BODY_REF = os.environ.get("BODY_REF", os.path.join(ROOT, "art/source/hood-hero/body-male-v1/approved/body_male_v1_game.blend"))
OUT = os.environ.get("OUT", os.path.join(ROOT, "art/wardrobe"))

with bpy.data.libraries.load(BODY_REF) as (s, d): d.objects = ["BodyGame"]
ref = d.objects[0]; ref.name = "_HM08Ref"
assert len(ref.data.vertices) == W.HM08_VERTS, "BODY_REF is not an hm08 body"
bpy.ops.wm.open_mainfile(filepath=src_blend)
with bpy.data.libraries.load(BODY_REF) as (s, d): d.objects = ["BodyGame"]
ref = d.objects[0]; ref.name = "_HM08Ref"
rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"; bpy.context.view_layer.update()

# source body: every body part, joined into one temporary mesh (shape as dressed: rest pose)
parts = [o for o in bpy.data.objects if o.type == "MESH" and (o.name == "BodyGame" or o.name.startswith("Body_"))]
import bmesh
bm = bmesh.new()
for o in parts:
    m = o.data.copy(); m.transform(o.matrix_world); bm.from_mesh(m); bpy.data.meshes.remove(m)
me = bpy.data.meshes.new("_src"); bm.to_mesh(me); bm.free()
S = bpy.data.objects.new("_SrcBody", me); bpy.context.scene.collection.objects.link(S)
vmap, uvd, unmatched = W.hm08_map(S, ref)
assert unmatched < 0.02 * len(vmap), f"source body does not carry hm08 UVs ({unmatched} unmatched vertices)"
# hm08 positions of the source body (vertices it lacks, e.g. the cut-away head, stay at the reference)
P = W.mesh_arrays(ref) @ np.array(ref.matrix_world)[:3, :3].T + np.array(ref.matrix_world)[:3, 3]
ok = vmap >= 0; P[vmap[ok]] = W.mesh_arrays(S)[ok]
T = W.triangles(S, vmap)                                          # only triangles the source body has
BONES = [b.name for b in rig.data.bones]
# body weights per hm08 vertex, from the source body's parts (joined copy lost its groups: read the parts)
Wv = np.zeros((W.HM08_VERTS, len(BONES)), np.float32)
for o in parts:
    vm, _, _ = W.hm08_map(o, ref); ok_ = vm >= 0; Wv[vm[ok_]] = W.weight_matrix(o, BONES)[ok_]

report = {}
groups = {}
for obj, gid in pairs: groups.setdefault(gid, []).append(obj)
for gid, objs in groups.items():
    folder = os.path.join(OUT, gid); os.makedirs(folder, exist_ok=True)
    bindings = {}
    for name in objs:
        g = bpy.data.objects[name]
        G = W.mesh_arrays(g) @ np.array(g.matrix_world)[:3, :3].T + np.array(g.matrix_world)[:3, 3]
        b = W.bind(G, P, T, Wg=W.weight_matrix(g, BONES), Wv=Wv)
        for k, v in b.items(): bindings[f"{name}:{k}"] = v
        report[name] = {"garment": gid, "verts": len(G), "median_anchor_mm": round(float(np.median(np.linalg.norm(b["loc"][:, 0], axis=1))) * 1000, 1)}
    srcP = P.copy(); srcP[~np.isin(np.arange(W.HM08_VERTS), vmap[vmap >= 0])] = np.nan
    bindings["srcP"] = srcP.astype(np.float32)                    # the source body (hm08 order; NaN: absent)
    np.savez_compressed(os.path.join(folder, "binding.npz"), **bindings)
    # the garment mesh itself, unparented, in world rest coordinates
    keep = []
    for name in objs:
        g = bpy.data.objects[name]; mw = g.matrix_world.copy()
        g.parent = None; g.matrix_world = mw
        for m in list(g.modifiers): g.modifiers.remove(m)
        keep.append(g)
    bpy.data.libraries.write(os.path.join(folder, f"{gid}.blend"), set(keep), path_remap="RELATIVE_ALL", compress=True, fake_user=True)
print("EXTRACT", json.dumps({"uv_match_worst": uvd, "unmatched_verts": unmatched, "source_tris": int(len(T)), "garments": report}))
