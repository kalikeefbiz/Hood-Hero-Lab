"""Shared tools for the wardrobe: moving a garment from the body it was made on to any library body.

Every human body in Hood Hero is built on MPFB's hm08 base mesh (13,380 vertices, same order and UVs:
`docs/character-foundation/NPC_BODY_LIBRARY.md`). A garment is therefore bound once to that surface and
rebuilt on any other body:

- **Binding:** each garment vertex is tied to its K nearest points on the source body's surface. Each
  point is a body triangle (three hm08 vertex numbers), barycentric weights, and the garment vertex's
  offset in that triangle's local frame (normal, edge and their cross product). K > 1 and inverse-square
  distance weights keep the result smooth where the nearest triangle would jump (under the arms, between
  the legs).
- **Rebuild:** on the target body the same triangles give new frames; the offsets are applied and the K
  results averaged. Thickness and ease stay in metres; the garment follows the new body's shape.
- **Clearance:** afterwards a garment is pushed out to keep its clearance from the body and from every
  garment under it, then lightly smoothed (`push_clear`).

Run with Blender's Python (bpy 5.3)."""
import bpy, bmesh, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree

HM08_VERTS = 13380


def mesh_arrays(ob):
    me = ob.data
    V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V)
    return V.reshape(-1, 3)


def loop_uvs(ob):
    me = ob.data; uv = me.uv_layers.active.data
    U = np.empty(len(me.loops) * 2); uv.foreach_get("uv", U); U = U.reshape(-1, 2)
    LV = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", LV)
    return U, LV


def hm08_map(src, ref):
    """For each vertex of `src` (a body with hm08 UVs, possibly cut or reshaped), the hm08 vertex number,
    found from its UVs on the reference hm08 body `ref`. Returns (map, worst UV distance)."""
    Ur, LVr = loop_uvs(ref); Us, LVs = loop_uvs(src)
    d, j = cKDTree(Ur).query(Us)
    m = np.full(len(src.data.vertices), -1, np.int64)
    m[LVs] = LVr[j]
    m[LVs[d > 1e-4]] = -1                      # new vertices (a cut ring): no hm08 counterpart
    return m, float(d[d <= 1e-4].max()), int((m < 0).sum())


def triangles(ob, vmap=None):
    """Triangles of a mesh as vertex-number triplets (mapped through vmap when given)."""
    me = ob.data; me.calc_loop_triangles()
    T = np.empty(len(me.loop_triangles) * 3, np.int64); me.loop_triangles.foreach_get("vertices", T)
    T = T.reshape(-1, 3)
    if vmap is None: return T
    T = vmap[T]
    return T[(T >= 0).all(1)]


def frames(P, T, N):
    """Per triangle: origin-free frame (e1, e2, n) from positions P[T] and vertex normals N[T]."""
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    n = N[T].sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    e1 = b - a; e1 -= n * (e1 * n).sum(1, keepdims=True); e1 /= np.linalg.norm(e1, axis=1, keepdims=True) + 1e-12
    e2 = np.cross(n, e1)
    return e1, e2, n


def vertex_normals(P, T):
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    fn = np.cross(b - a, c - a)
    N = np.zeros_like(P)
    for k in range(3): np.add.at(N, T[:, k], fn)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)


def closest_on_tris(G, P, T, cand):
    """Closest point of each G[i] on the candidate triangles cand[i, :]; returns (tri, bary, dist)."""
    n, k = cand.shape
    a, b, c = P[T[cand, 0]], P[T[cand, 1]], P[T[cand, 2]]        # (n, k, 3)
    g = G[:, None, :]
    ab, ac, ap = b - a, c - a, g - a
    d00 = (ab * ab).sum(-1); d01 = (ab * ac).sum(-1); d11 = (ac * ac).sum(-1)
    d20 = (ap * ab).sum(-1); d21 = (ap * ac).sum(-1)
    den = d00 * d11 - d01 * d01 + 1e-18
    v = (d11 * d20 - d01 * d21) / den; w = (d00 * d21 - d01 * d20) / den
    # clamp into the triangle (approximate: clip then renormalise), good enough for frame anchoring
    v = np.clip(v, 0, 1); w = np.clip(w, 0, 1); s = v + w; over = s > 1
    v[over] /= s[over]; w[over] /= s[over]; u = 1 - v - w
    q = u[..., None] * a + v[..., None] * b + w[..., None] * c
    dist = np.linalg.norm(g - q, axis=-1)
    return np.stack([u, v, w], -1), dist


def weight_matrix(ob, bones):
    """Per-vertex bone weights of a skinned mesh as an (n, len(bones)) array."""
    idx = {b: i for i, b in enumerate(bones)}; gname = {g.index: g.name for g in ob.vertex_groups}
    M = np.zeros((len(ob.data.vertices), len(bones)), np.float32)
    for v in ob.data.vertices:
        for e in v.groups:
            j = idx.get(gname.get(e.group))
            if j is not None: M[v.index, j] += e.weight
    s = M.sum(1, keepdims=True); return M / np.maximum(s, 1e-9)


def bind(G, P, T, k=6, cand=48, Wg=None, Wv=None):
    """Bind garment points G to the body surface (positions P, hm08 triangles T).
    Wg (garment weights) and Wv (body weights per hm08 vertex), when given, keep each garment vertex
    on body triangles that move with the same bones: a sleeve binds to the arm, not the hip beside it."""
    N = vertex_normals(P, T)
    cen = P[T].mean(1)
    _, ci = cKDTree(cen).query(G, cand)
    bary, dist = closest_on_tris(G, P, T, ci)
    if Wg is not None:
        Wt = Wv[T].mean(1)                                            # (ntri, nb)
        score = np.einsum("nb,nkb->nk", Wg, Wt[ci])
        ok = score >= 0.35 * score.max(1, keepdims=True)
        dist = np.where(ok, dist, dist + 1.0)
    order = np.argsort(dist, 1)[:, :k]
    tri = np.take_along_axis(ci, order, 1); bary = np.take_along_axis(bary, order[..., None], 1)
    dist = np.take_along_axis(dist, order, 1)
    e1, e2, n = frames(P, T, N)
    q = (bary[..., None] * P[T[tri]]).sum(2)                         # anchor points (n, k, 3)
    off = G[:, None, :] - q
    loc = np.stack([(off * e1[tri]).sum(-1), (off * e2[tri]).sum(-1), (off * n[tri]).sum(-1)], -1)
    w = 1.0 / (dist + 0.004) ** 2; w /= w.sum(1, keepdims=True)
    return {"tri": T[tri].astype(np.int32), "bary": bary.astype(np.float32), "loc": loc.astype(np.float32),
            "w": w.astype(np.float32)}


def rebuild(binding, P, Tall):
    """Garment points on a body with hm08 positions P (Tall: all hm08 triangles, for normals)."""
    N = vertex_normals(P, Tall)
    tv = binding["tri"]; bary = binding["bary"]; loc = binding["loc"]; w = binding["w"]
    a, b, c = P[tv[..., 0]], P[tv[..., 1]], P[tv[..., 2]]
    n = N[tv].sum(2); n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
    e1 = b - a; e1 -= n * (e1 * n).sum(-1, keepdims=True); e1 /= np.linalg.norm(e1, axis=-1, keepdims=True) + 1e-12
    e2 = np.cross(n, e1)
    q = bary[..., 0:1] * a + bary[..., 1:2] * b + bary[..., 2:3] * c
    pts = q + loc[..., 0:1] * e1 + loc[..., 1:2] * e2 + loc[..., 2:3] * n
    return (pts * w[..., None]).sum(1)


def body_field(srcP, P, E, smooth):
    """The body-shape change (target minus source, per hm08 vertex), filled in where the source body had
    no vertex (its cut-away head) and smoothed `smooth` passes over the body. One field for every
    garment, so layers move together and keep their spacing."""
    D = P - srcP; known = ~np.isnan(D).any(1); D[~known] = 0.0
    D = smooth_field(D, E, len(D), 200, 1.0, pin=known)               # inpaint the missing part
    return smooth_field(D, E, len(D), smooth, 0.5)


def follow(binding, Dbody):
    """Garment displacement: the body field at each garment vertex's anchors, blended by its weights."""
    tv = binding["tri"]; bary = binding["bary"]; w = binding["w"]
    d = (bary[..., None] * Dbody[tv]).sum(2)                           # (n, k, 3)
    return (d * w[..., None]).sum(1)


def edges(ob):
    me = ob.data; E = np.empty(len(me.edges) * 2, np.int64); me.edges.foreach_get("vertices", E)
    return E.reshape(-1, 2)


def smooth_field(F, E, n, iters, lam=0.5, pin=None):
    """Laplacian smoothing of a per-vertex field over the edges (pinned vertices keep their value)."""
    for _ in range(iters):
        acc = np.zeros_like(F); cnt = np.zeros(n)
        np.add.at(acc, E[:, 0], F[E[:, 1]]); np.add.at(acc, E[:, 1], F[E[:, 0]])
        np.add.at(cnt, E[:, 0], 1); np.add.at(cnt, E[:, 1], 1)
        avg = acc / np.maximum(cnt, 1)[:, None]
        newF = F + lam * (avg - F)
        if pin is not None: newF[pin] = F[pin]
        F = newF
    return F


def fill_outward(D, Nrm, E, n, iters):
    """Outward-only smoothing of a displacement field: each pass a vertex may move toward its
    neighbours' average only along its outward normal, never in. Fills hollows, keeps bulges."""
    for _ in range(iters):
        acc = np.zeros_like(D); cnt = np.zeros(n)
        np.add.at(acc, E[:, 0], D[E[:, 1]]); np.add.at(acc, E[:, 1], D[E[:, 0]])
        np.add.at(cnt, E[:, 0], 1); np.add.at(cnt, E[:, 1], 1)
        avg = acc / np.maximum(cnt, 1)[:, None]
        D = D + np.maximum(0.0, ((avg - D) * Nrm).sum(1, keepdims=True)) * Nrm * 0.5
    return D


def face_weights(ob, bones):
    """Per-face mean bone weights of a skinned mesh."""
    Wv = weight_matrix(ob, bones); me = ob.data
    return np.array([Wv[list(p.vertices)].mean(0) for p in me.polygons], np.float32)


def follow_covering_layer(inner, outer, bones, max_gap=0.07, near_gap=0.0):
    """Make covered underwear follow the trousers where the two pieces move together. With `near_gap`, a vertex
    the trousers don't cover but that lies within that distance of them (the band showing above a low waist)
    takes the weights of the nearest trouser face too, so the band and the waistband move as one."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    surface = BVHTree.FromObject(outer, depsgraph)
    outer_weights = face_weights(outer, bones)
    original = weight_matrix(inner, bones)
    target = original.copy()
    covered = np.zeros(len(original), bool)
    for vertex in inner.data.vertices:
        normal = vertex.normal
        hit, outer_normal, face, _ = surface.ray_cast(vertex.co + normal * 0.001, normal, max_gap)
        if hit is not None and normal.dot(outer_normal) > 0.25:
            target[vertex.index] = outer_weights[face]
            covered[vertex.index] = True
        elif near_gap > 0:
            q, _, nf, dist = surface.find_nearest(vertex.co, near_gap)
            if q is not None:
                target[vertex.index] = outer_weights[nf]
                covered[vertex.index] = True
    if not covered.any():
        return
    change = smooth_field(target - original, edges(inner), len(original), 3, 0.35, pin=~covered)
    weights = np.maximum(original + change, 0)
    groups = {group.name: group for group in inner.vertex_groups}
    for index in np.flatnonzero(covered):
        active = np.argsort(weights[index])[-4:]
        selected = weights[index, active]
        if selected.sum() <= 0:
            continue
        existing = [entry.group for entry in inner.data.vertices[index].groups]
        for group_index in existing:
            inner.vertex_groups[group_index].remove([int(index)])
        for bone_index, weight in zip(active, selected / selected.sum()):
            if weight <= 0:
                continue
            name = bones[bone_index]
            if name not in groups:
                groups[name] = inner.vertex_groups.new(name=name)
            groups[name].add([int(index)], float(weight), "REPLACE")


def inside_count(ob, body, tol=0.010):
    """Garment vertices deep inside the body (more than `tol` metres behind its nearest surface), measured on
    their own, independent of push_clear's filters. The fit gate requires 0. 1 cm: a shoe's sole legitimately
    sits up to ~8 mm into the sole of the foot (sneaker-high-v1, skin deleted at export); a garment that sank
    (an upper crushed into the foot) goes 25 mm and more."""
    dg = bpy.context.evaluated_depsgraph_get(); t = BVHTree.FromObject(body, dg)
    mw = ob.matrix_world; n = 0
    for v in ob.data.vertices:
        p = mw @ v.co; q, nrm, _, _ = t.find_nearest(p)
        if q is not None and (p - q).dot(nrm) < -tol: n += 1
    return n


def outward_faces(ob, body):
    """Per face of a garment: True where its normal points away from the body (the outside of the cloth),
    False for turned-in hems, facings and linings, which must never push an outer layer inward."""
    dg = bpy.context.evaluated_depsgraph_get(); bt = BVHTree.FromObject(body, dg)
    out = np.zeros(len(ob.data.polygons), bool)
    for p in ob.data.polygons:
        c = p.center; hit = bt.find_nearest(c, 0.5)
        out[p.index] = hit[0] is None or (c - hit[0]).dot(p.normal) >= 0
    return out


def push_clear(ob, obstacles, clear, iters=12, smooth=3, spread=0, compat=None, faces_ok=None):
    """Push the garment's vertices out of each obstacle mesh until they sit `clear` metres outside it
    (outside = along the obstacle's surface normal). With `spread` > 0 the push is first spread over the
    garment (unpinned smoothing), so an outer layer moves out as a broad panel and bridges a bump rather
    than growing a dome over it; the last passes fix what is left locally. Returns how many vertices
    were still inside or closer than half the clearance afterwards."""
    dg = bpy.context.evaluated_depsgraph_get()
    trees = [BVHTree.FromObject(o, dg) for o in obstacles]
    P = mesh_arrays(ob); E = edges(ob); n = len(P)
    # Outward vertex normals of the garment itself: ignore obstacle faces facing away from the garment
    # (e.g. turned-in sleeve/waist hem bands or inner solidified walls of a lower garment, which
    # otherwise launch shoulder/hip shark-fin spikes on heavy male and older female bodies).
    mw3 = np.array(ob.matrix_world)[:3, :3]
    G_nrm = np.array([v.normal[:] for v in ob.data.vertices], np.float64) @ mw3.T
    G_nrm /= np.maximum(np.linalg.norm(G_nrm, axis=1, keepdims=True), 1e-9)
    def deficit(P):
        D = np.zeros_like(P); worst = np.zeros(n)
        for ti, t in enumerate(trees):
            Wf = compat[1][ti] if compat else None
            for i, p in enumerate(P):
                hit = t.find_nearest(Vector(p), 0.08)
                if hit[0] is None: continue
                if Wf is not None and float(compat[0][i] @ Wf[hit[2]]) < 0.15: continue
                if faces_ok is not None and faces_ok[ti] is not None and not faces_ok[ti][hit[2]]: continue
                q, nrm = np.array(hit[0]), np.array(hit[1])
                # Lower garments only (faces_ok is set), never the body: skipping a body hit lets the garment sink
                # into the skin unseen (tested 2026-12-09: 241 shoe vertices inside a heavy male's foot).
                if faces_ok is not None and float(G_nrm[i] @ nrm) < 0.35: continue
                need = clear - (p - q) @ nrm                          # signed distance along the normal
                # Ignore bogus opposite-facing inner-wall hits (a turned-in collar or sleeve hem of a lower layer); again
                # lower garments only.
                if faces_ok is not None and need > 0.045: continue
                if need > worst[i]: worst[i] = need; D[i] = nrm * need
        return D, worst
    for it in range(iters):
        D, worst = deficit(P)
        need = worst > 1e-4
        if not need.any(): break
        if spread and it < iters - 2:
            # spread the push as a smooth field, then scale it up smoothly where it falls short
            Ds = smooth_field(D, E, n, spread, 0.5)
            proj = (Ds * D).sum(1) / np.maximum(np.linalg.norm(D, axis=1), 1e-9)
            r = np.ones(n); r[need] = np.maximum(1.0, worst[need] / np.maximum(proj[need], 1e-5))
            r = np.minimum(r, 3.0)
            for _ in range(max(1, spread // 4)):                      # dilate the shortfall
                rr = r.copy(); np.maximum.at(rr, E[:, 0], r[E[:, 1]]); np.maximum.at(rr, E[:, 1], r[E[:, 0]]); r = rr
            r = smooth_field(r[:, None], E, n, spread, 0.5)[:, 0]
            step = Ds * r[:, None]; mag = np.linalg.norm(step, axis=1, keepdims=True)
            P = P + step * np.minimum(1.0, 0.02 / np.maximum(mag, 1e-9))     # at most 2 cm per pass
        else:
            step = smooth_field(D, E, n, smooth, 0.5, pin=need) * 1.05
            mag = np.linalg.norm(step, axis=1, keepdims=True)
            P = P + step * np.minimum(1.0, 0.015 / np.maximum(mag, 1e-9))    # cap local pass to prevent needle spikes
    _, worst = deficit(P)
    ob.data.vertices.foreach_set("co", P.ravel()); ob.data.update()
    return int((worst > clear * 0.5).sum())


def too_close(ob, obstacles, clear, frac=0.5):
    """Indices of garment vertices closer than frac*clear to (or inside) any obstacle, in the current
    evaluated pose. The sign comes from the obstacle's face normal at the nearest point."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg); P = np.array([v.co[:] for v in ev.to_mesh().vertices]); ev.to_mesh_clear()
    P = P @ np.array(ob.matrix_world)[:3, :3].T + np.array(ob.matrix_world)[:3, 3]
    bad = set()
    for o in obstacles:
        t = BVHTree.FromObject(o, dg)
        for i, p in enumerate(P):
            hit = t.find_nearest(Vector(p), clear * 2)
            if hit[0] is not None and (Vector(p) - hit[0]).dot(hit[1]) < clear * frac: bad.add(i)
    return np.array(sorted(bad), np.int64)


def hem_follow_foot(ob, rig, rise=0.05, share=0.4):
    """Trouser hems that stack over a shoe: the bottom `rise` metres above the ankle blend up to `share`
    of their weight onto the foot of their side, so a flexing shoe stays under the hem."""
    B = {b.name: b for b in rig.data.bones}
    for side in ("l", "r"):
        foot = B.get(f"foot_{side}")
        if foot is None: continue
        za = foot.head_local.z; gf = ob.vertex_groups.get(f"foot_{side}") or ob.vertex_groups.new(name=f"foot_{side}")
        sg = 1 if side == "l" else -1
        for v in ob.data.vertices:
            if v.co.x * sg <= 0 or v.co.z > za + rise: continue
            f = share * min(1.0, (za + rise - v.co.z) / rise)
            for e in v.groups: e.weight *= (1 - f)
            gf.add([v.index], f, "ADD")


def hide_covered(ob, cover, body, reach=0.06, margin=0.025, front_y=None, keep_band=0.0):
    """Delete the vertices of `ob` (a chain) that an outer layer `cover` hides: a ray from the vertex, away from
    the body's nearest surface, meets `cover` within `reach` metres. Those parts are never seen (the back of a
    chain under a jacket collar), but in motion their weights differ from the collar's, so they poke through it
    (Justice, 2026-12-10: up to 39 mm). Returns the number deleted."""
    import bmesh
    dg = bpy.context.evaluated_depsgraph_get()
    tb = BVHTree.FromObject(body, dg); tc = BVHTree.FromObject(cover, dg)
    mw = ob.matrix_world; gone = []
    for v in ob.data.vertices:
        p = mw @ v.co
        # Only behind `front_y` (Blender -Y is forward): the part that runs round the back of the neck. A chain
        # hanging down the chest shows between an open jacket's fronts and is never cut (Justice's first try
        # cut the whole chain, the fronts being within reach of it).
        if front_y is not None and p.y < (front_y(p.z) if callable(front_y) else front_y): continue
        q, nrm, _, _ = tb.find_nearest(p)
        if q is None: continue
        d = (p - q)
        d = d.normalized() if d.length > 1e-6 else nrm
        hit, *_ = tc.ray_cast(p, d, reach)
        if hit is not None: gone.append(v.index)
    if not gone: return 0
    # Pull the cut ends back under the cover: a vertex within `margin` of a hidden one goes too, else the end
    # links at the collar's edge still swing out past it (7 verts, 39 mm on Justice before this).
    pts = np.array([tuple(mw @ v.co) for v in ob.data.vertices])
    if margin > 0:
        near = cKDTree(pts[gone]).query(pts, distance_upper_bound=margin)[0]
        gone = [int(i) for i in np.nonzero(np.isfinite(near))[0]]
    if keep_band > 0:
        # Or the other way: keep a band under the cover's edge (underwear tucked into trousers), so the cut
        # never shows as a gap in motion.
        shown = np.setdiff1d(np.arange(len(pts)), gone)
        if len(shown):
            near = cKDTree(pts[shown]).query(pts[gone], distance_upper_bound=keep_band)[0]
            gone = [g for g, d in zip(gone, near) if not np.isfinite(d)]
            # Kept pieces with no visible vertex (a scrap of boxers left round the crotch) are covered islands:
            # they poke through baggy trousers 4 cm deep (Quanny). Drop them too.
            seen = set(shown.tolist()); dead = set(gone)
            adj = [[] for _ in range(len(pts))]
            for e in ob.data.edges:
                a, b = e.vertices; adj[a].append(b); adj[b].append(a)
            visited = set()
            for start in range(len(pts)):
                if start in dead or start in visited: continue
                comp, stack = [], [start]; visited.add(start)
                while stack:
                    v = stack.pop(); comp.append(v)
                    for w in adj[v]:
                        if w not in dead and w not in visited: visited.add(w); stack.append(w)
                if not any(v in seen for v in comp): gone.extend(comp)
        if not gone: return 0
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in gone], context="VERTS")
    bm.to_mesh(ob.data); bm.free(); ob.data.update()
    return len(gone)
