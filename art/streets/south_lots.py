"""South-West's court, and South-East's market, park and school.

Writes public/assets/southside/lot-*.glb and src/strip/generated/southLots.json; art/southside/scripts/gen_flanks.py
hands each to the street it stands on. Needs gltfpack on the PATH.
"""

import json
from math import pi

from green_lots import ball_court, park, school
from mesh import ROOT, Block
from north_lots import tents
from public_realm import bench, bin_, contact, lamp, tree

# name, street id, centre, what it is
LOTS = [
    ("lot-sw-court", "sw-back-street", -26.5, 274.7, lambda m: ball_court(m, 47, 28, 5)),
    ("lot-se-park", "se-no-love", 230.2, 226.7, lambda m: park(m, 46, 31, 21)),
    ("lot-se-school", "se-hard-times", 230.2, 282.3, lambda m: schoolyard(m)),
    ("lot-se-market", "se-mercy", 230.2, 171.9, lambda m: market(m)),
]


def schoolyard(m):
    m.ground(0, 0.02, 1, 46, 17, "c9c0ae", "Paving")
    with m.local(0, -1.6):
        school(m, 38, 12)
    for s in [-1, 1]:
        tree(m, s * 21, 5.5, 60 + s)
        bench(m, s * 9, 7.2, pi)


def market(m):
    m.ground(0, 0.02, 0, 46, 18, "d9c8b4", "Terracotta")
    with m.local(0, 0, pi / 2):
        tents(m, 0, 0)
    for s in [-1, 1]:
        for q in [-1, 1]:
            tree(m, s * 19.5, q * 6, 80 + s + 3 * q)
        bench(m, s * 16.6, 0, -s * pi / 2)
        lamp(m, s * 15, -8.2, 0, True)
        bin_(m, s * 21.6, 0)


def build():
    out = []
    for name, street, x, z, draw in LOTS:
        m = Block(name, x, z)
        with m.local(x, z):
            draw(m)
        contact(m)
        rec = m.save("southside")
        rec["street"] = street
        out.append(rec)
    (ROOT / "src/strip/generated/southLots.json").write_text(json.dumps(out, indent=2) + "\n")


if __name__ == "__main__":
    build()
