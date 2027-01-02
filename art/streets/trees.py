"""Grow the city's street trees: public/assets/trees.glb and their picture, tex/street_trees.ktx2.

    python3 art/streets/trees.py

One mesh each, trunk and leaves together, so a street's trees are one draw. src/strip/trees.ts plants them where the
blocks' builders (public_realm.tree) or the older street models say. To use other models, keep the file's mesh names.
Leaf normals point out of the crown, not off each card, which is what makes it shade as one soft volume.
"""

import json
import struct
import subprocess
import tempfile
from array import array
from math import cos, pi, sin
from pathlib import Path
from random import Random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
W, H = 1024, 512
SPRAY_A, SPRAY_B, BARK = (4, 4, 504, 504), (516, 4, 424, 504), (956, 0, 64, 512)


def picture():
    """Two sprays of leaves on their twigs, and a strip of bark."""
    k = 2
    im = Image.new("RGBA", (W * k, H * k), (58, 74, 32, 0))
    rng = Random(11)
    for x0, y0, w, h in (SPRAY_A, SPRAY_B):
        cell = Image.new("RGBA", (w * k, h * k), (58, 74, 32, 0))
        d = ImageDraw.Draw(cell)
        cx, cy = w * k / 2, h * k / 2
        leaves = []
        for twig in range(30):
            a = (twig + rng.uniform(-0.45, 0.45)) * 2 * pi / 30
            reach = rng.uniform(0.5, 0.93)
            ex, ey = cx + cos(a) * cx * reach, cy + sin(a) * cy * reach
            d.line((cx, cy, ex, ey), fill=(70, 52, 36, 255), width=5)
            for t in np.linspace(0.18, 1.06, 13):
                for side in (-1, 1):
                    b = a + side * rng.uniform(0.5, 1.2)
                    leaves.append((cx + (ex - cx) * t, cy + (ey - cy) * t, b, rng.uniform(34, 56)))
        rng.shuffle(leaves)
        for i, (x, y, b, L) in enumerate(leaves):
            depth = 0.55 + 0.6 * i / len(leaves)
            k2 = depth * rng.uniform(0.85, 1.15)
            col = tuple(round(v * k2) for v in (102, 118, 58))
            ux, uy, vx, vy = cos(b), sin(b), -sin(b), cos(b)
            at = lambda s, q: (x + ux * L * s + vx * L * q, y + uy * L * s + vy * L * q)
            d.polygon([at(0, 0), at(0.3, 0.24), at(0.62, 0.2), at(1, 0), at(0.62, -0.2), at(0.3, -0.24)], fill=(*col, 255))
            d.polygon([at(0, 0), at(0.3, 0.24), at(0.62, 0.2), at(1, 0)], fill=(*(round(v * 1.16) for v in col), 255))
            d.line((*at(0, 0), *at(0.92, 0)), fill=(*(round(v * 1.35) for v in col), 255), width=2)
        im.paste(cell, (x0 * k, y0 * k))
    im = im.resize((W, H), Image.LANCZOS)
    # Carry the leaf color out past the edges, so nothing pale shows around them from far away.
    rgb, alpha = im.convert("RGB"), im.getchannel("A")
    solid = Image.composite(rgb, Image.new("RGB", im.size, (62, 78, 34)), alpha)
    x, _, w, h = BARK
    g = np.random.default_rng(4)
    ridges = np.asarray(Image.fromarray(g.integers(0, 255, (h // 16, w), "uint8")).resize((w, h), Image.BICUBIC).filter(ImageFilter.GaussianBlur(0.8)), float) / 255
    bark = (np.array((96, 80, 64)) * (0.45 + 0.85 * ridges)[..., None]).clip(0, 255).astype("uint8")
    solid.paste(Image.fromarray(bark), (x, 0))
    alpha.paste(255, (x, 0, x + w, h))
    return Image.merge("RGBA", (*solid.split(), alpha))


class Tree:
    def __init__(self, seed):
        self.rng = Random(seed)
        self.p, self.n, self.t, self.c, self.i = array("f"), array("f"), array("f"), bytearray(), array("H")
        self.tips = []

    def vertex(self, at, normal, uv, shade):
        self.p.extend(at)
        size = sum(v * v for v in normal) ** 0.5 or 1
        self.n.extend(v / size for v in normal)
        self.t.extend(uv)
        self.c.extend([round(255 * max(0, min(1, v))) for v in (shade, shade, shade)] + [255])
        return len(self.p) // 3 - 1

    def tube(self, path, radii, sides):
        rings = []
        x0, _, w, _ = BARK
        for j, (at, r) in enumerate(zip(path, radii)):
            a, b = path[max(0, j - 1)], path[min(len(path) - 1, j + 1)]
            d = np.subtract(b, a)
            d = d / (np.linalg.norm(d) or 1)
            u = np.cross(d, (0.31, 0.1, 0.94))
            u /= np.linalg.norm(u)
            v = np.cross(d, u)
            ring = []
            for s in range(sides + 1):
                out = u * cos(s * 2 * pi / sides) + v * sin(s * 2 * pi / sides)
                uv = ((x0 + 3 + (w - 6) * s / sides) / W, j % 2)
                ring.append(self.vertex(np.add(at, out * r), out, uv, 0.58 + 0.1 * min(1, at[1] / 3)))
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for s in range(sides):
                self.i.extend((a[s], b[s], b[s + 1], a[s], b[s + 1], a[s + 1]))

    def limb(self, at, d, length, r, level, forks):
        rng = self.rng
        path, radii = [at], [r]
        steps = 3 if level else 4
        for k in range(steps):
            d = np.add(d, [rng.gauss(0, 0.11), 0.06 if level else 0, rng.gauss(0, 0.11)])
            d /= np.linalg.norm(d)
            at = np.add(at, d * length / steps)
            path.append(at)
            radii.append(r * (1 - 0.42 * (k + 1) / steps))
        self.tube(path, radii, (7, 5, 4, 3)[level])
        if level == len(forks):
            self.tips.append(at)
            return
        count, spread, shrink = forks[level]
        turn = rng.uniform(0, 2 * pi)
        for k in range(count):
            a = turn + k * 2 * pi / count + rng.uniform(-0.3, 0.3)
            lean = spread * rng.uniform(0.75, 1.2)
            side = np.array([cos(a), 0, sin(a)])
            out = d * cos(lean) + side * sin(lean)
            start = at if k % 2 == 0 else path[-2]
            self.limb(start, out / np.linalg.norm(out), length * shrink * rng.uniform(0.85, 1.15), radii[-1] * 0.72, level + 1, forks)

    def leaves(self, size, each):
        rng = self.rng
        tips = np.array(self.tips)
        mid = (tips.min(0) + tips.max(0)) / 2
        half = (tips.max(0) - tips.min(0)) / 2 + size * 0.55
        for tip in tips:
            for _ in range(each):
                at = tip + np.array([rng.gauss(0, 0.22), rng.gauss(0.04, 0.16), rng.gauss(0, 0.22)])
                # Cards turn every way, and lean toward lying flat against the outside of the crown.
                out = (at - mid) / half
                facing = out * 0.7 + np.array([rng.gauss(0, 0.6) for _ in range(3)])
                facing /= np.linalg.norm(facing)
                u = np.cross(facing, (0.2, 1, 0.1))
                u /= np.linalg.norm(u)
                v = np.cross(facing, u)
                spin = rng.uniform(0, 2 * pi)
                u, v = u * cos(spin) + v * sin(spin), v * cos(spin) - u * sin(spin)
                s = size * rng.uniform(0.8, 1.2) / 2
                x0, y0, w, h = SPRAY_A if rng.random() < 0.5 else SPRAY_B
                corners = []
                for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    q = at + u * a * s + v * b * s
                    rel = (q - mid) / half
                    deep = min(1, float(np.linalg.norm(rel)))
                    shade = 0.34 + 0.5 * deep**2 + 0.22 * (rel[1] * 0.5 + 0.5)
                    uv = ((x0 + w * (a + 1) / 2) / W, (y0 + h * (b + 1) / 2) / H)
                    corners.append(self.vertex(q, rel + (0, 0.35, 0), uv, shade))
                a, b, c, d = corners
                self.i.extend((a, b, c, a, c, d))


def grow():
    # Each is 6 m tall; trees.ts scales it.
    out = {}
    for name, seed, trunk, forks, size, each in (
        ("round", 3, 2.25, [(4, 0.72, 0.62), (3, 0.6, 0.66), (2, 0.5, 0.6)], 1.5, 5),
        ("vase", 8, 2.5, [(4, 0.5, 0.72), (3, 0.42, 0.66), (2, 0.5, 0.6)], 1.4, 5),
        ("thin", 21, 2.3, [(3, 0.6, 0.72), (3, 0.55, 0.66), (2, 0.5, 0.6)], 1.15, 4),
    ):
        t = Tree(seed)
        t.limb(np.zeros(3), np.array([0.03, 1, 0.02]), trunk, 0.17, 0, forks)
        t.leaves(size, each)
        y = max(t.p[1::3])
        wide = max(abs(v) for a in (0, 2) for v in t.p[a::3])
        # 6 m tall with a crown 2.6 m out at most: room between a sidewalk tree and the wall behind it.
        t.p = array("f", (v * (6 / y if k % 3 == 1 else min(6 / y, 2.6 / wide)) for k, v in enumerate(t.p)))
        print(name, len(t.i) // 3, "triangles")
        out[name] = t
    return out


def save(trees):
    blob, views, acc, nodes, meshes = bytearray(), [], [], [], []

    def add(data, typ, ct, dim, **more):
        while len(blob) % 4:
            blob.append(0)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(bytes(data))))
        blob.extend(bytes(data))
        acc.append(dict(bufferView=len(views) - 1, componentType=ct, type=typ, count=len(data) // dim, **more))
        return len(acc) - 1

    for name, t in trees.items():
        box = dict(min=[min(t.p[k::3]) for k in range(3)], max=[max(t.p[k::3]) for k in range(3)])
        attributes = dict(
            POSITION=add(t.p, "VEC3", 5126, 3, **box), NORMAL=add(t.n, "VEC3", 5126, 3),
            TEXCOORD_0=add(t.t, "VEC2", 5126, 2), COLOR_0=add(t.c, "VEC4", 5121, 4, normalized=True),
        )
        meshes.append(dict(name=name, primitives=[dict(attributes=attributes, indices=add(t.i, "SCALAR", 5123, 1), material=0)]))
        nodes.append(dict(name=name, mesh=len(meshes) - 1))
    gltf = dict(asset={"version": "2.0"}, scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes,
                materials=[dict(name="Street_Tree", doubleSided=True)], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    while len(blob) % 4:
        blob.append(0)
    gltf["buffers"][0]["byteLength"] = len(blob)
    raw = json.dumps(gltf).encode()
    raw += b" " * (-len(raw) % 4)
    # Plain floats: three small meshes, and no decoder to wait for.
    (ROOT / "public/assets/trees.glb").write_bytes(
        struct.pack("<4s4I", b"glTF", 2, 28 + len(raw) + len(blob), len(raw), 0x4E4F534A) + raw + struct.pack("<2I", len(blob), 0x004E4942) + blob
    )


if __name__ == "__main__":
    im = picture()
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "trees"
        raw.write_bytes(im.tobytes())
        subprocess.run(["node", HERE / "ktx2.mjs", raw, str(W), str(H), ROOT / "public/assets/tex/street_trees.ktx2"], check=True)
    im.save("/tmp/trees.png") if "--preview" in __import__("sys").argv else None
    save(grow())
