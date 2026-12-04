"""Print exact triangle count and packed download size for every built Eastside asset.

python collect_metrics.py
"""
import os, glob, bpy

total_tris = 0
total_bytes = 0
print(f"{'Asset':<28} {'Tris':>8} {'Packed MB':>10} {'Bytes':>10}")
print("-" * 60)
for glb in sorted(glob.glob("public/assets/eastside/*.glb")):
    bid = os.path.basename(glb)[:-4]
    blend = f"/tmp/eastside/out/{bid}.blend"
    tris = 0
    if os.path.exists(blend):
        bpy.ops.wm.open_mainfile(filepath=blend)
        tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons)
                   for o in bpy.context.scene.objects if o.type == "MESH")
    sz = os.path.getsize(glb)
    total_tris += tris
    total_bytes += sz
    print(f"{bid:<28} {tris:>8,} {sz / 1048576:>9.2f}M {sz:>10,}")
print("-" * 60)
print(f"{'TOTAL':<28} {total_tris:>8,} {total_bytes / 1048576:>9.2f}M {total_bytes:>10,}")
