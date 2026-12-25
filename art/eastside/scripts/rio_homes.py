"""Eastside (Rio Gabriel) stucco residential homes matching src/content/robberyCareer.ts:
  - rio-home-blue-stucco     (home.rio.1: "Blue stucco")
  - rio-home-corner-bungalow (home.rio.2: "Corner bungalow")
  - rio-home-courtyard-end   (home.rio.3: "Courtyard end house")

python rio_homes.py -- <id> <out.blend>

Conventions: metres, front faces -Y (+Z in three.js), origin at grade under front wall center.
Yard extends out to y=-3.2 (sidewalk edge), matching Reservoir house.py.
"""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "art", "strip", "scripts"))

import bpy
from lib3d import Builder, material, srgb, reset

args = sys.argv[sys.argv.index("--") + 1:]
HID, OUT = args[0], args[1]
reset()

os.makedirs("/tmp/lj/tex", exist_ok=True)
det = np.asarray(Image.open("/tmp/lj/tex/concrete_albedo.png").convert("RGB").resize((512, 512), Image.LANCZOS)).astype(np.float32)
det_lum = det.mean(2, keepdims=True)
det_lum = 1.0 + (det_lum / det_lum.mean() - 1.0) * 0.80

SPECS = {
    "rio-home-blue-stucco": {
        "name": "RioHomeBlueStucco",
        "wall_rgb": (132, 158, 174),
        "base_rgb": (118, 124, 128),
        "trim_hex": "dfd5c0",
        "roof": "gable",
        "w": 8.0, "d": 9.8, "h": 3.45,
        "door_x": -1.35, "win_xs": [1.55],
    },
    "rio-home-corner-bungalow": {
        "name": "RioHomeCornerBungalow",
        "wall_rgb": (214, 188, 146),
        "base_rgb": (172, 134, 98),
        "trim_hex": "a95738",
        "roof": "parapet",
        "w": 8.6, "d": 10.2, "h": 3.65,
        "door_x": 0.0, "win_xs": [-2.55, 2.55],
    },
    "rio-home-courtyard-end": {
        "name": "RioHomeCourtyardEnd",
        "wall_rgb": (198, 142, 114),
        "base_rgb": (154, 108, 86),
        "trim_hex": "dfd0b4",
        "roof": "hip",
        "w": 8.2, "d": 9.6, "h": 3.45,
        "door_x": 1.45, "win_xs": [-1.65],
    },
}
S = SPECS[HID]

# Generate weathered stucco wall texture & base texture
wall_arr = np.clip(np.array(S["wall_rgb"], dtype=np.float32)[None, None, :] * det_lum, 0, 255).astype(np.uint8)
Image.fromarray(wall_arr).save(f"/tmp/lj/tex/{HID}_wall.png")
base_arr = np.clip(np.array(S["base_rgb"], dtype=np.float32)[None, None, :] * det_lum, 0, 255).astype(np.uint8)
Image.fromarray(base_arr).save(f"/tmp/lj/tex/{HID}_base.png")

# Ensure terracotta barrel-tile, window, emissive & door textures exist
if not os.path.exists("/tmp/lj/tex/mission_tile.png"):
    tile_im = Image.new("RGB", (512, 512), (130, 62, 36))
    tdr = ImageDraw.Draw(tile_im)
    for i in range(16):
        x0, x1 = int(i * 32), int((i + 1) * 32)
        for px in range(x0, x1):
            shade = 0.62 + 0.45 * math.sin((px - x0) / 32.0 * math.pi)
            tdr.line([(px, 0), (px, 512)], fill=(int(min(255, 198 * shade)), int(min(255, 102 * shade)), int(min(255, 58 * shade))))
    for y in range(0, 512, 42):
        tdr.rectangle([0, y, 512, y + 4], fill=(82, 36, 20))
    Image.fromarray(np.clip(np.asarray(tile_im).astype(np.float32) * (0.88 + 0.12 * det_lum), 0, 255).astype(np.uint8)).save("/tmp/lj/tex/mission_tile.png")

if not os.path.exists("/tmp/lj/tex/courtyard_win.png"):
    win_im = Image.new("RGB", (128, 128), (44, 44, 46))
    wdr = ImageDraw.Draw(win_im)
    wdr.rectangle([6, 6, 122, 122], fill=(124, 122, 116))
    for y in range(10, 120, 6):
        wdr.line([(8, y), (120, y)], fill=(86, 84, 80), width=2)
    wdr.rectangle([61, 4, 67, 124], fill=(44, 42, 40))
    win_im.save("/tmp/lj/tex/courtyard_win.png")

if not os.path.exists("/tmp/lj/tex/courtyard_win_emissive.png"):
    wem = Image.new("RGB", (128, 128), (0, 0, 0))
    edr = ImageDraw.Draw(wem)
    edr.rectangle([10, 10, 118, 118], fill=(215, 170, 96))
    for y in range(10, 120, 6):
        edr.line([(8, y), (120, y)], fill=(65, 50, 28), width=2)
    edr.rectangle([61, 4, 67, 124], fill=(0, 0, 0))
    wem.save("/tmp/lj/tex/courtyard_win_emissive.png")

if not os.path.exists("/tmp/lj/tex/courtyard_door.png"):
    dim = Image.new("RGB", (128, 256), (92, 56, 36))
    ddr = ImageDraw.Draw(dim)
    ddr.rectangle([16, 20, 112, 112], outline=(56, 32, 18), width=4)
    ddr.rectangle([16, 134, 112, 232], outline=(56, 32, 18), width=4)
    dim.save("/tmp/lj/tex/courtyard_door.png")

M = {
    "wall": material(S["name"] + "_Wall", f"{HID}_wall.png", rough=0.90),
    "base": material(S["name"] + "_Base", f"{HID}_base.png", rough=0.92),
    "trim": material(S["name"] + "_Trim", color=srgb(S["trim_hex"]), rough=0.82),
    "tile": material("Home_Tile", "mission_tile.png", rough=0.78),
    "terracotta": material("Home_Terracotta", color=srgb("a95738"), rough=0.80),
    "roof": material("R_Roof", "roof_albedo.png", rough=0.95),
    "concrete": material("R_Concrete", "concrete_albedo.png", rough=0.92, normal="concrete_normal.png"),
    "yard": material("S_Yard", "yard_albedo.png", rough=0.98),
    "walk": material("S_Sidewalk", "sidewalk_albedo.png", rough=0.90, normal="sidewalk_normal.png"),
    "win": material("Home_Window", "courtyard_win.png", rough=0.22, emissive="courtyard_win_emissive.png", emit_strength=0.0),
    "door": material("Home_Door", "courtyard_door.png", rough=0.72),
    "metal": material("R_DarkMetal", color=srgb("2b2d30"), rough=0.5, metal=0.7),
    "galv": material("S_Galvanized", color=srgb("8a8d90"), rough=0.45, metal=0.8),
    "fence": material("S_Fence", "chainlink.png", rough=0.5, metal=0.6, alpha=True),
    "bulb": material("R_Bulb", color=srgb("ffe2a8"), rough=0.3, emit_color=(1.0, 0.82, 0.55), emit_strength=3.5),
}
B = Builder(M)
B.use(S["name"])

HW = S["w"] / 2.0
D = S["d"]
H = S["h"]
DZ = 0.48  # raised concrete porch/foundation height

# Main house shell (foundation base + stucco body)
B.box(-HW, HW, 0.0, D, 0.0, DZ, "base", tile=(2.5, 1.0))
B.box(-HW, HW, 0.0, D, DZ, H, "wall", tile=(3.0, 3.0))

# Front door (2.10 m tall above porch deck) + porch lantern
dx = S["door_x"]
B.box(dx - 0.55, dx + 0.55, -0.05, 0.0, DZ, DZ + 2.18, "trim")
B.face([(dx - 0.48, -0.06, DZ), (dx + 0.48, -0.06, DZ), (dx + 0.48, -0.06, DZ + 2.10), (dx - 0.48, -0.06, DZ + 2.10)],
       "door", [(0, 0), (1, 0), (1, 1), (0, 1)])
B.box(dx + 0.65, dx + 0.79, -0.14, 0.0, DZ + 1.65, DZ + 1.90, "metal")
B.box(dx + 0.68, dx + 0.76, -0.15, -0.04, DZ + 1.70, DZ + 1.84, "bulb")

# Front barred windows (real 3D security bars + sills)
for wx in S["win_xs"]:
    x0, x1, z0, z1 = wx - 0.82, wx + 0.82, DZ + 0.78, DZ + 2.05
    B.box(x0 - 0.07, x1 + 0.07, -0.05, 0.0, z0, z1, "trim")
    B.face([(x0, -0.06, z0), (x1, -0.06, z0), (x1, -0.06, z1), (x0, -0.06, z1)], "win", [(0, 0), (1, 0), (1, 1), (0, 1)])
    B.box(x0 - 0.10, x1 + 0.10, -0.16, 0.0, z0 - 0.10, z0, "concrete")
    for ci in range(1, 6):
        bx = x0 + (x1 - x0) * ci / 6.0
        B.box(bx - 0.01, bx + 0.01, -0.11, -0.09, z0, z1, "metal")
    for bz in (z0 + 0.38, z1 - 0.38):
        B.box(x0, x1, -0.11, -0.09, bz - 0.01, bz + 0.01, "metal")

# Side & rear windows (no blank walls)
for side in (-1, 1):
    x = side * HW
    for wy in (2.8, 6.8):
        xo = x + side * 0.03
        if side > 0:
            B.face([(xo, wy - 0.58, DZ + 0.82), (xo, wy + 0.58, DZ + 0.82), (xo, wy + 0.58, DZ + 1.98), (xo, wy - 0.58, DZ + 1.98)], "win", [(0, 0), (1, 0), (1, 1), (0, 1)])
            B.box(x, x + 0.12, wy - 0.64, wy + 0.64, DZ + 0.72, DZ + 0.82, "concrete")
        else:
            B.face([(xo, wy + 0.58, DZ + 0.82), (xo, wy - 0.58, DZ + 0.82), (xo, wy - 0.58, DZ + 1.98), (xo, wy + 0.58, DZ + 1.98)], "win", [(0, 0), (1, 0), (1, 1), (0, 1)])
            B.box(x - 0.12, x, wy - 0.64, wy + 0.64, DZ + 0.72, DZ + 0.82, "concrete")
for rx in (-2.0, 2.0):
    B.face([(rx + 0.62, D + 0.03, DZ + 0.82), (rx - 0.62, D + 0.03, DZ + 0.82), (rx - 0.62, D + 0.03, DZ + 1.98), (rx + 0.62, D + 0.03, DZ + 1.98)], "win", [(0, 0), (1, 0), (1, 1), (0, 1)])

# Front concrete porch, steps, stucco/iron piers & terracotta porch roof
px0, px1 = max(-HW + 0.2, dx - 1.75), min(HW - 0.2, dx + 1.75)
PY = -1.65
B.box(px0, px1, PY, 0.0, 0.0, DZ, "concrete", tile=(2, 1))
for i in range(3):
    zt = DZ * (3 - i) / 3.0
    B.box(dx - 0.68, dx + 0.68, PY - 0.30 * (i + 1), PY - 0.30 * i, 0.0, zt, "concrete")
# Porch piers + iron handrail
for sx in (px0 + 0.16, px1 - 0.16):
    B.box(sx - 0.16, sx + 0.16, PY, PY + 0.32, DZ, DZ + 0.92, "wall")
    B.box(sx - 0.08, sx + 0.08, PY + 0.08, PY + 0.24, DZ + 0.92, H - 0.56, "trim")
B.cyl((dx - 0.68, PY - 0.85, 0.88), (dx - 0.68, PY + 0.05, DZ + 0.88), 0.02, "metal", 6)
B.cyl((dx - 0.68, PY - 0.85, 0.0), (dx - 0.68, PY - 0.85, 0.88), 0.02, "metal", 6)
# Sloped terracotta porch roof
B.roof([(px0 - 0.18, PY - 0.18, H - 0.48), (px1 + 0.18, PY - 0.18, H - 0.48), (px1 + 0.18, 0.0, H - 0.06), (px0 - 0.18, 0.0, H - 0.06)], "tile", [(0, 0), (2.2, 0), (2.2, 1.0), (0, 1.0)], under="trim")
B.box(px0 - 0.16, px1 + 0.16, PY - 0.16, 0.0, H - 0.56, H - 0.46, "trim")

# Roof type
OH = 0.38
if S["roof"] == "gable":
    HR = H + 1.55
    B.poly([(-HW, 0, H), (HW, 0, H), (0, 0, HR)], "wall", (3, 3))
    B.poly([(HW, D, H), (-HW, D, H), (0, D, HR)], "wall", (3, 3))
    B.roof([(-HW - OH, -OH, H - 0.10), (-HW - OH, D + OH, H - 0.10), (0, D + OH, HR), (0, -OH, HR)], "tile", [(0, 0), (4.5, 0), (4.5, 2.2), (0, 2.2)], under="trim")
    B.roof([(HW + OH, D + OH, H - 0.10), (HW + OH, -OH, H - 0.10), (0, -OH, HR), (0, D + OH, HR)], "tile", [(0, 0), (4.5, 0), (4.5, 2.2), (0, 2.2)], under="trim")
    B.cyl((0, -OH, HR + 0.05), (0, D + OH, HR + 0.05), 0.12, "terracotta", 6)
elif S["roof"] == "hip":
    HR = H + 1.45
    yr0, yr1 = 2.6, D - 2.6
    B.roof([(-HW - OH, -OH, H - 0.08), (HW + OH, -OH, H - 0.08), (0, yr0, HR)], "tile", [(0, 0), (4, 0), (2, 1.8)], under="trim")
    B.roof([(HW + OH, D + OH, H - 0.08), (-HW - OH, D + OH, H - 0.08), (0, yr1, HR)], "tile", [(0, 0), (4, 0), (2, 1.8)], under="trim")
    B.roof([(-HW - OH, -OH, H - 0.08), (-HW - OH, D + OH, H - 0.08), (0, yr1, HR), (0, yr0, HR)], "tile", [(0, 0), (4.5, 0), (3.5, 2.0), (1, 2.0)], under="trim")
    B.roof([(HW + OH, D + OH, H - 0.08), (HW + OH, -OH, H - 0.08), (0, yr0, HR), (0, yr1, HR)], "tile", [(0, 0), (4.5, 0), (3.5, 2.0), (1, 2.0)], under="trim")
    B.cyl((0, yr0, HR + 0.05), (0, yr1, HR + 0.05), 0.12, "terracotta", 6)
else:  # stepped Spanish mission parapet + flat roof
    B.quad((-HW + 0.22, 0.22, H - 0.22), (HW - 0.22, 0.22, H - 0.22), (HW - 0.22, D - 0.22, H - 0.22), (-HW + 0.22, D - 0.22, H - 0.22), "roof", (3, 3))
    B.box(-HW - 0.04, HW + 0.04, -0.06, 0.24, H - 0.24, H + 0.42, "wall", mats={"top": "terracotta"})
    B.box(-1.85, 1.85, -0.06, 0.24, H + 0.42, H + 0.92, "wall", mats={"top": "terracotta"})
    B.box(-HW - 0.04, -HW + 0.22, 0.24, D + 0.04, H - 0.24, H + 0.30, "wall", mats={"top": "concrete"})
    B.box(HW - 0.22, HW + 0.04, 0.24, D + 0.04, H - 0.24, H + 0.30, "wall", mats={"top": "concrete"})
    B.box(-HW + 0.22, HW - 0.22, D - 0.22, D + 0.04, H - 0.24, H + 0.30, "wall", mats={"top": "concrete"})

# Yard ground, concrete walkway to front steps, and chain-link front yard fence
YD = 3.2
B.quad((-HW - 1.0, -YD, -0.01), (HW + 1.0, -YD, -0.01), (HW + 1.0, D + 1.0, -0.01), (-HW - 1.0, D + 1.0, -0.01), "yard", (4, 4))
B.quad((dx - 0.65, -YD, 0.0), (dx + 0.65, -YD, 0.0), (dx + 0.65, PY - 0.9, 0.0), (dx - 0.65, PY - 0.9, 0.0), "walk", (1, 2))

FH = 1.15
def fence(p0, p1):
    (xa, ya), (xb, yb) = p0, p1
    L = math.hypot(xb - xa, yb - ya)
    B.face([(xa, ya, 0.02), (xb, yb, 0.02), (xb, yb, FH), (xa, ya, FH)], "fence", [(0, 0), (L, 0), (L, FH), (0, FH)])
    B.face([(xb, yb, 0.02), (xa, ya, 0.02), (xa, ya, FH), (xb, yb, FH)], "fence", [(L, 0), (0, 0), (0, FH), (L, FH)])
    B.cyl((xa, ya, FH), (xb, yb, FH), 0.022, "galv", 6, caps=False)
    for x, y in (p0, p1):
        B.cyl((x, y, 0.0), (x, y, FH + 0.05), 0.034, "galv", 6)

g0, g1 = dx - 0.72, dx + 0.72
fence((-HW - 0.9, -YD), (g0, -YD))
fence((g1, -YD), (HW + 0.9, -YD))
fence((-HW - 0.9, -YD), (-HW - 0.9, D))
fence((HW + 0.9, -YD), (HW + 0.9, D))

B.finish()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("HOME", HID, round(S["w"], 2), "x", D, "x", round(H, 2))
