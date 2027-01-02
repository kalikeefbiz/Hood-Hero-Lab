"""The U-shaped El. Supports align to curbs, tangent spans follow the two corner bends."""

from math import cos, pi, sin

from architecture import staircase
from public_realm import CREAM, IRON
from textures import window
from walkups import BLACK, label

STEEL = "454d4d"
PATINA = "556563"
FLANGE = "373e3f"


def bent(m):
    m.box(0, 5.24, 0, 11.85, 0.64, 0.57, STEEL)
    for s in [-1, 1]:
        x = s * 5.39
        m.box(x, 0, 0, 0.91, 0.61, 0.94, "9d9686", "Stone", solid="el-pier")
        m.box(x, 0.61, 0, 0.46, 4.68, 0.48, STEEL)
        for a in [-1, 1]:
            m.box(x, 0.61, a * 0.26, 0.73, 4.73, 0.089, PATINA)
            m.box(x, 1.45, a * 0.318, 0.62, 0.6, 0.021, "8a7252")
            for y in [0.79, 2.12, 4.67, 5.61]:
                m.box(x, y, a * 0.31, 0.77, 0.11, 0.075, FLANGE)
            for j in range(4):
                m.box(x - 0.27 + 0.17 * j, 5.48, a * 0.31, 0.074, 0.07, 0.05, "787268")
        m.beam((x, 3.44, 0), (s * 3.32, 5.46, 0), 0.237, STEEL, sides=4)
        m.box(x, 0.63, 0, 0.801, 0.21, 0.78, FLANGE)
        m.box(x, 4.91, 0, 0.804, 0.35, 0.84, FLANGE)
    m.box(0, 5.82, 0, 12.13, 0.13, 0.84, FLANGE)
    m.box(0, 5.18, 0, 12.01, 0.12, 0.84, FLANGE)
    label(m, 0, 5.27, 0.34, 2, 0.44, 24)
    m.box(0, 5.09, 0, 2.75, 0.084, 0.14, "fcddaa", "Bulb")


def span(m, length, curve=False):
    m.box(0, 6.32, 0, 8.87, 0.27, length, STEEL)
    for s in [-1, 1]:
        a = s * 4.34
        m.box(a, 5.84, 0, 0.16, 0.98, length, PATINA)
        for y in [5.89, 6.81]:
            m.box(a, y, 0, 0.39, 0.098, length, FLANGE)
        for x in [1.22, 2.75]:
            m.box(s * x, 5.85, 0, 0.19, 0.53, length, STEEL)
            m.box(s * x, 6.58, 0, 0.118, 0.18, length, "625e54")
        if not curve:
            for y in [7.1, 7.58]:
                m.box(a, y, 0, 0.062, 0.056, length, STEEL)
            n = round(length / 2.12)
            for i in range(n):
                z = (i / n - 0.5) * length
                m.box(a, 6.85, z, 0.062, 0.78, 0.073, STEEL)
                m.box(a, 5.93, z, 0.31, 0.84, 0.094, FLANGE)
    if not curve:
        n = round(length / 0.85)
        for i in range(n):
            m.box(0, 6.59, (i / n - 0.5) * length, 7.82, 0.083, 0.17, "554a40")
        for i in range(int(length / 3.4)):
            m.box(0, 6.03, -length * 0.5 + 1 + i * 3.4, 8.8, 0.22, 0.21, STEEL)


def track(m, x, z, turn, length, supports):
    with m.local(x, z, turn):
        span(m, length)
        for k in supports:
            with m.local(0, k):
                bent(m)


def bend(m, x, z, turn):
    with m.local(x, z, turn):
        for i in range(9):
            a = (i + 0.5) * pi / 18
            with m.local(-12 * cos(a), -12 * sin(a), -a):
                # Segment lengths vary at each side of the bend. Join the rails at radius 12.
                h = pi / 36
                for y in [6.32, 6.59]:
                    pts = [
                        (u, y, v * (12 - u) * sin(h))
                        for u, v in [(-4.43, 1), (4.43, 1), (4.43, -1), (-4.43, -1)]
                    ]
                    m.face(pts if y > 6.4 else pts[::-1], STEEL)
                for s in [-1, 1]:
                    for u, w, y, height in [
                        (4.34, 0.21, 5.84, 1.02),
                        (1.22, 0.13, 6.59, 0.16),
                        (2.75, 0.13, 6.59, 0.16),
                        (4.34, 0.079, 7.56, 0.073),
                    ]:
                        m.box(s * u, y, 0, w, height, (12 - s * u) * 2 * sin(h) + 0.05, PATINA)
                    m.box(s * 4.34, 6.86, 0, 0.09, 0.77, 0.09, IRON)
                if i == 4:
                    # Carry the bend from the inside corner, clear of both traffic lanes.
                    m.box(5.83, 0, 0, 1.09, 0.74, 1.13, "a39787", "Stone", solid="bend")
                    m.box(5.83, 0.74, 0, 0.73, 4.82, 0.71, STEEL)
                    m.beam((5.83, 2.88, 0), (1, 5.63, 0), 0.32, STEEL, sides=4)
                    m.box(1.06, 5.55, 0, 10.48, 0.69, 0.73, STEEL)


def train(m, x, z, turn):
    # Stationary rolling stock, part of the elevated streetscape.
    with m.local(x, z, turn):
        for car in [-1, 0, 1]:
            with m.local(0, 16.9 * car):
                m.box(0, 7.17, 0, 3.02, 2.87, 16.5, "b4b4ae")
                m.box(0, 10.04, 0, 2.76, 0.22, 16.21, "777e7f")
                m.box(0, 6.91, 0, 2.4, 0.33, 15.73, BLACK)
                for s in [-1, 1]:
                    m.box(0, 6.76, 5.8 * s, 2.43, 0.48, 2.6, IRON)
                    m.box(0, 10.22, s * 4.17, 2.2, 0.29, 2.96, "7e8179")
                    with m.local(0, s * 8.25, 0 if s == 1 else pi):
                        m.panel(0, 8.32, 0.025, 2.7, 1.27, "d1e6ec", "Glass", window("carriage"))
                        m.box(0, 7.23, 0.05, 3, 0.21, 0.13, "324860")
                        for a in [-1, 1]:
                            m.box(a * 1.23, 7.71, 0.06, 0.24, 0.21, 0.13, CREAM, "Bulb")
                    with m.local(s * 1.51, 0, s * pi / 2):
                        for y in [7.31, 7.53, 7.75, 7.97, 9.76]:
                            m.box(0, y, 0.017, 16.48, 0.053, 0.048, "686e70")
                        m.panel(0, 8.13, 0.026, 16.48, 0.19, "313e66")
                        for k in range(10):
                            a = (k - 4.5) * 1.61
                            if k in [1, 5, 8]:
                                m.panel(a, 7.26, 0.063, 1.49, 2.44, "737b7e")
                                m.panel(a, 8.34, 0.076, 1.19, 1.17, "f6e5bf", "Glass", window("carriage"))
                                m.panel(a, 7.26, 0.082, 0.05, 2.44, IRON)
                            else:
                                m.panel(a, 8.39, 0.048, 1.35, 1.12, "faede6", "Glass", window("carriage"))


def station(m):
    # Single, retained platform, stepped at its west end. Neither a second walk layer nor
    # an invisible floor is needed under it: the retaining walls enclose a service plinth.
    with m.local(67, -308.98, -pi / 2):
        staircase(m, 5.54, 12.6, 6.84, 38, 19.4, "a19889")
        m.box(0, 6.84, -31.93, 5.18, 1, 0.13, IRON, solid="end-rail")
        for s in [-1, 1]:
            x = s * 2.68
            for k in range(5):
                a = -13.92 - k * 4.1
                m.box(x, 6.84, a, 0.18, 3.3, 0.18, STEEL)
                m.beam((x, 9.23, a), (x - s * 0.82, 10.08, a), 0.095, STEEL, sides=4)
            m.ground(s * 2.18, 6.854, -22.29, 0.34, 19.35, "eeb839", "Metal")
        m.box(0, 10.12, -22.31, 6.51, 0.31, 20.16, "314b4c")
        for k in range(5):
            m.box(0, 10.01, -14.12 - k * 4.06, 3.59, 0.12, 0.24, "fff1c3", "Bulb")
        m.light(0, 9.83, -17.73)
        m.light(0, 9.83, -25.03)
        label(m, 0, 9.02, -13.05, 4.36, 0.98, 1)
        label(m, 0, 7.79, -31.77, 3.91, 0.87, 25)
    # Both sides of the retained deck carry brick service arches and iron grille inserts.
    # The trim is shallower than the sidewalk clearance. Nothing opens into the plinth.
    for side in [-1, 1]:
        with m.local(89.3, -308.98 + 2.77 * side, 0 if side == 1 else pi):
            m.panel(0, 0, 0.014, 19.4, 6.84, "a46d50", "Brick")
            m.box(0, 0.04, 0.073, 19.4, 0.53, 0.14, "918578", "Stone")
            m.box(0, 5.87, 0.098, 19.51, 0.39, 0.2, STEEL)
            m.box(0, 6.56, 0.071, 19.47, 0.26, 0.18, "bdad95", "Stone")
            for k in range(5):
                x = (k - 2) * 4.72
                m.box(x, 0, 0.067, 0.39, 5.88, 0.15, "ac8e74", "Stone")
                m.box(x, 3.16, 0.11, 0.61, 0.24, 0.21, "b7a691", "Stone")
            for k in range(4):
                with m.local((k - 1.5) * 4.72, 0):
                    m.panel(0, 0.59, 0.043, 3.63, 2.69, "252927")
                    for j in range(16):
                        a, b = j * pi / 16, (j + 1) * pi / 16

                        def pt(t, r):
                            return (r * cos(t), 3.28 + r * sin(t), 0.047)

                        m.face([(0, 3.28, 0.047), pt(a, 1.83), pt(b, 1.83)], "252927")
                        m.face(
                            [pt(a, 1.83), pt(a, 2.15), pt(b, 2.15), pt(b, 1.83)],
                            "d3b390" if j % 2 else "b59170",
                            "Stone",
                        )
                        m.beam((0, 3.28, 0.086), pt(a, 1.79), 0.031, STEEL, sides=4)
                    for h in [0.63, 3.19]:
                        m.box(0, h, 0.105, 3.89, 0.11, 0.17, PATINA)
                    if k == 1:
                        m.panel(0, 0.74, 0.068, 3.47, 2.39, "868779", "Shutter")
                        label(m, 0, 1.56, 0.137, 2.62, 0.64, 31)
                    else:
                        for j in range(-8, 9):
                            m.box(0.209 * j, 0.74, 0.089, 0.036, 2.46, 0.039, "646b69")
                        for y in [1.05, 2.63]:
                            m.box(0, y, 0.106, 3.67, 0.043, 0.056, STEEL)
                    m.box(0, 5.59, 0.122, 1.12, 0.092, 0.24, STEEL)
                    m.box(0, 5.53, 0.149, 0.92, 0.052, 0.144, CREAM, "Bulb")
            for x, sign in [(-5.47, 1), (5.47, 25)]:
                label(m, x, 7.83, 0.07, 4.71, 1.09, sign)
    for side in [-1, 1]:
        with m.local(73.3, -308.98 + 2.77 * side, 0 if side == 1 else pi):
            a = side * 6.27
            pts = [(-a, 0, 0.012), (a, 0, 0.012), (a, 6.69, 0.012)]
            m.face(pts if side == 1 else pts[::-1], "a46d50", "Brick")
            m.beam((-a, 0.04, 0.058), (a, 6.73, 0.058), 0.103, STEEL, sides=4)
            for k in range(1, 6):
                m.box((k - 3) * 2.06 * side, 0, 0.048, 0.165, k * 1.09, 0.086, "856f62")
            label(m, 3.6 * side, 1.76, 0.135, 3.73, 0.88, 25)
    for a in [65.5, 68]:
        m.box(a, 0, -304.35, 0.12, 3.27, 0.12, STEEL, solid="station-sign")
    label(m, 66.75, 2.3, -304.26, 3.72, 0.95, 1)
