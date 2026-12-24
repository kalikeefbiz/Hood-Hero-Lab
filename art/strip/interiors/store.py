"""The inside of Lil Jay's Market: one room that stands inside the building's own walls (python store.py -- <pics dir> <out.glb> <map.json> [light size] [samples]).

Same frame as build_store.py: X along the storefront (0 in the middle), Y into the building from its front face,
Z up. The light is baked, so the city draws the room with no lamps of its own. What you see and what you bump
into come from the same numbers: `solid()` writes the collision that src/strip/interiors reads.
Three materials: Room (atlas x baked light), Floor (tiles x baked light) and Glow (tubes, coolers, lit signs).
"""
import bpy, bmesh, json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
PICS, OUT, MAP = sys.argv[sys.argv.index("--") + 1:][:3]
REST = sys.argv[sys.argv.index("--") + 4:]
LIGHT = int(REST[0]) if REST else 1024
SAMPLES = int(REST[1]) if len(REST) > 1 else 96
WORK = os.path.dirname(OUT)
bpy.ops.wm.read_factory_settings(use_empty=True)

# ------------------------------------------------------------ the picture atlas
A = 2048
rng = np.random.default_rng(4)
atlas = Image.new("RGB", (A, A), (128, 128, 128))
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
font = lambda s: ImageFont.truetype(FONT, s)
REGION = {}


def put(name, im, x, y):
    atlas.paste(im, (x, y))
    REGION[name] = (x, y, im.width, im.height)


def picture(name, w, h):
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pictures", f"{name}.png")
    return Image.open(p if os.path.exists(p) else os.path.join(PICS, f"{name}.png")).convert("RGB").resize((w, h), Image.LANCZOS)


def grain(im, amount, blur=0):
    n = rng.normal(0, amount, (im.height, im.width))
    if blur: n = np.asarray(Image.fromarray(n.astype("float32")).filter(ImageFilter.GaussianBlur(blur))) * blur * 2
    return Image.fromarray(np.clip(np.asarray(im).astype(float) + n[..., None], 0, 255).astype("uint8"))


def text(d, xy, s, size, fill, width=None):
    f = font(size)
    while width and d.textlength(s, font=f) > width: size -= 1; f = font(size)
    d.text(xy, s, font=f, fill=fill, anchor="mm")


def signs():
    """Nine signs, three by three. pictures/signs.png (same grid) replaces them."""
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pictures", "signs.png")
    if os.path.exists(p): return Image.open(p).convert("RGB").resize((682, 682), Image.LANCZOS)
    s = Image.new("RGB", (682, 682), (120, 120, 120))
    for i, (bg, fg, lines) in enumerate([
        ((190, 28, 30), (255, 250, 240), ["COLD", "DRINKS"]), ((186, 148, 100), (30, 24, 20), ["NO CREDIT TODAY,", "ASK TOMORROW"]), ((24, 28, 32), (250, 214, 60), ["LOTTO"]),
        ((30, 72, 160), (250, 250, 250), ["EBT", "ACCEPTED"]), ((74, 44, 28), (250, 230, 190), ["HOT", "COFFEE", "$1"]), ((226, 196, 120), (120, 40, 30), ["LIL BIT LANE", "COOKOUT", "SATURDAY"]),
        ((240, 236, 220), (40, 40, 44), ["SMILE,", "YOU'RE ON CAMERA"]), ((214, 110, 40), (28, 24, 30), ["SUMMER", "LEAGUE", "LOT COURT"]), ((236, 176, 44), (60, 30, 20), ["LIL JAY'S", "MARKET"])]):
        c = Image.new("RGB", (227, 227), bg); d = ImageDraw.Draw(c)
        d.rectangle([5, 5, 221, 221], outline=tuple(int(v * .75) for v in bg), width=4)
        for k, l in enumerate(lines): text(d, (113, 113 + (k - (len(lines) - 1) / 2) * 54), l, 46, fg, 196)
        s.paste(c, ((i % 3) * 227, (i // 3) * 227))
    return grain(s, 5)


put("shelf", picture("shelf", 1024, 683), 0, 0)
put("cooler", picture("cooler", 1024, 683), 1024, 0)
put("backwall", picture("backwall", 1024, 683), 0, 683)
put("signs", signs(), 1024, 683)

# Header over the coolers, lit from inside.
im = Image.new("RGB", (1024, 84), (176, 22, 26)); d = ImageDraw.Draw(im)
d.rectangle([0, 0, 1024, 7], fill=(240, 240, 236)); d.rectangle([0, 77, 1024, 84], fill=(240, 240, 236))
for k, s in enumerate(["ICE COLD", "SODA  JUICE  WATER", "ICE COLD"]): text(d, (170 + k * 342, 43), s, 34, (255, 246, 230), 310)
put("header", im, 0, 1366)
# Dark red wainscot boards and the counter's front, worn at the foot.
im = Image.new("RGB", (512, 256), (122, 32, 34)); d = ImageDraw.Draw(im)
for x in range(0, 512, 32): d.line([x, 0, x, 256], fill=(88, 22, 25), width=3); d.line([x + 3, 0, x + 3, 256], fill=(146, 50, 48), width=1)
d.rectangle([0, 0, 512, 12], fill=(150, 98, 60)); d.rectangle([0, 236, 512, 256], fill=(46, 34, 32))
px = np.asarray(im).astype(float); fade = np.linspace(0, 1, 256)[:, None, None] ** 5
px = px * (1 - .35 * fade); put("boards", grain(Image.fromarray(px.astype("uint8")), 6), 0, 1450)
# Ceiling: four drop tiles in their grid.
im = grain(Image.new("RGB", (256, 256), (206, 202, 190)), 9); d = ImageDraw.Draw(im)
for k in (0, 128): d.line([k, 0, k, 256], fill=(158, 156, 150), width=5); d.line([0, k, 256, k], fill=(158, 156, 150), width=5)
d.ellipse([150, 30, 214, 84], fill=(190, 174, 138)); im = im.filter(ImageFilter.GaussianBlur(.6)); put("ceiling", im, 512, 1450)
# Machine faces: ATM, register, chest freezer lid, stock room door, clock, door mat, coffee machine.
im = Image.new("RGB", (128, 256), (36, 62, 122)); d = ImageDraw.Draw(im)
text(d, (64, 28), "ATM", 38, (255, 255, 255)); d.rectangle([20, 58, 108, 118], fill=(16, 22, 30)); d.rectangle([25, 63, 103, 113], fill=(92, 168, 214)); text(d, (64, 88), "INSERT CARD", 11, (10, 30, 60))
for r in range(4):
    for c in range(3): d.rectangle([32 + c * 23, 130 + r * 16, 50 + c * 23, 142 + r * 16], fill=(196, 200, 204))
d.rectangle([22, 204, 106, 214], fill=(12, 14, 18)); put("atm", im, 768, 1450)
im = Image.new("RGB", (128, 96), (52, 54, 58)); d = ImageDraw.Draw(im)
d.rectangle([8, 6, 76, 30], fill=(18, 44, 30)); text(d, (42, 18), "$0.00", 17, (110, 255, 150))
for r in range(4):
    for c in range(7): d.rectangle([8 + c * 16, 38 + r * 13, 20 + c * 16, 47 + r * 13], fill=((212, 208, 196), (212, 208, 196), (196, 70, 56), (92, 130, 180))[(c + r) % 4 if c > 4 else 0])
put("register", im, 896, 1450)
im = Image.new("RGB", (256, 160), (206, 226, 236)); d = ImageDraw.Draw(im)
import random; random.seed(3)
for k in range(46):
    x, y = random.randint(8, 210), random.randint(8, 128); c = random.choice([(214, 60, 70), (250, 180, 60), (90, 170, 220), (240, 240, 230), (120, 190, 110), (150, 90, 60)])
    d.rounded_rectangle([x, y, x + 38, y + 20], 6, fill=c); d.rectangle([x + 8, y + 7, x + 30, y + 12], fill=(255, 255, 255))
d.rectangle([124, 0, 132, 160], fill=(150, 158, 164)); d.rectangle([0, 0, 255, 159], outline=(150, 158, 164), width=8); put("freezer", im, 1024, 1366)
im = Image.new("RGB", (128, 256), (92, 74, 58)); d = ImageDraw.Draw(im)
d.rectangle([12, 14, 116, 112], outline=(70, 55, 43), width=4); d.rectangle([12, 128, 116, 240], outline=(70, 55, 43), width=4); d.rectangle([22, 34, 106, 74], fill=(232, 226, 208)); text(d, (64, 47), "STOCK ROOM", 12, (30, 30, 30)); text(d, (64, 62), "EMPLOYEES ONLY", 9, (170, 30, 30)); d.ellipse([102, 122, 112, 132], fill=(200, 180, 120))
put("door", grain(im, 4), 1280, 1366)
im = Image.new("RGB", (128, 128), (200, 192, 172)); d = ImageDraw.Draw(im); d.ellipse([4, 4, 124, 124], fill=(30, 30, 32)); d.ellipse([12, 12, 116, 116], fill=(244, 240, 226))
for k in range(12): d.line([64 + 42 * math.sin(k * math.pi / 6), 64 - 42 * math.cos(k * math.pi / 6), 64 + 48 * math.sin(k * math.pi / 6), 64 - 48 * math.cos(k * math.pi / 6)], fill=(30, 30, 30), width=3)
d.line([64, 64, 40, 50], fill=(20, 20, 20), width=6); d.line([64, 64, 84, 28], fill=(20, 20, 20), width=4); put("clock", im, 1408, 1366)
im = grain(Image.new("RGB", (256, 128), (44, 42, 44)), 12); d = ImageDraw.Draw(im); d.rectangle([8, 8, 248, 120], outline=(120, 34, 34), width=6); text(d, (128, 64), "COME ON IN", 30, (190, 170, 130)); put("mat", im, 1536, 1366)
# Family photos on the wall by the counter.
im = Image.new("RGB", (256, 128), (196, 186, 162)); d = ImageDraw.Draw(im)
for k, (x, w, h, tone) in enumerate(((8, 70, 96, (186, 160, 120)), (90, 90, 70, (150, 140, 126)), (192, 56, 88, (206, 170, 128)))):
    d.rectangle([x, 12, x + w, 12 + h], fill=(48, 32, 22)); d.rectangle([x + 6, 18, x + w - 6, 6 + h], fill=tone)
    for p in range(2 + k % 2): cx = x + 20 + p * 22; d.ellipse([cx - 7, h * .42, cx + 7, h * .42 + 15], fill=(84, 54, 38)); d.rounded_rectangle([cx - 11, h * .42 + 15, cx + 11, 5 + h], 5, fill=[(60, 80, 130), (170, 60, 50), (230, 226, 214)][p])
put("photos", im, 1536, 1494)
COLORS = {"cream": "d8cfb4", "steel": "8d9399", "dark": "24262b", "black": "121316", "wood": "8a5c36", "woodlight": "b07d4c", "white": "e9e7df", "red": "a81f24", "tube": "fffdf4", "gold": "d8a63c",
          "green": "2f7d4b", "blue": "2b5aa0", "paper": "ece4cc", "brass": "a98a4a", "grey": "a5a6a3", "frost": "dbe9f0"}
for i, (k, h) in enumerate(COLORS.items()): put(k, Image.new("RGB", (32, 32), tuple(int(h[j:j + 2], 16) for j in (0, 2, 4))), 1024 + (i % 8) * 32, 1540 + (i // 8) * 32)
atlas.save(os.path.join(WORK, "store_atlas.png"))
# Worn vinyl tiles, cream and dark red, eight to a side.
t = Image.new("RGB", (512, 512)); d = ImageDraw.Draw(t)
for r in range(8):
    for c in range(8):
        j = int(rng.integers(-9, 9)); base = (198, 186, 158) if (r + c) % 2 else (112, 34, 34)
        d.rectangle([c * 64, r * 64, c * 64 + 63, r * 64 + 63], fill=tuple(v + j for v in base), outline=(82, 66, 56))
wear = np.asarray(Image.fromarray((rng.random((16, 16)) * 255).astype("uint8")).resize((512, 512), Image.BICUBIC)).astype(float)[..., None] / 255
t = Image.fromarray(np.clip(np.asarray(t) * (.82 + .24 * wear), 0, 255).astype("uint8")); grain(t, 5).save(os.path.join(WORK, "store_floor.png"))


# ------------------------------------------------------------ building blocks
class Part:
    def __init__(self, name): self.name, self.bm = name, bmesh.new(); self.uv = self.bm.loops.layers.uv.new("UVMap")
    def face(self, pts, uvs):
        f = self.bm.faces.new([self.bm.verts.new(p) for p in pts])
        for l, t in zip(f.loops, uvs): l[self.uv].uv = t
        return f


room, floor, glow = Part("Room"), Part("Floor"), Part("Glow")


def uv(region, u, v, crop=(0, 0, 1, 1)):
    x, y, w, h = REGION[region]; m = 1.0
    u, v = crop[0] + u * (crop[2] - crop[0]), crop[1] + v * (crop[3] - crop[1])
    return ((x + m + u * (w - 2 * m)) / A, 1 - (y + m + (1 - v) * (h - 2 * m)) / A)


def quad(pts, region, crop=(0, 0, 1, 1), part=None):
    (part or room).face(pts, [uv(region, *c, crop) for c in ((0, 0), (1, 0), (1, 1), (0, 1))])


def wall(p, q, z0, z1, region, crop=(0, 0, 1, 1), part=None):
    """Upright, from p to q as you look at it, left to right."""
    quad([(*p, z0), (*q, z0), (*q, z1), (*p, z1)], region, crop, part)


def tiled(p, q, z0, z1, region, width):
    """The same picture side by side along a wall."""
    L = math.dist(p, q); n = max(1, round(L / width))
    at = lambda t: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
    for k in range(n): wall(at(k / n), at((k + 1) / n), z0, z1, region)


def box(x0, x1, y0, y1, z0, z1, color, skip="", part=None, **faces):
    """An axis box. skip: letters of sides nobody sees (f b l r t u); faces: f=("region", crop) paints one."""
    F = {"f": ((x0, y0), (x1, y0)), "b": ((x1, y1), (x0, y1)), "l": ((x0, y1), (x0, y0)), "r": ((x1, y0), (x1, y1))}
    for k, (p, q) in F.items():
        if k in skip: continue
        region, crop = faces.get(k, (color, (0, 0, 1, 1)))
        wall(p, q, z0, z1, region, crop, part)
    if "t" not in skip: r, c = faces.get("t", (color, (0, 0, 1, 1))); quad([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], r, c, part)
    if "u" not in skip: quad([(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)], color, part=part)


def cyl(x, y, z0, z1, r, color, seg=10, r1=None, part=None):
    r1 = r if r1 is None else r1; P = lambda k, rr, z: (x + math.cos(2 * math.pi * k / seg) * rr, y + math.sin(2 * math.pi * k / seg) * rr, z)
    for k in range(seg): quad([P(k, r, z0), P(k + 1, r, z0), P(k + 1, r1, z1), P(k, r1, z1)], color, part=part)
    (part or room).face([P(k, r1, z1) for k in range(seg)], [uv(color, .5, .5)] * seg)


SOLIDS = []
def solid(name, x0, x1, y0, y1, top):
    """Something to walk around. World z is -y. `eye`: how high it hides the player from the camera."""
    SOLIDS.append({"id": f"lil-jays-{name}", "x0": round(x0, 3), "x1": round(x1, 3), "z0": round(-y1, 3), "z1": round(-y0, 3), **({"eye": top} if top else {})})


# ------------------------------------------------------------ the shell
X0, X1, Y0, Y1, H = -3.7, 3.7, .25, 9.0, 3.05
DOOR = (-.597, .573, 2.222)                              # build_store.py's doorway
WIN = ((-3.21, -.79), (.78, 3.21)); WZ = (.79, 2.53)     # and its two windows
WAINSCOT = .95
def surface(p, q, z0, z1):
    """Wall paint: red boards to waist height, cream above."""
    if z0 < WAINSCOT:
        n = max(1, round(math.dist(p, q) / 1.9)); top = min(z1, WAINSCOT)
        for k in range(n):
            a, b = k / n, (k + 1) / n; at = lambda t: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
            wall(at(a), at(b), z0, top, "boards", (0, z0 / WAINSCOT, 1, top / WAINSCOT))
    if z1 > WAINSCOT: wall(p, q, max(z0, WAINSCOT), z1, "cream")
surface((X0, Y0), (X0, Y1), 0, H); surface((X1, Y1), (X1, Y0), 0, H); surface((X0, Y1), (X1, Y1), 0, H)
cuts = [X0, WIN[0][0], WIN[0][1], DOOR[0], DOOR[1], WIN[1][0], WIN[1][1], X1]
for k, (a, b) in enumerate(zip(cuts, cuts[1:])):          # the front wall, seen from inside
    for z0, z1 in ([(0, WZ[0]), (WZ[1], H)] if k in (1, 5) else [(DOOR[2], H)] if k == 3 else [(0, H)]): surface((b, Y0), (a, Y0), z0, z1)
for (a, b), (z0, z1), sill in ((WIN[0], WZ, 1), (WIN[1], WZ, 1), (DOOR[:2], (0, DOOR[2]), 0)):   # reveals through the wall's thickness
    y = .12 if sill else .18
    wall((a, y), (a, Y0), z0, z1, "cream"); wall((b, Y0), (b, y), z0, z1, "cream")
    quad([(a, Y0, z1), (b, Y0, z1), (b, y, z1), (a, y, z1)], "cream")
    if sill: quad([(a, y, z0), (b, y, z0), (b, Y0, z0), (a, Y0, z0)], "wood")
T = 2.4
floor.face([(X0, .18, .004), (X1, .18, .004), (X1, Y1, .004), (X0, Y1, .004)], [(x / T, y / T) for x, y in ((X0, .18), (X1, .18), (X1, Y1), (X0, Y1))])
nx, ny = 6, 7
for i in range(nx):
    for j in range(ny):
        xa, xb = X0 + (X1 - X0) * i / nx, X0 + (X1 - X0) * (i + 1) / nx; ya, yb = Y0 + (Y1 - Y0) * j / ny, Y0 + (Y1 - Y0) * (j + 1) / ny
        quad([(xa, yb, H), (xb, yb, H), (xb, ya, H), (xa, ya, H)], "ceiling")
for x in (-1.55, 1.35):
    for y in (1.9, 4.5, 7.1):
        box(x - .62, x + .62, y - .16, y + .16, H - .05, H - .002, "white", skip="ut")
        quad([(x - .57, y + .12, H - .052), (x + .57, y + .12, H - .052), (x + .57, y - .12, H - .052), (x - .57, y - .12, H - .052)], "tube", part=glow)
        quad([(x - .62, y + .16, H - .05), (x + .62, y + .16, H - .05), (x + .62, y - .16, H - .05), (x - .62, y - .16, H - .05)], "white")

# ------------------------------------------------------------ shelves along the left wall
ROWS = 4
def shelving(p, q, out, z1, crops, depth):
    """A bank of shelves: the picture set back a hand behind real boards and price rails. `out`: unit vector towards the aisle."""
    L = math.dist(p, q); ux, uy = (q[0] - p[0]) / L, (q[1] - p[1]) / L
    rows = len(crops[0]); h = (z1 - .1) / rows; back = .13
    P = lambda t, o: (p[0] + ux * t + out[0] * o, p[1] + uy * t + out[1] * o)
    w = L / len(crops)
    for k, col in enumerate(crops):
        for r, crop in enumerate(col): wall(P(k * w, -back), P((k + 1) * w, -back), .1 + r * h, .1 + (r + 1) * h, "shelf", crop)
    for r in range(rows + 1):
        z = .1 + r * h
        a, b, c, e = P(0, -depth), P(L, -depth), P(L, 0), P(0, 0)
        quad([(*e, z), (*c, z), (*b, z), (*a, z)], "steel"); quad([(*a, z - .03), (*b, z - .03), (*c, z - .03), (*e, z - .03)], "steel")
        wall(P(0, .004), P(L, .004), z - .035, z + .012, "paper" if r < rows else "steel")
        n = int(L / .3)
        for t in range(n) if r < rows else (): wall(P(L * (t + .3) / n, .008), P(L * (t + .55) / n, .008), z - .03, z + .008, ("white", "gold", "white")[t % 3])
    wall(P(0, -.02), P(L, -.02), 0, .1, "dark")
    for t in (0, L):
        for s in (-1, 1):
            a, b = P(t + s * .012, 0), P(t + s * .012, -depth)
            wall(*((b, a) if s < 0 else (a, b)), 0, z1 + .08, "steel")
        wall(P(t - .012, .001), P(t + .012, .001), 0, z1 + .08, "steel")
row = lambda k, a=0, b=1: (a, k / 4 + .006, b, (k + 1) / 4 + .004 if k < 3 else 1)
SH = (1.0, 6.2)
shelving((-3.25, SH[0]), (-3.25, SH[1]), (1, 0), 2.05, [[row(k) for k in range(4)], [row(k, .0, 1) for k in (0, 2, 1, 3)]], .45)
solid("shelves", X0, -3.25, SH[0] - .02, SH[1] + .02, 2.1)

# ------------------------------------------------------------ the low shelf down the middle
GX, GY = (-1.95, -1.05), (2.2, 5.5)
shelving((GX[1], GY[0]), (GX[1], GY[1]), (1, 0), 1.2, [[row(1), row(2)], [row(2, .3, 1), row(3, .3, 1)]], .4)
shelving((GX[0], GY[1]), (GX[0], GY[0]), (-1, 0), 1.2, [[row(0), row(3)], [row(1, .2, 1), row(2, .2, 1)]], .4)
box(GX[0] - .02, GX[1] + .02, GY[0] - .02, GY[1] + .02, 1.2, 1.235, "steel")
wall((GX[0], GY[0] - .015), (GX[1], GY[0] - .015), .1, 1.2, "shelf", (.05, .5, .45, 1)); wall((GX[1], GY[1] + .015), (GX[0], GY[1] + .015), .1, 1.2, "shelf", (.5, .25, .9, .75))
for y, s in ((GY[0] - .012, 1), (GY[1] + .012, -1)): wall((GX[0], y) if s > 0 else (GX[1], y), (GX[1], y) if s > 0 else (GX[0], y), 0, .1, "dark")
for i in range(5):                                        # tins and boxes standing on top
    y = 2.6 + i * .62
    box(-1.72, -1.28, y, y + .3, 1.235, 1.235 + (.2, .28, .16)[i % 3], ("gold", "red", "blue", "green", "woodlight")[i], skip="u", l=("shelf", row(1, i * .17, i * .17 + .17)), r=("shelf", row(1, i * .17, i * .17 + .17)))
solid("middle-shelf", GX[0], GX[1], GY[0], GY[1], 1.25)

# ------------------------------------------------------------ drink coolers along the right wall
CX, CY = 3.0, (1.6, 6.1)
for k, (a, b) in enumerate(((0, 1), (0, .5))):
    y1 = CY[1] - k * 3.0; y0 = y1 - 3.0 * (b - a)
    wall((CX, y1), (CX, y0), .1, 2.1, "cooler", (a, 0, b, 1), glow)
wall((CX, CY[1]), (CX, CY[0]), 0, .1, "black")
wall((CX - .05, CY[1]), (CX - .05, CY[0]), 2.1, 2.46, "header", part=glow)
box(CX - .049, X1, CY[0], CY[1], 2.1, 2.46, "red", skip="lr"); box(CX, X1, CY[0], CY[1], 0, 2.1, "dark", skip="lrtu")
for k in range(7): y = CY[0] + k * .75; box(CX - .035, CX, y - .022, y + .022, .08, 2.1, "black", skip="rtu")
solid("coolers", CX - .03, X1, CY[0], CY[1], 2.46)

# ------------------------------------------------------------ the counter
KX, KY, KH = (X0, 1.7), (6.9, 7.55), 1.02
tiled((KX[0], KY[0]), (KX[1], KY[0]), 0, KH - .04, "boards", 1.9); wall((KX[1], KY[0]), (KX[1], KY[1]), 0, KH - .04, "boards", (0, 0, .35, 1)); wall((KX[1], KY[1]), (KX[0], KY[1]), 0, KH - .04, "wood")
box(KX[0], KX[1] + .04, KY[0] - .05, KY[1] + .03, KH - .04, KH, "woodlight")
solid("counter", KX[0], KX[1], KY[0], KY[1], 1.02)
def rack(x0, x1, y0, z0, z1, crop):                       # candy and gum in front, stepped like a grandstand
    for s in range(3):
        a, b = z0 + (z1 - z0) * s / 3, z0 + (z1 - z0) * (s + 1) / 3; y = y0 + s * .07
        wall((x0, y), (x1, y), a, b, "shelf", (crop[0], crop[1] + s * .02, crop[2], crop[1] + s * .02 + .16)); quad([(x0, y, b), (x1, y, b), (x1, y + .07, b), (x0, y + .07, b)], "steel")
        for x, side in ((x0, 0), (x1, 1)): wall(*(((x, y0 + .21), (x, y)) if not side else ((x, y), (x, y0 + .21))), a, b, "dark")
    wall((x1, y0 + .21), (x0, y0 + .21), z0, z1, "dark")
rack(-1.35, -.55, 6.93, KH, KH + .3, (.0, .52, .5)); rack(.95, 1.55, 6.93, KH, KH + .3, (.5, .52, .9))
box(-.42, .04, 7.08, 7.5, KH, KH + .12, "dark", skip="u"); quad([(.02, 7.47, KH + .13), (-.40, 7.47, KH + .13), (-.40, 7.2, KH + .3), (.02, 7.2, KH + .3)], "register")
wall((-.42, 7.19), (.04, 7.19), KH + .12, KH + .31, "dark"); wall((-.42, 7.47), (-.42, 7.19), KH + .12, KH + .22, "dark"); wall((.04, 7.19), (.04, 7.47), KH + .12, KH + .22, "dark")
box(-.3, -.06, 7.1, 7.14, KH + .31, KH + .42, "black", skip="u"); quad([(-.28, 7.099, KH + .32), (-.08, 7.099, KH + .32), (-.08, 7.099, KH + .41), (-.28, 7.099, KH + .41)], "register", (.06, .68, .6, .94), glow)
for k in range(5): cyl(-2.95 + k * .24, 7.18, KH, KH + .2, .085, ("red", "gold", "green", "blue", "woodlight")[k], 12); cyl(-2.95 + k * .24, 7.18, KH + .2, KH + .235, .09, "steel", 12)
box(.3, .72, 7.2, 7.24, KH, KH + .4, "gold", f=("signs", (2 / 3, 2 / 3, 1, 1)))
box(-2.0, -1.62, 7.02, 7.4, KH, KH + .5, "black", skip="u"); box(-1.95, -1.67, 7.0, 7.03, KH + .08, KH + .36, "steel", skip="ub"); cyl(-1.81, 7.09, KH + .02, KH + .16, .055, "wood", 10)
wall((-2.0, 7.015), (-1.62, 7.015), KH + .37, KH + .49, "signs", (1 / 3, 1 / 3, 2 / 3, 2 / 3))

# ------------------------------------------------------------ the wall behind him
BY = 8.66
wall((-2.0, BY), (1.6, BY), .06, 2.46, "backwall"); wall((X0, BY), (-2.0, BY), .06, 2.46, "backwall", (0, 0, .47, 1))
box(X0, 1.64, BY - .03, Y1, 2.46, 2.52, "wood"); wall((1.64, BY - .03), (1.64, Y1), 0, 2.46, "wood"); box(X0, 1.64, BY - .03, BY, 0, .06, "dark", skip="ubl")
for z in (.06 + 2.4 * k for k in (.18, .36, .54)): box(X0, 1.62, BY - .05, BY, z, z + .025, "woodlight", skip="lb")
solid("back-shelves", X0, 1.64, BY - .05, Y1, 0)
quad([(2.3, Y1 - .012, 0), (3.2, Y1 - .012, 0), (3.2, Y1 - .012, 2.05), (2.3, Y1 - .012, 2.05)], "door")
for a, b, c, e in ((2.22, 2.3, 0, 2.13), (3.2, 3.28, 0, 2.13), (2.3, 3.2, 2.05, 2.13)): box(a, b, Y1 - .04, Y1, c, e, "wood", skip="bu")
quad([(1.72, Y1 - .01, 2.5), (2.12, Y1 - .01, 2.5), (2.12, Y1 - .01, 2.9), (1.72, Y1 - .01, 2.9)], "clock")
def sign(k, p, q, z0, z1): wall(p, q, z0, z1, "signs", (k % 3 / 3 + .008, 1 - (k // 3 + 1) / 3 + .008, (k % 3 + 1) / 3 - .008, 1 - k // 3 / 3 - .008))
sign(1, (-1.1, BY - .035), (-.55, BY - .035), 2.54, 2.98); sign(6, (.35, BY - .035), (.85, BY - .035), 2.54, 2.96)
wall((X1 - .012, 8.5), (X1 - .012, 7.3), 1.35, 1.95, "photos"); sign(5, (X1 - .012, 7.05), (X1 - .012, 6.5), 1.35, 1.95)
sign(7, (X0 + .012, 6.4), (X0 + .012, 6.85), 1.4, 1.95)
sign(8, (.62, Y0 + .012), (-.62, Y0 + .012), 2.3, 2.96)

# ------------------------------------------------------------ by the windows
box(1.05, 2.65, .3, .98, .06, .9, "white", skip="u", b=("white", (0, 0, 1, 1)), t=("freezer", (0, 0, 1, 1))); box(1.08, 2.62, .33, .95, 0, .06, "black", skip="tu")
sign(0, (2.2, .985), (1.5, .985), .2, .75); solid("freezer", 1.05, 2.65, Y0, .98, .9)
box(-3.45, -2.9, .3, .85, 0, 1.5, "blue", skip="u", b=("atm", (0, 0, 1, 1))); solid("atm", -3.45, -2.9, Y0, .85, 1.5)
for k, c in enumerate(("red", "gold")):
    x = -2.5 + k * .42; cyl(x, .55, 0, .06, .16, "black", 12); cyl(x, .55, .06, .75, .035, "steel", 8); cyl(x, .55, .75, .92, .13, c, 12, .15); cyl(x, .55, .92, 1.18, .15, "frost", 12, .12); cyl(x, .55, 1.18, 1.24, .12, c, 12, .04)
solid("gumball", -2.68, -1.9, Y0, .72, 1.2)
box(3.05, 3.65, .35, 1.35, 0, .5, "woodlight", skip="u"); box(3.08, 3.62, .38, 1.32, .5, .62, "paper", skip="u"); solid("papers", 3.0, X1, Y0, 1.4, .62)
quad([(-.55, .5, .012), (.55, .5, .012), (.55, 1.3, .012), (-.55, 1.3, .012)], "mat")
for k in range(3): box(3.12, 3.46, 6.25, 6.6, k * .16, k * .16 + .15, ("red", "blue", "red")[k])  # stacked drink crates by the coolers
solid("crates", 3.1, X1, 6.2, 6.62, .5)

# ------------------------------------------------------------ into Blender
def mat(name, image, emit=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(WORK, image), check_existing=True)
    nt.links.new(t.outputs["Color"], p.inputs["Base Color"]); p.inputs["Roughness"].default_value = .8
    if emit: nt.links.new(t.outputs["Color"], p.inputs["Emission Color"]); p.inputs["Emission Strength"].default_value = emit
    return m
def make(part, m):
    me = bpy.data.meshes.new(part.name); part.bm.normal_update(); bmesh.ops.remove_doubles(part.bm, verts=part.bm.verts, dist=1e-4); part.bm.to_mesh(me); me.materials.append(m)
    ob = bpy.data.objects.new(part.name, me); bpy.context.scene.collection.objects.link(ob); return ob
oroom, ofloor, oglow = make(room, mat("Room", "store_atlas.png")), make(floor, mat("Floor", "store_floor.png")), make(glow, mat("Glow", "store_atlas.png", 1.4))
print("TRIS", {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in (oroom, ofloor, oglow)})
sc = bpy.context.scene
for x in (-1.55, 1.35):
    for y in (1.9, 4.5, 7.1):
        l = bpy.data.objects.new("tube", bpy.data.lights.new("tube", "AREA")); sc.collection.objects.link(l)
        l.data.shape = "RECTANGLE"; l.data.size, l.data.size_y = 1.14, .24; l.data.energy = 62; l.data.color = (1, .95, .86); l.location = (x, y, H - .06)
l = bpy.data.objects.new("day", bpy.data.lights.new("day", "AREA")); sc.collection.objects.link(l)      # a little of the street through the windows
l.data.shape = "RECTANGLE"; l.data.size, l.data.size_y = 6, 1.8; l.data.energy = 30; l.data.color = (1, .82, .62); l.location = (0, .1, 1.7); l.rotation_euler = (math.pi / 2, 0, 0)
sc.render.engine = "CYCLES"; sc.cycles.samples = SAMPLES; sc.cycles.max_bounces = 5; sc.cycles.use_denoising = False
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[1].default_value = 0

bpy.ops.object.select_all(action="DESELECT"); ofloor.select_set(True); oroom.select_set(True); bpy.context.view_layer.objects.active = oroom; bpy.ops.object.join()
me = oroom.data; me.uv_layers.new(name="Lightmap"); me.uv_layers.active = me.uv_layers["Lightmap"]
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.0025, area_weight=0, scale_to_bounds=False); bpy.ops.object.mode_set(mode="OBJECT")
img = bpy.data.images.new("light", LIGHT, LIGHT, float_buffer=True); img.colorspace_settings.name = "Non-Color"
for s in oroom.material_slots:
    nt = s.material.node_tree; u = nt.nodes.new("ShaderNodeUVMap"); u.uv_map = "Lightmap"; t = nt.nodes.new("ShaderNodeTexImage"); t.name = "BAKE"; t.image = img; nt.links.new(u.outputs["UV"], t.inputs["Vector"]); nt.nodes.active = t
sc.render.bake.margin = 4; sc.render.bake.use_pass_color = False
bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})
px = np.array(img.pixels[:], dtype="float32").reshape(LIGHT, LIGHT, 4)[..., :3]
import cv2
px = cv2.bilateralFilter(cv2.medianBlur(px, 3), 5, .25, 2.0)
print("LIGHT mean", px.mean(), "p50/p95/max", np.percentile(px[px.sum(-1) > 0], [50, 95, 100]))
SCALE = 3.0                                               # light above this clips; src/strip/interiors multiplies it back
enc = np.clip(px / SCALE, 0, 1); enc = np.where(enc <= .0031308, enc * 12.92, 1.055 * enc ** (1 / 2.4) - .055)
Image.fromarray((enc[::-1] * 255 + .5).astype("uint8")).save(os.path.join(WORK, "store_light_atlas.png"))

# The baked light travels in the model as an occlusion picture on the second UV set; the city turns it back into light.
g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree"); g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat"); g.nodes.new("NodeGroupInput")
li = bpy.data.images.load(os.path.join(WORK, "store_light_atlas.png")); li.colorspace_settings.name = "Non-Color"
for s in oroom.material_slots:
    nt = s.material.node_tree; t = nt.nodes["BAKE"]; t.image = li; gn = nt.nodes.new("ShaderNodeGroup"); gn.node_tree = g; nt.links.new(t.outputs["Color"], gn.inputs["Occlusion"])
me.uv_layers.active = me.uv_layers[0]; me.uv_layers[0].active_render = True
bpy.ops.object.select_all(action="DESELECT"); oroom.select_set(True); oglow.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_apply=True, export_yup=True, export_image_format="AUTO", export_normals=False)
if MAP != "-":
    json.dump({"generatedBy": "art/strip/interiors/store.py", "light": SCALE, "solids": SOLIDS}, open(MAP, "w"), indent=1); open(MAP, "a").write("\n")
