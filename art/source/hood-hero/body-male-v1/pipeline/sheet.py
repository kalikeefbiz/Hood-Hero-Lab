# Combine render tiles into one labelled contact sheet.  python3 sheet.py out.png cols tile1 tile2 ...
import sys
from PIL import Image, ImageDraw
out, cols, tiles = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
ims = [Image.open(t).convert("RGB") for t in tiles]
w, h = ims[0].size; rows = (len(ims) + cols - 1) // cols
sheet = Image.new("RGB", (w * cols, h * rows), (30, 30, 30))
for i, (im, t) in enumerate(zip(ims, tiles)):
    x, y = (i % cols) * w, (i // cols) * h
    sheet.paste(im, (x, y))
    ImageDraw.Draw(sheet).text((x + 6, y + 6), t.split("/")[-1].replace(".png", ""), fill=(255, 255, 255))
sheet.save(out)
