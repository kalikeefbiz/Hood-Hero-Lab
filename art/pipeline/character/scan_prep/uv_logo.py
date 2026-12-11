# Remove a real logo from a scan: faces whose texture is light/red/navy and mostly surrounded by cap blue get
# their UVs moved onto plain cap blue. Usage: python uv_logo.py src.glb dst.glb original_basecolor.jpg U,V
import bpy, bmesh, sys, numpy as np
from PIL import Image
src, dst, tex, target = sys.argv[-4], sys.argv[-3], sys.argv[-2], tuple(map(float, sys.argv[-1].split(",")))
T=np.array(Image.open(tex).convert('RGB')).astype(int); H,W=T.shape[:2]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
o=[o for o in bpy.data.objects if o.type=="MESH"][0]
bm=bmesh.new(); bm.from_mesh(o.data); uv=bm.loops.layers.uv.active; bm.faces.ensure_lookup_table()
def col(f):
    u=sum(l[uv].uv.x for l in f.loops)/len(f.loops); v=sum(l[uv].uv.y for l in f.loops)/len(f.loops)
    x=min(W-1,max(0,int(u*W))); y=min(H-1,max(0,int((1-v)*H))); return T[y,x]
C=np.array([col(f) for f in bm.faces]); P=np.array([f.calc_center_median()[:] for f in bm.faces])
blue=(C[:,2]>70)&(C[:,2]>C[:,0]+50)&(C[:,2]>C[:,1]+40)
print("bbox",P.min(0),P.max(0),"blue faces",blue.sum())
light=(C.min(1)>130)|((C[:,0]>140)&(C[:,1]<90)&(C[:,2]<100))|((C[:,2]>C[:,0]+30)&(C[:,2]<70))
# candidate logo faces: light/red/navy, and surrounded (within 2 cm-ish) mostly by cap blue
from scipy.spatial import cKDTree
kd=cKDTree(P[blue]); span=np.ptp(P,0).max(); r=span*0.04
cand=np.nonzero(light)[0]
cnt=np.array([len(kd.query_ball_point(P[i],r)) for i in cand])
kda=cKDTree(P); tot=np.array([len(kda.query_ball_point(P[i],r)) for i in cand])
sel=cand[(cnt/np.maximum(tot,1))>0.45]
print("logo faces",len(sel), P[sel].mean(0) if len(sel) else None, np.ptp(P[sel],0) if len(sel) else None)
for i in sel:
    for l in bm.faces[i].loops: l[uv].uv=target
bm.to_mesh(o.data); bm.free()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90)
