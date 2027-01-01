"""Draw the 64 windows every building in art/streets shares: what is behind the glass by day, and lit at night.

    python3 art/streets/windows.py [--preview folder]

Rows of the sheet (textures.window): 0 to 15 office glass, 16 to 31 casements, 32 to 47 walk-up sash, 48 to 63 shops.
mesh.py also flips half of them and gives each its own light, so two alike are rarely side by side.
"""

import random
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
T = 512  # drawn at twice the size it ships

WALLS = ["#c9a36b", "#b98d5f", "#a9b08a", "#8fa6a8", "#c58f74", "#d6bd8a", "#9d8fa8", "#b5705a", "#cdb79a"]
CLOTH = ["#a5544a", "#c7ad7d", "#5f7d80", "#8a6a94", "#d3c5a8", "#6f7f52", "#b8793f", "#46607e"]


def shade(col, k):
    r, g, b = (int(col[i : i + 2], 16) for i in (1, 3, 5))
    return tuple(max(0, min(255, round(v * k))) for v in (r, g, b))


def glow(im, x, y, radius, col, strength=1.0):
    yy, xx = np.mgrid[0:T, 0:T]
    k = np.exp(-((xx - x) ** 2 + (yy - y) ** 2) / (2 * radius * radius))[..., None] * strength
    a = np.asarray(im, float)
    return Image.fromarray(np.clip(a + k * np.array(col), 0, 255).astype("uint8"))


def dim(im, k, tint=(1, 1, 1)):
    return Image.fromarray(np.clip(np.asarray(im, float) * k * np.array(tint), 0, 255).astype("uint8"))


def home(rng, kind):
    """A room as it looks with its lights on."""
    wall = rng.choice(WALLS)
    im = Image.new("RGB", (T, T), shade(wall, 0.72))
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, T, 60), fill=shade(wall, 0.95))
    d.line((0, 60, T, 60), fill=shade(wall, 0.5), width=5)
    lamp = None
    if kind == "living":
        for _ in range(rng.randint(1, 3)):
            x, y, w, h = rng.randint(30, 380), rng.randint(95, 190), rng.randint(50, 110), rng.randint(50, 90)
            d.rectangle((x, y, x + w, y + h), fill=shade("#4a3424", 1))
            d.rectangle((x + 8, y + 8, x + w - 8, y + h - 8), fill=shade(rng.choice(CLOTH), 0.9))
        sofa = rng.choice(CLOTH)
        x = rng.randint(-60, 160)
        d.rounded_rectangle((x, 350, x + 330, 560), 34, fill=shade(sofa, 0.62))
        d.rounded_rectangle((x + 22, 372, x + 158, 470), 20, fill=shade(sofa, 0.8))
        d.rounded_rectangle((x + 172, 372, x + 308, 470), 20, fill=shade(sofa, 0.76))
        lx = (x + 395) % T
        d.line((lx, 250, lx, 520), fill="#3a2a1c", width=9)
        d.polygon([(lx - 30, 190), (lx + 30, 190), (lx + 55, 270), (lx - 55, 270)], fill="#ffe7ad")
        lamp = (lx, 235)
    elif kind == "kitchen":
        cab = rng.choice(["#e0cfa8", "#7d5636", "#8aa39a"])
        for x in range(0, T, 128):
            d.rectangle((x + 4, 95, x + 124, 225), fill=shade(cab, 0.85), outline=shade(cab, 0.5), width=4)
            d.rectangle((x + 108, 190, x + 114, 212), fill="#2a221a")
        d.rectangle((0, 380, T, 400), fill="#e5d8bd")
        d.rectangle((0, 400, T, T), fill=shade(cab, 0.6))
        for _ in range(7):
            x, h = rng.randint(10, 480), rng.randint(28, 78)
            d.rounded_rectangle((x, 380 - h, x + rng.randint(18, 42), 380), 6, fill=rng.choice(CLOTH))
        d.line((256, 0, 256, 60), fill="#2a221a", width=5)
        d.polygon([(226, 60), (286, 60), (316, 100), (196, 100)], fill="#fff1c4")
        lamp = (256, 100)
    elif kind == "books":
        d.rectangle((40, 85, 400, T), fill="#4b3220")
        for y in range(95, 500, 84):
            x = 54
            while x < 380:
                w = rng.randint(9, 24)
                if rng.random() > 0.12:
                    d.rectangle((x, y + rng.randint(0, 24), x + w, y + 74), fill=shade(rng.choice(CLOTH), rng.uniform(0.6, 1.1)))
                x += w + 2
        d.polygon([(425, 200), (475, 200), (500, 265), (400, 265)], fill="#ffe7ad")
        d.line((450, 265, 450, 520), fill="#2d2118", width=8)
        lamp = (450, 235)
    elif kind in ("tv", "strip"):
        im = dim(im, 0.3 if kind == "tv" else 0.5)
        d = ImageDraw.Draw(im)
        hue = (70, 120, 235) if kind == "tv" else rng.choice([(215, 50, 205), (120, 60, 240), (240, 50, 90), (40, 190, 220)])
        if kind == "tv":
            x = rng.randint(40, 220)
            d.rectangle((x, 245, x + 230, 385), fill="#12151c")
            for k in range(6):
                d.rectangle((x + 9 + k * 35, 255, x + 44 + k * 35, 375), fill=rng.choice(["#9cc8ff", "#5f8fe0", "#d8ecff", "#3c62b8", "#e8b38c"]))
            return glow(im, x + 115, 315, 180, hue, 0.62)
        d.rectangle((0, 52, T, 64), fill=tuple(min(255, c + 60) for c in hue))
        d.rounded_rectangle((70, 350, 440, 560), 30, fill="#2b2430")
        return glow(glow(im, 256, 58, 150, hue, 0.75), 60, 200, 200, hue, 0.3)
    elif kind == "hall":
        d.rectangle((170, 130, 350, T), fill=shade("#6b4630", 1))
        d.rectangle((186, 146, 334, T), fill=shade("#8a5c3e", 1))
        d.ellipse((316, 330, 330, 344), fill="#e9c77a")
        d.ellipse((226, 24, 286, 64), fill="#fff3cf")
        lamp = (256, 50)
    im = dim(im, 0.8)
    return glow(im, *lamp, 120, (150, 105, 48), 0.75) if lamp else im


def office(rng):
    im = Image.new("RGB", (T, T), "#8f9690")
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, T, 150), fill="#a6aaa2")
    for row, (y, h) in enumerate([(14, 26), (66, 18), (106, 12)]):
        step = 190 - row * 42
        for x in range(rng.randint(-120, 0), T, step):
            on = rng.random() > 0.2
            d.rectangle((x, y, x + step * 0.62, y + h), fill="#fffbe6" if on else "#7e827c")
    for x in range(rng.randint(-90, 0), T, 150):
        d.rectangle((x, 300, x + 138, T), fill=rng.choice(["#55636b", "#6a6458", "#4c5a55"]))
        if rng.random() > 0.3:
            d.rectangle((x + 30, 250, x + 104, 300), fill="#1c2228")
            d.rectangle((x + 35, 255, x + 99, 295), fill=rng.choice(["#9fd0e8", "#d9e6ec", "#3b5566"]))
    for _ in range(3):
        x = rng.randint(0, 460)
        d.rectangle((x, 180, x + 46, 246), fill=rng.choice(["#d8d2c0", "#a5544a", "#46607e"]))
    return im


def shop(rng, i):
    im = Image.new("RGB", (T, T), shade(rng.choice(WALLS), 0.62))
    d = ImageDraw.Draw(im)
    goods = ["#af6335", "#d4914c", "#5b4334", "#577377", "#e0cfa6", "#903c2b", "#4f7f58", "#c9b23f", "#d7dde0"]
    d.rectangle((0, 30, T, 46), fill="#fff6d0")
    kind = i % 4
    if kind == 3:  # clothes on rails
        for y in (150, 320):
            d.line((20, y - 50, 492, y - 50), fill="#22262a", width=7)
            x = 28
            while x < 450:
                w = rng.randint(24, 46)
                d.polygon([(x + w / 2, y - 48), (x + w, y - 26), (x + w - 4, y + 78), (x + 4, y + 78), (x, y - 26)], fill=shade(rng.choice(CLOTH), 1.05))
                x += w - 4
    else:
        for y in range(135, 400, 88):
            x = 14
            while x < 486:
                w, h = rng.randint(12, 40), rng.randint(26, 68)
                col = rng.choice(goods)
                box = (x, y - h, x + w, y)
                if kind == 1:
                    d.ellipse((x, y - w, x + w, y), fill=col)
                elif kind == 2:
                    d.rounded_rectangle(box, 7, fill=col)
                    d.rectangle((x + w * 0.35, y - h - 10, x + w * 0.65, y - h), fill=shade(col, 0.7))
                else:
                    d.rectangle(box, fill=col)
                    d.rectangle((x, y - h * 0.6, x + w, y - h * 0.35), fill=rng.choice(goods))
                x += w + rng.randint(2, 7)
            d.rectangle((8, y, 504, y + 9), fill="#2a2f33")
    d.rectangle((0, 408, T, T), fill="#2b3135")
    return glow(im, 256, 40, 190, (120, 92, 48), 0.6)


def dress(rng, im, kind, lit):
    """Hang something in the window. Cloth in front of a lit room glows with it."""
    d = ImageDraw.Draw(im)
    col = rng.choice(CLOTH)
    k = 1.0 if lit else 0.8
    def drape(a, b, top=0, bottom=T):
        for x in range(a, b, 4):
            fold = 0.78 + 0.22 * np.sin((x - a) / 9 + a)
            d.rectangle((x, top, x + 4, bottom), fill=shade(col, k * fold))
    if kind == "curtains":
        w = rng.randint(70, 150)
        drape(0, w)
        drape(T - w, T)
    elif kind == "one side":
        drape(0, rng.randint(190, 290))
    elif kind == "drawn":
        drape(0, 250)
        drape(256, T)
        d.line((253, 0, 253, T), fill=shade(col, 0.3), width=6)
    elif kind == "sheer":
        veil = Image.new("RGB", (T, T), shade("#e8dcc0", k))
        im.paste(Image.blend(im, veil, 0.55))
        for x in range(0, T, 22):
            ImageDraw.Draw(im).line((x, 0, x + 3, T), fill=shade("#cbbd9c", k), width=3)
    elif kind == "blinds":
        low = rng.choice([190, 300, 430, T])
        for y in range(0, low, 15):
            if rng.random() > 0.04:
                sag = rng.choice([0, 0, 0, 0, 0, 7])
                d.polygon([(0, y), (T, y + sag), (T, y + sag + 10), (0, y + 10)], fill=shade("#d8ccb0", k * (0.9 + 0.1 * (y // 15 % 2))))
        for x in (110, 400):
            d.line((x, 0, x, low), fill="#7c715c", width=2)
    elif kind == "shade":
        low = rng.choice([130, 220, 330, 400])
        d.rectangle((0, 0, T, low), fill=shade(rng.choice(["#dcc79a", "#cdbb94", "#b9a67e"]), k))
        d.rectangle((0, low - 10, T, low), fill=shade("#8a7650", k))
        d.ellipse((248, low + 8, 264, low + 24), outline="#5c4c30", width=3)
    elif kind == "sheet":  # a bed sheet pinned up
        a = rng.randint(0, 60)
        d.polygon([(0, 0), (T, 0), (T, 380 + a), (300, 420 - a), (0, 360)], fill=shade(col, k * 0.95))
        for x in range(40, T, 74):
            d.line((x, 0, x + 12, 350), fill=shade(col, k * 0.75), width=9)
    if kind in ("plants", "curtains", "none") and rng.random() > 0.3:
        x = rng.randint(70, 360)
        for _ in range(rng.randint(1, 3)):
            d.polygon([(x, 446), (x + 48, 446), (x + 40, 500), (x + 8, 500)], fill="#9a5233")
            for _ in range(26):
                u, v = x + 24 + rng.gauss(0, 24), 408 + rng.gauss(0, 24)
                d.ellipse((u - 11, v - 7, u + 11, v + 7), fill=rng.choice(["#3f6a35", "#557f3e", "#2f5230"]))
            x += 72
    elif kind == "cat":
        x = rng.randint(120, 330)
        d.ellipse((x, 418, x + 84, 512), fill="#17130f")
        d.ellipse((x + 54, 376, x + 104, 426), fill="#17130f")
        d.polygon([(x + 57, 392), (x + 62, 358), (x + 78, 380)], fill="#17130f")
        d.polygon([(x + 82, 380), (x + 97, 358), (x + 101, 392)], fill="#17130f")


def frame(im, style, col, edge=True):
    d = ImageDraw.Draw(im)
    for x in [0, 254, 500] if style != 2 else [0, 498]:
        d.rectangle((x, 0, x + 13, T), fill=col)
        if edge:
            d.line((x + 13, 0, x + 13, T), fill="#697077", width=3)
    for y in [0, [76, 164, 252, 74][style], 496]:
        d.rectangle((0, y, T, y + 15), fill=col)
        if edge:
            d.line((0, y + 15, T, y + 15), fill="#6a6d69", width=3)


ROOMS = ["living", "kitchen", "books", "tv", "living", "strip", "hall", "kitchen"]
DRESSING = ["curtains", "blinds", "plants", "shade", "one side", "none", "sheer", "drawn", "cat", "blinds", "sheet"]


def sheet():
    day, night = Image.new("RGB", (T * 8, T * 8)), Image.new("RGB", (T * 8, T * 8))
    yy, xx = np.mgrid[0:T, 0:T]
    for i in range(64):
        rng = random.Random(700 + i)
        style = i // 16
        lit = style == 3 or i % 7 in (0, 2, 5)
        if style == 3:
            room = shop(rng, i)
        elif style == 0:
            room = office(rng)
            dress(rng, room, rng.choice(["none", "none", "blinds"]), lit)
        else:
            room = home(rng, ROOMS[(i * 3 + i // 8) % 8])
            dress(rng, room, DRESSING[(i * 5 + style) % 11], lit)
        # By day the glass mostly shows the sky, sweeping across it, and a little of the room.
        sweep = np.clip(np.sin((xx + yy * 0.55) / T * 3.2 + rng.random() * 6), 0, 1)[..., None] ** 3
        fall = (0.62 + 0.38 * yy / T)[..., None]
        sky = np.array(rng.choice([(70, 92, 110), (58, 78, 96), (52, 66, 78), (80, 94, 104)])) * fall
        inside = 0.62 if style == 3 else 0.4
        glass = Image.fromarray(np.clip(np.asarray(room, float) * inside + sky * (0.5 + sweep * 0.6), 0, 255).astype("uint8"))
        light = room if lit else Image.new("RGB", (T, T))
        # Warm bulbs, and the corners of a room fall off.
        fade = (1 - 0.35 * (((xx - 256) / 256.0) ** 2 + ((yy - 200) / 300.0) ** 2) / 2)[..., None]
        light = Image.fromarray((np.asarray(light, float) * fade * [0.8, 0.68, 0.52]).clip(0, 255).astype("uint8")) if style else dim(light, 0.62)
        trim = "#161e24" if style != 2 else rng.choice(["#161e24", "#161e24", "#d8d0bd", "#4a3022", "#2f4038"])
        frame(glass, style, trim)
        frame(light, style, "#000000", False)
        at = (i % 8 * T, i // 8 * T)
        day.paste(glass, at)
        night.paste(light.filter(ImageFilter.GaussianBlur(1)), at)
    small = (2048, 2048)
    return day.resize(small, Image.LANCZOS), night.resize(small, Image.LANCZOS)


def main(args):
    day, night = sheet()
    if "--preview" in args:
        out = Path(args[args.index("--preview") + 1])
        out.mkdir(parents=True, exist_ok=True)
        day.save(out / "day.png", compress_level=1)
        night.save(out / "night.png", compress_level=1)
        return
    with tempfile.TemporaryDirectory() as tmp:
        jobs = []
        for im, name in ((day, "civic_windows"), (night.resize((1024, 1024), Image.LANCZOS), "civic_lights")):
            raw = Path(tmp) / name
            raw.write_bytes(im.convert("RGBA").tobytes())
            out = ROOT / "public/assets/tex" / f"{name}.ktx2"
            jobs.append(subprocess.Popen(["node", ROOT / "art/streets/ktx2.mjs", raw, str(im.width), str(im.height), out]))
        assert all(j.wait() == 0 for j in jobs)


if __name__ == "__main__":
    main(sys.argv[1:])
