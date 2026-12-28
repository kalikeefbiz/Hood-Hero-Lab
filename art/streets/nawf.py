"""The Nawf. World frame is centred at (106,-248), just north of all three districts."""

import json
from math import pi
from random import Random

from downtown import depot
from elevated import bend, station, track, train
from green_lots import ball_court, blooms, garden, park, row_houses
from mesh import ROOT, WHITE, Block
from north_lots import community, court, fence, overhead, projects, tents
from public_realm import (
    bench,
    bin_,
    contact,
    hydrant,
    lamp,
    manhole,
    service_alley,
    signal,
    street_grid,
    traffic_cabinet,
    tree,
)
from walkups import label, walkup

XS = [-40, 10.3, 60, 106, 152, 204, 260]
ZS = [-344, -300, -252, -210, -162]
ROWS = ["North End", "Nawf Avenue", "Union Street", "Mason Street", "Freeman Boulevard", "Kirkwood North"]


# Lots that break up the brick: parks, courts, a garden and row houses (Keith, 2026-12-25).
GREEN = {
    (5, 3): lambda m, w, d, seed: park(m, w - 9, d - 9, seed),
    (1, 2): lambda m, w, d, seed: park(m, w - 9, d - 9, seed, sign=True),
    (3, 4): lambda m, w, d, seed: ball_court(m, w - 5, d - 9, seed, 26),
    (4, 1): lambda m, w, d, seed: ball_court(m, w - 5, d - 9, seed, 26),
    (7, 3): lambda m, w, d, seed: garden(m, w - 11, d - 9, seed),
    (6, 2): lambda m, w, d, seed: row_houses(m, w - 9, d - 9, seed),
    (1, 4): lambda m, w, d, seed: row_houses(m, w - 9, d - 9, seed),
}


def intervals(start, ends, finish):
    return list(zip([start] + [a + 4.7 for a in ends], [a - 4.7 for a in ends] + [finish]))


def el(m, i, j, z0, z1):
    if j == 2:
        if i == 2:
            bend(m, 22.3, -288, 0)
        if i == 6:
            bend(m, 248, -288, -pi / 2)
        a, b = max(22.3, XS[i - 1] if i else -82), min(248, XS[i] if i < 7 else 310)
        if b > a:
            mid = (a + b) / 2
            track(m, mid, -300, pi / 2, b - a, [a + 8 - mid, b - 8 - mid])
    if i in (2, 7) and j >= 2:
        x = XS[i - 1]
        a = -288 if j == 2 else z0 - 4.7
        b = z1 + 4.7 if j < 5 else -118
        mid = (a + b) / 2
        supports = [a + 8 - mid, b - 8 - mid]
        if i == 2 and j == 4:
            supports = [-4, 14]
        track(m, x, mid, 0, b - a, supports)
        # The eastern line ends here. The western one carries on over Kirkwood St (kirkwood_el.py).
        if j == 5 and i == 7:
            for dx in [-2, 2]:
                m.box(x + dx, 6.65, -118.44, 2.98, 0.66, 0.53, "9c4f2b")
                m.box(x + dx, 7.28, -118.44, 2.98, 0.18, 0.51, "e1c06f")
    if (i, j) == (4, 2):
        train(m, 124, -298.04, pi / 2)
    if (i, j) == (7, 4):
        train(m, 262, -202, 0)


def lot(m, i, j, x, z, w, d):
    seed = j * 81 + i * 13 + 4
    rng = Random(seed)
    k = (i, j)
    if k in GREEN:
        with m.local(x, z):
            GREEN[k](m, w, d, seed)
        return
    if k == (2, 4):
        # The memorial, yellow awning and fire escapes form a continuous corner frontage.
        walkup(m, 27.5, -186, 30, 16, -pi / 2, 4, 12, hero=True)
        walkup(m, 46.83, -186, 26, 8, pi / 2, 3, 75, ["laundry", "stairs", "shutter", "rosa"], iron=False)
        with m.local(17.05, -186.6, -pi / 2):
            overhead(m, 36)
        return
    if k == (3, 1):
        station(m)
        walkup(m, x, -328.24, w - 10, 15, 0, 4, seed, ["sound", "crown-braids", "stairs", "freeman"])
        return
    if k == (0, 4):
        community(m, x, z - 2)
        return
    if k == (1, 5):
        court(m, x, z)
        return
    if k == (7, 5):
        tents(m, x - 1, z)
        for s in [-1, 1]:
            tree(m, x + 14, z + s * 8, seed + s)
        return
    if k in [(5, 4), (6, 3), (6, 4), (3, 0), (5, 2), (0, 2)]:
        projects(m, x, z, w - 15, d - 14, rng.randint(8, 14), seed)
        for s in [-1, 1]:
            bench(m, x + s * 6, z + d / 2 - 4.6)
        return
    if k in [(0, 0), (7, 0), (4, 0), (7, 2), (1, 1)]:
        depot(m, x, z, w - 12, d - 14, 22)
        label(m, x, 5.09, z + d / 2 - 6.71, 8.2, 1.8, 15)
        return
    if k in [(2, 3), (4, 2), (0, 5)]:
        # Fenced pocket greens, with four open approaches.
        m.ground(x, 0.018, z, w - 10, d - 9, "dcdbc6", "Grass")
        m.ground(x, 0.031, z, w - 9, 3, "e8ddd0", "Pavers")
        m.ground(x, 0.034, z, 3, d - 8, "e8ddd0", "Pavers")
        for s in [-1, 1]:
            for q in [-1, 1]:
                tree(m, x + 9 * s, z + 8 * q, seed + q * s, 5.75)
                bench(m, x + 6 * s, z + 2 * q, pi if q == 1 else 0)
                fence(m, x + s * (w / 2 - 5), z + q * (d / 4 - 1.5), pi / 2, d / 2 - 7, 1.1)
                m.box(x + 5 * s, 0, z + 6 * q, 3.2, 0.55, 2.08, "9c856c", "Stone", solid="planter")
                m.ground(x + 5 * s, 0.555, z + 6 * q, 2.94, 1.85, "5b4534", "Lawn")
                blooms(m, x + 5 * s, 0.55, z + 6 * q, 2.9, 1.8, rng, 9)
        return
    # Shops along each building, the one it is known for first (storefronts.SHOPS). "stairs" is the flats' own door.
    fixed = {
        (4, 5): ["barber", "golden-bowl", "stairs", "coin-wash", "shutter"],
        (5, 5): ["deli", "hardware", "stairs", "crown-braids", "liquors"],
        (2, 5): ["star", "kirkwood-grocery", "stairs", "sound", "shutter"],
        (2, 2): ["gym", "north-end", "stairs", "mason-deli"],
        (6, 5): ["liquors", "fish", "stairs", "union-cuts", "star"],
        (1, 3): ["martinez", "rosa", "stairs", "shutter"],
        (3, 5): ["fish", "freeman", "stairs", "martinez"],
        (3, 3): ["repair", "mason-deli", "stairs", "laundry"],
        (6, 1): ["hardware", "north-end", "stairs", "golden-bowl", "rosa"],
        (4, 3): ["soto", "union-cuts", "stairs", "coin-wash"],
    }
    shop = fixed.get(k)
    if j == 0 or k in [(0, 1), (7, 3), (1, 0), (5, 1), (3, 4)]:
        # Narrow attached buildings with offset parapets and a through passage.
        for s in [-1, 1]:
            walkup(
                m,
                x + s * (w / 4 - 1.32),
                z,
                (w - 14.1) / 2,
                d - 11,
                0 if j == 0 or s > 0 else pi,
                rng.randint(2, 4),
                seed + s,
                shop if s < 0 else None,
                iron=s < 0,
            )
    elif (i + j) % 3 == 0 and shop is None:
        # A U court in front of a long residential slab.
        walkup(m, x, z - 4, w - 10, d - 18, 0, rng.randint(3, 6), seed, None, iron=True)
        for s in [-1, 1]:
            tree(m, x + s * 7, z + d * 0.5 - 6, seed)
            bench(m, x + s * 4.1, z + d * 0.5 - 6)
    else:
        # Rear service alley. Leave a continuous five-metre gap down the middle.
        depth = (d - 14.8) / 2
        for s in [-1, 1]:
            turn = 0 if s > 0 else pi
            active = s < 0 if j == 5 else s > 0
            width = w - (10 if active else 13.2)
            walkup(
                m,
                x,
                z + s * (depth / 2 + 2.48),
                width,
                depth,
                turn,
                rng.randint(2, 5),
                seed + s,
                shop if active else None,
                iron=active,
            )
        m.ground(x, 0.018, z, w - 7, 4.75, "c4b6aa", "Stone")
        service_alley(m, x, z + 1.47, pi, w - 9)


def build():
    streets = []
    for j, (z0, z1) in enumerate(intervals(-378, ZS, -118)):
        z = (z0 + z1) / 2
        for i, (x0, x1) in enumerate(intervals(-82, XS, 310)):
            x = (x0 + x1) / 2
            w, d = x1 - x0, z1 - z0
            m = Block(f"nawf-{j}-{i}", x, z)
            street_grid(m, x0, x1, z0, z1, i, j)
            el(m, i, j, z0, z1)
            lot(m, i, j, x, z, w, d)
            if j:
                for a in [x0 + 5, x1 - 5]:
                    lamp(m, a, z0 + 0.59, pi)
                if i and (i + j) % 3 == 0:
                    signal(m, x0 + 0.66, z0 + 0.61, pi, 16 + j % 4)
                if j != 2 or i not in [3, 4, 5, 6]:
                    hydrant(m, x0 + 2.95, z0 + 0.62)
                manhole(m, x + 1.43, z0 - 2.8)
                if (i, j) not in [(2, 4), (3, 2)]:
                    tree(m, x0 + 8, z0 + 2.03, i + j * 2)
                    bin_(m, x1 - 8, z0 + 2.61)
                    if i % 2 and j not in [1, 2]:
                        traffic_cabinet(m, x1 - 2.79, z0 + 2.71, pi)
            if i and i not in (2, 7):
                lamp(m, x0 + 0.55, z, -pi / 2)
                if (i, j) != (3, 1):
                    tree(m, x0 + 2, z1 - 6.2, i * 11 + j)
            if (i, j) not in [(3, 1), (2, 4)]:
                if j % 2:
                    with m.local(x, z1 - 0.91):
                        overhead(m, w)
                elif j != 0:
                    tree(m, x + 8, z1 - 1.4, i + j * 5)
            if j == 0:
                # Past the wall the city carries on as scenery (src/strip/cityEdge.ts).
                m.box(x, 0, -377.81, w, 0.94, 0.3, "86796d", "Stone", solid="boundary")
                fence(m, x, -377.6, 0, w, 2.62)
            for s in [-1, 1]:
                if (i == 0 and s == -1) or (i == 7 and s == 1):
                    dx = x + s * (w / 2 - 0.19)
                    m.box(
                        dx,
                        0,
                        z + (0.27 if j == 0 else 0),
                        0.34,
                        1.33,
                        d - (0.54 if j == 0 else 0),
                        "826f5c",
                        "Stone",
                        solid="boundary",
                    )
            # The adjacent western and eastern districts stop just short of their north
            # frame edges. Continue Kirkwood and the two eastern avenues to the seam.
            if j == 5:
                if i in (0, 1, 2):
                    a = max(x0, -62)
                    b = min(x1, 28)
                    if b > a:
                        m.ground((a + b) / 2, -0.041, -115, b - a, 6, "ddd6c3", "Paving")
                if i == 2:
                    m.ground(10.3, -0.15, -115, 7.4, 6, WHITE, "Road")
                    m.level(10.3, -115, 7.4, 6, -0.15)
                    for side in [-1, 1]:
                        m.ground(10.3 + side * 4.2, -0.008, -115, 1, 6, WHITE, "Paving")
                if i == 1:
                    m.ground(-40, -0.041, -115, 9.4, 6, "ddd6c3", "Paving")
                if i >= 5:
                    a = max(184, x0 - 9.4)
                    m.ground((a + x1) / 2, -0.041, -117, x1 - a, 2, "ddd6c3", "Paving")
            contact(m)
            rec = m.save("nawf")
            rec["name"] = ROWS[j] + " · " + str(i + 1)
            streets.append(rec)
    (ROOT / "src/strip/generated/nawf.json").write_text(json.dumps(streets, indent=2) + "\n")


if __name__ == "__main__":
    build()
