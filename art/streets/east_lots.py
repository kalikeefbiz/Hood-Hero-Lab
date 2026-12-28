"""The Eastside's market, soccer pitch, plaza and garden, on what were empty lots.

Writes public/assets/eastside/lot-*.glb and src/strip/generated/eastLots.json, which
art/strip/scripts/gen_eastside_map.mjs hands to the street each one stands on. Needs gltfpack on the PATH.
"""

import json
from math import pi

from green_lots import garden, plaza, soccer
from mesh import ROOT, WHITE, Block
from north_lots import tents
from public_realm import contact
from vesper_textures import place_uv

EAST = json.loads((ROOT / "src/strip/cityGeography.json").read_text())["districts"]["rio"]["origin"][0]


def market(m):
    m.ground(0, 0.02, 0, 19.8, 27, "d9c8b4", "Terracotta")
    tents(m, 0, 0)
    # Banner over each way in.
    for s in [-1, 1]:
        with m.local(0, s * 13.2, 0 if s > 0 else pi):
            for q in [-1, 1]:
                m.box(q * 3.6, 0, 0, 0.12, 4.7, 0.12, "5a4636", solid="pole")
            m.panel(0, 3.1, 0.02, 7, 1.5, WHITE, "Places", place_uv("banner", (1, 7, 99, 98)))
            with m.local(0, 0, pi):
                m.panel(0, 3.1, 0.02, 7, 1.5, "b99b7a")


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
