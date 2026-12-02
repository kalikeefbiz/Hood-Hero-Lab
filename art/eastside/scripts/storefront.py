"""Eastside (Rio Gabriel) storefront & stucco walk-up builder from measured front elevation.

python storefront.py -- <buildings.json> <id> <out.blend>

Reuses art/strip/scripts/lib3d.py and the exact Reservoir coordinate conventions:
- X along frontage (centered on 0), front face at y=0 looking toward -Y (+Z in three.js), Z up.
- Extends Reservoir storefront.py with stepped parapets, terracotta barrel-tile coping,
  real 3D window security bars, sloped awning side returns, backlit sign panels,
  recessed 2-story arcades/balconies with iron railings & hanging banners, and lanterns.
"""
import sys, os, json, math

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "art", "strip", "scripts"))

import bpy
from lib3d import Builder, material, srgb, reset

args = sys.argv[sys.argv.index("--") + 1:]
SPEC, BID, OUT = args[0], args[1], args[2]
s = json.load(open(SPEC))[BID]
reset()

L, R, G, PPM, D = s["L"], s["R"], s["G"], s["ppm"], s["depth"]
if "steps" in s:
    STEPS = [(st[0], st[1], st[2]) for st in s["steps"]]
    TOP = min(st[2] for st in STEPS)
else:
    TL = s.get("Tl", s.get("T"))
    TR = s.get("Tr", s.get("T"))
    TOP = min(TL, TR)
    STEPS = None

CX = (L + R) / 2.0
X = lambda px: (px - CX) / PPM
Z = lambda py: (G - py) / PPM
W0, W1 = X(L), X(R)

if STEPS:
    STEP_M = [(X(a), X(b), Z(t)) for a, b, t in STEPS]
    HL = STEP_M[0][2]
    HR = STEP_M[-1][2]
    HMAX = max(h for _, _, h in STEP_M)
    HMIN = min(h for _, _, h in STEP_M)
else:
    HL, HR = Z(TL), Z(TR)
    HMAX, HMIN = max(HL, HR), min(HL, HR)

def roof_z(x):
    if STEPS:
        for xa, xb, h in STEP_M:
            if xa - 1e-4 <= x <= xb + 1e-4:
                return h
        return HMIN
    t = (x - W0) / (W1 - W0)
    return HL + (HR - HL) * t

def fuv(x, z):
    px = CX + x * PPM
    py = G - z * PPM
    return ((px - L) / (R - L), 1.0 - (py - TOP) / (G - TOP))

N = s["name"]
M = {
    "facade": material(N + "_Facade", f"{BID}_atlas.png", rough=0.88, emissive=f"{BID}_emissive.png", emit_strength=0.0),
    "glass": material(N + "_Window", f"{BID}_atlas.png", rough=0.16, emissive=f"{BID}_emissive.png", emit_strength=0.0),
    "side": material(N + "_Side", f"{BID}_side.png", rough=0.90),
    "roof": material("R_Roof", "roof_albedo.png", rough=0.95),
    "concrete": material("R_Concrete", "concrete_albedo.png", rough=0.92, normal="concrete_normal.png"),
    "terracotta": material("E_Terracotta", color=srgb("a95738"), rough=0.78),
    "terracotta_dark": material("E_TerracottaDark", color=srgb("7a3c24"), rough=0.84),
    "metal": material("R_DarkMetal", color=srgb("2b2d30"), rough=0.5, metal=0.7),
    "galv": material("R_Galvanized", color=srgb("8d9093"), rough=0.4, metal=0.85),
    "rust": material("R_RustMetal", color=srgb("6b4a35"), rough=0.75, metal=0.5),
    "yellow": material("R_SafetyYellow", color=srgb("d3a62a"), rough=0.55),
    "rubber": material("R_Rubber", color=srgb("1c1c1d"), rough=0.85),
    "under": material(N + "_Underside", color=srgb("3a2a24"), rough=0.9),
    "bulb": material("R_Bulb", color=srgb("ffe2a8"), rough=0.3, emit_color=(1.0, 0.82, 0.55), emit_strength=4.0),
}
if "banner_crop" in s:
    M["banner"] = material(N + "_Banner", f"{BID}_banner.png", rough=0.84)
B = Builder(M)
B.use(N)

def fquad(pts, mat="facade"):
    B.face(pts, mat, [fuv(p[0], p[2]) for p in pts])

def fbox(x0, x1, y0, y1, z0, z1, side="metal", top="metal", bottom=None):
    fquad([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)])
    B.box(x0, x1, y0, y1, z0, z1, side, tile=(1, 1), skip=("front", "back"),
          mats={"top": top, "bottom": bottom or side})

# ---------------------------------------------------------------- front wall with holes & stepped parapet
ops = [dict(o, x0=X(o["r"][0]), x1=X(o["r"][1]), z0=Z(o["r"][3]), z1=Z(o["r"][2])) for o in s["openings"]]
for o in ops:
    o["z0"] = max(0.0, o["z0"]) if o["z0"] < 0.03 else o["z0"]

step_xs = [xa for xa, _, _ in STEP_M] + [xb for _, xb, _ in STEP_M] if STEPS else []
tarp_band = None
if "tarp" in s:
    tr = s["tarp"]["r"]
    tarp_band = (max(W0, X(tr[0])), min(W1, X(tr[1])), Z(tr[3]), Z(tr[2]))
xs = sorted({W0, W1, *step_xs, *( [tarp_band[0], tarp_band[1]] if tarp_band else [] ), *[o["x0"] for o in ops], *[o["x1"] for o in ops]})
ztop_op = max(o["z1"] for o in ops)
zs_set = {0.0, ztop_op, *[o["z0"] for o in ops], *[o["z1"] for o in ops]}
if tarp_band:
    zs_set.update([tarp_band[2], tarp_band[3]])
zs = sorted(zs_set)
z_upper_base = max(zs)

def inside(cx, cz):
    return any(o["x0"] < cx < o["x1"] and o["z0"] < cz < o["z1"] for o in ops)

def behind_tarp(cx, cz):
    return tarp_band is not None and (tarp_band[0] < cx < tarp_band[1]) and (tarp_band[2] < cz < tarp_band[3])

for i in range(len(xs) - 1):
    xa, xb = xs[i], xs[i + 1]
    if xb - xa < 1e-4:
        continue
    xm = (xa + xb) / 2.0
    for j in range(len(zs) - 1):
        za, zb = zs[j], zs[j + 1]
        if zb - za < 1e-4 or inside(xm, (za + zb) / 2.0):
            continue
        if behind_tarp(xm, (za + zb) / 2.0):
            B.quad((xa, 0, za), (xb, 0, za), (xb, 0, zb), (xa, 0, zb), "under")
        else:
            fquad([(xa, 0, za), (xb, 0, za), (xb, 0, zb), (xa, 0, zb)])
    rz_a = roof_z(xm) if STEPS else roof_z(xa)
    rz_b = roof_z(xm) if STEPS else roof_z(xb)
    if min(rz_a, rz_b) > z_upper_base + 1e-4:
        fquad([(xa, 0, z_upper_base), (xb, 0, z_upper_base), (xb, 0, rz_b), (xa, 0, rz_a)])

for o in ops:
    x0, x1, z0, z1, d = o["x0"], o["x1"], o["z0"], o["z1"], o["d"]
    jamb_mat = "side" if d > 0.55 else "metal"
    B.quad((x0, 0, z0), (x0, d, z0), (x0, d, z1), (x0, 0, z1), jamb_mat)
    B.quad((x1, d, z0), (x1, 0, z0), (x1, 0, z1), (x1, d, z1), jamb_mat)
    B.quad((x0, 0, z1), (x1, 0, z1), (x1, d, z1), (x0, d, z1), jamb_mat)
    if z0 > 0.02:
        B.quad((x0, d, z0), (x1, d, z0), (x1, 0, z0), (x0, 0, z0), "concrete")
    else:
        B.quad((x0, 0, 0.005), (x1, 0, 0.005), (x1, d, 0.005), (x0, d, 0.005), "concrete")
    fquad([(x0, d, z0), (x1, d, z0), (x1, d, z1), (x0, d, z1)], "glass" if o["k"] == "glass" else "facade")

    # Optional real 3D dark wrought-iron security bars in front of glass openings
    if "bars" in o:
        cols, rows = o["bars"]
        by = max(0.03, d * 0.35)
        for ci in range(1, cols):
            bx = x0 + (x1 - x0) * ci / cols
            B.box(bx - 0.009, bx + 0.009, by - 0.009, by + 0.009, z0 + 0.01, z1 - 0.01, "metal")
        for ri in range(1, rows + 1):
            bz = z0 + (z1 - z0) * ri / (rows + 1)
            B.box(x0 + 0.01, x1 - 0.01, by - 0.011, by + 0.011, bz - 0.01, bz + 0.01, "metal")

# ---------------------------------------------------------------- shell (sides, back, roof, parapet)
SW = 2.5
SIDE_H = HMIN if STEPS else HMAX

def side_wall(pts):
    uvs = []
    for (x, y, z) in pts:
        along = y if abs(pts[0][0] - pts[1][0]) < 1e-6 else x
        uvs.append((along / SW, z / SIDE_H))
    B.face(pts, "side", uvs)

side_wall([(W0, D, 0), (W0, 0, 0), (W0, 0, HL), (W0, D, HL)])
side_wall([(W1, 0, 0), (W1, D, 0), (W1, D, HR), (W1, 0, HR)])
side_wall([(W1, D, 0), (W0, D, 0), (W0, D, HL), (W1, D, HR)])

roof_deck_z = Z(s["roof_z_px"]) if "roof_z_px" in s else (HMIN - 0.30)
B.quad((W0, 0.22, roof_deck_z), (W1, 0.22, roof_deck_z), (W1, D - 0.22, roof_deck_z), (W0, D - 0.22, roof_deck_z), "roof", (3, 3))

def add_terracotta_coping(x0, x1, y0, y1, z0, z1):
    """Low-poly barrel tile coping row along a parapet crest."""
    B.box(x0, x1, y0, y1, z0, z0 + (z1 - z0) * 0.45, "terracotta_dark", tile=(1, 1))
    span = x1 - x0
    n = max(3, int(span / 0.24))
    r = (z1 - z0) * 0.34
    zt = z0 + (z1 - z0) * 0.55
    for i in range(n):
        tx = x0 + (i + 0.5) * span / n
        B.cyl((tx, y0 - 0.03, zt), (tx, y1 + 0.02, zt + 0.02), r, "terracotta", seg=6)

if STEPS:
    cap_h = s.get("cap", 18) / PPM
    cap_mat = s.get("cap_mat", "concrete")
    # Front stepped parapet backs & returns + coping
    for idx, (xa, xb, zh) in enumerate(STEP_M):
        # Back face of parapet above roof deck
        if zh > roof_deck_z + 0.02:
            B.quad((xb, 0.22, roof_deck_z), (xa, 0.22, roof_deck_z), (xa, 0.22, zh), (xb, 0.22, zh), "side", (2.5, 2.5))
        # Vertical step returns between adjacent parapet tiers
        if idx > 0:
            prev_h = STEP_M[idx - 1][2]
            if zh > prev_h + 0.02:
                B.quad((xa, 0.22, prev_h), (xa, 0.0, prev_h), (xa, 0.0, zh), (xa, 0.22, zh), "side", (1, 1))
        if idx < len(STEP_M) - 1:
            next_h = STEP_M[idx + 1][2]
            if zh > next_h + 0.02:
                B.quad((xb, 0.0, next_h), (xb, 0.22, next_h), (xb, 0.22, zh), (xb, 0.0, zh), "side", (1, 1))
        # Coping cap
        if cap_mat == "terracotta":
            add_terracotta_coping(xa - 0.04, xb + 0.04, -0.10, 0.25, zh - cap_h, zh)
        else:
            fbox(xa - 0.04, xb + 0.04, -0.09, 0.25, zh - cap_h, zh, side=cap_mat, top=cap_mat)
    # Side & rear perimeter parapet walls
    B.box(W0 - 0.04, W0 + 0.22, 0.22, D + 0.04, roof_deck_z, HL, "side", tile=(2, 2), mats={"top": "concrete"})
    B.box(W1 - 0.22, W1 + 0.04, 0.22, D + 0.04, roof_deck_z, HR, "side", tile=(2, 2), mats={"top": "concrete"})
    B.box(W0 + 0.22, W1 - 0.22, D - 0.22, D + 0.04, roof_deck_z, min(HL, HR), "side", tile=(2, 2), mats={"top": "concrete"})
elif "tile_eave" in s:
    # Spanish terracotta barrel-tile pitched eave cap along front + perimeter parapet
    te = s["tile_eave"]
    z0, z1, out = Z(te["y1"]), Z(te["y0"]), te["out"]
    B.face([(W0 - 0.12, -out, z0), (W1 + 0.12, -out, z0), (W1 + 0.12, 0.45, z1), (W0 - 0.12, 0.45, z1)], "terracotta_dark", [(0, 0), (4, 0), (4, 1), (0, 1)])
    B.face([(W0 - 0.12, 0.45, z1 - 0.04), (W1 + 0.12, 0.45, z1 - 0.04), (W1 + 0.12, -out, z0 - 0.04), (W0 - 0.12, -out, z0 - 0.04)], "under", [(0, 0)] * 4)
    # Barrel tiles along the front eave
    span = (W1 - W0) + 0.20
    n = max(12, int(span / 0.24))
    for i in range(n):
        tx = (W0 - 0.10) + (i + 0.5) * span / n
        B.cyl((tx, -out - 0.02, z0 + 0.04), (tx, 0.45, z1 + 0.04), 0.075, "terracotta", seg=6)
    # Exposed wood rafter tails under eave
    for i in range(n // 2):
        rx = W0 + 0.2 + i * (W1 - W0 - 0.4) / max(1, (n // 2 - 1))
        B.box(rx - 0.035, rx + 0.035, -out + 0.06, 0.0, z0 - 0.12, z0 - 0.02, "under")
    # Perimeter side/rear parapets
    B.box(W0 - 0.04, W0 + 0.22, 0.22, D + 0.04, roof_deck_z, z0 + 0.15, "side", tile=(2, 2), mats={"top": "concrete"})
    B.box(W1 - 0.22, W1 + 0.04, 0.22, D + 0.04, roof_deck_z, z0 + 0.15, "side", tile=(2, 2), mats={"top": "concrete"})
    B.box(W0 + 0.22, W1 - 0.22, D - 0.22, D + 0.04, roof_deck_z, z0 + 0.15, "side", tile=(2, 2), mats={"top": "concrete"})
else:
    cap_h = s.get("cap", 16) / PPM
    cap_mat = s.get("cap_mat", "concrete")
    fbox(W0 - 0.05, W1 + 0.05, -0.09, 0.22, HL - cap_h, HL, side=cap_mat, top=cap_mat)
    B.box(W0 - 0.05, W0 + 0.22, 0.22, D + 0.05, roof_deck_z, HL, "side", tile=(2, 2), mats={"top": cap_mat})
    B.box(W1 - 0.22, W1 + 0.05, 0.22, D + 0.05, roof_deck_z, HR, "side", tile=(2, 2), mats={"top": cap_mat})
    B.box(W0 + 0.22, W1 - 0.22, D - 0.22, D + 0.05, roof_deck_z, HL, "side", tile=(2, 2), mats={"top": cap_mat})

# ---------------------------------------------------------------- facade depth (panels, sills, awnings, balcony)
for p in s.get("panels", []):
    x0, x1, z0, z1 = X(p["r"][0]), X(p["r"][1]), Z(p["r"][3]), Z(p["r"][2])
    sm = p.get("side", "rust")
    fbox(x0, x1, -p["out"], 0.0, z0, z1, side=sm, top=sm)

for (a, b, t, u) in s.get("sills", []):
    fbox(X(a), X(b), -0.22, 0.0, Z(u), Z(t), side="concrete", top="concrete")

for c in ([s["canopy"]] if "canopy" in s else []) + s.get("canopies", []):
    x0, x1, z0, z1 = X(c["r"][0]), X(c["r"][1]), Z(c["r"][3]), Z(c["r"][2])
    fbox(x0, x1, -c["out"], 0.0, z0, z1, side="rust", top="rust", bottom="under")
    for xx in (x0 + 0.3, (x0 + x1) / 2.0, x1 - 0.3):
        B.cyl((xx, -0.02, z0 - 0.32), (xx, -c["out"] + 0.08, z0 - 0.01), 0.022, "metal", 6)

if "tarp" in s:
    t = s["tarp"]
    x0, x1, z0, z1 = X(t["r"][0]), X(t["r"][1]), Z(t["r"][3]), Z(t["r"][2])
    out, drop = t["out"], t["drop"]
    zf = Z(t["valance_y"]) if "valance_y" in t else (z1 - drop)
    # Sloped top face mapped directly from elevation
    B.face([(x0, -out, zf), (x1, -out, zf), (x1, 0, z1), (x0, 0, z1)], "facade",
           [fuv(x0, zf), fuv(x1, zf), fuv(x1, z1), fuv(x0, z1)])
    # Dark underside
    B.face([(x0, 0, z1 - 0.015), (x1, 0, z1 - 0.015), (x1, -out, zf - 0.015), (x0, -out, zf - 0.015)], "under", [(0, 0)] * 4)
    # Front valance
    fquad([(x0, -out, z0), (x1, -out, z0), (x1, -out, zf), (x0, -out, zf)])
    B.face([(x1, -out + 0.01, z0), (x0, -out + 0.01, z0), (x0, -out + 0.01, zf), (x1, -out + 0.01, zf)], "under", [(0, 0)] * 4)
    # Side triangular end-caps + valance returns (awning fabric outside, dark inside)
    if t.get("side_caps", True):
        ul, ur = x0 + 0.18, x1 - 0.18
        # Left side (facing -X)
        B.face([(x0, 0, zf), (x0, -out, zf), (x0, 0, z1)], "facade", [fuv(ul, zf), fuv(ul, zf), fuv(ul, z1)])
        B.face([(x0, 0, z0), (x0, -out, z0), (x0, -out, zf), (x0, 0, zf)], "facade",
               [fuv(ul, z0), fuv(ul + 0.08, z0), fuv(ul + 0.08, zf), fuv(ul, zf)])
        # Right side (facing +X)
        B.face([(x1, -out, zf), (x1, 0, zf), (x1, 0, z1)], "facade", [fuv(ur, zf), fuv(ur, zf), fuv(ur, z1)])
        B.face([(x1, -out, z0), (x1, 0, z0), (x1, 0, zf), (x1, -out, zf)], "facade",
               [fuv(ur - 0.08, z0), fuv(ur, z0), fuv(ur, zf), fuv(ur - 0.08, zf)])

if "balcony" in s:
    bk = s["balcony"]
    zt, zb = Z(bk["y_top"]), Z(bk["y_bot"])
    for a, b in bk["bays"]:
        xa, xb = X(a), X(b)
        # Top & bottom wrought-iron rails
        B.box(xa, xb, -0.06, -0.01, zt - 0.035, zt, "metal")
        B.box(xa, xb, -0.06, -0.01, zb, zb + 0.035, "metal")
        # Vertical balusters
        n = max(6, int((xb - xa) / 0.16))
        for i in range(n + 1):
            bx = xa + (xb - xa) * i / n
            B.box(bx - 0.01, bx + 0.01, -0.045, -0.02, zb + 0.02, zt - 0.02, "metal")
    if "banner" in bk:
        bx0, bx1, by0, by1 = bk["banner"]
        xa, xb, z0, z1 = X(bx0), X(bx1), Z(by1), Z(by0)
        if "banner" in M:
            B.face([(xa, -0.09, z0), (xb, -0.09, z0), (xb, -0.09, z1), (xa, -0.09, z1)], "banner", [(0, 0), (1, 0), (1, 1), (0, 1)])
            B.box(xa, xb, -0.09, -0.05, z0, z1, "under", tile=(1, 1), skip=("front",))
        else:
            fbox(xa, xb, -0.09, -0.05, z0, z1, side="under", top="metal")

for (a, b, py) in s.get("tubes", []):
    z = Z(py)
    B.box(X(a), X(b), -0.22, -0.12, z - 0.05, z, "galv", tile=(1, 1))
    B.box(X(a) + 0.03, X(b) - 0.03, -0.21, -0.13, z - 0.07, z - 0.05, "bulb", tile=(1, 1))

for (px, py) in s.get("lamps", []):
    x, z = X(px), Z(py)
    B.cyl((x, 0, z + 0.28), (x, -0.32, z + 0.28), 0.018, "metal", 6)
    B.cyl((x, -0.32, z + 0.28), (x, -0.36, z + 0.08), 0.018, "metal", 6)
    B.cyl((x, -0.36, z + 0.10), (x, -0.36, z - 0.06), 0.04, "galv", 10, r1=0.17)
    B.cyl((x, -0.36, z - 0.05), (x, -0.36, z - 0.07), 0.12, "bulb", 10)

for (px, py) in s.get("lanterns", []):
    x, z = X(px), Z(py)
    # Sconce mounted inside recessed porch/balcony back wall
    ly = 0.72
    B.box(x - 0.07, x + 0.07, ly - 0.14, ly, z - 0.12, z + 0.14, "metal")
    B.box(x - 0.045, x + 0.045, ly - 0.15, ly - 0.02, z - 0.08, z + 0.08, "bulb")

for (px, py) in s.get("bollards", []):
    x, top = X(px), Z(py)
    B.cyl((x, -0.22, 0.0), (x, -0.22, top), 0.09, "yellow", 10)

# ---------------------------------------------------------------- roof gear
rf = s.get("roof", {})
for (a, b, fy) in rf.get("ac", []):
    x0, x1 = X(a), X(b)
    y = D * fy + 0.6
    B.box(x0, x1, y, y + 1.05, roof_deck_z, roof_deck_z + 0.85, "galv", tile=(1, 1))
    B.box(x0 + 0.10, x1 - 0.10, y - 0.015, y, roof_deck_z + 0.14, roof_deck_z + 0.74, "metal", tile=(1, 1))
for (a, b, fy) in rf.get("hood", []):
    x0, x1 = X(a), X(b)
    y = D * fy + 0.6
    B.box(x0, x1, y, y + 0.85, roof_deck_z, roof_deck_z + 0.65, "galv", tile=(1, 1))
    B.box(x0 + 0.08, x1 - 0.08, y - 0.15, y, roof_deck_z + 0.35, roof_deck_z + 0.65, "galv", tile=(1, 1))
for px in rf.get("turbine", []):
    x = X(px)
    y = 1.6
    B.cyl((x, y, roof_deck_z), (x, y, roof_deck_z + 0.55), 0.14, "galv", 10)
    B.cyl((x, y, roof_deck_z + 0.55), (x, y, roof_deck_z + 0.85), 0.26, "galv", 12, r1=0.18)
    B.cyl((x, y, roof_deck_z + 0.85), (x, y, roof_deck_z + 0.94), 0.18, "galv", 12, r1=0.04)
for px in rf.get("stack", []):
    x = X(px)
    B.cyl((x, 1.4, roof_deck_z), (x, 1.4, roof_deck_z + 0.65), 0.08, "galv", 8)
    B.cyl((x, 1.4, roof_deck_z + 0.65), (x, 1.4, roof_deck_z + 0.74), 0.12, "galv", 8)

B.finish()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("SIZE", BID, round(W1 - W0, 2), "x", D, "x", round(HMAX, 2))
