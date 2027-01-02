"""Northside masonry, ironwork, memorial and shop kit. No interactive assets."""

from math import cos, pi, sin
from random import Random

from architecture import bays, canopy, entrance, staircase
from mesh import WHITE
from north_textures import SIGNS
from public_realm import CREAM, IRON, bin_
from storefronts import row
from textures import sign, window

RUST = "573e34"
BLACK = "292628"


def label(m, x, y, z, w, h, index, trim=IRON):
    m.box(x, y, z, w + 0.095, h + 0.1, 0.1, trim)
    m.panel(x, y + 0.05, z + 0.056, w, h, WHITE, "North", sign(index))


def escape(m, x, start, count, side):
    with m.local(x, 0):
        for f in range(count):
            y = start + 3.12 * f
            m.box(0, y, 0.76, 4.39, 0.135, 1.52, BLACK)
            for h in [0.21, 1.12]:
                m.box(0, y + h, 1.49, 4.46, 0.061, 0.06, RUST)
                for s in (-1, 1):
                    m.box(s * 2.16, y + h, 0.75, 0.055, 0.06, 1.49, BLACK)
            for j in range(-10, 11):
                m.box(0.218 * j, y + 0.14, 1.485, 0.038, 1, 0.043, BLACK)
            for s in (-1, 1):
                m.beam((s * 1.86, y - 0.78, 0.04), (s * 1.86, y, 1.43), 0.063, RUST, sides=4)
                for k in range(1, 5):
                    m.box(s * 2.16, y + 0.14, k * 0.29, 0.04, 0.99, 0.043, RUST)
            if f:
                for z in [0.34, 1.12]:
                    for h in [0, 0.82]:
                        m.beam((-1.72, y - 3.05 + h, z), (1.72, y + h, z), 0.048, BLACK, sides=4)
                for k in range(11):
                    m.box(-1.63 + k * 0.309, y - 2.94 + k * 0.276, 0.73, 0.32, 0.063, 0.85, RUST)
            elif side:
                for dx in [-0.25, 0.25]:
                    m.box(1.57 + dx, y - 1.27, 1.64, 0.051, 1.69, 0.05, BLACK)
                for k in range(6):
                    m.box(1.57, y - 1.25 + k * 0.29, 1.64, 0.53, 0.05, 0.05, BLACK)


def ac(m, x, y, z):
    m.box(x, y, z, 0.97, 0.54, 0.59, "b1ab9b")
    m.panel(x, y + 0.05, z + 0.302, 0.86, 0.41, "35383a")
    for k in range(5):
        m.panel(x, y + 0.083 + k * 0.076, z + 0.31, 0.84, 0.024, "949489")
    m.box(x, y - 0.08, z, 1.13, 0.081, 0.67, BLACK)


def flag(m, x, y, z, puerto):
    # A pair of cloth flags hanging from the rail above the dedication.
    with m.local(x, z):
        for k in range(7):
            a, b = -0.81 + k * 0.23, -0.81 + (k + 1) * 0.23

            def pt(u, v):
                return (u, y + v - 0.14 * (1 - (u / 0.81) ** 2), 0.08 * sin(u * 9) + 0.08 * v)

            if puerto:
                for j in range(5):
                    lo, hi = j * 0.2, (j + 1) * 0.2
                    m.face([pt(a, lo), pt(b, lo), pt(b, hi), pt(a, hi)], "aa3029" if j % 2 == 0 else CREAM)
            else:
                for j in range(2):
                    m.face(
                        [pt(a, 0.5 * j), pt(b, 0.5 * j), pt(b, 0.5 * j + 0.5), pt(a, 0.5 * j + 0.5)],
                        "1d3553" if (k < 3) == bool(j) else "a53427",
                    )
        if puerto:
            m.face([(-0.81, y, 0.19), (0.21, y + 0.38, 0.19), (-0.81, y + 1, 0.19)], "213d68")
            for k in range(5):
                t = k * 2 * pi / 5
                m.face(
                    [
                        (-0.53 + 0.061 * cos(t - 0.62), y + 0.48 + 0.061 * sin(t - 0.62), 0.2),
                        (-0.53 + 0.151 * cos(t), y + 0.48 + 0.151 * sin(t), 0.2),
                        (-0.53 + 0.061 * cos(t + 0.62), y + 0.48 + 0.061 * sin(t + 0.62), 0.2),
                    ],
                    WHITE,
                )
        else:
            m.panel(-0.11, y - 0.03, 0.2, 0.21, 0.97, CREAM)
            m.panel(0, y + 0.26, 0.21, 1.62, 0.19, CREAM)
            m.panel(-0.11, y + 0.27, 0.22, 0.135, 0.16, "305745")


def memorial(m, x, width):
    with m.local(x, 0.158):
        # Perspective-correct UV grid over the painted part of the provided Nawf reference.
        # The curb, offerings, flags and architecture below are physical geometry.
        h = 5.85
        for i in range(16):
            a, b = i / 16, (i + 1) / 16

            def sample(t):
                k = 1.72 * t / (1 + 0.72 * t)
                return ((t - 0.5) * width, (0.071 + 0.399 * k), 0.136 + 0.108 * k, 0.809 - 0.044 * k)

            X, u, v, bottom = sample(a)
            Y, U, V, B = sample(b)
            m.face([(X, 0.15, 0), (Y, 0.15, 0), (Y, h, 0), (X, h, 0)], WHITE, "Mural", (u, v, U, bottom))
            # Adjust both endpoints independently for the receding top and bottom edges.
            tex = m.parts["Mural"][2]
            tex[-5] = B
            tex[-3] = V
        for i, s in enumerate([-1, 1]):
            flag(m, s * 1.96, 5.64, 0.24, i == 0)
            m.box(s * 1.96, 6.55, 0.15, 1.95, 0.07, 0.28, BLACK)
        m.box(0, 0, 0.4, width - 0.12, 0.149, 0.9, "967766", "Stone", solid="tribute")
        m.light(-0.6, 0.91, 1.04)
        rng = Random(334)
        for i in range(35):
            x = rng.uniform(-width * 0.46, width * 0.46)
            z = rng.uniform(0.21, 0.85)
            h = rng.uniform(0.105, 0.34)
            m.beam(
                (x, 0.15, z),
                (x, 0.15 + h, z),
                0.055,
                rng.choice(["a53724", "e6af52", CREAM, "bf6547"]),
                sides=6,
            )
            m.beam((x, 0.15 + h, z), (x, 0.237 + h, z), 0.031, "ffba61", "Bulb", 5, 0.006)
        for i in range(8):
            a = rng.choice([-1, 1]) * rng.uniform(width * 0.19, width * 0.43)
            m.beam((a, 0.15, 0.4), (a, 0.6, 0.4), 0.11, "554536", sides=6, end=0.146)
            for j in range(9):
                xp = a + rng.uniform(-0.32, 0.32)
                h = rng.uniform(0.79, 1.3)
                m.beam((a, 0.44, 0.4), (xp, h, 0.36), 0.024, "526039", sides=3)
                m.beam(
                    (xp, h - 0.095, 0.36),
                    (xp + 0.02, h, 0.36),
                    0.094,
                    rng.choice(["eee1c1", "ac3626", "945c81", "e8ad36"]),
                    sides=5,
                    end=0.043,
                )


def shop(m, x, width, index):
    with m.local(x, 0):
        base = SIGNS[index][2]
        m.panel(0, 0, 0.023, width, 3.94, base)
        entrance(m, 0, 0, 0.061, 1.8, 2.62, IRON)
        for s in [-1, 1]:
            w = width / 2 - 1.17
            a = s * (1.04 + w / 2)
            m.panel(a, 0.41, 0.079, w, 2.47, WHITE, "Glass", window("shop", index + s))
            m.box(a, 0.31, 0.154, w, 0.12, 0.34, BLACK)
            m.box(s * (width / 2 - 0.12), 0, 0.13, 0.21, 3.74, 0.29, IRON)
            for j in range(3):
                label(m, a + (j - 1) * w * 0.305, 0.59, 0.112, w * 0.29, 0.36, 16 + (j + index) % 4, "774335")
            if index == 0:
                for k in range(9):
                    m.box(a + (k - 4) * w / 9, 0.47, 0.18, 0.026, 2.36, 0.029, BLACK)
        canopy(m, width, 3.04, 1.56, base, index in [3, 6, 13])
        label(m, 0, 2.8, 1.59, width * 0.94, 0.83, index, "82281c" if index == 0 else BLACK)
        if index == 0:
            m.box(0, 3.73, 1.44, width, 0.075, 0.41, "dda13a")
            for s in [-1, 1]:
                m.box(s * (width * 0.5 - 0.1), 0, 1.4, 0.093, 3.18, 0.093, IRON, solid="awning")
                m.box(s * width * 0.24, 2.94, 1.2, width * 0.4, 0.07, 0.083, CREAM, "Bulb")
            bin_(m, width / 2 - 0.77, 1.27)
            m.light(0, 2.68, 1.18)
        if index == 3:
            for j in range(12):
                m.beam(
                    (-width * 0.45, 1.3 + j * 0.105, 0.36),
                    (-width * 0.45, 1.405 + j * 0.105, 0.36),
                    0.109,
                    ["9c2625", WHITE, "2b4e80", WHITE][j % 4],
                    sides=8,
                )


def stoop(m, x, steps=3):
    with m.local(x, 0):
        top = steps * 0.16
        entrance(m, 0, top, 0.02, 1.63, 2.36, "58473c")
        m.box(0, top + 2.42, 0.39, 2.29, 0.21, 0.81, "a3937b", "Stone")
        m.box(0, top + 2.34, 0.55, 0.53, 0.07, 0.13, "fbe9b7", "Bulb")
        with m.local(0, steps * 0.32 + 0.81):
            staircase(m, 2.24, steps * 0.32, top, steps, 0.81, "aa9c87")


def walkup(m, x, z, w, d, turn, floors, seed, store=None, hero=False, iron=True):
    rng = Random(seed)
    color = rng.choice(["ab6548", "c5835a", "b07460", "995a4b", "c6906e", "95695c"])
    cap = rng.choice(["ad9b84", "857160", "ceba99", "885e4c"])
    if hero:
        color = "b56947"
    with m.local(x, z, turn):
        H = 4.13 + floors * 3.12
        m.box(0, 0, 0, w, H, d, color, "Brick", solid="walkup", base=0.66)
        for y, h, o, c in [
            (3.89, 0.19, 0.25, cap),
            (H - 0.42, 0.23, 0.34, cap),
            (H, 0.29, 0.62, BLACK),
            (H + 0.29, 0.4, 0.18, color),
        ]:
            m.box(0, y, 0, w + o, h, d + o, c, "Stone")
        for span, side in bays(m, w, d):
            front = side == 0
            rear = side == pi
            n = max(3, round(span / 2.53))
            step = (span - 0.8) / n
            if front and hero:
                memorial(m, -span * 0.5 + 4.25, 8.41)
                shop(m, -span * 0.5 + 13.41, 9.6, 0)
                stoop(m, span * 0.5 - 4.37, 4)
            elif front and store != None:
                row(m, span, store)
            elif front:
                stoop(m, 0, 2 + seed % 3)
            elif rear:
                entrance(m, -span * 0.28, 0, 0.014, 1.43, 2.41, IRON)
                m.box(span * 0.29, 0.89, 0.149, 1.24, 1.6, 0.29, "525558")
            for i in range(n):
                a = (i - (n - 1) / 2) * step
                if front:
                    m.box(a, H - 0.31, 0.19, 0.39, 0.34, 0.39, cap)
                for k in range(-1, floors):
                    if k == -1 and (
                        (
                            front
                            and (
                                store != None
                                or abs(a) < 1.55
                                or (hero and (a < 3.5 or abs(a - span / 2 + 4.37) < 1.77))
                            )
                        )
                        or rear
                    ):
                        continue
                    if hero and front and a < 8.5 - span / 2 and k == 0:
                        continue
                    y = 4.85 + 3.12 * k if k >= 0 else 0.97
                    ww = min(1.47, step * 0.59)
                    m.panel(a, y - 0.06, 0.019, ww + 0.18, 2.02, "372c28")
                    m.panel(a, y, 0.046, ww, 1.9, WHITE, "Glass", window("walkup", rng.randrange(16)))
                    if front or (k < 2 and not rear):
                        m.box(a, y - 0.165, 0.11, ww + 0.32, 0.147, 0.29, cap, "Stone")
                        m.panel(a, y + 1.97, 0.052, ww + 0.36, 0.215, cap)
                    if rng.random() < 0.109 and k >= 0 and (front or rear):
                        ac(m, a, y, 0.29)
                    if k == -1 and not rear and front:
                        for b in range(-3, 4):
                            m.panel(a + b * 0.155, y, 0.111, 0.027, 1.98, IRON)
            if front or rear:
                for a in [-span / 2 + 0.16, span / 2 - 0.16]:
                    m.box(a, 0, 0.119, 0.113, H, 0.137, "5c5149")
                    for k in range(floors):
                        m.box(a, 3.27 + k * 3.12, 0.13, 0.17, 0.09, 0.19, BLACK)
            if front and iron:
                escape(m, -span / 2 + 14 if hero else 0, 4.4, min(floors, 5), store is None)
            if rear and seed % 2:
                escape(m, 0, 4.35, min(3, floors), False)
        m.box(w * 0.21, H + 0.46, 0, 1.05, 2.32, 1.32, color, "Brick")
        m.box(w * 0.21, H + 2.78, 0, 1.29, 0.23, 1.55, BLACK)
        if seed % 4 == 0:
            a = -w * 0.23
            for s in [-1, 1]:
                m.box(a + s * 1.26, H + 0.55, 0, 0.22, 2, 0.25, IRON)
            m.beam((a, H + 2.23, 0), (a, H + 5.4, 0), 1.97, "745139", sides=12)
            for k in [2.43, 3.92, 5.28]:
                m.beam((a, H + k, 0), (a, H + k + 0.104, 0), 2, BLACK, sides=12)
            m.beam((a, H + 5.41, 0), (a, H + 6.82, 0), 2.23, "423937", sides=12, end=0.12)
