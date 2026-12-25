"""Open lots any neighborhood can use: parks, ball courts, a schoolhouse, a soccer field, a garden.

Local frame: centred on the lot, x across, z south. Simple on purpose, until there are reference images.
"""

from math import cos, pi, sin
from random import Random

from architecture import bays, entrance
from mesh import WHITE
from north_lots import court, fence
from public_realm import CREAM, IRON, bench, bin_, lamp, tree
from textures import window
from walkups import walkup

LAWN = "b6b290"
PATH = "cebfa7"


def rail(m, w, d, gate=4.0, height=1.1):
    """Low fence round a lot, with a gate in the middle of all four sides."""
    for s in [-1, 1]:
        for q in [-1, 1]:
            run = (w - gate) / 2
            fence(m, q * (gate + run) / 2, s * d / 2, 0, run, height)
            run = (d - gate) / 2
            fence(m, s * w / 2, q * (gate + run) / 2, pi / 2, run, height)


def playground(m, x, z):
    with m.local(x, z):
        m.ground(0, 0.03, 0, 10, 8, "8a5a3c", "Metal")
        # Swings: two A-frames, a bar, two seats.
        for s in [-1, 1]:
            for q in [-1, 1]:
                m.beam((-2.4 + s * 1.9, 0, q * 0.9 - 1.6), (-2.4 + s * 1.9, 2.5, -1.6), 0.05, "3f6a86", sides=5)
            for a in [-0.25, 0.25]:
                m.beam((-2.4 + s * 0.8 + a, 2.5, -1.6), (-2.4 + s * 0.8 + a, 0.6, -1.6), 0.014, IRON, sides=3)
            m.box(-2.4 + s * 0.8, 0.56, -1.6, 0.56, 0.05, 0.24, "2b2b2d")
        m.beam((-4.3, 2.5, -1.6), (-0.5, 2.5, -1.6), 0.05, "3f6a86", sides=6)
        m.solid("swings", -2.4, -1.6, 4, 1.9, 2.5)
        # Slide and its platform.
        m.box(2.6, 1.5, -1.4, 1.5, 0.1, 1.5, "b5452f")
        for s in [-1, 1]:
            for q in [-1, 1]:
                m.box(2.6 + s * 0.7, 0, -1.4 + q * 0.7, 0.08, 2.5, 0.08, "3f6a86")
        m.face([(2.25, 0.25, 2.2), (2.95, 0.25, 2.2), (2.95, 1.6, -0.65), (2.25, 1.6, -0.65)], "d9a237")
        m.face([(2.95, 0.25, 2.2), (2.25, 0.25, 2.2), (2.25, 1.6, -0.65), (2.95, 1.6, -0.65)], "a97c26")
        m.solid("slide", 2.6, 0, 1.7, 4.5, 2.5)


def park(m, w, d, seed, play=True):
    """Lawn, crossing paths, trees and benches, with a playground in one quarter."""
    rng = Random(seed)
    m.ground(0, 0.018, 0, w, d, LAWN, "Lawn")
    m.ground(0, 0.031, 0, w, 3, PATH, "Paving")
    m.ground(0, 0.034, 0, 3, d, PATH, "Paving")
    rail(m, w, d)
    if play:
        playground(m, w * 0.26, -d * 0.27)
    for s in [-1, 1]:
        for q in [-1, 1]:
            bench(m, s * w * 0.18, q * 2.2, pi if q > 0 else 0)
            for a, b in [(0.4, 0.4), (0.16, 0.36), (0.4, 0.17)]:
                if play and s > 0 and q < 0 and a < 0.4:
                    continue
                tree(m, s * w * a + rng.uniform(-0.8, 0.8), q * d * b, seed + round(a * 50) + s + 3 * q, 5.75)
    for s in [-1, 1]:
        lamp(m, s * 3, -s * 3, 0 if s > 0 else pi, True)
        bin_(m, s * w * 0.3, 2.2)


def ball_court(m, w, d, seed, sign=None):
    """A basketball court on a green."""
    m.ground(0, 0.012, 0, w, d, LAWN, "Lawn")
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
                m.panel(a, y, 0.05, span / n - 0.8, 2.15, WHITE, "Glass", window(16 + k % 16))
            m.box(a + span / n / 2, 0, 0.08, 0.3, 7.6, 0.2, "8f6450", "Brick")
    for s in [-1, 1]:
        entrance(m, s * 1.25, 0, d / 2 + 1.52, 2.2, 2.8, IRON)
    m.box(0, 3.3, d / 2 + 1.56, 6.4, 0.9, 0.12, "31465a")
    m.beam((-12, 0, d / 2 + 3), (-12, 8.6, d / 2 + 3), 0.07, "b9b4a4")
    m.solid("flag", -12, d / 2 + 3, 0.2, 0.2)


def soccer(m, w, d):
    """A fenced pitch: turf, lines, two goals."""
    m.ground(0, 0.024, 0, w, d, "7f9a54", "Lawn")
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


def garden(m, w, d, seed):
    """Raised beds in rows, a shed and a few fruit trees behind a low fence."""
    rng = Random(seed)
    m.ground(0, 0.018, 0, w, d, "a89a78", "Lawn")
    m.ground(0, 0.03, 0, w, 2.4, PATH, "Paving")
    rail(m, w, d)
    rows = max(1, int((d / 2 - 2.5) / 3.2))
    cols = max(2, int((w / 2 - 2.5) / 4.4))
    for s in [-1, 1]:
        for q in [-1, 1]:
            for i in range(cols):
                for j in range(rows):
                    x, z = s * (3.6 + i * 4.4), q * (3.2 + j * 3.2)
                    if s > 0 and q < 0 and i == cols - 1 and j == rows - 1:
                        continue
                    m.box(x, 0, z, 3.2, 0.42, 1.4, "7a5a3e", solid="planter")
                    m.box(x, 0.42, z, 2.9, rng.uniform(0.15, 0.6), 1.1, rng.choice(["5f7a37", "708440", "4f6a34"]), "Lawn")
    x, z = 3.6 + (cols - 1) * 4.4, -(3.2 + (rows - 1) * 3.2)
    m.box(x, 0, z, 3, 2.3, 2.2, "7b4a35", solid="shed")
    m.box(x, 2.3, z, 3.4, 0.16, 2.6, IRON)
    for s in [-1, 1]:
        tree(m, s * (w / 2 - (2 if rows > 1 else 1.4)), d / 2 - 2, seed + s, 4.2)
        bench(m, s * 5, 1.9, pi)


def row_houses(m, w, d, seed):
    """Two rows of narrow attached houses, back to back across shared yards."""
    rng = Random(seed)
    n = round(w / 6.8)
    step = w / n
    m.ground(0, 0.02, 0, w, d - 24, LAWN, "Lawn")
    for s in [-1, 1]:
        for k in range(n):
            x = (k - (n - 1) / 2) * step
            walkup(m, x, s * (d / 2 - 5.5), step - 0.04, 11, 0 if s > 0 else pi, rng.choice([1, 2, 2]), seed + 7 * k + s, None, iron=False)
    fence(m, 0, 0, 0, w, 1.6)
    for k in range(3):
        tree(m, (k - 1) * w * 0.3, 2.6 if k % 2 else -2.6, seed + k, 5)


def plaza(m, w, d, seed):
    """A small paved square: planters with trees down the middle, benches and lamps between them."""
    m.ground(0, 0.02, 0, w, d, "c4b6a0", "Paving")
    n = max(2, round(w / 7.5))
    for k in range(n):
        x = (k - (n - 1) / 2) * w / n
        m.box(x, 0, 0.6, 2.6, 0.5, 2.6, "a08a6c", solid="planter")
        m.box(x, 0.5, 0.6, 2.3, 0.12, 2.3, "5f7a37", "Lawn")
        tree(m, x, 0.6, seed + k, 5)
        bench(m, x, 3.2, pi)
    for s in [-1, 1]:
        lamp(m, s * w / n / 2 * (n % 2 or 2), -d / 2 + 0.7, 0, True)
        bin_(m, s * (w / 2 - 1), d / 2 - 1)
