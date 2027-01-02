"""Street-scale facades. Local fronts face +Z. Storeys rise from the back of the pavement."""

from math import cos, pi, sin
from random import Random

from public_realm import BRONZE, CREAM, IRON, WHITE, placard
from textures import SIGNS, window


def bays(m, w, d):
    for turn, span, depth in [(0, w, d), (pi / 2, d, w), (pi, w, d), (-pi / 2, d, w)]:
        with m.local(0, 0, turn):
            with m.local(0, depth / 2):
                yield span, turn


def entrance(m, x, y, z, w=2.3, h=2.87, frame=BRONZE, *, walk_in=False):
    if walk_in:  # dynamic doors, still indexed by doors.py
        return
    with m.local(x, z):
        m.panel(0, y, 0.018, w + 0.25, h + 0.15, "191e23")
        for s in [-1, 1]:
            m.panel(s * w * 0.25, y + 0.13, 0.052, w * 0.5 - 0.1, h - 0.18, "d6c9b6", "Glass", window("door"))
            m.box(s * w * 0.5, y, 0.087, 0.1, h, 0.17, frame)
            m.box(0.104 * s, y + 0.85, 0.16, 0.041, 0.65, 0.07, "edcb84")
        m.box(0, y, 0.082, 0.075, h, 0.11, frame)
        m.box(0, y + h, 0.089, w + 0.12, 0.17, 0.17, frame)
        m.box(0, y, 0.095, w, 0.12, 0.18, frame)


def canopy(m, w, y, depth, col, striped=False):
    n = max(1, int(w / 0.42)) if striped else 1
    for i in range(n):
        a = -w / 2 + i * w / n
        b = a + w / n
        c = CREAM if striped and i % 2 else col
        m.face([(a, y, depth), (b, y, depth), (b, y + 0.68, 0.02), (a, y + 0.68, 0.02)], c)
        m.face([(a, y + 0.68, 0.02), (b, y + 0.68, 0.02), (b, y, depth), (a, y, depth)], c, shade=0.56)
        m.panel((a + b) / 2, y - 0.22, depth, w / n, 0.22, c)
    for s in [-1, 1]:
        a = s * w / 2
        pts = [(a, y, depth), (a, y, 0), (a, y + 0.68, 0)]
        m.face(pts if s > 0 else pts[::-1], col)
    m.box(0, y - 0.08, 0.46, w * 0.77, 0.052, 0.075, "ffe4a8", "Bulb")


def retail(m, width, index, awning=True, store=True):
    # Exterior only. Door leaves, bulkhead, lintels, recessed glass, lit transom and valance.
    n = max(1, round((width - 2.65) / 3.3))
    bay = (width - 2.65) / n
    trim = SIGNS[index][2]
    m.panel(0, 0, 0.017, width, 4.43, trim)
    entrance(m, 1.26 - width / 2, 0.03, 0.048, 1.98, 2.88)
    for j in range(n):
        x = -width / 2 + 2.52 + (j + 0.5) * bay
        m.panel(
            x,
            0.52,
            0.055,
            bay - 0.115,
            2.56,
            WHITE,
            "Glass",
            window("shop" if store else "downtown", j + index),
        )
        m.box(x - bay / 2, 0.09, 0.13, 0.103, 3.16, 0.22, IRON)
        m.box(x, 0.35, 0.16, bay, 0.15, 0.31, BRONZE)
    for s in [-1, 1]:
        m.box(s * (width * 0.5 - 0.1), 0, 0.14, 0.19, 4.44, 0.28, IRON)
    if awning:
        canopy(m, width - 0.15, 3.05, 1.28, trim, index in [9, 15, 24, 27])
        placard(m, 0, 3.08, 1.31, min(5.45, width * 0.85), 0.83, index, trim)
    else:
        m.box(0, 3.13, 0.58, width, 0.21, 1.16, IRON)
        placard(m, 0, 3.32, 0.22, min(5.7, width * 0.9), 1, index, trim)
        m.box(0, 3.04, 0.92, width * 0.76, 0.084, 0.08, "ffeac9", "Bulb")


def roof(m, w, d, y, rng):
    for span, _ in bays(m, w, d):
        m.box(0, y, 0, span + 0.19, 0.36, 0.19, IRON)
    for k in [-1, 1]:
        m.box(k * w * 0.22, y, 0, w * 0.21, 1.43, d * 0.3, "7a7770")
        for j in range(4):
            m.panel(k * w * 0.22, y + 0.25 + j * 0.24, d * 0.15 + 0.008, w * 0.18, 0.12, IRON)
    m.beam((0, y, 0), (0, y + 5.4, 0), 0.068, IRON)
    for k in range(3):
        m.box(0, y + 4 + k * 0.56, 0, 1.34, 0.04, 0.045, IRON)


def upper(m, w, d, y, floors, rng, style, col, floor=3.25):
    # Curtain-wall, Deco and punched masonry bays share the same window sheet.
    H = floor * floors
    mat = ["Metal", "Stone", "Brick", "Stone"][style]
    m.box(0, y, 0, w, H, d, col, mat)
    for span, turn in bays(m, w, d):
        n = max(2, round((span - 0.8) / [2.42, 2.63, 2.86, 3.3][style]))
        step = (span - 0.8) / n
        for j in range(n):
            x = (j - (n - 1) * 0.5) * step
            if style in [0, 1, 3]:
                width = [0.083, 0.29, 0.18, 0.53][style]
                m.box(x - step / 2, y, 0.069, width, H, 0.16, ["52616d", CREAM, IRON, "afa08b"][style])
                if j == n - 1:
                    m.box(x + step / 2, y, 0.069, width, H, 0.16, ["52616d", CREAM, IRON, "afa08b"][style])
            for f in range(floors):
                low = y + floor * f
                ww = step * [0.985, 0.8, 0.46, 0.76][style]
                h = floor * [0.83, 0.73, 0.57, 0.66][style]
                sill = low + floor * [0.075, 0.18, 0.24, 0.22][style]
                ix = window("walkup" if style == 2 else "downtown", rng.randrange(16))
                m.panel(x, sill - 0.081, 0.018, ww + 0.12, h + 0.15, "222832")
                m.panel(x, sill, 0.035, ww, h, WHITE, "Glass", ix)
                if style == 2 and f < 5:
                    m.box(x, sill - 0.16, 0.134, ww + 0.32, 0.145, 0.31, "bca68e")
                    m.panel(x, sill + h + 0.077, 0.04, ww + 0.32, 0.205, "c9b39c")
                if style == 3:
                    m.panel(x, sill - 0.43, 0.055, ww, 0.32, "665f57")
        if style in [0, 3]:
            for f in range(floors):
                m.box(0, y + floor * f, 0.08, span + 0.18, 0.16, 0.2, "535e62" if style == 0 else "cabca6")
    for delta, over, h, c in [(0, 0.42, 0.24, IRON), (0.24, 0.69, 0.23, CREAM if style else "899796")]:
        m.box(0, y + H + delta, 0, w + over, h, d + over, c)
    return y + H + 0.47


def commercial(m, x, z, w, d, turn, signs, floors, style, seed):
    rng = Random(seed)
    trim = ["303f4b", "ae937c", "b0684b", "b5b6b5"][style]
    color = rng.choice(
        [
            ["223747", "2a3e46", "2a333d"],
            ["c1b29c", "ceb397", "958378"],
            ["c48764", "b88269", "b86248"],
            ["c9baa9", "b9b0a4"],
        ][style]
    )
    with m.local(x, z, turn):
        m.box(0, 0, 0, w, 4.65, d, trim, "Stone", solid="building", base=0.45)
        for span, side in bays(m, w, d):
            if side == 0:
                width = span / len(signs)
                for i, index in enumerate(signs):
                    with m.local(-span / 2 + (i + 0.5) * width, 0):
                        retail(
                            m,
                            width,
                            index,
                            index in [4, 5, 7, 9, 10, 11, 15, 24, 27],
                            index not in [1, 6, 7, 23, 26],
                        )
            elif side == pi:
                m.panel(-span * 0.24, 0.02, 0.018, 4, 3.35, "b6aea2", "Shutter")
                m.box(-span * 0.24, 3.3, 0.13, 4.2, 0.24, 0.35, IRON)
                entrance(m, span * 0.24, 0, 0, 1.42, 2.33, IRON)
                m.box(0, 1.12, 0.14, 0.94, 1.36, 0.27, "62696a")
                for j in range(3):
                    m.box(j * 0.18, 2.36, 0.09, 0.058, 2.33, 0.09, IRON)
            else:
                n = max(2, int(span / 3))
                for j in range(n):
                    a = (j - (n - 1) * 0.5) * span / n
                    m.panel(
                        a, 0.68, 0.025, span / n - 0.39, 2.87, WHITE, "Glass", window("downtown", rng.randrange(16))
                    )
                    m.box(a, 3.62, 0.134, span / n - 0.15, 0.16, 0.29, IRON)
                m.box(0, 0.18, 0.05, span, 0.41, 0.11, IRON)
        m.box(0, 4.44, 0, w + 0.64, 0.27, d + 0.64, IRON)
        tall = floors > 11
        y = upper(m, w, d, 4.7, min(floors, 4) if tall else floors, rng, style, color)
        if tall:
            w, d = w - 2.3, d - 2.3
            y = upper(m, w, d, y, floors - 6, rng, style, color)
            w, d = w - 2.6, d - 2.6
            y = upper(m, w, d, y, 2, rng, style, color)
            if style == 1:
                m.box(0, y, 0, w * 0.69, 3, d * 0.69, trim, "Stone")
                m.box(0, y + 3, 0, w * 0.51, 2, d * 0.51, BRONZE)
                m.beam((0, y + 5, 0), (0, y + 14, 0), 1.5, BRONZE, sides=8, end=0.12)
                m.box(0, y + 14, 0, 0.23, 0.24, 0.23, "f54837", "Neon")
        roof(m, w, d, y, rng)


def staircase(m, width, depth, height, steps, landing, stone="e0d4bd"):
    # Front edge at z=0. Each step also contributes a walkable surface.
    run = depth / steps
    for k in range(steps):
        h = (k + 1) * height / steps
        z = -(k + 0.5) * run
        m.box(0, 0, z, width, h, run, stone, "Stone")
        m.level(0, z, width, run, h)
    if landing:
        m.box(0, 0, -depth - landing / 2, width, height, landing, stone, "Stone")
        m.level(0, -depth - landing / 2, width, landing, height)
    for s in [-1, 1]:
        x = s * (width / 2 - 0.09)
        m.solid("railing", x, -(depth + landing) / 2, 0.18, depth + landing, height + 1)
        for k in range(0, steps, 2):
            m.box(x, (k + 1) * height / steps, -(k + 0.5) * run, 0.057, 0.93, 0.057, IRON)
        m.beam((x, 1.04, 0), (x, height + 1, -depth), 0.054, BRONZE)
        if landing:
            m.box(x, height, -depth - landing / 2, 0.12, 0.98, landing, IRON)


def hall(m, x, z):
    with m.local(x, z):
        # Raised portico and civic rotunda, footprint 26 x 18 m.
        m.box(0, 0, -15, 26, 13, 18, "dccdb2", "Stone", solid="city-hall")
        staircase(m, 19, 3, 1.44, 9, 3)
        for s in [-1, 1]:
            m.box(s * 11.25, 0, -4.42, 3.5, 1.61, 3.16, "c8b59e", "Stone", solid="plinth")
            m.box(s * 11.25, 1.61, -4.42, 3.7, 0.23, 3.42, "e9d9bc", "Stone")
            m.light(s * 11.25, 4.63, -3.91)
            m.beam((s * 11.25, 1.84, -4.4), (s * 11.25, 4.2, -4.4), 0.22, BRONZE, end=0.12)
            m.beam((s * 11.25, 4.2, -4.4), (s * 11.25, 5.03, -4.4), 0.34, "ffdd91", "Bulb", 8, 0.47)
            m.beam((s * 11.25, 5.03, -4.4), (s * 11.25, 5.41, -4.4), 0.52, IRON, sides=8, end=0.05)
        for i in range(6):
            a = (i - 2.5) * 3.37
            m.solid("column", a, -3.99, 1.24, 1.24)
            m.box(a, 1.44, -4, 1.44, 0.48, 1.44, "f2e3ca", "Stone")
            for y, r, h in [(1.92, 0.76, 0.22), (2.14, 0.67, 0.19), (10.03, 0.6, 0.26), (10.29, 0.76, 0.38)]:
                m.beam((a, y, -4), (a, y + h, -4), r, CREAM, "Stone", 14)
            m.beam((a, 2.33, -4), (a, 10.03, -4), 0.60, "f6e4c7", "Stone", 16, 0.48)
            for k in range(12):
                ang = 2 * pi * k / 12
                m.beam(
                    (a + 0.59 * cos(ang), 2.38, -4 + 0.59 * sin(ang)),
                    (a + 0.47 * cos(ang), 10, -4 + 0.47 * sin(ang)),
                    0.041,
                    "bfb096",
                    sides=4,
                )
            m.box(a, 10.67, -4, 1.66, 0.26, 1.66, "f2e1c5", "Stone")
        for a in [-6.74, -3.37, 0, 3.37, 6.74]:
            entrance(m, a, 1.44, -6, 2.33, 3.43)
            m.panel(a, 5.33, -5.96, 2.26, 4.42, WHITE, "Glass", window("civic", round(a)))
            m.box(a, 5, -5.77, 2.63, 0.21, 0.53, "eddbbe", "Stone")
            m.box(a, 9.86, -5.74, 1.44, 0.14, 0.33, "ffe4b4", "Bulb")
        for y, w, h, depth, c in [
            (10.9, 19.8, 1.8, 4.3, CREAM),
            (12.7, 20.4, 0.26, 4.8, BRONZE),
            (12.96, 20.8, 0.34, 5, "e9d9bb"),
        ]:
            m.box(0, y, -4.84, w, h, depth, c, "Stone")
        placard(m, 0, 11.03, -2.59, 8.5, 1.47, 0, BRONZE)
        m.face([(-10.4, 13.3, -2.36), (10.4, 13.3, -2.36), (0, 17.61, -2.36)], "c3ab8b", "Stone")
        for s in [-1, 1]:
            m.beam((s * 10.5, 13.3, -2.29), (0, 17.7, -2.29), 0.32, CREAM, sides=8)
            m.beam((s * 9.1, 13.51, -2.28), (0, 17.2, -2.28), 0.093, BRONZE, sides=6)
        for r, z2, c in [(1.33, -2.19, BRONZE), (0.99, -2.08, "355452"), (0.68, -2.01, "dcb567")]:
            m.beam((0, 15.04, -2.4), (0, 15.04, z2), r, c, sides=16)
        # Relief above the entablature: eight-point seal and gilded dentil moulding.
        for k in range(8):
            a = k * pi / 4
            m.face(
                [
                    (cos(a - 0.36) * 0.47, 15.04 + sin(a - 0.36) * 0.47, -1.98),
                    (cos(a) * 0.96, 15.04 + sin(a) * 0.96, -1.98),
                    (cos(a + 0.36) * 0.47, 15.04 + sin(a + 0.36) * 0.47, -1.98),
                ],
                "fde4a6",
            )
        for i in range(-22, 23):
            m.box(i * 0.44, 12.51, -2.61, 0.21, 0.21, 0.24, "f5e4bf", "Stone")
        for i in [-1, 1]:
            m.box(i * 7, 11.52, -2.64, 3.34, 0.23, 0.22, BRONZE)
            for j in range(5):
                m.box(i * (5.84 + j * 0.56), 11.28, -2.56, 0.15, 0.67, 0.12, BRONZE)
        with m.local(0, -15):
            for span, side in bays(m, 26, 18):
                n = int(span / 3)
                for i in range(n):
                    a = (i - (n - 1) / 2) * span / n
                    if side == 0 and abs(a) < 9:
                        continue
                    for y in [1.13, 5.59, 9.4]:
                        m.panel(a, y, 0.05, 1.63, 2.95, WHITE, "Glass", window("civic", i * 5 + int(y)))
                        m.box(a, y - 0.19, 0.17, 2, 0.18, 0.36, CREAM, "Stone")
                    m.box(a - 1.27, 0, 0.18, 0.38, 12.92, 0.35, CREAM, "Stone")
            m.box(0, 13, 0, 26.8, 0.51, 18.8, "e7d7bc", "Stone")
            m.box(0, 13.51, 0, 26, 0.47, 18, BRONZE)
            for y, h, r, t, c in [
                (13.98, 0.65, 7.5, 7.5, CREAM),
                (14.63, 4.12, 6.3, 6.3, "6b6255"),
                (18.75, 0.59, 7.14, 7.14, CREAM),
                (19.34, 0.62, 6.7, 6.52, "486560"),
                (19.96, 2.26, 6.52, 5.66, "4b726b"),
                (22.22, 2.27, 5.66, 3.71, "46675e"),
                (24.49, 1.51, 3.71, 1.28, "395650"),
                (26, 1.98, 1.28, 1.28, CREAM),
                (27.98, 2.39, 1.49, 0.09, BRONZE),
            ]:
                m.beam((0, y, 0), (0, y + h, 0), r, c, sides=24, end=t)
            for i in range(16):
                with m.local(0, 0, i * pi / 8):
                    m.beam((0, 14.6, 6.51), (0, 18.76, 6.51), 0.31, CREAM, sides=8)
                    m.box(0, 14.8, 6.83, 0.36, 0.16, 0.25, CREAM, "Bulb")
                    pts = [(0, 19.36, 6.76), (0, 20, 6.6), (0, 22.24, 5.72), (0, 24.51, 3.79), (0, 26.09, 1.31)]
                    for a, b in zip(pts, pts[1:]):
                        m.beam(a, b, 0.087, BRONZE, sides=4)
