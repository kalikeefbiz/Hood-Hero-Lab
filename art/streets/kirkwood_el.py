"""The El over Kirkwood St, from the Nawf's last pier (z -118) to the end of the line at No Refund Road.

It marks the edge between the Westside and Downtown; you walk under it. Same frame as nawf.py:
Kirkwood's centre is x 10.3, y up, z south. Writes public/assets/kirkwood-el and its record in
src/strip/generated/kirkwoodEl.json. Needs gltfpack on the PATH.
"""

import json
from math import pi

from elevated import FLANGE, PATINA, STEEL, track
from mesh import ROOT, Block

X = 10.3
START, END = -118, 120
# Piers stand on the sidewalks. They keep clear of the five crossings, Lil Jay's corner (z -10..0),
# the house east of Kirkwood (z 13..17) and the street lamps.
PIERS = [-112, -99, -76, -62, -47.5, -25, -13, 21, 32, 42, 64, 75, 86, 107, 117]
SPANS = [START, -68, -19, 26, 69, END]


def end_of_line(m, z0, z1):
    """A closed car shed over the last of the track, so the line finishes instead of being cut off."""
    mid, long = (z0 + z1) / 2, z1 - z0
    with m.local(0, mid):
        for s in [-1, 1]:
            m.box(s * 4.15, 6.85, 0, 0.18, 4.35, long, PATINA)
            for k in range(5):
                m.box(s * 4.27, 6.85, (k / 4 - 0.5) * (long - 0.3), 0.14, 4.35, 0.2, STEEL)
            m.box(s * 4.2, 11.2, 0, 0.4, 0.22, long + 0.3, FLANGE)
            # The roof's two slopes meet over the middle of the track.
            a, b = long / 2 + 0.25, 4.55 * s
            slope = [(b, 11.35, a), (0, 12.65, a), (0, 12.65, -a), (b, 11.35, -a)]
            m.face(slope if s < 0 else slope[::-1], "5a4a40")
            m.face(slope[::-1] if s < 0 else slope, FLANGE)
        for s in [-1, 1]:
            with m.local(0, s * long / 2, 0 if s > 0 else pi):
                m.box(0, 6.85, -0.09, 8.3, 4.35, 0.18, "6a5d52")
                m.face([(-4.4, 11.2, 0), (4.4, 11.2, 0), (0, 12.6, 0), (0, 12.6, 0)], "6a5d52")
                m.panel(0, 6.95, 0.03, 6.4, 3.5, "3b3f42", "Shutter")


def build():
    streets = []
    for k, (a, b) in enumerate(zip(SPANS, SPANS[1:])):
        mid = (a + b) / 2
        m = Block(f"kirkwood-el-{k}", X, mid)
        track(m, X, mid, 0, b - a, [z - mid for z in PIERS if a < z < b])
        if b == END:
            with m.local(X, 0):
                end_of_line(m, 104, END)
        rec = m.save("kirkwood-el")
        rec["name"] = f"Kirkwood El · {k + 1}"
        streets.append(rec)
    (ROOT / "src/strip/generated/kirkwoodEl.json").write_text(json.dumps(streets, indent=2) + "\n")


if __name__ == "__main__":
    build()
