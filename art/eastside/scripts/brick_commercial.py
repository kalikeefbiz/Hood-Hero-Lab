"""Eastside Brick & Concrete Commercial Building (Rio Gabriel Hardware & Supply)
from authoritative standalone render art/eastside/ref/owner/standalone-brick-commercial.png.

python brick_commercial.py -- <ref dir> <out.blend>

Conventions: metres, Y-up after glTF export (Blender Z up, front faces -Y -> +Z in three.js),
origin at grade under front double-door center.
"""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont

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

# 1. Weathered limestone/concrete sign panel with tasteful scenery name ("RIO GABRIEL SUPPLY")
sign_im = Image.new("RGB", (512, 160), (206, 194, 174))
sdr = ImageDraw.Draw(sign_im)
sdr.rectangle([8, 8, 504, 152], outline=(112, 102, 88), width=5)
try:
    f_big = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 40)
    f_sub = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 19)
except Exception:
    f_big = ImageFont.load_default()
    f_sub = ImageFont.load_default()
sdr.text((256, 56), "RIO GABRIEL SUPPLY", fill=(58, 44, 34), font=f_big, anchor="mm")
sdr.text((256, 110), "HARDWARE • TOOLS • BUILDING MATERIALS", fill=(104, 52, 38), font=f_sub, anchor="mm")
s_arr = np.asarray(sign_im).astype(np.float32)
d_sub = det_lum[:160, :512, :]
Image.fromarray(np.clip(s_arr * (0.86 + 0.14 * d_sub), 0, 255).astype(np.uint8)).save("/tmp/lj/tex/comm_sign_atlas.png")

# 2. Multi-pane storefront display glass + warm interior night glow
win_im = Image.new("RGB", (256, 256), (48, 52, 54))
wdr = ImageDraw.Draw(win_im)
wdr.rectangle([6, 6, 250, 250], fill=(74, 82, 86))
for x in (86, 170):
    wdr.rectangle([x - 3, 0, x + 3, 256], fill=(42, 44, 46))
for y in (72, 184):
    wdr.rectangle([0, y - 3, 256, y + 3], fill=(42, 44, 46))
win_im.save("/tmp/lj/tex/comm_win.png")

wem = Image.new("RGB", (256, 256), (0, 0, 0))
edr = ImageDraw.Draw(wem)
edr.rectangle([8, 8, 248, 248], fill=(195, 165, 108))
for x in (86, 170):
    edr.rectangle([x - 4, 0, x + 4, 256], fill=(0, 0, 0))
for y in (72, 184):
    edr.rectangle([0, y - 4, 256, y + 4], fill=(0, 0, 0))
wem.save("/tmp/lj/tex/comm_win_emissive.png")

# 3. Double grey commercial steel entrance doors (do not glow at night)
dim = Image.new("RGB", (256, 256), (118, 122, 126))
ddr = ImageDraw.Draw(dim)
ddr.rectangle([0, 0, 255, 255], outline=(62, 66, 70), width=6)
ddr.rectangle([125, 0, 131, 255], fill=(48, 52, 56))
# Upper glass vision lites in double doors
ddr.rectangle([28, 24, 102, 92], fill=(56, 64, 68), outline=(48, 52, 56), width=4)
ddr.rectangle([154, 24, 228, 92], fill=(56, 64, 68), outline=(48, 52, 56), width=4)
# Vertical pull handles
ddr.rectangle([106, 118, 118, 168], fill=(184, 184, 180))
ddr.rectangle([138, 118, 150, 168], fill=(184, 184, 180))
dim.save("/tmp/lj/tex/comm_doors.png")

M = {
    "brick": material("CM_Brick", "brick_albedo.png", rough=0.92, normal="brick_normal.png"),
    "concrete": material("R_Concrete", "concrete_albedo.png", rough=0.92, normal="concrete_normal.png"),
    "limestone": material("CM_Limestone", "concrete_albedo.png", rough=0.90, normal="concrete_normal.png", tint=srgb("d8cbb6")),
    "sign": material("CM_Sign", "comm_sign_atlas.png", rough=0.85),
    "win": material("CM_Window", "comm_win.png", rough=0.18, emissive="comm_win_emissive.png", emit_strength=0.0),
    "door": material("CM_Door", "comm_doors.png", rough=0.58, metal=0.45),
    "roof": material("R_Roof", "roof_albedo.png", rough=0.95),
    "galv": material("R_Galvanized", color=srgb("8d9093"), rough=0.45, metal=0.8),
    "metal": material("R_DarkMetal", color=srgb("323538"), rough=0.5, metal=0.65),
    "bulb": material("R_Bulb", color=srgb("ffe2a8"), rough=0.3, emit_color=(1.0, 0.82, 0.55), emit_strength=4.0),
}
B = Builder(M)
B.use("RioGabrielSupply")

# Dimensions: 14.8 m wide (x: -7.4..7.4), 17.5 m deep (y: 0..17.5)
# Front lower wing bay (y: 0..3.6, h=4.1 m), central limestone entry pavilion (x: -2.9..2.9, h=5.0 m),
# tall main rear hall (y: 3.6..17.5, h=5.4 m) matching standalone-brick-commercial.png!
W = 7.4
D_FRONT = 3.6
D = 17.5
H_WING = 4.05
H_ENTRY = 4.95
H_HALL = 5.35

# ---------------------------------------------------------------- Main rear brick hall (y: D_FRONT..D)
B.box(-W, W, D_FRONT, D, 0.0, 0.85, "limestone", tile=(3, 1))
B.box(-W, W, D_FRONT, D, 0.85, H_HALL, "brick", tile=(3, 3), mats={"top": "roof"})
# Flat tar roof + concrete coping on main hall
B.quad((-W + 0.25, D_FRONT + 0.25, H_HALL - 0.22), (W - 0.25, D_FRONT + 0.25, H_HALL - 0.22),
       (W - 0.25, D - 0.25, H_HALL - 0.22), (-W + 0.25, D - 0.25, H_HALL - 0.22), "roof", (4, 4))
B.box(-W - 0.06, W + 0.06, D_FRONT - 0.06, D_FRONT + 0.24, H_HALL - 0.24, H_HALL + 0.14, "limestone")
B.box(-W - 0.06, W + 0.06, D - 0.24, D + 0.06, H_HALL - 0.24, H_HALL + 0.14, "limestone")
B.box(-W - 0.06, -W + 0.24, D_FRONT + 0.24, D - 0.24, H_HALL - 0.24, H_HALL + 0.14, "limestone")
B.box(W - 0.24, W + 0.06, D_FRONT + 0.24, D - 0.24, H_HALL - 0.24, H_HALL + 0.14, "limestone")

# Concrete pilasters & high clerestory windows along both long sides of the main hall
for side in (-1, 1):
    x = side * W
    for py in (3.6, 7.0, 10.5, 14.0, D - 0.15):
        B.box(x - 0.14, x + 0.14, py - 0.22, py + 0.22, 0.0, H_HALL, "limestone")
    for wy in (5.3, 8.75, 12.25, 15.7):
        xo = x + side * 0.03
        if side > 0:
            B.face([(xo, wy - 1.25, 3.65), (xo, wy + 1.25, 3.65), (xo, wy + 1.25, 4.65), (xo, wy - 1.25, 4.65)], "win", [(0, 0), (1, 0), (1, 1), (0, 1)])
        else:
            B.face([(xo, wy + 1.25, 3.65), (xo, wy - 1.25, 3.65), (xo, wy - 1.25, 4.65), (xo, wy + 1.25, 4.65)], "win", [(0, 0), (1, 0), (1, 1), (0, 1)])

# ---------------------------------------------------------------- Front left & right display-window wings (y: 0..D_FRONT)
for side in (-1, 1):
    xa = -W if side < 0 else 2.85
    xb = -2.85 if side < 0 else W
    B.box(xa, xb, 0.0, D_FRONT, 0.0, 0.85, "limestone", tile=(2, 1))
    B.box(xa, xb, 0.0, D_FRONT, 0.85, H_WING, "brick", tile=(2.5, 2.5), mats={"top": "roof"})
    B.box(xa - 0.06, xb + 0.06, -0.06, D_FRONT + 0.06, H_WING - 0.18, H_WING + 0.14, "limestone")
    # Corner limestone piers (stopping cleanly below wing coping)
    cx = -W + 0.35 if side < 0 else W - 0.35
    B.box(cx - 0.38, cx + 0.38, -0.06, 0.45, 0.0, H_WING - 0.18, "limestone")
    # Large multi-pane front display window
    wx0 = xa + 0.85 if side < 0 else xa + 0.35
    wx1 = xb - 0.35 if side < 0 else xb - 0.85
    B.box(wx0 - 0.06, wx1 + 0.06, -0.06, 0.0, 0.85, 3.15, "metal")
    B.face([(wx0, -0.07, 0.90), (wx1, -0.07, 0.90), (wx1, -0.07, 3.10), (wx0, -0.07, 3.10)], "win", [(0, 0), (1, 0), (1, 1), (0, 1)])

# ---------------------------------------------------------------- Central stepped limestone entry pavilion
# Twin flanking limestone piers (stopping cleanly at z=3.15) + header + recessed double doors with sidelights
B.box(-2.95, -2.15, -0.22, D_FRONT, 0.0, 3.15, "limestone", tile=(1.5, 2))
B.box(2.15, 2.95, -0.22, D_FRONT, 0.0, 3.15, "limestone", tile=(1.5, 2))
B.box(-2.95, 2.95, -0.22, D_FRONT, 3.15, H_ENTRY - 0.14, "limestone", tile=(2, 2))
B.box(-3.05, 3.05, -0.28, D_FRONT + 0.06, H_ENTRY - 0.14, H_ENTRY + 0.16, "limestone")

# Recessed double doors & flanking sidelights at y = 0.65
B.quad((-2.15, -0.22, 0.01), (2.15, -0.22, 0.01), (2.15, 0.65, 0.01), (-2.15, 0.65, 0.01), "concrete")
B.quad((-2.15, -0.22, 3.15), (2.15, -0.22, 3.15), (2.15, 0.65, 3.15), (-2.15, 0.65, 3.15), "limestone")
# Double doors (x: -1.10..1.10, z: 0..2.25)
B.face([(-1.10, 0.65, 0.0), (1.10, 0.65, 0.0), (1.10, 0.65, 2.25), (-1.10, 0.65, 2.25)], "door", [(0, 0), (1, 0), (1, 1), (0, 1)])
# Sidelights & transom glass
B.face([(-2.12, 0.65, 0.55), (-1.15, 0.65, 0.55), (-1.15, 0.65, 2.25), (-2.12, 0.65, 2.25)], "win", [(0, 0), (0.5, 0), (0.5, 1), (0, 1)])
B.face([(1.15, 0.65, 0.55), (2.12, 0.65, 0.55), (2.12, 0.65, 2.25), (1.15, 0.65, 2.25)], "win", [(0, 0), (0.5, 0), (0.5, 1), (0, 1)])
B.face([(-2.12, 0.65, 2.32), (2.12, 0.65, 2.32), (2.12, 0.65, 3.08), (-2.12, 0.65, 3.08)], "win", [(0, 0), (1, 0), (1, 0.4), (0, 0.4)])
B.box(-2.15, -1.12, 0.45, 0.68, 0.0, 0.55, "limestone")
B.box(1.12, 2.15, 0.45, 0.68, 0.0, 0.55, "limestone")

# Projecting concrete entrance canopy + 2 warm recessed under-canopy lights
B.box(-3.15, 3.15, -1.25, -0.22, 3.05, 3.38, "limestone")
for lx in (-1.25, 1.25):
    B.box(lx - 0.28, lx + 0.28, -0.85, -0.58, 3.01, 3.05, "bulb")

# Recessed framed sign panel ("RIO GABRIEL SUPPLY") above canopy
B.box(-2.35, 2.35, -0.28, -0.22, 3.65, 4.62, "limestone")
B.face([(-2.22, -0.29, 3.74), (2.22, -0.29, 3.74), (2.22, -0.29, 4.54), (-2.22, -0.29, 4.54)], "sign", [(0, 0), (1, 0), (1, 1), (0, 1)])

# Rooftop HVAC units & galvanized vents matching standalone render
B.box(-1.05, 1.05, 0.85, 2.55, H_ENTRY, H_ENTRY + 0.95, "galv")
B.box(-0.90, 0.90, 0.83, 0.85, H_ENTRY + 0.15, H_ENTRY + 0.82, "metal")
B.box(-2.6, 0.4, 7.2, 9.6, H_HALL, H_HALL + 1.15, "galv")
B.box(-2.4, 0.2, 7.18, 7.2, H_HALL + 0.18, H_HALL + 0.98, "metal")
for vx, vy, vz in ((4.8, 1.8, H_WING), (4.6, 13.5, H_HALL)):
    B.cyl((vx, vy, vz), (vx, vy, vz + 0.52), 0.22, "galv", 10)
    B.cyl((vx, vy, vz + 0.52), (vx, vy, vz + 0.72), 0.34, "galv", 10, r1=0.26)

B.finish()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("SIZE rio-commercial", round(W * 2, 2), "x", D, "x", H_HALL)
