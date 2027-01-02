"""Open-air lots and civic buildings along the north rail line."""

from math import cos, pi, sin
from random import Random

from architecture import bays, entrance
from mesh import WHITE
from public_realm import CREAM, IRON, bench, bin_, tree
from textures import window
from vesper_textures import place_uv
from walkups import ac, label


def overhead(m, length, side=1):
    for s in [-1, 1]:
        a = s * (length / 2 - 2.65)
        m.solid("utility", a, 0, 0.31, 0.31)
        m.beam((a, 0, 0), (a, 8.67, 0), 0.156, "63452d", end=0.099)
        m.box(a, 8.07, 0, 0.13, 0.14, 1.97, "544432")
        for k in [-0.79, 0, 0.79]:
            m.box(a, 8.21, k, 0.1, 0.18, 0.12, IRON)
        if s == side:
            m.beam((a, 5.67, 0.28), (a, 6.75, 0.28), 0.25, "716f63", sides=8)
            for j in [5.81, 6.62]:
                m.beam((a, j, 0.28), (a, j + 0.059, 0.28), 0.281, IRON)
            m.box(a, 1.16, 0.16, 0.21, 0.42, 0.026, "d1c8ae")
    for j in [-0.79, 0, 0.79]:

        def pt(k):
            return ((length - 5.3) * (k - 0.5), 8.36 - (0.59 + j * 0.24) * sin(pi * k), j)

        for i in range(6):
            m.beam(pt(i / 6), pt((i + 1) / 6), 0.025, "30292a", "Wire", 3)


def fence(m, x, z, turn, length, height=2.7):
    with m.local(x, z, turn):
        m.solid("fence", 0, 0, length, 0.092, height)
        for y in [0.21, height]:
            m.box(0, y, 0, length, 0.056, 0.064, IRON)
        n = round(length / 2.7)
        for k in range(n + 1):
            m.box(length * (k / n - 0.5), 0, 0, 0.078, height + 0.11, 0.083, IRON)
        # Expanded metal, open diamond weave.
        n = round(length / 0.43)
        for i in range(-7, n + 1):
            a = i * length / n
            if a + height <= 0:
                continue
            for s in [-1, 1]:
                lo = max(a, 0)
                hi = min(a + height, length)
                if hi <= lo:
                    continue
                x0 = s * (lo - length / 2)
                x1 = s * (hi - length / 2)
                m.face(
                    [(x0, lo - a, 0), (x1, hi - a, 0), (x1, hi - a + 0.025, 0), (x0, lo - a + 0.025, 0)],
                    "48433d",
                    "Wire",
                )


def court(m, x, z, sign=26):
    with m.local(x, z):
        m.ground(0, 0.024, 0, 31, 18, "397068", "Metal")
        for s in [-1, 1]:
            m.ground(s * 13.9, 0.037, 0, 0.093, 15.04, CREAM, "Metal")
            m.ground(0, 0.037, s * 7.5, 27.8, 0.097, CREAM, "Metal")
            m.ground(s * 11.02, 0.03, 0, 5.62, 4.99, "ab6344", "Metal")
            for j in [-1, 1]:
                m.ground(s * 11, 0.036, j * 2.5, 5.84, 0.093, CREAM, "Metal")
            m.ground(s * 8.14, 0.039, 0, 0.089, 5, CREAM, "Metal")
            m.box(s * 14.52, 0, 0, 0.16, 3.45, 0.16, IRON, solid="hoop")
            m.box(s * 13.87, 3.25, 0, 1.47, 0.12, 0.13, IRON)
            m.box(s * 13.17, 2.88, 0, 0.105, 1.22, 1.88, "e9dfcb")
            m.box(s * 13.11, 3.1, 0, 0.053, 0.57, 0.81, "bc5836")
            m.box(s * 13.08, 3.16, 0, 0.039, 0.46, 0.67, CREAM)
            for r, y, dx, c in [
                (0.27, 3.05, s * 12.78, "d44823"),
                (0.182, 2.67, s * 12.78, CREAM),
                (1.83, 0.043, s * 8.13, CREAM),
                (6.39, 0.041, s * 12.59, CREAM),
            ]:
                n = 28 if r > 1 else 10
                for k in range(n):

                    def pt(i):
                        return (dx + r * cos(i * 2 * pi / n), y, r * sin(i * 2 * pi / n))

                    a, b = pt(k), pt(k + 1)
                    if abs(a[0]) < 13.87 and abs(b[0]) < 13.87:
                        m.beam(a, b, 0.022 if y > 1 else 0.038, c, sides=3)
                    if y == 3.05:
                        m.beam(a, (dx + 0.7 * (a[0] - dx), 2.67, 0.7 * a[2]), 0.012, CREAM, sides=3)
            fence(m, s * 15.51, 0, pi / 2, 18, 3.69)
            for j in [-1, 1]:
                fence(m, s * 8.47, j * 9, 0, 13.94, 2.65)
            bench(m, s * 6, 10.3, pi)
        m.ground(0, 0.042, 0, 0.101, 15, CREAM, "Metal")
        for k in range(24):
            a = k * pi / 12
            with m.local(1.88 * cos(a), 1.88 * sin(a), pi / 2 - a):
                m.ground(0, 0.047, 0, 0.51, 0.09, CREAM, "Metal")
        if sign is not None:
            label(m, -6, 1.5, 9.1, 3.41, 0.79, sign)


STALLS = ["fruta", "tamales", "ropa", "fiestas"]
STRIPES = {"fruta": "a83a32", "tamales": "2f6e57", "ropa": "34598a", "fiestas": "6c3a86"}
WOOD = "7b5638"


def stall(m, kind):
    """A market stall from Vesper's art: cloth on the counter, goods on it, awning, board. Faces +Z."""
    w = 4.2
    m.solid("stall", 0, 0.52, w, 3.0, 3.4)
    # Counter with its cloth, and the goods standing at the back of it.
    m.box(0, 0, 1.58, w, 0.96, 0.8, WOOD)
    m.panel(0, 0.02, 2.0, w - 0.12, 0.92, WHITE, "Places", place_uv(kind, (8.4, 69.6, 91.4, 92.6)))
    m.box(0, 0.94, 1.6, w + 0.16, 0.07, 0.92, "9a7048")
    m.panel(0, 1.0, 1.2, w - 0.1, 1.42, WHITE, "Places", place_uv(kind, (9.6, 31, 91, 64.6)))
    # Back and sides of the booth.
    for s, turn in [(-1, -pi / 2), (1, pi / 2)]:
        with m.local(s * w / 2, 0, turn):
            m.panel(-0.1, 0, 0, 2.2, 2.45, WOOD, shade=(0.6, 0.6, 1, 1))
        m.box(s * (w / 2 - 0.05), 0.9, 1.95, 0.1, 1.72, 0.1, WOOD)
    with m.local(0, -1, pi):
        m.panel(0, 0, 0, w, 2.6, WOOD, shade=(0.6, 0.6, 1, 1))
    # Striped roof: the picture's awning on the front slope, plain stripes behind.
    front = [(-w / 2 - 0.2, 2.42, 2.35), (w / 2 + 0.2, 2.42, 2.35), (w / 2 + 0.1, 2.95, 1.25), (-w / 2 - 0.1, 2.95, 1.25)]
    m.face(front, WHITE, "Places", place_uv(kind, (4, 21, 97.4, 29.6)))
    m.face(front[::-1], STRIPES[kind], shade=0.55)
    for k in range(9):
        a, b = (k / 9 - 0.5) * (w + 0.2), ((k + 1) / 9 - 0.5) * (w + 0.2)
        m.face([(a, 2.95, 1.25), (b, 2.95, 1.25), (b, 2.5, -1.15), (a, 2.5, -1.15)], CREAM if k % 2 else STRIPES[kind])
    m.box(0, 2.86, 1.3, 3.75, 0.72, 0.1, WOOD)
    m.panel(0, 2.9, 1.356, 3.64, 0.64, WHITE, "Places", place_uv(kind, (11.4, 6.8, 88, 19.6)))
    m.box(0, 2.36, 1.75, 0.3, 0.09, 0.3, "ffd48c", "Bulb")


def bunting(m, a, b, sag=0.45, n=11, phase=0):
    """Cut paper flags and a few bulbs on a line between two points (x, y, z)."""
    flags = [(0.177, "yellow"), (0.342, "pink"), (0.505, "blue"), (0.667, "orange"), (0.822, "yellow")]

    def pt(t):
        return [p + (q - p) * t - (sag * 4 * t * (1 - t) if i == 1 else 0) for i, (p, q) in enumerate(zip(a, b))]

    for i in range(n):
        p, q = pt(i / n), pt((i + 1) / n)
        m.beam(p, q, 0.012, "30292a", "Wire", 3)
        u = flags[(i * 2 + phase) % 4][0] * 100
        l, r = [p[k] + (q[k] - p[k]) * 0.14 for k in range(3)], [p[k] + (q[k] - p[k]) * 0.86 for k in range(3)]
        uv = place_uv("fiestas", (u - 6.4, 72.6, u + 6.4, 84.6))
        quad = [(l[0], l[1] - 0.42, l[2]), (r[0], r[1] - 0.42, r[2]), tuple(r), tuple(l)]
        m.face(quad, WHITE, "Places", uv)
        m.face([quad[1], quad[0], quad[3], quad[2]], WHITE, "Places", uv)
        if i % 2:
            m.box(p[0], p[1] - 0.12, p[2], 0.09, 0.11, 0.09, "ffd48c", "Bulb")


def tents(m, x, z):
    """Eight stalls in two rows, paper flags over the aisle between them."""
    with m.local(x, z):
        for side in [-1, 1]:
            for j in range(4):
                with m.local(side * 6.8, (j - 1.5) * 6.1, -side * pi / 2):
                    stall(m, STALLS[(j + (side > 0) * 2) % 4])
        for j in range(5):
            y = 3.5
            q = (j - 2) * 6.1
            for s in [-1, 1]:
                m.box(s * 4.95, 0, q, 0.09, y + 0.06, 0.09, "5a4636", solid="pole")
            bunting(m, (-4.95, y, q), (4.95, y, q), phase=j)
        for i in [-1, 1]:
            bin_(m, -4.3, i * 12.7)


def projects(m, x, z, w, d, floors, seed):
    rng = Random(seed)
    H = floors * 2.94
    with m.local(x, z):
        m.box(0, 0, 0, w, H, d, "a7745c", "Brick", solid="projects")
        m.box(0, H, 0, w + 0.43, 0.43, d + 0.43, "bcb3a0", "Stone")
        m.box(0, H + 0.43, 0, w * 0.46, 2.43, d * 0.55, "8d786d", "Stone")
        m.box(0, H + 2.86, 0, w * 0.47, 0.27, d * 0.57, IRON)
        for span, turn in bays(m, w, d):
            n = round(span / 3.5)
            for k in range(n):
                a = (k - (n - 1) / 2) * span / n
                for j in range(floors):
                    if not j and abs(a) < 3.4 and turn in [0, pi]:
                        continue
                    y = j * 2.94 + 0.79
                    # A pair of sashes, two rooms of one home.
                    home = rng.randrange(16)
                    for s in [-1, 1]:
                        m.panel(a + s * 0.565, y, 0.047, 1.09, 1.73, WHITE, "Glass", window("projects", home + k + (s > 0) * 7))
                    if k % 2 == 0 and j > 0:
                        m.panel(a, y - 0.53, 0.028, 2.22, 0.48, "695244")
                        if rng.random() < 0.26:
                            ac(m, a, y, 0.32)
                if k % 3 == 1:
                    m.box(a + span / n * 0.48, 0, 0.084, 0.26, H, 0.24, "a9917e", "Stone")
            if turn in [0, pi]:
                entrance(m, 0, 0, 0.019, 2.35, 2.52)
                m.box(0, 2.82, 0.93, 6.89, 0.31, 1.92, "716454")
                label(m, 0, 2.56, 1.92, 4.63, 0.9, 8)
            else:
                for k in range(1, floors):
                    y = k * 2.94
                    m.box(0, y, 0.68, 4.23, 0.16, 1.38, "b8a590", "Stone")
                    m.box(0, y + 0.15, 1.27, 4.17, 0.85, 0.146, "655949")
                    m.box(0, y + 1, 1.27, 4.21, 0.072, 0.16, IRON)
                    for s in [-1, 1]:
                        m.box(2 * s, y + 0.15, 0.69, 0.15, 0.85, 1.31, "655949")


def community(m, x, z):
    with m.local(x, z):
        m.box(0, 0, 0, 29, 8.41, 18, "ba825d", "Brick", solid="center")
        m.box(0, 8.4, 0, 29.62, 0.53, 18.59, "aeab9c", "Stone")
        m.box(0, 0, 10, 11, 4.21, 2, "bcb9aa", "Stone", solid="lobby")
        for span, turn in bays(m, 29, 18):
            for k in range(8):
                a = (k - 3.5) * span / 8
                for y in [0.85, 5.15]:
                    if turn == 0 and y < 3 and abs(a) < 6:
                        continue
                    m.panel(a, y, 0.061, span / 8 - 0.52, 2.57, WHITE, "Glass", window("civic", k * 5 + int(y)))
        for s in [-1, 1]:
            entrance(m, s * 1.23, 0, 11.05, 2.28, 2.83, IRON)
        m.box(0, 3.29, 11.91, 11.47, 0.32, 2.1, "4a6058")
        label(m, 0, 3.14, 13.01, 7.81, 1.38, 4)
        for s in [-1, 1]:
            tree(m, 10 * s, 12, 239 + s)
            bench(m, s * 7, 12)
            m.box(s * 5.16, 0, 12.65, 0.29, 3.37, 0.29, IRON, solid="column")
