"""Open lots any neighborhood can use: parks, ball courts, a schoolhouse, a soccer field, a garden.

Local frame: centred on the lot, x across, z south. The market, park, playground, garden and plaza follow
Vesper's batch 2 pictures (vesper/): the painted boards and tiles are cut from them, the rest is built to match.
"""

from math import cos, pi, sin
from random import Random

from architecture import bays, entrance
from mesh import WHITE
from north_lots import bunting, court, fence
from public_realm import CREAM, IRON, bench, bin_, lamp, tree
from textures import window
from vesper_textures import place_uv
from walkups import walkup

LAWN = "dcdbc6"
PATH = "e8ddd0"
RED, BLUE, YELLOW = "b23a31", "2f5f97", "e0ab2f"
FLOWERS = ["d8566a", "e8a33a", "c94b32", "8a5aa8", "f0dfe2"]


def rail(m, w, d, gate=4.0, height=1.1, draw=fence):
    """Low fence round a lot, with a gate in the middle of all four sides."""
    for s in [-1, 1]:
        for q in [-1, 1]:
            run = (w - gate) / 2
            draw(m, q * (gate + run) / 2, s * d / 2, 0, run, height)
            run = (d - gate) / 2
            draw(m, s * w / 2, q * (gate + run) / 2, pi / 2, run, height)


def pickets(m, x, z, turn, length, height):
    """Black iron park fence."""
    with m.local(x, z, turn):
        m.solid("fence", 0, 0, length, 0.092, height)
        for y in [0.16, height - 0.2]:
            m.box(0, y, 0, length, 0.05, 0.045, "1f2423")
        n = round(length / 2.4)
        for k in range(n + 1):
            a = length * (k / n - 0.5)
            m.box(a, 0, 0, 0.08, height + 0.06, 0.08, "1f2423")
            m.beam((a, height + 0.06, 0), (a, height + 0.17, 0), 0.055, "1f2423", sides=4, end=0.01)
        n = round(length / 0.24)
        for k in range(n):
            a = length * ((k + 0.5) / n - 0.5)
            m.beam((a, 0.1, 0), (a, height, 0), 0.019, "1f2423", sides=3)


def tuft(m, x, y, z, size, col, rng, height=None):
    """Two crossed cards of leaves."""
    h = height or size
    for t in [rng.uniform(0, 1.5), rng.uniform(1.6, 3)]:
        with m.local(x, z, t):
            m.face([(-size / 2, y, 0), (size / 2, y, 0), (size / 2, y + h, 0), (-size / 2, y + h, 0)], col, "Leaves", (0.1, 0.1, 0.9, 0.9), (0.62, 0.62, 1, 1))


def flowerbed(m, x, z, w, d, rng, n):
    m.ground(x, 0.045, z, w, d, "5b4534", "Lawn")
    for _ in range(n):
        a, b = x + rng.uniform(-0.45, 0.45) * w, z + rng.uniform(-0.4, 0.4) * d
        h = rng.uniform(0.35, 0.6)
        tuft(m, a, 0.02, b, rng.uniform(0.5, 0.8), "a9c878", rng, h)
        for _ in range(3):
            p, q = a + rng.uniform(-0.2, 0.2), b + rng.uniform(-0.2, 0.2)
            m.beam((p, h - 0.06, q), (p, h + 0.03, q), 0.055, rng.choice(FLOWERS), sides=5, end=0.03)


def blooms(m, x, y, z, w, d, rng, n):
    """Leaves and flowers filling a planter."""
    for _ in range(n):
        a, b = x + rng.uniform(-0.44, 0.44) * w, z + rng.uniform(-0.42, 0.42) * d
        h = rng.uniform(0.4, 0.65)
        tuft(m, a, y - 0.05, b, rng.uniform(0.6, 0.9), "a9c878", rng, h)
        for _ in range(3):
            p, q = a + rng.uniform(-0.25, 0.25), b + rng.uniform(-0.25, 0.25)
            m.beam((p, y + h - 0.12, q), (p, y + h - 0.03, q), 0.055, rng.choice(FLOWERS), sides=5, end=0.03)


def pipe(m, a, b, r, col):
    m.beam(a, b, r, col, sides=5)


def playground(m, x, z):
    """Dome, swings, tower with a slide, spring horse and a sprinkler, on rubber tiles."""
    with m.local(x, z):
        m.ground(0, 0.036, 0, 10.4, 8.4, "3d3b3c", "Metal")
        for i in range(8):
            for j in range(6):
                if (i * 5 + j * 3) % 7 < 2:
                    m.ground(i * 1.3 - 4.55, 0.041, j * 1.4 - 3.5, 1.26, 1.36, "7d3b34" if (i + j) % 3 else "46505a", "Metal")
        # Swings: two splayed frames, a yellow bar, black seats on chains.
        for s in [-1, 1]:
            for q in [-1, 1]:
                foot, mid, top = (-2.5 + s * 2.05, 0, q * 0.95 - 2.3), (-2.5 + s * 1.99, 0.9, q * 0.6 - 2.3), (-2.5 + s * 1.9, 2.5, -2.3)
                pipe(m, foot, mid, 0.075, RED)
                pipe(m, mid, top, 0.07, BLUE)
            for a in [-0.25, 0.25]:
                m.beam((-2.5 + s * 0.85 + a, 2.5, -2.3), (-2.5 + s * 0.85 + a, 0.6, -2.3), 0.016, "5f5a50", sides=3)
            for a, h in [(-0.2, 0.57), (0, 0.53), (0.2, 0.57)]:
                m.box(-2.5 + s * 0.85 + a, h, -2.3, 0.22, 0.05, 0.26, "1d1d1f")
        m.beam((-4.45, 2.5, -2.3), (-0.55, 2.5, -2.3), 0.075, YELLOW, sides=6)
        m.solid("swings", -2.5, -2.3, 4.2, 1.9, 2.5)
        # Climbing dome.
        rings = [(1.75, 0, 8, 0), (1.5, 0.85, 8, 0.5), (0.85, 1.45, 8, 0), (0, 1.65, 1, 0)]

        def knot(k, i):
            r, y, n, off = rings[k]
            t = (i + off) * 2 * pi / 8
            return (-3 + r * cos(t), y, 2 + r * sin(t))

        for i in range(8):
            c = [RED, YELLOW, BLUE]
            pipe(m, knot(0, i), knot(0, i + 1), 0.045, BLUE)
            pipe(m, knot(0, i), knot(1, i), 0.045, c[i % 3])
            pipe(m, knot(0, i + 1), knot(1, i), 0.045, c[(i + 1) % 3])
            pipe(m, knot(1, i), knot(1, i + 1), 0.04, YELLOW if i % 2 else RED)
            pipe(m, knot(1, i), knot(2, i), 0.04, c[(i + 2) % 3])
            pipe(m, knot(1, i), knot(2, i + 1), 0.04, BLUE)
            pipe(m, knot(2, i), knot(2, i + 1), 0.04, c[i % 3])
            if i % 2 == 0:
                pipe(m, knot(2, i), knot(3, 0), 0.04, YELLOW)
        m.solid("dome", -3, 2, 3.4, 3.4, 1.6)
        # Tower: posts, deck, panels, a pitched roof; the steel slide runs south.
        with m.local(2.7, -1.6):
            for s in [-1, 1]:
                for q in [-1, 1]:
                    m.box(s * 0.7, 0, q * 0.7, 0.13, 2.75, 0.13, BLUE)
                m.box(s * 0.7, 1.55, 0, 0.06, 0.75, 1.2, YELLOW if s < 0 else RED)
                m.box(s * 0.7, 0.55, 0, 0.06, 0.7, 1.2, RED if s < 0 else YELLOW)
            m.box(0, 1.38, 0, 1.5, 0.12, 1.5, RED)
            for k in range(4):
                with m.local(0, 0, k * pi / 2):
                    m.face([(-1, 2.7, 1), (1, 2.7, 1), (0, 3.55, 0)], RED)
                    m.face([(1, 2.7, 1), (-1, 2.7, 1), (0, 3.55, 0)], "7d2923", shade=0.7)
            for k in range(5):
                m.box(0, 0.24 * k + 0.12, -1.65 + 0.2 * k, 0.9, 0.07, 0.26, "56504a")
            for s in [-1, 1]:
                pipe(m, (s * 0.5, 0.9, -1.75), (s * 0.5, 2.3, -0.75), 0.035, YELLOW)
                pipe(m, (s * 0.5, 0, -1.75), (s * 0.5, 0.9, -1.75), 0.035, YELLOW)
            path = [(0.75, 1.46), (1.1, 1.36), (2.5, 0.42), (3.0, 0.3)]
            for (a, h), (b, l) in zip(path, path[1:]):
                bed = [(-0.33, l, b), (0.33, l, b), (0.33, h, a), (-0.33, h, a)]
                m.face(bed, "c3c6c8")
                m.face(bed[::-1], "80766a", shade=0.6)
                for s in [-1, 1]:
                    side = [(s * 0.33, l - 0.05, b), (s * 0.33, h - 0.05, a), (s * 0.33, h + 0.2, a), (s * 0.33, l + 0.2, b)]
                    m.face(side, YELLOW)
                    m.face(side[::-1], YELLOW, shade=0.8)
        m.solid("slide", 2.7, -0.9, 1.7, 4.6, 2.7)
        # Spring horse.
        with m.local(0.55, 2.6, 0.5):
            for k in range(4):
                m.beam((0, 0.08 + k * 0.1, 0), (0, 0.14 + k * 0.1, 0), 0.13, RED, sides=8)
            m.box(0, 0.5, 0, 0.8, 0.34, 0.2, YELLOW)
            m.beam((0.32, 0.75, 0), (0.52, 1.12, 0), 0.12, YELLOW, sides=6)
            m.box(0.62, 1.02, 0, 0.36, 0.18, 0.17, YELLOW)
            m.beam((0.24, 0.84, 0), (0.42, 1.24, 0), 0.055, BLUE, sides=4)
            m.box(-0.05, 0.84, 0, 0.34, 0.07, 0.24, RED)
            m.beam((-0.4, 0.78, 0), (-0.62, 0.55, 0), 0.07, BLUE, sides=5, end=0.03)
            m.beam((0.4, 0.95, -0.26), (0.4, 0.95, 0.26), 0.03, RED, sides=5)
        m.solid("horse", 0.55, 2.6, 0.7, 0.7, 1.1)
        # Sprinkler.
        with m.local(4.4, 3.3):
            m.beam((0, 0, 0), (0, 0.1, 0), 0.26, BLUE, sides=8)
            m.beam((0, 0.1, 0), (0, 0.95, 0), 0.16, RED, sides=8)
            m.beam((0, 0.95, 0), (0, 1.16, 0), 0.2, YELLOW, sides=8, end=0.06)
            m.beam((-0.27, 0.76, 0), (0.27, 0.76, 0), 0.08, RED, sides=6)
        m.solid("sprinkler", 4.4, 3.3, 0.5, 0.5, 1.1)


def chess(m, x, z):
    """Stone chess table with two stools."""
    with m.local(x, z):
        m.box(0, 0, 0, 0.42, 0.72, 0.42, "a59b8c", "Stone")
        m.box(0, 0.72, 0, 1, 0.09, 1, "b6ab9a", "Stone")
        for i in range(6):
            for j in range(6):
                if (i + j) % 2:
                    m.ground(i * 0.12 - 0.3, 0.816, j * 0.12 - 0.3, 0.12, 0.12, "38332f", "Metal")
        for s in [-1, 1]:
            m.box(s * 0.92, 0, 0, 0.42, 0.46, 0.42, "a59b8c", "Stone")
        m.solid("table", 0, 0, 2.3, 1, 0.82)


def park(m, w, d, seed, play=True, sign=False):
    """Lawns behind iron railings, hexagon paths, flowers, chess tables, with a playground in one quarter."""
    rng = Random(seed)
    m.ground(0, 0.018, 0, w, d, LAWN, "Grass")
    m.ground(0, 0.031, 0, w, 3, PATH, "Pavers")
    m.ground(0, 0.034, 0, 3, d, PATH, "Pavers")
    m.ground(0, 0.037, 0, 7.4, 7.4, PATH, "Pavers")
    rail(m, w, d, draw=pickets)
    if play:
        playground(m, w * 0.26, -d * 0.27)
    for s in [-1, 1]:
        for q in [-1, 1]:
            bench(m, s * w * 0.18, q * 2.2, pi if q > 0 else 0)
            flowerbed(m, s * 5.4, q * (d / 2 - 1), 5.4, 1.2, rng, 9)
            for a, b in [(0.4, 0.4), (0.16, 0.36), (0.4, 0.17)]:
                if play and s > 0 and q < 0 and a < 0.4:
                    continue
                tree(m, s * w * a + rng.uniform(-0.8, 0.8), q * d * b, seed + round(a * 50) + s + 3 * q, 5.75)
    for k in [0, 1]:
        chess(m, -w * 0.27 + k * 3.2, d * 0.24)
    # Drinking fountain where the paths meet.
    with m.local(-2.6, 2.6):
        m.beam((0, 0, 0), (0, 0.12, 0), 0.24, "264a3b", sides=8)
        m.beam((0, 0.12, 0), (0, 0.82, 0), 0.11, "264a3b", sides=8)
        m.beam((0, 0.82, 0), (0, 0.98, 0), 0.14, "264a3b", sides=8, end=0.3)
        m.solid("fountain", 0, 0, 0.5, 0.5, 1)
    if sign:
        for turn in [0, pi]:
            with m.local(0, 0, turn):
                m.box(5.3, 0, d / 2 + 0.34, 5.4, 1.45, 0.4, "c3b294", "Stone", solid="wall")
                m.panel(5.3, 0.06, d / 2 + 0.548, 5.2, 1.36, WHITE, "Places", place_uv("park"))
                for k in range(8):
                    tuft(m, 3 + k * 0.66, 1.32, d / 2 + 0.36, 0.8, "a9c878", rng, 0.42)
    for s in [-1, 1]:
        lamp(m, s * 3, -s * 3, 0 if s > 0 else pi, True)
        bin_(m, s * w * 0.3, 2.2)


def ball_court(m, w, d, seed, sign=None):
    """A basketball court on a green."""
    m.ground(0, 0.012, 0, w, d, LAWN, "Grass")
    m.ground(0, 0.02, 0, min(35, w), d, PATH, "Paving")
    court(m, 0, 0, sign)
    for s in [-1, 1]:
        for q in [-1, 0, 1]:
            tree(m, s * (w / 2 - 2.6), q * (d / 2 - 3), seed + s * 3 + q, 5.75)
        lamp(m, s * 13, -d / 2 + 1.3, 0, True)
        bin_(m, s * 9, d / 2 - 1.6)


def school(m, w, d):
    """Two brick storeys with a deeper entrance. Its front faces +Z."""
    m.box(0, 0, 0, w, 7.6, d, "a7745c", "Brick", solid="school")
    m.box(0, 7.6, 0, w + 0.5, 0.45, d + 0.5, "bcb3a0", "Stone")
    m.box(0, 0, d / 2 + 0.75, 9, 4.6, 1.5, "bcb9aa", "Stone", solid="lobby")
    for span, turn in bays(m, w, d):
        n = round(span / 3.6)
        for k in range(n):
            a = (k - (n - 1) / 2) * span / n
            for y in [0.95, 4.65]:
                if turn == 0 and y < 3 and abs(a) < 5.4:
                    continue
                m.panel(a, y, 0.05, span / n - 0.8, 2.15, WHITE, "Glass", window("civic", k * 5 + int(y)))
            m.box(a + span / n / 2, 0, 0.08, 0.3, 7.6, 0.2, "8f6450", "Brick")
    for s in [-1, 1]:
        entrance(m, s * 1.25, 0, d / 2 + 1.52, 2.2, 2.8, IRON)
    m.box(0, 3.3, d / 2 + 1.56, 6.4, 0.9, 0.12, "31465a")
    m.beam((-12, 0, d / 2 + 3), (-12, 8.6, d / 2 + 3), 0.07, "b9b4a4")
    m.solid("flag", -12, d / 2 + 3, 0.2, 0.2)


def soccer(m, w, d):
    """A fenced pitch: turf, lines, two goals."""
    m.ground(0, 0.024, 0, w, d, "d6e0b0", "Grass")
    a, b = w / 2 - 1.6, d / 2 - 1.6
    for s in [-1, 1]:
        m.ground(0, 0.036, s * b, 2 * a, 0.1, CREAM, "Metal")
        m.ground(s * a, 0.036, 0, 0.1, 2 * b, CREAM, "Metal")
        m.ground(s * (a - 3.2), 0.036, 0, 0.1, b, CREAM, "Metal")
        for q in [-1, 1]:
            m.ground(s * (a - 1.6), 0.036, q * b / 2, 3.2, 0.1, CREAM, "Metal")
            m.box(s * a, 0, q * 1.6, 0.1, 2, 0.1, "e6e2d6")
        m.box(s * a, 1.95, 0, 0.1, 0.1, 3.3, "e6e2d6")
        m.solid("goal", s * (a + 0.3), 0, 0.7, 3.4, 2)
    m.ground(0, 0.037, 0, 0.1, 2 * b, CREAM, "Metal")
    for k in range(20):
        t = k * pi / 10
        with m.local(2.4 * cos(t), 2.4 * sin(t), pi / 2 - t):
            m.ground(0, 0.039, 0, 0.78, 0.1, CREAM, "Metal")
    rail(m, w, d, 3.2, 2.6)


def bed(m, x, z, kind, rng):
    """A raised bed of painted boards with one crop in it."""
    col = ["3f8f8a", "8a6340", "d3a23a"][kind % 3]
    m.box(x, 0, z, 3.2, 0.44, 1.4, col, solid="planter")
    m.ground(x, 0.445, z, 3.06, 1.26, "5b4534", "Lawn")
    for a in [-1.58, 1.58]:
        for b in [-0.68, 0.68]:
            m.box(x + a, 0, z + b, 0.1, 0.52, 0.1, "6d4c33")
    crop = kind % 4
    for i in range(5):
        for b in [-0.32, 0.32]:
            p, q = x + (i - 2) * 0.6 + rng.uniform(-0.08, 0.08), z + b
            if crop == 0:  # tomatoes on canes
                m.beam((p, 0.44, q), (p, 1.5, q), 0.015, "8d6b45", sides=3)
                tuft(m, p, 0.42, q, 0.72, "b7d488", rng, 0.95)
                for _ in range(2):
                    h = rng.uniform(0.7, 1.15)
                    a, c = p + rng.choice([-0.2, 0.2]), q + rng.uniform(-0.2, 0.2)
                    m.beam((a, h, c), (a, h + 0.09, c), 0.05, "c8321f", sides=6)
            elif crop == 1:  # corn
                m.beam((p, 0.44, q), (p, 1.95, q), 0.022, "6f8a3a", sides=3)
                tuft(m, p, 0.6, q, 0.42, "e2eeb0", rng, 1.45)
                m.beam((p, 1.9, q), (p, 2.15, q), 0.04, "d9b25a", sides=4, end=0.01)
            elif crop == 2:  # greens
                tuft(m, p, 0.38, q, 0.74, "9fc79a", rng, 0.5)
            else:  # flowers
                tuft(m, p, 0.4, q, 0.66, "b7d488", rng, 0.6)
                for _ in range(2):
                    a, c = p + rng.uniform(-0.2, 0.2), q + rng.uniform(-0.2, 0.2)
                    m.beam((a, 0.9, c), (a, 0.98, c), 0.07, rng.choice(FLOWERS), sides=5, end=0.03)


def shed(m, x, z):
    """Turquoise boards, yellow door and trim, a rusty tin roof."""
    with m.local(x, z):
        teal = "3d8b88"
        m.box(0, 0, 0, 3, 2.1, 2.2, teal, solid="shed")
        for k in range(8):
            m.box((k - 3.5) * 0.4, 0, 1.105, 0.03, 2.1, 0.02, "2f6f6d")
        for s in [-1, 1]:
            m.box(s * 1.47, 0, 1.08, 0.12, 2.1, 0.12, YELLOW)
            gable = [(s * 1.5, 2.1, 1.1), (s * 1.5, 2.1, -1.1), (s * 1.5, 2.85, 0)]
            m.face(gable if s > 0 else gable[::-1], teal)
            slope = [(-1.7, 2.02, s * 1.32), (1.7, 2.02, s * 1.32), (1.7, 2.92, 0), (-1.7, 2.92, 0)]
            m.face(slope if s > 0 else slope[::-1], "9a5a3c")
            m.face(slope[::-1] if s > 0 else slope, "4e3527", shade=0.6)
            for k in range(9):
                a = (k - 4) * 0.4
                m.beam((a, 2.04, s * 1.33), (a, 2.94, 0), 0.025, "b57350" if k % 3 else "7f8583", sides=3)
        m.box(0.7, 0, 1.12, 0.9, 1.85, 0.06, YELLOW)
        for h in [0.3, 1.4]:
            m.box(0.7, h, 1.16, 0.86, 0.1, 0.03, "b98420")
        m.box(-0.65, 0.95, 1.12, 0.95, 0.8, 0.06, YELLOW)
        m.panel(-0.65, 1.02, 1.156, 0.8, 0.66, WHITE, "Glass", window("carriage"))


def garden(m, w, d, seed):
    """Raised beds in rows, a painted shed and a few fruit trees behind a low fence with a painted board."""
    rng = Random(seed)
    m.ground(0, 0.018, 0, w, d, "b98f62", "Lawn")
    m.ground(0, 0.03, 0, w, 2.4, PATH, "Pavers")
    rail(m, w, d)
    rows = max(1, int((d / 2 - 2.5) / 3.2))
    cols = max(2, int((w / 2 - 2.5) / 4.4))
    n = 0
    for s in [-1, 1]:
        for q in [-1, 1]:
            for i in range(cols):
                for j in range(rows):
                    if s > 0 and q < 0 and i == cols - 1 and j == rows - 1:
                        continue
                    bed(m, s * (3.6 + i * 4.4), q * (3.2 + j * 3.2), n, rng)
                    n += 1
    shed(m, 3.6 + (cols - 1) * 4.4, -(3.2 + (rows - 1) * 3.2))
    for turn in [0, pi]:
        with m.local(0, 0, turn):
            m.box(4.1, 0.28, d / 2 + 0.09, 3.3, 1.0, 0.05, "8a7050")
            m.panel(4.1, 0.31, d / 2 + 0.12, 3.22, 0.94, WHITE, "Places", place_uv("garden"))
            # Sunflowers along the fence.
            for k in range(4):
                a, h = 6.4 + k * 0.7, rng.uniform(1.5, 1.95)
                if a > w / 2 - 0.4:
                    continue
                m.beam((a, 0, d / 2 - 0.35), (a, h, d / 2 - 0.35), 0.022, "5f7a37", sides=3)
                tuft(m, a, 0.3, d / 2 - 0.35, 0.55, "b7d488", rng, 0.9)
                m.beam((a, h, d / 2 - 0.36), (a, h + 0.02, d / 2 - 0.27), 0.2, "e8b02c", sides=9)
                m.beam((a, h + 0.01, d / 2 - 0.29), (a, h + 0.03, d / 2 - 0.24), 0.085, "4a3020", sides=7)
    for s in [-1, 1]:
        tree(m, s * (w / 2 - (2 if rows > 1 else 1.4)), d / 2 - 2, seed + s, 4.2)
        bench(m, s * 5, 1.9, pi)


def row_houses(m, w, d, seed):
    """Two rows of narrow attached houses, back to back across shared yards."""
    rng = Random(seed)
    n = round(w / 6.8)
    step = w / n
    m.ground(0, 0.02, 0, w, d - 24, LAWN, "Grass")
    for s in [-1, 1]:
        for k in range(n):
            x = (k - (n - 1) / 2) * step
            walkup(m, x, s * (d / 2 - 5.5), step - 0.04, 11, 0 if s > 0 else pi, rng.choice([1, 2, 2]), seed + 7 * k + s, None, iron=False)
    fence(m, 0, 0, 0, w, 1.6)
    for k in range(3):
        tree(m, (k - 1) * w * 0.3, 2.6 if k % 2 else -2.6, seed + k, 5)


def talavera(m, x, z, size, height, seed):
    """A tiled planter with a small citrus tree and red flowers."""
    rng = Random(seed)
    with m.local(x, z):
        m.box(0, 0, 0, size, height, size, "3a3f63", solid="planter")
        for k in range(4):
            with m.local(0, 0, k * pi / 2):
                m.panel(0, 0, size / 2 + 0.006, size, height, WHITE, "Places", place_uv("tile"))
        m.box(0, height, 0, size + 0.08, 0.06, size + 0.08, "8c4a34")
        m.ground(0, height + 0.065, 0, size - 0.2, size - 0.2, "4d3a2c", "Lawn")
        m.beam((0, height, 0), (0.05, height + 1.3, 0), 0.1, "5f4a38", sides=6, end=0.07)
        for k in range(5):
            t = k * 2.5
            r = 0.45 if k else 0
            tuft(m, r * cos(t), height + 1.0 + 0.12 * (k % 3), r * sin(t), 1.5, "d4e39a", rng, 1.35)
            for _ in range(2):
                a, h = rng.uniform(0, 6.28), height + rng.uniform(1.3, 2.1)
                m.beam((0.62 * cos(a), h, 0.62 * sin(a)), (0.62 * cos(a), h + 0.11, 0.62 * sin(a)), 0.065, "e8862a", sides=5)
        for k in range(10):
            a, b = rng.uniform(-0.4, 0.4) * size, rng.uniform(-0.4, 0.4) * size
            tuft(m, a, height, b, 0.4, "a9c878", rng, 0.32)
            m.beam((a, height + 0.24, b), (a, height + 0.34, b), 0.07, "d2402c", sides=5, end=0.04)


def tile_fountain(m, x, z):
    """Eight-sided tiled basin with two stone bowls."""
    with m.local(x, z):
        r, h = 1.45, 0.6
        side = 2 * r * sin(pi / 8)
        for k in range(8):
            with m.local(0, 0, k * pi / 4):
                front = r * cos(pi / 8)
                m.panel(0, 0, front, side, h, WHITE, "Places", place_uv("tile"))
                m.face([(-side / 2, h, front), (side / 2, h, front), (side / 2 * 0.84, h, front * 0.84), (-side / 2 * 0.84, h, front * 0.84)], "c98d6a", "Stone")
                m.face([(0, 0.46, 0), (-side / 2 * 0.84, 0.46, front * 0.84), (side / 2 * 0.84, 0.46, front * 0.84)], "4f8f98")
        m.beam((0, 0.3, 0), (0, 1.05, 0), 0.2, "c9b08e", "Stone", 8)
        m.beam((0, 0.95, 0), (0, 1.12, 0), 0.25, "c9b08e", "Stone", 8, 0.72)
        m.beam((0, 1.1, 0), (0, 1.62, 0), 0.11, "c9b08e", "Stone", 8)
        m.beam((0, 1.55, 0), (0, 1.68, 0), 0.12, "c9b08e", "Stone", 8, 0.38)
        m.beam((0, 1.66, 0), (0, 1.95, 0), 0.05, "bfe0e4", sides=5, end=0.02)
        m.solid("fountain", 0, 0, 2.9, 2.9, 1)


def plaza(m, w, d, seed):
    """A small terracotta square: tiled fountain, tiled planters with citrus trees, paper flags overhead."""
    m.ground(0, 0.02, 0, w, d, "ffffff", "Terracotta")
    n = max(2, round(w / 7.5))
    for k in range(n):
        x = (k - (n - 1) / 2) * w / n
        if abs(x) < 0.1:
            tile_fountain(m, x, 0.4)
        else:
            talavera(m, x, 0.6, 1.9, 0.72, seed + k)
        bench(m, x, 3.2, pi)
    for s in [-1, 1]:
        lamp(m, s * w / n / 2 * (n % 2 or 2), -d / 2 + 0.7, 0, True)
        bin_(m, s * (w / 2 - 1), d / 2 - 1)
        for q in [-1, 1]:
            m.box(s * (w / 2 - 0.4), 0, q * (d / 2 - 0.5), 0.09, 3.7, 0.09, "5a4636", solid="pole")
    for s in [-1, 1]:
        a = w / 2 - 0.4
        b = d / 2 - 0.5
        bunting(m, (-a, 3.65, s * b), (0, 3.65, -s * 0.2), 0.4, 14, 1)
        bunting(m, (0, 3.65, -s * 0.2), (a, 3.65, -s * b), 0.4, 14, 2)
