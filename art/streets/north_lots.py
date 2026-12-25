"""Open-air lots and civic buildings along the north rail line."""

from math import cos, pi, sin
from random import Random

from architecture import bays, entrance
from mesh import WHITE
from public_realm import CREAM, IRON, bench, bin_, tree
from textures import window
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


def tents(m, x, z):
    rng = Random(71)
    with m.local(x, z):
        for side in [-1, 1]:
            for j in range(4):
                with m.local(side * 6.8, (j - 1.5) * 6.1, -side * pi / 2):
                    col = ["b24a2c", "b78d41", "425d63", "5b3951"][(side + j) % 4]
                    for k in range(4):
                        with m.local(0, 0, k * pi / 2):
                            m.face([(-2.55, 2.43, 2.55), (2.55, 2.43, 2.55), (0, 3.56, 0)], col)
                            m.face([(2.55, 2.43, 2.55), (-2.55, 2.43, 2.55), (0, 3.56, 0)], col, shade=0.59)
                            m.panel(0, 2.18, 2.55, 5.1, 0.25, col)
                            m.box(-2.45, 0, 2.45, 0.083, 2.46, 0.083, IRON, solid="tent")
                    label(m, 0, 2, 2.59, 3.38, 0.62, [6, 12, 7, 14][j])
                    m.box(0, 0, 1.62, 3.95, 0.92, 0.84, "8c6444", solid="stall")
                    for k in range(6):
                        a = (k - 2.5) * 0.64
                        m.box(a, 0.92, 1.62, 0.6, 0.17, 0.74, "bb9056")
                        for h in range(4):
                            m.box(
                                a + rng.uniform(-0.15, 0.15),
                                1.09 + h * 0.047,
                                1.6,
                                0.34,
                                0.065,
                                0.46,
                                rng.choice(["ca694b", "88885c", "9b3540", "b78f5b"]),
                            )
                    m.box(0, 0.02, -1.36, 3.98, 1.69, 0.83, "604433", solid="stall")
                    for k in range(8):
                        m.panel(
                            (k - 3.5) * 0.49,
                            0.26,
                            -0.931,
                            0.4,
                            1.19,
                            rng.choice(["c15b48", "ceb28c", "505963", "273346"]),
                        )
        for i in [-1, 1]:
            bin_(m, 0, i * 12.7)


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
                    m.panel(a, y, 0.047, 2.22, 1.73, WHITE, "Glass", window(32 + rng.randrange(16)))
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
                    m.panel(a, y, 0.061, span / 8 - 0.52, 2.57, WHITE, "Glass", window(16 + k))
        for s in [-1, 1]:
            entrance(m, s * 1.23, 0, 11.05, 2.28, 2.83, IRON)
        m.box(0, 3.29, 11.91, 11.47, 0.32, 2.1, "4a6058")
        label(m, 0, 3.14, 13.01, 7.81, 1.38, 4)
        for s in [-1, 1]:
            tree(m, 10 * s, 12, 239 + s)
            bench(m, s * 7, 12)
            m.box(s * 5.16, 0, 12.65, 0.29, 3.37, 0.29, IRON, solid="column")


def freight_edge(m, x, z, turn, width, seed, across=False):
    """Terminate the outward streets at the freight embankment. +Z faces the player."""
    with m.local(x, z, turn):
        # Beyond the fence, leave parallax between a low retaining wall and industrial roofs.
        m.box(0, -1, -2.4, width, 3.67, 4.8, "866553", "Brick")
        m.box(0, 2.67, -1.99, width, 0.34, 4.12, "b3a394", "Stone")
        m.box(0, 3.02, -2.33, width, 0.17, 0.23, IRON)
        if across:
            m.box(0, -0.16, 0.17, width, 1.11, 0.34, "aa9a86", "Stone", solid="abutment")
            for k in [-1, 1]:
                m.box(k * 3.68, 0, 0.07, 0.81, 3.61, 0.31, "8e7d68", "Stone")
                m.box(k * 3.68, 3.61, 0.07, 0.84, 0.13, 0.34, "ae9d84")
                for j in range(3):
                    m.panel(k * 3.68, 1.12 + j * 0.49, 0.247, 0.53, 0.19, "d9a237")
            label(m, 0, 1.18, 0.13, 4.21, 1.05, 31)
            return
        rng = Random(seed)
        for i in range(2):
            center = (i - 0.5) * width * 0.5
            depth = rng.uniform(10, 25)
            stories = rng.randint(3, 8)
            w = width * 0.5 - rng.uniform(1, 4)
            H = stories * 3.12 + 4
            m.box(center, 0, -depth, w, H, 12, rng.choice(["81604d", "685954", "9e785f"]), "Brick")
            m.box(center, H, -depth, w + 0.51, 0.49, 12.38, IRON)
            for j in range(stories):
                for k in range(4):
                    m.panel(
                        center + (k - 1.5) * w * 0.22,
                        4.81 + j * 3.12,
                        6.07 - depth,
                        w * 0.17,
                        1.93,
                        WHITE,
                        "Glass",
                        window(32 + rng.randrange(16)),
                    )
            m.box(center, H + 0.41, -depth, w * 0.41, 2.44, 6.3, "72635b")
            if seed % 2:
                m.beam((center, H + 2, -depth), (center, H + 6.5, -depth), 0.52, "874d3c", sides=6, end=0.45)
