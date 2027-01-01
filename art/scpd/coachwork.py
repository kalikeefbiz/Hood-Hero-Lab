"""Patch and sweep tools for the 214 assembly. Dimensions use the side elevation
of master.png (115 px/m); y runs down the sheet, z across the axle."""

from collections import defaultdict
from math import pi, sin, cos, sqrt
from pathlib import Path
from io import BytesIO
import struct
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "public/assets/models"
parts = defaultdict(list)
materials = {}
textures = []
part = "Frame"
# Common mounting points used by the runtime and the exploded assembly.
socket = (355, 59, 0)
axles = (162, 515)
radius = 52.12
accessory = "Exterior emergency lights"


def metric(point):
    return (np.asarray(point) - [340, 278, 0]) * [1 / 115, -1 / 115, 1 / 115]


def module(name):
    global part
    part = name


def texture(image, fmt="JPEG"):
    stream = BytesIO()
    image.save(stream, fmt, quality=92)
    textures.append((stream.getvalue(), "image/" + fmt.lower()))
    return len(textures) - 1


def material(name, rgb, metal=0, rough=0.5, tex=None, glow=None, alpha=1, mask=False):
    color = [(c / 255) ** 2.2 for c in bytes.fromhex(rgb)]
    pbr = dict(baseColorFactor=color + [alpha], metallicFactor=metal, roughnessFactor=rough)
    if tex is not None:
        pbr["baseColorTexture"] = dict(index=tex)
    spec = dict(name=name, doubleSided=True, pbrMetallicRoughness=pbr)
    if glow:
        spec["emissiveFactor"] = glow
        if tex is not None:
            spec["emissiveTexture"] = dict(index=tex)
    if mask:
        spec.update(alphaMode="MASK", alphaCutoff=0.41)
    if alpha < 1:
        spec.update(alphaMode="BLEND")
    materials[name] = spec
    return name


atlas = texture(Image.open(HERE / "surfaces.png").convert("RGB"))
olive = material("Satin olive", "ffffee", 0.31, 0.355, atlas)
trim = material("Moulded polymer", "b8b9bd", 0.09, 0.52, atlas)
seat = material("Perforated upholstery", "87878e", 0, 0.84, atlas)
tread = material("Tread", "a8a8ab", 0, 0.83, atlas)
black = material("Black steel", "212327", 0.62, 0.30)
gap = material("Seal", "0e1013", 0.02, 0.84)
rubber = material("Sidewall", "1f1f21", 0, 0.77)
alloy = material("Brushed metal", "b7babd", 0.76, 0.24)
chrome = material("Brightwork", "eaedef", 0.72, 0.16)
glazing = material("Smoked glass", "162738", 0.28, 0.10, alpha=0.66)
lens = material("Clear lens", "b1d3e1", 0.33, 0.09, alpha=0.18)
red = material("Stop lens", "b7070d", 0.16, 0.22, glow=[0.22, 0.001, 0.002])
amber = material("Reflector", "ff9310", 0.18, 0.23, glow=[0.35, 0.08, 0.002])
white = material("Running light", "e7f3ff", 0.12, 0.22, glow=[0.74, 0.83, 1])
gold = material("Reflective tape", "ffc950", 0.29, 0.26, glow=[0.21, 0.102, 0.015])
led = [material("SCPDRed", "580409", 0.17, 0.19), material("SCPDBlue", "042681", 0.17, 0.19)]
blue = material("Projector glass", "334360", 0.43, 0.10)


def steps(count):
    return [i / count for i in range(count + 1)]


def lerp(a, b, t):
    return a + (b - a) * t


def curve(t, *points):
    """Piecewise profile. Extra stations define the radii of pressed creases."""
    if t <= points[0][0]:
        return points[0][1]
    for (x, a), (y, b) in zip(points, points[1:]):
        if t <= y:
            return lerp(a, b, (t - x) / (y - x))
    return points[-1][1]


def mesh(mat, rows, uv=None, shade=None):
    m, n = len(rows), len(rows[0])
    p = np.asarray(rows, dtype=float).reshape(-1, 3)
    i = np.arange(m * n).reshape(m, n)[:-1, :-1].ravel()
    idx = np.stack((i, i + n, i + 1, i + 1, i + n, i + n + 1), axis=1).reshape(-1, 3)
    if uv is None:
        # Default planar coordinates. Curved skins and wheels supply local UVs.
        axes = np.argsort(np.ptp(p, axis=0))[-2:][::-1]
        uv = p[:, axes]
        uv = (uv - uv.min(0)) / np.maximum(np.ptp(uv, axis=0), 1)
    uv = np.asarray(uv, dtype=float).reshape(-1, 2)
    if mat in (olive, trim, tread, seat):
        uv = 0.482 * uv + [0.009 + 0.5 * (mat in (trim, seat)), 0.009 + 0.5 * (mat in (tread, seat))]
    lum = np.ones(len(p)) if shade is None else np.broadcast_to(np.asarray(shade), (m, n)).flatten()
    parts[part, mat].append((p, idx, uv, lum))


def patch(mat, us, vs, fn, uv=None, shade=None):
    mesh(
        mat,
        [[fn(u, v) for u in us] for v in vs],
        [[uv(u, v) for u in us] for v in vs] if uv else None,
        [[shade(u, v) for u in us] for v in vs] if shade else None,
    )


def tube(mat, path, r, segments=8, cap=True):
    """Parallel transport a round section along a bent centre line."""
    pts = np.array(path, float)
    axes = np.gradient(pts, axis=0)
    axes /= np.maximum(np.linalg.norm(axes, axis=1)[:, None], 1e-8)
    e = np.eye(3)[np.argmin(abs(axes[0]))]
    rings = []
    for pos, t in zip(pts, axes):
        e = e - t * (t @ e)
        e /= max(np.linalg.norm(e), 1e-8)
        f = np.cross(t, e)
        rings.append([pos + r * (e * cos(2 * pi * u) + f * sin(2 * pi * u)) for u in steps(segments)])
    if cap:
        rings = [[pts[0]] * (segments + 1)] + rings + [[pts[-1]] * (segments + 1)]
    mesh(mat, rings)


def rail(mat, a, b, r, n=8):
    tube(mat, [a, b], r, n)


def soft(mat, center, size, r=2, axis=1):
    """Rounded rectangular injection moulding, including rolled edge returns."""
    a, b, c = (axis + 1) % 3, (axis + 2) % 3, axis
    w, h, d = size[a] / 2, size[b] / 2, size[c] / 2
    r = min(r, w * 0.95, h * 0.95)
    z = min(d * 0.64, r * 0.6)
    rows = []
    for depth, k in [(-d, 0), (-d, 0.85), (-d + z, 1), (d - z, 1), (d, 0.85), (d, 0)]:
        row = []
        for j in range(4):
            segments = 1 if r <= 1 else 2 if r <= 2 else 3
            for i in range(segments + 1):
                t = (j + i / segments) * pi / 2
                xyz = list(center)
                xyz[a] += ((w - r) * (1 if j in (0, 3) else -1) + r * cos(t) * k) if k else 0
                xyz[b] += ((h - r) * (1 if j < 2 else -1) + r * sin(t) * k) if k else 0
                xyz[c] += depth
                row.append(xyz)
        rows.append(row + [row[0]])
    mesh(mat, rows)


def export(file, assembly=False, *, source=parts, paints=materials, pictures=textures):
    """Keep named service parts in the workshop GLB. Batch identical finishes
    for the phone, retaining the assembly manifest in the root node."""
    blobs = bytearray()
    doc = dict(
        asset=dict(version="2.0", generator="Stixx City motor pool"),
        scene=0,
        scenes=[dict(nodes=[0])],
        nodes=[dict(name="SCPD 214", children=[])],
        materials=list(paints.values()),
        meshes=[],
        bufferViews=[],
        accessors=[],
        textures=[],
        images=[],
    )

    def push(data, target=None):
        blobs.extend(bytes(-len(blobs) % 4))
        doc["bufferViews"].append(dict(buffer=0, byteOffset=len(blobs), byteLength=len(data)))
        if target:
            doc["bufferViews"][-1]["target"] = target
        blobs.extend(data)
        return len(doc["bufferViews"]) - 1

    def attr(arr, kind="VEC3", dtype="<f4", code=5126, normal=False):
        item = dict(
            bufferView=push(np.asarray(arr, dtype=dtype).tobytes(), 34963 if kind == "SCALAR" else 34962),
            count=len(arr),
            type=kind,
            componentType=code,
        )
        if normal:
            item["normalized"] = True
        if kind == "VEC3":
            item.update(min=arr.min(0).tolist(), max=arr.max(0).tolist())
        doc["accessors"].append(item)
        return len(doc["accessors"]) - 1

    for data, mime in pictures:
        doc["textures"].append(dict(source=len(doc["images"])))
        doc["images"].append(dict(bufferView=push(data), mimeType=mime))
    groups = defaultdict(list)
    for (label, mat), chunks in source.items():
        # Give wheels a proper axle pivot. Batch an entire axle by finish.
        if label == accessory or assembly:
            group = label
        elif " wheel " in label and "housing" not in label:
            group = label.split()[0] + " axle"
        else:
            group = mat
        groups[group, mat].extend(chunks)
    nodes = {}
    triangles = 0
    for (label, mat), chunks in groups.items():
        vertices, faces, uv, lum = zip(*chunks)
        offsets = np.cumsum([0] + [len(a) for a in vertices])
        idx = np.vstack([f + i for f, i in zip(faces, offsets)])
        p = metric(np.vstack(vertices))
        hub = None
        if " wheel " in label and "housing" not in label or label.endswith(" axle"):
            hub = metric((axles[0 if label.startswith("Front") else 1], 226, 0))
            p -= hub
        if label == accessory:
            p -= metric(socket)
        # Area-weighted smooth normals inside patches. Split at panel/sharp boundaries.
        a, b, c = p[idx].transpose(1, 0, 2)
        face = np.cross(b - a, c - a)
        valid = np.linalg.norm(face, axis=1) > 1e-11
        idx = idx[valid]
        face = face[valid]
        normals = np.zeros_like(p)
        for k in range(3):
            np.add.at(normals, idx[:, k], face)
        norms = np.linalg.norm(normals, axis=1)
        normals[norms < 1e-10] = [0, 1, 0]
        normals /= np.linalg.norm(normals, axis=1)[:, None]
        # Only weld coincident vertices if the finish, normal, AO and UV
        # agree. Keep panel edges sharp and the printed artwork in register.
        channels = [p, normals]
        textured = "baseColorTexture" in paints[mat]["pbrMetallicRoughness"]
        shaded = min(map(np.min, lum)) < 1
        if textured:
            channels.append(np.vstack(uv))
        if shaded:
            channels.append(np.hstack(lum)[:, None])
        packed = np.hstack(channels)[idx.ravel()]
        _, keep, remap = np.unique(packed.round(6), axis=0, return_index=True, return_inverse=True)
        data = packed[keep]
        idx = remap.reshape(-1, 3)
        p = data[:, :3]
        attrs = dict(POSITION=attr(p), NORMAL=attr(data[:, 3:6]))
        if textured:
            coords = data[:, 6:8]
            assert coords.min() >= -1e-7 and coords.max() <= 1.0000001, (label, coords.min(), coords.max())
            attrs["TEXCOORD_0"] = attr(np.round(coords * 65535), "VEC2", "<u2", 5123, True)
        if shaded:
            colors = np.repeat(np.round(np.clip(data[:, -1:], 0, 1) * 255), 4, 1)
            colors[:, 3] = 255
            attrs["COLOR_0"] = attr(colors, "VEC4", "u1", 5121, True)
        if label not in nodes:
            nodes[label] = len(doc["nodes"])
            obj = dict(name=label, mesh=len(doc["meshes"]))
            if hub is not None:
                obj.update(translation=hub.tolist(), extras=dict(tireRadius=radius / 115))
            if label == accessory:
                # The second scene is an optional part, so even a plain glTF
                # viewer loads a clean roof. No hidden mesh in the body bounds.
                doc["scenes"].append(dict(name="Roof kit", nodes=[nodes[label]]))
            else:
                doc["nodes"][0]["children"].append(nodes[label])
            doc["nodes"].append(obj)
            doc["meshes"].append(dict(name=label, primitives=[]))
        triangles += len(idx)
        index = (
            attr(idx.ravel(), "SCALAR", "<u2", 5123)
            if len(p) < 65536
            else attr(idx.ravel(), "SCALAR", "<u4", 5125)
        )
        doc["meshes"][nodes[label] - 1]["primitives"].append(
            dict(attributes=attrs, indices=index, material=list(paints).index(mat))
        )
    if len(doc["scenes"]) > 1:
        doc["nodes"][0]["children"].append(len(doc["nodes"]))
        doc["nodes"].append(dict(name="SCPD_RoofSocket", translation=metric(socket).tolist()))
        doc["nodes"][0]["extras"] = dict(modules=sorted(set(n for n, m in source)))
    blobs.extend(bytes(-len(blobs) % 4))
    doc["buffers"] = [dict(byteLength=len(blobs))]
    raw = json.dumps(doc, separators=(",", ":")).encode()
    raw += b" " * (-len(raw) % 4)
    file.write_bytes(
        struct.pack("<4s4I", b"glTF", 2, 28 + len(raw) + len(blobs), len(raw), 0x4E4F534A)
        + raw
        + struct.pack("<2I", len(blobs), 0x004E4942)
        + blobs
    )
    print(file, triangles, "triangles incl. kit,", len(groups), "primitives,", len(nodes), "mesh nodes")
