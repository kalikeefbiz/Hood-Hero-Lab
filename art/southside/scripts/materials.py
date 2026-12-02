"""Southside material kit (python materials.py /tmp/lj/tex): one set of textures every Southside
building shares, so the whole district has the same level of finish.

  south_brick_albedo / south_brick_normal  weathered Chicago common brick, 2.4 m tile, running bond
  south_windows_atlas / _emissive          2x2 glass: 0 lit room behind sheers, 1 blinds, 2 dark room
                                           with sky reflection, 3 (unused by glass: boarded uses plywood)
  south_plywood                            weathered plywood sheet over a window (grain, screws, stains)
  south_rollup                             ribbed steel roll-up door, rust and grime

All tiles are periodic (FFT noise), so they repeat without seams. Owner note 2026-12-02: windows read
as glass, boards read as wood, brick matches the Reservoir's finish.
"""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
OUT = sys.argv[1]
rng = np.random.default_rng(7)

def noise(n, scale, seed, aniso=(1.0, 1.0)):
    """Periodic smooth noise in [0,1]: white noise filtered in frequency space."""
    r = np.random.default_rng(seed)
    w = r.standard_normal((n, n))
    fy = np.fft.fftfreq(n)[:, None] * aniso[1]; fx = np.fft.fftfreq(n)[None, :] * aniso[0]
    f = np.sqrt(fx * fx + fy * fy)
    s = np.exp(-(f * n / scale) ** 2)
    v = np.real(np.fft.ifft2(np.fft.fft2(w) * s))
    v = (v - v.min()) / (v.max() - v.min() + 1e-9)
    return v

def save(a, name):
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name))

def normal_from_height(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    n = np.dstack([-dx, dy, np.ones_like(h)])        # glTF/OpenGL: +Y up; image rows go down
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return (n * 0.5 + 0.5) * 255

# ------------------------------------------------------------------ brick
N = 1024
COURSES, BRICKS = 32, 12                  # 2.4 m tile: 75 mm courses, 200 mm bricks (with joints)
cy, cx = N / COURSES, N / BRICKS
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
row = (yy // cy).astype(int)
bx = xx / cx + (row % 2) * 0.5
col = np.floor(bx).astype(int) % BRICKS
fy = (yy % cy) / cy; fx = bx - np.floor(bx)
J = 2.6                                   # joint half-width in px
dj = np.minimum(np.minimum(fy * cy, (1 - fy) * cy), np.minimum(fx * cx, (1 - fx) * cx))
bid = row * BRICKS + col
pal = np.array([[148, 62, 46], [132, 52, 40], [160, 76, 52], [118, 46, 40], [170, 88, 60], [104, 40, 38], [142, 70, 58], [96, 46, 44]], np.float32)
r = np.random.default_rng(3)
pick = r.choice(len(pal), COURSES * BRICKS, p=[0.22, 0.2, 0.14, 0.12, 0.08, 0.08, 0.1, 0.06])
shade = r.uniform(0.82, 1.12, COURSES * BRICKS)
bcol = pal[pick] * shade[:, None]
alb = bcol[bid]
grain = noise(N, 180, 11)[..., None]; speck = rng.random((N, N, 1))
alb *= 0.86 + 0.24 * grain
alb *= np.where(speck > 0.985, 0.62, 1.0)
alb += np.where(speck < 0.01, 26, 0)
# worn, chipped edges: brick face darkens and rounds toward the joint; some corners chipped
edge = np.clip((dj - J) / 5.0, 0, 1)[..., None]
chip = (noise(N, 260, 5) > 0.72)[..., None] & (dj[..., None] < J + 4)
alb = alb * (0.78 + 0.22 * edge)
mort = np.array([150, 142, 130], np.float32) * (0.75 + 0.35 * noise(N, 300, 9)[..., None])
is_mort = (dj < J)[..., None] | chip
alb = np.where(is_mort, mort, alb)
# soot and rain streaks (large scale, vertical bias), efflorescence patches
soot = noise(N, 6, 21, aniso=(1.0, 4.0))[..., None]
alb *= 0.78 + 0.3 * soot
eff = np.clip((noise(N, 10, 31) - 0.72) * 3, 0, 1)[..., None]
alb = alb * (1 - 0.35 * eff) + np.array([200, 192, 180]) * 0.35 * eff
save(alb, "south_brick_albedo.png")
h = np.clip((dj - J * 0.6) / 4.0, 0, 1) * (0.9 + 0.1 * noise(N, 120, 41)) - chip[..., 0] * 0.5
h += noise(N, 400, 43) * 0.08
save(normal_from_height(h.astype(np.float32), 2.2), "south_brick_normal.png")

# ------------------------------------------------------------------ windows (2x2 atlas of 512 cells)
Q = 512
def cell_base(seed):
    return np.zeros((Q, Q, 3), np.float32), noise(Q, 40, seed)
def vgrad(top, bot):
    t = np.linspace(0, 1, Q)[:, None, None]
    return np.broadcast_to(np.array(top, np.float32) * (1 - t) + np.array(bot, np.float32) * t, (Q, Q, 3)).copy()
def sash(img, frame=(214, 208, 196), w=18, rail=True, mull=False):
    """Painted double-hung sash: outer frame, meeting rail, optional vertical muntin."""
    f = np.array(frame, np.float32)
    img[:w] = f; img[-w:] = f; img[:, :w] = f; img[:, -w:] = f
    if rail: img[Q // 2 - w // 2:Q // 2 + w // 2] = f
    if mull: img[:, Q // 2 - w // 3:Q // 2 + w // 3] = f
    # inner shadow line inside the frame
    for k in range(4):
        a = 0.55 + 0.1 * k
        img[w + k, w:-w] *= a; img[w:-w, w + k] *= a
    return img
def reflection(img, strength=0.35, seed=1):
    """Sky/street reflection: cool gradient plus two soft diagonal streaks across the pane."""
    y, x = np.mgrid[0:Q, 0:Q] / Q
    sky = vgrad((150, 160, 172), (40, 42, 48))
    streak = np.exp(-((x * 0.9 + y * 0.55 - 0.55) / 0.07) ** 2) * 0.9 + np.exp(-((x * 0.9 + y * 0.55 - 0.78) / 0.025) ** 2) * 0.6
    m = (strength * (0.55 + 0.45 * (1 - y)) + streak * strength)[..., None]
    return img * (1 - m) + sky * m
cells = []
emis = []
# 0: lit room behind sheer curtains (warm), a lamp glow, shade pulled a third down
img = vgrad((214, 176, 120), (150, 104, 62))
y, x = np.mgrid[0:Q, 0:Q] / Q
img += (np.exp(-(((x - 0.35) / 0.25) ** 2 + ((y - 0.62) / 0.22) ** 2)) * 80)[..., None] * np.array([1, 0.8, 0.5])
img[int(Q * 0.06):int(Q * 0.33)] = img[int(Q * 0.06):int(Q * 0.33)] * 0.55 + np.array([200, 186, 150]) * 0.45
sheer = (0.5 + 0.5 * np.sin(x * 90 + noise(Q, 30, 3) * 6)) * 0.18
for side in (x < 0.24, x > 0.76):
    img[side] = img[side] * (0.72 - sheer[side][:, None]) + np.array([230, 214, 190]) * 0.28
img = reflection(img, 0.12)
em = np.clip((img - 60) * 1.1, 0, 255) * 0.95
cells.append(sash(img)); emis.append(sash(em, frame=(0, 0, 0)))
# 1: blinds, slats part-open with a dim interior and a TV glow
img = vgrad((92, 84, 74), (46, 42, 40))
img += (np.exp(-(((x - 0.68) / 0.18) ** 2 + ((y - 0.7) / 0.14) ** 2)) * 60)[..., None] * np.array([0.6, 0.75, 1.0])
sl = ((y * Q) % 22) < 15
tilt = 0.72 + 0.28 * ((y * Q) % 22) / 22
blind = np.array([206, 200, 186], np.float32) * tilt[..., None]
open_ = (y > 0.78)
img = np.where((sl & ~open_)[..., None], blind, img)
img = reflection(img, 0.18)
em = np.where((~sl | open_)[..., None], img * 0.6, 0)
cells.append(sash(img, rail=False)); emis.append(sash(em, frame=(0, 0, 0), rail=False))
# 2: dark room, heavy curtains half drawn, strong reflection
img = vgrad((40, 36, 34), (18, 16, 16))
cur = np.array([86, 40, 36], np.float32) * (0.6 + 0.4 * (0.5 + 0.5 * np.sin(x * 70)))[..., None]
img = np.where(((x < 0.3) | (x > 0.7))[..., None], cur * 0.6, img)
img = reflection(img, 0.42)
cells.append(sash(img)); emis.append(np.zeros_like(img))
# 3: grimy dark glass with security film (used on storefront side windows)
img = vgrad((70, 72, 70), (30, 30, 30)) * (0.8 + 0.3 * noise(Q, 20, 5))[..., None]
img = reflection(img, 0.38)
cells.append(sash(img, frame=(46, 46, 48), rail=False, w=12)); emis.append(np.zeros_like(img))
A = np.zeros((2 * Q, 2 * Q, 3), np.float32); E = np.zeros_like(A)
for i, (c, e) in enumerate(zip(cells, emis)):
    r0, c0 = (i // 2) * Q, (i % 2) * Q
    A[r0:r0 + Q, c0:c0 + Q] = c; E[r0:r0 + Q, c0:c0 + Q] = e
save(A, "south_windows_atlas.png")
save(np.asarray(Image.fromarray(E.astype(np.uint8)).resize((512, 512), Image.LANCZOS)), "south_windows_emissive.png")

# ------------------------------------------------------------------ plywood (one sheet per boarded opening)
W, H = 512, 768
y, x = np.mgrid[0:H, 0:W].astype(np.float32)
warp = noise(1024, 60, 51, aniso=(0.6, 6))[:H, :W] * 30 + noise(1024, 300, 52, aniso=(1, 3))[:H, :W] * 4
rings = (0.5 + 0.5 * np.sin(x * 0.09 + warp)) ** 1.4
base = np.array([178, 146, 104], np.float32)
ply = base * (0.66 + 0.34 * rings)[..., None] * (0.85 + 0.2 * noise(1024, 60, 53)[:H, :W])[..., None]
# weathering: grey out toward the bottom and edges, water stains, dirt splash
weather = np.clip(y / H * 0.6 + (1 - np.minimum(np.minimum(x, W - x), np.minimum(y, H - y)) / 60).clip(0, 1) * 0.4, 0, 1)
grey = ply.mean(2, keepdims=True) * np.array([0.82, 0.82, 0.86])
ply = ply * (1 - 0.55 * weather[..., None]) + grey * 0.55 * weather[..., None]
stain = np.clip((noise(1024, 14, 54, aniso=(1, 4))[:H, :W] - 0.62) * 2.5, 0, 1)
ply *= (1 - 0.35 * stain)[..., None]
ply *= (1 - 0.3 * np.clip((y - H * 0.85) / (H * 0.15), 0, 1))[..., None]
im = Image.fromarray(np.clip(ply, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
d.rectangle([0, 0, W - 1, H - 1], outline=(70, 56, 42), width=5)
for sx in (18, W // 2, W - 18):
    for sy in range(20, H, 96):
        d.ellipse([sx - 4, sy - 4, sx + 4, sy + 4], fill=(62, 60, 58)); d.point((sx - 1, sy - 1), fill=(150, 150, 150))
d.line([(14, H * 0.55), (W - 14, H * 0.52)], fill=(120, 96, 70), width=2)   # sheet seam/scratch
im = im.filter(ImageFilter.GaussianBlur(0.5))
im.save(os.path.join(OUT, "south_plywood.png"))

# ------------------------------------------------------------------ roll-up door
W, H = 512, 512
y, x = np.mgrid[0:H, 0:W].astype(np.float32)
rib = 0.5 + 0.5 * np.cos((y % 24) / 24 * 2 * np.pi)
steel = np.array([150, 152, 150], np.float32) * (0.68 + 0.32 * rib)[..., None]
steel *= (0.85 + 0.22 * noise(512, 40, 61))[..., None]
rust = np.clip((noise(512, 12, 62, aniso=(1, 3)) - 0.6) * 3, 0, 1) * np.clip(y / H * 1.6, 0, 1)
steel = steel * (1 - rust[..., None] * 0.7) + np.array([120, 66, 38]) * rust[..., None] * 0.7
steel *= (1 - 0.35 * np.clip((y - H * 0.88) / (H * 0.12), 0, 1))[..., None]
steel[-14:] = np.array([60, 58, 56])
save(steel, "south_rollup.png")
print("materials ok")
