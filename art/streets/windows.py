"""Build the window sheet every building shares: Astra's painted windows, by day and with the lights on.

    python3 art/streets/windows.py [--preview folder]

Astra's pictures are in windows_astra (22 designs, each a day and a night version that line up). Where each one goes on
the sheet, and which designs each kind of building draws from, is in src/strip/windowSheet.json: textures.window uses it
when a building is generated, and src/strip/windows.ts for the models that came with windows of their own.
Only the shop displays and the train's inside are still drawn here.
"""

import json
import random
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SHEET = json.loads((ROOT / "src/strip/windowSheet.json").read_text())
T = 512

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


def carriage():
    """Inside a train: seats, poles and a strip of light."""
    im = Image.new("RGB", (T, T), "#a9a698")
    d = ImageDraw.Draw(im)
    d.rectangle((0, 24, T, 62), fill="#fffbe6")
    for x in range(20, T, 170):
        d.rectangle((x, 100, x + 120, 290), fill="#26323c")
    d.rectangle((0, 350, T, T), fill="#b0612f")
    for x in range(0, T, 64):
        d.line((x, 350, x, T), fill="#7d421e", width=5)
    for x in (150, 360):
        d.line((x, 40, x, T), fill="#dfe3e4", width=9)
    return im


def framed(im):
    d = ImageDraw.Draw(im)
    for x in (0, 254, 499):
        d.rectangle((x, 0, x + 13, T), fill="#161e24")
    for y in (0, 74, 496):
        d.rectangle((0, y, T, y + 15), fill="#161e24")
    return im


def drawn(name):
    """A lit interior, and the same one by day behind a reflection of the sky."""
    i = 7 if name == "carriage" else int(name.split("-")[1])
    rng = random.Random(748 + i)
    room = carriage() if name == "carriage" else shop(rng, i)
    yy, xx = np.mgrid[0:T, 0:T]
    sweep = np.clip(np.sin((xx + yy * 0.55) / T * 3.2 + rng.random() * 6), 0, 1)[..., None] ** 3
    day = np.asarray(room, float) * 0.62 + np.array((62, 80, 96)) * (0.5 + sweep * 0.6)
    night = np.asarray(room, float) * [0.8, 0.68, 0.52]
    return tuple(framed(Image.fromarray(a.clip(0, 255).astype("uint8"))) for a in (day, night))


def painted(name):
    day, night = (Image.open(HERE / "windows_astra" / f"{name}-{when}.jpg").convert("RGB") for when in ("day", "night"))
    if day.width > day.height:  # the buildings Downtown have frames of their own
        w, h = day.size
        box = (round(w * 0.022), round(h * 0.035), round(w * 0.978), round(h * 0.965))
        day, night = day.crop(box), night.crop(box)
    return day, night


def sheet():
    size = SHEET["size"]
    day, light = Image.new("RGB", (size, size)), Image.new("RGB", (size, size))
    for name, (x, y, w, h) in SHEET["tiles"].items():
        pictures = drawn(name) if name == "carriage" or name.startswith("shop") else painted(name)
        a, b = (im.resize((w, h), Image.LANCZOS) for im in pictures)
        a_, b_ = np.asarray(a, float), np.asarray(b, float)
        # Only what the lamps reach glows: not the frame, or a plant standing in front of the light.
        lit = np.clip((b_ - a_).max(2, keepdims=True) / 45, 0.16, 1) if a.size != 0 and pictures[0].width != T else 1
        day.paste(a, (x, y))
        light.paste(Image.fromarray((b_ * lit).astype("uint8")), (x, y))
    return day, light


def main(args):
    day, light = sheet()
    if "--preview" in args:
        out = Path(args[args.index("--preview") + 1])
        out.mkdir(parents=True, exist_ok=True)
        day.save(out / "day.png", compress_level=1)
        light.save(out / "night.png", compress_level=1)
        return
    with tempfile.TemporaryDirectory() as tmp:
        jobs = []
        for im, name in ((day, "civic_windows"), (light, "civic_lights")):
            raw = Path(tmp) / name
            raw.write_bytes(im.convert("RGBA").tobytes())
            out = ROOT / "public/assets/tex" / f"{name}.ktx2"
            jobs.append(subprocess.Popen(["node", HERE / "ktx2.mjs", raw, str(im.width), str(im.height), out]))
        assert all(j.wait() == 0 for j in jobs)


if __name__ == "__main__":
    main(sys.argv[1:])
