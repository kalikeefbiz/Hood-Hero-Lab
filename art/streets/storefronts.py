"""Shop fronts from Vesper's art, about 26 ft wide, side by side along a building.

The picture is cut up and hung at real depths: the board stands out from the wall, the windows and the door
sit back inside it, and the greengrocer's awning and fruit stands are built. Local frame: the building's
front wall is z = 0 and faces +Z.
"""

from architecture import entrance
from mesh import WHITE
from public_realm import IRON
from vesper_textures import BOARDS, FRONTS, board_uv, front_uv

HIGH = 3.9  # up to the stone band under the first floor
OUT = 0.24  # how far a front stands out from the building's wall
BACK = 0.05  # where its glass and door are

# What each front is: label, kind of place (src/strip/northDoors.ts), and the trim down its sides.
SHOPS = {
    "deli": ("Nawf Deli & Grocery", "food", "1f4a3a"),
    "barber": ("Nawf Barbershop", "service", "7a2a2a"),
    "star": ("New Star", "food", "23493f"),
    "martinez": ("Martínez", "shop", "2b5a40"),
    "shutter": ("Closed shop", None, "6d3a30"),
    "liquors": ("B & G Liquors", "shop", "3a3434"),
    "rosa": ("Rosa Beauty", "service", "5a2348"),
    "sound": ("Sound System", "shop", "4c2a4a"),
    "hardware": ("Union Street Hardware", "shop", "7d2b2c"),
    "laundry": ("Laundry", "service", "1f5f5a"),
    "repair": ("Repair", "service", "26364f"),
    "fish": ("Fish & Chips", "food", "1f3056"),
    "gym": ("Northside Gym", "gym", "45233f"),
    # The same fronts under other boards: which front, which board.
    "mason-deli": ("Mason St. Deli", "food", "deli", 0),
    "kirkwood-grocery": ("Kirkwood Grocery", "shop", "deli", 1),
    "union-cuts": ("Union Cuts", "service", "barber", 2),
    "golden-bowl": ("Golden Bowl", "food", "star", 3),
    "coin-wash": ("Coin Wash", "service", "laundry", 4),
    "north-end": ("North End Wines", "shop", "liquors", 5),
    "crown-braids": ("Crown Braids", "service", "rosa", 6),
    "freeman": ("Freeman Electronics", "service", "repair", 7),
    "soto": ("Soto Auto", "service", "shutter", 8),
}


def doorway(m, x, z, label, kind):
    """Where people go in. doors.py listens here; nothing is drawn."""


def cut(m, name, rect, at, z, tint=WHITE):
    """Hang one rectangle of the picture. `at` turns percent of the picture into metres."""
    l, t, r, b = rect
    (x0, y1), (x1, y0) = at(l, t), at(r, b)
    m.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], tint, "Fronts", front_uv(name, rect))


def recess(m, rect, at, col, front=OUT, back=BACK):
    """The four sides of a hole in the front."""
    l, t, r, b = rect
    (x0, y1), (x1, y0) = at(l, t), at(r, b)
    m.face([(x0, y0, front), (x0, y0, back), (x0, y1, back), (x0, y1, front)][::-1], col, shade=0.75)
    m.face([(x1, y0, back), (x1, y0, front), (x1, y1, front), (x1, y1, back)][::-1], col, shade=0.75)
    m.face([(x0, y1, back), (x1, y1, back), (x1, y1, front), (x0, y1, front)], col, shade=0.45)
    if y0 > 0.1:
        m.face([(x0, y0, front), (x1, y0, front), (x1, y0, back), (x0, y0, back)], col, shade=1.15 if col < "8" else 1)


def storefront(m, x, width, key):
    """One shop, `width` metres across."""
    label, kind, *rest = SHOPS[key]
    name, sign = (rest[0], rest[1]) if len(rest) == 2 else (key, None)
    trim = SHOPS[name][2]
    spec = FRONTS[name]
    left, right = spec["body"]
    scale = width / (right - left)
    with m.local(x, 0):

        def at(px, py):
            return ((px - (left + right) / 2) * scale, max(0, HIGH * (1 - py / 100)))

        top = spec["sign"][3]
        if name == "martinez":
            produce(m, name, at, scale, trim)
        else:
            holes = sorted(spec["glass"] + [spec["door"]])
            for hole in holes:
                cut(m, name, hole, at, BACK)
                recess(m, hole, at, trim)
            # The wall round the holes: posts from board to pavement, then above and below each hole.
            edges = [left] + [v for h in holes for v in (h[0], h[2])] + [right]
            for a, b in zip(edges[::2], edges[1::2]):
                if b - a > 0.05:
                    cut(m, name, (a, top - 1, b, 100), at, OUT)
            for l, t, r, b in holes:
                cut(m, name, (l, top - 1, r, t), at, OUT)
                if b < 97:
                    cut(m, name, (l, b, r, 100), at, OUT)
            for s in (-1, 1):
                a = s * width / 2
                pts = [(a, 0, OUT), (a, 0, 0), (a, HIGH, 0), (a, HIGH, OUT)]
                m.face(pts if s > 0 else pts[::-1], trim, shade=0.8)
        # The board, a shallow box with a lamp bar over it.
        l, t, r, b = spec["sign"]
        w = min((r - l) * scale, width + 0.36)
        y0, y1 = at(0, b)[1], HIGH
        m.box(0, y0, 0.24, w, y1 - y0, 0.44, IRON)
        uv = front_uv(name, spec["sign"]) if sign is None else board_uv(sign)
        m.panel(0, y0 + 0.02, 0.467, w - 0.04, y1 - y0 - 0.04, WHITE, "Fronts", uv)
        for k in (-1, 0, 1):
            m.box(k * w * 0.31, y1 - 0.02, 0.62, 0.34, 0.07, 0.1, IRON)
            m.box(k * w * 0.31, y1 - 0.045, 0.62, 0.26, 0.028, 0.07, "ffe2ad", "Bulb")
        m.solid("front", 0, 0.13, width, OUT, HIGH)
        door = spec["door"]
        a = at((door[0] + door[2]) / 2, 0)[0]
        m.box(a, 0, 0.17, (door[2] - door[0]) * scale, 0.045, 0.26, "8d8779", "Stone")
        if kind:
            doorway(m, a, OUT, label, kind)
        else:
            doorway(m, a, OUT, "Apartments over " + label.lower(), "home")


def produce(m, name, at, scale, trim):
    """Open front: shade inside, price cards at the back, sloping stands of fruit, crates below, an awning over."""
    wood = "3f6650"
    spec = FRONTS[name]
    left, right = spec["body"]
    door = spec["door"]
    cut(m, name, door, at, BACK)
    for l, r in [(left, 37.8), (68.4, right)]:
        cut(m, name, (l, 35.6, r, 58.5), at, BACK)
        (x0, y1), (x1, y0) = at(l, 58.5), at(r, 74.6)
        front = 0.86
        m.face([(x0, y0, front), (x1, y0, front), (x1, y1, BACK), (x0, y1, BACK)], WHITE, "Fronts", front_uv(name, (l, 58.5, r, 74.6)))
        cut(m, name, (l, 74.6, r, 100), at, front)
        for a, s in [(x0, -1), (x1, 1)]:
            pts = [(a, 0, front), (a, 0, 0), (a, y1, 0), (a, y0, front)]
            m.face(pts if s > 0 else pts[::-1], wood, shade=0.8)
        m.solid("stand", (x0 + x1) / 2, front / 2, x1 - x0, front, 1.5)
    for l, r in [(37.8, door[0]), (door[2], 68.4)]:
        cut(m, name, (l, 35.6, r, 100), at, OUT)
        for px, s in [(l, -1), (r, 1)]:
            a = at(px, 0)[0]
            pts = [(a, 0, OUT), (a, 0, 0), (a, at(0, 35.6)[1], 0), (a, at(0, 35.6)[1], OUT)]
            m.face(pts if s > 0 else pts[::-1], trim, shade=0.8)
    # The awning: its stripes from the picture on the slope, its scallops as the hem.
    high, hem, low = at(0, 25.6)[1], at(0, 33)[1], at(0, 36)[1]
    x0, x1 = at(left, 0)[0], at(right, 0)[0]
    slope = [(x0, hem - 0.12, 1.25), (x1, hem - 0.12, 1.25), (x1, high, 0.2), (x0, high, 0.2)]
    m.face(slope, WHITE, "Fronts", front_uv(name, (left, 26.4, right, 32.6)))
    m.face(slope[::-1], "4c6b55", shade=0.6)
    drop = hem - low
    m.face([(x0, hem - 0.12 - drop, 1.26), (x1, hem - 0.12 - drop, 1.26), (x1, hem - 0.12, 1.25), (x0, hem - 0.12, 1.25)], WHITE, "Fronts", front_uv(name, (left, 32.6, right, 35.2)))
    for a, s in [(x0, -1), (x1, 1)]:
        pts = [(a, hem - 0.12, 1.25), (a, hem - 0.12, 0.2), (a, high, 0.2)]
        m.face(pts if s > 0 else pts[::-1], "2f6a4c")


def stairwell(m, x):
    """The street door to the flats, between two shops."""
    with m.local(x, 0):
        entrance(m, 0, 0.02, 0.02, 1.5, 2.4, "4b3a32")
        m.box(0, 2.75, 0.3, 2.0, 0.14, 0.62, "6c5546", "Stone")
        m.box(0, 2.66, 0.34, 0.4, 0.06, 0.12, "fbe9b7", "Bulb")
        m.box(1.05, 1.25, 0.04, 0.2, 0.34, 0.06, "b9b2a4")


def row(m, span, keys):
    """Shops and stairwells along a wall `span` metres wide. The first key is the one the building is known
    for: it is drawn first, so its door stays the first door of the block, and it stands in the middle."""
    shops = [k for k in keys if k != "stairs"]
    stairs = [k for k in keys if k == "stairs"]
    gap = 0.34
    wide = min(8.3, (span - 0.7 - 2.5 * len(stairs) - gap * (len(shops) - 1)) / len(shops))
    order = shops[1:]
    mid = len(order) // 2
    order = order[:mid] + [shops[0]] + order[mid:]
    if stairs:
        order.insert(mid if len(order) > 2 else 1, "stairs")
    widths = [2.5 if k == "stairs" else wide for k in order]
    space = (span - 0.5 - sum(widths)) / len(order)
    x = -span / 2 + 0.25
    places = {}
    for i, (k, w) in enumerate(zip(order, widths)):
        x += space / 2
        places[i] = (x + w / 2, w, k)
        x += w + space / 2
    for a, w, k in sorted(places.values(), key=lambda p: p[2] != shops[0]):
        if k == "stairs":
            stairwell(m, a)
        else:
            storefront(m, a, w, k)
