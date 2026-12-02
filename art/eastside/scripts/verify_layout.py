"""Verify Eastside placement.json for overlaps, missing files, canonical IDs, and draw a top-down layout map.

python verify_layout.py
"""
import json, os, sys
from PIL import Image, ImageDraw

P = json.load(open("public/assets/eastside/placement.json"))
S = json.load(open("art/eastside/streets.json"))

errors = []
walls = []
doors = []
houses = []

REQUIRED_LOCS = {
    "rio.bodega", "rio.liquor", "rio.auto", "rio.taqueria",
    "rio.angels-mural", "rio.courtyard", "rio.mission",
}
REQUIRED_HOMES = {"home.rio.1", "home.rio.2", "home.rio.3"}
found_locs = set()
found_homes = set()

for st in P["streets"]:
    for a in st["assets"]:
        fp = os.path.join("public", a["file"])
        if not os.path.exists(fp):
            errors.append(f"MISSING GLB: {a['file']}")
        elif os.path.getsize(fp) < 1024:
            errors.append(f"EMPTY GLB: {a['file']}")
    for w in st.get("walls", []):
        walls.append((st["name"], w))
    for d in st.get("doors", []):
        doors.append((st["name"], d))
        if d.get("locationId"):
            found_locs.add(d["locationId"])
    for h in st.get("houses", []):
        houses.append((st["name"], h))
        if h.get("targetId"):
            found_homes.add(h["targetId"])

# Check pairwise wall overlaps (allow 0.05 m touch tolerance)
for i in range(len(walls)):
    sn1, a = walls[i]
    for j in range(i + 1, len(walls)):
        sn2, b = walls[j]
        if (a["x0"] + 0.05 < b["x1"] and a["x1"] - 0.05 > b["x0"] and
                a["z0"] + 0.05 < b["z1"] and a["z1"] - 0.05 > b["z0"]):
            errors.append(f"WALL OVERLAP: {a['id']} ({sn1}) vs {b['id']} ({sn2})")

# Check doors are outside solid walls
for sn, d in doors:
    for _, w in walls:
        if w["x0"] + 0.05 < d["x"] < w["x1"] - 0.05 and w["z0"] + 0.05 < d["z"] < w["z1"] - 0.05:
            errors.append(f"DOOR INSIDE WALL: {d['label']} ({d['x']},{d['z']}) inside {w['id']}")

missing_locs = REQUIRED_LOCS - found_locs
if missing_locs:
    errors.append(f"MISSING CANONICAL LOCATION IDS: {sorted(missing_locs)}")
missing_homes = REQUIRED_HOMES - found_homes
if missing_homes:
    errors.append(f"MISSING CANONICAL HOME TARGETS: {sorted(missing_homes)}")

# Draw clean top-down layout schematic PNG
x0, x1, z0, z1 = -62, 68, -118, 116
SCALE = 7
W_IMG, H_IMG = int((x1 - x0) * SCALE), int((z1 - z0) * SCALE)
im = Image.new("RGB", (W_IMG, H_IMG), (34, 36, 40))
dr = ImageDraw.Draw(im)
to_px = lambda x, z: (int((x - x0) * SCALE), int((z - z0) * SCALE))

# Draw roads
for ns in P.get("northSouthStreets", []):
    p0, p1 = to_px(ns["x0"], -110), to_px(ns["x1"], 110)
    dr.rectangle([p0, p1], fill=(58, 60, 66))
    dr.text((p0[0] + 4, 14), ns["name"], fill=(216, 166, 46))

for sid, sc in S.items():
    if not isinstance(sc, dict):
        continue
    p0, p1 = to_px(sc["x0"], sc["zn"]), to_px(sc["x1"], sc["zn"] + 9.4)
    dr.rectangle([p0, p1], fill=(66, 68, 74))
    dr.text((p0[0] + 8, p0[1] + 20), sc["name"], fill=(235, 224, 198))

# Draw building walls
for sn, w in walls:
    p0, p1 = to_px(w["x0"], w["z0"]), to_px(w["x1"], w["z1"])
    dr.rectangle([p0, p1], fill=(178, 128, 92), outline=(245, 226, 188), width=2)
    dr.text((p0[0] + 3, p0[1] + 3), w["id"], fill=(20, 18, 16))

# Draw doors (green dots) & houses (cyan dots)
for _, d in doors:
    cx, cy = to_px(d["x"], d["z"])
    dr.ellipse([cx - 5, cy - 5, cx + 5, cy + 5], fill=(80, 225, 110))
    dr.text((cx + 7, cy - 6), d.get("locationId") or d["label"], fill=(140, 255, 160))

for _, h in houses:
    cx, cy = to_px(h["x"], h["z"])
    dr.ellipse([cx - 4, cy - 4, cx + 4, cy + 4], fill=(90, 200, 240))

im.save("art/eastside/eastside-layout-map.png")
print(f"VERIFIED: {len(P['streets'])} streets, {len(walls)} walls, {len(doors)} doors, {len(houses)} houses")
if errors:
    for e in errors:
        print("ERROR:", e)
    sys.exit(1)
print("ALL CHECKS PASSED")
