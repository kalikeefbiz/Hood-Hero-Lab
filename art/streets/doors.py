"""Doors, crossings, benches and meeting places of the Nawf and Downtown, read off the street builders.

Runs nawf.py and downtown.py without writing any model, notes where each entrance is drawn, and
writes src/strip/generated/northDoors.json. Run it again after either builder changes; it stops if
the builders no longer give the collision the game has now.

    python3 art/streets/doors.py
"""

import json
import sys
import tempfile
from math import atan2, cos, hypot, pi, sin
from pathlib import Path

import architecture
import downtown
import elevated
import green_lots
import mesh
import nawf
import north_lots
import north_textures
import public_realm
import textures
import walkups

OUT = mesh.ROOT / "src/strip/generated/northDoors.json"
MODULES = [architecture, downtown, elevated, green_lots, nawf, north_lots, public_realm, walkups]
BODY = 0.45  # room a standing person needs

# What each painted sign says the place is. A sign that isn't here stops the script.
KINDS = {
    "NAWF BODEGA": "shop",
    "RIVER DELI": "food",
    "FRESH CUTS": "service",
    "SOTO AUTO": "service",
    "MARTÍNEZ": "shop",
    "LAUNDRY": "service",
    "B & G LIQUORS": "shop",
    "NEW STAR": "food",
    "SOUND SYSTEM": "shop",
    "ROSA BEAUTY": "service",
    "ACE HARDWARE": "shop",
    "NORTHSIDE GYM": "gym",
    "REPAIR": "service",
    "BENDICIÓN": "church",
    "FISH & CHIPS": "food",
    "DESIGNER DROP": "shop",
    "THE SPOT": "nightlife",
    "UNION TRUST": "office",
    "CROWN HOTEL": "hotel",
    "CITY PHARMACY": "shop",
    "QUAY COFFEE": "food",
    "MERRITT & CO.": "shop",
    "METRO NEWS": "shop",
    "GRAND ARCADE": "shop",
    "CAPITOL": "nightlife",
    "CASA LUNA": "food",
    "MERIDIAN": "office",
    "FINCH MARKET": "shop",
    "STIXX RECORDS": "shop",
    "STIXX SAVINGS": "office",
    "LANTERN": "food",
    "GRAND CENTRAL": "office",
    "LEONARD": "shop",
}
# A real chain's name is painted on one front. Don't let it spread into the game's own data.
LABELS = {"ACE HARDWARE": "Hardware store"}
# Places the game already knows (src/board/locations.ts). The sign has the same name, except the
# ones marked "likely", which match by trade and by where the location sits in its hood.
PLACES = {
    "NAWF BODEGA": ("nawf.bodega", "sign"),
    "RIVER DELI": ("nawf.deli", "likely"),
    "FRESH CUTS": ("nawf.barbershop", "likely"),
    "DESIGNER DROP": ("downtown.designer-drop", "sign"),
    "THE SPOT": ("downtown.the-spot", "sign"),
}

blocks, doors, spots, benches, crossings = [], [], [], [], []
building = []  # innermost building being drawn


def tap(name, wrap):
    """Replace a builder function wherever it was imported."""
    original = next(getattr(m, name) for m in MODULES if hasattr(m, name))
    wrapped = wrap(original)
    for m in MODULES:
        if getattr(m, name, None) is original:
            setattr(m, name, wrapped)


def inside(**facts):
    """Everything drawn by the wrapped call belongs to this building."""

    def wrap(original):
        def run(m, *args, **kw):
            building.append({k: v(args, kw) if callable(v) else v for k, v in facts.items()})
            try:
                return original(m, *args, **kw)
            finally:
                building.pop()

        return run

    return wrap


def facing(m):
    return round(atan2(m.frame[3], m.frame[2]), 4)


def point(m, x, z):
    return [round(v, 2) for v in m.transform(x, z)]


def add_door(m, x, z, kind, label, location=None, match=None, side="front", floors=0):
    doors.append(
        dict(kind=kind, label=label, side=side, locationId=location, match=match, floors=floors)
        | dict(door=point(m, x, z), facing=facing(m))
    )


def add_spot(m, x, z, kind, label, radius, capacity, location=None):
    a, b = point(m, x, z)
    spots.append(
        dict(kind=kind, label=label, x=a, z=b, radius=radius, capacity=capacity, locationId=location)
    )


def entrance(original):
    def run(m, x, y, z, *args, **kw):
        b = building[-1]
        # Every building turns its front to local +Z, so a door that faces the other way is a back door.
        back = "turn" in b and abs(((facing(m) - b["turn"] + 3.1416) % 6.2832) - 3.1416) > 1
        if b.get("sign") and not back:
            sign = b["sign"]
            add_door(m, x, z, KINDS[sign], LABELS.get(sign, sign.title()), *PLACES.get(sign, (None, None)), floors=b["floors"])
        elif back:
            add_door(m, x, z, b["back"], b["name"] + ", back door", side="back", floors=b["floors"])
        else:
            add_door(m, x, z, b["kind"], b["name"], b.get("location"), b.get("match"), floors=b["floors"])
        return original(m, x, y, z, *args, **kw)

    return run


def signed(sheet, at):
    """A shop front inside a building: same building, plus what its sign says."""

    def wrap(original):
        def run(m, *args, **kw):
            building.append(building[-1] | dict(sign=sheet[args[at]][0]))
            try:
                return original(m, *args, **kw)
            finally:
                building.pop()

        return run

    return wrap




def depot(original):
    def run(m, x, z, w, d, index):
        kind, label, place = {
            2: ("dock", "Port of Stixx shed", "downtown.docks"),
            3: ("warehouse", "Stixx Courier", "downtown.courier"),
            22: ("warehouse", "Freight depot", None),
        }[index]
        with m.local(x, z):
            for turn, side in [(0, "front"), (pi, "back")]:
                with m.local(0, 0, turn):
                    for i in (-1, 0, 1):
                        add_door(m, i * w * 0.29, d / 2, kind, label, place, place and "sign", side)
        return original(m, x, z, w, d, index)

    return run


def station(original):
    def run(m):
        with m.local(67, -308.98, -pi / 2):
            add_door(m, 0, 0, "station", "Nawf Ave station, foot of the stairs", "nawf.el-station", "sign")
            add_spot(m, 0, -22.3, "platform", "Nawf Ave station platform", 2, 14, "nawf.el-station")
        return original(m)

    return run


def segment(original):
    def run(m, x, z, turn, length, north=False):
        with m.local(x, z, turn):
            for a in (-length / 2 + 1.45, length / 2 - 1.45):
                crossings.append(dict(a=point(m, a, -4.7), b=point(m, a, 4.7), width=2.55))
        return original(m, x, z, turn, length, north)

    return run


def pavement(original):
    def run(m, x, z, w, d):
        # The two short slabs that join Downtown to the Westside and Eastside are not blocks.
        if w > 10:
            # Named by row and column. A Downtown model holds two blocks, so its own name won't do.
            row = "-".join(m.name.split("-")[:2])
            column = sum(b["id"].startswith(row + "-") for b in blocks)
            blocks.append(dict(id=f"{row}-{column}", **m.bounds(x, z, w, d)))
        return original(m, x, z, w, d)

    return run


def bench(original):
    def run(m, x, z, turn=0):
        with m.local(x, z, turn):
            a, b = point(m, 0, 0)
            benches.append(dict(x=a, z=b, facing=facing(m)))
        return original(m, x, z, turn)

    return run


def playground(original):
    def run(m, x, z):
        add_spot(m, x, z + 3, "playground", "Playground", 1.5, 6)
        return original(m, x, z)

    return run


def garden(original):
    def run(m, *args):
        add_spot(m, 0, 0, "garden", "Community garden", 1, 4)
        return original(m, *args)

    return run


def court(original):
    def run(m, x, z, sign=26):
        # Only the court on Freeman Boulevard is the one the story means.
        main = m.name == "nawf-5-1"
        add_spot(m, x - 10, z, "court", "The Court" if main else "Ball court", 3, 8, "nawf.court" if main else None)
        return original(m, x, z, sign)

    return run


def tents(original):
    def run(m, x, z):
        with m.local(x, z):
            for side in (-1, 1):
                for j in range(4):
                    with m.local(side * 6.8, (j - 1.5) * 6.1, -side * pi / 2):
                        add_door(m, 0, 2.04, "stall", "Street market stall", "nawf.street-market", "sign")
        return original(m, x, z)

    return run


def memorial(original):
    def run(m, x, width):
        add_spot(m, x, 2.6, "memorial", "The memorial wall", 2, 6, "nawf.memorial")
        return original(m, x, width)

    return run


def shelter(original):
    def run(m, x, z, turn, index=21):
        with m.local(x, z, turn):
            add_spot(m, 0, 0.3, "bus", "Bus shelter", 1.8, 5)
        return original(m, x, z, turn, index)

    return run


def fountain(original):
    def run(m, x, z):
        add_spot(m, x, z + 5, "plaza", "Civic Plaza fountain", 1.5, 6)
        return original(m, x, z)

    return run


def arg(at, name, default=None):
    return lambda args, kw: args[at] if len(args) > at else kw.get(name, default)


tap("entrance", entrance)
tap("retail", signed(textures.SIGNS, 1))
tap("shop", signed(north_textures.SIGNS, 2))
tap("walkup", inside(kind="home", name="Walk-up", back="home", turn=arg(4, "turn"), floors=arg(5, "floors")))
tap("projects", inside(kind="home", name="Nawf Projects tower", location="nawf.projects", match="likely", floors=arg(4, "floors")))
tap("community", inside(kind="civic", name="Nawf Community Center", location="nawf.community-center", match="sign", floors=1))
tap("commercial", inside(kind="shop", name="Offices", back="service", turn=arg(4, "turn"), floors=arg(6, "floors")))
tap("hall", inside(kind="civic", name="Stixx City Hall", location="downtown.city-hall", match="sign", floors=2))
tap("precinct", inside(kind="police", name="Central Precinct", location="downtown.precinct", match="sign", floors=2))
for name, wrap in dict(
    depot=depot, station=station, segment=segment, pavement=pavement, bench=bench, court=court,
    tents=tents, memorial=memorial, shelter=shelter, fountain=fountain,
    playground=playground, garden=garden,
).items():
    tap(name, wrap)


def stand(d, walls, surfaces):
    """The first clear place on level ground straight out from a door: past its steps, posts and rails."""
    (x, z), a = d["door"], d["facing"]
    dx, dz = sin(a), cos(a)
    for k in range(5, 110):
        px, pz = x + dx * k * 0.1, z + dz * k * 0.1
        raised = any(s["x0"] <= px <= s["x1"] and s["z0"] <= pz <= s["z1"] for s in surfaces if s["y"] > 0)
        near = any(
            hypot(px - min(max(px, w["x0"]), w["x1"]), pz - min(max(pz, w["z0"]), w["z1"])) < BODY for w in walls
        )
        if not raised and not near:
            return dict(x=round(px, 2), z=round(pz, 2))
    sys.exit(f"Nowhere to stand in front of {d['label']} in {d['block']}")


def main():
    streets = {}

    def save(m, folder):
        """What Block.save returns, without making the model."""
        streets[m.name] = m
        return dict(
            name=m.name,
            z=m.z,
            assets=[dict(file=f"assets/{folder}/{m.name}.glb", x=m.x, z=m.z)],
            walls=m.walls,
            lamps=m.lamps,
            surfaces=m.surfaces,
        )

    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / "src/strip/generated").mkdir(parents=True)
        mesh.Block.save = save
        for module, name in [(nawf, "nawf"), (downtown, "downtown")]:
            module.ROOT = Path(tmp)
            module.build()
            built = json.loads((Path(tmp) / f"src/strip/generated/{name}.json").read_text())
            live = json.loads((mesh.ROOT / f"src/strip/generated/{name}.json").read_text())
            if built != live:
                sys.exit(f"{name}.py no longer matches {name}.json: run it first, then this.")
    walls = [w for m in streets.values() for w in m.walls]
    surfaces = [s for m in streets.values() for s in m.surfaces]
    count = {}
    for group, tag in [(doors, "door"), (spots, "spot"), (benches, "bench")]:
        for k, d in enumerate(group):
            x, z = d.get("door") or (d["x"], d["z"])
            block = next(b["id"] for b in blocks if b["x0"] <= x <= b["x1"] and b["z0"] <= z <= b["z1"])
            n = count[block, tag] = count.get((block, tag), -1) + 1
            d = dict(id=f"{block}-{tag}-{n}", hood=block.split("-")[0], block=block) | d
            if tag == "door":
                d |= stand(d, walls, surfaces)
            group[k] = d
    data = dict(blocks=blocks, crossings=crossings, doors=doors, spots=spots, benches=benches)
    rows = [f'  "{k}": [\n' + ",\n".join("    " + json.dumps(r, ensure_ascii=False) for r in v) + "\n  ]" for k, v in data.items()]
    OUT.write_text("{\n" + ",\n".join(rows) + "\n}\n")
    print({k: len(v) for k, v in data.items()})


if __name__ == "__main__":
    main()
