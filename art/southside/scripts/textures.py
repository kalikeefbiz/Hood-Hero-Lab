"""Southside-only textures (python textures.py /tmp/lj/tex): iron fence (alpha) and engraved sign panels."""
import sys, os, random, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter
OUT = sys.argv[1]
def font(sz):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"):
        if os.path.exists(p): return ImageFont.truetype(p, sz)
    return ImageFont.load_default()
# wrought iron fence: 2 m wide x 1.5 m tall tile, pickets with spear tips, two rails
W, H = 512, 384
im = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
c = (28, 28, 30, 255)
for i in range(16):
    x = 8 + i * 32
    d.rectangle([x, 26, x + 5, H], fill=c)
    d.polygon([(x - 4, 28), (x + 2.5, 8), (x + 9, 28)], fill=c)
for y in (52, H - 40): d.rectangle([0, y, W, y + 8], fill=c)
im.save(os.path.join(OUT, "iron_fence.png"))
# engraved limestone sign panels, one per row of a 1024x512 atlas
rows = ["SOUTHSIDE COMMUNITY CENTER", "SOUTHSIDE COMMUNITY CHURCH", "SOUTHSIDE TOWERS", "501 MERCY ST"]
A = Image.new("RGB", (1024, 512), (196, 184, 162)); d = ImageDraw.Draw(A)
random.seed(4)
for _ in range(9000):
    x, y = random.randrange(1024), random.randrange(512); v = random.randint(-14, 10)
    d.point((x, y), fill=(196 + v, 184 + v, 162 + v))
A = A.filter(ImageFilter.GaussianBlur(0.8)); d = ImageDraw.Draw(A)
for i, t in enumerate(rows):
    y0 = i * 128
    d.rectangle([6, y0 + 6, 1017, y0 + 121], outline=(150, 138, 118), width=4)
    f = font(64 if len(t) < 20 else 54)
    while d.textlength(t, font=f) > 960: f = font(f.size - 2)
    w = d.textlength(t, font=f)
    x = (1024 - w) / 2; y = y0 + 64 - f.size * 0.62
    d.text((x + 2, y + 3), t, font=f, fill=(222, 212, 192))   # lit lower edge of the cut
    d.text((x, y), t, font=f, fill=(78, 68, 56))
A.save(os.path.join(OUT, "south_signs_atlas.png"))
print("ok")
# --- stage 2: painted shop signs (rows of a 1024x512 atlas) and Back Street graffiti decals
def painted(rows, out):
    A = Image.new("RGB", (1024, 512), (0, 0, 0)); d = ImageDraw.Draw(A)
    for i, (t, sub, bg, fg, *sc) in enumerate(rows):
        y0 = i * 128
        d.rectangle([0, y0, 1023, y0 + 127], fill=bg)
        for _ in range(2500):
            x, y = random.randrange(1024), y0 + random.randrange(128); v = random.randint(-26, 6)
            c = A.getpixel((x, y)); d.point((x, y), fill=tuple(max(0, min(255, k + v)) for k in c))
        d.rectangle([4, y0 + 4, 1019, y0 + 123], outline=(40, 30, 24), width=6)
        f = font(76 if sub else 84)
        while d.textlength(t, font=f) > 960: f = font(f.size - 2)
        d.text(((1024 - d.textlength(t, font=f)) / 2, y0 + (12 if sub else 20)), t, font=f, fill=fg)
        if sub:
            g = font(28); d.text(((1024 - d.textlength(sub, font=g)) / 2, y0 + 90), sub, font=g, fill=sc[0] if sc else (40, 30, 24))
    A.filter(ImageFilter.GaussianBlur(0.6)).save(os.path.join(OUT, out))
painted([("SOUTHSIDE FOOD MART", "GROCERIES · SNACKS · COLD DRINKS · EBT", (214, 180, 96), (168, 36, 30)),
         ("BACK STREET LIQUOR", "COLD BEER · WINE · LOTTO · EBT", (226, 210, 170), (176, 30, 28)),
         ("SOUTHSIDE AUTO REPAIR", "TUNE-UPS · BRAKES · OIL · TIRES", (220, 214, 198), (34, 32, 30)),
         ("SOUTHSIDE GYM", "BOXING · FITNESS · SINCE 1979", (30, 30, 32), (214, 170, 70), (230, 226, 216))], "south_shops_atlas.png")
# graffiti decals (alpha): row 0 big BACK STREET piece with crown, row 1 BS crown tag, row 2 SOUTHSIDE MADE
G = Image.new("RGBA", (1024, 768), (0, 0, 0, 0)); d = ImageDraw.Draw(G)
red, dark, white = (196, 28, 32, 255), (40, 8, 10, 255), (236, 230, 220, 255)
def piece(text, box, sz, fill, stroke):
    f = font(sz)
    while d.textlength(text, font=f) > box[2] - box[0] - 30: f = font(f.size - 4)
    x = box[0] + (box[2] - box[0] - d.textlength(text, font=f)) / 2; y = box[1] + (box[3] - box[1] - f.size) / 2 - 6
    for dx in range(-7, 8, 2):
        for dy in range(-7, 8, 2): d.text((x + dx, y + dy), text, font=f, fill=stroke)
    d.text((x, y), text, font=f, fill=fill)
def crown(cx, cy, s, c):
    d.polygon([(cx - s, cy + s * 0.5), (cx - s, cy - s * 0.4), (cx - s * 0.5, cy), (cx, cy - s * 0.7), (cx + s * 0.5, cy), (cx + s, cy - s * 0.4), (cx + s, cy + s * 0.5)], fill=c)
piece("BACK STREET", (0, 40, 1024, 256), 170, red, dark); crown(512, 46, 34, red)
crown(512, 330, 60, red); piece("BS", (312, 340, 712, 512), 150, red, dark)
piece("SOUTHSIDE MADE", (0, 540, 1024, 768), 120, white, (20, 20, 22, 255))
G.save(os.path.join(OUT, "south_graffiti.png"))
print("stage2 ok")
# leaf canopy card (alpha): clustered leaves inside a rough crown, transparent elsewhere
L = Image.new("RGBA", (512, 512), (0, 0, 0, 0)); d = ImageDraw.Draw(L); random.seed(11)
for _ in range(5200):
    a = random.uniform(0, 6.283); rr = 235 * random.random() ** 0.6
    x = 256 + math.cos(a) * rr; y = 250 + math.sin(a) * rr * 0.88
    if y > 470: continue
    g = random.randint(70, 140); c = (int(g * 0.45), g, int(g * 0.3), 255)
    s = random.uniform(5, 11); d.ellipse([x - s, y - s * 0.6, x + s, y + s * 0.6], fill=c)
L.save(os.path.join(OUT, "south_leaves.png"))
print("leaves ok")
