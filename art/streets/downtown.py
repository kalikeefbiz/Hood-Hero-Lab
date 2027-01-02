"""Downtown, between the Reservoir and Rio Gabriel. Run from any working directory."""

import json
from math import pi
from random import Random

from architecture import bays, commercial, entrance, hall, roof
from central import station, OLIVE, BRASS
from mesh import ROOT, WHITE, Block
from public_realm import (
    BRONZE,
    CREAM,
    IRON,
    bench,
    bin_,
    bollard,
    contact,
    hydrant,
    lamp,
    manhole,
    newsrack,
    pavement,
    placard,
    service_alley,
    shelter,
    signal,
    street_grid,
    traffic_cabinet,
    tree,
)
from textures import window


def precinct(m):
    station(m)
    with m.local(129, 31, pi):
        m.box(0, 3.98, 0, 26, 8.72, 20, "c2b7a5", "Stone")
        m.box(0, 12.61, 0, 26.42, .14, 20.42, IRON)
        m.box(0, 12.75, 0, 26.62, .35, 20.62, "d7d0bf", "Stone")
        roof(m, 24, 18, 13.1, Random(11))
        for span, turn in bays(m, 26, 20):
            n = int(span / 3)
            for k in range(n):
                x = (k - (n - 1) * 0.5) * (span - 1) / n
                for y in [1.08, 5.07, 9.12]:
                    if not turn and y < 2 and abs(x) < 5:
                        continue
                    m.panel(x, y, 0.036, 2.19, 2.54, WHITE, "Glass", window("civic", k * 5 + int(y)))
                    m.box(x, y - 0.2, 0.13, 2.48, 0.174, 0.35, "68665f")
                    if not turn:
                        # Recessed steel sash, transom and sill on the public facade.
                        for dx in [-1.095, 0, 1.095]:
                            m.box(x+dx,y,.071,.08,2.54,.08,"24282b")
                        for dy in [0,1.97,2.51]:
                            m.box(x,y+dy,.074,2.21,.085,.08,"24282b")
                m.box(x+1.5,0,.112,.42,12.7,.26,"d4cdbb","Stone")
                if not turn:
                    for j in range(1,10):
                        m.panel(x+1.5,j*1.29,.249,.42,.018,"706d62")
                    m.box(x+1.5,0,.145,.49,1.04,.33,"9c978c","Stone")
            for y in [4.14,8.19]:
                m.box(0, y, 0.08, span, 0.71, 0.21, OLIVE)
                m.box(0, y+.71, .11, span, .09, .24, "a49d8e","Stone")
        for x in [-1.45, 1.45]:
            entrance(m, x, 0, 10.78, walk_in=True)
        m.box(0, 3.58, 11.87, 11.8, .36, 3.48, OLIVE)
        m.box(0, 3.86, 11.87, 11.85, .08, 3.52, BRASS)
        m.box(0, 3.94, 13.06, 9.8, 1.29, .84, OLIVE)
        m.box(0, 4.7, 10.38, 5.8, 3.83, .56, OLIVE)
        for y in [3.98,5.17]:
            m.box(0,y,13.485,9.79,.035,.012,"988149")
        for x in [-2.8,2.8]:
            m.box(x,4.7,10.61,.045,3.83,.04,IRON)
        for x in [-3, -1, 1, 3]:
            m.box(x, 3.52, 12.4, .46, .08, .46, "ffe2a5", "Bulb")
        for x in [-4.93, 4.93]:
            m.box(x, 0, 13, 0.46, 3.72, 0.46, "aca594", "Stone", solid="pillar")
            m.box(x, 0, 13, .58, 1, .54, "aaa08b","Stone")
            m.box(x, 1, 13, .6, .04, .56, IRON)
            m.box(x, 1.95, 13.27, .34, 1.2, .18, IRON)
            m.box(x, 2.01, 13.38, .24, 1.08, .08, CREAM, "Bulb")
            m.light(x*.78,3.14,12.75)
        # Lit entrance reveals and transom bars at the front of the vestibule.
        for x in [-2.87,0,2.87]:
            m.box(x,0,10.8,.16,3.34,.14,IRON)
            m.box(x,.14,10.878,.047,3.02,.04,BRASS)
        for x in [-1.45,1.45]:
            m.box(x,3.22,10.82,2.86,.14,.21,IRON)
            m.box(x,3.42,10.85,1.7,.038,.16,CREAM,"Bulb")
            m.box(x,.009,10.97,2.55,.02,1.2,"484842")
        for i in range(-5, 6):
            if abs(i) != 1:
                bollard(m, i * 2.24, 14.18)


def depot(m, x, z, w, d, index):
    m.box(x, 0, z, w, 7.3, d, "bd9a79", "Brick", solid="depot")
    m.box(x, 7.3, z, w + 0.6, 0.37, d + 0.6, IRON)
    with m.local(x, z):
        for span, turn in bays(m, w, d):
            m.box(0, 4.7, 0.12, span + 0.29, 0.35, 0.25, "b18a61")
            if abs(turn) == pi / 2:
                for j in range(4):
                    m.panel(
                        (j - 1.5) * span / 4, 5.34, 0.06, span / 4 - 0.27, 1.55, WHITE, "Glass", window("civic", 3 + j * 5)
                    )
            else:
                for i in range(3):
                    a = (i - 1) * w * 0.29
                    m.panel(a, 0, 0.022, w * 0.235, 4.1, "b3b5ad", "Shutter")
                    m.box(a, 4.14, 0.37, w * 0.25, 0.24, 0.82, IRON)
                    m.box(a, 4, 0.55, 1.96, 0.12, 0.13, CREAM, "Bulb")
                    for side in [-1, 1]:
                        m.box(a + side * w * 0.123, 0, 0.33, 0.16, 0.94, 0.17, "dfa73b", solid="guard")
                placard(m, 0, 5.23, 0.09, 7, 1.39, index)


def port(m):
    depot(m, 129, -108, 25, 13, 2)
    with m.local(170, -106):
        for x in [-5, 5]:
            for z in [-4, 4]:
                m.box(x, 0, z, 1.26, 0.8, 1.7, IRON, solid="crane")
                m.beam((x, 0.8, z), (x * 0.65, 10, z * 0.84), 0.54, "b6562a", sides=4)
                m.beam((x, 1, z), (x * 0.65, 9, -z * 0.84), 0.15, "ad5026", sides=4)
            m.box(x, 0, 0, 0.32, 0.15, 19.6, IRON)
        m.box(0, 10, 0, 10, 1.16, 8, "ad5123")
        m.box(0, 11, 0, 4, 3, 4, IRON)
        m.box(0, 14, 0.5, 3, 11, 2, "be5a25")
        m.box(-2.84, 13.2, 1.75, 3.6, 3.5, 3, "c6682f")
        m.panel(-2.84, 14.68, 3.27, 3.21, 1.73, WHITE, "Glass", window("carriage"))
        for z in [-1, 1]:
            for y in [15, 17]:
                m.box(-8, y, z, 40, 0.29, 0.29, "dc783f")
            for i in range(20):
                m.beam(
                    (12 - i * 2, 15 + (i % 2) * 2, z),
                    (10 - i * 2, 17 - (i % 2) * 2, z),
                    0.12,
                    "d06b36",
                    sides=4,
                )
            for a in [-26, -16, 10]:
                m.beam((0, 25, z), (a, 17, z), 0.047, IRON, sides=4)
        m.box(9, 12, 0, 4.5, 3, 3.85, "625f53")
        for a in [-24, -23]:
            m.box(a, 7, 0, 0.05, 8, 0.05, IRON)
        m.box(-23.5, 6.42, 0, 2, 0.67, 0.7, "f1b440")
        for i in range(3):
            with m.local(-9 + i * 7, 8):
                m.box(0, 0, 0, 6.24, 2.58, 2.4, ["604336", "35636c", "a94b31"][i], solid="container")
                for k in range(17):
                    m.box(-2.86 + k * 0.36, 0, 1.21, 0.085, 2.57, 0.08, "443f38")
                placard(m, 0, 0.89, 1.28, 3.4, 0.82, 22)


def fountain(m, x, z):
    with m.local(x, z):
        m.solid("fountain", 0, 0, 6.7, 6.7)
        m.beam((0, 0, 0), (0, 0.5, 0), 3.5, CREAM, "Stone", 24)
        m.beam((0, 0.5, 0), (0, 0.53, 0), 3.21, "4f8388", sides=24)
        m.beam((0, 0.53, 0), (0, 1.97, 0), 1.32, "465f58", sides=12, end=0.47)
        m.beam((0, 1.97, 0), (0, 2.4, 0), 0.54, "526e62", sides=16, end=1.74)
        m.beam((0, 2.4, 0), (0, 2.49, 0), 1.74, BRONZE, sides=16)
        m.beam((0, 2.49, 0), (0, 4.42, 0), 0.36, "42665c", sides=8, end=0.05)
        for i in range(12):
            with m.local(0, 0, i * pi / 6):
                m.beam((0, 2.44, 1.7), (0, 2.08, 1.98), 0.041, "92c2c1", sides=4)
                m.beam((0, 2.08, 1.98), (0, 0.55, 2.19), 0.045, "92c2c1", sides=4)


def plaza(m, x, z):
    fountain(m, x, z)
    for s in [-1, 1]:
        for i in [-1, 1]:
            tree(m, x + s * 8, z + i * 8, 12 + s + i)
            bench(m, x + s * 7, z + i * 4.5, -s * pi / 2)
            m.box(x + s * 10.82, 0, z + i * 7, 2.54, 0.54, 5, CREAM, "Stone", solid="planter")
            m.box(x + s * 10.82, 0.54, z + i * 7, 2.21, 0.5, 4.72, "637e3c", "Lawn")
        lamp(m, x + s * 7, z, s * pi / 2, True)


def build():
    streets = []
    xs = [(28, 55.3), (64.7, 101.3), (110.7, 147.3), (156.7, 184)]
    zs = [(-118, -92), (-82.6, -40.6), (-31.2, 3.3), (12.7, 48), (57.4, 92), (101.4, 112)]
    names = ["Pier Street", "Exchange Row", "Civic Plaza", "Central Avenue", "Market Street", "South Promenade"]
    # Each street loads in two groups; geometry is batched by material within each group.
    # (floors above the shops, style, signs). The first and last columns face the Westside and the Eastside and the first row faces
    # the Nawf: 4 to 6 storeys there, so the city steps up to the tall towers in the middle.
    towers = [
        [(4, 2, [11]), (5, 3, [28]), None, None],
        [(5, 3, [30, 6]), (19, 1, [7, 9, 10]), (15, 0, [23, 26]), (5, 2, [25, 15])],
        [(4, 2, [11, 8]), None, (17, 3, [6, 27]), None],
        [(5, 0, [12, 10]), None, None, (5, 1, [13, 11])],
        [(5, 2, [24, 15]), (11, 3, [4, 10]), (15, 1, [7, 9, 8]), (4, 0, [26, 23])],
    ]
    for j, (z0, z1) in enumerate(zs):
        z = (z0 + z1) / 2
        for half in range(2):
            m = Block(f"downtown-{j}-{half}", 64 + half * 83, z)
            if j:
                join = 22 if not half else 184
                w = 6 if not half else 4
                m.ground(join + w / 2, -0.15, z0 - 4.7, w, 9.4, "eeeef0", "Road")
                m.level(join + w / 2, z0 - 4.7, w, 9.4, -0.15)
                for k in [z0 - 11, z0 + 1.6]:
                    pavement(m, join + w / 2, k, w, 3.2)
            if j == 0 and half:
                port(m)
            for i in range(half * 2, half * 2 + 2):
                x0, x1 = xs[i]
                x = (x0 + x1) / 2
                w, d = x1 - x0, z1 - z0
                street_grid(m, x0, x1, z0, z1, i, j)
                if j:
                    for a in [x0 + 5.4, x1 - 5.4]:
                        lamp(m, a, z0 + 0.53, pi, True)
                    if i and j in [1, 2, 3, 4]:
                        signal(m, x0 + 0.44, z0 + 0.51, pi, 15 + j)
                    manhole(m, x + 1, z0 - 3.55)
                    if j != 5:
                        hydrant(m, x0 + 2.7, z0 + 0.68)
                        if j < 4:
                            newsrack(m, x + 2, z0 + 3.11, pi)
                        tree(m, x0 + 10, z0 + 2.97, 91 * i + j)
                        bin_(m, x1 - 7, z0 + 3.28)
                        if i in (1, 2):
                            traffic_cabinet(m, x1 - 2.35, z0 + 2.96, pi)
                if i and j != 5:
                    lamp(m, x0 + 0.54, z, -pi / 2, True)
                    if j or i != 3:
                        tree(m, x0 + 2.05, z1 - 6, 44 * i + j)
                if j == 5:
                    if i in (0, 2):
                        shelter(m, x, 108.1, pi)
                    for k in (-1, 1):
                        tree(m, x + k * 8, 107, i * 7 + k)
                        bench(m, x + k * 5, 107, pi)
                    continue
                if not j and half:
                    continue
                if j == 2 and i == 1:
                    hall(m, 83, 0.23)
                    for a in [71.5, 94.5]:
                        tree(m, a, -0.82, 37 + int(a), 5.6)
                    for a in [74.5, 77.5, 80.5, 85.5, 88.5, 91.5]:
                        bollard(m, a, 0.88)
                elif j == 3 and i == 1:
                    plaza(m, x, z)
                elif j == 3 and i == 2:
                    precinct(m)
                elif j == 2 and i == 3:
                    depot(m, x, z - 3, 19, 18, 3)
                else:
                    floors, style, labels = towers[j][i]
                    if j == 1 and i == 1:
                        commercial(m, x, z0 + 11.4, w - 10, 13, pi, labels, floors, style, i)
                        commercial(m, x, z1 - 10.6, w - 10, 12, 0, [5, 25], 5, 2, 18)
                    elif (j, i) in [(1, 0), (4, 1), (1, 3), (3, 3)]:
                        for k in [-1, 1]:
                            commercial(
                                m,
                                x + k * (w / 4 - 1.12),
                                z,
                                (w - 12) * 0.5,
                                d - 10,
                                0 if k == 1 else pi,
                                [labels[(k + 1) // 2]],
                                floors - (k + 1),
                                style if k == 1 else 2,
                                j * 16 + i + k,
                            )
                    else:
                        commercial(
                            m, x, z, w - 9, d - 10, pi if j in [3, 4] else 0, labels, floors, style, j * 4 + i
                        )
                    if (j, i) in [(1, 0), (4, 1), (1, 3), (3, 3)]:
                        service_alley(m, x + 0.96, z, pi / 2, d - 13)
                    if j in [1, 2, 3, 4]:
                        bench(m, x + 1, z1 - 2.57)
                        tree(m, x + 7, z1 - 2.3, i + j * 7)
            contact(m)
            record = m.save("downtown")
            record["name"] = names[j] + (" East" if half else " West")
            streets.append(record)
    (ROOT / "src/strip/generated/downtown.json").write_text(json.dumps(streets, indent=2) + "\n")


if __name__ == "__main__":
    build()
