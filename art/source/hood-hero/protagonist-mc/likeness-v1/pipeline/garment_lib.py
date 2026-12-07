"""Clothing v2: shared garment tools (owner direction 2026-12-07; v1 shells read "pyjama-like").

Imported by the c*_*.py garment scripts (run with Blender's Python). A garment is made in four stages:
1. **Shell:** the body's own surface in the garment's region, pushed out by the ease and smoothed until the
   anatomy stops showing through (the v1 method, kept as the starting shape: it fits this body exactly).
2. **Cloth:** Blender's cloth simulation drapes it on the body and shoes under gravity, with self-collision.
   Extra fabric (a longer leg, a looser sleeve) is given by growing the rest lengths in a region
   (`shrink` < 0), so it buckles into real folds and stacks instead of being modelled as bumps.
3. **Pattern UVs:** the mesh is cut into panels along its seams (side seams, inseam, centre seams...), each
   panel unwrapped flat and turned so the fabric's grain (warp) runs along +V, like a cut pattern piece.
4. **Surface:** detail is painted per texel from a baked map of each texel's 3D rest position: seams and
   topstitching, pockets, rivets, rib knit, the weave and the wash. Height becomes the normal map
   (bump-to-normal in UV space, scaled by the texel's size in metres).
Skin weights come from the nearest body vertices, smoothed over the garment, at most 4 influences."""
import bpy, bmesh, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree


def open_base(path):
    bpy.ops.wm.open_mainfile(filepath=path)
    rig = bpy.data.objects["GameRig"]; rig.data.pose_position = "REST"; bpy.context.view_layer.update()
    return bpy.data.objects["BodyGame"], rig


def bones(rig):
    return {b.name: (np.array(b.head_local[:]), np.array(b.tail_local[:])) for b in rig.data.bones}


def seg_param(P, p0, p1):
    d = p1 - p0; t = np.clip(((P - p0) @ d) / (d @ d), 0, 1)
    return t, np.linalg.norm(P - (p0 + t[:, None] * d), axis=1)


def chain(P, pts):
    """Parameter along a polyline (i + t on segment i) and the distance to it."""
    best_d = np.full(len(P), 9.0); best_s = np.zeros(len(P))
    for i in range(len(pts) - 1):
        t, d = seg_param(P, pts[i], pts[i + 1]); m = d < best_d; best_d[m] = d[m]; best_s[m] = i + t[m]
    return best_s, best_d


def shell(body, region, ease, smooth_iters, name):
    """Stage 1: body faces whose vertices are all in `region` (bool per body vertex), offset and smoothed.
    Returns a bmesh and the source body vertex of each shell vertex."""
    me = body.data; V = np.array([v.co[:] for v in me.vertices]); NRM = np.array([v.normal[:] for v in me.vertices])
    dg = bpy.context.evaluated_depsgraph_get(); bvh = BVHTree.FromObject(body, dg)
    bm0 = bmesh.new(); bm0.from_mesh(me); bm0.verts.ensure_lookup_table()
    bm = bmesh.new(); vmap = {}
    for f in bm0.faces:
        if all(region[v.index] for v in f.verts):
            vs = []
            for v in f.verts:
                if v.index not in vmap: vmap[v.index] = bm.verts.new(v.co)
                vs.append(vmap[v.index])
            try: bm.faces.new(vs)
            except ValueError: pass
    bm0.free(); bm.verts.index_update(); bm.verts.ensure_lookup_table()
    src = np.array(list(vmap.keys()))
    P = V[src] + NRM[src] * ease
    nbr = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]
    bnd = np.array([v.is_boundary for v in bm.verts])
    bnbr = [[e.other_vert(v).index for e in v.link_edges if e.is_boundary] for v in bm.verts]
    for _ in range(30):                       # hems: smoothed along their own loop first (no steps)
        Pn = P.copy()
        for i in np.nonzero(bnd)[0]:
            if len(bnbr[i]) == 2: Pn[i] = 0.5 * P[i] + 0.25 * (P[bnbr[i][0]] + P[bnbr[i][1]])
        P = Pn
    for _ in range(smooth_iters):
        Pn = P.copy()
        for i in range(len(P)):
            if nbr[i] and not bnd[i]: Pn[i] = 0.5 * P[i] + 0.5 * P[nbr[i]].mean(0)
        P = Pn
        for i in range(len(P)):
            loc, n_, _, _ = bvh.find_nearest(Vector(P[i]))
            if (Vector(P[i]) - loc).dot(n_) < ease: P[i] = np.array(loc + n_ * ease)
    for v, p in zip(bm.verts, P): v.co = Vector(p)
    return bm, src


def subdivide(bm, cuts=1):
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True, smooth=0.0)
    bm.verts.index_update(); bm.verts.ensure_lookup_table()


def to_object(bm, name, coll=None):
    m = bpy.data.meshes.new(name); bm.to_mesh(m)
    o = bpy.data.objects.new(name, m); (coll or bpy.context.scene.collection).objects.link(o)
    for p in m.polygons: p.use_smooth = True
    return o


def collider_copy(obj, keep=None, name="Collider", thickness=0.003):
    """A static copy of `obj` (evaluated: rest pose), optionally only faces whose centre passes keep(c)."""
    dg = bpy.context.evaluated_depsgraph_get(); ev = obj.evaluated_get(dg)
    m = bpy.data.meshes.new_from_object(ev); m.transform(obj.matrix_world)
    if keep is not None:
        bm = bmesh.new(); bm.from_mesh(m)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.calc_center_median())], context="FACES")
        bm.to_mesh(m); bm.free()
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o)
    c = o.modifiers.new("Collision", "COLLISION")
    o.collision.thickness_outer = thickness; o.collision.thickness_inner = 0.004; o.collision.cloth_friction = 8.0
    return o


def floor_collider():
    bpy.ops.mesh.primitive_plane_add(size=4, location=(0, 0, 0)); f = bpy.context.active_object; f.name = "Floor"
    f.modifiers.new("Collision", "COLLISION"); f.collision.thickness_outer = 0.002; f.collision.cloth_friction = 10.0
    return f


def group(obj, name, weights):
    g = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
    for i, w in enumerate(weights):
        if w > 0: g.add([i], float(min(w, 1.0)), "REPLACE")
    return g


def simulate(obj, frames=60, pin=None, grow_group=None, grow=0.0, mass=0.3, tension=15.0, bending=0.5,
             self_collide=True, quality=8, distance=0.003, pin_stiffness=1.0, rest_key=None):
    """Stage 2: run the cloth simulation for `frames` frames and apply it. Returns the settled object."""
    sc = bpy.context.scene; sc.frame_start = 1; sc.frame_end = frames
    cl = obj.modifiers.new("Cloth", "CLOTH"); s = cl.settings; c = cl.collision_settings
    s.quality = quality; s.mass = mass; s.air_damping = 1.0
    s.tension_stiffness = s.compression_stiffness = tension; s.shear_stiffness = tension * 0.5
    s.bending_stiffness = bending; s.tension_damping = s.compression_damping = 5; s.bending_damping = 0.5
    if pin: s.vertex_group_mass = pin; s.pin_stiffness = pin_stiffness
    # rest lengths x (1 - shrink): weight 0 -> shrink_min (0, unchanged), weight 1 -> shrink_max (-grow, longer)
    if grow_group: s.vertex_group_shrink = grow_group; s.shrink_min = 0.0; s.shrink_max = -grow
    if rest_key: s.rest_shape_key = obj.data.shape_keys.key_blocks[rest_key]   # anisotropic extra fabric
    c.collision_quality = 4; c.distance_min = distance; c.use_self_collision = self_collide
    c.self_distance_min = 0.0025; c.self_friction = 5.0
    cl.point_cache.frame_start = 1; cl.point_cache.frame_end = frames
    dg = bpy.context.evaluated_depsgraph_get()
    for f in range(1, frames + 1):
        sc.frame_set(f)
        if f in (1, 2, 5, 10, 20, 40) or f == frames:
            ev = obj.evaluated_get(dg); zs = [v.co.z for v in ev.data.vertices]
            print(f"SIM frame {f}: z min {min(zs):.4f}", flush=True)
    # apply by hand (modifier_apply refuses meshes with shape keys): final positions, then drop the keys
    ev = obj.evaluated_get(dg); Pf = np.array([v.co[:] for v in ev.data.vertices], np.float32)
    obj.modifiers.remove(cl)
    if obj.data.shape_keys: obj.shape_key_clear()
    obj.data.vertices.foreach_set("co", Pf.ravel()); obj.data.update()
    sc.frame_set(1)
    return obj


def relax(obj, weight, iters=6, keep_off=None, gap=0.006):
    """Laplacian smoothing where weight > 0 (turns sim crumples into soft rolls), then pushes every vertex
    at least `gap` outside each BVH in keep_off (colliders), along that surface's normal."""
    me = obj.data; P = np.array([v.co[:] for v in me.vertices]); E = np.array([e.vertices[:] for e in me.edges])
    w = np.asarray(weight)[:, None]
    for _ in range(iters):
        acc = np.zeros_like(P); cnt = np.zeros(len(P))
        np.add.at(acc, E[:, 0], P[E[:, 1]]); np.add.at(acc, E[:, 1], P[E[:, 0]])
        np.add.at(cnt, E[:, 0], 1); np.add.at(cnt, E[:, 1], 1)
        P = P + w * 0.5 * (acc / np.maximum(cnt, 1)[:, None] - P)
    pushed = 0
    for bvh in keep_off or []:
        for i in np.nonzero(w[:, 0] > 0)[0]:
            q = Vector(P[i]); loc, nn, _, dd = bvh.find_nearest(q, 0.03)   # only surfaces it is actually near
            if loc is None: continue
            if (q - loc).dot(nn) < gap: P[i] = np.array(loc + nn * gap); pushed += 1
    me.vertices.foreach_set("co", P.astype(np.float32).ravel()); me.update()
    return pushed


def rest_key(obj, name, coords):
    """A shape key used as the cloth's rest shape: fabric that 'wants' these lengths (e.g. a longer leg)."""
    if not obj.data.shape_keys: obj.shape_key_add(name="Basis", from_mix=False)
    k = obj.shape_key_add(name=name, from_mix=False); k.data.foreach_set("co", np.asarray(coords, np.float32).ravel())
    k.value = 0.0; obj.active_shape_key_index = 0; obj.show_only_shape_key = False   # the cloth starts from Basis
    return name


def weights_from_body(obj, body, rig, source_mask=None, remap=None, smooth=4, limit=4):
    """Nearest body vertex weights (optionally from a subset, or from a remapped lookup point), smoothed
    along the garment's own edges, at most `limit` influences, normalised; then an armature modifier."""
    bme = body.data; BV = np.array([v.co[:] for v in bme.vertices])
    names = [g.name for g in body.vertex_groups]; Wb = np.zeros((len(BV), len(names)))
    for v in bme.vertices:
        for g in v.groups: Wb[v.index, g.group] = g.weight
    ok = np.ones(len(BV), bool) if source_mask is None else source_mask
    idx_ok = np.nonzero(ok & (Wb.sum(1) > 0))[0]; tree = cKDTree(BV[idx_ok])
    me = obj.data; P = np.array([v.co[:] for v in me.vertices])
    Q = P if remap is None else remap(P)
    d, k = tree.query(Q, k=3); w = 1.0 / np.maximum(d, 1e-4); w /= w.sum(1, keepdims=True)
    W = (Wb[idx_ok[k]] * w[..., None]).sum(1)
    E = np.array([e.vertices[:] for e in me.edges])
    for _ in range(smooth):
        acc = np.zeros_like(W); cnt = np.zeros(len(W))
        np.add.at(acc, E[:, 0], W[E[:, 1]]); np.add.at(acc, E[:, 1], W[E[:, 0]])
        np.add.at(cnt, E[:, 0], 1); np.add.at(cnt, E[:, 1], 1)
        W = 0.5 * W + 0.5 * acc / np.maximum(cnt, 1)[:, None]
    top = np.argsort(-W, 1)[:, :limit]; Wl = np.zeros_like(W); r = np.arange(len(W))[:, None]
    Wl[r, top] = W[r, top]; Wl /= np.maximum(Wl.sum(1, keepdims=True), 1e-9)
    for g in list(obj.vertex_groups): obj.vertex_groups.remove(g)
    used = np.nonzero(Wl.sum(0) > 0)[0]
    for j in used:
        g = obj.vertex_groups.new(name=names[j])
        for i in np.nonzero(Wl[:, j] > 1e-4)[0]: g.add([int(i)], float(Wl[i, j]), "REPLACE")
    obj.parent = rig; obj.matrix_parent_inverse = rig.matrix_world.inverted()
    obj.modifiers.new("Armature", "ARMATURE").object = rig
    return int((Wl.sum(1) == 0).sum())
