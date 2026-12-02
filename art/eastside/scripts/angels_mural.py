"""Gabriel's Angels Mural & Fenced Lot (rio.angels-mural).

python angels_mural.py -- <ref dir> <out.blend>

Rectifies the Gabriel's Angels wing-and-crown mural from the approved Eastside master,
blends out the foreground fence at the wall base so the real 3D chain-link fence and
cinderblock knee wall sit cleanly in front of the mural wall.
"""
import sys, os, math
import numpy as np
from PIL import Image

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "art", "strip", "scripts"))

import bpy
from lib3d import Builder, material, srgb, reset

args = sys.argv[sys.argv.index("--") + 1:]
REF, OUT = args[0], args[1]
reset()

# 1. Perspective-rectify the Gabriel's Angels mural from the daytime master
src_path = os.path.join(REF, "master", "eastside-master-establishing.jpg")
im = Image.open(src_path).convert("RGB")

def find_persp_coeffs(dst_pts, src_pts):
    """PIL Image.transform(PERSPECTIVE) maps dst -> src."""
    A = []
    B_vec = []
    for (x, y), (u, v) in zip(dst_pts, src_pts):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        B_vec.extend([u, v])
    res = np.linalg.solve(np.array(A, dtype=np.float64), np.array(B_vec, dtype=np.float64))
    return res.tolist()

# Clean mural quad above the foreground fence (left-top, right-top, right-bot, left-bot)
# Measured on 1376x768 establishing image with extra headroom above crown
W_TEX, H_TEX = 1024, 768
MURAL_H = 590
src_quad = [(758, 222), (988, 260), (988, 456), (758, 448)]
dst_quad = [(0, 0), (W_TEX, 0), (W_TEX, MURAL_H), (0, MURAL_H)]
coeffs = find_persp_coeffs(dst_quad, src_quad)
mural_top = im.transform((W_TEX, MURAL_H), Image.PERSPECTIVE, coeffs, Image.BICUBIC)

# Build weathered dark grey stucco lower wall band matching the mural's own dark background
arr_top = np.asarray(mural_top).astype(np.float32)
edge_tone = np.array([112.0, 108.0, 102.0], dtype=np.float32)
det = np.asarray(Image.open("/tmp/lj/tex/concrete_albedo.png").convert("RGB").resize((W_TEX, H_TEX), Image.LANCZOS)).astype(np.float32)
det_lum = det.mean(2, keepdims=True)
det_lum = 1.0 + (det_lum / det_lum.mean() - 1.0) * 0.9
lower = np.clip(edge_tone[None, None, :] * det_lum[MURAL_H:, :, :], 0, 255)

full = np.zeros((H_TEX, W_TEX, 3), dtype=np.float32)
full[:MURAL_H] = arr_top
full[MURAL_H:] = lower
blend = 44
for i in range(blend):
    t = i / float(blend)
    row = MURAL_H - blend + i
    base_row = np.clip(edge_tone[None, :] * det_lum[row, :, :], 0, 255)
    full[row] = arr_top[row] * (1.0 - t) + base_row * t

os.makedirs("/tmp/lj/tex", exist_ok=True)
Image.fromarray(full.astype(np.uint8)).save("/tmp/lj/tex/rio-angels-mural_atlas.png")

# Matching weathered grey stucco side wall texture
side_col = np.array([122, 118, 112], dtype=np.float32)
side_img = np.clip(side_col[None, None, :] * det_lum[:512, :512, :], 0, 255).astype(np.uint8)
Image.fromarray(side_img).save("/tmp/lj/tex/rio-angels-mural_side.png")

M = {
    "mural": material("AngelsMural_Front", "rio-angels-mural_atlas.png", rough=0.90),
    "side": material("AngelsMural_Side", "rio-angels-mural_side.png", rough=0.92),
    "roof": material("R_Roof", "roof_albedo.png", rough=0.95),
    "concrete": material("R_Concrete", "concrete_albedo.png", rough=0.92, normal="concrete_normal.png"),
    "lot": material("S_LotPaving", "asphalt_albedo.png", rough=0.95, tint=srgb("b8b2a8")),
    "yellow": material("E_AngelsGold", color=srgb("d8a62e"), rough=0.78),
    "white": material("E_AngelsWhite", color=srgb("dfd9cc"), rough=0.82),
    "fence": material("S_Fence", "chainlink.png", rough=0.5, metal=0.6, alpha=True),
    "galv": material("S_Galvanized", color=srgb("8a8d90"), rough=0.45, metal=0.8),
    "metal": material("R_DarkMetal", color=srgb("2b2d30"), rough=0.5, metal=0.7),
    "bulb": material("R_Bulb", color=srgb("ffe2a8"), rough=0.3, emit_color=(1.0, 0.82, 0.55), emit_strength=4.0),
    "grass": material("S_Grass", "grass_card.png", rough=0.9, alpha=True),
}
B = Builder(M)
B.use("GabrielsAngelsMural")

# Dimensions: 7.4 m wide, 11.0 m deep. Front fenced apron y=0..3.0, mural building y=3.0..11.0
W = 3.7
Y_WALL = 3.0
D = 11.0
H_EAVE = 5.2
H_PEAK = 5.65

# Apron lot paving
B.quad((-W, 0.0, 0.004), (W, 0.0, 0.004), (W, Y_WALL, 0.004), (-W, Y_WALL, 0.004), "lot", (3, 3))

# Mural building body with subtle shallow gable front parapet matching the owner's reference
B.face([(-W, Y_WALL, 0), (W, Y_WALL, 0), (W, Y_WALL, H_EAVE), (0, Y_WALL, H_PEAK), (-W, Y_WALL, H_EAVE)],
       "mural", [(0, 0), (1, 0), (1, 0.93), (0.5, 1.0), (0, 0.93)])
B.quad((-W, D, 0), (-W, Y_WALL, 0), (-W, Y_WALL, H_EAVE), (-W, D, H_EAVE), "side", (2.5, 2.5))
B.quad((W, Y_WALL, 0), (W, D, 0), (W, D, H_EAVE), (W, Y_WALL, H_EAVE), "side", (2.5, 2.5))
B.quad((W, D, 0), (-W, D, 0), (-W, D, H_EAVE), (W, D, H_EAVE), "side", (2.5, 2.5))
B.quad((-W, Y_WALL + 0.22, H_EAVE - 0.3), (W, Y_WALL + 0.22, H_EAVE - 0.3), (W, D - 0.22, H_EAVE - 0.3), (-W, D - 0.22, H_EAVE - 0.3), "roof", (3, 3))

# Front parapet thickness & sloped concrete coping
B.quad((W, Y_WALL + 0.22, H_EAVE - 0.3), (-W, Y_WALL + 0.22, H_EAVE - 0.3), (-W, Y_WALL + 0.22, H_EAVE), (W, Y_WALL + 0.22, H_EAVE), "side", (2, 2))
B.face([(W, Y_WALL + 0.22, H_EAVE), (0, Y_WALL + 0.22, H_PEAK), (-W, Y_WALL + 0.22, H_EAVE)], "side", [(0, 0), (0.5, 0.2), (1, 0)])
# Coping strips along left and right gable slopes
for (xa, za), (xb, zb) in (((-W - 0.05, H_EAVE), (0.0, H_PEAK)), ((0.0, H_PEAK), (W + 0.05, H_EAVE))):
    B.face([(xa, Y_WALL - 0.07, za), (xb, Y_WALL - 0.07, zb), (xb, Y_WALL + 0.25, zb), (xa, Y_WALL + 0.25, za)], "concrete", [(0, 0), (2, 0), (2, 0.3), (0, 0.3)])
    B.face([(xa, Y_WALL - 0.07, za - 0.12), (xb, Y_WALL - 0.07, zb - 0.12), (xb, Y_WALL - 0.07, zb), (xa, Y_WALL - 0.07, za)], "concrete", [(0, 0), (2, 0), (2, 0.15), (0, 0.15)])
# Side/rear parapets
B.box(-W - 0.04, -W + 0.22, Y_WALL + 0.22, D + 0.04, H_EAVE - 0.3, H_EAVE, "concrete")
B.box(W - 0.22, W + 0.04, Y_WALL + 0.22, D + 0.04, H_EAVE - 0.3, H_EAVE, "concrete")
B.box(-W + 0.22, W - 0.22, D - 0.22, D + 0.04, H_EAVE - 0.3, H_EAVE, "concrete")

# Two mural wash floodlights mounted high along the gable coping, clear of lettering
for fx in (-2.2, 2.2):
    fz = H_EAVE + (H_PEAK - H_EAVE) * (1.0 - abs(fx) / W) + 0.08
    B.cyl((fx, Y_WALL, fz), (fx, Y_WALL - 0.55, fz - 0.04), 0.02, "metal", 6)
    B.box(fx - 0.16, fx + 0.16, Y_WALL - 0.64, Y_WALL - 0.48, fz - 0.14, fz, "galv")
    B.box(fx - 0.13, fx + 0.13, Y_WALL - 0.61, Y_WALL - 0.50, fz - 0.16, fz - 0.14, "bulb")

# Low cinderblock knee walls with Gabriel's Angels yellow/white stripe on left & right of open gate
GATE = 0.95
for xa, xb in ((-W, -GATE), (GATE, W)):
    B.box(xa, xb, 0.0, 0.24, 0.0, 0.28, "yellow")
    B.box(xa, xb, 0.0, 0.24, 0.28, 0.56, "white")
    B.box(xa, xb, 0.0, 0.24, 0.56, 0.84, "concrete")

# Real chain-link fence above knee wall + side fences + inward-swung open gate leaf
FH = 2.15
def fence_seg(x0, y0, x1, y1, z_bot=0.02):
    L = math.hypot(x1 - x0, y1 - y0)
    B.face([(x0, y0, z_bot), (x1, y1, z_bot), (x1, y1, FH), (x0, y0, FH)], "fence", [(0, 0), (L, 0), (L, FH - z_bot), (0, FH - z_bot)])
    B.face([(x1, y1, z_bot), (x0, y0, z_bot), (x0, y0, FH), (x1, y1, FH)], "fence", [(L, 0), (0, 0), (0, FH - z_bot), (L, FH - z_bot)])
    B.cyl((x0, y0, FH), (x1, y1, FH), 0.022, "galv", 6, caps=False)
    for x, y in ((x0, y0), (x1, y1)):
        B.cyl((x, y, 0.0), (x, y, FH + 0.06), 0.036, "galv", 6)

fence_seg(-W, 0.12, -GATE, 0.12, 0.84)
fence_seg(GATE, 0.12, W, 0.12, 0.84)
fence_seg(-W, 0.12, -W, Y_WALL, 0.02)
fence_seg(W, 0.12, W, Y_WALL, 0.02)
# Open right gate leaf swung inward so player can walk inside to the mural
fence_seg(GATE, 0.12, GATE - 0.25, 1.35, 0.05)

# Dry weeds along knee-wall base
for wx, wy in ((-2.9, 0.05), (-1.4, 0.35), (2.2, 0.05), (3.1, 1.5)):
    for ang in (0.0, math.pi / 2.0):
        dx, dy = math.cos(ang) * 0.22, math.sin(ang) * 0.22
        B.face([(wx - dx, wy - dy, 0.0), (wx + dx, wy + dy, 0.0), (wx + dx, wy + dy, 0.38), (wx - dx, wy - dy, 0.38)],
               "grass", [(0, 0), (1, 0), (1, 1), (0, 1)])

B.finish()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("SIZE rio-angels-mural", round(W * 2, 2), "x", D, "x", H_PEAK)
