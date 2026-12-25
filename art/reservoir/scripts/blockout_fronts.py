"""Stand-in front views for the Westside shops that have no art yet (blockout).

python blockout_fronts.py <buildings.json> <ref dir> <tex dir>
Draws ref/front-<id>.png for every shop below and writes its entry in buildings.json, so
storefront.py builds it like any other: the front picture lies 1:1 on the front wall. When the real
front view arrives, save it over the picture, measure it as README.md says, edit the entry and take
the shop out of SHOPS; its plot, collision and place in the city stay as they are.
"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

SPEC, REF, TEX = sys.argv[1:4]
PPM = 110   # pixels a metre
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
# id: (width, height, depth in metres, brick tint, sign text, small line, sign color, letters, floors)
SHOPS = {
    "mr-phams": (10, 4.6, 11, (236, 214, 190), "MR. PHAM'S CHICKEN", "WINGS · RICE · OPEN LATE", (178, 32, 26), (255, 214, 74), 1),
    "laundromat": (10, 4.4, 11, (196, 206, 214), "LAUNDROMAT", "WASH · DRY · FOLD", (28, 74, 122), (240, 242, 244), 1),
    "corner-flats": (11, 7.6, 11, (206, 120, 96), "STORE FOR LEASE", "FLATS ABOVE", (214, 206, 188), (58, 50, 44), 2),
    "check-cashing": (8.5, 4.3, 11, (226, 206, 150), "CHECKS CASHED", "BILLS · MONEY ORDERS", (30, 96, 58), (250, 226, 90), 1),
    "dollar-store": (10.4, 4.5, 10.6, (206, 190, 170), "DOLLAR & UP", "EVERYTHING FOR THE HOUSE", (222, 160, 30), (40, 30, 26), 1),
    "phone-repair": (9.4, 4.3, 10.6, (170, 160, 164), "WIRELESS & REPAIR", "SCREENS FIXED WHILE YOU WAIT", (36, 36, 44), (110, 214, 226), 1),
}
brick = Image.open(os.path.join(TEX, "brick_albedo.png")).convert("L")
b = brick.resize((264, 264), Image.LANCZOS)
mean = sum(i * n for i, n in enumerate(b.histogram())) / (264 * 264)
data = json.load(open(SPEC))
for k, (bid, (w, h, depth, tint, text, small, sign, ink, floors)) in enumerate(SHOPS.items()):
    W, H = round(w * PPM), round(h * PPM)
    im = Image.new("RGB", (W, H))
    tile = Image.merge("RGB", [b.point(lambda v, c=c: max(0, min(255, int(c * 0.8 * (1 + (v / mean - 1) * 0.7))))) for c in tint])
    for x in range(0, W, 264):
        for y in range(0, H, 264): im.paste(tile, (x, y))
    d = ImageDraw.Draw(im)
    m = lambda v: round(v * PPM)          # metres to pixels
    up = lambda v: H - m(v)               # height above the ground to a row
    d.rectangle((0, up(0.45), W, H), fill=(112, 106, 100))
    d.rectangle((0, 0, W, m(0.2)), fill=(168, 160, 148))
    glass, door = [], None
    def pane(x0, x1, lo, hi, lit):
        r = (m(x0), up(hi), m(x1), up(lo)); glass.append(list(r))
        for i in range(r[1], r[3]):
            t = (i - r[1]) / (r[3] - r[1]); c = (232, 196, 132) if lit else (70, 84, 96)
            d.line((r[0], i, r[2], i), fill=tuple(int(v * (0.95 - 0.45 * t)) for v in c))
        n = max(1, round((x1 - x0) / 1.4))
        for i in range(n + 1):
            x = r[0] + (r[2] - r[0]) * i // n; d.rectangle((x - 4, r[1], x + 4, r[3]), fill=(44, 44, 46))
        d.rectangle(r, outline=(44, 44, 46), width=8)
    dx = w / 2 - 0.55
    for x0, x1 in ((0.6, dx - 0.35), (dx + 1.45, w - 0.6)): pane(x0, x1, 0.6, 2.5, bid != "corner-flats")
    d.rectangle((m(dx), up(2.3), m(dx + 1.1), H), fill=(52, 44, 40)); d.rectangle((m(dx + 0.15), up(2.1), m(dx + 0.95), up(0.5)), fill=(120, 130, 132))
    if floors == 2:
        for i in range(4): x = 1.0 + i * (w - 2) / 4 + 0.4; pane(x, x + 1.2, 4.5, 6.1, i % 3 == 0)
    band = (m(0.5), up(3.75), m(w - 0.5), up(2.8))
    d.rectangle(band, fill=sign, outline=tuple(int(v * 0.6) for v in sign), width=6)
    size = 78
    while ImageFont.truetype(FONT, size).getlength(text) > (band[2] - band[0]) * 0.9: size -= 2
    mid = (band[0] + band[2]) // 2
    d.text((mid, band[1] + 42), text, font=ImageFont.truetype(FONT, min(size, 66)), fill=ink, anchor="mm")
    d.text((mid, band[3] - 17), small, font=ImageFont.truetype(FONT, 21), fill=ink, anchor="mm")
    src = f"front-{bid}.png"
    im.save(os.path.join(REF, src))
    data[bid] = {
        "src": src, "name": "Westside" + "".join(p.title() for p in bid.split("-")), "blockout": True,
        "L": 0, "R": W, "T": 0, "G": H, "ppm": PPM, "depth": depth, "cap": m(0.2),
        # storefront.py wants a rectangle as left, right, top, bottom
        "openings": [{"r": [r[0], r[2], r[1], r[3]], "d": 0.14, "k": "glass"} for r in glass] + [{"r": [m(dx), m(dx + 1.1), up(2.3), H], "d": 0.2, "k": "door"}],
        "panels": [{"r": [band[0], band[2], band[1], band[3]], "out": 0.12}],
        "sills": [[r[0] - 10, r[2] + 10, r[3], r[3] + 16] for r in glass],
        "side": [4, 60, m(0.25), H - 4], "roof": {"ac": [[m(w * 0.55), m(w * 0.55) + 150, 0.4]], "stack": [m(2)]}, "sidedetail": "brick",
    }
json.dump(data, open(SPEC, "w"), indent=1, ensure_ascii=False); open(SPEC, "a").write("\n")
