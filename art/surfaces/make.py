"""Draw the city's shared surfaces (src/strip/surfaces.ts) from scratch: no photos, no downloads, nothing to license.

    python3 art/surfaces/make.py [name ...] [--preview folder]

Each surface is one seamless RGBA picture that carries a whole material:
    R, G  slope of the relief (a normal map's x and y)
    B     roughness
    A     tone: 0 is the joint or the dirt, 0.5 the usual color, 1 the lightest. surfaces.ts turns it into color.
So a wall costs one texture where it used to cost a picture and a normal map. Needs numpy, scipy and node.
"""

import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/assets/tex"


def noise(n, lo, hi, seed, stretch=(1, 1)):
    """Seamless noise, mean 0 and deviation 1, with between lo and hi features across the picture."""
    f = np.fft.fftfreq(n, 1 / n)
    r = np.hypot(f[None, :] * stretch[0], f[:, None] * stretch[1])
    white = np.fft.fft2(np.random.default_rng(seed).standard_normal((n, n)))
    keep = np.where((r >= lo) & (r <= hi), 1 / np.maximum(r, 1), 0)
    out = np.fft.ifft2(white * keep).real
    return (out - out.mean()) / out.std()


def soft(im, s):
    return gaussian_filter(im, s, mode="wrap")


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def cells(n, count, seed):
    """Seamless stones: distance to the nearest middle and to the next one, and which stone each pixel is in."""
    pts = np.random.default_rng(seed).random((count, 2)) * n
    y, x = np.mgrid[0:n, 0:n]
    d, i = cKDTree(pts, boxsize=n).query(np.stack([x.ravel(), y.ravel()], 1), k=2)
    return d[:, 0].reshape(n, n), d[:, 1].reshape(n, n), i[:, 0].reshape(n, n)


def pack(height, metres, rough, tone):
    """`height` in millimetres over a picture `metres` wide."""
    n = len(height)
    k = n / (metres * 1000) / 2
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * k
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * k
    l = np.sqrt(gx * gx + gy * gy + 1)
    # Row 0 is the bottom of the wall: surfaces.ts lays rows upward.
    return np.stack([0.5 - gx / l / 2, 0.5 - gy / l / 2, np.clip(rough, 0, 1), np.clip(tone, 0, 1)], -1)


def brick():
    """Running bond, 24 by 8 cm with the joint; 8 bricks by 24 courses."""
    n, m, cols, rows = 1024, 1.92, 8, 24
    rng = np.random.default_rng(4)
    y, x = np.mgrid[0:n, 0:n] / n
    wob = noise(n, 8, 60, 1) * 0.0007
    row = np.floor((y + wob) * rows)
    u = (x + wob) * cols + (row % 2) * 0.5
    col = np.floor(u) % cols
    fu, fv = (u % 1) * 240, (((y + wob) * rows) % 1) * 80
    edge = np.minimum(np.minimum(fu, 240 - fu), np.minimum(fv, 80 - fv)) + noise(n, 30, 200, 2) * 0.9
    face = step(4, 7.5, edge)
    who = (row % rows * cols + col).astype(int)
    pick = lambda: rng.random(rows * cols)[who]
    tilt = (pick() - 0.5) * (fu - 120) / 120 * 1.2 + (pick() - 0.5) * (fv - 40) / 40 * 0.9
    pits = step(1.5, 2.6, noise(n, 60, 260, 3))
    grain = noise(n, 90, 420, 5)
    height = face * (7 + (pick() - 0.5) * 2.5 + tilt - pits * 1.6 + grain * 0.22) + (1 - face) * noise(n, 60, 300, 6) * 0.5
    shade = pick()
    burnt = pick() > 0.9
    tone = 0.58 + (shade - 0.5) * 0.42 - burnt * 0.2 + grain * 0.025 - pits * 0.16 + noise(n, 10, 60, 7) * 0.03
    rough = 0.8 + (pick() - 0.5) * 0.16 - burnt * 0.2 + pits * 0.1
    return pack(height, m, face * rough + (1 - face) * 0.95, face * np.maximum(tone, 0.27) + (1 - face) * (0.06 + 0.03 * noise(n, 40, 200, 8)))


def concrete():
    """Cast concrete, 3 m: pinholes, a faint lift line from the forms, fine sand."""
    n, m = 1024, 3.0
    sand, lumps = noise(n, 120, 480, 11), noise(n, 3, 24, 12)
    d, _, i = cells(n, 900, 13)
    size = np.random.default_rng(14).random(900)[i] ** 3 * 4.2 + 0.6
    holes = 1 - step(size * 0.55, size, d)
    height = lumps * 0.55 + sand * 0.16 - holes * 2.6
    tone = 0.5 + noise(n, 2, 14, 15) * 0.04 + sand * 0.045 - holes * 0.3 + noise(n, 30, 120, 16) * 0.03
    return pack(height, m, 0.8 + noise(n, 3, 30, 17) * 0.06 + sand * 0.03 + holes * 0.1, tone)


def sidewalk():
    """One poured slab, 1.5 m, its joint on the picture's edge; brushed across, with a trowelled border."""
    n, m = 1024, 1.5
    y, x = np.mgrid[0:n, 0:n] / n * 1500
    edge = np.minimum(np.minimum(x, 1500 - x), np.minimum(y, 1500 - y))
    joint = 1 - step(3.5, 8, edge + noise(n, 20, 120, 21) * 0.7)
    border = 1 - step(52, 60, edge)
    brush = noise(n, 60, 500, 22, (0.06, 1))
    sand = noise(n, 150, 500, 23)
    d, _, i = cells(n, 2600, 24)
    chips = (np.random.default_rng(25).random(2600)[i] > 0.86) * (1 - step(1.5, 3.4, d))
    height = brush * 0.3 * (1 - border) + sand * 0.1 - joint * 7 + noise(n, 2, 8, 26) * 0.5 - chips * 0.9 - border * 0.25
    tone = 0.54 + noise(n, 2, 12, 27) * 0.015 + brush * 0.035 * (1 - border) + sand * 0.05 + border * 0.025 - chips * 0.16 - joint * 0.5
    return pack(height, m, 0.82 + noise(n, 3, 20, 28) * 0.05 - border * 0.1 + sand * 0.03 + joint * 0.1, tone)


def asphalt():
    """Worn road, 2 m: stones standing in tar, polished on top."""
    n, m = 1024, 2.0
    d, e, i = cells(n, 30000, 31)
    rng = np.random.default_rng(32)
    up, light = rng.random(30000)[i], rng.random(30000)[i]
    stone = step(0.3, 2.2, e - d) * (up > 0.28)
    worn = noise(n, 2, 9, 33)
    height = soft(stone * (1.1 + up * 1.5), 0.7) + worn * 0.5
    tone = 0.34 + stone * (0.1 + light ** 3 * 0.48) + worn * 0.035 + noise(n, 40, 200, 34) * 0.03
    return pack(height, m, 0.93 - stone * (0.2 + 0.16 * up) + worn * 0.03, tone)


def plaster():
    """Rolled and patched wall plaster, 2 m; also the grain on painted house fronts."""
    n, m = 512, 2.0
    skip, peel = noise(n, 6, 40, 41), noise(n, 50, 230, 42)
    ridge = step(0.5, 1.5, skip)
    height = ridge * 0.9 + peel * 0.34 + noise(n, 2, 6, 43) * 0.8
    return pack(height, m, 0.78 + noise(n, 3, 20, 44) * 0.06 - ridge * 0.05, 0.5 + noise(n, 2, 20, 45) * 0.02 + peel * 0.035)


def paint():
    """Painted metal and trim, 1 m: a slight orange peel, scuffs worn smooth, a few chips."""
    n, m = 512, 1.0
    peel = noise(n, 40, 130, 51)
    scuff = step(0.9, 2.2, noise(n, 6, 200, 52, (1, 0.12)))
    chip = step(2.35, 2.6, noise(n, 10, 90, 53))
    height = peel * 0.07 + noise(n, 2, 9, 54) * 0.35 - chip * 0.5
    rough = 0.5 + noise(n, 2, 16, 55) * 0.1 + scuff * 0.16 + chip * 0.3
    return pack(height, m, rough, 0.5 + peel * 0.02 + scuff * 0.09 - chip * 0.3)


def wood():
    """Boards running up the picture, 1.2 m: eight of 15 cm, each with its own grain."""
    n, m, boards = 512, 1.2, 8
    rng = np.random.default_rng(61)
    y, x = np.mgrid[0:n, 0:n] / n
    who = np.floor(x * boards).astype(int)
    f = (x * boards % 1) * 150
    gap = 1 - step(1.8, 4.6, np.minimum(f, 150 - f))
    warp = noise(n, 1, 7, 62, (1, 2.5)) * 0.35
    ring = np.sin((x * 60 + warp * 7 + rng.random(boards)[who] * 9) * 2 * np.pi)
    fibre = noise(n, 40, 500, 63, (1, 0.03))
    height = ring * 0.14 + fibre * 0.22 - gap * 5
    tone = 0.53 + (rng.random(boards)[who] - 0.5) * 0.22 + ring * 0.055 + fibre * 0.055 - gap * 0.5
    return pack(height, m, 0.7 + fibre * 0.05 - ring * 0.04 + gap * 0.2, tone)


def tile():
    """Public building floor, 1.2 m: four waxed 60 cm stone-chip tiles."""
    n, m = 1024, 1.2
    y, x = np.mgrid[0:n, 0:n] / n
    fx, fy = (x * 2 % 1) * 600, (y * 2 % 1) * 600
    edge = np.minimum(np.minimum(fx, 600 - fx), np.minimum(fy, 600 - fy))
    gap = 1 - step(1.6, 3, edge)
    who = (np.floor(x * 2) + np.floor(y * 2) * 2).astype(int)
    d, e, i = cells(n, 5200, 71)
    rng = np.random.default_rng(72)
    chip = step(0.8, 2, e - d) * (rng.random(5200)[i] > 0.45)
    tone = 0.52 + chip * (rng.random(5200)[i] - 0.5) * 0.3 + np.array([0.02, -0.02, -0.03, 0.03])[who] - gap * 0.45
    wax = noise(n, 2, 14, 73)
    return pack(wax * 0.015 - gap * 1.6, m, 0.32 + wax * 0.018 + noise(n, 30, 200, 74) * 0.015 + gap * 0.5, tone)


def weather():
    """What breaks up the repeats, laid over every surface 14 m wide: R stains, G patches, B long thin cracks, A fine mottling."""
    n = 512
    crack = np.ones((n, n))
    d, e, i = cells(n, 26, 81)
    wob = lambda s, seed: noise(n, 4, 60, seed) * s
    y, x = np.mgrid[0:n, 0:n]
    pts = np.random.default_rng(81).random((26, 2)) * n
    q = np.stack([(x + wob(7, 82)).ravel() % n, (y + wob(7, 83)).ravel() % n], 1)
    dd, _ = cKDTree(pts, boxsize=n).query(q, k=2)
    crack = (1 - step(0.5, 1.7, (dd[:, 1] - dd[:, 0]).reshape(n, n))) * step(0.1, 0.9, noise(n, 1, 5, 84))
    squash = lambda v: np.clip(0.5 + v * 0.2, 0, 1)
    return np.stack([squash(noise(n, 1, 12, 85)), squash(noise(n, 3, 30, 86)), crack, squash(noise(n, 12, 120, 87))], -1)


SURFACES = dict(brick=brick, concrete=concrete, sidewalk=sidewalk, asphalt=asphalt, plaster=plaster, paint=paint, wood=wood, tile=tile, weather=weather)


def main(args):
    preview = None
    if "--preview" in args:
        i = args.index("--preview")
        preview = Path(args[i + 1])
        preview.mkdir(parents=True, exist_ok=True)
        del args[i : i + 2]
    jobs = []
    with tempfile.TemporaryDirectory() as tmp:
        for name in args or SURFACES:
            im = (SURFACES[name]() * 255 + 0.5).clip(0, 255).astype(np.uint8)
            if preview:
                Image.fromarray(im).save(preview / f"{name}.png", compress_level=1)
            raw = Path(tmp) / f"{name}.rgba"
            raw.write_bytes(im.tobytes())
            n = str(len(im))
            jobs.append(subprocess.Popen(["node", str(ROOT / "art/surfaces/ktx2.mjs"), raw, n, n, OUT / f"surface_{name}.ktx2"]))
            if len(jobs) >= 4:
                assert jobs.pop(0).wait() == 0
        assert all(j.wait() == 0 for j in jobs)


main(sys.argv[1:])
