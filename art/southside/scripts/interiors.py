"""Storefront interiors seen through the glass (python interiors.py -- <id> <out dir>).

ids: gym, food-mart, liquor. Builds a small 3D room in Blender, renders it with Cycles from the
sidewalk, square-on to the shop front, and writes south_<id>_window.png (+ _emissive.png for
night). The shop's script maps the render across its front windows by wall position, so both
windows look into the same room (the painted-window approach of Lil Jay's, owner note
2026-12-02: businesses the player doesn't enter read as real places from the street).
FRONT gives each shop's front width and the band of wall (v0..v1) the render covers.
"""
import sys, math, random
sys.path.insert(0, "/tmp/lj")
import bpy
from lib3d import Builder, material, srgb, reset

a = sys.argv[sys.argv.index("--") + 1:]
SID, OUT = a[0], a[1]
FRONT = {"gym": (14.0, 0.6, 3.2), "food-mart": (13.0, 0.4, 2.9), "liquor": (10.4, 0.3, 2.8)}
W, V0, V1 = FRONT[SID]
reset(); random.seed(5)
# printed posters (2 x 3 sheet): fight night, golden gloves, membership, EBT, cold beer, lotto
from PIL import Image, ImageDraw, ImageFont
def _font(sz):
    try: return ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", sz)
    except OSError: return ImageFont.load_default()
PS = Image.new("RGB", (512, 768), (0, 0, 0)); pd = ImageDraw.Draw(PS)
SHEET = [("FIGHT", "NIGHT", "SAT 8PM", (196, 30, 28), (250, 220, 90)), ("GOLDEN", "GLOVES", "SOUTHSIDE", (230, 180, 40), (30, 30, 30)),
         ("BOXING", "CLASSES", "KIDS + ADULTS", (30, 30, 32), (230, 230, 220)), ("EBT", "ACCEPTED", "WIC", (30, 90, 170), (250, 250, 250)),
         ("COLD", "BEER", "ICE 2/$5", (200, 30, 30), (250, 250, 250)), ("LOTTO", "PLAY HERE", "MEGA", (40, 140, 60), (250, 230, 80))]
for i, (t1, t2, t3, bg, fg) in enumerate(SHEET):
    x0p, y0p = (i % 2) * 256, (i // 2) * 256
    pd.rectangle([x0p + 6, y0p + 6, x0p + 250, y0p + 250], fill=bg)
    for j, (t, sz) in enumerate(((t1, 54), (t2, 44), (t3, 26))):
        f = _font(sz)
        while pd.textlength(t, font=f) > 220: f = _font(f.size - 2)
        pd.text((x0p + 128 - pd.textlength(t, font=f) / 2, y0p + 30 + j * 70), t, font=f, fill=fg)
PS.save("/tmp/lj/tex/south_posters.png")
def pq(i):  # uv rectangle of poster i on the sheet
    u0, v1 = (i % 2) * 0.5, 1 - (i // 2) / 3; return [(u0, v1 - 1 / 3), (u0 + 0.5, v1 - 1 / 3), (u0 + 0.5, v1), (u0, v1)]
def emit(name, hexc, s): return material(name, color=srgb(hexc), emit_color=srgb(hexc), emit_strength=s)
M = {
    "floor": material("I_Floor", "concrete_albedo.png", rough=0.6, tint=srgb("8d8a86")),
    "wall": material("I_Brick", "south_brick_albedo.png", rough=0.9, tint=srgb("d8c8c0")),
    "paint": material("I_Paint", color=srgb("c9c2b2"), rough=0.8),
    "ceil": material("I_Ceil", color=srgb("8c8a86"), rough=0.9),
    "tube": emit("I_Tube", "fff6e8", 18.0),
    "canvas": material("I_Canvas", color=srgb("1f4f8f"), rough=0.8),
    "apron": material("I_Apron", color=srgb("1a1a1c"), rough=0.7),
    "red": material("I_Red", color=srgb("b0201c"), rough=0.5),
    "white": material("I_White", color=srgb("e8e4dc"), rough=0.5),
    "blue": material("I_Blue", color=srgb("1d3f9a"), rough=0.5),
    "black": material("I_Black", color=srgb("151515"), rough=0.5),
    "leather": material("I_Leather", color=srgb("5a1612"), rough=0.45),
    "chain": material("I_Chain", color=srgb("6a6a6a"), rough=0.3, metal=1.0),
    "mirror": material("I_Mirror", color=srgb("b8c0c4"), rough=0.2, metal=0.7),
    "wood": material("I_Wood", color=srgb("7a5a3c"), rough=0.7),
    "shelf": material("I_Shelf", color=srgb("d8d8d4"), rough=0.6, metal=0.3),
    "glass": material("I_Glass", color=srgb("dfe8ee"), rough=0.05),
    "poster": material("I_Posters", "south_posters.png", rough=0.6),
    "cooler": emit("I_CoolerLight", "dfeefa", 1.1),
}
COLORS = ["c8302a", "e8b030", "2a6ac8", "3a9a4a", "e86a20", "f0e8d0", "7a2a8a", "20a0b0", "d84070", "f4d040"]
for i, c in enumerate(COLORS): M[f"g{i}"] = material(f"I_Goods{i}", color=srgb(c), rough=0.5)
for i, c in enumerate(["3a1a0c", "6a3a10", "1a3a1a", "c8b070", "8a1a1a", "202a3a"]):
    M[f"b{i}"] = material(f"I_Bottle{i}", color=srgb(c), rough=0.1)
M["glass"].node_tree.nodes["Principled BSDF"].inputs["Transmission Weight"].default_value = 1.0
B = Builder(M); B.use("Interior")
def poster(x, y, z, w, h, i):
    B.quad((x - w / 2, y, z), (x + w / 2, y, z), (x + w / 2, y, z + h), (x - w / 2, y, z + h), "poster", uvs=pq(i))
D, H = 9.0, 4.4                              # room depth and height; front glass at y=0
x0, x1 = -W / 2, W / 2
B.quad((x0, 0, 0), (x1, 0, 0), (x1, D, 0), (x0, D, 0), "floor", (3, 3))
B.quad((x0, D, H), (x1, D, H), (x1, 0, H), (x0, 0, H), "ceil")
B.quad((x0, D, 0), (x1, D, 0), (x1, D, H), (x0, D, H), "wall" if SID == "gym" else "paint", (2.4, 2.4))
B.quad((x0, 0, 0), (x0, D, 0), (x0, D, H), (x0, 0, H), "wall", (2.4, 2.4))
B.quad((x1, D, 0), (x1, 0, 0), (x1, 0, H), (x1, D, H), "wall", (2.4, 2.4))
for k in range(3):                           # fluorescent tubes
    y = 1.6 + k * 2.6
    for xx in (-W / 4, W / 4):
        B.box(xx - 1.2, xx + 1.2, y - 0.08, y + 0.08, H - 0.12, H - 0.04, "tube")

if SID == "gym":
    # boxing ring left of centre: platform, apron, corner posts, three ropes (red/white/blue)
    cx, cy, S, P = -2.4, 4.6, 5.4, 1.0
    B.box(cx - S / 2, cx + S / 2, cy - S / 2, cy + S / 2, 0, P, "apron")
    B.box(cx - S / 2 + 0.05, cx + S / 2 - 0.05, cy - S / 2 + 0.05, cy + S / 2 - 0.05, P, P + 0.02, "canvas")
    corners = [(cx - S / 2 + 0.15, cy - S / 2 + 0.15), (cx + S / 2 - 0.15, cy - S / 2 + 0.15), (cx + S / 2 - 0.15, cy + S / 2 - 0.15), (cx - S / 2 + 0.15, cy + S / 2 - 0.15)]
    for i, (px, py) in enumerate(corners):
        B.cyl((px, py, P), (px, py, P + 1.5), 0.07, "red" if i % 2 == 0 else "blue", 10)
        B.box(px - 0.12, px + 0.12, py - 0.12, py + 0.12, P + 0.3, P + 1.4, "red" if i % 2 == 0 else "blue")
    for k, m in enumerate(("red", "white", "blue")):
        z = P + 0.45 + k * 0.4
        for i in range(4):
            a, b = corners[i], corners[(i + 1) % 4]
            B.cyl((a[0], a[1], z), (b[0], b[1], z), 0.03, m, 6)
    # steps up to the ring, a stool in the corner
    B.box(cx + S / 2, cx + S / 2 + 0.6, cy - 1.0, cy - 0.2, 0, 0.5, "black")
    B.cyl((corners[0][0] + 0.5, corners[0][1] + 0.5, P), (corners[0][0] + 0.5, corners[0][1] + 0.5, P + 0.6), 0.2, "black", 10)
    # heavy bags on chains (right half), one teardrop, speed bag platform on the right wall
    for i, (bx, by) in enumerate(((2.2, 2.6), (3.8, 3.4), (5.2, 2.4), (2.8, 5.8), (4.6, 6.4))):
        top = 2.95
        B.cyl((bx, by, top), (bx, by, H), 0.015, "chain", 4, caps=False)
        B.cyl((bx, by, top - 1.15), (bx, by, top), 0.19, "leather" if i % 2 == 0 else "black", 12)
        B.cyl((bx, by, top - 1.25), (bx, by, top - 1.15), 0.15, "leather" if i % 2 == 0 else "black", 12, r1=0.19)
    B.box(x1 - 0.5, x1, 7.0, 8.0, 1.9, 2.0, "wood")
    B.cyl((x1 - 0.3, 7.5, 1.55), (x1 - 0.3, 7.5, 1.9), 0.11, "red", 10)
    # mirror strip and fight posters on the back wall, a gloves rack, a clock
    B.quad((0.6, D - 0.02, 0.3), (x1 - 0.6, D - 0.02, 0.3), (x1 - 0.6, D - 0.02, 2.4), (0.6, D - 0.02, 2.4), "mirror")
    for px, i in ((-6.2, 0), (-5.2, 1), (-0.6, 0), (0.4, 2)):
        poster(px, D - 0.03, 2.7, 0.85, 0.85, i)
    for k in range(6):
        gx = -6.4 + k * 0.32
        B.box(gx - 0.12, gx + 0.12, D - 0.3, D - 0.05, 1.3, 1.55, "red" if k % 2 == 0 else "blue")
    B.box(-6.6, -4.6, D - 0.35, D - 0.05, 1.25, 1.3, "wood")
    B.box(x0 + 0.1, x0 + 0.5, 1.5, 3.5, 0, 0.45, "wood")   # bench on the left wall
elif SID == "food-mart":
    # aisles of colourful goods running back from the window, a cooler wall at the back, counter right
    for ai, ax in enumerate((-4.2, -1.6, 1.0)):
        B.box(ax - 0.5, ax + 0.5, 1.6, 7.0, 0, 0.15, "shelf")
        for lvl in range(4):
            z = 0.2 + lvl * 0.45
            B.box(ax - 0.5, ax + 0.5, 1.6, 7.0, z, z + 0.03, "shelf")
            y = 1.7
            while y < 6.9:
                w = random.uniform(0.12, 0.3); h = random.uniform(0.18, 0.38)
                g = f"g{random.randrange(len(COLORS))}"
                B.box(ax - 0.48, ax - 0.2, y, y + w, z + 0.03, z + 0.03 + h, g)     # facing left
                B.box(ax + 0.2, ax + 0.48, y, y + w, z + 0.03, z + 0.03 + h, f"g{random.randrange(len(COLORS))}")
                y += w + 0.03
        B.box(ax - 0.5, ax + 0.5, 1.5, 1.6, 0, 2.0, "shelf")
        B.box(ax - 0.45, ax + 0.45, 1.45, 1.5, 2.05, 2.35, "red")
    for k in range(6):                       # coolers along the back wall
        cx = -5.6 + k * 1.6
        B.box(cx - 0.75, cx + 0.75, D - 0.9, D, 0, 2.2, "shelf")
        B.quad((cx - 0.68, D - 0.92, 0.15), (cx + 0.68, D - 0.92, 0.15), (cx + 0.68, D - 0.92, 2.1), (cx - 0.68, D - 0.92, 2.1), "cooler")
        for lvl in range(4):
            for j in range(7):
                gx = cx - 0.6 + j * 0.18
                B.cyl((gx, D - 0.6, 0.25 + lvl * 0.48), (gx, D - 0.6, 0.5 + lvl * 0.48), 0.05, f"g{(j + lvl + k) % len(COLORS)}", 6)
    B.box(3.0, 6.2, 1.2, 2.0, 0, 1.0, "wood"); B.box(3.0, 6.2, 1.2, 2.0, 1.0, 1.05, "shelf")
    B.box(4.8, 5.3, 1.4, 1.8, 1.05, 1.4, "black")
    for k in range(5):                       # cigarettes/lotto wall behind the counter
        for j in range(8):
            B.box(3.2 + j * 0.36, 3.5 + j * 0.36, 3.2, 3.35, 1.3 + k * 0.28, 1.5 + k * 0.28, f"g{(j * 3 + k) % len(COLORS)}")
    B.quad((3.0, 1.19, 1.05), (6.2, 1.19, 1.05), (6.2, 1.19, 2.4), (3.0, 1.19, 2.4), "glass")
    for px, i in ((-5.6, 3), (-0.3, 5)):
        poster(px, 0.15, 1.95, 0.7, 0.7, i)
elif SID == "liquor":
    # bottle shelves floor to ceiling, a plexiglass counter in front, beer coolers on the left
    for k, (sx, sy) in enumerate(((-2.8, D - 0.5), (0.2, D - 0.5), (3.2, D - 0.5))):
        B.box(sx - 1.4, sx + 1.4, sy - 0.35, sy + 0.4, 0, 3.0, "wood")
        for lvl in range(6):
            z = 0.3 + lvl * 0.45
            B.box(sx - 1.35, sx + 1.35, sy - 0.4, sy - 0.33, z, z + 0.03, "shelf")
            for j in range(14):
                bx = sx - 1.25 + j * 0.19
                h = random.uniform(0.25, 0.36)
                B.cyl((bx, sy - 0.45, z + 0.03), (bx, sy - 0.45, z + 0.03 + h), 0.045, f"b{random.randrange(6)}", 6)
                B.cyl((bx, sy - 0.45, z + 0.03 + h), (bx, sy - 0.45, z + 0.12 + h), 0.016, "black", 5)
    for k in range(3):
        cx = x0 + 0.6
        B.box(x0, x0 + 0.9, 1.2 + k * 1.6, 2.7 + k * 1.6, 2.1, 2.3, "shelf"); B.box(x0, x0 + 0.9, 1.2 + k * 1.6, 2.7 + k * 1.6, 0, 0.2, "shelf")
        B.quad((x0 + 0.05, 2.65 + k * 1.6, 0.2), (x0 + 0.05, 1.25 + k * 1.6, 0.2), (x0 + 0.05, 1.25 + k * 1.6, 2.1), (x0 + 0.05, 2.65 + k * 1.6, 2.1), "cooler")
        for lvl in range(4):
            for j in range(6):
                B.cyl((x0 + 0.5, 1.4 + k * 1.6 + j * 0.22, 0.3 + lvl * 0.45), (x0 + 0.5, 1.4 + k * 1.6 + j * 0.22, 0.6 + lvl * 0.45), 0.06, f"g{(j + lvl + k) % len(COLORS)}", 6)
    B.box(-3.5, 4.2, 4.6, 5.4, 0, 1.05, "wood"); B.box(-3.5, 4.2, 4.6, 5.4, 1.05, 1.1, "shelf")
    B.quad((-3.5, 4.58, 1.1), (4.2, 4.58, 1.1), (4.2, 4.58, 3.2), (-3.5, 4.58, 3.2), "glass")
    for j in range(10):
        B.box(-3.3 + j * 0.7, -2.9 + j * 0.7, 4.65, 4.95, 1.1, 1.3, f"g{j % len(COLORS)}")
    for px, i in ((-3.4, 4), (3.6, 5)):
        poster(px, 0.15, 1.55, 0.7, 0.7, i)
B.finish()
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 64
try: sc.cycles.use_denoising = True
except Exception: pass
sc.view_settings.view_transform = "Standard"
sc.world = bpy.data.worlds.new("W"); sc.world.use_nodes = True
sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0.0
ld = bpy.data.lights.new("fill", "AREA"); ld.energy = 900; ld.size = W
lo = bpy.data.objects.new("fill", ld); lo.location = (0, D / 2, H - 0.3); sc.collection.objects.link(lo)
# camera on the sidewalk, square-on: the frame is exactly the front wall from x0..x1, V0..V1
dist = 6.0
cam = bpy.data.cameras.new("cam"); co = bpy.data.objects.new("cam", cam); sc.collection.objects.link(co)
zc = (V0 + V1) / 2
co.location = (0, -dist, zc); co.rotation_euler = (math.pi / 2, 0, 0)
cam.sensor_fit = "HORIZONTAL"; cam.sensor_width = 36
cam.lens = cam.sensor_width * dist / W
sc.camera = co
# 1536 wide (the packer's cap) and a height in whole 4 px blocks, so the compressed texture is valid
sc.render.resolution_x = 1536; sc.render.resolution_y = int(round(1536 * (V1 - V0) / W / 4)) * 4
sc.render.image_settings.file_format = "PNG"
sc.render.filepath = f"{OUT}/south_{SID}_window.png"
bpy.ops.render.render(write_still=True)
print("rendered", sc.render.filepath, sc.render.resolution_x, sc.render.resolution_y)
