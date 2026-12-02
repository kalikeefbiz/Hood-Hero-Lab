"""Southside-only textures (python textures.py /tmp/lj/tex): iron fence (alpha) and engraved sign panels."""
import sys, os, random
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
