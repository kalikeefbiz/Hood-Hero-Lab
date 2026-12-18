"""Shared kerbs, street furniture and street trees for the central and north districts."""

from math import cos, pi, sin
from random import Random

from mesh import WHITE
from textures import sign

IRON = "31363b"
BRONZE = "84613c"
CREAM = "e0d1b6"


def placard(m, x, y, z, w, h, index, trim=IRON):
    m.box(x, y, z, w + 0.12, h + 0.12, 0.12, trim)
    m.panel(x, y + 0.06, z + 0.064, w, h, WHITE, "Lettering", sign(index))


def lamp(m, x, z, direction, classic=False):
    with m.local(x, z, direction):
        m.solid("lamp", 0, 0, 0.34, 0.34)
        m.beam((0, 0, 0), (0, 0.52, 0), 0.21, IRON, end=0.14)
        m.beam((0, 0.52, 0), (0, 5.85, 0), 0.105, IRON, end=0.068)
        m.beam((0, 5.32, 0), (0, 6.03, 1.25), 0.045, IRON, sides=4)
        m.beam((0, 5.85, 0), (0, 6.14, 0.78), 0.073, IRON)
        m.beam((0, 6.14, 0.78), (0, 6.14, 2.05), 0.063, IRON)
        m.box(0, 6.08, 2, 0.38, 0.16, 0.85, IRON)
        m.box(0, 6.025, 2, 0.31, 0.06, 0.72, "ffd992", "Bulb")
        a, b = m.transform(0, 2)
        m.lamps.append([round(a, 2), 6, round(b, 2)])
        if classic:
            m.beam((0, 3.45, 0), (0, 3.45, -0.63), 0.05, IRON)
            m.beam((0, 3.45, -0.63), (0, 3.92, -0.63), 0.15, "ffdfaa", "Bulb", end=0.245)
            m.beam((0, 3.92, -0.63), (0, 4.17, -0.63), 0.28, IRON, end=0.04)
            for h in [0.57, 3.39, 4.4, 5.81]:
                m.beam((0, h, 0), (0, h + 0.09, 0), 0.134, BRONZE)


def tree(m, x, z, seed, height=5):
    rng = Random(seed)
    with m.local(x, z):
        m.solid("tree", 0, 0, 0.49, 0.49)
        m.ground(0, 0.012, 0, 1.56, 1.56, "625547", "Lawn")
        for s in [-1, 1]:
            m.box(0.77 * s, 0, 0, 0.07, 0.044, 1.6, IRON)
            m.box(0, 0, 0.77 * s, 1.5, 0.044, 0.07, IRON)
        m.beam((0, 0, 0), (0.06, height * 0.73, 0), 0.19, "503e30", end=0.099)
        for k in range(6):
            a = k * 2.4
            r = rng.uniform(0.85, 1.44) if k else 0
            h = height + rng.uniform(-0.7, 0.65) if k else height + 1
            dx, dz = cos(a) * r, sin(a) * r
            m.beam((0.04, height * 0.51, 0), (dx, h, dz), 0.082, "46382c", sides=4, end=0.021)
            with m.local(dx, dz, a):
                for side in [0, pi / 2]:
                    with m.local(0, 0, side):
                        w = rng.uniform(1.12, 1.75)
                        m.face(
                            [(-w, h - w, 0.4), (w, h - w, 0.4), (w, h + w, -0.42), (-w, h + w, -0.42)],
                            rng.choice([WHITE, "ebd783", "b6cc9a"]),
                            "Leaves",
                            (0, 0, 1, 1),
                            (0.5, 0.5, 1, 1),
                        )
                m.ground(0, h, 0, 2.25, 2.25, "dcdeae", "Leaves", (0, 0, 1, 1))


def bench(m, x, z, turn=0):
    with m.local(x, z, turn):
        m.solid("bench", 0, 0, 2.13, 0.63)
        for k in range(4):
            m.box(0, 0.415, 0.23 - k * 0.15, 2.1, 0.065, 0.13, "96603c")
        for k in range(3):
            m.box(0, 0.57 + k * 0.135, -0.27, 2.1, 0.107, 0.055, "835036")
        for i in [-0.8, 0.8]:
            m.box(i, 0, 0, 0.095, 0.43, 0.48, IRON)
            m.box(i, 0.38, -0.31, 0.075, 0.56, 0.08, IRON)
            m.box(i, 0.48, 0.2, 0.055, 0.2, 0.055, IRON)
            m.box(i, 0.67, -0.04, 0.075, 0.053, 0.57, IRON)


def bin_(m, x, z):
    m.solid("bin", x, z, 0.61, 0.61)
    m.beam((x, 0, z), (x, 0.89, z), 0.32, "35413e", sides=9, end=0.38)
    m.beam((x, 0.87, z), (x, 0.98, z), 0.395, IRON, sides=9)
    m.beam((x, 0.98, z), (x, 0.99, z), 0.28, "10141a", sides=9)


def bollard(m, x, z):
    m.solid("bollard", x, z, 0.24, 0.24)
    m.beam((x, 0, z), (x, 0.94, z), 0.127, IRON, end=0.093)
    m.beam((x, 0.78, z), (x, 0.85, z), 0.11, "efbc62")


def signal(m, x, z, turn, index):
    with m.local(x, z, turn):
        m.solid("signal", 0, 0, 0.29, 0.29)
        m.beam((0, 0, 0), (0, 6.2, 0), 0.135, IRON, end=0.087)
        m.beam((0, 5.95, 0), (4.6, 5.95, 0), 0.085, IRON)
        m.beam((0, 5.22, 0), (1.46, 5.95, 0), 0.047, IRON, sides=4)
        placard(m, 1.45, 4.94, 0, 2.2, 0.49, index)
        m.box(4.3, 4.62, 0, 0.53, 1.34, 0.38, "bf8429")
        for s in (1, -1):
            if s == 1:
                m.panel(4.3, 4.66, 0.2, 0.44, 1.24, "252928")
            for j, col in enumerate(["37c798", "594739", "683536"]):
                h = 4.89 + 0.39 * j
                m.beam((4.3, h, 0.19 * s), (4.3, h, 0.26 * s), 0.148, col, sides=8)
                m.box(4.3, h + 0.15, 0.29 * s, 0.34, 0.037, 0.23, IRON)


def shelter(m, x, z, turn, index=21):
    with m.local(x, z, turn):
        m.box(0, 0, -0.86, 5.55, 2.47, 0.12, IRON, solid="shelter")
        for s in [-1, 1]:
            m.box(2.7 * s, 0, 0.105, 0.1, 2.5, 1.81, IRON, solid="shelter")
            m.panel(s * 1.23, 0.45, -0.79, 2.33, 1.78, WHITE, "Glass", (0.01, 0.01, 0.119, 0.119))
        m.box(0, 2.45, 0.06, 5.96, 0.23, 2.38, IRON)
        m.box(0, 2.39, 0.76, 4.85, 0.07, 0.12, CREAM, "Bulb")
        placard(m, 0, 2.25, 1.29, 2.43, 0.54, index)
        bench(m, -0.56, -0.33)


def segment(m, x, z, turn, length, north=False):
    # Two-lane road. At intersections the adjoining block supplies the asphalt.
    with m.local(x, z, turn):
        covered = worn_road(m, length)
        m.level(0, 0, length, 9.4, -0.15)
        for s in (-1, 1):
            m.ground(0, -0.142, s * 0.108, length, 0.085, "dfb35b", "Metal")
            m.ground(0, -0.143, s * 4.48, length, 0.117, "cbc3b4", "Metal")
            m.ground(0, -0.141, s * 4.07, length, 0.063, "b6aca0", "Metal")
            for a in range(-int(length / 2) + 4, int(length / 2) - 2, 6):
                m.ground(a, -0.141, s * 2.46, 2.7, 0.093, "ded5c3", "Metal")
        for a in (-length / 2 + 1.45, length / 2 - 1.45):
            for k in range(10):
                m.ground(a, -0.135, -4.05 + k * 0.9, 2.55, 0.46, "aca89c" if covered else "d5cdb8", "Metal")
            m.ground(a - 1.75 * (1 if a > 0 else -1), -0.137, 0, 0.19, 9.1, "d1c7b8", "Metal")
        for s in [-1, 1]:
            a = s * length * 0.22
            m.ground(a, -0.132, 4.28 * s, 0.86, 0.49, IRON, "Metal")
            for k in range(6):
                m.ground(a - 0.33 + k * 0.126, -0.128, 4.28 * s, 0.055, 0.41, "74716d", "Metal")


def pavement(m, x, z, w, d):
    m.box(x, -0.165, z, w, 0.165, d, WHITE, "Paving")
    for dx, dz, width, dep in [(w / 2 - 0.135, 0, 0.27, d), (0, d / 2 - 0.135, w - 0.54, 0.27)]:
        for s in [-1, 1]:
            m.ground(x + dx * s, 0.006, z + dz * s, width, dep, "d1c9bf", "Stone")


def street_grid(m, x0, x1, z0, z1, left, above):
    # A block owns its north and west streets, including their intersection.
    w, d = x1 - x0, z1 - z0
    x, z = (x0 + x1) / 2, (z0 + z1) / 2
    pavement(m, x, z, w, d)
    if above:
        segment(m, x, z0 - 4.7, 0, w)
    if left:
        segment(m, x0 - 4.7, z, pi / 2, d)
    if left and above:
        under = m.name.startswith("nawf") and (
            (abs(z0 + 295.3) < 0.01 and 15 <= x0 <= 265)
            or ((abs(x0 - 15) < 0.01 or abs(x0 - 264.7) < 0.01) and z0 > -296)
        )
        m.ground(x0 - 4.7, -0.15, z0 - 4.7, 9.4, 9.4, "99979b" if under else "cbcace", "Road")
        m.level(x0 - 4.7, z0 - 4.7, 9.4, 9.4, -0.15)


def manhole(m, x, z):
    with m.local(x, z):
        for radius, height, color in [
            (0.47, -0.137, "514c47"),
            (0.41, -0.134, "27282a"),
            (0.37, -0.131, "464344"),
        ]:
            m.beam((0, -0.149, 0), (0, height, 0), radius, color, sides=12)
        for s in range(-2, 3):
            m.ground(0, -0.125, s * 0.113, 0.58 - abs(s) * 0.068, 0.046, "272829", "Metal")


def hydrant(m, x, z):
    with m.local(x, z):
        m.solid("hydrant", 0, 0, 0.52, 0.34)
        for y, r, h, c, t in [
            (0, 0.175, 0.63, "9b3022", 0.15),
            (0.63, 0.197, 0.063, "c2422c", 0.197),
            (0.693, 0.179, 0.134, "ad3225", 0.08),
            (0.825, 0.065, 0.081, IRON, 0.065),
        ]:
            m.beam((0, y, 0), (0, y + h, 0), r, c, sides=8, end=t)
        for s in [-1, 1]:
            m.beam((0, 0.46, 0), (s * 0.24, 0.46, 0), 0.088, "ae3e29")
            m.beam((s * 0.24, 0.46, 0), (s * 0.29, 0.46, 0), 0.11, BRONZE)


def newsrack(m, x, z, turn):
    with m.local(x, z, turn):
        m.solid("rack", 0, 0, 1.46, 0.51)
        for i in [-1, 1]:
            a = i * 0.363
            c = "234861" if i < 0 else "b35b31"
            m.box(a, 0, 0, 0.44, 0.57, 0.4, c)
            m.box(a, 0.57, 0, 0.675, 0.81, 0.5, c)
            m.panel(a, 0.65, 0.254, 0.51, 0.54, "d4cdbd")
            m.panel(a, 0.81, 0.256, 0.44, 0.23, "554a43")
            for k in range(3):
                m.panel(a, 0.682 + k * 0.036, 0.258, 0.43, 0.014, IRON)
            m.panel(a, 1.09, 0.258, 0.44, 0.045, "8f3025")
            m.box(a, 1.27, 0.28, 0.44, 0.031, 0.06, IRON)


def contact(m):
    # Soft baked contact over the paving, with no extra textures or transparent draws.
    for w in m.walls:
        label = w["id"].split("-")[3]
        if label in ("column", "railing", "flag", "entry"):
            continue
        x0, x1, z0, z1 = [w[k] for k in ("x0", "x1", "z0", "z1")]
        width = min(0.82, 0.23 + 0.055 * min(x1 - x0, z1 - z0))
        y = 0.0125
        if label in ("lamp", "signal", "hydrant", "bollard"):
            width = 0.19
        ring = [(x0, z1), (x1, z1), (x1, z0), (x0, z0)]
        outer = [
            (x0 - width, z1 + width),
            (x1 + width, z1 + width),
            (x1 + width, z0 - width),
            (x0 - width, z0 - width),
        ]
        for i in range(4):
            points = [outer[i - 1], outer[i], ring[i], ring[i - 1]]
            m.face([(x, y, z) for x, z in points], WHITE, "Paving", (0, 0, 1, 0.17), (1, 1, 0.38, 0.38))


def worn_road(m, length):
    """Crowned asphalt, rain-darkened gutters and tyre wear, with continuous tile UVs."""
    x, z = m.transform(0, 0)
    under = m.name.startswith("nawf") and (
        (abs(z + 300) < 0.01 and 10 < x < 260) or ((abs(x - 10.3) < 0.01 or abs(x - 260) < 0.01) and z > -300)
    )
    value = 0.52 if under else 0.89
    edges = [
        (-4.7, 0.44),
        (-4.23, 0.59),
        (-3.56, 0.92),
        (-3.22, 0.71),
        (-2.3, 0.98),
        (-1.54, 0.74),
        (-0.87, 0.95),
        (0, 0.87),
        (0.89, 0.98),
        (1.55, 0.78),
        (2.32, 0.97),
        (3.32, 0.68),
        (3.88, 0.86),
        (4.31, 0.51),
        (4.7, 0.36),
    ]
    for (a, u), (b, v) in zip(edges, edges[1:]):
        m.ground(
            0,
            -0.15,
            (a + b) / 2,
            length,
            b - a,
            "e1e0e2",
            "Road",
            (0, (a + 4.7) / 4, length / 4, (b + 4.7) / 4),
            (value * v, value * v, value * u, value * u),
        )
    rng = Random(round(379 * x + 453 * z))
    for side in (-1, 1):
        # Ragged resurfacing marks, kept inside the parking lane and clear of the stripes.
        for k in range(3):
            a = rng.uniform(-length * 0.32, length * 0.32)
            b = side * rng.uniform(3.62, 3.91)
            span = rng.uniform(0.47, 1.77)
            for i in range(5):
                width = span / 2.5
                dx = a - span + i * width
                lo = b - rng.uniform(0.05, 0.29)
                hi = b + rng.uniform(0.08, 0.25)
                m.ground(
                    dx,
                    -0.146,
                    (lo + hi) / 2,
                    width,
                    hi - lo,
                    "99918a",
                    "Road",
                    (
                        (dx + length / 2 - width / 2) / 4,
                        (lo + 4.7) / 4,
                        (dx + length / 2 + width / 2) / 4,
                        (hi + 4.7) / 4,
                    ),
                    0.8 * value,
                )
    return under


def service_alley(m, x, z, turn, length):
    with m.local(x, z, turn):
        a = length * 0.27
        m.box(a, 0, 0, 2.26, 1.34, 1.39, "3a524c", solid="dumpster")
        m.box(a, 1.34, 0, 2.36, 0.16, 1.47, "313839")
        for k in range(6):
            m.box(a - 1 + k * 0.4, 0.16, 0.701, 0.071, 1.02, 0.062, "293e39")
        for s in [-1, 1]:
            m.box(a + s * 1.15, 0.69, 0.16, 0.17, 0.22, 0.47, "293e39")
        m.box(a, 0.67, 0.77, 0.69, 0.29, 0.048, "c09a55")
        for k in range(4):
            m.panel(a, 0.716 + 0.057 * k, 0.798, 0.56, 0.026, "493f31")
        # Stacked return pallets at the opposite end.
        m.solid("pallets", -a, 0, 1.54, 1.13)
        for k in range(3):
            for s in [-1, 0, 1]:
                m.box(-a + s * 0.65, k * 0.18, 0, 0.13, 0.16, 1.1, "765236")
            for i in range(6):
                m.box(-a, k * 0.18 + 0.143, -0.5 + i * 0.2, 1.54, 0.047, 0.16, "ae865e")


def traffic_cabinet(m, x, z, turn):
    with m.local(x, z, turn):
        m.box(0, 0, 0, 1.01, 0.18, 0.72, "9e988b", "Stone", solid="cabinet")
        m.box(0, 0.18, 0, 0.89, 1.29, 0.61, "606a67")
        m.box(0, 1.47, 0, 0.99, 0.092, 0.69, "414544")
        m.panel(0, 0.27, 0.312, 0.78, 1.09, "84887f")
        for k in range(6):
            m.panel(0, 0.39 + k * 0.049, 0.319, 0.61, 0.027, "3a4444")
        m.panel(-0.124, 1, 0.324, 0.36, 0.21, "d2a355")
        m.box(0.29, 0.81, 0.34, 0.06, 0.25, 0.046, "363738")
