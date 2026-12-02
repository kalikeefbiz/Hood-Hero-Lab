"""Eastside 4-Dock Freight Warehouse (Rio Gabriel Freight Co.) from authoritative standalone render.

python warehouse_4dock.py -- <ref dir> <out.blend>

Faithful to art/eastside/ref/owner/standalone-warehouse-4dock.png:
- Lower red brick walls (shared brick_albedo + brick_normal) over concrete plinth
- Upper ribbed galvanized corrugated metal siding with rust streaks
- Raised concrete loading dock with safety-yellow front edge, 4 black rubber dock bumpers
- 4 recessed ribbed steel roll-up loading doors beneath a cantilevered corrugated canopy with steel brackets
- 4 multi-pane clerestory windows above the canopy
- Right-hand recessed steel personnel door with concrete steps, curb cheeks & bulkhead light
- Side louvered industrial vents and 4 rooftop louver vents on a flat tar roof behind perimeter coping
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
det_lum = 1.0 + (det_lum / det_lum.mean() - 1.0) * 0.85

# 1. Ribbed galvanized corrugated metal siding with weathered rust streaks
corr = Image.new("RGB", (512, 512), (146, 144, 138))
cdr = ImageDraw.Draw(corr)
for x in range(0, 512, 16):
    for dx in range(16):
        s = 0.72 + 0.34 * math.sin(dx / 16.0 * math.pi)
        cdr.line([(x + dx, 0), (x + dx, 512)], fill=(int(156 * s), int(152 * s), int(146 * s)))
# Subtle vertical rust drips along top & bottom edges
rng = np.random.default_rng(19)
c_arr = np.asarray(corr).astype(np.float32)
for _ in range(32):
    rx = int(rng.integers(4, 508))
    rw = int(rng.integers(3, 12))
    rh = int(rng.integers(60, 260))
    y0 = 0 if rng.random() < 0.6 else 512 - rh
    for y in range(y0, min(512, y0 + rh)):
        fade = 1.0 - abs((y - y0) / float(rh) - (0.0 if y0 == 0 else 1.0))
        c_arr[y, rx:rx + rw, 0] = c_arr[y, rx:rx + rw, 0] * (1 - 0.35 * fade) + 128 * (0.35 * fade)
        c_arr[y, rx:rx + rw, 1] = c_arr[y, rx:rx + rw, 1] * (1 - 0.50 * fade) + 72 * (0.50 * fade)
        c_arr[y, rx:rx + rw, 2] = c_arr[y, rx:rx + rw, 2] * (1 - 0.60 * fade) + 46 * (0.60 * fade)
c_arr = np.clip(c_arr * (0.88 + 0.12 * det_lum), 0, 255).astype(np.uint8)
Image.fromarray(c_arr).save("/tmp/lj/tex/wh_corrugated.png")

# 2. Horizontal ribbed roll-up loading dock shutter
sh = Image.new("RGB", (256, 256), (118, 118, 116))
sdr = ImageDraw.Draw(sh)
for y in range(0, 256, 8):
    sdr.rectangle([0, y, 256, y + 5], fill=(134, 132, 128))
    sdr.rectangle([0, y + 5, 256, y + 8], fill=(78, 78, 76))
Image.fromarray(np.clip(np.asarray(sh).astype(np.float32) * (0.88 + 0.12 * det_lum[:256, :256]), 0, 255).astype(np.uint8)).save("/tmp/lj/tex/wh_shutter.png")

# 3. Industrial multi-pane clerestory glass + warm dusk interior glow
cl = Image.new("RGB", (256, 96), (48, 52, 56))
cldr = ImageDraw.Draw(cl)
cldr.rectangle([4, 4, 252, 92], fill=(74, 82, 88))
for x in range(32, 256, 32):
    cldr.rectangle([x - 2, 0, x + 2, 96], fill=(38, 40, 42))
cldr.rectangle([0, 46, 256, 50], fill=(38, 40, 42))
cl.save("/tmp/lj/tex/wh_clerestory.png")

clem = Image.new("RGB", (256, 96), (0, 0, 0))
cedr = ImageDraw.Draw(clem)
cedr.rectangle([6, 6, 250, 90], fill=(175, 148, 92))
for x in range(32, 256, 32):
    cedr.rectangle([x - 3, 0, x + 3, 96], fill=(0, 0, 0))
cedr.rectangle([0, 45, 256, 51], fill=(0, 0, 0))
clem.save("/tmp/lj/tex/wh_clerestory_emissive.png")

# 4. Industrial louvered side vent
lv = Image.new("RGB", (256, 128), (64, 66, 66))
ldr = ImageDraw.Draw(lv)
for y in range(6, 122, 12):
    ldr.rectangle([6, y, 250, y + 6], fill=(108, 110, 108))
    ldr.rectangle([6, y + 6, 250, y + 12], fill=(42, 44, 44))
lv.save("/tmp/lj/tex/wh_louver.png")

M = {
    "brick": material("WH_Brick", "brick_albedo.png", rough=0.92, normal="brick_normal.png"),
    "concrete": material("R_Concrete", "concrete_albedo.png", rough=0.92, normal="concrete_normal.png"),
    "corr": material("WH_Corrugated", "wh_corrugated.png", rough=0.62, metal=0.45),
    "shutter": material("WH_Shutter", "wh_shutter.png", rough=0.58, metal=0.55),
    "glass": material("WH_Clerestory", "wh_clerestory.png", rough=0.20, emissive="wh_clerestory_emissive.png", emit_strength=0.0),
    "louver": material("WH_Louver", "wh_louver.png", rough=0.60, metal=0.50),
    "roof": material("R_Roof", "roof_albedo.png", rough=0.95),
    "metal": material("R_DarkMetal", color=srgb("323538"), rough=0.52, metal=0.65),
    "steel_door": material("WH_SteelDoor", color=srgb("6c7074"), rough=0.55, metal=0.45),
    "rubber": material("R_Rubber", color=srgb("222224"), rough=0.88),
    "yellow": material("R_SafetyYellow", color=srgb("d3a62a"), rough=0.65),
    "bulb": material("R_Bulb", color=srgb("ffe2a8"), rough=0.3, emit_color=(1.0, 0.82, 0.55), emit_strength=4.0),
}
B = Builder(M)
B.use("RioGabrielFreightWarehouse")

# Dimensions: 22.0 m wide (x: -11..11), 17.0 m deep (y: 0..17), 6.1 m tall
W = 11.0
D = 17.0
H_DOCK = 1.15
H_BRICK = 4.10
H_WALL = 6.10

# ---------------------------------------------------------------- Main warehouse shell
# Front wall: concrete base (0..H_DOCK) behind dock, red brick (H_DOCK..H_BRICK), corrugated upper (H_BRICK..H_WALL)
B.quad((-W, 0, 0), (W, 0, 0), (W, 0, H_DOCK), (-W, 0, H_DOCK), "concrete", (3, 1.5))
B.quad((-W, 0, H_DOCK), (W, 0, H_DOCK), (W, 0, H_BRICK), (-W, 0, H_BRICK), "brick", (2.8, 2.8))
B.quad((-W, 0, H_BRICK), (W, 0, H_BRICK), (W, 0, H_WALL), (-W, 0, H_WALL), "corr", (2.2, 2.2))

# Side & rear walls (matching 3-band construction + vertical concrete pilasters)
for side in (-1, 1):
    x = side * W
    if side < 0:
        B.quad((x, D, 0), (x, 0, 0), (x, 0, H_DOCK), (x, D, H_DOCK), "concrete", (3, 1.5))
        B.quad((x, D, H_DOCK), (x, 0, H_DOCK), (x, 0, H_BRICK), (x, D, H_BRICK), "brick", (2.8, 2.8))
        B.quad((x, D, H_BRICK), (x, 0, H_BRICK), (x, 0, H_WALL), (x, D, H_WALL), "corr", (2.2, 2.2))
    else:
        B.quad((x, 0, 0), (x, D, 0), (x, D, H_DOCK), (x, 0, H_DOCK), "concrete", (3, 1.5))
        B.quad((x, 0, H_DOCK), (x, D, H_DOCK), (x, D, H_BRICK), (x, 0, H_BRICK), "brick", (2.8, 2.8))
        B.quad((x, 0, H_BRICK), (x, D, H_BRICK), (x, D, H_WALL), (x, 0, H_WALL), "corr", (2.2, 2.2))
    # Concrete structural pilasters along sides (stopping cleanly below roof coping)
    for py in (0.2, 5.7, 11.3, D - 0.2):
        px0 = x - 0.14 if side < 0 else x - 0.10
        px1 = x + 0.10 if side < 0 else x + 0.14
        B.box(px0, px1, py - 0.22, py + 0.22, 0.0, H_WALL - 0.28, "concrete")
    # 3 high industrial louvers on each side wall
    for ly in (2.9, 8.5, 14.1):
        xo = x + side * 0.03
        if side > 0:
            B.face([(xo, ly - 1.9, 4.45), (xo, ly + 1.9, 4.45), (xo, ly + 1.9, 5.55), (xo, ly - 1.9, 5.55)], "louver", [(0, 0), (1, 0), (1, 1), (0, 1)])
        else:
            B.face([(xo, ly + 1.9, 4.45), (xo, ly - 1.9, 4.45), (xo, ly - 1.9, 5.55), (xo, ly + 1.9, 5.55)], "louver", [(0, 0), (1, 0), (1, 1), (0, 1)])

# Rear wall
B.quad((W, D, 0), (-W, D, 0), (-W, D, H_DOCK), (W, D, H_DOCK), "concrete", (3, 1.5))
B.quad((W, D, H_DOCK), (-W, D, H_DOCK), (-W, D, H_BRICK), (W, D, H_BRICK), "brick", (2.8, 2.8))
B.quad((W, D, H_BRICK), (-W, D, H_BRICK), (-W, D, H_WALL), (W, D, H_WALL), "corr", (2.2, 2.2))

# Flat tar roof + perimeter concrete parapet coping
Z_ROOF = H_WALL - 0.28
B.quad((-W + 0.22, 0.22, Z_ROOF), (W - 0.22, 0.22, Z_ROOF), (W - 0.22, D - 0.22, Z_ROOF), (-W + 0.22, D - 0.22, Z_ROOF), "roof", (4, 4))
B.box(-W - 0.08, W + 0.08, -0.08, 0.26, Z_ROOF, H_WALL + 0.10, "concrete")
B.box(-W - 0.08, W + 0.08, D - 0.26, D + 0.08, Z_ROOF, H_WALL + 0.10, "concrete")
B.box(-W - 0.08, -W + 0.26, 0.26, D - 0.26, Z_ROOF, H_WALL + 0.10, "concrete")
B.box(W - 0.26, W + 0.08, 0.26, D - 0.26, Z_ROOF, H_WALL + 0.10, "concrete")

# ---------------------------------------------------------------- Raised loading dock, 4 bays, canopy & personnel door
# Concrete loading dock across bays (x: -10.8..7.8, y: -1.85..0, z: 0..H_DOCK)
B.box(-10.8, 7.8, -1.85, 0.0, 0.0, H_DOCK, "concrete", tile=(3, 1.5))
# Safety-yellow dock edge curb stripe
B.box(-10.82, 7.82, -1.88, -1.72, H_DOCK - 0.10, H_DOCK + 0.01, "yellow")

# 4 loading dock roll-up doors + rubber dock bumpers + steel frames
bay_centers = [-8.2, -3.7, 0.8, 5.3]
for bx in bay_centers:
    # Recessed dark metal frame + ribbed shutter panel
    B.box(bx - 1.65, bx + 1.65, -0.08, 0.0, H_DOCK, 3.65, "metal")
    B.face([(bx - 1.52, -0.09, H_DOCK), (bx + 1.52, -0.09, H_DOCK), (bx + 1.52, -0.09, 3.55), (bx - 1.52, -0.09, 3.55)],
           "shutter", [(0, 0), (1, 0), (1, 1), (0, 1)])
    # Black rubber dock bumper pad on dock front face
    B.box(bx - 0.95, bx + 0.95, -2.02, -1.85, H_DOCK - 0.36, H_DOCK - 0.10, "rubber")

# Cantilevered corrugated dock canopy (x: -11.1..7.8, y: -1.65..0, sloped z: 3.72..4.12)
B.face([(-11.1, -1.65, 3.72), (7.8, -1.65, 3.72), (7.8, 0.0, 4.12), (-11.1, 0.0, 4.12)], "corr", [(0, 0), (8, 0), (8, 1), (0, 1)])
B.face([(-11.1, 0.0, 4.08), (7.8, 0.0, 4.08), (7.8, -1.65, 3.68), (-11.1, -1.65, 3.68)], "metal", [(0, 0)] * 4)
B.box(-11.1, 7.8, -1.68, -1.62, 3.64, 3.76, "metal")
# 5 diagonal steel support brackets under canopy
for kx in (-10.4, -5.95, -1.45, 3.05, 7.5):
    B.cyl((kx, -0.02, 2.95), (kx, -1.45, 3.72), 0.045, "metal", 6)

# 4 multi-pane clerestory windows above canopy
for bx in bay_centers:
    B.box(bx - 1.75, bx + 1.75, -0.06, 0.0, 4.48, 5.52, "metal")
    B.face([(bx - 1.66, -0.07, 4.55), (bx + 1.66, -0.07, 4.55), (bx + 1.66, -0.07, 5.45), (bx - 1.66, -0.07, 5.45)],
           "glass", [(0, 0), (1, 0), (1, 1), (0, 1)])

# Right-hand steel personnel door (x: 8.6..9.8, z: H_DOCK..H_DOCK+2.10) + bulkhead lamp + concrete steps
B.box(8.52, 9.88, -0.08, 0.0, H_DOCK, H_DOCK + 2.16, "metal")
B.face([(8.60, -0.09, H_DOCK), (9.80, -0.09, H_DOCK), (9.80, -0.09, H_DOCK + 2.10), (8.60, -0.09, H_DOCK + 2.10)],
       "steel_door", [(0, 0), (1, 0), (1, 1), (0, 1)])
# Bulkhead lamp over personnel door
B.box(8.98, 9.42, -0.14, 0.0, H_DOCK + 2.28, H_DOCK + 2.44, "metal")
B.box(9.02, 9.38, -0.15, -0.13, H_DOCK + 2.31, H_DOCK + 2.41, "bulb")
# 4 concrete steps descending from personnel door platform
B.box(7.8, 10.4, -1.0, 0.0, 0.0, H_DOCK, "concrete")
for i in range(4):
    zt = H_DOCK * (4 - i) / 4.0
    B.box(8.1, 10.1, -1.0 - 0.34 * (i + 1), -1.0 - 0.34 * i, 0.0, zt, "concrete")
B.box(7.85, 8.1, -2.4, -1.0, 0.0, H_DOCK * 0.72, "concrete")
B.box(10.1, 10.35, -2.4, -1.0, 0.0, H_DOCK * 0.72, "concrete")

# 4 rooftop louver vent boxes matching standalone render
for vx, vy in ((-5.5, 4.2), (5.5, 4.2), (0.0, 12.2), (7.2, 13.5)):
    B.box(vx - 0.85, vx + 0.85, vy - 0.65, vy + 0.65, Z_ROOF, Z_ROOF + 0.78, "louver")
    B.box(vx - 0.96, vx + 0.96, vy - 0.76, vy + 0.76, Z_ROOF + 0.78, Z_ROOF + 0.96, "corr")

B.finish()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("SIZE rio-warehouse", round(W * 2, 2), "x", D, "x", H_WALL)
