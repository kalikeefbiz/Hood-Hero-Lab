"""Vesper's batch 2 art (PR 273) as two sheets: `vesper_fronts` for shops, `vesper_places` for markets and parks.

The pictures in vesper/ are the originals at full size, saved as JPEG. Pillow, numpy and node (ktx2.mjs).
"""

import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from mesh import ASSETS

HERE = Path(__file__).parent / "vesper"
COLS, ROWS = 2, 8

# Every rectangle is (left, top, right, bottom) in percent of the picture.
# body: the shop without the brick either side. sign: the board. glass and door: set back in the wall.
FRONTS = {
    "deli": dict(body=(3.6, 96.4), sign=(2.4, 0.5, 97.2, 20), glass=[(5.4, 28.5, 40.6, 84.5), (60.4, 28.5, 94.6, 84.5)], door=(41.6, 32, 58.6, 99)),
    "barber": dict(body=(4.6, 95.8), sign=(1.6, 2, 99.4, 24.4), glass=[(25, 25.6, 93.4, 83.4)], door=(7.6, 27, 21.6, 99)),
    "star": dict(body=(5, 96.4), sign=(2, 0.5, 98.2, 21.4), glass=[(7, 24.6, 77, 74.6)], door=(80.6, 28.4, 95, 99)),
    "martinez": dict(body=(3, 97.6), sign=(3, 1, 97.8, 25.8), glass=[], door=(41, 35.6, 64.6, 98.4)),
    "shutter": dict(body=(2.6, 97), sign=(2.4, 1.2, 98, 20), glass=[(3.6, 32.4, 83.6, 98.4)], door=(88, 31.6, 96.4, 98.6), dark=True),
    "liquors": dict(body=(2.4, 97.6), sign=(2, 1, 98.2, 25.4), glass=[(14.8, 29.6, 38.6, 75.6), (60.8, 29.6, 85, 75.6)], door=(42, 29, 58.4, 98.4)),
    "rosa": dict(body=(4, 95.4), sign=(3.4, 0.5, 96.6, 21), glass=[(32.6, 25.2, 60.4, 85), (61.6, 25.2, 92.6, 85)], door=(8.6, 25, 30, 99)),
    "sound": dict(body=(3, 97.4), sign=(2.4, 0.6, 98, 20), glass=[(4, 28, 36.4, 82.4), (56.4, 28, 96, 82.4)], door=(40, 28.4, 53, 99)),
    "hardware": dict(body=(3.2, 96.8), sign=(2.4, 0, 97.2, 20.6), glass=[(5.4, 24, 72, 78)], door=(75, 24, 95.4, 98.6)),
    "laundry": dict(body=(4, 96.4), sign=(3, 2, 97.4, 26), glass=[(6, 29.8, 39.6, 81.4), (61, 29.8, 94.4, 81.4)], door=(42, 29, 58.6, 98.4)),
    "repair": dict(body=(5.6, 96.4), sign=(1.4, 0.8, 99, 23.8), glass=[(30, 26.6, 95.4, 78.4)], door=(7, 26, 27, 99)),
    "fish": dict(body=(5, 95.6), sign=(3.4, 0.8, 97, 24.4), glass=[(6.4, 30.4, 40, 68), (61, 30.4, 94.4, 68)], door=(42.6, 27, 59, 98.4)),
    "gym": dict(body=(3.4, 96.4), sign=(0, 0, 100, 20.4), glass=[(5, 24.4, 34, 84), (65, 24.4, 95, 84)], door=(37, 24, 63, 99)),
}
NAMES = list(FRONTS)
# More shops from the same fronts: another board, painted on Vesper's blank one.
BOARDS = [
    ("MASON ST. DELI", "HERO SANDWICHES  •  COFFEE  •  ICE", "9c2a20", "fff0cf", 1),
    ("KIRKWOOD GROCERY", "MILK  •  EGGS  •  COLD BEER", "d9a02c", "6d1f14", 0),
    ("UNION CUTS", "TAPERS  •  LINE UPS  •  KIDS", "22242a", "efc46a", 1),
    ("GOLDEN BOWL", "WINGS  •  FRIED RICE  •  NOODLES", "174a3c", "f6cf5c", 0),
    ("COIN WASH", "OPEN LATE  •  LAST WASH 10 PM", "2d5f94", "fff6e0", 0),
    ("NORTH END WINES", "WINE  •  SPIRITS  •  LOTTO", "24382c", "eed9a4", 1),
    ("CROWN BRAIDS", "BRAIDS  •  LOCS  •  WIGS", "a83a62", "ffe6d2", 1),
    ("FREEMAN ELECTRONICS", "PHONES  •  SCREENS  •  GAMES", "b5461f", "fff0cf", 0),
    ("SOTO AUTO", "TIRES  •  BRAKES  •  OIL", "a33928", "faf1ce", 0),
]
# places sheet, in pixels
PLACES = dict(
    fruta=(0, 0, 512, 512), tamales=(512, 0, 1024, 512), ropa=(1024, 0, 1536, 512), fiestas=(1536, 0, 2048, 512),
    park=(0, 512, 640, 768), garden=(640, 512, 1280, 768), banner=(1280, 512, 2048, 768),
    tile=(256, 768, 640, 1024),
)
PLACE_SIZE = (2048, 1024)


def font(size, serif=False):
    return ImageFont.truetype(str(HERE / "fonts" / ("alfa-slab-one.ttf" if serif else "anton.ttf")), size)


def art(name):
    return Image.open(HERE / (name + ".jpg")).convert("RGB")


def cell(i):
    return (i % COLS * 1024, i // COLS * 512)


def front_uv(name, rect):
    """Sheet coordinates of a rectangle given in percent of the picture."""
    i = NAMES.index(name)
    l, t, r, b = rect
    pad = 0.12
    f = lambda v: min(100 - pad, max(pad, v)) / 100
    return ((i % COLS + f(l)) / COLS, (i // COLS + f(t)) / ROWS, (i % COLS + f(r)) / COLS, (i // COLS + f(b)) / ROWS)


def board_box(i):
    x, y = cell(13 + i // 3)
    return (x, y + i % 3 * 170, x + 1024, y + i % 3 * 170 + 168)


def board_uv(i):
    l, t, r, b = board_box(i)
    return ((l + 2) / 2048, (t + 2) / 4096, (r - 2) / 2048, (b - 2) / 4096)


def place_uv(name, rect=(0, 0, 100, 100)):
    l, t, r, b = PLACES[name]
    u, v = lambda k: (l + 1.5 + (r - l - 3) * k / 100) / PLACE_SIZE[0], lambda k: (t + 1.5 + (b - t - 3) * k / 100) / PLACE_SIZE[1]
    return (u(rect[0]), v(rect[1]), u(rect[2]), v(rect[3]))


def repaint(im, quad, words, ink, turn, half):
    """Swap a word on a poster: smooth paper over the old letters, then new ones at the same slant.

    The art was asked for in a Bronx style and came back with that name on five posters. This is Stixx City.
    """
    x0, y0, x1, y1 = quad
    w, h = x1 - x0, y1 - y0
    old = im.crop(quad)
    a = np.asarray(old).astype(float)
    ink_rgb = np.array([int(ink[i : i + 2], 16) for i in (0, 2, 4)], float)
    near = np.abs(a - ink_rgb).sum(2) < 210
    mask = Image.fromarray((near * 255).astype("uint8")).filter(ImageFilter.MaxFilter(5))
    paper = np.median(a[~(np.asarray(mask) > 0)], axis=0)
    noise = np.random.default_rng(5).normal(0, 5, (h, w, 1))
    fill = Image.fromarray(np.clip(paper + noise, 0, 255).astype("uint8"))
    # Only this line of the poster: `half` is half its height, along the slant.
    y, x = np.mgrid[0:h, 0:w]
    line = np.abs(y - h / 2 + (x - w / 2) * np.tan(np.radians(turn))) < half
    mask = Image.fromarray((np.asarray(mask) * line).astype("uint8"))
    old.paste(fill, (0, 0), mask.filter(ImageFilter.GaussianBlur(1)))
    big = Image.new("L", (w * 4, h * 4))
    d = ImageDraw.Draw(big)
    size = round(half * 6)
    while font(size).getlength(words) > w * 4 * 0.86:
        size -= 2
    d.text((w * 2, h * 2), words, 255, font(size), anchor="mm")
    big = big.rotate(turn, Image.BICUBIC).resize((w, h), Image.LANCZOS)
    old.paste(Image.new("RGB", (w, h), "#" + ink), (0, 0), big)
    im.paste(old, (x0, y0))


def stixx(name, im):
    if name == "barber":
        repaint(im, (475, 334, 556, 378), "STIXX", "24282f", 5, 14)
        repaint(im, (1543, 383, 1645, 443), "NAWF", "24282f", 12, 17)
    if name == "gym":
        repaint(im, (102, 290, 236, 380), "STIXX", "e0b377", 14.5, 23)
        repaint(im, (1561, 316, 1673, 380), "STIXX", "2c2a30", 11, 17)
    if name == "sound":
        repaint(im, (300, 322, 476, 434), "STIXXTONES", "e59a2c", 17, 38)
    return im


def quad(im, points, size):
    """Straighten a sign seen at an angle. Corners run top left, bottom left, bottom right, top right."""
    return im.transform(size, Image.QUAD, [v for p in points for v in p], Image.BICUBIC)


def board(blank, i):
    title, sub, base, ink, serif = BOARDS[i]
    l, t, r, b = board_box(i)
    im = blank.resize((r - l, b - t), Image.LANCZOS)
    a = np.asarray(im).astype(float) / 225
    col = np.array([int(base[k : k + 2], 16) for k in (0, 2, 4)], float)
    out = Image.fromarray(np.clip(a * col * 1.05, 0, 255).astype("uint8"))
    words = Image.new("L", im.size)
    d = ImageDraw.Draw(words)
    for line, y, size, s in [(title, 60, 88, serif), (sub, 133, 34, 0)]:
        while font(size, s).getlength(line) > 900:
            size -= 1
        d.text((512, y), line, 255, font(size, s), anchor="mm")
    # Paint wears with the board under it.
    wear = np.clip((np.asarray(im.convert("L")).astype(float) - 95) / 70, 0, 1)
    words = Image.fromarray((np.asarray(words) * wear).astype("uint8"))
    out.paste(Image.new("RGB", im.size, "#" + ink), (0, 0), words)
    d = ImageDraw.Draw(out)
    d.rectangle((7, 7, 1016, 160), outline="#" + ink, width=3)
    return out


def fronts():
    im = Image.new("RGB", (2048, 4096))
    glow = Image.new("RGB", im.size)
    for i, name in enumerate(NAMES):
        pic = stixx(name, art(name)).resize((1024, 512), Image.LANCZOS)
        im.paste(pic, cell(i))
        spec = FRONTS[name]
        # Shop windows and doors light up after dark. The board only catches a little light.
        light = [(r, 0.85) for r in ([] if spec.get("dark") else spec["glass"] + [spec["door"]])] + [(spec["sign"], 0.3)]
        if name == "martinez":
            light += [((3, 36, 40, 75), 0.5), ((66, 36, 97, 75), 0.5)]
        for (l, t, r, b), k in light:
            box = tuple(round(v) for v in (l * 10.24, t * 5.12, r * 10.24, b * 5.12))
            x, y = cell(i)
            glow.paste(pic.crop(box).point(lambda v: round(v * k)), (x + box[0], y + box[1]))
    l, t, r, b = FRONTS["shutter"]["sign"]
    src = art("shutter")
    blank = src.crop(tuple(round(v) for v in (l * src.width / 100, t * src.height / 100, r * src.width / 100, b * src.height / 100)))
    for i in range(len(BOARDS)):
        pic = board(blank, i)
        im.paste(pic, board_box(i)[:2])
        glow.paste(pic.point(lambda v: round(v * 0.3)), board_box(i)[:2])
    return im, glow.resize((1024, 2048), Image.BOX)


def hexes(size):
    """Hexagon pavers, as in Vesper's park. Repeats in both directions."""
    n = size * 4
    y, x = np.mgrid[0:n, 0:n] / n
    gx, gy = x * 4, y * 4
    best = np.full((n, n), 9.0)
    second = best.copy()
    tone = np.zeros((n, n))
    rng = np.random.default_rng(8)
    shades = rng.uniform(-13, 13, (4, 4))
    for j in range(-1, 6):
        for i in range(-1, 6):
            d = np.hypot(gx - i - 0.5 * (j % 2), (gy - j) * 0.9)
            closer = d < best
            second = np.where(closer, best, np.minimum(second, d))
            tone = np.where(closer, shades[j % 4, i % 4], tone)
            best = np.minimum(best, d)
    gap = np.clip((second - best) / 0.07, 0, 1)[..., None]
    a = (np.array([133, 118, 108]) + tone[..., None] + rng.normal(0, 7, (n, n, 1))) * (0.45 + 0.55 * gap)
    return Image.fromarray(np.clip(a, 0, 255).astype("uint8")).resize((size, size), Image.BOX)


def tiles(size):
    """Worn terracotta squares, laid in a running bond, as in Vesper's plaza. Repeats in both directions."""
    n = size * 4
    y, x = np.mgrid[0:n, 0:n] / n * 6
    row = y.astype(int)
    x = (x + 0.5 * (row % 2)) % 6
    rng = np.random.default_rng(4)
    shade = rng.uniform(0.74, 1.12, (6, 6))[row, x.astype(int)]
    red = rng.uniform(-14, 14, (6, 6))[row, x.astype(int)]
    edge = np.minimum(np.minimum(x % 1, 1 - x % 1), np.minimum(y % 1, 1 - y % 1))
    joint = np.clip(edge / 0.045, 0, 1)
    soft = Image.fromarray(rng.integers(0, 255, (24, 24), "uint8")).resize((n, n), Image.BICUBIC)
    wear = 0.86 + 0.24 * np.asarray(soft).astype(float) / 255
    base = np.stack([172 + red, 100 + red * 0.5, 74 + 0 * red], -1) * (shade * wear)[..., None]
    a = base * joint[..., None] + np.array([98, 78, 66]) * (1 - joint[..., None]) + rng.normal(0, 6, (n, n, 1))
    return Image.fromarray(np.clip(a, 0, 255).astype("uint8")).resize((size, size), Image.BOX)


def places():
    im = Image.new("RGB", PLACE_SIZE)
    stalls = art("stalls")
    half = stalls.width // 2
    for i, name in enumerate(["fruta", "tamales", "ropa", "fiestas"]):
        x, y = i % 2 * half, i // 2 * half
        im.paste(stalls.crop((x + 2, y + 2, x + half - 2, y + half - 2)).resize((512, 512), Image.LANCZOS), PLACES[name][:2])
    for name, source, points in [
        ("park", "park", [(60, 783), (60, 978), (616, 848), (616, 684)]),
        ("garden", "garden", [(372, 722), (370, 844), (781, 906), (783, 768)]),
        ("banner", "market", [(556, 159), (550, 282), (1011, 282), (1011, 159)]),
    ]:
        l, t, r, b = PLACES[name]
        im.paste(quad(art(source), points, (r - l, b - t)), (l, t))
    l, t, r, b = PLACES["tile"]
    im.paste(art("plaza").crop((463, 725, 627, 858)).resize((r - l, b - t), Image.LANCZOS), (l, t))
    glow = Image.new("RGB", im.size)
    for name in ["fruta", "tamales", "ropa", "fiestas"]:
        x, y = PLACES[name][:2]
        box = (x, y + 30, x + 512, y + 335)
        glow.paste(im.crop(box).point(lambda v: round(v * 0.6)), box[:2])
    return im, glow.resize((1024, 512), Image.BOX)


if __name__ == "__main__":
    pics = dict(zip(["vesper_fronts", "vesper_fronts_lit"], fronts())) | dict(zip(["vesper_places", "vesper_places_lit"], places()))
    pics["park_grass"] = art("grass").resize((1024, 1024), Image.LANCZOS)
    pics["park_pavers"] = hexes(512)
    pics["plaza_tiles"] = tiles(512)
    if len(sys.argv) > 1:  # python3 vesper_textures.py <folder>: look before compressing
        for name, im in pics.items():
            im.save(f"{sys.argv[1]}/{name}.png")
        sys.exit()
    with tempfile.TemporaryDirectory() as tmp:
        jobs = []
        for name, im in pics.items():
            raw = Path(tmp) / name
            raw.write_bytes(im.convert("RGBA").tobytes())
            args = [str(raw), str(im.width), str(im.height), str(ASSETS / "tex" / (name + ".ktx2"))]
            jobs.append(subprocess.Popen(["node", str(HERE.parent / "ktx2.mjs"), *args]))
        if any([job.wait() for job in jobs]):
            sys.exit("A picture failed to compress")
