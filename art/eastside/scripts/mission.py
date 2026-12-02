"""San Gabriel Mission landmark (rio.mission) from authoritative standalone render.

python mission.py -- <ref dir> <out.blend>

Conventions: metres, Y-up after glTF export (Blender Z up, front faces -Y -> +Z in three.js),
origin at grade under front wall center.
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
src = Image.open(os.path.join(REF, "owner", "standalone-san-gabriel-mission.png")).convert("RGB")
det = np.asarray(Image.open("/tmp/lj/tex/concrete_albedo.png").convert("RGB").resize((512, 512), Image.LANCZOS)).astype(np.float32)
det_lum = det.mean(2, keepdims=True)
det_lum = 1.0 + (det_lum / det_lum.mean() - 1.0) * 0.9

# 1. Warm aged mission cream stucco (sampled directly from standalone render)
stucco_sample = np.asarray(src.crop((140, 440, 220, 560))).astype(np.float32)
stucco_col = np.median(stucco_sample, axis=(0, 1))
stucco_img = np.clip(stucco_col[None, None, :] * det_lum, 0, 255).astype(np.uint8)
Image.fromarray(stucco_img).save("/tmp/lj/tex/mission_stucco.png")

# 2. Fieldstone rubble base texture (synthesized tileable rubble matching mission render colors)
stone_im = Image.new("RGB", (512, 512), (122, 108, 90))
dr = ImageDraw.Draw(stone_im)
rng = np.random.default_rng(42)
palette = [(158, 138, 108), (138, 122, 98), (168, 146, 114), (118, 104, 86), (148, 128, 100)]
row_y = 0
row_idx = 0
while row_y < 512:
    rh = int(rng.integers(38, 56))
    x = -int(rng.integers(0, 32)) if (row_idx % 2) else 0
    while x < 512:
        rw = int(rng.integers(54, 96))
        col = palette[int(rng.integers(0, len(palette)))]
        dr.rounded_rectangle([x + 3, row_y + 3, x + rw - 3, row_y + rh - 3], radius=9, fill=col, outline=(88, 76, 62), width=3)
        x += rw
    row_y += rh
    row_idx += 1
s_arr = np.asarray(stone_im).astype(np.float32)
s_arr = np.clip(s_arr * (0.85 + 0.15 * det_lum), 0, 255).astype(np.uint8)
Image.fromarray(s_arr).save("/tmp/lj/tex/mission_stone.png")

# 3. Terracotta barrel tile roof texture (tileable ribbed clay rows)
tile_im = Image.new("RGB", (512, 512), (130, 62, 36))
tdr = ImageDraw.Draw(tile_im)
cols = 16
cw = 512 / cols
for i in range(cols):
    x0 = int(i * cw)
    x1 = int((i + 1) * cw)
    for px in range(x0, x1):
        u = (px - x0) / max(1.0, (x1 - x0))
        shade = 0.62 + 0.45 * math.sin(u * math.pi)
        r = int(min(255, 198 * shade))
        g = int(min(255, 102 * shade))
        b = int(min(255, 58 * shade))
        tdr.line([(px, 0), (px, 512)], fill=(r, g, b))
for y in range(0, 512, 42):
    tdr.rectangle([0, y, 512, y + 4], fill=(82, 36, 20))
    tdr.rectangle([0, y + 4, 512, y + 6], fill=(186, 108, 66))
t_arr = np.asarray(tile_im).astype(np.float32)
t_arr = np.clip(t_arr * (0.88 + 0.12 * det_lum), 0, 255).astype(np.uint8)
Image.fromarray(t_arr).save("/tmp/lj/tex/mission_tile.png")

# 4. Arched wooden studded double doors (clean orthographic wood panels with iron straps & ring pulls)
door_im = Image.new("RGB", (256, 384), (96, 54, 30))
ddr = ImageDraw.Draw(door_im)
for x in range(0, 256, 16):
    c = 84 + (x * 7) % 18
    ddr.rectangle([x, 0, x + 14, 384], fill=(c + 16, int(c * 0.62), int(c * 0.36)))
    ddr.line([(x + 15, 0), (x + 15, 384)], fill=(48, 26, 14), width=2)
# Center double-door seam
ddr.rectangle([125, 0, 131, 384], fill=(38, 20, 10))
# Iron hinge straps & studs
for hy in (90, 210, 325):
    ddr.rectangle([8, hy, 118, hy + 12], fill=(42, 40, 38))
    ddr.rectangle([138, hy, 248, hy + 12], fill=(42, 40, 38))
for ry in range(44, 360, 42):
    for rx in range(24, 240, 32):
        if 116 < rx < 140:
            continue
        ddr.ellipse([rx - 3, ry - 3, rx + 3, ry + 3], fill=(36, 34, 32))
# Twin wrought-iron ring handles
for cx in (104, 152):
    ddr.ellipse([cx - 12, 232, cx + 12, 256], outline=(32, 30, 28), width=4)
door_im.save("/tmp/lj/tex/mission_door.png")

# 5. Warm glowing mullioned church glass
glass_im = Image.new("RGB", (128, 256), (48, 42, 38))
gdr = ImageDraw.Draw(glass_im)
gdr.rectangle([8, 8, 120, 248], fill=(64, 52, 40))
for x in (44, 84):
    gdr.rectangle([x - 3, 0, x + 3, 256], fill=(32, 24, 18))
for y in (64, 128, 192):
    gdr.rectangle([0, y - 3, 128, y + 3], fill=(32, 24, 18))
glass_im.save("/tmp/lj/tex/mission_glass.png")

em_im = Image.new("RGB", (128, 256), (0, 0, 0))
edr = ImageDraw.Draw(em_im)
edr.rectangle([10, 10, 118, 246], fill=(220, 158, 72))
for x in (44, 84):
    edr.rectangle([x - 4, 0, x + 4, 256], fill=(0, 0, 0))
for y in (64, 128, 192):
    edr.rectangle([0, y - 4, 128, y + 4], fill=(0, 0, 0))
em_im.save("/tmp/lj/tex/mission_glass_emissive.png")

M = {
    "stucco": material("Mission_Stucco", "mission_stucco.png", rough=0.92),
    "stone": material("Mission_Stone", "mission_stone.png", rough=0.95),
    "tile": material("Mission_Tile", "mission_tile.png", rough=0.78),
    "terracotta": material("Mission_Terracotta", color=srgb("a95738"), rough=0.80),
    "door": material("Mission_Door", "mission_door.png", rough=0.72),
    "glass": material("Mission_Window", "mission_glass.png", rough=0.22, emissive="mission_glass_emissive.png", emit_strength=0.0),
    "trim": material("Mission_StoneTrim", "concrete_albedo.png", rough=0.90, normal="concrete_normal.png", tint=srgb("d8c49e")),
    "wood": material("Mission_Timber", color=srgb("4a2e1b"), rough=0.88),
    "bronze": material("Mission_Bronze", color=srgb("6b6248"), rough=0.45, metal=0.75),
    "iron": material("Mission_Iron", color=srgb("2e2a28"), rough=0.55, metal=0.75),
}
B = Builder(M)
B.use("SanGabrielMission")

W = 4.4       # half-width -> 8.8 m wide nave
D = 18.0      # depth -> 18.0 m long nave
H_BASE = 1.15
H_WALL = 5.20
H_RIDGE = 7.75

# ---------------------------------------------------------------- Main nave body (stone base + stucco upper)
# Side walls & rear wall
for side in (-1, 1):
    x = side * W
    if side < 0:
        B.quad((x, D, 0), (x, 0, 0), (x, 0, H_BASE), (x, D, H_BASE), "stone", (2.4, 1.4))
        B.quad((x, D, H_BASE), (x, 0, H_BASE), (x, 0, H_WALL), (x, D, H_WALL), "stucco", (3.2, 3.2))
    else:
        B.quad((x, 0, 0), (x, D, 0), (x, D, H_BASE), (x, 0, H_BASE), "stone", (2.4, 1.4))
        B.quad((x, 0, H_BASE), (x, D, H_BASE), (x, D, H_WALL), (x, 0, H_WALL), "stucco", (3.2, 3.2))

# Rear wall + rear gable triangle
B.quad((W, D, 0), (-W, D, 0), (-W, D, H_BASE), (W, D, H_BASE), "stone", (2.4, 1.4))
B.quad((W, D, H_BASE), (-W, D, H_BASE), (-W, D, H_WALL), (W, D, H_WALL), "stucco", (3.2, 3.2))
B.poly([(W, D, H_WALL), (-W, D, H_WALL), (0, D, H_RIDGE)], "stucco", (3.2, 3.2))

# ---------------------------------------------------------------- Terracotta barrel-tile gable roof + eaves + rafter tails
OH_X = 0.42
OH_Y = 0.35
Z_EAVE = H_WALL - 0.18
# Left & right roof planes (U along ridge->barrel columns, V down slope)
l_pts = [(-W - OH_X, 0.35, Z_EAVE), (-W - OH_X, D + OH_Y, Z_EAVE), (0, D + OH_Y, H_RIDGE), (0, 0.35, H_RIDGE)]
r_pts = [(W + OH_X, D + OH_Y, Z_EAVE), (W + OH_X, 0.35, Z_EAVE), (0, 0.35, H_RIDGE), (0, D + OH_Y, H_RIDGE)]
B.face(l_pts, "tile", [(0, 0), (5.5, 0), (5.5, 2.4), (0, 2.4)])
B.face(l_pts[::-1], "wood", [(0, 0)] * 4)
B.face(r_pts, "tile", [(0, 0), (5.5, 0), (5.5, 2.4), (0, 2.4)])
B.face(r_pts[::-1], "wood", [(0, 0)] * 4)
# Ridge barrel cap
B.cyl((0, 0.35, H_RIDGE + 0.08), (0, D + OH_Y, H_RIDGE + 0.08), 0.16, "terracotta", seg=8)
# Exposed timber rafter tails along both eaves
for i in range(11):
    ry = 1.2 + i * (D - 2.0) / 10.0
    for side in (-1, 1):
        x0 = side * W
        x1 = side * (W + OH_X - 0.05)
        B.box(min(x0, x1), max(x0, x1), ry - 0.06, ry + 0.06, Z_EAVE - 0.14, Z_EAVE + 0.02, "wood")

# ---------------------------------------------------------------- Side buttresses (4 per side) & arched windows (3 per side)
buttress_ys = [3.0, 7.6, 12.2, 16.6]
for side in (-1, 1):
    x_in = side * W
    for by in buttress_ys:
        # Stone base block
        xb0 = x_in if side > 0 else x_in - 0.95
        xb1 = x_in + 0.95 if side > 0 else x_in
        B.box(xb0, xb1, by - 0.42, by + 0.42, 0.0, H_BASE, "stone", tile=(1.5, 1.2))
        # Tapered upper stucco buttress (prism)
        x_bot = x_in + side * 0.92
        x_top = x_in + side * 0.28
        zb, zt = H_BASE, 4.15
        y0, y1 = by - 0.36, by + 0.36
        if side > 0:
            B.quad((x_bot, y0, zb), (x_bot, y1, zb), (x_top, y1, zt), (x_top, y0, zt), "stucco", (2, 2))
            B.quad((x_in, y0, zb), (x_bot, y0, zb), (x_top, y0, zt), (x_in, y0, zt), "stucco", (2, 2))
            B.quad((x_bot, y1, zb), (x_in, y1, zb), (x_in, y1, zt), (x_top, y1, zt), "stucco", (2, 2))
            B.quad((x_in, y0, zt), (x_top, y0, zt), (x_top, y1, zt), (x_in, y1, zt), "terracotta", (1, 1))
        else:
            B.quad((x_bot, y1, zb), (x_bot, y0, zb), (x_top, y0, zt), (x_top, y1, zt), "stucco", (2, 2))
            B.quad((x_bot, y0, zb), (x_in, y0, zb), (x_in, y0, zt), (x_top, y0, zt), "stucco", (2, 2))
            B.quad((x_in, y1, zb), (x_bot, y1, zb), (x_top, y1, zt), (x_in, y1, zt), "stucco", (2, 2))
            B.quad((x_top, y0, zt), (x_in, y0, zt), (x_in, y1, zt), (x_top, y1, zt), "terracotta", (1, 1))

    # 3 recessed arched side windows between buttresses
    for wy in (5.3, 9.9, 14.4):
        wz0, wz1, whw = 2.05, 3.75, 0.48
        xo = x_in + side * 0.02
        xi = x_in + side * 0.06
        if side > 0:
            B.face([(xo, wy - whw, wz0), (xo, wy + whw, wz0), (xo, wy + whw, wz1), (xo, wy - whw, wz1)], "glass", [(0, 0), (1, 0), (1, 1), (0, 1)])
            B.box(x_in, x_in + 0.16, wy - whw - 0.08, wy + whw + 0.08, wz0 - 0.12, wz0, "trim")
        else:
            B.face([(xo, wy + whw, wz0), (xo, wy - whw, wz0), (xo, wy - whw, wz1), (xo, wy + whw, wz1)], "glass", [(0, 0), (1, 0), (1, 1), (0, 1)])
            B.box(x_in - 0.16, x_in, wy - whw - 0.08, wy + whw + 0.08, wz0 - 0.12, wz0, "trim")

# ---------------------------------------------------------------- Front mission facade & 3-bell espadana
# Lower front facade wall (with stone base & doorway recess)
DW = 1.15
DH = 2.85
# Left & right of door
for xa, xb in ((-W, -DW), (DW, W)):
    B.quad((xa, 0, 0), (xb, 0, 0), (xb, 0, H_BASE), (xa, 0, H_BASE), "stone", (2.4, 1.4))
    B.quad((xa, 0, H_BASE), (xb, 0, H_BASE), (xb, 0, H_WALL), (xa, 0, H_WALL), "stucco", (3.2, 3.2))
# Above door up to H_WALL
B.quad((-DW, 0, DH), (DW, 0, DH), (DW, 0, H_WALL), (-DW, 0, H_WALL), "stucco", (3.2, 3.2))
# Recessed arched-feel wooden double door portal
DR = 0.45
B.quad((-DW, 0, 0), (-DW, DR, 0), (-DW, DR, DH), (-DW, 0, DH), "trim")
B.quad((DW, DR, 0), (DW, 0, 0), (DW, 0, DH), (DW, DR, DH), "trim")
B.quad((-DW, 0, DH), (DW, 0, DH), (DW, DR, DH), (-DW, DR, DH), "trim")
B.face([(-DW, DR, 0.36), (DW, DR, 0.36), (DW, DR, DH), (-DW, DR, DH)], "door", [(0, 0), (1, 0), (1, 1), (0, 1)])

# Stone portal surround (pilasters + arch blocks) & 3 entry steps
for side in (-1, 1):
    px0 = side * DW if side > 0 else -DW - 0.42
    px1 = DW + 0.42 if side > 0 else -DW
    B.box(px0, px1, -0.22, 0.02, 0.36, DH + 0.15, "trim")
    B.box(px0 - 0.06, px1 + 0.06, -0.28, 0.02, DH + 0.02, DH + 0.20, "trim")
# Segmented stone arch voussoirs over doorway
arch_segs = 8
for i in range(arch_segs):
    a0 = math.pi * i / arch_segs
    a1 = math.pi * (i + 1) / arch_segs
    am = (a0 + a1) / 2.0
    cx = math.cos(am) * (DW + 0.18)
    cz = DH + 0.05 + math.sin(am) * 0.95
    B.box(cx - 0.24, cx + 0.24, -0.22, 0.02, cz - 0.18, cz + 0.18, "trim")

# 3 wide stone steps descending from doorway threshold
for i in range(3):
    zt = 0.36 * (3 - i) / 3.0
    y0 = -0.38 * (i + 1)
    y1 = -0.38 * i
    B.box(-DW - 0.55 - i * 0.12, DW + 0.55 + i * 0.12, y0, y1, 0.0, zt, "trim", tile=(1.5, 1.5))

# Upper arched central window above doorway
B.face([(-0.46, -0.02, 4.45), (0.46, -0.02, 4.45), (0.46, -0.02, 5.55), (-0.46, -0.02, 5.55)], "glass", [(0, 0), (1, 0), (1, 1), (0, 1)])
B.box(-0.56, 0.56, -0.14, 0.0, 4.35, 4.47, "trim")

# Twin front corner piers with stone bases & spherical urn finials
for side in (-1, 1):
    cx = side * (W + 0.25)
    B.box(cx - 0.52, cx + 0.52, -0.45, 0.55, 0.0, H_BASE + 0.15, "stone", tile=(1.5, 1.2))
    B.box(cx - 0.44, cx + 0.44, -0.38, 0.48, H_BASE + 0.15, H_WALL + 0.25, "stucco", tile=(2, 2))
    B.box(cx - 0.50, cx + 0.50, -0.44, 0.54, H_WALL + 0.25, H_WALL + 0.45, "terracotta")
    B.box(cx - 0.32, cx + 0.32, -0.26, 0.36, H_WALL + 0.45, H_WALL + 0.85, "stucco")
    # Finial ball
    B.cyl((cx, 0.05, H_WALL + 0.85), (cx, 0.05, H_WALL + 1.08), 0.18, "trim", seg=8, r1=0.14)
    B.cyl((cx, 0.05, H_WALL + 1.08), (cx, 0.05, H_WALL + 1.26), 0.14, "trim", seg=8, r1=0.04)

# Stepped mission gable facade wall (H_WALL..H_WALL+1.45)
B.box(-W, W, 0.0, 0.55, H_WALL, H_WALL + 1.15, "stucco", tile=(3, 2))
B.box(-2.8, 2.8, 0.0, 0.55, H_WALL + 1.15, H_WALL + 1.55, "stucco", tile=(3, 2))
# Sloped terracotta coping wings flanking the espadana
for side in (-1, 1):
    B.box(min(side * 2.55, side * W), max(side * 2.55, side * W), -0.06, 0.62, H_WALL + 1.15, H_WALL + 1.32, "terracotta")

# 3-Bell Espadana (lower 2-bell tier + upper 1-bell tier + cross)
def add_bell(cx, cy, z_beam):
    # Timber crossbeam + bronze bell
    B.cyl((cx - 0.46, cy, z_beam), (cx + 0.46, cy, z_beam), 0.055, "wood", seg=6)
    B.cyl((cx, cy, z_beam - 0.06), (cx, cy, z_beam - 0.22), 0.11, "bronze", seg=10, r1=0.16)
    B.cyl((cx, cy, z_beam - 0.22), (cx, cy, z_beam - 0.52), 0.16, "bronze", seg=10, r1=0.28)
    B.cyl((cx, cy, z_beam - 0.52), (cx, cy, z_beam - 0.60), 0.06, "iron", seg=6)

# Lower belfry tier (z = 6.75..8.25, two openings at x = -0.92 and +0.92)
ZB1, ZT1 = H_WALL + 1.55, H_WALL + 3.05
B.box(-2.05, -1.42, 0.0, 0.55, ZB1, ZT1 - 0.28, "stucco")
B.box(-0.42, 0.42, 0.0, 0.55, ZB1, ZT1 - 0.28, "stucco")
B.box(1.42, 2.05, 0.0, 0.55, ZB1, ZT1 - 0.28, "stucco")
B.box(-2.05, 2.05, 0.0, 0.55, ZT1 - 0.28, ZT1, "stucco")
B.box(-2.12, 2.12, -0.06, 0.62, ZT1, ZT1 + 0.16, "terracotta")
add_bell(-0.92, 0.28, ZT1 - 0.46)
add_bell(0.92, 0.28, ZT1 - 0.46)

# Upper central belfry tier (z = 8.41..9.75, one opening at x = 0)
ZB2, ZT2 = ZT1 + 0.16, ZT1 + 1.50
B.box(-1.05, -0.50, 0.0, 0.55, ZB2, ZT2 - 0.28, "stucco")
B.box(0.50, 1.05, 0.0, 0.55, ZB2, ZT2 - 0.28, "stucco")
B.box(-1.05, 1.05, 0.0, 0.55, ZT2 - 0.28, ZT2, "stucco")
B.box(-1.12, 1.12, -0.06, 0.62, ZT2, ZT2 + 0.18, "terracotta")
add_bell(0.0, 0.28, ZT2 - 0.44)

# Wrought-iron cross crowning the mission bell gable
ZC = ZT2 + 0.18
B.box(-0.05, 0.05, 0.22, 0.34, ZC, ZC + 1.05, "iron")
B.box(-0.38, 0.38, 0.22, 0.34, ZC + 0.62, ZC + 0.72, "iron")

B.finish()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("SIZE rio-mission", round(W * 2, 2), "x", D, "x", round(ZC + 1.05, 2))
