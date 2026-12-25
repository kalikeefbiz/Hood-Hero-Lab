"""The Eastside's market, soccer pitch, plaza and garden, on what were empty lots.

Writes public/assets/eastside/lot-*.glb and src/strip/generated/eastLots.json, which
art/strip/scripts/gen_eastside_map.mjs hands to the street each one stands on. Needs gltfpack on the PATH.
"""

import json
from math import pi

from green_lots import garden, plaza, soccer
from mesh import ROOT, Block
from north_lots import tents
from public_realm import contact

EAST = json.loads((ROOT / "src/strip/cityGeography.json").read_text())["districts"]["rio"]["origin"][0]


def market(m):
    m.ground(0, 0.02, 0, 19.8, 27, "c4b6a0", "Paving")
    tents(m, 0, 0)


def pitch(m):
    with m.local(0, 0, pi / 2):
        soccer(m, 27.4, 18.9)


# name, street, centre in the Eastside's own metres, what it is
LOTS = [
    ("lot-rio-market", "Cerveza Blvd", 33.1, -14, market),
    ("lot-rio-soccer", "Cerveza Blvd", 33.2, 30.3, pitch),
    ("lot-rio-plaza", "Cerveza Blvd", -25.6, 20.8, lambda m: plaza(m, 23.6, 9.2, 31)),
    ("lot-rio-garden", "Lorena Rd", -25.1, 65.2, lambda m: garden(m, 23.4, 8.6, 12)),
]


def build():
    out = []
    for name, street, x, z, draw in LOTS:
        m = Block(name, x + EAST, z)
        with m.local(x + EAST, z):
            draw(m)
        contact(m)
        rec = m.save("eastside")
        rec["street"] = street
        out.append(rec)
    (ROOT / "src/strip/generated/eastLots.json").write_text(json.dumps(out, indent=2) + "\n")


if __name__ == "__main__":
    build()
