"""Courtyard Apartments (rio.courtyard) from authoritative standalone render.

python courtyard_apts.py -- <ref dir> <out.blend>

Conventions: metres, Y-up after glTF export (Blender Z up, front faces -Y -> +Z in three.js),
origin at grade under center of the front arched gateway.
"""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "art", "strip", "scripts"))

import bpy
from lib3d import Builder, material, srgb, reset

args = sys.argv[sys.argv.index("--") + 1:]
REF, OUT = args[0], args[1]
reset()

os.makedirs("/tmp/lj/tex", exist_ok=True)
det = np.asarray(Image.open("/tmp/lj/tex/concrete_albedo.png").convert("RGB").resize((512, 512), Image.LANCZOS)).astype(np.float32)
det_lum = det.mean(2, keepdims=True)
det_lum = 1.0 + (det_lum / det_lum.mean() - 1.0) * 0.75

# Warm cream stucco & dusty coral pilaster stucco matched to standalone-courtyard-apartments.png
def save_stucco(path, rgb):
    arr = np.clip(np.array(rgb, dtype=np.float32)[None, None, :] * det_lum, 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(path)

save_stucco("/tmp/lj/tex/courtyard_cream.png", (222, 198, 162))
save_stucco("/tmp/lj/tex/courtyard_coral.png", (208, 148, 118))
save_stucco("/tmp/lj/tex/courtyard_plinth.png", (184, 150, 116))

# Reuse mission_tile.png if already generated, otherwise synthesize matching barrel tile texture
if not os.path.exists("/tmp/lj/tex/mission_tile.png"):
    tile_im = Image.new("RGB", (512, 512), (130, 62, 36))
    tdr = ImageDraw.Draw(tile_im)
    cols = 16
    cw = 512 / cols
    for i in range(cols):
        x0, x1 = int(i * cw), int((i + 1) * cw)
        for px in range(x0, x1):
            u = (px - x0) / max(1.0, (x1 - x0))
            shade = 0.62 + 0.45 * math.sin(u * math.pi)
            tdr.line([(px, 0), (px, 512)], fill=(int(min(255, 198 * shade)), int(min(255, 102 * shade)), int(min(255, 58 * shade))))
    for y in range(0, 512, 42):
        tdr.rectangle([0, y, 512, y + 4], fill=(82, 36, 20))
    t_arr = np.clip(np.asarray(tile_im).astype(np.float32) * (0.88 + 0.12 * det_lum), 0, 255).astype(np.uint8)
    Image.fromarray(t_arr).save("/tmp/lj/tex/mission_tile.png")

# Horizontal-blind apartment window + night emissive
win_im = Image.new("RGB", (128, 128), (44, 44, 46))
wdr = ImageDraw.Draw(win_im)
wdr.rectangle([6, 6, 122, 122], fill=(124, 122, 116))
for y in range(10, 120, 6):
    wdr.line([(8, y), (120, y)], fill=(86, 84, 80), width=2)
wdr.rectangle([61, 4, 67, 124], fill=(44, 42, 40))
win_im.save("/tmp/lj/tex/courtyard_win.png")

wem = Image.new("RGB", (128, 128), (0, 0, 0))
edr = ImageDraw.Draw(wem)
edr.rectangle([10, 10, 118, 118], fill=(215, 170, 96))
for y in range(10, 120, 6):
    edr.line([(8, y), (120, y)], fill=(65, 50, 28), width=2)
edr.rectangle([61, 4, 67, 124], fill=(0, 0, 0))
wem.save("/tmp/lj/tex/courtyard_win_emissive.png")

# Wooden apartment door (does not glow at night)
dim = Image.new("RGB", (128, 256), (92, 56, 36))
ddr = ImageDraw.Draw(dim)
ddr.rectangle([16, 20, 112, 112], outline=(56, 32, 18), width=4)
ddr.rectangle([16, 134, 112, 232], outline=(56, 32, 18), width=4)
ddr.ellipse([96, 126, 106, 136], fill=(178, 152, 92))
dim.save("/tmp/lj/tex/courtyard_door.png")

M = {
    "cream": material("CA_Cream", "courtyard_cream.png", rough=0.90),
    "coral": material("CA_Coral", "courtyard_coral.png", rough=0.88),
    "plinth": material("CA_Plinth", "courtyard_plinth.png", rough=0.92),
    "tile": material("CA_Tile", "mission_tile.png", rough=0.78),
    "terracotta": material("CA_Terracotta", color=srgb("a95738"), rough=0.80),
    "concrete": material("R_Concrete", "concrete_albedo.png", rough=0.92, normal="concrete_normal.png"),
    "walk": material("S_Sidewalk", "sidewalk_albedo.png", rough=0.90, normal="sidewalk_normal.png"),
    "win": material("CA_Window", "courtyard_win.png", rough=0.22, emissive="courtyard_win_emissive.png", emit_strength=0.0),
    "door": material("CA_Door", "courtyard_door.png", rough=0.72),
    "iron": material("R_DarkMetal", color=srgb("2b2d30"), rough=0.5, metal=0.7),
    "wood": material("CA_Wood", color=srgb("4a2e1b"), rough=0.88),
    "bulb": material("R_Bulb", color=srgb("ffe2a8"), rough=0.3, emit_color=(1.0, 0.82, 0.55), emit_strength=4.0),
}
B = Builder(M)
B.use("RioCourtyardApartments")

W = 9.6       # total width 19.2 m
D = 18.8      # total depth 18.8 m
H1 = 3.25     # ground floor height
H2 = 6.35     # 2nd floor eave height
HR = 8.15     # hip roof ridge height

# Central concrete-tiled courtyard floor + terracotta inner border
B.quad((-W, 0.0, 0.01), (W, 0.0, 0.01), (W, D, 0.01), (-W, D, 0.01), "walk", (2.6, 2.6))
# Terracotta entry apron inside gateway
B.quad((-1.9, -0.9, 0.02), (1.9, -0.9, 0.02), (1.9, 3.8, 0.02), (-1.9, 3.8, 0.02), "terracotta", (1.2, 1.2))
# 3 entry steps at arched gate
for i in range(3):
    zt = 0.32 * (3 - i) / 3.0
    B.box(-1.55, 1.55, -0.32 * (i + 1), -0.32 * i, 0.0, zt, "terracotta")

def win_front(x0, x1, y, z0, z1, facing=-1):
    off = -0.02 if facing < 0 else 0.02
    if facing < 0:
        B.face([(x0, y + off, z0), (x1, y + off, z0), (x1, y + off, z1), (x0, y + off, z1)], "win", [(0, 0), (1, 0), (1, 1), (0, 1)])
        B.box(x0 - 0.08, x1 + 0.08, y - 0.14, y, z0 - 0.10, z0, "plinth")
    else:
        B.face([(x1, y + off, z0), (x0, y + off, z0), (x0, y + off, z1), (x1, y + off, z1)], "win", [(0, 0), (1, 0), (1, 1), (0, 1)])
        B.box(x0 - 0.08, x1 + 0.08, y, y + 0.14, z0 - 0.10, z0, "plinth")

def win_side(x, y0, y1, z0, z1, facing=1):
    off = 0.02 if facing > 0 else -0.02
    if facing > 0:
        B.face([(x + off, y0, z0), (x + off, y1, z0), (x + off, y1, z1), (x + off, y0, z1)], "win", [(0, 0), (1, 0), (1, 1), (0, 1)])
        B.box(x, x + 0.12, y0 - 0.06, y1 + 0.06, z0 - 0.09, z0, "plinth")
    else:
        B.face([(x + off, y1, z0), (x + off, y0, z0), (x + off, y0, z1), (x + off, y1, z1)], "win", [(0, 0), (1, 0), (1, 1), (0, 1)])
        B.box(x - 0.12, x, y0 - 0.06, y1 + 0.06, z0 - 0.09, z0, "plinth")

def door_front(x0, x1, y, z0, z1):
    B.face([(x0, y - 0.02, z0), (x1, y - 0.02, z0), (x1, y - 0.02, z1), (x0, y - 0.02, z1)], "door", [(0, 0), (1, 0), (1, 1), (0, 1)])

def door_side(x, y0, y1, z0, z1, facing=1):
    off = 0.02 if facing > 0 else -0.02
    if facing > 0:
        B.face([(x + off, y0, z0), (x + off, y1, z0), (x + off, y1, z1), (x + off, y0, z1)], "door", [(0, 0), (1, 0), (1, 1), (0, 1)])
    else:
        B.face([(x + off, y1, z0), (x + off, y0, z0), (x + off, y0, z1), (x + off, y1, z1)], "door", [(0, 0), (1, 0), (1, 1), (0, 1)])

def lantern(x, y, z):
    B.box(x - 0.08, x + 0.08, y - 0.14, y, z - 0.14, z + 0.14, "iron")
    B.box(x - 0.05, x + 0.05, y - 0.15, y - 0.02, z - 0.08, z + 0.08, "bulb")

# ---------------------------------------------------------------- Front single-story wing + mission arched gateway
# Left & right front ground-floor wings (y: 0..3.4)
for side in (-1, 1):
    xa = -W if side < 0 else 1.85
    xb = -1.85 if side < 0 else W
    B.box(xa, xb, 0.0, 3.4, 0.0, 0.65, "plinth", tile=(2, 1))
    B.box(xa, xb, 0.0, 3.4, 0.65, H1, "cream", tile=(3, 2))
    # Dusty-coral corner pilasters
    cx = -W + 0.45 if side < 0 else W - 0.45
    B.box(cx - 0.48, cx + 0.48, -0.06, 0.65, 0.65, H1, "coral")
    # Sloped terracotta front roof cap over front wing
    B.roof([(xa - 0.15, -0.35, H1 - 0.10), (xb + 0.15, -0.35, H1 - 0.10), (xb + 0.15, 1.7, H1 + 0.85), (xa - 0.15, 1.7, H1 + 0.85)], "tile", [(0, 0), (3.5, 0), (3.5, 1.2), (0, 1.2)], under="cream")
    B.roof([(xb + 0.15, 3.55, H1 - 0.10), (xa - 0.15, 3.55, H1 - 0.10), (xa - 0.15, 1.7, H1 + 0.85), (xb + 0.15, 1.7, H1 + 0.85)], "tile", [(0, 0), (3.5, 0), (3.5, 1.2), (0, 1.2)], under="cream")
    # Two front windows per front wing
    for wx in (xa + 1.8, xb - 2.1):
        win_front(wx - 0.72, wx + 0.72, 0.0, 1.15, 2.45, -1)

# Central arched gateway pavilion (x: -1.85..1.85, open archway x: -1.15..1.15, z: 0..2.85)
B.box(-1.85, -1.15, -0.18, 3.4, 0.0, 2.85, "cream")
B.box(1.15, 1.85, -0.18, 3.4, 0.0, 2.85, "cream")
B.box(-1.85, 1.85, -0.18, 3.4, 2.85, 4.15, "cream")
# Stepped mission crest & terracotta coping over gateway
B.box(-1.10, 1.10, -0.15, 0.65, 4.15, 4.68, "cream")
B.box(-1.22, 1.22, -0.22, 0.72, 4.68, 4.86, "terracotta")
B.box(-2.05, -1.10, -0.22, 0.72, 4.15, 4.30, "terracotta")
B.box(1.10, 2.05, -0.22, 0.72, 4.15, 4.30, "terracotta")
# Quatrefoil medallion & twin gateway lanterns
B.cyl((0, -0.18, 3.85), (0, -0.15, 3.85), 0.24, "terracotta", seg=8)
lantern(-1.55, -0.15, 2.25)
lantern(1.55, -0.15, 2.25)

# ---------------------------------------------------------------- 2-story U-shaped residential wings
# Left wing (x: -W..-5.6, y: 3.4..D), Right wing (x: 5.6..W, y: 3.4..D), Rear wing (x: -5.6..5.6, y: 14.2..D)
for side in (-1, 1):
    x0 = -W if side < 0 else 5.6
    x1 = -5.6 if side < 0 else W
    B.box(x0, x1, 3.4, D, 0.0, 0.65, "plinth", tile=(3, 1))
    B.box(x0, x1, 3.4, D, 0.65, H2, "cream", tile=(3, 3))
    # Coral accent pilasters on the front-facing 2nd-story ends
    B.box(x0 - 0.04, x1 + 0.04, 3.36, 3.85, H1, H2, "coral")
    win_front((x0 + x1) / 2 - 0.75, (x0 + x1) / 2 + 0.75, 3.36, H1 + 0.95, H1 + 2.15, -1)
    # Exterior side wall windows (4 per floor)
    ex = -W if side < 0 else W
    for wy in (6.2, 9.6, 13.0, 16.4):
        win_side(ex, wy - 0.62, wy + 0.62, 1.15, 2.35, side)
        win_side(ex, wy - 0.62, wy + 0.62, H1 + 0.95, H1 + 2.15, side)
    # Courtyard-facing doors & windows (left faces +X, right faces -X)
    ix = -5.6 if side < 0 else 5.6
    inf = 1 if side < 0 else -1
    for wy in (6.4, 10.6):
        door_side(ix, wy - 0.48, wy + 0.48, 0.02, 2.18, inf)
        door_side(ix, wy - 0.48, wy + 0.48, H1 + 0.02, H1 + 2.18, inf)
        win_side(ix, wy + 0.95, wy + 2.25, 1.10, 2.25, inf)
        win_side(ix, wy + 0.95, wy + 2.25, H1 + 0.95, H1 + 2.10, inf)

# Rear 2-story wing (x: -5.6..5.6, y: 14.2..D)
B.box(-5.6, 5.6, 14.2, D, 0.0, 0.65, "plinth", tile=(3, 1))
B.box(-5.6, 5.6, 14.2, D, 0.65, H2, "cream", tile=(3, 3))
# Courtyard-facing rear doors, windows & lanterns (2 floors)
for fl_z in (0.02, H1 + 0.02):
    door_front(-3.55, -2.55, 14.2, fl_z, fl_z + 2.18)
    door_front(2.55, 3.55, 14.2, fl_z, fl_z + 2.18)
    win_front(-1.75, -0.35, 14.2, fl_z + 1.05, fl_z + 2.15, -1)
    win_front(0.35, 1.75, 14.2, fl_z + 1.05, fl_z + 2.15, -1)
    lantern(-2.25, 14.2, fl_z + 1.85)
    lantern(2.25, 14.2, fl_z + 1.85)
# Rear outer wall windows (not blank!)
for rx in (-6.8, -2.6, 2.6, 6.8):
    win_front(rx - 0.65, rx + 0.65, D, 1.15, 2.35, 1)
    win_front(rx - 0.65, rx + 0.65, D, H1 + 0.95, H1 + 2.15, 1)

# ---------------------------------------------------------------- Inner courtyard balconies, columns & iron railings
WALK_W = 1.45
# Second-floor balcony slabs around inner U (left, right, rear)
B.box(-5.6, -5.6 + WALK_W, 3.4, 14.2 - WALK_W, H1 - 0.18, H1, "cream")
B.box(5.6 - WALK_W, 5.6, 3.4, 14.2 - WALK_W, H1 - 0.18, H1, "cream")
B.box(-5.6, 5.6, 14.2 - WALK_W, 14.2, H1 - 0.18, H1, "cream")

# Stucco walkway columns (ground + 2nd floor)
col_pts = [
    (-4.25, 5.4), (-4.25, 9.2), (-4.25, 12.85),
    (4.25, 5.4), (4.25, 9.2), (4.25, 12.85),
    (-1.45, 12.85), (1.45, 12.85),
]
for cx, cy in col_pts:
    B.box(cx - 0.14, cx + 0.14, cy - 0.14, cy + 0.14, 0.0, H2, "cream")

# Dark wrought-iron balcony railings along inner U edge
def railing(p0, p1, z0):
    (x0, y0), (x1, y1) = p0, p1
    zt = z0 + 1.02
    B.cyl((x0, y0, zt), (x1, y1, zt), 0.025, "iron", 6)
    B.cyl((x0, y0, z0 + 0.08), (x1, y1, z0 + 0.08), 0.02, "iron", 6)
    L = math.hypot(x1 - x0, y1 - y0)
    n = max(4, int(L / 0.24))
    for i in range(n + 1):
        t = i / float(n)
        bx, by = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
        B.cyl((bx, by, z0 + 0.08), (bx, by, zt), 0.012, "iron", 4)

railing((-4.22, 3.5), (-4.22, 12.85), H1)
railing((-4.22, 12.85), (4.22, 12.85), H1)
railing((4.22, 12.85), (4.22, 3.5), H1)

# ---------------------------------------------------------------- Terracotta barrel-tile hip roofs over the 3 U-wings
OH = 0.45
# Left wing hip roof (outer x=-W-OH, inner x=-4.0, y=3.0..D+OH, ridge x=-7.1, y=5.2..16.6)
def wing_roof(x_out, x_in, y0, y1, xr, yr0, yr1):
    # Ensure outward normals
    xa, xb = min(x_out, x_in), max(x_out, x_in)
    # West slope, East slope, South hip, North hip
    B.roof([(xa, y0, H2), (xa, y1, H2), (xr, yr1, HR), (xr, yr0, HR)], "tile", [(0, 0), (5, 0), (4, 2), (1, 2)], under="cream")
    B.roof([(xb, y1, H2), (xb, y0, H2), (xr, yr0, HR), (xr, yr1, HR)], "tile", [(0, 0), (5, 0), (4, 2), (1, 2)], under="cream")
    B.roof([(xa, y0, H2), (xb, y0, H2), (xr, yr0, HR)], "tile", [(0, 0), (2, 0), (1, 1.5)], under="cream")
    B.roof([(xb, y1, H2), (xa, y1, H2), (xr, yr1, HR)], "tile", [(0, 0), (2, 0), (1, 1.5)], under="cream")
    B.cyl((xr, yr0, HR + 0.05), (xr, yr1, HR + 0.05), 0.14, "terracotta", 6)

wing_roof(-W - OH, -4.0, 3.0, D + OH, -7.2, 5.2, 16.5)
wing_roof(4.0, W + OH, 3.0, D + OH, 7.2, 5.2, 16.5)
# Rear connecting roof bridging left & right ridges (y: 12.4..D+OH, ridge y=16.5)
B.roof([(-7.2, 12.4, H2), (7.2, 12.4, H2), (7.2, 16.5, HR), (-7.2, 16.5, HR)], "tile", [(0, 0), (5, 0), (5, 2), (0, 2)], under="cream")
B.roof([(7.2, D + OH, H2), (-7.2, D + OH, H2), (-7.2, 16.5, HR), (7.2, 16.5, HR)], "tile", [(0, 0), (5, 0), (5, 2), (0, 2)], under="cream")
B.cyl((-7.2, 16.5, HR + 0.05), (7.2, 16.5, HR + 0.05), 0.14, "terracotta", 6)

B.finish()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("SIZE rio-courtyard", round(W * 2, 2), "x", D, "x", HR)
