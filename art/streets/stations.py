"""A train stop for every hood: a small brick station house you go in and out of at street level.

The Nawf has its own station up on the El (elevated.py). This makes the other six: Kirkwood & Blocc Boy, which climbs to a
platform beside the El over Kirkwood St, and five where the line runs under the street. Same frame as nawf.py: metres,
x east, z south. Writes public/assets/stations, public/assets/tex/station_signs.ktx2 and src/strip/generated/stations.json.
Needs gltfpack on the PATH, node, Pillow and numpy:  python3 art/streets/stations.py
"""

import json
import subprocess
import tempfile
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageDraw

import mesh
from architecture import entrance
from elevated import FLANGE, PATINA, STEEL
from mesh import ASSETS, ROOT, WHITE, Block
from public_realm import IRON
from vesper_textures import font

# id, hood, name on the sign, where it goes from there, x, z, which way its doors look (quarter turns, 0 = south), street it loads with
STATIONS = [
    ("reservoir", "reservoir", "KIRKWOOD & BLOCC BOY", "UPTOWN  TO  THE  NAWF", 20, 41.6, 0, "Blocc Boy Boulevard"),
    ("downtown", "downtown", "CIVIC PLAZA", "ALL  TRAINS", 89, 19, 2, "Civic Plaza West"),
    ("rio", "rio", "LORENA RD", "RIO  GABRIEL", 233, 42, 0, "Lorena Rd"),
    ("south", "south", "BACK STREET", "SOUTHSIDE", 87, 240, 0, "Back Street Blvd"),
    ("southwest", "southwest", "WEST BACK STREET", "SOUTH-WEST", -44, 262, 2, "West Back Street Blvd"),
    ("southeast", "southeast", "EAST NO LOVE LANE", "SOUTH-EAST", 251.2, 218, 1, "East No Love Lane"),
]
W, D, H = 3.7, 4.4, 3.35
BRICK = "b98a70"
SHEET = (1024, 1024)
mesh.TILES["Station"] = ("station_signs", None, "station_signs", 1)


def signs():
    """One board a row, then the map and the notice in the last quarter."""
    im = Image.new("RGB", SHEET, "#12202b")
    d = ImageDraw.Draw(im)
    for i, (_, _, name, sub, *_) in enumerate(STATIONS):
        y = i * 128
        d.rectangle((0, y, 1023, y + 127), "#15232f")
        d.rectangle((0, y + 8, 1023, y + 15), "#e9ecec")
        size = 72
        while font(size).getlength(name) > 760:
            size -= 1
        d.ellipse((34, y + 30, 114, y + 110), "#d9922b")
        d.text((74, y + 70), "S", font=font(56), fill="#15232f", anchor="mm")
        d.text((146, y + 62), name, font=font(size), fill="#f4f4ee", anchor="lm")
        d.text((148, y + 110), sub, font=font(18), fill="#d9b071", anchor="lm")
    # The line, as a diagram: seven stops.
    d.rectangle((0, 768, 511, 1023), "#ece6d6")
    d.text((24, 796), "STIXX CITY TRAINS", font=font(30), fill="#1b2a35", anchor="lm")
    at = dict(nawf=(190, 846), reservoir=(110, 900), downtown=(230, 900), rio=(400, 900), southwest=(80, 984), south=(230, 984), southeast=(400, 984))
    for a, b, col in [("nawf", "reservoir", "#d9922b"), ("nawf", "downtown", "#d9922b"), ("nawf", "rio", "#d9922b"), ("reservoir", "southwest", "#2f6ea3"), ("downtown", "south", "#2f6ea3"), ("rio", "southeast", "#2f6ea3"), ("southwest", "south", "#2f6ea3"), ("south", "southeast", "#2f6ea3")]:
        d.line((*at[a], *at[b]), fill=col, width=9)
    for x, y in at.values():
        d.ellipse((x - 11, y - 11, x + 11, y + 11), "#fbf9f2", outline="#1b2a35", width=4)
    d.rectangle((512, 768, 1023, 895), "#d9922b")
    d.text((768, 833), "TRAINS", font=font(92), fill="#15232f", anchor="mm")
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "sheet"
        raw.write_bytes(im.convert("RGBA").tobytes())
        subprocess.run(["node", str(Path(__file__).parent / "ktx2.mjs"), str(raw), *map(str, SHEET), str(ASSETS / "tex/station_signs.ktx2")], check=True)
    return im


def cut(x0, y0, x1, y1):
    return (x0 / SHEET[0], y0 / SHEET[1], x1 / SHEET[0], y1 / SHEET[1])


def lit(m, x, y, z, w, h, uv, trim=IRON):
    m.box(x, y, z, w + 0.1, h + 0.1, 0.1, trim)
    m.panel(x, y + 0.05, z + 0.056, w, h, WHITE, "Station", uv)


def globe(m, x, z):
    """A green lamp on a post either side of the doors."""
    m.box(x, 0, z, 0.24, 0.3, 0.24, "8d8678", "Stone", solid="lamp-post")
    m.beam((x, 0.3, z), (x, 2.5, z), 0.05, IRON)
    m.box(x, 2.5, z, 0.2, 0.06, 0.2, IRON)
    for k, (r, y) in enumerate([(0.1, 2.56), (0.17, 2.66), (0.17, 2.8), (0.09, 2.92)]):
        if k:
            m.beam((x, last[1], z), (x, y, z), last[0], "8fd6a4", "Bulb", sides=8, end=r)
        last = (r, y)


def house(m, i, height=H):
    w, d = W, D
    m.solid("house", 0, 0, w, d, height + 0.5)
    m.box(0, 0, 0, w + 0.12, 0.55, d + 0.12, "a39a8b", "Stone")
    m.box(0, 0.55, 0, w, height - 0.55, d, BRICK, "Brick")
    for x in (-1, 1):
        for z in (-1, 1):
            m.box(x * (w / 2 - 0.12), 0, z * (d / 2 - 0.12), 0.36, height, 0.36, PATINA)
    # A steel band and a deep flat roof with a lantern on it.
    m.box(0, height - 0.32, 0, w + 0.14, 0.3, d + 0.14, STEEL)
    m.box(0, height, 0.25, w + 0.9, 0.2, d + 1.4, "2f4a48")
    m.box(0, height + 0.2, 0.25, w + 0.6, 0.1, d + 1.1, FLANGE)
    m.box(0, height + 0.3, 0, w * 0.5, 0.42, d * 0.55, PATINA)
    m.box(0, height + 0.72, 0, w * 0.5 + 0.24, 0.08, d * 0.55 + 0.24, FLANGE)
    for x in (-1, 1):
        m.box(x * (w / 2 + 0.2), height - 0.42, d / 2 + 0.72, 0.09, 0.42, 0.09, STEEL)
        m.beam((x * (w / 2 - 0.05), height - 0.75, d / 2 + 0.02), (x * (w / 2 + 0.15), height, d / 2 + 0.8), 0.05, STEEL, sides=4)
    with m.local(0, d / 2):
        entrance(m, 0, 0, 0.02, 1.9, 2.2, "39504d")
        m.box(0, 2.42, 0.4, 1.5, 0.05, 0.14, "fff0c8", "Bulb")
        lit(m, 0, 2.52, 0.06, w - 0.3, (w - 0.3) / 8, cut(0, i * 128, 1024, i * 128 + 128))
    m.light(0, 2.9, d / 2 + 0.7)
    for s in (-1, 1):
        with m.local(s * w / 2, 0, s * pi / 2):
            # Glazed brick panel, the map one side of the doors and a window.
            lit(m, -s * 1.05, 1.0, 0.03, 1.7, 0.85, cut(0, 768, 512, 1024))
            m.panel(s * 0.95, 1.0, 0.03, 1.5, 1.25, "d6c9b6", "Glass", mesh_window(3))
            m.box(s * 0.95, 0.92, 0.06, 1.66, 0.09, 0.16, "bdb19d", "Stone")
            m.box(s * 0.95, 2.25, 0.05, 1.66, 0.12, 0.12, "bdb19d", "Stone")
        globe(m, s * (w / 2 + 0.42), d / 2 + 0.5)
    # Over the roof, so it can be found from down the street.
    m.box(0, height + 0.8, d / 2 - 0.2, 0.1, 0.62, 0.1, STEEL)
    for turn in (0, pi):
        with m.local(0, d / 2 - 0.2, turn):
            lit(m, 0, height + 1.12, 0.03, 2.4, 0.6, cut(512, 768, 1024, 896))


def mesh_window(k):
    from textures import window

    return window("civic", k)


def el_platform(m, x, z):
    """Kirkwood & Blocc Boy: a stair tower behind the doors, a footbridge, and a platform along the El's east side."""
    deck, edge = 6.84, 14.72 - x
    back, long, mid = 3.0, 26.0, 1.0
    # Tower over the back of the house, clad in ribbed steel with a strip of glass.
    m.box(0, H + 0.2, -0.75, W - 0.5, deck + 2.7 - H, D - 1.9, "586a67")
    m.box(0, deck + 2.9, -0.75, W, 0.16, D - 1.4, "2f4a48")
    for k in range(9):
        for zz in (-0.75 - (D - 1.9) / 2, -0.75 + (D - 1.9) / 2):
            m.box((k / 8 - 0.5) * (W - 0.6), H + 0.4, zz, 0.06, deck + 2.3 - H, 0.06, PATINA)
    with m.local(0, -0.75 + (D - 1.9) / 2 + 0.03):
        m.panel(0, deck - 1.6, 0.03, 1.1, 3.6, "faede6", "Glass", mesh_window(3))
    # Footbridge west to the platform.
    west = -(W - 0.5) / 2
    span = west - (edge + back)
    m.box((west + edge + back) / 2, deck - 0.3, -0.75, span + 0.1, 0.3, 2.2, STEEL)
    m.box((west + edge + back) / 2, deck + 2.5, -0.75, span + 0.2, 0.12, 2.5, "2f4a48")
    for s in (-1, 1):
        m.box((west + edge + back) / 2, deck, -0.75 + s * 1.06, span + 0.1, 1.1, 0.06, PATINA)
    # Platform, its canopy and railing. The El's own piers carry it on brackets, so nothing comes down to the sidewalk.
    px = edge + back / 2
    m.box(px, deck - 0.26, mid, back, 0.26, long, "a19889", "Stone")
    m.box(px, deck - 0.5, mid, 0.3, 0.26, long, STEEL)
    m.ground(edge + 0.28, deck + 0.012, mid, 0.3, long, "eeb839", "Metal")
    m.box(px + 0.2, deck + 3.05, mid, back - 0.2, 0.16, long - 5, "2f4a48")
    for k in range(6):
        zz = mid + (k / 5 - 0.5) * (long - 6)
        m.box(px + 0.55, deck, zz, 0.16, 3.05, 0.16, STEEL)
        m.beam((px + 0.55, deck + 2.3, zz), (px - 0.6, deck + 3.02, zz), 0.05, STEEL, sides=4)
        m.beam((edge + back - 0.4, deck - 0.4, zz), (edge - 0.1, deck - 1.0, zz), 0.09, STEEL, sides=4)
        if k % 2:
            m.box(px + 0.1, deck + 2.96, zz, 1.2, 0.08, 0.16, "fff1c3", "Bulb")
    for lo, hi in [(mid - long / 2, -0.75 - 1.1), (-0.75 + 1.1, mid + long / 2)]:
        for y in (0.55, 1.08):
            m.box(edge + back - 0.05, deck + y, (lo + hi) / 2, 0.05, 0.05, hi - lo, IRON)
        for k in range(int((hi - lo) / 1.5) + 1):
            m.box(edge + back - 0.05, deck, lo + (hi - lo) * k / int((hi - lo) / 1.5), 0.05, 1.1, 0.05, IRON)
    for zz in (mid - 7, mid + 7):
        with m.local(edge + back - 0.12, zz, pi / 2):
            lit(m, 0, deck + 1.35, 0.0, 3.6, 0.45, cut(0, 0, 1024, 128))
        with m.local(edge + back - 0.12, zz, -pi / 2):
            lit(m, 0, deck + 1.35, 0.0, 3.6, 0.45, cut(0, 0, 1024, 128))


def build():
    signs()
    out = []
    for i, (id_, hood, name, _, x, z, quarter, street) in enumerate(STATIONS):
        turn = quarter * pi / 2
        m = Block(f"station-{id_}", x, z)
        with m.local(x, z, turn):
            house(m, i)
            if id_ == "reservoir":
                el_platform(m, x, z)
        rec = m.save("stations")
        # The doorway, and the clear spot in front of it where people stop.
        fx, fz = round(sin(turn)), round(cos(turn))
        point = lambda d: [round(x + fx * d, 2), round(z + fz * d, 2)]
        out.append(dict(id=id_, hood=hood, name=name.title(), street=street, asset=rec["assets"][0], walls=rec["walls"], lamps=rec["lamps"],
                        door=point(D / 2 + 0.3), front=point(D / 2 + 1.7), facing=round(turn, 4) if quarter < 3 else round(turn - 2 * pi, 4)))
    (ROOT / "src/strip/generated/stations.json").write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    build()
