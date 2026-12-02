"""Southside landmarks (headless Blender 5.x via bpy): python southside.py -- <id> <out.blend>

ids: church, community-center, tower-a, tower-b, towers-court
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
reset(); random.seed({"church": 1, "community-center": 2, "tower-a": 3, "tower-b": 4, "towers-court": 5}[BID])

M = {
    "brick": material("SS_RedBrick", "brick_albedo.png", rough=0.9, normal="brick_normal.png", tint=srgb("ffd2c2")),
    "brick2": material("SS_DarkBrick", "brick_albedo.png", rough=0.9, normal="brick_normal.png", tint=srgb("d8aa98")),
    "stone": material("SS_Limestone", "concrete_albedo.png", rough=0.85, normal="concrete_normal.png", tint=srgb("ffffff")),
    "rustic": material("SS_DarkStone", "concrete_albedo.png", rough=0.9, normal="concrete_normal.png", tint=srgb("7a7a7e")),
    "concrete": material("R_Concrete", "concrete_albedo.png", rough=0.92, normal="concrete_normal.png"),
    "roof": material("R_Roof", "roof_albedo.png", rough=0.95, tint=srgb("8a6a58")),
    "tar": material("SS_TarRoof", "roof_albedo.png", rough=0.97, tint=srgb("7c7c80")),
    "shingle": material("SS_Shingles", "shingles.png", rough=0.95, tint=srgb("a49a96")),
    "glass": material("SS_Window", "windows_atlas.png", rough=0.15, emissive="windows_emissive.png", emit_strength=0.0),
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
    "leaves": material("SS_Leaves", "leaves.png", rough=0.9, alpha=True),
    "grass": material("S_Grass", "grass_card.png", rough=0.9, alpha=True),
}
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
    def opening(self, u0, u1, v0, v1, kind, r=0.18, mat="glass", reveal="brick", sill="stone", lintel="stone"):
        """Recessed window/door: reveals, glass or door at depth r, stone sill and lintel."""
        P = self.P
        B.quad(P(u0, v0, -r), P(u1, v0, -r), P(u1, v1, -r), P(u0, v1, -r), mat, uvs=quv(kind))
        B.quad(P(u0, v0, 0), P(u0, v0, -r), P(u0, v1, -r), P(u0, v1, 0), reveal, (0.5, 0.5))
        B.quad(P(u1, v0, -r), P(u1, v0, 0), P(u1, v1, 0), P(u1, v1, -r), reveal, (0.5, 0.5))
        B.quad(P(u0, v1, -r), P(u1, v1, -r), P(u1, v1, 0), P(u0, v1, 0), reveal, (0.5, 0.5))
        if mat == "glass":
            B.quad(P(u0, v0, 0), P(u1, v0, 0), P(u1, v0, -r), P(u0, v0, -r), reveal, (0.5, 0.5))
        if sill: self.box(u0 - 0.06, u1 + 0.06, v0 - 0.1, v0, -0.02, 0.07, sill)
        if lintel: self.box(u0 - 0.1, u1 + 0.1, v1, v1 + 0.2, -0.02, 0.04, lintel)
    def flat_window(self, u0, u1, v0, v1, kind, o=0.012):
        self.q(u0, u1, v0, v1, o, "glass", quv(kind))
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
def stairs(cx, w, y_front, n, rise=0.17, run=0.3, mat="stone"):
    """Front stoop rising toward the building (+Y); y_front is the outer edge."""
    for i in range(n):
        y = y_front + i * run
        B.box(cx - w / 2, cx + w / 2, y, y_front + n * run + 0.6, 0, (i + 1) * rise, mat, skip=("bottom",))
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
        if s < 0: pts = [pts[0], pts[3], pts[2], pts[1]]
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
    holes = [(2.2, 6.6, 0.0, 3.3), (2.2, 6.6, F1 + 0.9, F2 + 2.8)]
    bw.solid(0, BT, holes, "stone")
    bw.opening(2.2, 6.6, 0.0, 3.3, 2, r=0.35, reveal="stone", sill=None, lintel=None)
    bw.opening(2.2, 6.6, F1 + 0.9, F2 + 2.8, win_kind(0.6), r=0.25, reveal="stone", sill="stone", lintel=None)
    for u in (3.65, 5.15):
        bw.box(u - 0.06, u + 0.06, F1 + 0.9, F2 + 2.8, -0.25, -0.2, "metal")
        bw.box(u - 0.04, u + 0.04, 0, 3.3, -0.35, -0.3, "metal")
    bw.box(2.2, 6.6, 2.35, 2.45, -0.35, -0.3, "metal"); bw.box(2.2, 6.6, F2 - 0.1, F2 + 0.1, -0.25, -0.2, "metal")
    for u in (0.0, 7.45):
        bw.box(u, u + 1.35, 0, BT, 0, 0.22, "stone")
    bw.box(-0.2, bw.L + 0.2, BT, BT + 0.35, 0, 0.3, "stone")
    for (pa, pb) in (((-4.4, 0.0), (-4.4, -0.7)), ((4.4, -0.7), (4.4, 0.0))):
        Wall(pa, pb).solid(0, BT, [], "stone")
    B.quad((-4.4, -0.7, BT), (4.4, -0.7, BT), (4.4, 0.0, BT), (-4.4, 0.0, BT), "stone")
    sign_panel(bw, 1.75, 7.05, F2 + 3.05, F2 + 3.95, 0, o=0.08)
    lamp(-2.05, -0.92, 2.1); lamp(2.05, -0.92, 2.1)
    stairs(0, 6.4, -3.1, 4)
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
    holes = [(8.3, 10.7, 0, 3.0)] + [(u - 0.7, u + 0.7, 0.9, 2.7) for u in cols if abs(u - 9.5) > 2]
    for f in range(1, floors):
        z = G + (f - 1) * FH
        for u in cols: holes.append((u - 0.65, u + 0.65, z + 0.75, z + 2.35))
        holes.append((8.9, 10.1, z + 0.05, z + 2.35))         # balcony door
    front.solid(0, TOP, holes, "brick2")
    front.opening(8.3, 10.7, 0, 3.0, 2, r=0.6, mat="door", reveal="concrete", sill=None, lintel=None)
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
    stairs(0, 3.6, -2.4, 3)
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
    front.box(-0.04, front.L + 0.04, 0, 0.9, 0, 0.05, "concrete", tile=(1.5, 0.9))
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
    def tree(x, y, h=6.5, r=2.6):
        B.cyl((x, y, 0), (x, y, h * 0.55), 0.17, "bark", 6, r1=0.11)
        for k in range(5):
            a = k * math.pi / 5; zc = h * 0.55 + (k % 2) * 0.6
            dx, dy = math.cos(a) * r, math.sin(a) * r
            B.face([(x - dx, y - dy, zc - r * 0.5), (x + dx, y + dy, zc - r * 0.5), (x + dx, y + dy, zc + r * 1.1), (x - dx, y - dy, zc + r * 1.1)],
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

{"church": church, "community-center": community_center, "tower-a": lambda: tower(15),
 "tower-b": lambda: tower(13), "towers-court": court}[BID]()
B.finish()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
