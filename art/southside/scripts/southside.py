"""Southside landmarks (headless Blender 5.x via bpy): python southside.py -- <id> <out.blend>

ids: church, community-center, tower-a, tower-b, towers-court, rowhouses, two-flat, two-flat-vacant,
bungalow, vacant-house, bando, food-mart, vacant-store, liquor, gym, auto-repair, the-court, the-lot, back-street-wall
Built from the owner's standalone renders (authoritative) with the strategy-board Southside look:
red brick, limestone trim, flat tar roofs, balcony-striped tower slabs. Real geometry at metre
scale: recessed windows with sills and lintels, buttresses, cornices, balconies, stairs, rails.
Conventions (Visual Bible): Blender x east, y north (= three.js -z), z up; front faces -Y (three
+Z); origin at grade under the centre of the front wall. Shared tileables come from /tmp/lj/tex.
"""
import sys, math, random
sys.path.insert(0, "/tmp/lj")
import bpy
from lib3d import Builder, material, srgb, reset

a = sys.argv[sys.argv.index("--") + 1:]
BID, OUT = a[0], a[1]
reset(); random.seed(sum(map(ord, BID)))

M = {
    # Southside material kit (scripts/materials.py): one brick, glass and plywood set for every building
    "brick": material("SS_RedBrick", "south_brick_albedo.png", rough=0.88, normal="south_brick_normal.png"),
    "brick2": material("SS_DarkBrick", "south_brick_albedo.png", rough=0.9, normal="south_brick_normal.png", tint=srgb("c8b0a8")),
    "stone": material("SS_Limestone", "concrete_albedo.png", rough=0.85, normal="concrete_normal.png", tint=srgb("ffffff")),
    "rustic": material("SS_DarkStone", "concrete_albedo.png", rough=0.9, normal="concrete_normal.png", tint=srgb("7a7a7e")),
    "concrete": material("R_Concrete", "concrete_albedo.png", rough=0.92, normal="concrete_normal.png"),
    "roof": material("R_Roof", "roof_albedo.png", rough=0.95, tint=srgb("8a6a58")),
    "tar": material("SS_TarRoof", "roof_albedo.png", rough=0.97, tint=srgb("7c7c80")),
    "shingle": material("SS_Shingles", "shingles.png", rough=0.95, tint=srgb("a49a96")),
    "glass": material("SS_Window", "south_windows_atlas.png", rough=0.06, emissive="south_windows_emissive.png", emit_strength=0.0),
    "board": material("SS_Plywood", "south_plywood.png", rough=0.85),
    "door": material("SS_Door", "doors_atlas.png", rough=0.6),
    "sign": material("SS_Sign", "south_signs_atlas.png", rough=0.8),
    "metal": material("H_DarkMetal", color=srgb("2a2c2e"), rough=0.5, metal=0.6),
    "galv": material("S_Galvanized", color=srgb("8a8d90"), rough=0.45, metal=0.8),
    "copper": material("SS_CopperSpire", color=srgb("6f8a7c"), rough=0.6, metal=0.5),
    "bulb": material("SS_Bulb", color=srgb("ffe2a8"), rough=0.3, emit_color=(1, 0.8, 0.5), emit_strength=4.0),
    "rail": material("SS_IronFence", "iron_fence.png", rough=0.5, metal=0.6, alpha=True),
    "mesh": material("S_Fence", "chainlink.png", rough=0.5, metal=0.6, alpha=True),
    "walk": material("S_Sidewalk", "sidewalk_albedo.png", rough=0.9, normal="sidewalk_normal.png"),
    "yard": material("S_Yard", "yard_albedo.png", rough=0.98),
    "asphalt": material("S_Asphalt", "asphalt_albedo.png", rough=0.92, normal="asphalt_normal.png"),
    "paint_w": material("S_PaintWhite", color=srgb("d8d6cf"), rough=0.7),
    "wood": material("SS_BenchWood", color=srgb("6f5a45"), rough=0.85),
    "bark": material("SS_Bark", color=srgb("4a3d33"), rough=0.95),
    "leaves": material("SS_Leaves", "south_leaves.png", rough=0.9, alpha=True),
    "grass": material("S_Grass", "grass_card.png", rough=0.9, alpha=True),
    "shops": material("SS_ShopSigns", "south_shops_atlas.png", rough=0.7),
    "graffiti": material("SS_GraffitiDecal", "south_graffiti.png", rough=0.8, alpha=True),
    "trim": material("SS_WhiteTrim", color=srgb("d9d2c4"), rough=0.7),
    "awning": material("SS_RedAwning", color=srgb("8e2a26"), rough=0.8),
    "d_red": material("SS_DoorRed", color=srgb("7a2420"), rough=0.6),
    "d_green": material("SS_DoorGreen", color=srgb("6f7d55"), rough=0.6),
    "d_navy": material("SS_DoorNavy", color=srgb("26364a"), rough=0.6),
    "d_cream": material("SS_DoorCream", color=srgb("d8cdb4"), rough=0.6),
    "rollup": material("SS_RollUp", "south_rollup.png", rough=0.55, metal=0.4),
    "gravel": material("SS_Gravel", "asphalt_albedo.png", rough=0.98, tint=srgb("a69c8c")),
    "court": material("SS_CourtRed", "asphalt_albedo.png", rough=0.9, tint=srgb("b4584a")),
    "tire": material("SS_Tire", color=srgb("141414"), rough=0.9),
    "rust": material("H_RustMetal", color=srgb("7b4a32"), rough=0.6, metal=0.4),
    "carpaint": material("SS_CarPaint", color=srgb("5a1e1c"), rough=0.5, metal=0.4),
}
INTERIOR = {"gym", "food-mart", "liquor"}   # scripts/interiors.py renders these rooms
INTERIOR_BAND = {"gym": (0.6, 3.2), "food-mart": (0.4, 2.9), "liquor": (0.3, 2.8)}   # = interiors.py FRONT v0, v1
if BID in INTERIOR:
    M["shopwin"] = material(f"SS_{BID.title().replace('-', '')}Window", f"south_{BID}_window.png", rough=0.06,
                            emissive=f"south_{BID}_window.png", emit_strength=0.0)
B = Builder(M); B.use(BID)
T = (2.4, 2.4)          # brick tile, metres
E = 0.004

def quv(q):  # quadrant of a 2x2 atlas: 0 TL, 1 TR, 2 BL, 3 BR
    u0 = 0.5 * (q % 2); v1 = 1.0 - 0.5 * (q // 2); v0 = v1 - 0.5
    return [(u0 + E, v0 + E), (u0 + 0.5 - E, v0 + E), (u0 + 0.5 - E, v1 - E), (u0 + E, v1 - E)]
def win_kind(p_lit=0.45, p_board=0.0):
    r = random.random()
    return 3 if r < p_board else (0 if r < p_board + p_lit else 2)

class Wall:
    """A vertical wall from p0 to p1 (Blender xy); outward normal is to the right of p0->p1."""
    def __init__(self, p0, p1):
        self.p0 = p0; L = math.hypot(p1[0] - p0[0], p1[1] - p0[1]); self.L = L
        self.d = ((p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L); self.n = (self.d[1], -self.d[0])
    def P(self, u, v, o=0.0):
        return (self.p0[0] + self.d[0] * u + self.n[0] * o, self.p0[1] + self.d[1] * u + self.n[1] * o, v)
    def q(self, u0, u1, v0, v1, o, mat, uvs=None, tile=T):
        return B.quad(self.P(u0, v0, o), self.P(u1, v0, o), self.P(u1, v1, o), self.P(u0, v1, o), mat, tile, uvs)
    def solid(self, v0, v1, holes=(), mat="brick", u0=0.0, u1=None):
        """Wall surface from v0 to v1 with rectangular holes (hu0, hu1, hv0, hv1)."""
        u1 = self.L if u1 is None else u1
        us = sorted({u0, u1, *[h[0] for h in holes], *[h[1] for h in holes]})
        for ua, ub in zip(us, us[1:]):
            mid = (ua + ub) / 2
            spans = sorted((max(v0, h[2]), min(v1, h[3])) for h in holes if h[0] < mid < h[1])
            v = v0
            for s0, s1 in spans:
                if s0 > v + 1e-4: self.q(ua, ub, v, s0, 0, mat)
                v = max(v, s1)
            if v1 > v + 1e-4: self.q(ua, ub, v, v1, 0, mat)
    def box(self, u0, u1, v0, v1, o0, o1, mat, back=False, tile=(1, 1)):
        P = self.P
        B.poly([P(u0, v0, o1), P(u1, v0, o1), P(u1, v1, o1), P(u0, v1, o1)], mat, tile)
        B.poly([P(u0, v1, o1), P(u1, v1, o1), P(u1, v1, o0), P(u0, v1, o0)], mat, tile)
        B.poly([P(u0, v0, o0), P(u1, v0, o0), P(u1, v0, o1), P(u0, v0, o1)], mat, tile)
        B.poly([P(u0, v0, o0), P(u0, v0, o1), P(u0, v1, o1), P(u0, v1, o0)], mat, tile)
        B.poly([P(u1, v0, o1), P(u1, v0, o0), P(u1, v1, o0), P(u1, v1, o1)], mat, tile)
        if back: B.poly([P(u1, v0, o0), P(u0, v0, o0), P(u0, v1, o0), P(u1, v1, o0)], mat, tile)
    def opening(self, u0, u1, v0, v1, kind, r=0.18, mat="glass", reveal="brick", sill="stone", lintel="stone", uvs=None):
        """Recessed window/door: reveals, glass or door at depth r, stone sill and lintel.
        A boarded window (kind 3 glass) is a plywood sheet nailed just inside the reveal."""
        P = self.P
        if mat == "glass" and kind == 3:
            rr = min(r, 0.06)
            B.quad(P(u0, v0, -rr), P(u1, v0, -rr), P(u1, v1, -rr), P(u0, v1, -rr), "board", uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
        else:
            B.quad(P(u0, v0, -r), P(u1, v0, -r), P(u1, v1, -r), P(u0, v1, -r), mat, uvs=uvs or quv(kind))
        B.quad(P(u0, v0, 0), P(u0, v0, -r), P(u0, v1, -r), P(u0, v1, 0), reveal, (0.5, 0.5))
        B.quad(P(u1, v0, -r), P(u1, v0, 0), P(u1, v1, 0), P(u1, v1, -r), reveal, (0.5, 0.5))
        B.quad(P(u0, v1, -r), P(u1, v1, -r), P(u1, v1, 0), P(u0, v1, 0), reveal, (0.5, 0.5))
        if mat == "glass":
            B.quad(P(u0, v0, 0), P(u1, v0, 0), P(u1, v0, -r), P(u0, v0, -r), reveal, (0.5, 0.5))
        if sill: self.box(u0 - 0.06, u1 + 0.06, v0 - 0.1, v0, -0.02, 0.07, sill)
        if lintel: self.box(u0 - 0.1, u1 + 0.1, v1, v1 + 0.2, -0.02, 0.04, lintel)
    def flat_window(self, u0, u1, v0, v1, kind, o=0.012):
        if kind == 3: self.q(u0, u1, v0, v1, o, "board", [(0, 0), (1, 0), (1, 1), (0, 1)])
        else: self.q(u0, u1, v0, v1, o, "glass", quv(kind))
    def bars(self, u0, u1, v0, v1, o=0.03, n=None):
        n = n or max(3, int((u1 - u0) / 0.14))
        for i in range(1, n):
            u = u0 + (u1 - u0) * i / n
            B.cyl(self.P(u, v0, o), self.P(u, v1, o), 0.011, "metal", 4, caps=False)
        for v in (v0 + 0.08, v1 - 0.08):
            B.cyl(self.P(u0, v, o), self.P(u1, v, o), 0.012, "metal", 4, caps=False)

def footprint(x0, x1, y0, y1):
    """Front, right, back, left walls of a rectangle, each outward-facing."""
    return [Wall((x0, y0), (x1, y0)), Wall((x1, y0), (x1, y1)), Wall((x1, y1), (x0, y1)), Wall((x0, y1), (x0, y0))]
def flat_roof(x0, x1, y0, y1, z, parapet=0.9, cap="stone", t=0.3):
    B.quad((x0 + t, y0 + t, z), (x1 - t, y0 + t, z), (x1 - t, y1 - t, z), (x0 + t, y1 - t, z), "tar", (4, 4))
    for w in footprint(x0, x1, y0, y1):
        w.q(0, w.L, z, z + parapet, -t, "brick")       # parapet inner face via a reversed wall
    for (ax0, ax1, ay0, ay1) in ((x0, x1, y0, y0 + t), (x0, x1, y1 - t, y1), (x0, x0 + t, y0 + t, y1 - t), (x1 - t, x1, y0 + t, y1 - t)):
        B.box(ax0 - 0.05, ax1 + 0.05, ay0 - 0.05, ay1 + 0.05, z + parapet, z + parapet + 0.12, cap, skip=("bottom",))
def inner_parapet(x0, x1, y0, y1, z, h, t=0.3):
    # faces pointing inward, so the roof edge reads from above
    for (p, q) in (((x1 - t, y0 + t), (x0 + t, y0 + t)), ((x0 + t, y1 - t), (x1 - t, y1 - t)), ((x0 + t, y0 + t), (x0 + t, y1 - t)), ((x1 - t, y1 - t), (x1 - t, y0 + t))):
        Wall(p, q).q(0, math.hypot(q[0] - p[0], q[1] - p[1]), z, z + h, 0, "brick")
def ac_unit(x, y, z, yaw=0.0):
    B.obox((x, y, z), (1.3, 0.9, 0.85), yaw, "galv")
    B.obox((x, y, z + 0.85), (1.1, 0.7, 0.06), yaw, "metal")
def vent(x, y, z, h=0.6, r=0.12):
    B.cyl((x, y, z), (x, y, z + h), r, "galv", 8)
def stairs(cx, w, y_front, n, rise=0.17, run=0.3, mat="stone", to=None):
    """Front stoop rising toward the building (+Y); y_front is the outer edge. The top step is a landing
    that runs back to `to`, which has to reach the door. Steps sit side by side: overlapping boxes bake
    their shared sides pure black."""
    for i in range(n):
        y = y_front + i * run
        end = y + run if i < n - 1 else (to if to is not None else y_front + n * run + 0.6)
        B.box(cx - w / 2, cx + w / 2, y, end, 0, (i + 1) * rise, mat, skip=("bottom",))
def rail(p0, p1, h=0.95):
    B.cyl((p0[0], p0[1], p0[2] + h), (p1[0], p1[1], p1[2] + h), 0.025, "metal", 6)
    n = max(2, int(math.dist(p0, p1) / 0.9) + 1)
    for i in range(n):
        t = i / (n - 1)
        x, y, z = (p0[k] + (p1[k] - p0[k]) * t for k in range(3))
        B.cyl((x, y, z), (x, y, z + h), 0.018, "metal", 4, caps=False)
def lamp(x, y, z, out=(0, -1)):
    B.box(x - 0.09, x + 0.09, y - 0.04, y + 0.04, z, z + 0.42, "metal")
    B.box(x - 0.07, x + 0.07, y + out[1] * 0.12 - 0.05, y + out[1] * 0.12 + 0.05, z + 0.08, z + 0.34, "bulb")
def sign_panel(w, u0, u1, v0, v1, row, o=0.06):
    rv = 1 - row / 4
    w.box(u0 - 0.12, u1 + 0.12, v0 - 0.12, v1 + 0.12, 0, o - 0.01, "stone")
    w.q(u0, u1, v0, v1, o, "sign", [(0, rv - 0.25 + E), (1, rv - 0.25 + E), (1, rv - E), (0, rv - E)])

# ------------------------------------------------------------------ church
def church():
    W2, D, EAVE, RIDGE = 5.0, 22.0, 6.6, 10.6
    x0, x1 = -W2, W2
    walls = footprint(x0, x1, 0, D)
    front, right, back, left = walls
    BASE = 0.9
    # side walls: four tall windows between buttresses (render: brick, stone plinth, buttresses)
    for w in (right, left):
        holes = []
        for i in range(5):
            u = 2.2 + i * 4.2
            holes.append((u - 0.55, u + 0.55, 1.8, 5.2))
        w.solid(BASE, EAVE, holes)
        w.box(0, w.L, 0, BASE, -0.01, 0.12, "stone", tile=(1.2, 0.6))
        for (u0, u1, v0, v1) in [(h[0], h[1], h[2], h[3]) for h in holes]:
            w.opening(u0, u1, v0, v1, 2 if random.random() < 0.5 else 0, r=0.22, lintel=None)
            # pointed stone hood over each lancet
            c = (u0 + u1) / 2
            B.poly([w.P(u0 - 0.12, v1, 0.04), w.P(u1 + 0.12, v1, 0.04), w.P(c, v1 + 0.75, 0.04)], "stone")
            B.poly([w.P(u0 - 0.12, v1, 0.04), w.P(u0 - 0.12, v1, -0.02), w.P(u0 - 0.12, v1, 0.04)], "stone") if False else None
            w.q(u0 - 0.04, u1 + 0.04, v1, v1 + 0.02, -0.21, "brick")
        for i in range(6):
            u = 0.25 + i * 4.2
            u = min(max(u, 0.2), w.L - 0.2)
            w.box(u - 0.28, u + 0.28, 0, EAVE - 0.9, 0, 0.42, "brick")
            w.box(u - 0.32, u + 0.32, 0, BASE + 0.1, 0, 0.5, "stone")
            B.poly([w.P(u - 0.28, EAVE - 0.9, 0.42), w.P(u + 0.28, EAVE - 0.9, 0.42), w.P(u + 0.28, EAVE - 0.3, 0.0), w.P(u - 0.28, EAVE - 0.3, 0.0)], "stone")
    # back wall: one round window in the gable, small door
    back.solid(BASE, EAVE, [(4.4, 5.6, 0, 2.2)])
    back.box(0, back.L, 0, BASE, -0.01, 0.12, "stone", tile=(1.2, 0.6))
    back.opening(4.4, 5.6, 0.0, 2.2, 3, r=0.12, mat="door", sill=None)
    # front wall with doorway and two lancets
    holes = [(3.6, 6.4, 0.0, 3.9), (1.1, 2.1, 2.2, 5.4), (7.9, 8.9, 2.2, 5.4)]
    front.solid(BASE, EAVE, holes)
    front.box(0, front.L, 0, BASE, -0.01, 0.12, "stone", tile=(1.2, 0.6))
    front.opening(3.6, 6.4, 0.0, 3.9, 3, r=0.45, mat="door", reveal="stone", sill=None, lintel=None)
    for u0, u1 in ((1.1, 2.1), (7.9, 8.9)):
        front.opening(u0, u1, 2.2, 5.4, 0, r=0.22, lintel=None)
        c = (u0 + u1) / 2
        B.poly([front.P(u0 - 0.12, 5.4, 0.04), front.P(u1 + 0.12, 5.4, 0.04), front.P(c, 6.0, 0.04)], "stone")
    # stone portal around the door: jambs and a pointed arch with a cross in the tympanum
    front.box(3.25, 3.6, 0, 4.2, 0, 0.35, "stone"); front.box(6.4, 6.75, 0, 4.2, 0, 0.35, "stone")
    B.poly([front.P(3.25, 4.2, 0.35), front.P(6.75, 4.2, 0.35), front.P(5.0, 5.9, 0.35)], "stone")
    B.poly([front.P(3.25, 4.2, 0.0), front.P(3.25, 4.2, 0.35), front.P(5.0, 5.9, 0.35), front.P(5.0, 5.9, 0.0)], "stone")
    B.poly([front.P(6.75, 4.2, 0.35), front.P(6.75, 4.2, 0.0), front.P(5.0, 5.9, 0.0), front.P(5.0, 5.9, 0.35)], "stone")
    front.box(4.93, 5.07, 4.35, 5.25, 0.35, 0.42, "metal"); front.box(4.7, 5.3, 4.85, 4.98, 0.35, 0.42, "metal")
    # front gable triangle with stone coping and a brick cross
    for w, ylo in ((front, 0.0), (back, D)):
        B.poly([w.P(0, EAVE, 0), w.P(w.L, EAVE, 0), w.P(w.L / 2, RIDGE, 0)], "brick", T)
    for s in (-1, 1):
        a = (s * (W2 + 0.25), -0.3, EAVE - 0.1); b = (0, -0.3, RIDGE + 0.15)
        B.cyl(a, b, 0.2, "stone", 4)
    B.box(-0.18, 0.18, -0.12, 0.05, 6.9, 8.9, "stone"); B.box(-0.65, 0.65, -0.12, 0.05, 8.0, 8.35, "stone")
    # gable roof, shingles, slight overhang, gutters
    ov = 0.35
    for s in (-1, 1):
        e = (s * (W2 + ov), EAVE - ov * (RIDGE - EAVE) / W2)
        pts = [(e[0], -0.3, e[1]), (0, -0.3, RIDGE), (0, D + 0.3, RIDGE), (e[0], D + 0.3, e[1])]
        if s > 0: pts = [pts[0], pts[3], pts[2], pts[1]]     # wound to face up and out
        B.poly(pts, "shingle", (2.0, 2.0))
        under = list(reversed(pts)); under = [(p[0], p[1], p[2] - 0.12) for p in under]
        B.poly(under, "roof", (2, 2))
        B.cyl((e[0], -0.3, e[1] - 0.05), (e[0], D + 0.3, e[1] - 0.05), 0.07, "metal", 6)
        B.cyl((e[0], 0.2, e[1] - 0.1), (e[0], 0.2, 0.1), 0.045, "metal", 6)
        B.cyl((e[0], D - 0.2, e[1] - 0.1), (e[0], D - 0.2, 0.1), 0.045, "metal", 6)
    # bell tower at the front right corner (render), brick with stone quoins, louvred belfry, copper spire
    tx0, tx1, ty0, ty1 = 2.3, 5.3, -0.25, 2.75
    tw = footprint(tx0, tx1, ty0, ty1)
    TOP = 12.2
    for w in tw:
        w.solid(EAVE - 0.2 if w is tw[3] else 0.0, TOP, [(0.85, 2.15, 9.6, 11.5)])
        w.opening(0.85, 2.15, 9.6, 11.5, 1, r=0.25, reveal="stone", lintel=None)
        c = w.L / 2
        B.poly([w.P(0.7, 11.5, 0.04), w.P(2.3, 11.5, 0.04), w.P(c, 12.05, 0.04)], "stone")
        w.box(-0.05, w.L + 0.05, 9.35, 9.55, 0, 0.12, "stone")
        w.box(-0.08, w.L + 0.08, TOP, TOP + 0.3, 0, 0.18, "stone")
        for u in (0.0, w.L - 0.32):
            for k in range(6):
                v = 0.9 + k * 1.5
                if v > TOP - 0.6: break
                w.box(u, u + 0.32, v, v + 0.5, 0, 0.04, "stone")
        if w is tw[0]:
            w.solid(0, 0, [])
    B.quad((tx0, ty0, TOP + 0.3), (tx1, ty0, TOP + 0.3), (tx1, ty1, TOP + 0.3), (tx0, ty1, TOP + 0.3), "stone")
    cx, cy = (tx0 + tx1) / 2, (ty0 + ty1) / 2
    r = 1.75; apex = (cx, cy, TOP + 4.3)
    ring = [(cx - r, cy - r, TOP + 0.3), (cx + r, cy - r, TOP + 0.3), (cx + r, cy + r, TOP + 0.3), (cx - r, cy + r, TOP + 0.3)]
    for i in range(4):
        B.poly([ring[i], ring[(i + 1) % 4], apex], "copper", (1, 1))
    B.box(cx - 0.06, cx + 0.06, cy - 0.06, cy + 0.06, TOP + 4.2, TOP + 5.6, "metal")
    B.box(cx - 0.4, cx + 0.4, cy - 0.06, cy + 0.06, TOP + 5.0, TOP + 5.12, "metal")
    # stone steps and iron rails up to the doors
    stairs(0, 3.8, -2.1, 5)
    for x in (-1.7, 1.7):
        rail((x, -2.1, 0.17), (x, -0.6, 0.85))
    B.box(-1.95, -1.55, -2.1, 0, 0, 0.95, "stone"); B.box(1.55, 1.95, -2.1, 0, 0, 0.95, "stone")
    lamp(-1.95, -0.05, 3.1); lamp(1.95, -0.05, 3.1)
    # name board at the walk
    sign_panel(Wall((-4.6, -3.2), (-1.6, -3.2)), 0.0, 3.0, 0.6, 1.2, 1)
    B.box(-4.6, -1.6, -3.15, -3.0, 0, 0.5, "brick")

# ------------------------------------------------------------------ community center
def community_center():
    W2, D = 13.0, 18.0
    x0, x1 = -W2, W2
    BASE, F1, F2, TOP = 3.4, 3.4, 6.9, 10.4
    front, right, back, left = footprint(x0, x1, 0, D)
    def storey_windows(w, u_list, v0, v1, kind=None, wid=1.35):
        return [(u - wid / 2, u + wid / 2, v0, v1) for u in u_list]
    # front: two brick wings around a projecting limestone bay
    wing_u = [2.0, 4.6, 7.2, 18.8, 21.4, 24.0]
    up = storey_windows(front, wing_u, F1 + 0.9, F1 + 2.8) + storey_windows(front, wing_u, F2 + 0.9, F2 + 2.8)
    low = storey_windows(front, [2.0, 4.6, 7.2, 18.8, 21.4, 24.0], 1.0, 2.6, wid=1.25)
    front.solid(0, BASE, low, "rustic"); front.solid(BASE, TOP, up)
    for h in up: front.opening(*h, win_kind(0.5), r=0.16)
    for h in low:
        front.opening(*h, 2, r=0.2, reveal="rustic", sill="rustic", lintel=None); front.bars(*h)
    front.box(-0.05, front.L + 0.05, BASE - 0.25, BASE, 0, 0.2, "stone")
    front.box(-0.05, front.L + 0.05, TOP - 0.6, TOP, 0, 0.3, "stone")
    front.box(-0.1, front.L + 0.1, TOP, TOP + 0.9, 0, 0.0, "brick") if False else None
    # sides and back: same rhythm, flat parapet
    for w in (right, left):
        us = [2.2 + i * 2.75 for i in range(6)]
        up = storey_windows(w, us, F1 + 0.9, F1 + 2.8) + storey_windows(w, us, F2 + 0.9, F2 + 2.8)
        low = storey_windows(w, us, 1.0, 2.6, wid=1.2)
        w.solid(0, BASE, low, "rustic"); w.solid(BASE, TOP, up)
        for h in up: w.opening(*h, win_kind(0.4), r=0.14)
        for h in low: w.opening(*h, 2, r=0.18, reveal="rustic", sill="rustic", lintel=None); w.bars(*h)
        w.box(-0.05, w.L + 0.05, BASE - 0.25, BASE, 0, 0.2, "stone"); w.box(-0.05, w.L + 0.05, TOP - 0.6, TOP, 0, 0.3, "stone")
    us = [2.5 + i * 3.0 for i in range(8)]
    up = storey_windows(back, us, F1 + 0.9, F1 + 2.8) + storey_windows(back, us, F2 + 0.9, F2 + 2.8)
    back.solid(0, BASE, [(12.4, 13.6, 0, 2.2)], "rustic"); back.solid(BASE, TOP, up)
    for h in up: back.opening(*h, win_kind(0.3), r=0.14)
    back.opening(12.4, 13.6, 0, 2.2, 2, r=0.1, mat="door", sill=None, reveal="rustic")
    back.box(-0.05, back.L + 0.05, BASE - 0.25, BASE, 0, 0.2, "stone"); back.box(-0.05, back.L + 0.05, TOP - 0.6, TOP, 0, 0.3, "stone")
    # roof
    B.quad((x0, 0, TOP), (x1, 0, TOP), (x1, D, TOP), (x0, D, TOP), "tar", (4, 4))
    for w in footprint(x0, x1, 0, D): w.q(0, w.L, TOP, TOP + 0.8, 0, "brick")
    inner_parapet(x0, x1, 0, D, TOP, 0.8, t=0.25)
    for (ax0, ax1, ay0, ay1) in ((x0, x1, 0, 0.25), (x0, x1, D - 0.25, D), (x0, x0 + 0.25, 0, D), (x1 - 0.25, x1, 0, D)):
        B.box(ax0 - 0.08, ax1 + 0.08, ay0 - 0.08, ay1 + 0.08, TOP + 0.8, TOP + 0.95, "stone", skip=("bottom",))
    # central limestone bay (render): pilasters, tall glazing, entrance, sign panel, raised parapet
    bw = Wall((-4.4, -0.7), (4.4, -0.7))
    BT = TOP + 1.7
    holes = [(2.2, 6.6, 0.68, 3.3), (2.2, 6.6, F1 + 0.9, F2 + 2.8)]       # the doors stand on the landing
    bw.solid(0, BT, holes, "stone")
    bw.opening(2.2, 6.6, 0.68, 3.3, 2, r=0.35, reveal="stone", sill=None, lintel=None)
    bw.opening(2.2, 6.6, F1 + 0.9, F2 + 2.8, win_kind(0.6), r=0.25, reveal="stone", sill="stone", lintel=None)
    for u in (3.65, 5.15):
        bw.box(u - 0.06, u + 0.06, F1 + 0.9, F2 + 2.8, -0.25, -0.2, "metal")
        bw.box(u - 0.04, u + 0.04, 0.68, 3.3, -0.35, -0.3, "metal")
    bw.box(2.2, 6.6, 2.35, 2.45, -0.35, -0.3, "metal"); bw.box(2.2, 6.6, F2 - 0.1, F2 + 0.1, -0.25, -0.2, "metal")
    for u in (0.0, 7.45):
        bw.box(u, u + 1.35, 0, BT, 0, 0.22, "stone")
    bw.box(-0.2, bw.L + 0.2, BT, BT + 0.35, 0, 0.3, "stone")
    for (pa, pb) in (((-4.4, 0.0), (-4.4, -0.7)), ((4.4, -0.7), (4.4, 0.0))):
        Wall(pa, pb).solid(0, BT, [], "stone")
    B.quad((-4.4, -0.7, BT), (4.4, -0.7, BT), (4.4, 0.0, BT), (-4.4, 0.0, BT), "stone")
    sign_panel(bw, 1.75, 7.05, F2 + 3.05, F2 + 3.95, 0, o=0.08)
    lamp(-2.05, -0.92, 2.1); lamp(2.05, -0.92, 2.1)
    stairs(0, 6.2, -3.1, 4, to=-0.35)
    B.box(-3.5, -3.1, -3.1, -0.7, 0, 0.9, "stone"); B.box(3.1, 3.5, -3.1, -0.7, 0, 0.9, "stone")
    # roof gear: stair bulkhead, AC units, vents
    B.box(-2.2, 2.2, 7.0, 11.0, TOP, TOP + 2.8, "stone", tile=(2, 2), skip=("bottom",))
    Wall((-0.6, 6.98), (0.6, 6.98)).opening(0, 1.2, TOP, TOP + 2.1, 3, r=0.05, mat="door", sill=None, lintel=None) if False else None
    B.quad((-0.6, 6.97, TOP), (0.6, 6.97, TOP), (0.6, 6.97, TOP + 2.1), (-0.6, 6.97, TOP + 2.1), "door", uvs=quv(2))
    ac_unit(-8.0, 6.0, TOP); ac_unit(7.5, 12.5, TOP); ac_unit(9.4, 12.5, TOP)
    for (x, y) in ((-6, 13), (4.5, 4.5), (-10, 15)): vent(x, y, TOP)

# ------------------------------------------------------------------ project tower
def tower(floors, name_row=2):
    W2, D = 9.5, 14.0
    x0, x1 = -W2, W2
    G = 4.2; FH = 2.95
    TOP = G + (floors - 1) * FH
    front, right, back, left = footprint(x0, x1, 0, D)
    cols = [1.6, 4.4, 7.2, 11.8, 14.6, 17.4]
    # front: ground lobby, then recessed windows behind continuous balcony galleries (render)
    holes = [(8.3, 10.7, 0.51, 3.0)] + [(u - 0.7, u + 0.7, 0.9, 2.7) for u in cols if abs(u - 9.5) > 2]
    for f in range(1, floors):
        z = G + (f - 1) * FH
        for u in cols: holes.append((u - 0.65, u + 0.65, z + 0.75, z + 2.35))
        holes.append((8.9, 10.1, z + 0.05, z + 2.35))         # balcony door
    front.solid(0, TOP, holes, "brick2")
    front.opening(8.3, 10.7, 0.51, 3.0, 2, r=0.6, mat="door", reveal="concrete", sill=None, lintel=None)
    for h in holes[1:]:
        if h[2] < G:
            front.opening(*h, 2, r=0.18, sill="concrete", lintel=None); front.bars(*h)
        elif h[1] - h[0] < 1.25:
            front.opening(*h, 2 if random.random() < 0.6 else 0, r=0.12, mat="glass", sill=None, lintel=None)
        else:
            front.opening(*h, win_kind(0.42, 0.04), r=0.12, sill=None, lintel=None)
    # balcony slabs, iron railing panels, and the concrete stack between the bays
    for f in range(1, floors):
        z = G + (f - 1) * FH
        front.box(-0.1, front.L + 0.1, z - 0.18, z, 0, 1.25, "concrete")
        p0, p1 = front.P(-0.1, z, 1.25), front.P(front.L + 0.1, z, 1.25)
        B.quad(p0, p1, (p1[0], p1[1], z + 1.05), (p0[0], p0[1], z + 1.05), "rail",
               uvs=[(0, 0), (front.L / 2.0, 0), (front.L / 2.0, 0.7), (0, 0.7)])
        B.cyl((p0[0], p0[1], z + 1.05), (p1[0], p1[1], z + 1.05), 0.03, "metal", 6)
        for u in (-0.1, front.L + 0.1):
            q0 = front.P(u, z, 0.02); q1 = front.P(u, z, 1.25)
            B.quad(q0, q1, (q1[0], q1[1], z + 1.05), (q0[0], q0[1], z + 1.05), "rail", uvs=[(0, 0), (0.6, 0), (0.6, 0.7), (0, 0.7)])
    front.box(8.0, 8.25, G - 0.2, TOP, 0, 1.25, "concrete"); front.box(10.75, 11.0, G - 0.2, TOP, 0, 1.25, "concrete")
    # entrance canopy, steps and lights
    front.box(7.6, 11.4, 3.15, 3.4, 0, 2.4, "concrete")
    for u in (7.8, 11.2): front.box(u - 0.09, u + 0.09, 0, 3.15, 2.1, 2.28, "concrete")
    lamp(-1.0, -2.25, 2.85, (0, 1)); lamp(1.0, -2.25, 2.85, (0, 1))
    stairs(0, 3.6, -2.4, 3, to=0.6)
    # sides and back: flat windows with concrete floor bands (keeps triangles down on a 40 m slab)
    for w, n in ((right, 4), (left, 4), (back, 6)):
        w.q(0, w.L, 0, TOP, 0, "brick2")
        us = [w.L * (i + 0.5) / n for i in range(n)]
        for f in range(floors):
            z = 0.0 if f == 0 else G + (f - 1) * FH
            if f > 0: w.box(-0.04, w.L + 0.04, z - 0.18, z, 0, 0.06, "concrete")
            for u in us:
                if f == 0:
                    w.flat_window(u - 0.55, u + 0.55, 0.9, 2.5, 2); w.bars(u - 0.55, u + 0.55, 0.9, 2.5, n=4)
                else:
                    w.flat_window(u - 0.6, u + 0.6, z + 0.75, z + 2.3, win_kind(0.4, 0.03))
                    w.box(u - 0.66, u + 0.66, z + 0.65, z + 0.75, 0, 0.08, "concrete")
        w.box(-0.04, w.L + 0.04, 0, 0.9, 0, 0.05, "concrete", tile=(1.5, 0.9))
    # ground-floor base band on the front
    for a, b in ((-0.04, 8.3), (10.7, front.L + 0.04)): front.box(a, b, 0, 0.9, 0, 0.05, "concrete", tile=(1.5, 0.9))
    # roof: tar, parapet with coping, elevator penthouse, water/AC gear, antenna mast
    B.quad((x0, 0, TOP), (x1, 0, TOP), (x1, D, TOP), (x0, D, TOP), "tar", (4, 4))
    for w in footprint(x0, x1, 0, D): w.q(0, w.L, TOP, TOP + 0.9, 0, "brick2")
    inner_parapet(x0, x1, 0, D, TOP, 0.9, t=0.25)
    for (ax0, ax1, ay0, ay1) in ((x0, x1, 0, 0.25), (x0, x1, D - 0.25, D), (x0, x0 + 0.25, 0, D), (x1 - 0.25, x1, 0, D)):
        B.box(ax0 - 0.06, ax1 + 0.06, ay0 - 0.06, ay1 + 0.06, TOP + 0.9, TOP + 1.04, "concrete", skip=("bottom",))
    B.box(-3.2, 1.6, 5.5, 10.5, TOP, TOP + 3.4, "concrete", tile=(2, 2), skip=("bottom",))
    B.box(2.4, 5.6, 7.0, 10.6, TOP, TOP + 2.2, "brick2", tile=T, skip=("bottom",))
    ac_unit(-6.5, 3.0, TOP); ac_unit(6.8, 2.5, TOP)
    for (x, y) in ((-7, 11), (-2, 2.5), (7.5, 12)): vent(x, y, TOP)
    B.cyl((-2.5, 9.8, TOP + 3.4), (-2.5, 9.8, TOP + 7.5), 0.06, "galv", 6)
    for k in range(3):
        B.box(-2.8, -2.2, 9.75, 9.85, TOP + 5.6 + k * 0.6, TOP + 5.9 + k * 0.6, "galv")

# ------------------------------------------------------------------ towers courtyard (between A and B)
def court():
    """Fenced plaza between the towers: paths, lawn, benches, trees and lamps. Origin at the
    centre of the front fence line (on the street's back of sidewalk), extends +Y (south in three)."""
    W2, D = 15.5, 30.0
    B.quad((-W2, 0, 0.005), (W2, 0, 0.005), (W2, D, 0.005), (-W2, D, 0.005), "yard", (4, 4))
    def pave(x0, x1, y0, y1): B.quad((x0, y0, 0.03), (x1, y0, 0.03), (x1, y1, 0.03), (x0, y1, 0.03), "walk", (3, 3))
    pave(-1.6, 1.6, 0, D - 3); pave(-W2, W2, 13.0, 16.0); pave(-6, 6, 9.5, 19.5)
    # low iron fence along the street with a gate gap, and along the sides
    def fence(p0, p1, h=1.5):
        L = math.dist(p0, p1)
        B.quad((p0[0], p0[1], 0), (p1[0], p1[1], 0), (p1[0], p1[1], h), (p0[0], p0[1], h), "rail", uvs=[(0, 0), (L / 2, 0), (L / 2, 1), (0, 1)])
        n = max(1, int(L / 2.5))
        for i in range(n + 1):
            t = i / n; x = p0[0] + (p1[0] - p0[0]) * t; y = p0[1] + (p1[1] - p0[1]) * t
            B.box(x - 0.05, x + 0.05, y - 0.05, y + 0.05, 0, h + 0.12, "metal")
    fence((-W2, 0.3), (-1.8, 0.3)); fence((1.8, 0.3), (W2, 0.3))
    def bench(x, y, yaw):
        B.obox((x, y, 0.42), (1.8, 0.45, 0.07), yaw, "wood")
        B.obox((x - 0.75 * math.cos(yaw), y - 0.75 * math.sin(yaw), 0), (0.08, 0.45, 0.42), yaw, "metal")
        B.obox((x + 0.75 * math.cos(yaw), y + 0.75 * math.sin(yaw), 0), (0.08, 0.45, 0.42), yaw, "metal")
    for (x, y, yaw) in ((-4.5, 9.0, 0), (4.5, 9.0, 0), (-4.5, 20.0, math.pi), (4.5, 20.0, math.pi), (-9, 14.5, 0)):
        bench(x, y, yaw)
    def tree(x, y, h=6.5, r=2.5):
        B.cyl((x, y, 0), (x, y, h * 0.5), 0.17, "bark", 6, r1=0.11)
        zc = h * 0.5
        for k in range(3):
            a = k * math.pi / 3 + 0.2; dx, dy = math.cos(a) * r, math.sin(a) * r
            B.face([(x - dx, y - dy, zc - r * 0.3), (x + dx, y + dy, zc - r * 0.3), (x + dx, y + dy, zc + r * 1.5), (x - dx, y - dy, zc + r * 1.5)],
                   "leaves", [(0, 0), (1, 0), (1, 1), (0, 1)])
        B.face([(x - r, y - r, zc + r * 0.55), (x + r, y - r, zc + r * 0.55), (x + r, y + r, zc + r * 0.55), (x - r, y + r, zc + r * 0.55)],
               "leaves", [(0, 0), (1, 0), (1, 1), (0, 1)])
    for (x, y) in ((-9.5, 6.0), (9.0, 7.5), (-10.0, 23.0), (10.5, 22.0), (0.0, 25.5)): tree(x, y)
    for (x, y) in ((-3.0, 4.0), (3.0, 4.0), (-7.0, 17.0), (7.0, 12.0)):
        B.cyl((x, y, 0), (x, y, 3.6), 0.06, "metal", 6)
        B.box(x - 0.16, x + 0.16, y - 0.16, y + 0.16, 3.6, 3.95, "bulb")
    # a fenced half court at the back (render), chain-link, two backboards
    cx0, cx1, cy0, cy1 = -7.5, 7.5, 21.0, 29.5
    B.quad((cx0, cy0, 0.04), (cx1, cy0, 0.04), (cx1, cy1, 0.04), (cx0, cy1, 0.04), "asphalt", (4, 4))
    for (a, b) in (((cx0, cy0), (cx1, cy0)), ((cx1, cy0), (cx1, cy1)), ((cx1, cy1), (cx0, cy1)), ((cx0, cy1), (cx0, cy0))):
        L = math.dist(a, b)
        B.quad((a[0], a[1], 0), (b[0], b[1], 0), (b[0], b[1], 3.0), (a[0], a[1], 3.0), "mesh", uvs=[(0, 0), (L, 0), (L, 3), (0, 3)])
    for y, s in ((cy1 - 0.8, 1),):
        B.cyl((0, y + 0.6, 0), (0, y + 0.6, 3.2), 0.07, "metal", 6)
        B.box(-0.9, 0.9, y, y + 0.06, 2.9, 3.95, "paint_w")
    B.quad((-0.1, cy0, 0.05), (0.1, cy0, 0.05), (0.1, cy1, 0.05), (-0.1, cy1, 0.05), "paint_w")

# ------------------------------------------------------------------ stage 2 helpers
def sign_row(w, u0, u1, v0, v1, row, o=0.1, mat="shops", rows=4, depth=0.12):
    rv = 1 - row / rows
    w.box(u0 - 0.06, u1 + 0.06, v0 - 0.06, v1 + 0.06, 0, o - 0.005, "metal")
    w.q(u0, u1, v0, v1, o, mat, [(0, rv - 1 / rows + E), (1, rv - 1 / rows + E), (1, rv - E), (0, rv - E)])
def decal(w, u0, u1, v0, v1, row, o=0.02):
    """Graffiti on a wall: rows of south_graffiti.png (0 BACK STREET, 1 BS crown, 2 SOUTHSIDE MADE)."""
    r0 = 1 - (row + 1) / 3; r1 = 1 - row / 3
    w.q(u0, u1, v0, v1, o, "graffiti", [(0, r0), (1, r0), (1, r1), (0, r1)])
def door_solid(w, u0, u1, v0, v1, mat, r=0.12):
    P = w.P
    B.quad(P(u0, v0, -r), P(u1, v0, -r), P(u1, v1, -r), P(u0, v1, -r), mat, (1, 1))
    B.quad(P(u0, v0, 0), P(u0, v0, -r), P(u0, v1, -r), P(u0, v1, 0), "trim", (0.5, 0.5))
    B.quad(P(u1, v0, -r), P(u1, v0, 0), P(u1, v1, 0), P(u1, v1, -r), "trim", (0.5, 0.5))
    B.quad(P(u0, v1, -r), P(u1, v1, -r), P(u1, v1, 0), P(u0, v1, 0), "trim", (0.5, 0.5))
    w.box(u0 + 0.08, u1 - 0.08, v0 + 0.3, v1 - 0.55, -r, -r + 0.03, mat)          # raised panel
    w.box(u0 + 0.75 * (u1 - u0), u0 + 0.75 * (u1 - u0) + 0.06, v0 + 1.0, v0 + 1.06, -r, -r + 0.07, "galv")
def hip_roof(x0, x1, y0, y1, z, h, mat="shingle", ov=0.4):
    a, b, c, d = (x0 - ov, y0 - ov, z), (x1 + ov, y0 - ov, z), (x1 + ov, y1 + ov, z), (x0 - ov, y1 + ov, z)
    rl = (x1 - x0) / 2 - min((x1 - x0), (y1 - y0)) / 2
    if (x1 - x0) >= (y1 - y0):
        cy = (y0 + y1) / 2; r0, r1 = ((x0 + x1) / 2 - rl, cy, z + h), ((x0 + x1) / 2 + rl, cy, z + h)
        B.poly([a, b, r1, r0], mat, (2, 2)); B.poly([c, d, r0, r1], mat, (2, 2)); B.poly([b, c, r1], mat, (2, 2)); B.poly([d, a, r0], mat, (2, 2))
    else:
        cx = (x0 + x1) / 2; rl = (y1 - y0) / 2 - (x1 - x0) / 2
        r0, r1 = (cx, (y0 + y1) / 2 - rl, z + h), (cx, (y0 + y1) / 2 + rl, z + h)
        B.poly([b, c, r1, r0], mat, (2, 2)); B.poly([d, a, r0, r1], mat, (2, 2)); B.poly([a, b, r0], mat, (2, 2)); B.poly([c, d, r1], mat, (2, 2))
    B.quad(d, c, b, a, "roof", (2, 2))          # soffit underside
def gable_roof(x0, x1, y0, y1, z, h, mat="shingle", ov=0.35):
    """Ridge along Y (front gable facing -Y)."""
    cx = (x0 + x1) / 2
    for s in (-1, 1):
        ex = x1 + ov if s > 0 else x0 - ov
        ez = z - ov * h / ((x1 - x0) / 2)
        pts = [(ex, y0 - ov, ez), (cx, y0 - ov, z + h), (cx, y1 + ov, z + h), (ex, y1 + ov, ez)]
        if s > 0: pts = [pts[0], pts[3], pts[2], pts[1]]     # wound to face up and out
        B.poly(pts, mat, (2, 2))
        B.poly([(p[0], p[1], p[2] - 0.1) for p in reversed(pts)], "roof", (2, 2))
    for y, w in ((y0, Wall((x0, y0), (x1, y0))), (y1, Wall((x1, y1), (x0, y1)))):
        B.poly([w.P(0, z, 0), w.P(w.L, z, 0), w.P(w.L / 2, z + h, 0)], "brick", T)
def chain_fence(pts, h=1.2):
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b)
        B.quad((a[0], a[1], 0), (b[0], b[1], 0), (b[0], b[1], h), (a[0], a[1], h), "mesh", uvs=[(0, 0), (L, 0), (L, h), (0, h)])
        B.cyl((a[0], a[1], h), (b[0], b[1], h), 0.02, "galv", 5, caps=False)
        n = max(1, int(L / 2.4))
        for i in range(n + 1):
            t = i / n; B.cyl((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0), (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, h + 0.04), 0.03, "galv", 5)

# ------------------------------------------------------------------ rowhouses (4 connected units, render)
def rowhouses():
    UW, D, H = 5.0, 12.0, 10.4
    mats = ["brick", "brick2", "brick2", "brick"]
    doors = ["d_red", "d_green", "d_navy", "d_cream"]
    x0 = -2 * UW
    # side walls (left end and right end) and back
    Wall((x0, D), (x0, 0)).q(0, D, 0, H, 0, "brick")
    Wall((-x0, 0), (-x0, D)).q(0, D, 0, H, 0, "brick")
    bk = Wall((-x0, D), (x0, D)); bholes = []
    for i in range(4):
        for f in range(3):
            u = i * UW + 2.5; z = 1.2 + f * 3.1
            bholes.append((u - 0.6, u + 0.6, z + 0.6, z + 2.2))
    bk.solid(0, H, bholes, "brick2")
    for h in bholes: bk.opening(*h, win_kind(0.35), r=0.12, lintel=None)
    for i in range(4):
        ux = x0 + i * UW
        w = Wall((ux, 0), (ux + UW, 0))
        holes = [(0.55, 1.65, 1.35, 3.6), (2.3, 3.7, 1.7, 3.5)] if i % 2 == 0 else [(3.35, 4.45, 1.35, 3.6), (1.0, 2.6, 1.7, 3.5)]
        for f in (1, 2):
            z = 1.2 + f * 3.1
            holes += [(1.0, 2.0, z + 0.55, z + 2.35), (3.0, 4.0, z + 0.55, z + 2.35)]
        w.solid(1.0, H - 0.9, holes, mats[i])
        w.box(0, UW, 0, 1.0, 0, 0.1, "stone", tile=(1.2, 0.5))
        dh = holes[0]
        door_solid(w, dh[0], dh[1], dh[2], dh[3] - 0.45, doors[i])
        w.q(dh[0], dh[1], dh[3] - 0.45, dh[3], -0.12, "glass", quv(2))
        w.box(dh[0] - 0.12, dh[1] + 0.12, dh[3], dh[3] + 0.22, -0.02, 0.06, "stone")
        for h in holes[1:]: w.opening(*h, win_kind(0.45), r=0.14)
        for bu in (0.6, 3.4):
            w.flat_window(bu, bu + 1.0, 0.25, 0.75, 2)
        # cornice with dentils (render) and parapet; party-wall pilasters
        w.box(-0.02, UW + 0.02, H - 0.9, H - 0.55, 0, 0.32, mats[i])
        for k in range(9): w.box(0.15 + k * 0.55, 0.37 + k * 0.55, H - 1.12, H - 0.9, 0, 0.18, mats[i])
        w.solid(H - 0.55, H, [], mats[i])
        w.box(-0.02, UW + 0.02, H, H + 0.14, -0.02, 0.1, "stone")
        if i: w.box(-0.12, 0.12, 1.0, H, 0, 0.14, "brick2")
        # stoop: 5 steps up to the door, iron rails, wall lamp
        cu = (dh[0] + dh[1]) / 2; cx = ux + cu
        for k in range(5):
            B.box(cx - 0.62, cx + 0.62, -1.9 + k * 0.32, -1.58 + k * 0.32 if k < 4 else 0, 0, (k + 1) * 0.2, "stone", skip=("bottom",))
        for sx in (-0.62, 0.62): rail((cx + sx, -1.9, 0.2), (cx + sx, -0.2, 1.0), h=0.9)
        lamp(ux + (dh[1] + 0.35 if i % 2 == 0 else dh[0] - 0.35), -0.03, 2.9)
    B.quad((x0, 0, H - 0.05), (-x0, 0, H - 0.05), (-x0, D, H - 0.05), (x0, D, H - 0.05), "tar", (4, 4))
    inner_parapet(x0, -x0, 0, D, H - 0.05, 0.6, t=0.2)
    for k, (x, y) in enumerate(((-8.6, 6.0), (-3.0, 4.5), (3.1, 7.5), (8.4, 5.0))):
        B.box(x - 0.4, x + 0.4, y - 0.3, y + 0.3, H, H + 1.1, "brick")
    ac_unit(4.6, 9.0, H); vent(-5.5, 9.5, H)

# ------------------------------------------------------------------ two-flat (stacked porches, render SS-A10)
def two_flat(vacant=False):
    W2, D, H = 4.2, 12.0, 7.2
    front, right, back, left = footprint(-W2, W2, 0, D)
    holes = [(0.9, 2.5, 1.2, 3.0), (5.3, 6.3, 0.7, 3.0), (0.9, 2.5, 4.3, 6.1), (5.3, 6.3, 3.8, 6.1)]
    front.solid(0.7, H, holes)
    front.box(0, front.L, 0, 0.7, 0, 0.08, "stone", tile=(1.2, 0.5))
    k = 3 if vacant else None
    for h in (holes[0], holes[2]): front.opening(*h, k if k is not None else win_kind(0.45), r=0.14)
    for h in (holes[1], holes[3]):
        if vacant: front.opening(*h, 3, r=0.1, sill=None, lintel=None)
        else: door_solid(front, h[0], h[1], h[2], h[3], "d_cream" if h[2] > 2 else "d_red")
    for w in (right, left, back):
        n = 3 if w is not back else 2
        hs = []
        for f in range(2):
            for i in range(n):
                u = w.L * (i + 0.5) / n; z = 1.2 + f * 3.1
                hs.append((u - 0.5, u + 0.5, z, z + 1.7))
        w.solid(0.7, H, hs, "brick2" if w is back else "brick")
        w.box(0, w.L, 0, 0.7, 0, 0.08, "stone", tile=(1.2, 0.5))
        for h in hs: w.opening(*h, 3 if vacant and random.random() < 0.7 else win_kind(0.35), r=0.12, lintel=None)
    # stacked wooden porches with white rails, posts and a flat porch roof
    for z in (0.7, 3.8):
        B.box(-W2, W2, -2.2, 0, z - 0.15, z, "trim")
        for xx in (-W2 + 0.1, -1.0, 1.0, W2 - 0.1): B.box(xx - 0.1, xx + 0.1, -2.15, -1.95, z, z + 3.1, "trim")
        for a, b in (((-W2, -1.0), (1.0, W2)) if z < 1 else ((-W2, W2),)):      # open at the steps
            B.box(a, b, -2.15, -2.05, z + 0.9, z + 1.0, "trim")
        for i in range(17):
            xx = -W2 + 0.25 + i * 0.5
            if -0.6 < xx < 0.6 and z < 1: continue
            B.box(xx - 0.03, xx + 0.03, -2.12, -2.08, z, z + 0.9, "trim")
    B.box(-W2 + 0.05, W2 - 0.05, -2.15, 0, 0, 0.55, "stone", skip=("top", "bottom"))      # the porch stands on a base
    B.box(-W2 - 0.1, W2 + 0.1, -2.35, 0, 6.9, 7.05, "trim")
    for kk in range(4): B.box(-0.6, 0.6, -2.2 - (kk + 1) * 0.3, -2.2 - kk * 0.3, 0, 0.7 - kk * 0.17, "stone", skip=("bottom",))
    for w in footprint(-W2, W2, 0, D): w.q(0, w.L, H, H + 0.6, 0, "brick")
    B.quad((-W2, 0, H), (W2, 0, H), (W2, D, H), (-W2, D, H), "tar", (4, 4))
    inner_parapet(-W2, W2, 0, D, H, 0.6, t=0.2)
    front.box(-0.05, front.L + 0.05, H + 0.6, H + 0.72, -0.02, 0.1, "stone")
    if vacant: decal(front, 0.6, 3.0, 2.0, 3.2, 1)

# ------------------------------------------------------------------ bungalow / vacant / bando (render SS-A09, A11, A12)
def bungalow(kind="home"):
    W2, D, EAVE = 4.6, 11.0, 3.3
    front, right, back, left = footprint(-W2, W2, 0, D)
    holes = [(1.0, 2.6, 1.0, 2.5), (3.95, 5.25, 0.55, 2.75), (6.6, 8.2, 1.0, 2.5)]
    front.solid(0.55, EAVE, holes)
    front.box(0, front.L, 0, 0.55, 0, 0.08, "stone", tile=(1.2, 0.5))
    board = kind != "home"
    for h in (holes[0], holes[2]): front.opening(*h, 3 if board else win_kind(0.5), r=0.12)
    if board: front.opening(*holes[1], 3, r=0.1, sill=None, lintel=None)
    else:
        door_solid(front, *holes[1], "d_navy" if random.random() < 0.5 else "d_red")
        front.bars(holes[1][0], holes[1][1], holes[1][2], holes[1][3], o=0.05, n=6)
    for w in (right, left, back):
        n = 3 if w is not back else 2
        hs = [(w.L * (i + 0.5) / n - 0.5, w.L * (i + 0.5) / n + 0.5, 1.0, 2.4) for i in range(n)]
        w.solid(0.55, EAVE, hs, "brick")
        w.box(0, w.L, 0, 0.55, 0, 0.08, "stone", tile=(1.2, 0.5))
        for h in hs: w.opening(*h, 3 if board and random.random() < 0.8 else win_kind(0.35), r=0.12, lintel=None)
    if kind == "home":
        hip_roof(-W2, W2, -2.6, D, EAVE, 2.4)       # one roof carries over the porch (render)
        # deep front porch: brick piers with stone caps under the roof edge, steps, chain-link yard
        B.box(-W2, W2, -2.6, 0, 0, 0.55, "concrete")
        for xx in (-W2 + 0.3, -1.4, 1.4, W2 - 0.3):
            B.box(xx - 0.3, xx + 0.3, -2.5, -1.9, 0.55, 1.6, "brick"); B.box(xx - 0.14, xx + 0.14, -2.34, -2.06, 1.6, EAVE - 0.3, "trim")
        B.box(-W2, W2, -2.62, -2.38, EAVE - 0.3, EAVE, "trim")
    else:
        gable_roof(-W2, W2, 0, D, EAVE, 2.6, mat="shingle")
        B.box(-1.5, 1.5, -1.6, 0, 0, 0.55, "concrete")
        B.box(-1.6, 1.6, -1.7, 0, 2.85, 3.0, "rust")
        if kind == "bando":
            # the tags face the street (owner review 2026-12-02): BACK STREET across the front gable,
            # the BS crown on the boarded window, SOUTHSIDE MADE small on one side
            decal(front, 2.5, 6.7, 3.45, 4.45, 0, o=0.03); decal(front, 5.9, 8.9, 0.7, 2.6, 1)
            decal(right, 2.5, 8.5, 0.9, 2.3, 2)
            B.obox((-2.8, -3.5, 0), (1.1, 0.8, 0.5), 0.3, "wood"); B.obox((3.0, -4.0, 0), (0.6, 0.6, 0.9), 0.0, "tire")
    for kk in range(3): B.box(-0.7, 0.7, -2.6 - (kk + 1) * 0.3, -2.6 - kk * 0.3, 0, 0.55 - kk * 0.17, "stone", skip=("bottom",)) if kind == "home" else None
    chain_fence([(-W2 - 0.6, -5.4), (-1.0, -5.4)]); chain_fence([(1.0, -5.4), (W2 + 0.6, -5.4)])
    chain_fence([(-W2 - 0.6, -5.4), (-W2 - 0.6, 1.0)]); chain_fence([(W2 + 0.6, -5.4), (W2 + 0.6, 1.0)])
    B.quad((-W2 - 0.6, -5.4, 0.01), (W2 + 0.6, -5.4, 0.01), (W2 + 0.6, 0, 0.01), (-W2 - 0.6, 0, 0.01), "yard", (4, 4))

# ------------------------------------------------------------------ Hard Times Rd shops
def storefront(sign_row_i, W2, D, H, holes, wins, door_u, bars=True, two_storey=False, boarded=False):
    front, right, back, left = footprint(-W2, W2, 0, D)
    front.solid(0.0, H, holes)
    for h in wins:
        if boarded:
            front.opening(*h, 3, r=0.25, sill="concrete", lintel=None)
        elif BID in INTERIOR:       # one rendered room across all the front windows (interiors.py FRONT band)
            v0r, v1r = INTERIOR_BAND[BID]
            U = lambda u: u / front.L; V = lambda v: (v - v0r) / (v1r - v0r)
            front.opening(*h, 0, r=0.25, mat="shopwin", sill="concrete", lintel=None,
                          uvs=[(U(h[0]), V(h[2])), (U(h[1]), V(h[2])), (U(h[1]), V(h[3])), (U(h[0]), V(h[3]))])
        else:
            front.opening(*h, 0 if random.random() < 0.6 else 2, r=0.25, sill="concrete", lintel=None)
        if bars: front.bars(h[0], h[1], h[2], h[3], o=0.06)
    du = door_u
    if boarded:     # steel shutter pulled down over the door
        front.opening(du[0], du[1], 0.0, 2.3, 0, r=0.1, mat="rollup", sill=None, lintel=None, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    else:
        front.opening(du[0], du[1], 0.0, 2.3, 1 if bars else 2, r=0.3, mat="door", sill=None, lintel=None)
    for w in (right, left):
        hs = [(w.L * 0.5 - 0.6, w.L * 0.5 + 0.6, 1.2, 2.4)] if not two_storey else [(w.L * (i + 0.5) / 3 - 0.55, w.L * (i + 0.5) / 3 + 0.55, 4.1, 5.8) for i in range(3)]
        w.solid(0, H, hs, "brick2"); [w.opening(*h, 2, r=0.12, lintel=None) for h in hs]
    back.solid(0, H, [(back.L / 2 - 0.5, back.L / 2 + 0.5, 0, 2.1)], "brick2")
    back.opening(back.L / 2 - 0.5, back.L / 2 + 0.5, 0, 2.1, 2, r=0.08, mat="door", sill=None, lintel=None)
    B.quad((-W2, 0, H), (W2, 0, H), (W2, D, H), (-W2, D, H), "tar", (4, 4))
    for w in footprint(-W2, W2, 0, D): w.q(0, w.L, H, H + 0.7, 0, "brick")
    inner_parapet(-W2, W2, 0, D, H, 0.7, t=0.25)
    front.box(-0.06, front.L + 0.06, H + 0.7, H + 0.84, -0.03, 0.12, "concrete")
    front.box(-0.04, front.L + 0.04, 0, 0.45, 0, 0.06, "concrete", tile=(1.5, 0.5))
    ac_unit(-W2 + 2.2, D - 2.5, H); vent(W2 - 1.5, D - 3, H)
    return front
def food_mart():
    W2, D, H = 6.5, 14.0, 7.6
    wins = [(0.6, 4.6, 0.6, 2.7), (6.4, 9.6, 0.6, 2.7)]; du = (4.9, 6.1)
    up = [(1.2, 2.4, 4.3, 6.2), (3.6, 4.8, 4.3, 6.2), (8.2, 9.4, 4.3, 6.2), (10.6, 11.8, 4.3, 6.2)]
    holes = wins + [(du[0], du[1], 0, 2.3), (10.2, 12.4, 0.9, 2.3)] + up
    f = storefront(0, W2, D, H, holes, wins, du, two_storey=True)
    f.opening(10.2, 12.4, 0.9, 2.3, 1, r=0.12, sill="concrete", lintel=None)
    for h in up: f.opening(*h, win_kind(0.45), r=0.14)
    f.box(-0.05, f.L + 0.05, 2.95, 3.6, 0, 0.12, "concrete")
    # red awning with the sign above it (render), cornice and ATM panel
    B.poly([(-W2 - 0.1, 0, 3.0), (W2 + 0.1, 0, 3.0), (W2 + 0.1, -1.3, 2.55), (-W2 - 0.1, -1.3, 2.55)][::-1], "awning")
    B.poly([(-W2 - 0.1, -1.3, 2.55), (W2 + 0.1, -1.3, 2.55), (W2 + 0.1, -1.3, 2.25), (-W2 - 0.1, -1.3, 2.25)][::-1], "awning")
    sign_row(f, 1.0, 12.0, 3.05, 3.85, 0, o=0.2)
    f.box(10.4, 12.2, 1.0, 2.2, 0, 0.18, "galv")
    f.box(-0.08, f.L + 0.08, H - 0.5, H, 0, 0.3, "concrete")
def liquor():
    W2, D, H = 5.2, 12.0, 4.6
    wins = [(0.5, 3.9, 0.5, 2.6), (6.5, 9.9, 0.5, 2.6)]; du = (4.4, 6.0)
    f = storefront(1, W2, D, H, wins + [(du[0], du[1], 0, 2.3)], wins, du)
    sign_row(f, 0.8, 9.6, 3.0, 4.1, 1, o=0.15)
    for u in (1.4, 5.2, 9.0): lamp(-W2 + u, -0.2, 4.15)
    f.box(-0.05, f.L + 0.05, 2.7, 2.95, 0, 0.5, "metal")
    decal(f, 0.1, 1.3, 0.5, 1.6, 1, o=0.05)
def gym():
    W2, D, H = 7.0, 16.0, 5.2
    wins = [(0.8, 5.4, 0.9, 3.0), (8.6, 13.2, 0.9, 3.0)]; du = (6.2, 7.8)
    f = storefront(3, W2, D, H, wins + [(du[0], du[1], 0, 2.3)], wins, du, bars=False)
    sign_row(f, 2.0, 12.0, 3.4, 4.4, 3, o=0.15)
    for u in (2.5, 7.0, 11.5): lamp(-W2 + u, -0.2, 4.7)
def vacant_store():
    """Closed-down corner store on the Hard Times Rd shop row: boarded windows, shutter down, the
    old sign band tagged BACK STREET. Same frontage line as the open shops beside it."""
    W2, D, H = 6.0, 12.0, 4.8
    wins = [(0.6, 4.6, 0.6, 2.7), (7.4, 11.4, 0.6, 2.7)]; du = (5.2, 6.8)
    f = storefront(None, W2, D, H, wins + [(du[0], du[1], 0, 2.3)], wins, du, bars=False, boarded=True)
    f.box(0.5, 11.5, 3.1, 4.05, 0, 0.12, "metal")
    decal(f, 1.0, 11.0, 3.15, 4.0, 0, o=0.13)
    decal(f, 1.0, 4.2, 0.9, 2.4, 1, o=0.03)
    lamp(-W2 + 0.4, -0.05, 3.0)
def auto_repair():
    """Garage from the owner's render: three roll-up bays, a steel door, sign panel, clerestory windows."""
    W2, D, H = 9.0, 14.0, 5.4
    front, right, back, left = footprint(-W2, W2, 0, D)
    bays = [(3.0, 7.0, 0, 3.8), (7.6, 11.6, 0, 3.8), (12.2, 16.2, 0, 3.8)]
    holes = bays + [(0.8, 1.9, 0, 2.2), (3.2, 6.0, 4.2, 4.9), (13.2, 16.0, 4.2, 4.9)]
    front.solid(0, H, holes)
    for h in bays:
        P = front.P; r = 0.25
        B.quad(P(h[0], 0, -r), P(h[1], 0, -r), P(h[1], h[3], -r), P(h[0], h[3], -r), "rollup", uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
        B.quad(P(h[0], 0, 0), P(h[0], 0, -r), P(h[0], h[3], -r), P(h[0], h[3], 0), "concrete", (0.5, 0.5))
        B.quad(P(h[1], 0, -r), P(h[1], 0, 0), P(h[1], h[3], 0), P(h[1], h[3], -r), "concrete", (0.5, 0.5))
        B.quad(P(h[0], h[3], -r), P(h[1], h[3], -r), P(h[1], h[3], 0), P(h[0], h[3], 0), "concrete", (0.5, 0.5))
        front.box(h[1], h[1] + 0.6, 0, 0.9, 0, 0.08, "concrete") if h[1] < 16 else None
    front.opening(0.8, 1.9, 0, 2.2, 2, r=0.08, mat="door", sill=None, lintel=None)
    for h in holes[4:]: front.opening(*h, 2, r=0.1, lintel=None)
    sign_row(front, 6.6, 12.4, 4.0, 5.15, 2, o=0.12)
    lamp(-W2 + 1.35, -0.05, 2.5)
    for w in (right, left):
        hs = [(w.L * (i + 0.5) / 3 - 0.8, w.L * (i + 0.5) / 3 + 0.8, 3.4, 4.5) for i in range(3)]
        w.solid(0, H, hs, "brick"); [w.opening(*h, 2, r=0.1, lintel=None) for h in hs]
        w.box(-0.02, w.L + 0.02, 1.5, 1.85, 0, 0.03, "awning")
    back.solid(0, H, [], "brick2")
    B.quad((-W2, 0, H), (W2, 0, H), (W2, D, H), (-W2, D, H), "tar", (4, 4))
    for w in footprint(-W2, W2, 0, D): w.q(0, w.L, H, H + 0.5, 0, "brick")
    inner_parapet(-W2, W2, 0, D, H, 0.5, t=0.25)
    for w in footprint(-W2, W2, 0, D): w.box(-0.06, w.L + 0.06, H + 0.5, H + 0.66, -0.03, 0.14, "concrete")
    ac_unit(-5.0, 4.0, H); vent(5, 10, H); vent(-2, 11, H, r=0.25, h=0.4)
    B.quad((-W2 - 1, -6, 0.01), (W2 + 1, -6, 0.01), (W2 + 1, 0, 0.01), (-W2 - 1, 0, 0.01), "concrete", (3, 3))
    for (x, y) in ((-8.6, -1.0), (-8.0, -0.9), (-8.3, -1.6)): B.cyl((x, y, 0), (x, y, 0.25), 0.36, "tire", 12)

# ------------------------------------------------------------------ The Court, The Lot, Back Street wall
def the_court():
    """Full red court behind a chain-link fence (district plan). Origin at the centre of the street fence."""
    W2, D = 15.5, 19.0
    B.quad((-W2, 0.4, 0.04), (W2, 0.4, 0.04), (W2, D, 0.04), (-W2, D, 0.04), "court", (4, 4))
    ln = lambda x0, y0, x1, y1: B.quad((x0, y0, 0.05), (x1, y0, 0.05), (x1, y1, 0.05), (x0, y1, 0.05), "paint_w")
    ln(-14, 2.0, 14, 2.1); ln(-14, 17.3, 14, 17.4); ln(-14, 2.0, -13.9, 17.4); ln(13.9, 2.0, 14, 17.4); ln(-0.05, 2.0, 0.05, 17.4)
    for s in (-1, 1):
        x = s * 13.0
        B.cyl((x + s * 1.3, 9.7, 0), (x + s * 1.3, 9.7, 3.4), 0.08, "metal", 6)
        B.box(x - 0.05 + s * 0.2, x + 0.05 + s * 0.2, 8.8, 10.6, 2.8, 3.9, "paint_w")
        B.cyl((x - s * 0.1, 9.7, 3.05), (x - s * 0.5, 9.7, 3.05), 0.02, "awning", 5)
        ln(x - s * 5.0 if s > 0 else x, 7.8, x if s > 0 else x - s * 5.0, 7.9); ln(x - s * 5.0 if s > 0 else x, 11.5, x if s > 0 else x - s * 5.0, 11.6)
    chain_fence([(-W2, 0.4), (-1.2, 0.4)], 3.0); chain_fence([(1.2, 0.4), (W2, 0.4)], 3.0)
    chain_fence([(W2, 0.4), (W2, D), (-W2, D), (-W2, 0.4)], 3.0)
    for x in (-8.0, 8.0):
        B.box(x - 1, x + 1, 19.4, 19.85, 0, 0.45, "wood"); B.box(x - 1, x + 1, 19.85, 20.0, 0.45, 0.95, "wood")
def the_lot():
    """Fenced vacant lot with junk: a stripped car, tires, pallets, a burn barrel. Origin at the street fence."""
    W2, D = 14.0, 26.0
    B.quad((-W2, 0.3, 0.02), (W2, 0.3, 0.02), (W2, D, 0.02), (-W2, D, 0.02), "gravel", (5, 5))
    chain_fence([(-W2, 0.3), (-3.0, 0.3)], 2.0); chain_fence([(3.0, 0.3), (W2, 0.3)], 2.0)
    chain_fence([(W2, 0.3), (W2, D), (-W2, D), (-W2, 0.3)], 2.0)
    def car(x, y, yaw):
        B.obox((x, y, 0.32), (4.6, 1.8, 0.62), yaw, "carpaint")
        B.obox((x - 0.3 * math.cos(yaw), y - 0.3 * math.sin(yaw), 0.94), (2.4, 1.6, 0.5), yaw, "rust")
        for (dx, dy) in ((1.5, 0.95), (-1.5, 0.95), (1.5, -0.95)):
            cx = x + dx * math.cos(yaw) - dy * math.sin(yaw); cy = y + dx * math.sin(yaw) + dy * math.cos(yaw)
            B.cyl((cx - 0.12 * math.sin(yaw), cy + 0.12 * math.cos(yaw) * 0, 0.34), (cx, cy, 0.34), 0.34, "tire", 10) if False else B.obox((cx, cy, 0.0), (0.7, 0.24, 0.62), yaw, "tire")
        B.obox((x + 1.5 * math.cos(yaw) + 0.95 * math.sin(yaw), y + 1.5 * math.sin(yaw) - 0.95 * math.cos(yaw), 0.0), (0.5, 0.4, 0.22), yaw, "concrete")
    car(-6.0, 10.0, 0.35); car(5.5, 17.0, -0.6)
    for (x, y) in ((8.0, 6.0), (8.6, 6.5), (8.2, 7.2), (-10.5, 20.0)): B.cyl((x, y, 0), (x, y, 0.28), 0.38, "tire", 10)
    for (x, y, a) in ((-9.0, 4.0, 0.2), (-8.6, 4.3, 0.25)): B.obox((x, y, 0), (1.2, 1.0, 0.15), a, "wood")
    B.cyl((1.0, 14.0, 0), (1.0, 14.0, 0.9), 0.3, "rust", 10)
    for k in range(10):
        x, y = random.uniform(-W2 + 1, W2 - 1), random.uniform(1, D - 1); sz = random.uniform(0.3, 0.6)
        for ang in (0.0, math.pi / 2):
            dx, dy = math.cos(ang) * 0.6 * sz, math.sin(ang) * 0.6 * sz
            B.face([(x - dx, y - dy, 0.0), (x + dx, y + dy, 0.0), (x + dx, y + dy, 0.9 * sz), (x - dx, y - dy, 0.9 * sz)], "grass", [(0, 0), (1, 0), (1, 1), (0, 1)])
def back_street_wall():
    """Abandoned two-storey brick building, boarded, with the big BACK STREET piece (district plan)."""
    W2, D, H = 9.0, 13.0, 7.0
    front, right, back, left = footprint(-W2, W2, 0, D)
    holes = [(1.5 + i * 3.0, 2.7 + i * 3.0, 1.0, 2.6) for i in range(5)] + [(1.5 + i * 3.0, 2.7 + i * 3.0, 4.2, 5.8) for i in range(5)] + [(16.0, 17.2, 0, 2.2)]
    front.solid(0, H, holes, "brick2")
    for h in holes[:-1]: front.opening(*h, 3 if random.random() < 0.8 else 2, r=0.12, lintel=None)
    front.opening(*holes[-1], 3, r=0.1, mat="glass", sill=None, lintel=None)
    decal(front, 0.6, 14.5, 2.6, 4.4, 0, o=0.03)
    for w in (right, left):
        w.solid(0, H, [], "brick2"); decal(w, 0.6, w.L - 0.6, 1.0, 5.4, 1 if w is right else 2)
    back.solid(0, H, [], "brick2")
    B.quad((-W2, 0, H), (W2, 0, H), (W2, D, H), (-W2, D, H), "tar", (4, 4))
    for w in footprint(-W2, W2, 0, D): w.q(0, w.L, H, H + 0.5, 0, "brick2")
    inner_parapet(-W2, W2, 0, D, H, 0.5, t=0.25)
    # the roof carries the crown and BACK STREET, so it reads from the overview camera (district plan)
    B.quad((-7.5, 2.0, H + 0.02), (7.5, 2.0, H + 0.02), (7.5, 11.0, H + 0.02), (-7.5, 11.0, H + 0.02), "graffiti", uvs=[(0, 2 / 3), (1, 2 / 3), (1, 1), (0, 1)])

{"church": church, "community-center": community_center, "tower-a": lambda: tower(15),
 "tower-b": lambda: tower(13), "towers-court": court, "rowhouses": rowhouses,
 "two-flat": two_flat, "two-flat-vacant": lambda: two_flat(True), "bungalow": bungalow,
 "vacant-house": lambda: bungalow("vacant"), "bando": lambda: bungalow("bando"),
 "food-mart": food_mart, "vacant-store": vacant_store, "liquor": liquor, "gym": gym, "auto-repair": auto_repair,
 "the-court": the_court, "the-lot": the_lot, "back-street-wall": back_street_wall}[BID]()
B.finish()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
