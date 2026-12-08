"""Assemble a side-by-side review strip: [Reference Front | Blender 3/4 | Blender Street].

python side_by_side.py <ref_img> <q34_img> <street_img> <out_img> <label>
"""
import sys
from PIL import Image, ImageDraw

ref_p, q34_p, st_p, out_p, label = sys.argv[1:6]
H = 480
def fit(p):
    im = Image.open(p).convert("RGB")
    w = round(im.width * H / im.height)
    return im.resize((w, H), Image.LANCZOS)

a, b, c = fit(ref_p), fit(q34_p), fit(st_p)
pad = 12
hdr = 34
W = a.width + b.width + c.width + pad * 4
canvas = Image.new("RGB", (W, H + hdr + pad * 2), (26, 28, 32))
dr = ImageDraw.Draw(canvas)
x = pad
for img, cap in ((a, f"{label} — REFERENCE"), (b, "3/4 RENDER"), (c, "STREET-LEVEL RENDER")):
    dr.text((x + 4, 10), cap, fill=(235, 228, 210))
    canvas.paste(img, (x, hdr + pad))
    x += img.width + pad
canvas.save(out_p, quality=92)
print("WROTE", out_p, canvas.size)
