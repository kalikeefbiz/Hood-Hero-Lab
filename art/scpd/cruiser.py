"""SCPD utility 214. Rebuild with python art/scpd/cruiser.py [assembly.glb].
The CAD stations below correspond to the elevations in master.png."""

import sys
from coachwork import *
from board_lod import board_vehicle

# The side elevation is the common reference for door cuts and fender returns.


def crown(x):
    return curve(
        x,
        (58, 155),
        (66, 144),
        (80, 137),
        (108, 132),
        (158, 127),
        (215, 125),
        (370, 122),
        (502, 119),
        (594, 116),
        (615, 119),
        (625, 128),
        (635, 143),
    )


def waist(x):
    return curve(
        x,
        (55, 79),
        (60, 86),
        (67, 94),
        (76, 101),
        (90, 106),
        (115, 109),
        (195, 110),
        (242, 108),
        (363, 107),
        (466, 109),
        (533, 110),
        (588, 108),
        (610, 105),
        (624, 98),
        (634, 81),
    )


def skin(x, y):
    # Stamped shoulder, broad crown and the inward fold above the sill.
    d = y - crown(x)
    base = waist(x) + curve(
        d,
        (0, -10),
        (2, -6.4),
        (6, -3.4),
        (12, -1.1),
        (18, 0.2),
        (22, 0.5),
        (25, -0.1),
        (42, 0.25),
        (65, 0),
        (76, -0.8),
        (85, -2.4),
        (91, -5),
        (95, -5.5),
        (100, -4),
        (115, -4),
    )
    dist = min(sqrt((x - c) ** 2 + (226 - y) ** 2) for c in axles)
    # A recessed pocket in the rear quarter accepts the L-shaped lamp.
    if x > 593 and y < 170:
        base -= min(1, (x - 593) / 8, (170 - y) / 9) * max(0, (x - 596) * 0.44)
    return base + curve(dist, (60, 2.2), (67, 3.4), (70, 3.2), (75, 1.4), (85, 0))


def lower(x):
    for c in axles:
        if abs(x - c) < 67:
            return 226 - sqrt(67**2 - (x - c) ** 2)
    return curve(
        x, (55, 218), (92, 226), (229, 226), (241, 221), (424, 217), (448, 226), (582, 226), (595, 213), (630, 204)
    )


def flank(s, x, y, k=0):
    return (x, y, s * (skin(x, y) + k))


def side_panel(s, label, xs, tilt=0):
    module(label)
    ds = [0, 2, 6, 12, 18, 22, 25, 42, 65, 76, 85, 91, 95, 100, 115]

    # Follow the circular arch instead of hiding the wheel behind a flat side.
    def point(x, d):
        h = lower(x) - crown(x)
        y = crown(x) + min(h, d)
        q = x + tilt * (y - crown(x)) / 100
        return flank(s, q, y)

    patch(
        olive,
        xs,
        ds,
        point,
        lambda x, d: ((x - xs[0]) / (xs[-1] - xs[0]), min(1, d / 105)),
        lambda x, d: curve(d, (0, 0.94), (16, 1), (23, 0.83), (43, 0.93), (80, 0.76), (93, 0.45), (110, 0.72)),
    )
    for x in (xs[0], xs[-1]):
        strip = [point(x, d) for d in ds]
        mesh(olive, [strip, [(a, b, c - s * 2.1) for a, b, c in strip]], shade=[[0.76], [0.35]])
    # Wheel aperture and sill return.
    edge = [point(x, 115) for x in xs]
    mesh(trim, [edge, [(x, y, z - s * 7) for x, y, z in edge]])


def arch(c):
    return [c - 67 * cos(t * pi) for t in steps(24)]


def body_side(s):
    suffix = " L" if s > 0 else " R"
    side_panel(s, "Front wing" + suffix, [58, 60, 66, 70, 76, 80, 89] + arch(162)[:-1] + [228.6])
    side_panel(s, "Front door" + suffix, [229.7, 233, 242, 258, 287, 323, 350, 362.4])
    side_panel(s, "Rear door" + suffix, [363.6, 382, 410, 430, 442] + [x for x in arch(515) if x < 495] + [495.4])
    side_panel(
        s,
        "Quarter panel" + suffix,
        [496.7] + [x for x in arch(515) if x > 497] + [592, 605, 615, 621, 625, 629, 632],
    )
    module("Rocker moulding" + suffix)
    for x in (229.15, 363, 496):
        tube(
            gap,
            [
                flank(s, x, crown(x) + d, -0.4)
                for d in (1, 4, 13, 22, 31, 53, 68, 78, 93, 100)
                if d < lower(x) - crown(x)
            ],
            0.81,
            6,
        )
    for a, b in [(222, 228.5), (229.5, 362.4), (363.6, 455)]:
        patch(
            trim,
            [a, (a + b) / 2, b],
            [(0, 0), (1, 2), (5, 3), (15, 2), (21, 0), (23, -4), (23, -24)],
            lambda x, p: (x, 220 - (x - 225) * 0.015 + p[0], s * (105 + p[1])),
        )
        rail(black, (a, 224 - (a - 225) * 0.015, 108 * s), (b, 224 - (b - 225) * 0.015, 108 * s), 0.7)
    for c in axles:
        module(("Front" if c == 162 else "Rear") + " wheel housing" + suffix)

        def lip(t, p):
            radius, h = p
            x, y = c - radius * cos(pi * t), 226 - radius * sin(pi * t)
            return (x, y, s * (waist(x) + h))

        patch(trim, steps(32), [(70, 0.9), (69, 3.7), (67, 4.5), (61, 4.4), (59.5, 3.6), (59, 0), (59, -7)], lip)
        patch(gap, steps(26), [(59, -7), (59, -35), (59, -51), (0, -51)], lip)
        for sign in [-1, 1]:
            soft(trim, (c + sign * 62, 233, s * 98), (9, 23, 27), 2)
        # Visible under the wheel arch, behind the rim.
        module(("Front" if c == 162 else "Rear") + " suspension")
        rail(black, (c, 224, 68 * s), (c, 164, 68 * s), 4)
        tube(
            rubber,
            [(c + 8 * cos(t * 10 * pi), 218 - 48 * t, s * (68 + 8 * sin(t * 10 * pi))) for t in steps(36)],
            1.3,
            5,
        )
    for x in (337, 470):
        module(("Front" if x < 400 else "Rear") + " door" + suffix)
        y = crown(x) + 13
        soft(gap, flank(s, x, y), (33, 9, 2), 4, 2)
        tube(
            black,
            [
                flank(s, x + a, y + b, h)
                for a, b, h in [(-16, 1, 1), (-13, 0, 3), (-10, 0, 4), (8, 0, 4), (14, 0, 2), (16, 1, 1)]
            ],
            2.65,
            10,
        )
        rail(alloy, flank(s, x + 10, y, 6), flank(s, x + 10, y, 6.6), 1.1, 8)
    module("Mirror" + suffix)
    rail(black, (257, 122, 96 * s), (257, 114, 118 * s), 3.8)
    soft(black, (255, 111, 114 * s), (18, 16, 26), 6, 0)
    soft(trim, (253, 114, 114 * s), (16, 9, 28), 4, 0)
    soft(alloy, (264, 110, 114 * s), (1.4, 12, 22), 4, 0)


def bonnet():
    module("Hood")
    # The two raised longitudinal power creases fade at the leading hem.
    us = [
        -1,
        -0.98,
        -0.92,
        -0.84,
        -0.78,
        -0.73,
        -0.68,
        -0.59,
        -0.54,
        -0.49,
        -0.35,
        -0.18,
        0,
        0.18,
        0.35,
        0.49,
        0.54,
        0.59,
        0.68,
        0.73,
        0.78,
        0.84,
        0.92,
        0.98,
        1,
    ]

    def hood(u, v):
        q = abs(u)
        x = lerp(59 + 7 * q**3, 200 + 15 * q * q, v)
        w = waist(x) - 10
        relief = curve(
            q,
            (0, 6),
            (0.35, 5.2),
            (0.49, 4.4),
            (0.54, 3),
            (0.59, 1),
            (0.68, 1.4),
            (0.73, 3.1),
            (0.78, 4.4),
            (0.84, 4),
            (0.92, 2.8),
            (0.98, 1),
            (1, 0),
        )
        return (x, crown(x) - relief * min(1, 0.18 + v * 5), u * w)

    vs = [0, 0.01, 0.02, 0.034, 0.048, 0.07, 0.095, 0.13, 0.16, 0.22, 0.29, 0.37, 0.47, 0.61, 0.78, 0.94, 1]
    patch(olive, us, vs, hood, lambda u, v: (u * 0.5 + 0.5, 1 - v))
    for s in [-1, 1]:
        tube(gap, [hood(s, v) for v in vs], 0.55, 6)
    mesh(olive, [[hood(u, 0) for u in us], [(x, y + 4, z) for x, y, z in [hood(u, 0) for u in us]]])
    tube(gap, [hood(u, 0) for u in us], 0.8, 6)
    module("Cowl")
    mesh(black, [[hood(u, 1) for u in us], [(213 + 9 * u * u, 127, 98 * u) for u in us]])
    for s in [-1, 1]:
        rail(black, (208, 119, 72 * s), (210, 122, 3 * s), 1.4)
        rail(gap, (209, 120, 38 * s), (215, 124, 53 * s), 1.1)


def roofline(x):
    return curve(
        x,
        (288, 70),
        (294, 65),
        (305, 62),
        (322, 60),
        (357, 59),
        (446, 58.8),
        (510, 59),
        (554, 60),
        (570, 62),
        (582, 66),
    )


def glass_width(x, y):
    return 98.7 - (125 - y) * 0.237 - 1.7 * ((x - 410) / 200) ** 2


def cabin():
    module("Roof panel")
    rows = [291, 297, 305, 322, 358, 415, 475, 510, 554, 570, 582]
    arcs = [
        (-87, 10),
        (-85, 6),
        (-82, 3),
        (-78, 1.6),
        (-73, 1.1),
        (-70, 2.4),
        (-67, 1),
        (-56, 0.4),
        (-35, 0.15),
        (0, 0),
    ]
    arcs += [(-x, y) for x, y in reversed(arcs[:-1])]
    patch(
        olive,
        arcs,
        rows,
        lambda a, x: (x, roofline(x) + a[1], a[0]),
        lambda a, x: ((a[0] + 87) / 174, (x - 291) / 291),
    )
    for s in [-1, 1]:
        tube(black, [(x, roofline(x) + 2.35, s * 70) for x in rows], 0.68, 6)

    def screen(u, v):
        return (
            lerp(202 + 14 * u * u, 291 + 8 * u * u, v),
            lerp(124, 65 + 4 * u * u, v) - 3 * sin(pi * v),
            u * lerp(96, 83, v),
        )

    def hatchglass(u, v):
        return (lerp(616 - 9 * u * u, 575 - 5 * u * u, v) + 2 * sin(v * pi), lerp(117, 66, v), u * lerp(96, 84, v))

    for name, fn in [("Windshield", screen), ("Hatch glass", hatchglass)]:
        module(name)
        us = [u * 2 - 1 for u in steps(20)]
        patch(glazing, us, steps(6), fn)
        for v in [0, 1]:
            tube(gap, [fn(u, v) for u in us], 2, 8)
        for s in [-1, 1]:
            tube(black, [fn(s, v) for v in steps(6)], 3, 8)
    for s in [-1, 1]:
        suffix = " L" if s > 0 else " R"
        module("Pillars" + suffix)

        def pane(x, y, depth=0):
            return (x, y, s * (glass_width(x, y) + depth))

        # Outer side-light surround and three inset panes with rubber gaskets.
        spans = [(213, 295, 363, 363), (363, 363, 455, 495), (495, 455, 566, 613)]
        for i, (a, b, c, d) in enumerate(spans):
            module(["Front door", "Rear door", "Quarter panel"][i] + suffix)

            def corners(u, v):
                x = lerp(lerp(a, d, u), lerp(b, c, u), v)
                y = lerp(crown(lerp(a, d, u)) + 0.5, roofline(lerp(b, c, u)) + 7, v)
                return x, y

            def window(u, v):
                q = abs(v - 0.5) * 2
                inset = curve(q, (0, 0), (0.74, 0), (0.9, 0.8), (1, 3))
                x, y = corners(u, v)
                x += lerp(5 + inset, -7 - inset, u)
                if i == 2:
                    x += lerp(12, 1, u)
                if i == 0:
                    x += lerp(6, 0, u)
                y += lerp(-3.5, 4.5, v)
                return pane(x, y, -0.7)

            def outer(u, v):
                x, y = corners(u, v)
                return pane(x, y, 0.8)

            vs = [0, 0.05, 0.13, 0.32, 0.6, 0.87, 0.95, 1]
            patch(glazing, steps(5), vs, window)
            for f in (lambda t: (t, 0), lambda t: (t, 1), lambda t: (0, t), lambda t: (1, t)):
                inner = [window(*f(t)) for t in vs]
                edge = [outer(*f(t)) for t in vs]
                mesh(olive if i == 2 else black, [edge, inner])
                tube(gap, inner, 1.15, 6)
            tube(black, [outer(t, 0) for t in steps(5)], 1.4, 6)
        module("Pillars" + suffix)
        tube(
            olive,
            [(215, 125, s * 96), (231, 113, s * 94), (267, 85, s * 87), (295, 68, s * 83), (302, 66, s * 82)],
            4.45,
            10,
        )
        tube(olive, [(610, 117, s * 96), (603, 105, s * 94), (571, 65, s * 83)], 5, 10)
        tube(olive, [pane(x, roofline(x) + 7) for x in rows[1:]], 2.9, 8)
        tube(black, [pane(363, 65), pane(363, 122)], 1.4)
    module("Hatch weather seal")
    mesh(
        black,
        [
            [(x, y, 96 * u) for u in (-1, -0.94, -0.75, 0, 0.75, 0.94, 1)]
            for x, y in [(612, 115), (620, 119), (625, 127)]
        ],
    )
    # Trim the roof ends cleanly against the glass returns.
    module("Front roof header")
    mesh(
        olive,
        [[(291 + 8 * u * u, 65 + 4 * u * u, 83 * u) for u in us], [(298, 63 + 4 * u * u, 85 * u) for u in us]],
    )
    module("Rear spoiler")
    patch(
        olive,
        steps(14),
        [(558, 61), (568, 60), (586, 63), (588, 65), (584, 68), (570, 69), (560, 68), (558, 61)],
        lambda u, p: (p[0] - 4 * (2 * u - 1) ** 2, p[1] + 2 * (2 * u - 1) ** 2, 86 * (2 * u - 1)),
    )
    rail(red, (585, 66, -26), (585, 66, 26), 1.6)
    rail(black, (610, 110, -36), (613, 111, 24), 1.2)
    rail(black, (610, 110, 12), (616, 118, 33), 1.6)


def fascias():
    module("Front bumper")
    # Lofts follow the front elevation from the middle out to the arch.
    across = [(-a) for a in (1, 0.965, 0.9, 0.83, 0.76, 0.7, 0.61, 0.5, 0.4, 0.3, 0.18)] + [
        0,
        0.18,
        0.3,
        0.4,
        0.5,
        0.61,
        0.7,
        0.76,
        0.83,
        0.9,
        0.965,
        1,
    ]

    def bow(u):
        return 6 * u * u + 31 * u**10

    def front(u, p):
        y, x, w = p
        return (x + bow(u), y - abs(u) ** 3 * max(0, (195 - y) / 5), w * u)

    patch(
        olive,
        across,
        [
            (145, 60, 106),
            (149, 58, 108),
            (161, 56, 108),
            (168, 55, 108),
            (172, 53, 109),
            (178, 52, 109),
            (185, 53, 110),
            (209, 55, 107),
            (218, 56, 105),
            (221, 59, 104),
        ],
        front,
        lambda u, p: (u * 0.5 + 0.5, (p[0] - 140) / 90),
    )
    for side in (-1, 1):
        tube(
            gap,
            [
                front(side, p)
                for p in [
                    (145, 60, 106),
                    (149, 58, 108),
                    (161, 56, 108),
                    (168, 55, 108),
                    (172, 53, 109),
                    (178, 52, 109),
                    (185, 53, 110),
                    (209, 55, 107),
                    (218, 56, 105),
                ]
            ],
            0.5,
            6,
        )
    patch(
        trim,
        across,
        [(217, 54, 106), (219, 52, 108), (225, 53, 107), (232, 58, 105), (236, 69, 102), (236, 86, 99)],
        front,
        lambda u, p: (u * 0.5 + 0.5, (p[0] - 217) / 20),
    )
    # Upper header between the hood hem and headlamps.
    patch(
        olive,
        across,
        [(0, 0), (1, 1), (2, 5), (3, 10), (4, 15)],
        lambda u, p: (
            59 + 7 * abs(u) ** 3 - p[0],
            crown(59 + 7 * abs(u) ** 3) + p[1] - 1,
            u * (waist(59 + 7 * abs(u) ** 3) - 10 + 2 * p[0]),
        ),
    )
    module("Lower bumper valance")
    mesh(
        black,
        [
            [(x, y, z) for z in (-77, -42, 0, 42, 77)]
            for x, y in ((48, 216), (46, 224), (50, 230), (74, 233), (103, 239), (132, 241))
        ],
    )
    module("Upper grille")
    for y0, y1, w1, w2, x in [(149, 181, 55, 45, 49), (188, 221, 43, 53, 46)]:

        def inlet(u, v, offset=0):
            return (x + u * u * 3 + offset, lerp(y0, y1, v), u * lerp(w1, w2, v))

        patch(gap, across, [0, 1], inlet)
        for a in [-1, 1]:
            rail(black, inlet(a, 0), inlet(a, 1), 2.6)
        for v in [0, 1]:
            tube(black, [inlet(u, v) for u in across], 2.1)
        for v in [0.15, 0.32, 0.49, 0.66, 0.83]:
            tube(black, [inlet(u, v, -1.1) for u in across[::2]], 1.18, 6)
        for k in range(-5, 6):
            u = k * 0.163
            tube(black, [inlet(u + (j % 2) * 0.04, j / 6, -0.62) for j in range(7)], 0.76, 5)
        module("Lower intake")
    for s in [-1, 1]:
        module("Headlight " + str(s))
        # Angled chrome bezels, twin projector cups and wraparound side marker.
        outline = [
            (51, 148),
            (63, 147),
            (86, 144),
            (99, 140),
            (99, 147),
            (96, 156),
            (89, 163),
            (67, 167),
            (60, 167),
            (51, 153),
            (51, 148),
        ]

        def lampface(z, y, k):
            return (51.5 + 8 * (z / 100) ** 2 + 19 * (z / 100) ** 10 + k, y, s * z)

        def rim(r, k):
            return [lampface(76 + (z - 76) * r, 154 + (y - 154) * r, k) for z, y in outline]

        mesh(black, [rim(1.05, 5), rim(1.04, -1), rim(0.97, -2), rim(0.86, -1), rim(0, 1)])
        tube(alloy, rim(0.935, -2), 0.82, 6)
        for z in [66, 81]:
            x, y, zz = lampface(z, 155, -2)
            for mat, d, r in [
                (alloy, 1, 6.3),
                (black, 1.75, 5.2),
                (chrome, 2, 4.2),
                (blue, 2.6, 3.2),
                (white, 3.1, 1.85),
            ]:
                rail(mat, (x + 1, y, zz), (x - d, y, zz), r, 14)
        tube(white, [lampface(z, y, -4) for z, y in [(59, 151), (65, 164), (85, 161), (91, 157), (94, 148)]], 1.12)
        mesh(
            amber,
            [
                [lampface(z, y, -3) for z, y in row]
                for row in [[(91, 146), (96, 144), (99, 143)], [(89, 158), (94, 155), (98, 150)]]
            ],
        )
        mesh(lens, [rim(0.985, -4.5), rim(0.48, -6), rim(0, -7)])
        module("Fog lamp " + str(s))
        for mat, w, h, dx, dy in [
            (trim, 40, 28, 0, 0),
            (gap, 34, 20, -1, 1),
            (alloy, 28, 9, -2, 4),
            (black, 25, 7, -3, 4),
        ]:
            soft(mat, (53 + dx, 199 + dy, s * 75), (4, h, w), 4, 0)
        for z in [67, 74, 81]:
            soft(white, (47.5, 203, z * s), (1, 4, 5), 1.1, 0)
        module("Push bumper")
        # Profile-cut steel cheeks with an elastomer rub strip, ears and fasteners.
        path = [
            (56, 168),
            (48, 159),
            (40, 158),
            (36, 163),
            (33, 179),
            (33, 219),
            (36, 235),
            (40, 239),
            (48, 237),
            (53, 231),
            (50, 222),
            (46, 195),
            (49, 180),
            (56, 168),
        ]
        mesh(black, [[(x, y, (40 + h) * s) for x, y in path] for h in [-4.1, 4.1]])
        for h in [-4.1, 4.1]:
            mesh(black, [[(x, y, (40 + h) * s) for x, y in path], [(42, 194, (40 + h) * s)] * len(path)])
        tube(rubber, [(x, y, 40 * s) for x, y in path[2:9]], 3.32, 8)
        for y in (171, 220):
            rail(black, (45, y, s * 40), (70, y, s * 40), 3.6)
            rail(alloy, (43, y, 44 * s), (43, y, 45 * s), 1.8, 6)
    for y in [178, 201, 226]:
        rail(black, (42, y, -40), (42, y, 40), 3.1, 14)
    module("Sump guard")
    soft(black, (90, 224, 0), (81, 18, 161), 7, 1)
    module("Rear bumper")

    def rear(u, p):
        y, x, w = p
        return (x - 6 * u * u - 32 * u**12, y + u * u * max(0, (222 - y) * 0.35), u * w)

    patch(
        olive,
        across,
        [
            (120, 620, 102),
            (125, 624, 107),
            (149, 625, 108),
            (169, 627, 109),
            (184, 632, 109),
            (197, 633, 108),
            (205, 631, 108),
        ],
        rear,
        lambda u, p: (u * 0.5 + 0.5, (p[0] - 120) / 90),
    )
    patch(
        trim,
        across,
        [
            (196, 633, 109),
            (201, 635, 110),
            (211, 634, 109),
            (217, 632, 108),
            (224, 621, 105),
            (234, 609, 99),
            (236, 594, 95),
        ],
        rear,
        lambda u, p: (u * 0.5 + 0.5, (p[0] - 190) / 50),
    )
    module("Liftgate")
    for y, x in [(119, 620), (123, 627), (132, 628), (149, 629), (172, 629), (182, 632), (188, 630)]:
        if y == 119:
            rows = []
        rows.append([(x - 2.8 * u * u, y, (81 - (y - 118) * 0.082) * u) for u in across])
    mesh(olive, rows)
    for i in (0, -1):
        tube(gap, [row[i] for row in rows], 0.87)
    tube(gap, rows[-1], 0.9)
    # Stamped, inset number-plate pocket and overhanging garnish.
    mesh(
        olive,
        [
            [(x - 1.5 * u * u, y, u * w) for u in across]
            for y, x, w in [(126, 629, 47), (131, 636, 45), (146, 636, 49), (149, 634, 50), (150, 630, 51)]
        ],
    )
    soft(black, (630, 166, 0), (3, 22, 44), 3, 0)
    soft(trim, (632, 166, 0), (2, 18, 40), 2, 0)
    for s in (-1, 1):
        module("Liftgate")
        for y in (160, 172):
            rail(alloy, (632, y, 17 * s), (634, y, 17 * s), 0.78, 6)
        module("Tail lamp " + str(s))
        # Tail assembly wraps around the quarter, with a recessed reverse-light
        # chamber, bright perimeter light pipe and smoked outside edge.
        outline = [
            (78, 122),
            (94, 121),
            (101, 122),
            (108, 123),
            (113, 124),
            (118, 126),
            (118, 132),
            (112, 134),
            (111, 141),
            (110, 155),
            (107, 162),
            (103, 165),
            (90, 165),
            (86, 162),
            (85, 152),
            (85, 137),
            (84, 134),
            (79, 133),
            (77, 129),
            (78, 122),
        ]

        def lamp(z, y, k=0):
            # z is distance along the lens, not the body lateral coordinate.
            depth = curve(
                z,
                (75, 626),
                (84, 626),
                (90, 625),
                (97, 623),
                (101, 621),
                (104, 618),
                (108, 612),
                (112, 605),
                (118, 593),
            )
            lateral = curve(
                z, (75, 75), (90, 90), (97, 97), (101, 100), (104, 102.5), (108, 105), (112, 106.4), (118, 106.9)
            )
            tilt = curve(z, (95, 0), (101, 0.48), (109, 1))
            return (depth + k * cos(tilt * pi / 2), y, s * (lateral + k * sin(tilt * pi / 2)))

        def shell(r, k):
            return [lamp(96 + (z - 96) * r, 143 + (y - 143) * r, k) for z, y in outline]

        mesh(black, [shell(1.035, -6), shell(1.04, 1.75), shell(0.92, 2.15), shell(0, 1.9)])
        mesh(red, [shell(0.998, 1.94), shell(0.95, 3.4), shell(0.84, 3.65), shell(0.5, 3.86), shell(0, 4)])
        # The lens returns to the body with a curved outboard corner.
        patch(
            red,
            [102, 105, 108, 110, 112, 114],
            [(126, 3.5), (132, 3.6), (141, 3.8), (153, 3.7), (161, 3.1), (163, 1.5)],
            lambda u, p: lamp(u, p[0], p[1]),
            shade=lambda u, p: 0.62 + 0.35 * (u - 102) / 12,
        )
        tube(black, [lamp(114, y, 2.8) for y in (131, 148, 158, 163)], 1.05, 6)
        tube(red, [lamp(z, 127, 4.2) for z in (79, 90, 98, 104, 108, 113, 117)], 2.6, 8)
        tube(
            red,
            [
                lamp(z, y, 4.8)
                for z, y in ((82, 130), (96, 129), (102, 130), (104, 133), (104, 155), (101, 161), (90, 161))
            ],
            1.5,
        )
        for z1, z2, y1, y2, k, m in [
            (88, 102, 132, 160, 4.4, black),
            (89, 101, 133, 159, 4.9, alloy),
            (90, 100, 134, 158, 5.5, gap),
        ]:
            patch(m, [z1, (z1 + z2) / 2, z2], [y1, y2], lambda a, b: lamp(a, b, k))
        for j in range(8):
            y = 136 + j * 2.87
            tube(white if 3 <= j <= 4 else red, [lamp(z, y, 6.3) for z in (90, 95, 100)], 1.09, 6)
        mesh(lens, [shell(0.98, 6.9), shell(0.64, 7.2), shell(0, 7.4)])
        module("Rear bumper")

        # Reflector is recessed into the curved bumper face.
        def reflector(u, v):
            y = 205 + v * 4
            return rear(s * (0.48 + 0.246 * u), (y, 635, 109))

        patch(red, steps(6), [0, 1], reflector)
        tube(black, [(508, 221, s * 46), (557, 225, s * 56), (602, 226, s * 66), (617, 226, s * 66)], 5.9, 10)
        rail(alloy, (607, 226, s * 66), (628, 226, s * 66), 4.8, 14)
        rail(gap, (627, 226, s * 66), (629, 226, s * 66), 3.95, 14)
        tube(
            gap,
            [
                (631, 199, 0),
                (630, 199, s * 51),
                (627, 199, s * 80),
                (620, 198, s * 96),
                (613, 199, s * 103),
                (594, 201, s * 108),
            ],
            0.83,
        )
        for z in [23, 89]:
            rail(black, (624, 212, s * z), (635 - z / 20, 212, s * z), 1.45, 10)


def wheels():
    for s in [-1, 1]:
        for c in axles:
            module(("Front" if c == 162 else "Rear") + " wheel " + str(s))

            def point(t, pr):
                r, z = pr
                return (c + r * cos(2 * pi * t), 226 + r * sin(2 * pi * t), z * s)

            def spin(mat, profile, n=36):
                patch(mat, steps(n), profile, point)

            spin(
                rubber,
                [
                    (31, 78),
                    (43, 78),
                    (49, 80),
                    (51, 83),
                    (52, 87),
                    (52, 102),
                    (51, 106),
                    (48, 109),
                    (43, 110),
                    (36, 110),
                    (33, 109),
                    (31, 107),
                    (31, 78),
                ],
                48,
            )
            for k in range(10):
                strip = [(51.23, 83), (52.08, 87), (52.12, 94), (52.08, 102), (51.23, 106)]
                patch(
                    tread, steps(5), strip, lambda t, p: point((k + t) / 10, p), lambda t, p: ((p[1] - 83) / 23, t)
                )
            for r in (35, 45, 48):
                spin(rubber, [(r - 0.6, 109), (r, 110.5), (r + 0.6, 109)])
            spin(
                black,
                [
                    (0, 86),
                    (32, 86),
                    (33, 106),
                    (33, 109),
                    (32, 110),
                    (30, 110),
                    (29, 108),
                    (28, 103),
                    (25, 102),
                    (16, 106),
                    (14, 108),
                    (0, 108),
                ],
            )
            spin(alloy, [(31.9, 109.7), (32.2, 110.15), (32.45, 109.9)])
            for i in range(8):
                t = i / 8
                x, y, z = point(t, (22, 106))

                # Rolled edges around the ventilation apertures.
                def port(a, rz):
                    r, d = rz
                    return (
                        x + r * cos(2 * pi * a),
                        y + r * sin(2 * pi * a),
                        s * (d - 1.95 * cos(2 * pi * (a - t))),
                    )

                patch(black, steps(10), [(4.9, 104.3), (4.4, 105.1), (4, 104.85)], port)
                patch(
                    gap,
                    steps(10),
                    [(4, 104.87), (3.34, 104.6), (0, 104.45)],
                    port,
                    shade=lambda a, rz: 0.23 + rz[0] * 0.12,
                )
            spin(black, [(16, 105), (15, 109), (12, 110), (10, 108)])
            for k in range(5):
                x, y, z = point(k / 5, (11.9, 111))
                rail(alloy, (x, y, 108 * s), (x, y, z), 1.6, 6)
            spin(chrome, [(0, 107), (9, 107), (9, 111), (7.7, 113), (0, 113)], 16)
            spin(alloy, [(0, 113.1), (6.4, 113.1)], 16)


def interior():
    module("Chassis")
    soft(gap, (341, 235, 0), (486, 22, 136), 9, 1)
    soft(trim, (342, 205, 0), (234, 38, 198), 12, 1)
    # Closed front and rear bulkheads and inner wings.
    for cx, dx in [(160, 68), (531, 83)]:
        patch(
            gap, steps(8), [0, 1], lambda u, v: (cx + dx * (u * 2 - 1), 153 + 13 * (2 * u - 1) ** 4, 150 * v - 75)
        )
        for s in [-1, 1]:
            patch(
                trim, steps(10), [0, 1], lambda u, v: (cx + dx * (2 * u - 1), 149 + 66 * v, s * (76 + 5 * (1 - v)))
            )
    module("Radiator cradle")
    soft(trim, (99, 177, 0), (19, 66, 137), 6, 0)
    for y in [151, 162, 173, 184, 195]:
        rail(black, (87, y, -65), (87, y, 65), 2, 6)
    # Intake, cylinder cover, engine mounts, strut tower brace and battery.
    module("Powertrain")
    soft(black, (158, 162, 0), (82, 38, 82), 9)
    soft(trim, (154, 146, 0), (64, 10, 58), 7)
    for i in range(-2, 3):
        rail(black, (139, 140, i * 7), (175, 140, i * 7), 1.8, 6)
    soft(gap, (139, 152, -55), (35, 25, 25), 2)
    soft(black, (139, 140, -55), (36, 4, 26), 2)
    rail(red, (149, 140, -56), (149, 136, -56), 2.1)
    soft(trim, (125, 149, 53), (28, 22, 34), 4)
    tube(rubber, [(126, 146, 45), (126, 146, 28), (136, 145, 23), (141, 145, 23)], 5.3)
    for s in (-1, 1):
        rail(black, (165, 157, 66 * s), (165, 133, 66 * s), 9, 12)
        rail(alloy, (165, 133, 66 * s), (165, 132, 66 * s), 4, 10)
    tube(black, [(165, 132, -66), (188, 130, -51), (188, 129, 51), (165, 132, 66)], 2.5)
    for c in axles:
        module(("Front" if c == 162 else "Rear") + " suspension")
        rail(black, (c, 226, -92), (c, 226, 92), 5)
        for s in (-1, 1):
            rail(gap, (c, 226, 78 * s), (c, 226, 86 * s), 23, 24)
            rail(alloy, (c, 226, 86 * s), (c, 226, 87 * s), 22, 24)
            rail(black, (c, 226, 87 * s), (c, 226, 93 * s), 9, 12)
            soft(black, (c + 17, 226, 86 * s), (11, 21, 9), 4, 2)
    module("Firewall")
    soft(gap, (212, 172, 0), (21, 83, 182), 6, 0)
    module("Cargo floor")
    soft(trim, (534, 171, 0), (169, 88, 162), 16, 1)
    module("Dashboard")
    soft(trim, (239, 137, 0), (73, 31, 186), 9, 1)
    soft(black, (253, 122, 43), (24, 14, 47), 6, 1)
    tube(
        black,
        [(279 - 5 * sin(t * 2 * pi), 126 + 16 * sin(t * 2 * pi), 43 + 16 * cos(t * 2 * pi)) for t in steps(18)],
        1.7,
        6,
    )
    rail(black, (257, 142, 43), (279, 126, 43), 4)
    for s in [-1, 1]:
        module("Door cards " + str(s))
        for x in [297, 424]:
            soft(trim, (x, 168, 96 * s), (125, 85, 9), 7, 2)
            soft(seat, (x, 152, 90 * s), (104, 36, 5), 6, 2)
            soft(black, (x, 157, 86 * s), (69, 9, 10), 4, 1)
        for row, x in enumerate([320, 440]):
            module(("Rear" if row else "Front") + " seat " + str(s))
            soft(seat, (x - 16, 181, s * 47), (57, 18, 60), 7, 1)
            soft(seat, (x, 148, s * 47), (20, 68, 57), 9, 0)
            for d in [-10, 10]:
                rail(alloy, (x, 117, s * 47 + d), (x, 104, s * 47 + d), 1.35)
            soft(seat, (x, 99, s * 47), (18, 24, 35), 7, 0)
    module("Prisoner partition")
    for y in range(75, 142, 6):
        rail(black, (367, y, -85), (367, y, 85), 0.62, 4)
    for z in range(-84, 85, 7):
        rail(black, (367, 72, z), (367, 145, z), 0.59, 4)
    for y in (72, 145):
        rail(black, (367, y, -88), (367, y, 88), 2)
    module("Concealed light packs")
    for s in [-1, 1]:
        for x, y, sign in [(251, 109, -1), (587, 106, 1)]:
            soft(gap, (x, y, s * 54), (9, 10, 38), 2, 0)
            # Wedge foot follows the dash and rear parcel shelf.
            height = (122 if sign < 0 else 128) - (y + 4)
            soft(trim, (x, y + 4 + height * 0.5, s * 54), (10, height, 27), 2.5, 0)
            for i in range(6):
                z = s * (39 + i * 6)
                soft(led[int(s > 0)], (x + sign * 5, y, z), (2, 4.4, 5), 0.85, 0)


def roof_kit():
    """Low-profile detachable dual-bank light bar, relative to the bare roof."""
    module(accessory)
    x, y, _ = socket
    for side in (-1, 1):
        z = side * 67
        soft(black, (x, y + 0.42, z), (21, 5.4, 16), 3, 1)
        soft(black, (x, y - 3, z), (17, 4, 9), 2, 1)
    soft(black, (x, y - 6, 0), (29, 3.5, 182), 10, 1)
    soft(black, (x, y - 11, 0), (25, 9, 177), 10, 1)
    soft(black, (x, y - 15.7, 0), (29, 2.5, 182), 10, 1)
    for side in (-1, 1):
        m = led[int(side > 0)]
        # End warning lenses and transverse side-facing LED array.
        soft(m, (x, y - 11, side * 86.7), (21, 7.8, 7.4), 3, 1)
        for end in (-1, 1):
            for bank in range(3):
                z = side * (18 + bank * 25)
                soft(m, (x + end * 12.6, y - 11, z), (3.3, 7.1, 23.3), 2, 0)
                for i in range(-2, 3):
                    rail(m, (x + 14 * end, y - 11, z + i * 4), (x + 14.75 * end, y - 11, z + i * 4), 1.57, 8)
            # Fastener heads and the shallow ribs on the heat sink.
            for z in (25, 71):
                rail(alloy, (x + end * 8, y - 16, side * z), (x + end * 8, y - 17.3, side * z), 0.94, 6)
            for z in (2, 5, 80):
                rail(black, (x + end * 14, y - 8, side * z), (x + end * 14, y - 14, side * z), 0.8, 6)
        for i in range(-1, 2):
            rail(m, (x + 5 * i, y - 11, side * 90), (x + 5 * i, y - 11, side * 91), 1.8, 8)
        for i in (4, 8):
            rail(black, (x + side * i, y - 16.8, -61), (x + side * i, y - 16.8, 61), 0.52, 5)
    # Neutral optical cover and sealed perimeter.
    soft(lens, (x, y - 11, 0), (30.4, 7.8, 183), 10.5, 1)


badge = Image.open(ROOT / "art/reference/scpd/badge.png").convert("RGBA")
badge = badge.crop(badge.getchannel("A").point(lambda v: 255 * (v > 20)).getbbox())
badge.thumbnail((384, 512))
badge.save(OUT / "scpd.png", optimize=True)
sheet = Image.new("RGBA", (1024, 512))


def lettering(text, bounds, italic=True):
    font = ImageFont.truetype(
        "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold" + ("Italic" if italic else "") + ".ttf", 160
    )
    x, y, w, h = bounds
    mask = Image.new("L", (2600, 256))
    ImageDraw.Draw(mask).text((12, 0), text, font=font, fill=255)
    mask = mask.crop(mask.getbbox()).resize((w, h), Image.Resampling.LANCZOS)
    sheet.paste("#ffd474", (x, y, x + w, y + h), mask)


mark = badge.copy()
mark.thumbnail((229, 273))
sheet.alpha_composite(mark, (9, 6))
lettering("POLICE", (250, 28, 755, 132))
lettering("S T I X X   C I T Y", (307, 190, 638, 54), False)
lettering("214", (8, 320, 278, 136))
lettering("S C P D", (370, 319, 356, 50), False)
ink = texture(sheet, "PNG")
decal = material("Gold leaf", "ffffff", 0.26, 0.27, ink, [0.27, 0.23, 0.12], mask=True)
unit = material("Unit", "ffffff", 0.24, 0.3, ink, [0.24, 0.22, 0.1], mask=True)


def livery():
    for s in [-1, 1]:
        suffix = " L" if s > 0 else " R"
        for x, y, w, h, bounds in [
            (265, 182, 46, 53, (0, 0, 245, 287)),
            (377, 180, 153, 49, (246, 0, 1024, 287)),
            (563, 140, 37, 18, (0, 310, 300, 465)),
        ]:
            l, t, r, b = bounds
            # Split vinyl on the actual door gap. Its UVs remain continuous
            # when both doors are fitted and the decal travels with each door.
            for label, x0, x1 in [
                ("Front door", 230, 362.4),
                ("Rear door", 363.6, 495.4),
                ("Quarter panel", 496.7, 592),
            ]:
                left, right = max(x0, x - w / 2), min(x1, x + w / 2)
                if left >= right:
                    continue
                module(label + suffix)
                patch(
                    unit if t > 300 else decal,
                    steps(10),
                    steps(7),
                    lambda u, v: flank(s, lerp(left, right, u), y + (v - 0.5) * h, 0.67),
                    lambda u, v: (
                        lerp(l, r, 0.5 + s * (lerp(left, right, u) - x) / w) / 1024,
                        lerp(t, b, v) / 512,
                    ),
                )
        for offset in (0, 4.9):

            def stripe(x, v):
                y = curve(
                    x,
                    (129, 158),
                    (152, 153),
                    (170, 151),
                    (228, 148),
                    (365, 144),
                    (467, 142),
                    (483, 141),
                    (497, 138),
                    (521, 127),
                    (533, 124),
                    (546, 123),
                    (596, 122),
                )
                return flank(s, x, y + offset + v * min(1, (x - 129) / 25) * 2.35, 0.53)

            for label, span in [
                ("Front wing", [129, 152, 170, 190, 228.6]),
                ("Front door", [229.7, 249, 290, 340, 362.4]),
                ("Rear door", [363.6, 365, 400, 447, 467, 483, 495.4]),
                ("Quarter panel", [496.7, 510, 521, 533, 546, 569, 583, 596]),
            ]:
                module(label + suffix)
                patch(gold, span, [0, 1], stripe)
    module("Liftgate lettering")
    patch(
        decal,
        [0, 1],
        [0, 1],
        lambda u, v: (633.5, 162 + 8 * v, 15 - 30 * u),
        lambda u, v: ((366 + 364 * u) / 1024, (314 + 60 * v) / 512),
    )
    patch(
        decal,
        steps(8),
        [0, 1],
        lambda u, v: (636.6 - (2 * u - 1) ** 2, 131 + 14 * v, 39 - 78 * u),
        lambda u, v: ((247 + 775 * u) / 1024, (14 + 156 * v) / 512),
    )


bonnet()
for s in [-1, 1]:
    body_side(s)
cabin()
fascias()
wheels()
interior()
livery()
roof_kit()
export(OUT / "police-cruiser-214.glb")
if len(sys.argv) > 1:
    export(Path(sys.argv[1]), assembly=True)

board_vehicle(sheet)
