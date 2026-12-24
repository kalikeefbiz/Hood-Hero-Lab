"""Stand-in pictures for a corner store's shelves, coolers and back wall (python goods.py -- <out dir>).

Builds each display as real 3D products with printed labels and renders it square-on, so the pictures can be
painted onto simple shelves in store.py. A painted picture with the same framing (project notes: images for
Vesper) replaces any of them: put it in pictures/<name>.png, 3:2, and build.sh uses that instead.
All brands are made up.
"""
import bpy, math, os, random, sys
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts"))
import lib3d
from lib3d import Builder, material, srgb, reset

OUT = sys.argv[sys.argv.index("--") + 1]
ONLY = sys.argv[sys.argv.index("--") + 2:] or ["shelf", "cooler", "backwall"]
os.makedirs(OUT, exist_ok=True)
lib3d.TEX = OUT
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
BRANDS = {
    "bag": ["CROWN", "RIPPLES", "LANE'S", "HOT DROP", "CORNER", "SALTY J", "BIG CRUNCH", "KETTLE"],
    "box": ["OATIES", "CHOCO-O", "SUNNY", "WAFERS", "MINTZ", "NUTTY", "SWEET J", "GOLDEN"],
    "can": ["BEANS", "CORN", "TUNA", "SOUP", "PEAS", "CHILI", "PEACH", "RAVIOLI"],
    "tall": ["BRIGHT", "SUDS", "RICE", "FLOUR", "BREAD", "PAPER", "OATS", "BLEACH"],
    "drink": ["COLA", "LIME UP", "GRAPE", "SWEET TEA", "ORANGE", "WATER", "RED ALE", "PUNCH"],
    "small": ["CELL", "RELIEF", "FLAME", "GUM", "CHARGE", "COUGH", "MINT", "TAPE"],
    "liquor": ["OLD LANE", "SILVER", "STIXX", "GIN 28", "AMBER", "ROYAL", "PALE", "COAST"],
}
COLORS = ["d23b2f", "f0b429", "2f6fb8", "3f9a4e", "e8782a", "7a3f98", "1f9aa0", "b8245c", "f2e3c0", "2b2f3a"]


def label_sheet(kind, seed):
    """Eight labels in a 4 x 2 sheet."""
    random.seed(seed)
    w, h = 256, 320
    sheet = Image.new("RGB", (w * 4, h * 2))
    for i, name in enumerate(BRANDS[kind]):
        base = COLORS[(i * 3 + seed) % len(COLORS)]
        rgb = tuple(int(base[k:k + 2], 16) for k in (0, 2, 4))
        light = tuple(min(255, int(c * 0.45 + 150)) for c in rgb)
        cell = Image.new("RGB", (w, h), rgb)
        d = ImageDraw.Draw(cell)
        d.rectangle([0, int(h * .82), w, h], fill=tuple(int(c * .65) for c in rgb))
        shape = i % 3
        if shape == 0: d.ellipse([18, 60, w - 18, 210], fill=light)
        elif shape == 1: d.polygon([(0, 90), (w, 50), (w, 180), (0, 220)], fill=light)
        else: d.rounded_rectangle([16, 70, w - 16, 200], 26, fill=light)
        size = 62
        f = ImageFont.truetype(FONT, size)
        while d.textlength(name, font=f) > w - 44: size -= 2; f = ImageFont.truetype(FONT, size)
        dark = (30, 24, 28) if sum(light) > 330 else (250, 246, 236)
        d.text((w / 2, 133), name, font=f, fill=dark, anchor="mm")
        for k in range(5):
            x, y, r = random.randint(30, w - 30), random.randint(222, 256), random.randint(8, 20)
            d.ellipse([x - r, y - r, x + r, y + r], fill=tuple(min(255, c + random.randint(-30, 70)) for c in light))
        sheet.paste(cell, ((i % 4) * w, (i // 4) * h))
    sheet.save(os.path.join(OUT, f"labels_{kind}.png"))


def cell_uv(i, u, v):
    return ((i % 4 + .01 + u * .98) / 4, 1 - (i // 4 + .01 + (1 - v) * .98) / 2)


def printed(name, kind, rough=.45, emit=0):
    label_sheet(kind, len(kind))
    return material(name, f"labels_{kind}.png", rough=rough, emissive=f"labels_{kind}.png" if emit else None, emit_strength=emit)


def bag(b, x, y, z, w, h, i):
    """A stuffed snack bag: pinched at the top and bottom, fat in the middle."""
    n = 6
    ring = lambda t: .02 + .075 * math.sin(math.pi * min(1, max(0, t))) ** .6
    for r in range(8):
        t0, t1 = r / 8, (r + 1) / 8
        for c in range(n):
            u0, u1 = c / n, (c + 1) / n
            p = lambda u, t: (x + (u - .5) * w * (1 - .06 * math.sin(math.pi * t)), y - ring(t) * math.sin(math.pi * u) ** .5, z + t * h)
            b.face([p(u0, t0), p(u1, t0), p(u1, t1), p(u0, t1)], "bag", [cell_uv(i, u0, t0), cell_uv(i, u1, t0), cell_uv(i, u1, t1), cell_uv(i, u0, t1)])


def tin(b, x, y, z, r, h, i, mat="can", top="metal", outline=None):
    """Something round, from its outline (radius, height) with the label wrapped over the front."""
    outline = outline or [(r, 0), (r, h)]
    n = 16
    for (r0, h0), (r1, h1) in zip(outline, outline[1:]):
        for c in range(n):
            a0, a1 = 2 * math.pi * c / n, 2 * math.pi * (c + 1) / n
            p = lambda a, rr, hh: (x - math.cos(a) * rr, y - math.sin(a) * rr, z + hh)
            u = lambda a: min(1, max(0, a / math.pi)) if a <= math.pi else .02
            f = [p(a0, r0, h0), p(a1, r0, h0), p(a1, r1, h1), p(a0, r1, h1)]
            b.face(f, mat, [cell_uv(i, u(a0), h0 / h), cell_uv(i, u(a1), h0 / h), cell_uv(i, u(a1), h1 / h), cell_uv(i, u(a0), h1 / h)])
    rr, hh = outline[-1]
    b.face([(x - math.cos(2 * math.pi * c / n) * rr, y - math.sin(2 * math.pi * c / n) * rr, z + hh) for c in range(n)], top, [(0, 0)] * n)


def carton(b, x, y, z, w, d, h, i, mat="box"):
    b.box(x - w / 2, x + w / 2, y - d, y, z, z + h, "card", skip=("front",))
    b.quad((x - w / 2, y - d, z), (x + w / 2, y - d, z), (x + w / 2, y - d, z + h), (x - w / 2, y - d, z + h), mat,
           uvs=[cell_uv(i, 0, 0), cell_uv(i, 1, 0), cell_uv(i, 1, 1), cell_uv(i, 0, 1)])


def bottle(b, x, y, z, r, h, i, mat):
    tin(b, x, y, z, r, h, i, mat, "cap", [(r, 0), (r, h * .62), (r * .85, h * .7), (r * .38, h * .84), (r * .36, h * .95), (r * .44, h * .95), (r * .44, h)])


def row(x0, x1, w):
    n = max(1, int((x1 - x0) / w))
    s = (x1 - x0) / n
    return [x0 + s * (k + .5) for k in range(n)]


def facings(n, run=3):
    """The same product stands several wide, as a shop faces its shelves."""
    out, last = [], -1
    while len(out) < n:
        i = random.choice([k for k in range(8) if k != last]); last = i
        out += [i] * random.randint(run - 1, run + 1)
    return out[:n]


def tags(b, x0, x1, z):
    b.box(x0, x1, -.45, -.43, z - .035, z + .012, "rail")
    for x in row(x0, x1, .26):
        b.box(x - .045, x + .045, -.456, -.45, z - .03, z + .008, random.choice(["paper", "paper", "sale"]))


def mats():
    return {
        "bag": printed("bag", "bag", .28), "box": printed("box", "box", .5), "can": printed("can", "can", .35), "tall": printed("tall", "tall", .5),
        "drink": printed("drink", "drink", .15, .25), "small": printed("small", "small", .4), "liquor": printed("liquor", "liquor", .15),
        "metal": material("metal", color=srgb("b9bdc2"), rough=.35, metal=.8), "rail": material("rail", color=srgb("8d9298"), rough=.4, metal=.5),
        "paper": material("paper", color=srgb("f4f0e2"), rough=.8), "sale": material("sale", color=srgb("f5c842"), rough=.8),
        "card": material("card", color=srgb("a58a68"), rough=.9), "cap": material("cap", color=srgb("d8d8d4"), rough=.4),
        "shelf": material("shelf", color=srgb("c8c6bf"), rough=.6), "back": material("back", color=srgb("77746c"), rough=.9),
        "wood": material("wood", color=srgb("6b4528"), rough=.7), "dark": material("dark", color=srgb("15171a"), rough=.35),
        "white": material("white", color=srgb("eef3f6"), rough=.6), "photo": material("photo", color=srgb("cbb38a"), rough=.7),
        "ticket": material("ticket", color=srgb("3fa35a"), rough=.5),
        "tube": material("tube", emit_color=(.9, .96, 1), emit_strength=9), "handle": material("handle", color=srgb("aeb4ba"), rough=.25, metal=.9),
    }


def shelf(b):
    W, H = 3.0, 2.0
    b.box(0, W, 0, .02, 0, H, "back")
    levels = [(0.0, "tall"), (.5, "can"), (1.0, "box"), (1.5, "bag")]
    for z, kind in levels:
        b.box(0, W, -.44, 0, z, z + .025, "shelf")
        tags(b, 0, W, z + .02)
        z += .03
        if kind == "bag":
            xs = row(0, W, .21)
            for x, i in zip(xs, facings(len(xs))): bag(b, x, -.26, z, .205, .36 + random.uniform(-.02, .02), i)
        elif kind == "box":
            xs = row(0, W, .17)
            for x, i in zip(xs, facings(len(xs))): carton(b, x, -.12 + random.uniform(-.03, 0), z, .16, .2, .27 + (i % 3) * .05, i)
        elif kind == "can":
            xs = row(0, W, .1)
            for layer in (0, 1):
                for x, i in zip(xs, facings(len(xs), 5)): tin(b, x, -.3, z + layer * .135, .046, .13, i)
        else:
            xs = row(0, W, .2)
            for x, i in zip(xs, facings(len(xs))): carton(b, x, -.1, z, .19, .24, .3 + (i % 4) * .04, i, "tall")
    return W, H


def cooler(b):
    W, H = 3.0, 2.0
    b.box(0, W, .1, .12, 0, H, "white")
    for d in range(4):
        x0, x1 = d * .75, (d + 1) * .75
        for x in (x0 + .05, x1 - .05): b.box(x - .01, x + .01, -.3, -.28, .1, H - .1, "tube")
        for k in range(5):
            z = .1 + k * .36
            b.box(x0, x1, -.26, .1, z, z + .012, "metal")
            xs = row(x0 + .06, x1 - .06, .09 if k % 2 else .078)
            for x, i in zip(xs, facings(len(xs), 4)):
                if k in (1, 3): tin(b, x, -.18, z + .012, .034, .13, i, "drink"); tin(b, x, -.18, z + .145, .034, .13, i, "drink")
                else: bottle(b, x, -.18, z + .012, .038, .27, i, "drink")
        for (a0, a1, c0, c1) in ((x0, x0 + .035, 0, H), (x1 - .035, x1, 0, H), (x0, x1, 0, .07), (x0, x1, H - .06, H)): b.box(a0, a1, -.42, -.37, c0, c1, "dark")
        hx = x1 - .075 if d % 2 == 0 else x0 + .075
        b.box(hx - .011, hx + .011, -.47, -.45, .75, 1.35, "handle")
    return W, H


def backwall(b):
    W, H = 3.0, 2.0
    b.box(0, W, 0, .02, 0, H, "wood")
    for x in (0, 1.0, 2.0, 3.0): b.box(x - .02, x + .02, -.3, 0, 0, H, "wood")
    for z in (0, .36, .72): b.box(0, W, -.3, 0, z, z + .025, "wood")
    for z in (1.08, 1.32, 1.56, 1.8): b.box(0, W, -.22, 0, z, z + .02, "wood")
    for z in (.025, .385, .745):
        xs = row(.04, W - .04, .088)
        for x, i in zip(xs, facings(len(xs), 4)): bottle(b, x, -.15, z, .037, .24 + (i % 3) * .03, i, "liquor")
    for z in (1.1, 1.34, 1.58, 1.82):
        for a, c in ((.04, .96), (1.04, 1.96), (2.04, 2.96)):
            if a == 1.04 and z in (1.34, 1.58): continue
            xs = row(a, c, .078)
            for x, i in zip(xs, facings(len(xs), 4)): carton(b, x, -.05, z, .07, .1, .13 + (i % 3) * .02, i, "small")
    b.box(1.3, 1.7, -.26, -.23, 1.36, 1.74, "wood"); b.box(1.33, 1.67, -.265, -.26, 1.39, 1.71, "photo")
    for k in range(6): b.box(1.76, 1.92, -.25, -.245, 1.36 + k * .07, 1.425 + k * .07, ("ticket", "sale")[k % 2])
    return W, H


for name in ONLY:
    reset(); lib3d._images.clear(); random.seed(11)
    b = Builder(mats()); b.use(name)
    W, H = {"shelf": shelf, "cooler": cooler, "backwall": backwall}[name](b)
    me = bpy.data.meshes.new(name); bm, _ = b.parts[name]; bm.normal_update(); bm.to_mesh(me)
    for m in b.mats.values(): me.materials.append(m)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    sc = bpy.context.scene
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = "ORTHO"; cam.data.ortho_scale = W; cam.location = (W / 2, -4, H / 2); cam.rotation_euler = (math.pi / 2, 0, 0)
    for (x, y, z, s, e) in ((W / 2, -3, H + 1.6, 3, 90), (W / 2, -4, .6, 3, 55)):
        l = bpy.data.objects.new("l", bpy.data.lights.new("l", "AREA")); sc.collection.objects.link(l)
        l.data.size = s; l.data.energy = e * (.45 if name == "cooler" else 1); l.location = (x, y, z)
        l.rotation_euler = (math.atan2(-y, z - H / 2) if z > H / 2 else math.pi / 2 + .1, 0, 0)
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (1, .97, .92, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .45
    sc.render.engine = "CYCLES"; sc.cycles.samples = 48; sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "Standard"
    sc.render.resolution_x, sc.render.resolution_y = 1536, 1024
    sc.render.filepath = os.path.join(OUT, f"{name}.png")
    bpy.ops.render.render(write_still=True)
