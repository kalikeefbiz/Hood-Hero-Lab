"""Static city meshes. Y up, metres. Primitives are grouped by material per block."""

import json
import struct
import subprocess
import tempfile
from array import array
from collections import defaultdict
from contextlib import contextmanager
from functools import lru_cache
from math import cos, pi, sin, sqrt
from pathlib import Path
from zlib import crc32

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "public/assets"
TILES = {
    "Mural": ("north_memorial", "brick_normal", None, 1),
    "North": ("north_signs", None, "north_signs", 1),
    "Road": ("asphalt_albedo", "asphalt_normal", None, 4),
    "Paving": ("sidewalk_albedo", "sidewalk_normal", None, 3),
    "Stone": ("concrete_albedo", "concrete_normal", None, 3),
    "Brick": ("south_brick_albedo", "south_brick_normal", None, 3.5),
    "Lawn": ("yard_albedo", None, None, 4),
    "Shutter": ("south_rollup", None, None, 3),
    "Glass": ("civic_windows", None, "civic_lights", 1),
    "Lettering": ("civic_signs", None, None, 1),
    "Leaves": ("civic_leaves", None, None, 1),
    "Fronts": ("vesper_fronts", None, "vesper_fronts_lit", 1),
    "Places": ("vesper_places", None, "vesper_places_lit", 1),
    "Grass": ("park_grass", None, None, 4),
    "Pavers": ("park_pavers", None, None, 2.4),
    "Terracotta": ("plaza_tiles", None, None, 2.4),
}
WHITE = "ffffff"
# The light in each home. windows.ts tints a window's glow with this too, and the alpha says whether anyone is in.
LIGHTS = ["ffffff", "ffeccd", "fff6e4", "ffe0cc", "e4ecff", "e2d3b8", "cfc5b8", "fff0d8"]
LIT = 0.5


@lru_cache(None)
def rgb(col):
    return tuple(round((v / 255) ** 2.2 * 255) for v in bytes.fromhex(col))


class Block:
    def __init__(self, name, x, z):
        self.name, self.x, self.z = name, x, z
        self.frame = (0, 0, 1, 0)
        self.walls = []
        self.lamps = []
        self.surfaces = []
        self.trees = []
        self.parts = defaultdict(lambda: (array("f"), array("f"), array("f"), bytearray(), array("I")))

    def transform(self, x, z):
        a, b, c, s = self.frame
        return a + c * x + s * z, b + c * z - s * x

    @contextmanager
    def local(self, x, z, turn=0):
        old = self.frame
        _, _, a, b = old
        c, s = cos(turn), sin(turn)
        self.frame = (*self.transform(x, z), a * c - b * s, a * s + b * c)
        try:
            yield
        finally:
            self.frame = old

    def bounds(self, x, z, w, d):
        a, b = self.transform(x - w / 2, z - d / 2)
        c, e = self.transform(x + w / 2, z + d / 2)
        return dict(
            x0=round(min(a, c), 4), x1=round(max(a, c), 4), z0=round(min(b, e), 4), z1=round(max(b, e), 4)
        )

    def solid(self, label, x, z, w, d, top=None):
        rect = dict(id=f"{self.name}-{label}-{len(self.walls)}", **self.bounds(x, z, w, d))
        if top is None:
            top = {
                "bollard": 0.94,
                "bin": 0.98,
                "bench": 0.94,
                "rack": 1.38,
                "pallets": 0.54,
                "hydrant": 0.91,
                "railing": 8,
                "fence": 3.2,
                "lamp": 6.24,
                "tree": 6.5,
            }.get(label)
        if top is not None:
            rect["top"] = round(top, 3)
        self.walls.append(rect)

    def light(self, x, y, z):
        a, b = self.transform(x, z)
        self.lamps.append([round(a, 3), y, round(b, 3)])

    def plant(self, height, seed):
        """A tree for src/strip/trees.ts to put here: where, how tall, and a number to tell it from the next one."""
        X, Z = self.transform(0, 0)
        self.trees.append([round(X - self.x, 2), round(Z - self.z, 2), round(height, 2), seed])

    def level(self, x, z, w, d, y):
        self.surfaces.append(dict(**self.bounds(x, z, w, d), y=round(y, 4)))

    def face(self, points, col=WHITE, mat="Metal", uv=None, shade=1):
        p, n, t, colors, idx = self.parts[mat]
        i = len(p) // 3
        a, b, c = points[:3]
        u, v, w = [j - k for j, k in zip(b, a)]
        r, s, h = [j - k for j, k in zip(c, a)]
        nx, ny, nz = v * h - w * s, w * r - u * h, u * s - v * r
        length = sqrt(nx * nx + ny * ny + nz * nz)
        if length < 1e-8:
            return
        # Keep glazing and foliage continuous across the switch. At range, draw the rest
        # of the opaque silhouette in one batch. Drop sub-metre trim and fine ironwork.
        if (
            mat not in ("Far", "Glass", "Leaves", "Wire", "Bulb", "Neon", "Mural", "North", "Lettering", "Fronts", "Places")
            and length >= 0.72
        ):
            tint = {
                "Brick": (0.52, 0.32, 0.25),
                "Stone": (0.61, 0.57, 0.51),
                "Road": (0.12, 0.13, 0.14),
                "Paving": (0.51, 0.48, 0.45),
                "Lawn": (0.25, 0.28, 0.13),
                "Grass": (0.2, 0.24, 0.08),
                "Pavers": (0.2, 0.16, 0.14),
                "Terracotta": (0.37, 0.14, 0.08),
                "Shutter": (0.43, 0.41, 0.37),
            }.get(mat)
            distant = col
            if tint:
                distant = bytes(round(v * t ** (1 / 2.2)) for v, t in zip(bytes.fromhex(col), tint)).hex()
            self.face(points, distant, "Far", shade=shade)
        _, _, co, si = self.frame
        normal = ((nx * co + nz * si) / length, ny / length, (nz * co - nx * si) / length)
        alpha = 255
        if mat == "Glass":
            # Two windows with the same picture should not look alike: half are flipped, and each has its own light.
            X, Z = self.transform(a[0], a[2])
            pick = crc32(f"{X:.1f} {a[1]:.1f} {Z:.1f}".encode())
            pane = uv
            uv = pane.cut(sqrt(u * u + v * v + w * w), sqrt(sum((j - k) ** 2 for j, k in zip(points[-1], a))), pick)
            if pick & 1:
                uv = (uv[2], uv[1], uv[0], uv[3])
            if not pane.always_lit:
                alpha = 255 if (pick >> 12) % 100 < LIT * 100 else 0
            if col == WHITE:
                col = LIGHTS[(pick >> 4) % (3 if pane.always_lit else len(LIGHTS))]
        if uv is None:
            scale = TILES.get(mat, (0, 0, 0, 1))[3]
            uv = (
                0,
                0,
                sqrt(u * u + v * v + w * w) / scale,
                sqrt(sum((j - k) ** 2 for j, k in zip(points[-1], a))) / scale,
            )
        l, top, right, bottom = uv
        color = rgb(col)
        for k, (x, y, z) in enumerate(points):
            X, Z = self.transform(x, z)
            p.extend((X - self.x, y, Z - self.z))
            n.extend(normal)
            t.extend(((l, right, right, l)[k], (bottom, bottom, top, top)[k]))
            factor = shade[k] if isinstance(shade, tuple) else shade
            colors.extend(round(val * factor) for val in color)
            colors.append(alpha)
        idx.extend((i, i + 1, i + 2))
        if len(points) == 4:
            idx.extend((i, i + 2, i + 3))

    def panel(self, x, y, z, w, h, col=WHITE, mat="Metal", uv=None, shade=1):
        a, b = x - w / 2, x + w / 2
        self.face([(a, y, z), (b, y, z), (b, y + h, z), (a, y + h, z)], col, mat, uv, shade)

    def ground(self, x, y, z, w, d, col=WHITE, mat="Paving", uv=None, shade=1):
        a, b = x - w / 2, x + w / 2
        l, r = z - d / 2, z + d / 2
        self.face([(a, y, r), (b, y, r), (b, y, l), (a, y, l)], col, mat, uv, shade)

    def box(self, x, y, z, w, h, d, col, mat="Metal", solid=None, base=0.78, cap=True):
        if solid:
            top = {
                "el-pier": 5.86,
                "bend": 5.86,
                "building": 70,
                "flag": 10,
                "signal": 6.2,
                "plinth": 5.41,
                "tribute": 1.13,
                "column": 11,
                "station-sign": 3.27,
            }.get(solid, y + h)
            self.solid(solid, x, z, w, d, top)
        a, b = x - w / 2, x + w / 2
        l, r = z - d / 2, z + d / 2
        e = y + h
        for X, Z, U, V in [(a, r, b, r), (b, r, b, l), (b, l, a, l), (a, l, a, r)]:
            self.face([(X, y, Z), (U, y, V), (U, e, V), (X, e, Z)], col, mat, shade=(base, base, 1, 1))
        if cap:
            self.ground(x, e, z, w, d, col, mat)
        if y > 0.01:
            self.ground(x, y, z, -w, d, col, mat, shade=0.57)

    def beam(self, a, b, r, col, mat="Metal", sides=6, end=None):
        # Parallel rings in the plane perpendicular to the beam.
        x, y, z = [j - k for j, k in zip(b, a)]
        L = sqrt(x * x + y * y + z * z)
        if not L:
            return
        q = sqrt(x * x + z * z)
        u, v, w = (z / q, 0, -x / q) if q else (1, 0, 0)
        t = ((y * w - z * v) / L, (z * u - x * w) / L, (x * v - y * u) / L)

        def ring(o, r):
            return [
                tuple(
                    k + r * (cos(i * 2 * pi / sides) * m + sin(i * 2 * pi / sides) * n)
                    for k, m, n in zip(o, (u, v, w), t)
                )
                for i in range(sides)
            ]

        A, B = ring(a, r), ring(b, end if end is not None else r)
        for i in range(sides):
            self.face([A[i - 1], A[i], B[i], B[i - 1]], col, mat, shade=(0.76, 0.76, 1, 1))
            if sides > 5:
                self.face([b, B[i - 1], B[i]], col, mat)

    def save(self, folder):
        target = ASSETS / folder / (self.name + ".glb")
        target.parent.mkdir(exist_ok=True, parents=True)
        blob = bytearray()
        views, acc, mats, prims = [], [], [], []

        def accessor(data, typ, ct, dim):
            while len(blob) % 4:
                blob.append(0)
            offset = len(blob)
            blob.extend(bytes(data))
            views.append(dict(buffer=0, byteOffset=offset, byteLength=len(blob) - offset))
            d = dict(bufferView=len(views) - 1, componentType=ct, type=typ, count=len(data) // dim)
            if ct == 5121:
                d["normalized"] = True
            if typ == "VEC3":
                d.update(min=[min(data[i::3]) for i in range(3)], max=[max(data[i::3]) for i in range(3)])
            acc.append(d)
            return len(acc) - 1

        for name, (p, n, t, c, i) in self.parts.items():
            if not i:
                continue
            spec = dict(
                name="SC_" + {"Road": "Asphalt", "Paving": "Sidewalk", "Lawn": "Yard"}.get(name, name),
                pbrMetallicRoughness=dict(
                    metallicFactor=0.24 if name in ("Metal", "Glass") else 0,
                    roughnessFactor={"Glass": 0.21, "Road": 0.76, "Metal": 0.56}.get(name, 0.87),
                ),
            )
            attr = dict(
                POSITION=accessor(p, "VEC3", 5126, 3),
                NORMAL=accessor(n, "VEC3", 5126, 3),
                COLOR_0=accessor(c, "VEC4", 5121, 4),
            )
            if name in TILES:
                albedo, normal, light, _ = TILES[name]
                shared = {"map": albedo}
                if normal:
                    shared.update(normalMap=normal, normalScale=0.6)
                if light:
                    shared.update(emissiveMap=light)
                    spec.update(emissiveFactor=[1, 1, 1])
                spec.update(extras=dict(shared=shared))
                attr["TEXCOORD_0"] = accessor(t, "VEC2", 5126, 2)
            if name == "North":
                spec.update(emissiveFactor=[0.2, 0.17, 0.14])
            if name == "Bulb":
                spec.update(emissiveFactor=[1, 0.58, 0.21])
            if name == "Neon":
                spec.update(emissiveFactor=[0.85, 0.06, 0.03])
            if name == "Leaves":
                spec.update(alphaMode="MASK", doubleSided=True)
            prims.append(dict(attributes=attr, indices=accessor(i, "SCALAR", 5125, 1), material=len(mats)))
            mats.append(spec)
        if self.trees:  # gltfpack keeps what a material carries, and drops a node's
            mats[0].setdefault("extras", {})["trees"] = self.trees
        gltf = dict(
            asset={"version": "2.0"},
            scene=0,
            scenes=[dict(nodes=[0])],
            nodes=[dict(name=self.name, mesh=0)],
            meshes=[dict(primitives=prims)],
            materials=mats,
            accessors=acc,
            bufferViews=views,
            buffers=[dict(byteLength=len(blob))],
        )
        raw = json.dumps(gltf).encode()
        raw += b" " * (-len(raw) % 4)
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "source.glb"
            src.write_bytes(
                struct.pack("<4s4I", b"glTF", 2, 28 + len(raw) + len(blob), len(raw), 0x4E4F534A)
                + raw
                + struct.pack("<2I", len(blob), 0x004E4942)
                + blob
            )
            subprocess.run(
                ["gltfpack", "-i", str(src), "-o", str(target), "-c", "-ke", "-km", "-kv", "-vp", "16", "-vtf"],
                check=True,
            )
        return dict(
            name=self.name,
            z=self.z,
            assets=[dict(file=f"assets/{folder}/{target.name}", x=self.x, z=self.z)],
            walls=self.walls,
            lamps=self.lamps,
            surfaces=self.surfaces,
        )
