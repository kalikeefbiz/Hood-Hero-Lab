"""Clothing v2: pattern UVs and per-texel surface painting (see garment_lib for the stages).

- `pattern_uvs(obj, panel_of_face)`: cuts the mesh into panels (a panel id per face), unwraps each flat,
  turns every island so the fabric's grain (3D up, or a given direction) runs along +V, and packs them.
- `raster(obj, res, attrs)`: a software rasteriser over the UV layout. Per texel it returns the 3D rest
  position, normal, panel id, any per-vertex scalar attributes, the coverage mask and metres per texel.
  Detail is then painted in numpy from real 3D positions, so pockets and seams land exactly on the body.
- `height_to_normal`: bump-to-normal in UV space (OpenGL convention, +V up), scaled by metres per texel.
- `save_maps`: pads every map past the island edges (no dark seams from mip-mapping) and writes PNGs.
- `voronoi_crackle`, `value_noise`: the procedural patterns (the marbled wash, mottling)."""
import bpy, bmesh, math, numpy as np
from PIL import Image
from scipy import ndimage


def pattern_uvs(obj, panel, up=(0.0, 0.0, 1.0), margin=0.006):
    me = obj.data
    if not me.uv_layers: me.uv_layers.new(name="UVMap")
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    for e in bm.edges:
        fs = e.link_faces
        e.seam = bool(len(fs) == 2 and panel[fs[0].index] != panel[fs[1].index])
    bm.to_mesh(me); bm.free()
    for o in bpy.context.scene.objects: o.select_set(False)
    bpy.context.view_layer.objects.active = obj; obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="CONFORMAL", margin=0.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    # grain: rotate each panel so `up` (3D) maps to +V
    uv = me.uv_layers.active.data; up = np.array(up)
    UV = np.array([d.uv[:] for d in uv]); P = np.array([v.co[:] for v in me.vertices])
    loop_v = np.array([l.vertex_index for l in me.loops]); loop_f = np.zeros(len(me.loops), int)
    for f in me.polygons: loop_f[f.loop_start:f.loop_start + f.loop_total] = f.index
    for pid in np.unique(panel):
        fl = [f for f in me.polygons if panel[f.index] == pid]
        A = []; b = []
        for f in fl:
            ls = list(range(f.loop_start, f.loop_start + f.loop_total))
            for i in range(len(ls)):
                l0, l1 = ls[i], ls[(i + 1) % len(ls)]
                A.append(UV[l1] - UV[l0]); b.append((P[loop_v[l1]] - P[loop_v[l0]]) @ up)
        g, *_ = np.linalg.lstsq(np.array(A), np.array(b), rcond=None)      # d(up)/d(u,v)
        ang = math.atan2(g[0], g[1])                                         # rotate g onto +v
        c, s = math.cos(ang), math.sin(ang); Rm = np.array([[c, -s], [s, c]])
        ls_all = np.concatenate([np.arange(f.loop_start, f.loop_start + f.loop_total) for f in fl])
        ctr = UV[ls_all].mean(0); UV[ls_all] = (UV[ls_all] - ctr) @ Rm.T + ctr
    me.uv_layers.active.data.foreach_set("uv", UV.astype(np.float32).ravel())
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=False, margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")


def raster(obj, res, vattrs=None, panel=None):
    """Per-texel 3D position (P), normal (N), panel id, attributes; mask; metres per texel per island."""
    me = obj.data; me.calc_loop_triangles()
    UV = np.array([d.uv[:] for d in me.uv_layers.active.data]) * res
    PV = np.array([v.co[:] for v in me.vertices]); NV = np.array([v.normal[:] for v in me.vertices])
    out = {"P": np.zeros((res, res, 3), np.float32), "N": np.zeros((res, res, 3), np.float32),
           "panel": np.full((res, res), -1, np.int32), "mask": np.zeros((res, res), bool)}
    for k in (vattrs or {}): out[k] = np.zeros((res, res), np.float32)
    for t in me.loop_triangles:
        l = t.loops; vi = t.vertices; uv = UV[list(l)]
        x0, y0 = np.floor(uv.min(0)).astype(int); x1, y1 = np.ceil(uv.max(0)).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, res - 1), min(y1, res - 1)
        if x1 < x0 or y1 < y0: continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        a, b, c = uv; v0 = b - a; v1 = c - a; den = v0[0] * v1[1] - v1[0] * v0[1]
        if abs(den) < 1e-12: continue
        px = xs - a[0]; py = ys - a[1]
        w1 = (px * v1[1] - v1[0] * py) / den; w2 = (v0[0] * py - px * v0[1]) / den; w0 = 1 - w1 - w2
        inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not inside.any(): continue
        Y = ys[inside].astype(int); X = xs[inside].astype(int); W = np.c_[w0[inside], w1[inside], w2[inside]]
        out["P"][Y, X] = W @ PV[list(vi)]; out["N"][Y, X] = W @ NV[list(vi)]; out["mask"][Y, X] = True
        if panel is not None: out["panel"][Y, X] = panel[t.polygon_index]
        for k, arr in (vattrs or {}).items(): out[k][Y, X] = W @ np.asarray(arr)[list(vi)]
    # metres per texel, per island: 3D area / UV area
    mpp = np.zeros((res, res), np.float32)
    if panel is not None:
        areas3 = {}; areasuv = {}
        for f in me.polygons:
            pid = panel[f.index]; areas3[pid] = areas3.get(pid, 0) + f.area
            ls = range(f.loop_start, f.loop_start + f.loop_total); u = UV[list(ls)]
            areasuv[pid] = areasuv.get(pid, 0) + 0.5 * abs(np.dot(u[:, 0], np.roll(u[:, 1], 1)) - np.dot(u[:, 1], np.roll(u[:, 0], 1)))
        for pid in areas3: mpp[out["panel"] == pid] = math.sqrt(areas3[pid] / max(areasuv[pid], 1e-9))
    out["mpp"] = mpp
    return out


def height_to_normal(H, mpp, mask, strength=1.0):
    """Tangent-space normal (+U right, +V up; array rows are +V) from a height field in metres."""
    m = np.where(mask, mpp, np.median(mpp[mask]))
    gx = np.zeros_like(H); gy = np.zeros_like(H)
    gx[:, 1:-1] = (H[:, 2:] - H[:, :-2]) / (2 * m[:, 1:-1]); gy[1:-1] = (H[2:] - H[:-2]) / (2 * m[1:-1])
    edge = ~ndimage.binary_erosion(mask, iterations=1)                   # no slopes across island borders
    gx[edge] = 0; gy[edge] = 0
    n = np.dstack([-gx * strength, -gy * strength, np.ones_like(H)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n


def pad(img, mask):
    _, idx = ndimage.distance_transform_edt(~mask, return_indices=True)
    return img[idx[0], idx[1]]


def save_png(path, img, mask=None):
    """img: rows are +V (v = 0 first), values 0..1; written top row first (v = 1)."""
    if mask is not None: img = pad(img, mask)
    a = np.clip(img, 0, 1)
    Image.fromarray(np.flipud((a * 255 + 0.5).astype(np.uint8))).save(path)


def value_noise(P, scale, seed=0, octaves=3):
    """Smooth 3D value noise at the given positions (metres), 0..1."""
    rng = np.random.default_rng(seed); tot = np.zeros(P.shape[:-1], np.float32); amp = 1.0; norm = 0.0
    for o in range(octaves):
        s = scale / (2 ** o); G = rng.random((37, 37, 37)).astype(np.float32)
        q = P / s; i0 = np.floor(q).astype(np.int64); f = q - i0; f = f * f * (3 - 2 * f)
        acc = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    g = G[(i0[..., 0] + dx) % 37, (i0[..., 1] + dy) % 37, (i0[..., 2] + dz) % 37]
                    w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                    acc = acc + g * w
        tot += amp * acc; norm += amp; amp *= 0.5
    return tot / norm


def voronoi_crackle(P, cell, seed=0):
    """Distance between the nearest and second-nearest feature points (metres): small on cell borders,
    which gives the marbled crackle of a stone/acid wash."""
    rng = np.random.default_rng(seed); J = rng.random((29, 29, 29, 3)).astype(np.float32)
    q = P / cell; i0 = np.floor(q).astype(np.int64)
    f1 = np.full(P.shape[:-1], 9.0, np.float32); f2 = np.full(P.shape[:-1], 9.0, np.float32)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = i0 + np.array([dx, dy, dz]); jp = J[c[..., 0] % 29, c[..., 1] % 29, c[..., 2] % 29]
                d = np.linalg.norm(q - (c + jp), axis=-1)
                f2 = np.where(d < f1, f1, np.minimum(f2, d)); f1 = np.minimum(f1, d)
    return (f2 - f1) * cell


def set_uvs(obj, loop_uv_m, panel, margin=0.012):
    """Explicit pattern UVs: loop_uv_m is each loop's (u, v) in metres within its face's panel (v = grain).
    Panels are shelf-packed at one uniform scale (equal texel density everywhere), tallest first."""
    me = obj.data
    if not me.uv_layers: me.uv_layers.new(name="UVMap")
    loop_f = np.zeros(len(me.loops), int)
    for f in me.polygons: loop_f[f.loop_start:f.loop_start + f.loop_total] = f.index
    lp = panel[loop_f]; UV = np.asarray(loop_uv_m, float).copy()
    ids = list(np.unique(panel)); box = {}
    for p in ids:
        m = lp == p; lo = UV[m].min(0); UV[m] -= lo; box[p] = UV[m].max(0)
    order = sorted(ids, key=lambda p: -box[p][1])
    def layout(width):
        x = y = rowh = 0.0; pos = {}
        for p in order:
            w, h = box[p]
            if x > 0 and x + w > width: x = 0.0; y += rowh + margin; rowh = 0.0
            pos[p] = (x, y); x += w + margin; rowh = max(rowh, h)
        return pos, max(pos[p][0] + box[p][0] for p in ids), y + rowh
    best = None
    for width in np.linspace(max(b[0] for b in box.values()), sum(b[0] for b in box.values()) + margin * len(ids), 40):
        pos, W_, H_ = layout(width); s = max(W_, H_)
        if best is None or s < best[0]: best = (s, pos)
    s, pos = best
    for p in ids:
        m = lp == p; UV[m] = (UV[m] + np.array(pos[p]) + margin / 2) / (s + margin)
    me.uv_layers.active.data.foreach_set("uv", UV.astype(np.float32).ravel())
    return 1.0 / (s + margin)          # UV units per metre
