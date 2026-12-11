# Cut a Meshy scan to a committable size: weld, collapse to FACES, textures to 2k; optional texture swaps.
# Usage: python reduce_scan.py src.glb dst.glb FACES "fix_{i}.jpg"|-   (fix_{i}: replacement for image index i)
import bpy, sys, os
src, dst, faces, tex = sys.argv[-4], sys.argv[-3], int(sys.argv[-2]), sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
obs=[o for o in bpy.data.objects if o.type=="MESH"]
for o in obs:
    bpy.context.view_layer.objects.active=o; o.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.remove_doubles(threshold=1e-6); bpy.ops.object.mode_set(mode="OBJECT")
    n=len(o.data.polygons); m=o.modifiers.new("d","DECIMATE"); m.ratio=min(1,faces/n); bpy.ops.object.modifier_apply(modifier="d")
    print("faces",n,"->",len(o.data.polygons))
for im in bpy.data.images:
    if tex != "-" and im.size[0] and "base" in (im.name.lower()+"base"):
        pass
mat=obs[0].active_material
bc=[n for n in mat.node_tree.nodes if n.type=="TEX_IMAGE"]
for n in bc:
    print(n.image.name, n.image.size[:], [l.to_socket.name for l in n.outputs[0].links])
    if tex!="-":
        i=int(n.image.name.split("_")[-1]); f=tex.replace("{i}",str(i))
        if os.path.exists(f): n.image=bpy.data.images.load(f); print("replaced",i,f)
for im in bpy.data.images:
    if im.size[0]>2048: im.scale(2048,2048)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90)
