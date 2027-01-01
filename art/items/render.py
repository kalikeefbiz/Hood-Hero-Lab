# The bag's item pictures (public/assets/items), for the things that had none. Made here, no outside art.
# pip install bpy, then: python render.py 160 288 phone smokes ...   (samples, pixels, which)
# The PNGs land beside this file; they ship as 192 px WebP.
import bpy, sys, math, random, time
from mathutils import Vector
import numpy as np
R=math.radians
def M(name,col,rough=.5,metal=0,trans=0,emit=0,coat=0,bump=0,bscale=40,sheen=0,tex=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    b.inputs['Transmission Weight'].default_value=trans; b.inputs['Coat Weight'].default_value=coat; b.inputs['Sheen Weight'].default_value=sheen
    if emit: b.inputs['Emission Color'].default_value=(*col,1); b.inputs['Emission Strength'].default_value=emit
    if tex:
        t=nt.nodes.new('ShaderNodeTexImage'); t.image=tex; nt.links.new(t.outputs[0],b.inputs['Base Color'])
        if emit: nt.links.new(t.outputs[0],b.inputs['Emission Color'])
    if bump:
        n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=bscale; n.inputs['Detail'].default_value=8
        u=nt.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value=bump; u.inputs['Distance'].default_value=.05
        nt.links.new(n.outputs[0],u.inputs['Height']); nt.links.new(u.outputs[0],b.inputs['Normal'])
    return m
def fin(o,m,bev=0,seg=4,sub=0):
    o.data.materials.clear(); o.data.materials.append(m)
    if bev: x=o.modifiers.new('b','BEVEL'); x.width=bev; x.segments=seg
    if sub: x=o.modifiers.new('s','SUBSURF'); x.levels=x.render_levels=sub
    for p in o.data.polygons: p.use_smooth=True
    return o
def box(l,s,m,bev=.03,rot=(0,0,0),sub=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=l,rotation=rot); o=bpy.context.object; o.scale=s
    bpy.ops.object.transform_apply(location=False,rotation=False); return fin(o,m,bev,sub=sub)
def cyl(l,r,h,m,rot=(0,0,0),bev=.01,r2=None,v=64):
    bpy.ops.mesh.primitive_cone_add(vertices=v,radius1=r,radius2=r if r2 is None else r2,depth=h,location=l,rotation=rot); return fin(bpy.context.object,m,bev)
def sph(l,r,m,s=(1,1,1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r,location=l,segments=48,ring_count=24); o=bpy.context.object; o.scale=s; return fin(o,m)
def tor(l,R1,r,m,rot=(0,0,0),s=(1,1,1),v=20):
    bpy.ops.mesh.primitive_torus_add(major_radius=R1,minor_radius=r,location=l,rotation=rot,major_segments=v*2,minor_segments=v//2+4); o=bpy.context.object; o.scale=s; return fin(o,m)
def lathe(pts,m,l=(0,0,0),seg=96):
    V=[];F=[]
    for r,z in pts:
        for i in range(seg): a=2*math.pi*i/seg; V.append((r*math.cos(a),r*math.sin(a),z))
    for j in range(len(pts)-1):
        for i in range(seg): F.append((j*seg+i,j*seg+(i+1)%seg,(j+1)*seg+(i+1)%seg,(j+1)*seg+i))
    me=bpy.data.meshes.new('l'); me.from_pydata(V,[],F); o=bpy.data.objects.new('l',me); bpy.context.collection.objects.link(o); o.location=l
    return fin(o,m)
def text(s,l,rot,size,m,ext=.01,align='CENTER'):
    bpy.ops.object.text_add(location=l,rotation=rot); o=bpy.context.object; o.data.body=s; o.data.size=size; o.data.extrude=ext; o.data.align_x=align; o.data.align_y='CENTER'; o.data.materials.append(m); return o
def plane(l,sx,sy,m,rot=(0,0,0)):
    bpy.ops.mesh.primitive_plane_add(size=1,location=l,rotation=rot); o=bpy.context.object; o.scale=(sx,sy,1); o.data.materials.append(m); return o
def img(name,a):
    h,w=a.shape[:2]; i=bpy.data.images.new(name,w,h); b=np.ones((h,w,4),'f'); b[...,:3]=a; i.pixels=b.ravel(); i.pack(); return i
GOLD=lambda:M('gold',(1,.62,.18),.17,1); SIL=lambda:M('sil',(.82,.84,.88),.16,1); BLK=lambda r=.35:M('blk',(.012,.012,.014),r); STEEL=lambda:M('st',(.35,.36,.38),.3,1)
def chain(m,gem=None,link=.13,thick=.036,n=46,pend=None):
    # drapes on a dark surface: an open teardrop seen from above
    for i in range(n):
        t=i/n*2*math.pi; f=lambda t:Vector((1.15*math.sin(t)*(1-.22*math.cos(t)),1.28*math.cos(t)+.25,0))
        p=f(t); d=(f(t+.01)-f(t-.01)).normalized(); a=math.atan2(d.y,d.x)
        tor(p+Vector((0,0,.05)),link*.72,thick,m,(R(38 if i%2 else -38),0,a),(1.5,1,1),14)
def main(k):
    flat=False; cam=(0,-6.2,3.6); look=(0,0,.0); lens=70
    if k=='phone':
        g=np.zeros((400,200,3),'f'); yy,xx=np.mgrid[0:400,0:200]; 
        g[...,0]=.05+.45*(yy/400)**2+.25*np.exp(-((xx-150)**2+(yy-300)**2)/5000); g[...,1]=.04+.10*yy/400; g[...,2]=.25+.35*(1-yy/400)
        for r in range(4):
            for c in range(4):
                x0=18+c*43; y0=40+r*48; g[y0:y0+32,x0:x0+32]=[(.9,.3,.25),(.2,.7,.4),(.95,.75,.25),(.3,.5,.95),(.85,.85,.88)][(r*3+c)%5]
        rot=(R(66),R(0),R(-24))
        from mathutils import Euler
        e=Euler(rot); box((0,0,.1),(1.5,3.0,.17),M('b',(.02,.02,.025),.25,.6),.16,rot)
        n=e.to_matrix()@Vector((0,0,1)); plane(Vector((0,0,.1))+n*.089,1.36,2.82,M('s',(1,1,1),.1,emit=1.1,coat=1,tex=img('s',g)),rot)
        c=e.to_matrix()@Vector((0,1.3,.092)); cyl(Vector((0,0,.1))+c,.05,.01,BLK(.1),rot,0)
    elif k=='plain-chain': chain(SIL()); cam=(0,-3.2,6.4)
    elif k=='high-chain':
        g=GOLD(); chain(g,link=.16,thick=.05,n=38); cam=(0,-3.2,6.4)
        cyl((0,-1.45,.12),.5,.12,g,bev=.04); d=M('dia',(.95,.97,1),.02,0,.0,coat=1); ice=M('ice',(.9,.95,1),.05,.9)
        for r,n in((.42,22),(.3,15),(.17,9),(0,1)):
            for i in range(n):
                a=i/n*6.283; bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=.062,location=(r*math.cos(a),-1.45+r*math.sin(a),.2)); o=bpy.context.object; o.rotation_euler=(i,i*2,i*3); o.data.materials.append(ice)
    elif k=='jewelry':
        g=GOLD(); ice=M('ice',(.85,.93,1),.03,.85); cam=(0,-5.6,3.2)
        tor((-.35,0,.0),.95,.13,g,(R(74),0,R(18)),v=48)
        bpy.ops.mesh.primitive_cone_add(vertices=8,radius1=.1,radius2=.5,depth=.42,location=(-.38,-.02,1.1)); fin(bpy.context.object,ice); [setattr(p,'use_smooth',False) for p in bpy.context.object.data.polygons]
        bpy.ops.mesh.primitive_cone_add(vertices=8,radius1=.5,radius2=.3,depth=.16,location=(-.38,-.02,1.39)); o=fin(bpy.context.object,ice); [setattr(p,'use_smooth',False) for p in o.data.polygons]
        for i in range(4): a=R(45+90*i); cyl((-.38+.43*math.cos(a),-.02+.43*math.sin(a),1.17),.045,.5,g)
        tor((1.05,-.5,-.72),.48,.075,g,(R(12),R(8),0),v=40); tor((1.2,-.25,-.58),.48,.075,SIL(),(R(20),R(-14),0),v=40)
    elif k=='console':
        w=M('w',(.8,.81,.84),.35); b=BLK(.25); box((-.1,.35,.35),(2.9,1.5,.5),b,.08); box((-.1,.35,.66),(2.96,1.56,.12),w,.06); box((-.1,.35,.06),(2.96,1.56,.12),w,.06)
        box((-.6,-.41,.37),(1.1,.02,.035),M('e',(.2,.5,1),emit=6),0); box((.95,-.41,.37),(.5,.02,.1),M('p',(.15,.16,.18),.3),.01)
        x,y,z=.35,-1.35,.12
        for s in(-1,1): sph((x+s*.62,y-.12,z-.02),.36,w,(.9,1.25,.62))
        box((x,y+.08,z+.03),(1.15,.62,.34),w,.15)
        for s in(-1,1): cyl((x+s*.3,y-.16,z+.25),.13,.14,b,bev=.03); cyl((x+s*.3,y-.16,z+.33),.15,.05,b,bev=.02)
        for a,c in zip(range(4),((.9,.15,.15),(.2,.7,.3),(.2,.4,.95),(.95,.7,.1))): cyl((x+.62+.12*math.cos(a*1.57),y+.1+.12*math.sin(a*1.57),z+.22),.05,.06,M('c',c,.3))
        box((x-.62,y+.1,z+.21),(.3,.1,.07),b,.02); box((x-.62,y+.1,z+.21),(.1,.3,.07),b,.02); cam=(.2,-6,4)
    elif k=='pc':
        b=BLK(.35); box((-.5,.3,.0),(1.15,2.0,2.5),b,.05,(0,0,R(-28))); cam=(.2,-7.2,2.6); look=(.1,0,0)
        from mathutils import Matrix
        m=Matrix.Rotation(R(-28),4,'Z'); at=lambda x,y,z:Vector((-.5,.3,0))+m@Vector((x,y,z))
        for z in(.7,0,-.7):
            c=M('fan',[(1,.1,.5),(.4,.2,1),(.1,.5,1)][int(round((.7-z)/.7))],emit=7); o=tor(at(0,-1.02,z),.3,.022,c,(R(90),0,R(-28)),v=40)
            cyl(at(0,-1.0,z),.28,.03,M('d',(.03,.03,.035),.5),(R(90),0,R(-28)))
            for i in range(7):
                a=i*.9; box(at(.14*math.cos(a),-1.025,z+.14*math.sin(a)),(.2,.01,.07),M('bl',(.09,.09,.1),.4),.005,(0,-a+.4,R(-28)))
        box(at(.585,0,.1),(.01,1.7,2.0),M('gl',(.03,.02,.05),.05,coat=1),0,(0,0,R(-28))); box(at(.595,.1,0),(.01,1.1,.25),M('gp',(.5,.15,1),emit=3),.0,(0,0,R(-28)))
        # monitor
        g=np.zeros((120,200,3),'f'); yy,xx=np.mgrid[0:120,0:200]; g[...,0]=.5*xx/200; g[...,1]=.12+.25*yy/120; g[...,2]=.6-.2*xx/200
        box((1.0,-.55,.1),(1.9,.08,1.2),b,.03,(0,0,R(10))); plane((1.007,-.593,.1),1.8,1.1,M('s',(1,1,1),.1,emit=1.3,tex=img('m',g)),(R(90),0,R(10))); cyl((1,-.5,-.8),.07,.7,b); cyl((1,-.55,-1.16),.42,.05,b)
    elif k=='art':
        H,W=240,300; yy,xx=np.mgrid[0:H,0:W]; rng=np.random.default_rng(4); g=np.zeros((H,W,3),'f')
        sky=np.clip((yy-110)/130,0,1)[...,None]; g[:]=np.array((.85,.55,.3))*(1-sky)+np.array((.25,.33,.45))*sky
        g[((xx-205)**2+(yy-140)**2)<260]=(1,.85,.55)
        for h,c,f,ph in((120,(.35,.3,.35),60,0),(95,(.2,.22,.2),38,2),(62,(.12,.14,.08),25,4)):
            g[yy<h+12*np.sin(xx/f+ph)+5*np.sin(xx/9+ph)]=c
        g[(yy<46)]=np.array((.4,.34,.3)); g=np.clip(g*(1+.25*(rng.random((H//4,W//4)).repeat(4,0).repeat(4,1)[...,None]-.5)),0,1)**1.5
        e=(R(78),0,R(20)); from mathutils import Euler; m=Euler(e).to_matrix(); G=M('gf',(.75,.45,.13),.32,1,bump=.5,bscale=14)
        for x,y,sx,sy in((0,1.2,3.3,.34),(0,-1.2,3.3,.34),(1.48,0,.34,2.7),(-1.48,0,.34,2.7)): box(m@Vector((x,y,0)),(sx,sy,.22),G,.08,e)
        for x,y,sx,sy in((0,1.02,2.9,.06),(0,-1.02,2.9,.06),(1.3,0,.06,2.1),(-1.3,0,.06,2.1)): box(m@Vector((x,y,.1)),(sx,sy,.1),G,.03,e)
        plane(m@Vector((0,0,.02)),2.7,2.1,M('pic',(1,1,1),.35,coat=.4,tex=img('p',g),bump=.15,bscale=60),e); cam=(0,-7.6,1.6)
    elif k=='knockoffs':
        cols=[(.75,.74,.7),(.35,.02,.03),(.02,.02,.025)] if k=='knockoffs' else [(.05,.07,.13),(.33,.34,.36)]
        cam=(.0,-5.2,4.3); z=-.45
        for i,c in enumerate(cols):
            m=M('c%d'%i,c,.95,sheen=.1,bump=.35,bscale=5)
            h=.3 if k=='knockoffs' else .5
            for j in range(3 if k=='knockoffs' else 2): box((.03*math.sin(i*3+j),.02*j,z+h*.33*(j+.5)),(2.5-.05*j,2.0-.04*j,h*.34),m,.055,(0,0,R([2,-3,3][i%3])))
            z+=h*1.02
        top=z
        if k=='knockoffs':
            m=M('ccc',cols[-1],.95,sheen=.1,bump=.2); tor((0,.62,top+.01),.42,.06,m,(0,0,0),(1,.55,.7),v=40); cyl((0,.62,top-.01),.38,.03,M('in',(.01,.01,.01),.9)).scale=(1,.55,1)
            pr=M('pr',(.95,.72,.12),.5); text('STIXX',(0,-.15,top+.0),(0,0,R(3)),.62,pr,.004); text('CITY',(0,-.55,top+.0),(0,0,R(3)),.34,pr,.004)
        else:
            m=M('hood',cols[-1],.95,sheen=.1,bump=.35,bscale=5); tor((0,.5,top+.04),.55,.17,m,(0,0,0),(1.15,.7,.8),v=40); cyl((0,.5,top+.0),.48,.04,M('in',(.1,.1,.11),.9)).scale=(1.1,.65,1)
            w=M('str',(.85,.85,.83),.8)
            for s in(-1,1): cyl((s*.2,-.1,top+.04),.028,.75,w,(R(90),0,R(s*6)))
            box((0,-.62,top+.01),(1.3,.5,.05),m,.03)
            box((1.02,-.75,top+.08),(.5,.72,.025),M('tag',(.9,.88,.82),.7),.01,(R(5),R(8),R(-24))); text('$',(1.02,-.78,top+.105),(R(5),R(8),R(-24)),.42,BLK(.5),.002)
    elif k=='clothing':
        cam=(0,-6.6,2.9); b=M('b',(.012,.012,.014),.55,coat=.25); rz=R(-22); c,s=math.cos(rz),math.sin(rz); at=lambda x,y,z:(x*c-y*s,x*s+y*c,z)
        for x,y,sx,sy in((0,-.5,1.9,.03),(0,.5,1.9,.03),(-.94,0,.03,1.0),(.94,0,.03,1.0)): box(at(x,y,-.3),(sx,sy,2.0),b,.01,(0,0,rz))
        g=M('pr',(.95,.72,.12),.4); text('FRESH',at(0,-.52,-.2),(R(90),0,rz),.56,g,.004); text('STIXX CITY',at(0,-.52,-.58),(R(90),0,rz),.2,g,.004)
        rope=M('rope',(.8,.78,.7),.9)
        for y in(-.53,.53): o=tor(at(0,y,.7),.38,.032,rope,(R(90),0,rz),(1,1.35,1),v=40)
        for i,(cc,x,h) in enumerate((((.05,.09,.2),-.45,.62),((.45,.03,.04),.12,.78),((.5,.5,.48),.6,.6))):
            m=M('f%d'%i,cc,.95,sheen=.1,bump=.3,bscale=6); box(at(x,.05,h),(.55,.75,.62),m,.16,(R(4),R([8,-5,7][i]),rz),0); box(at(x,-.05,h+.1),(.5,.6,.5),m,.16,(R(-3),R([-4,6,-8][i]),rz))
    elif k=='spaceglue':
        cam=(0,-6.4,2.2); gl=M('jar',(.9,.95,1),.03,0,.97); prof=[(0,-1.25),(.85,-1.25),(.95,-1.15),(.95,.55),(.86,.78),(.72,.86),(.72,1.02),(.66,1.02),(.66,.84),(.8,.72),(.88,.52),(.88,-1.1),(.8,-1.17),(0,-1.17)]
        lathe(prof,gl); goo=M('goo',(.12,.75,.62),.15,0,.25,emit=.25,bump=.35,bscale=4); lathe([(0,-1.15),(.78,-1.15),(.865,-1.08),(.865,.18),(.83,.24),(0,.3)],goo)
        lid=M('lid',(.05,.05,.06),.35,.5); lathe([(0,1.28),(.72,1.28),(.8,1.22),(.8,.92),(.76,.92)],lid)
        for i in range(48): a=i/48*6.283; box((.8*math.cos(a),.8*math.sin(a),1.07),(.03,.03,.26),lid,.008,(0,0,a))
        bpy.ops.mesh.primitive_cylinder_add(vertices=96,radius=.965,depth=.85,location=(0,0,-.5),end_fill_type='NOTHING'); fin(bpy.context.object,M('lab',(.05,.03,.12),.5))
        for i,(ch) in enumerate('SPACE GLUE'.split()): text(ch,(0,-1.0,-.33-.3*i),(R(90),0,0),.36,M('tx',(.3,1,.85),emit=1.2),.005)
        for s in range(14): random.seed(s); a=random.uniform(-2.5,-.6); sph((.97*math.cos(a),.97*math.sin(a),random.uniform(-.85,-.12)),.014,M('sr',(1,1,1),emit=3))
    elif k=='combat-ammo':
        cam=(0,-5.8,3.4); c=M('card',(.16,.19,.12),.75,bump=.1); br=M('brass',(.9,.55,.2),.2,1); cu=M('cu',(.75,.3,.14),.25,1)
        box((-.35,.35,-.35),(2.2,1.3,1.3),c,.03,(0,0,R(14))); box((-.35,.35,.31),(1.95,1.08,.06),M('in',(.02,.02,.02),.8),.01,(0,0,R(14)))
        box((-.35-.03,.35-.655,-.3),(1.3,.02,.5),M('l',(.8,.75,.6),.6),.0,(0,0,R(14))); text('50 ROUNDS',(-.34,-.325,-.3),(R(90),0,R(14)),.24,BLK(.6),.004)
        ca,sa=math.cos(R(14)),math.sin(R(14))
        for i in range(8):
            for j in range(4):
                x=-.81+i*.232; y=-.37+j*.245; cyl((-.35+x*ca-y*sa,.35+x*sa+y*ca,.4),.1,.2,br,bev=.015); 
        def rnd(l,a,up=False):
            from mathutils import Euler
            e=Euler((0,0,0) if up else (R(90),0,a)); m=e.to_matrix(); L=Vector(l)
            cyl(L,.15,.55,br,tuple(e)); o=lathe([(.145,0),(.145,.08),(.125,.2),(.075,.31),(0,.35)],cu); o.location=L+m@Vector((0,0,.27)); o.rotation_euler=e; cyl(L+m@Vector((0,0,-.29)),.155,.05,br,tuple(e))
        rnd((1.25,-.55,-.7),0,True); rnd((.65,-.95,-.85),R(60)); rnd((1.3,-1.1,-.85),R(-25)); rnd((1.62,-.4,-.7),0,True)
    elif k=='pattern-token':
        cam=(0,-5.2,3.6); g=M('br',(.75,.42,.14),.3,1,bump=.15); e=(R(52),0,R(-12)); from mathutils import Euler; m=Euler(e).to_matrix()
        cyl((0,0,0),1.25,.2,g,e,.05,v=96); tor(m@Vector((0,0,.1)),1.1,.05,g,e,v=64)
        for i in range(6): a=i*1.047; tor(m@Vector((.42*math.cos(a),.42*math.sin(a),.11)),.42,.035,g,e,v=48)
        cyl(m@Vector((0,0,.12)),.16,.06,GOLD(),e); 
    elif k=='necessities':
        cam=(0,-6.6,2.5); p=M('kraft',(.5,.31,.16),.9,bump=.35,bscale=3); 
        V=[];F=[];n=40;rings=14
        def sq(a,w,d): c,s=math.cos(a),math.sin(a); k=.22; return w*math.copysign(abs(c)**k,c),d*math.copysign(abs(s)**k,s)
        random.seed(2)
        for j in range(rings):
            z=-1.35+j*2.1/(rings-1)
            for i in range(n):
                x,y=sq(i/n*6.283,.95,.6); q=1+.025*math.sin(i*1.7+j*.9)+random.uniform(-.008,.008); V.append((x*q,y*q,z+(.05*math.sin(i*1.9) if j==rings-1 else 0)))
        for j in range(rings-1):
            for i in range(n): F.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
        me=bpy.data.meshes.new('bag'); me.from_pydata(V,[],F); o=bpy.data.objects.new('bag',me); bpy.context.collection.objects.link(o); o.rotation_euler=(0,0,R(20)); fin(o,p); o.modifiers.new('s','SOLIDIFY').thickness=.02
        bread=M('bread',(.72,.38,.13),.65,bump=.3,bscale=7)
        for a,x in((8,-.35),(-7,-.05)): 
            o=sph((x,.15,1.05),.2,bread,(1,1,4.2)); o.rotation_euler=(0,R(a),0)
        mk=M('milk',(.88,.9,.93),.4); box((.42,.1,.85),(.52,.52,1.0),mk,.03,(0,0,R(20))); o=box((.42,.1,1.42),(.5,.05,.3),mk,.01,(0,0,R(20))); box((.42,.1,.98),(.535,.535,.22),M('bl',(.05,.2,.6),.4),.02,(0,0,R(20)))
        ap=M('ap',(.6,.03,.03),.2,coat=.6); sph((.02,-.35,.82),.25,ap,(1,1,.9)); sph((-.55,-.2,.8),.24,M('or',(.95,.36,.03),.45,bump=.1,bscale=60)); gr=M('gr',(.08,.32,.05),.6,bump=.4,bscale=8)
        for i in range(9): o=sph((.78+.1*math.cos(i*2.1),-.02+.12*math.sin(i*2.1),.95+.05*i),.13,gr,(.9,.35,2.3)); o.rotation_euler=(R(20*math.sin(i)),R(15+9*math.cos(i*2)),i)
    elif k=='smokes':
        cam=(0,-6.4,2.6); w=M('w',(.86,.85,.82),.35,coat=.4); r=M('r',(.02,.13,.09),.3,coat=.5); g=GOLD(); rz=R(-20)
        box((-.15,0,-.3),(1.5,.62,2.0),r,.04,(0,0,rz)); c,s=math.cos(rz),math.sin(rz); at=lambda x,y,z:(-.15+x*c-y*s,x*s+y*c,z)
        box(at(0,-.316,-.55),(1.5,.012,.62),w,.0,(0,0,rz)); text('STIXX',at(0,-.325,-.45),(R(90),0,rz),.42,BLK(.4),.004); text('MENTHOL 100s',at(0,-.325,-.73),(R(90),0,rz),.16,BLK(.4),.003); tor(at(0,-.31,.25),.24,.025,g,(R(90),0,rz),v=40); text('S',at(0,-.325,.25),(R(90),0,rz),.34,g,.004)
        box(at(0,.08,.72),(1.42,.42,.14),M('foil',(.75,.75,.78),.25,1,bump=.3,bscale=20),.02,(0,0,rz)); o=box(at(0,.52,1.12),(1.5,.62,.5),r,.04,(R(-62),0,rz))
        f=M('filt',(.75,.42,.16),.8); pa=M('pap',(.93,.92,.9),.8)
        for i in range(6):
            h=[.0,.32,.04,.0,.16,.02][i]; cyl(at(-.55+.22*i,-.02,.92+h),.1,.42,f); cyl(at(-.55+.22*i,-.02,.6+h),.1,.3,pa)
        cyl((1.0,-1.0,-1.2),.1,1.0,pa,(R(90),0,R(62))); cyl((1.0+.7*math.sin(R(62)),-1.0-.7*math.cos(R(62)),-1.2),.101,.42,f,(R(90),0,R(62)))
    elif k=='booze':
        cam=(0,-7.4,1.7); am=M('amb',(.8,.5,.25),.03,0,.95); li=M('liq',(.45,.15,.02),.1,0,.5)
        lathe([(0,-1.5),(.6,-1.5),(.68,-1.42),(.68,.35),(.6,.6),(.3,.95),(.22,1.1),(.21,1.5),(.25,1.52),(.25,1.6),(.17,1.6),(.17,1.05),(.55,.55),(.62,.35),(.62,-1.38),(0,-1.42)],am)
        lathe([(0,-1.4),(.6,-1.4),(.61,.2),(0,.2)],li); cyl((0,0,1.66),.25,.26,GOLD())
        bpy.ops.mesh.primitive_cylinder_add(vertices=96,radius=.69,depth=1.05,location=(0,0,-.55),end_fill_type='NOTHING'); fin(bpy.context.object,M('lab',(.72,.64,.47),.7,bump=.1))
        for s,z,q in(('OLD',-.25,.2),('STIXX',-.52,.33),('BOURBON',-.85,.16)): text(s,(0,-.715,z),(R(90),0,0),q,BLK(.5),.004)
        for z in(-.06,-1.04): tor((0,0,z),.69,.012,GOLD(),v=64)
        lathe([(0,-1.5),(.36,-1.5),(.42,-.75),(.38,-.75),(.33,-1.35),(0,-1.35)],M('gl',(.95,.97,1),.02,0,.97),(1.15,-.55,0)); lathe([(0,-1.34),(.325,-1.34),(.355,-1.08),(0,-1.08)],li,(1.15,-.55,0))
    elif k=='music':
        cam=(0,-6,3); e=(R(64),0,R(18)); from mathutils import Euler; m=Euler(e).to_matrix(); w=M('al',(.55,.57,.62),.28,.9)
        box((0,0,0),(1.6,2.7,.24),w,.1,e); g=np.full((90,130,3),.55,'f'); g[...,0]=.35;g[...,2]=.5; 
        for y in range(12,70,14): g[y:y+6,10:60+(y*7)%50]=.05
        g[74:88,:]=(.1,.25,.45); plane(m@Vector((0,.68,.122)),1.3,.95,M('s',(1,1,1),.1,emit=1.2,tex=img('s',g)),e)
        cyl(m@Vector((0,-.55,.12)),.55,.03,M('wh',(.85,.85,.87),.35),e,v=96); cyl(m@Vector((0,-.55,.135)),.2,.03,w,e)
        wm=M('wire',(.85,.85,.85),.5)
        cu=bpy.data.curves.new('w','CURVE'); cu.dimensions='3D'; cu.bevel_depth=.028; sp=cu.splines.new('BEZIER'); P=[m@Vector((.4,1.35,0)),Vector((1.15,.5,1.0)),Vector((1.2,-.3,-.3)),Vector((.7,-1.0,-1.0)),Vector((-.4,-1.15,-1.1)),Vector((-.95,-.7,-.9))]
        sp.bezier_points.add(len(P)-1)
        for b,q in zip(sp.bezier_points,P): b.co=q; b.handle_left_type=b.handle_right_type='AUTO'
        o=bpy.data.objects.new('w',cu); o.data.materials.append(wm); bpy.context.collection.objects.link(o)
        for q in((-1.05,-.7,-.85),(-.75,-1.1,-.95)): sph(q,.17,wm,(1,1,.8)); cyl(Vector(q)+Vector((.02,-.13,0)),.1,.1,BLK(.6),(R(90),0,0))
    return cam,look,lens
def render(k):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene
    cam,look,lens=main(k); bpy.context.view_layer.update()
    c=bpy.data.cameras.new('c'); c.lens=lens; co=bpy.data.objects.new('c',c); s.collection.objects.link(co); s.camera=co
    d=Vector(cam).normalized(); co.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler(); bpy.context.view_layer.update()
    # frame: fit projected bounds
    dg=bpy.context.evaluated_depsgraph_get(); pts=[]
    for o in s.objects:
        if o.type in('MESH','CURVE','FONT'): pts+=[o.matrix_world@Vector(b) for b in o.evaluated_get(dg).bound_box]
    Q=co.rotation_euler.to_matrix(); X=Q@Vector((1,0,0)); Y=Q@Vector((0,1,0)); xs=[p.dot(X) for p in pts]; ys=[p.dot(Y) for p in pts]; zs=[p.dot(d) for p in pts]
    mid=X*(max(xs)+min(xs))/2+Y*(max(ys)+min(ys))/2+d*(max(zs)+min(zs))/2; size=max(max(xs)-min(xs),max(ys)-min(ys)); dist=size*1.02*lens/36+(max(zs)-min(zs))*.25
    co.location=mid+d*dist; f=size/3
    low=min(p.z for p in pts)
    fl=plane((0,0,low-.01),60,60,M('floor',(.0035,.0035,.004),.42)); 
    def area(l,e,sz,col=(1,1,1)):
        L=bpy.data.lights.new('a','AREA'); L.energy=e*f*f; L.size=sz*f; L.color=col; o=bpy.data.objects.new('a',L); o.location=mid+Vector(l)*f; o.rotation_euler=(mid-o.location).to_track_quat('-Z','Y').to_euler(); s.collection.objects.link(o)
    area((-3.5,-3,4.5),420,2.2,(1,.95,.88)); area((4,-1,2.5),170,1.4,(.8,.88,1)); area((0,4.5,3.5),380,2.5); area((0,-5,.6),45,3)
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.02,.02,.022,1)
    s.render.engine='CYCLES'; s.cycles.samples=int(sys.argv[1]); s.cycles.use_denoising=True; s.cycles.max_bounces=10
    s.render.resolution_x=s.render.resolution_y=int(sys.argv[2]); s.view_settings.view_transform='AgX'; s.view_settings.look='AgX - Medium High Contrast'
    s.render.filepath='%s.png'%k; s.render.image_settings.file_format='PNG'; bpy.ops.render.render(write_still=True)
for k in sys.argv[3:]:
    t=time.time(); render(k); print('DONE',k,round(time.time()-t,1),flush=True)
