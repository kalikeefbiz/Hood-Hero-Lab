"""Eastside (Rio Gabriel) street builder from streets.json.

python avenue.py -- <streets.json> <id> <out.blend>

Matches Reservoir street conventions (art/reservoir/scripts/avenue.py):
- Config in three.js metres (x east, z south), converted to Blender (y = -z).
- Road surface at -0.15, sidewalks at 0.0, roads 9.4 m wide, sidewalks 3.2 m wide.
- Supports multiple north-south cross streets (Rio Gabriel Blvd, Mission St, El Camino Ave)
  via cross_x: [[x0, x1], ...] and cross_legs: [[x0, x1, z_from, z_to], ...].
- Reuses all Reservoir shared tileables (asphalt, sidewalk, concrete, yard, chainlink, grass).
- `trees`: [[x, z, "leafy"|"bare"]], the Southside's street trees (South-West and South-East use both kinds).
- `leg_walk`: how wide the cross streets' sidewalks are (2.6 unless given). `legs_only`: no east-west road.
- Adds Eastside-specific details from the approved master: Mexican fan palm trees
  (Eastside-only), red & yellow curb paint accents, and Rio Gabriel pole banners.
"""
import sys, os, json, math, random
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "art", "strip", "scripts"))

import bpy
from lib3d import Builder, material, srgb, reset

a = sys.argv[sys.argv.index("--") + 1:]
C = json.load(open(a[0]))[a[1]]
OUT = a[2]
reset()
random.seed(C.get("seed", 17))

def ensure_eastside_street_textures():
    tex_dir = "/tmp/lj/tex"
    os.makedirs(tex_dir, exist_ok=True)

    frond_path = os.path.join(tex_dir, "eastside_palm_frond.png")
    if not os.path.exists(frond_path):
        im = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        dr = ImageDraw.Draw(im)
        dr.line([(128, 252), (128, 128)], fill=(118, 102, 64, 255), width=7)
        for i in range(19):
            ang = math.radians(-105 + i * (210 / 18.0))
            length = 112 - abs(i - 9) * 3.5 + (i % 2) * 5
            x1 = 128 + math.sin(ang) * length
            y1 = 132 - math.cos(ang) * length
            g = 98 + (i * 7) % 24
            r = 72 + (i * 5) % 22
            b = 42 + (i * 3) % 14
            px = math.cos(ang) * 5.5
            py = math.sin(ang) * 5.5
            dr.polygon([(128 - px * 0.4, 132 - py * 0.4), (128 + px * 0.4, 132 + py * 0.4), (x1, y1)],
                       fill=(r, g, b, 255))
            dr.line([(128, 132), (x1, y1)], fill=(min(255, r + 24), min(255, g + 20), min(255, b + 12), 255), width=1)
        im.save(frond_path)

    trunk_path = os.path.join(tex_dir, "eastside_palm_trunk.png")
    if not os.path.exists(trunk_path):
        im = Image.new("RGB", (128, 256), (104, 86, 68))
        dr = ImageDraw.Draw(im)
        for y in range(0, 256, 12):
            c = 82 + (y * 13) % 26
            dr.rectangle([0, y, 128, y + 6], fill=(c + 12, c, c - 14))
            for x in range(0, 128, 16):
                dr.line([(x, y), (x + 12, y + 11)], fill=(62, 50, 38), width=2)
                dr.line([(x + 12, y), (x, y + 11)], fill=(74, 60, 46), width=1)
        im.save(trunk_path)

    banner_path = os.path.join(tex_dir, "eastside_pole_banner.png")
    if not os.path.exists(banner_path):
        im = Image.new("RGB", (128, 256), (216, 166, 46))
        dr = ImageDraw.Draw(im)
        dr.rectangle([0, 0, 128, 26], fill=(228, 222, 206))
        dr.rectangle([0, 194, 128, 226], fill=(228, 222, 206))
        dr.rectangle([10, 36, 118, 184], outline=(112, 76, 22), width=3)
        dr.polygon([(40, 86), (46, 56), (56, 72), (64, 50), (72, 72), (82, 56), (88, 86)], fill=(112, 76, 22))
        dr.rectangle([24, 108, 104, 124], fill=(82, 54, 18))
        dr.rectangle([32, 136, 96, 150], fill=(82, 54, 18))
        im.save(banner_path)

ensure_eastside_street_textures()

M = {
    "asphalt": material("S_Asphalt", "asphalt_albedo.png", rough=0.92, normal="asphalt_normal.png"),
    "walk": material("S_Sidewalk", "sidewalk_albedo.png", rough=0.9, normal="sidewalk_normal.png"),
    "curb": material("S_Curb", "concrete_albedo.png", rough=0.9, normal="concrete_normal.png", tint=srgb("d8d2c8")),
    "curb_red": material("E_CurbRed", "concrete_albedo.png", rough=0.88, normal="concrete_normal.png", tint=srgb("9c3c34")),
    "curb_yel": material("E_CurbYel", "concrete_albedo.png", rough=0.88, normal="concrete_normal.png", tint=srgb("cca034")),
    "yard": material("S_Yard", "yard_albedo.png", rough=0.98),
    "lot": material("S_LotPaving", "asphalt_albedo.png", rough=0.95, tint=srgb("b8b2a8")),
    "paint_y": material("S_PaintYellow", color=srgb("d6a531"), rough=0.7),
    "paint_w": material("S_PaintWhite", color=srgb("d8d6cf"), rough=0.7),
    "fence": material("S_Fence", "chainlink.png", rough=0.5, metal=0.6, alpha=True),
    "galv": material("S_Galvanized", color=srgb("8a8d90"), rough=0.45, metal=0.8),
    "pole": material("S_WoodPole", color=srgb("4a3b2d"), rough=0.9),
    "pole_wrap": material("E_PoleWrap", color=srgb("dfd9cc"), rough=0.85),
    "pole_gold": material("E_PoleGold", color=srgb("d8a62e"), rough=0.82),
    "banner": material("E_PoleBanner", "eastside_pole_banner.png", rough=0.82),
    "wire": material("S_Wire", color=srgb("151515"), rough=0.6),
    "lens": material("S_Lamp_Lens", color=srgb("fff1d0"), rough=0.2, emit_color=(1.0, 0.78, 0.5), emit_strength=3.0),
    "hydrant": material("S_Hydrant", color=srgb("b8322a"), rough=0.5, metal=0.2),
    "bin": material("S_Bin", color=srgb("24272a"), rough=0.6),
    "grass": material("S_Grass", "grass_card.png", rough=0.9, alpha=True),
    "bark": material("SS_Bark", color=srgb("4a3d33"), rough=0.95),
    "leaves": material("SS_Leaves", "south_leaves.png", rough=0.9, alpha=True),
    "palm_trunk": material("E_PalmTrunk", "eastside_palm_trunk.png", rough=0.95),
    "palm_skirt": material("E_PalmSkirt", color=srgb("8c7450"), rough=0.96),
    "palm_frond": material("E_PalmFrond", "eastside_palm_frond.png", rough=0.85, alpha=True),
}
B = Builder(M)
B.use(C["name"])

Y = lambda z: -z
X0, X1 = C["x0"], C["x1"]
RN = Y(C["zn"])
RS = RN - 9.4
NC = RN + 3.2
SC = RS - 3.2
RZ, SZ = -0.15, 0.0

def ground(x0, x1, y0, y1, z, mat, tile):
    y0, y1 = min(y0, y1), max(y0, y1)
    B.quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), mat, tile)

def curb_x(xa, xb, y, facing, mat="curb"):
    if facing < 0:
        B.quad((xa, y, RZ), (xb, y, RZ), (xb, y, SZ), (xa, y, SZ), mat, (1, 0.3))
    else:
        B.quad((xb, y, RZ), (xa, y, RZ), (xa, y, SZ), (xb, y, SZ), mat, (1, 0.3))

def curb_y(ya, yb, x, facing, mat="curb"):
    ya, yb = min(ya, yb), max(ya, yb)
    if facing > 0:
        B.quad((x, ya, RZ), (x, yb, RZ), (x, yb, SZ), (x, ya, SZ), mat, (1, 0.3))
    else:
        B.quad((x, yb, RZ), (x, ya, RZ), (x, ya, SZ), (x, yb, SZ), mat, (1, 0.3))

# Compute non-crossing sidewalk segments along X
cross_xs = sorted([tuple(cx) for cx in C.get("cross_x", []) if X0 < cx[0] and cx[1] < X1])
segs = []
cur = X0
for cx0, cx1 in cross_xs:
    if cx0 > cur + 0.1:
        segs.append((cur, cx0))
    cur = cx1
if X1 > cur + 0.1:
    segs.append((cur, X1))
if C.get("legs_only"):
    segs, cross_xs = [], []

if not C.get("legs_only"):
    ground(X0, X1, RS, RN, RZ, "asphalt", (4, 4))
for xa, xb in segs:
    curb_x(xa, xb, RN, -1)
    curb_x(xa, xb, RS, 1)
    ground(xa, xb, RN, NC, SZ, "walk", (3, 3))
    ground(xa, xb, SC, RS, SZ, "walk", (3, 3))

# Painted Eastside red/yellow curb accent strips
for side, xa, xb, col in C.get("curb_paint", []):
    y = RN if side == "n" else RS
    mat = "curb_red" if col == "red" else "curb_yel"
    dy = -0.005 if side == "n" else 0.005
    curb_x(xa, xb, y + dy, -1 if side == "n" else 1, mat)
    if side == "n":
        ground(xa, xb, y, y + 0.16, SZ + 0.004, mat, (1, 0.3))
    else:
        ground(xa, xb, y - 0.16, y, SZ + 0.004, mat, (1, 0.3))

# Crossing asphalt aprons & crosswalks for every north-south cross street
for cx0, cx1 in cross_xs:
    for ya, yb in ((RN, NC), (SC, RS)):
        ground(cx0, cx1, ya, yb, RZ, "asphalt", (1, 1))
        curb_y(ya, yb, cx0, 1)
        curb_y(ya, yb, cx1, -1)
    # Crosswalks
    cw = cx1 - cx0
    n_bars = max(4, int(cw / 0.9))
    for i in range(n_bars):
        x = cx0 + 0.45 + i * 0.9
        if x + 0.5 > cx1 - 0.2:
            break
        for ya, yb in ((RN + 0.5, RN + 2.8), (RS - 2.8, RS - 0.5)):
            B.quad((x, ya, RZ + 0.004), (x + 0.5, ya, RZ + 0.004),
                   (x + 0.5, yb, RZ + 0.004), (x, yb, RZ + 0.004), "paint_w", (1, 1))
    for side_x0 in (cx0 - 2.8, cx1 + 0.4):
        for i in range(10):
            y = RS + 0.5 + i * 0.9
            B.quad((side_x0, y, RZ + 0.004), (side_x0 + 2.2, y, RZ + 0.004),
                   (side_x0 + 2.2, y + 0.5, RZ + 0.004), (side_x0, y + 0.5, RZ + 0.004), "paint_w", (1, 1))

LW = C.get("leg_walk", 2.6)
# North-south connecting road legs (Rio Gabriel Blvd, Mission St, El Camino Ave)
for cx0, cx1, za, zb in C.get("cross_legs", []):
    ya, yb = Y(za), Y(zb)
    ground(cx0, cx1, ya, yb, RZ, "asphalt", (4, 4))
    curb_y(ya, yb, cx0, 1)
    curb_y(ya, yb, cx1, -1)
    ground(cx0 - LW, cx0, ya, yb, SZ, "walk", (3, 3))
    ground(cx1, cx1 + LW, ya, yb, SZ, "walk", (3, 3))
    # Yellow dashed centerline on north-south street
    mx = (cx0 + cx1) / 2.0
    ya_, yb_ = min(ya, yb), max(ya, yb)
    for xx in (mx - 0.07, mx + 0.07):
        B.quad((xx - 0.04, ya_, RZ + 0.004), (xx + 0.04, ya_, RZ + 0.004),
               (xx + 0.04, yb_, RZ + 0.004), (xx - 0.04, yb_, RZ + 0.004), "paint_y", (1, 1))

if "base" in C:
    x0, x1, z0, z1 = C["base"]
    ground(x0, x1, Y(z0), Y(z1), -0.22, "yard", (6, 6))
for x0, x1, z0, z1 in C.get("yards", []):
    ground(x0, x1, Y(z0), Y(z1), SZ - 0.02, "yard", (4, 4))
for x0, x1, z0, z1 in C.get("lots", []):
    ground(x0, x1, Y(z0), Y(z1), SZ - 0.01, "lot", (4, 4))

# Double yellow centerline on main east-west road between crossings
MID = (RN + RS) / 2.0
for xa, xb in segs:
    pa = xa + (3.0 if any(abs(xa - cx1) < 0.2 for _, cx1 in cross_xs) else 0.0)
    pb = xb - (3.0 if any(abs(xb - cx0) < 0.2 for cx0, _ in cross_xs) else 0.0)
    if pb <= pa + 1.0:
        continue
    for yy in (MID - 0.08, MID + 0.08):
        B.quad((pa, yy - 0.05, RZ + 0.004), (pb, yy - 0.05, RZ + 0.004),
               (pb, yy + 0.05, RZ + 0.004), (pa, yy + 0.05, RZ + 0.004), "paint_y", (1, 1))

# Chain-link fences
def fence(p0, p1, h=1.4):
    (x0, y0), (x1, y1) = p0, p1
    L = math.hypot(x1 - x0, y1 - y0)
    B.face([(x0, y0, 0.02), (x1, y1, 0.02), (x1, y1, h), (x0, y0, h)], "fence", [(0, 0), (L, 0), (L, h), (0, h)])
    B.face([(x1, y1, 0.02), (x0, y0, 0.02), (x0, y0, h), (x1, y1, h)], "fence", [(L, 0), (0, 0), (0, h), (L, h)])
    B.cyl((x0, y0, h), (x1, y1, h), 0.02, "galv", 6, caps=False)
    n = max(1, int(L / 2.5))
    for i in range(n + 1):
        t = i / n
        B.cyl((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 0),
              (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, h + 0.05), 0.03, "galv", 6)

for x0, z0, x1, z1, h in C.get("fences", []):
    fence((x0, Y(z0)), (x1, Y(z1)), h)

# Utility poles, overhead wires, streetlights, Eastside pole wraps & Rio Gabriel banners
PY = RN + 0.45
poles = C.get("poles_n", [])
banner_set = set(C.get("banners", []))
for x in poles:
    B.cyl((x, PY, 0.0), (x, PY, 9.4), 0.15, "pole", 8, r1=0.12)
    B.cyl((x, PY, 1.05), (x, PY, 1.95), 0.156, "pole_wrap", 8, caps=False, r1=0.153)
    B.cyl((x, PY, 1.40), (x, PY, 1.62), 0.160, "pole_gold", 8, caps=False, r1=0.159)
    B.box(x - 1.1, x + 1.1, PY - 0.07, PY + 0.07, 8.6, 8.74, "pole")
    B.cyl((x, PY, 6.2), (x, PY - 1.6, 6.45), 0.045, "galv", 6)
    B.obox((x, PY - 1.85, 6.32), (0.32, 0.65, 0.16), 0.0, "galv")
    B.face([(x - 0.13, PY - 2.12, 6.315), (x + 0.13, PY - 2.12, 6.315),
            (x + 0.13, PY - 1.58, 6.315), (x - 0.13, PY - 1.58, 6.315)], "lens", [(0, 0)] * 4)
    if x in banner_set:
        bx0, bx1, bz0, bz1 = x + 0.18, x + 0.72, 4.4, 5.55
        B.cyl((x + 0.12, PY, bz1), (bx1 + 0.04, PY, bz1), 0.015, "galv", 5)
        B.cyl((x + 0.12, PY, bz0), (bx1 + 0.04, PY, bz0), 0.015, "galv", 5)
        B.face([(bx0, PY - 0.01, bz0), (bx1, PY - 0.01, bz0), (bx1, PY - 0.01, bz1), (bx0, PY - 0.01, bz1)],
               "banner", [(0, 0), (1, 0), (1, 1), (0, 1)])
        B.face([(bx1, PY + 0.01, bz0), (bx0, PY + 0.01, bz0), (bx0, PY + 0.01, bz1), (bx1, PY + 0.01, bz1)],
               "banner", [(0, 0), (1, 0), (1, 1), (0, 1)])

def wire(p0, p1, sag=0.45, n=8):
    pts = [(p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t,
            p0[2] + (p1[2] - p0[2]) * t - sag * 4 * t * (1 - t)) for t in (i / n for i in range(n + 1))]
    for p, q in zip(pts, pts[1:]):
        B.cyl(p, q, 0.012, "wire", 4, caps=False)

for p, q in zip(poles, poles[1:]):
    for dx in (-0.9, 0.0, 0.9):
        wire((p + dx, PY, 8.86), (q + dx, PY, 8.86))

for x in C.get("lights_s", []):
    y = RS - 0.45
    B.cyl((x, y, 0.0), (x, y, 6.6), 0.09, "galv", 8, r1=0.07)
    B.cyl((x, y, 6.4), (x, y + 1.6, 6.6), 0.045, "galv", 6)
    B.obox((x, y + 1.85, 6.5), (0.32, 0.65, 0.16), 0.0, "galv")
    B.face([(x - 0.13, y + 1.58, 6.495), (x + 0.13, y + 1.58, 6.495),
            (x + 0.13, y + 2.12, 6.495), (x - 0.13, y + 2.12, 6.495)], "lens", [(0, 0)] * 4)

# Eastside-only Mexican fan palm trees
def palm_tree(x, z_world, h=11.5, lean_x=0.35, lean_y=-0.15):
    y = Y(z_world)
    segs = 5
    pts = []
    for i in range(segs + 1):
        t = i / float(segs)
        pts.append((x + lean_x * (t ** 1.6), y + lean_y * (t ** 1.6), h * t))
    for i in range(segs):
        t0, t1 = i / float(segs), (i + 1) / float(segs)
        r0 = 0.24 * (1.0 - 0.42 * t0)
        r1 = 0.24 * (1.0 - 0.42 * t1)
        B.cyl(pts[i], pts[i + 1], r0, "palm_trunk", seg=7, caps=(i == 0), r1=r1)
    top = pts[-1]
    B.cyl((top[0], top[1], top[2] - 0.95), (top[0], top[1], top[2] - 0.1), 0.34, "palm_skirt", seg=7, r1=0.22)
    for n_fronds, lift, droop, flen, fw, phase in ((5, 0.95, 0.35, 2.25, 0.92, 0.1),
                                                   (6, 0.25, -0.55, 2.45, 0.98, 0.55)):
        for i in range(n_fronds):
            ang = phase + 2.0 * math.pi * i / n_fronds
            ca, sa = math.cos(ang), math.sin(ang)
            tx, ty = -sa * (fw * 0.5), ca * (fw * 0.5)
            p0 = (top[0], top[1], top[2] - 0.05)
            pm = (top[0] + ca * flen * 0.52, top[1] + sa * flen * 0.52, top[2] + lift)
            p2 = (top[0] + ca * flen, top[1] + sa * flen, top[2] + droop)
            q1 = [(p0[0] - tx * 0.35, p0[1] - ty * 0.35, p0[2]),
                  (p0[0] + tx * 0.35, p0[1] + ty * 0.35, p0[2]),
                  (pm[0] + tx, pm[1] + ty, pm[2]),
                  (pm[0] - tx, pm[1] - ty, pm[2])]
            q2 = [(pm[0] - tx, pm[1] - ty, pm[2]),
                  (pm[0] + tx, pm[1] + ty, pm[2]),
                  (p2[0] + tx * 0.75, p2[1] + ty * 0.75, p2[2]),
                  (p2[0] - tx * 0.75, p2[1] - ty * 0.75, p2[2])]
            B.face(q1, "palm_frond", [(0, 0), (1, 0), (1, 0.55), (0, 0.55)])
            B.face(q1[::-1], "palm_frond", [(0, 0.55), (1, 0.55), (1, 0), (0, 0)])
            B.face(q2, "palm_frond", [(0, 0.55), (1, 0.55), (1, 1), (0, 1)])
            B.face(q2[::-1], "palm_frond", [(0, 1), (1, 1), (1, 0.55), (0, 0.55)])

for p in C.get("palms", []):
    palm_tree(*p)

# Leafy or bare street trees in sidewalk pits, as on the Southside
for x, z, kind in C.get("trees", []):
    y = Y(z)
    B.box(x - 0.6, x + 0.6, y - 0.6, y + 0.6, -0.02, 0.012, "yard")
    h = random.uniform(5.5, 7.5)
    B.cyl((x, y, 0), (x, y, h * 0.5), 0.16, "bark", 6, r1=0.11)
    if kind == "bare":
        for k in range(5):
            a_ = k * 2 * math.pi / 5 + random.uniform(-0.3, 0.3)
            L = random.uniform(1.6, 2.6)
            z0 = h * 0.45 + k * 0.25
            B.cyl((x, y, z0), (x + math.cos(a_) * L, y + math.sin(a_) * L, z0 + L * 0.9), 0.07, "bark", 5, r1=0.025)
        continue
    r, zc = random.uniform(2.1, 2.8), h * 0.5
    for k in range(3):
        a_ = k * math.pi / 3 + random.uniform(0, 0.4)
        dx, dy = math.cos(a_) * r, math.sin(a_) * r
        B.face([(x - dx, y - dy, zc - r * 0.3), (x + dx, y + dy, zc - r * 0.3),
                (x + dx, y + dy, zc + r * 1.5), (x - dx, y - dy, zc + r * 1.5)],
               "leaves", [(0, 0), (1, 0), (1, 1), (0, 1)])
    B.face([(x - r, y - r, zc + r * 0.55), (x + r, y - r, zc + r * 0.55),
            (x + r, y + r, zc + r * 0.55), (x - r, y + r, zc + r * 0.55)],
           "leaves", [(0, 0), (1, 0), (1, 1), (0, 1)])

for x, z in C.get("hydrants", []):
    y = Y(z)
    B.cyl((x, y, 0.0), (x, y, 0.62), 0.13, "hydrant", 10)
    B.cyl((x, y, 0.62), (x, y, 0.75), 0.15, "hydrant", 10, r1=0.06)
    B.cyl((x - 0.2, y, 0.42), (x + 0.2, y, 0.42), 0.055, "hydrant", 8)

for x, z in C.get("bins", []):
    B.cyl((x, Y(z), 0.0), (x, Y(z), 1.0), 0.3, "bin", 10, r1=0.34)

for _ in range(C.get("weeds", 24)):
    x = random.uniform(X0 + 1, X1 - 1)
    if any(cx0 - 1 < x < cx1 + 1 for cx0, cx1 in cross_xs):
        continue
    y = random.uniform(NC - 0.28, NC - 0.05) if random.random() < 0.7 else random.uniform(SC + 0.05, SC + 0.28)
    for ang in (0.0, math.pi / 2.0):
        s = random.uniform(0.25, 0.42)
        dx, dy = math.cos(ang) * 0.45 * s, math.sin(ang) * 0.45 * s
        B.face([(x - dx, y - dy, 0.0), (x + dx, y + dy, 0.0),
                (x + dx, y + dy, 0.7 * s), (x - dx, y - dy, 0.7 * s)],
               "grass", [(0, 0), (1, 0), (1, 1), (0, 1)])

B.finish()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("STREET", C["name"], "saved to", OUT)
