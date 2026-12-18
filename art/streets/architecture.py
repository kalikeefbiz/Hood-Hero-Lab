"""Street-scale facades. Local fronts face +Z. Storeys rise from the back of the pavement."""
from math import pi,cos,sin
from random import Random
from public_realm import IRON, BRONZE, CREAM, WHITE, placard, bollard
from textures import window, SIGNS

def bays(m,w,d):
    for turn,span,depth in [(0,w,d),(pi/2,d,w),(pi,w,d),(-pi/2,d,w)]:
        with m.local(0,0,turn):
            with m.local(0,depth/2):yield span,turn

def entrance(m,x,y,z,w=2.3,h=2.87,frame=BRONZE):
    with m.local(x,z):
        m.panel(0,y,.018,w+.25,h+.15,'191e23')
        for s in [-1,1]:
            m.panel(s*w*.25,y+.13,.052,w*.5-.1,h-.18,'d6c9b6','Glass',window(20))
            m.box(s*w*.5,y,.087,.1,h,.17,frame)
            m.box(.104*s,y+.85,.16,.041,.65,.07,'edcb84')
        m.box(0,y,.082,.075,h,.11,frame)
        m.box(0,y+h,.089,w+.12,.17,.17,frame)
        m.box(0,y,.095,w,.12,.18,frame)

def canopy(m,w,y,depth,col,striped=False):
    n=max(1,int(w/.42)) if striped else 1
    for i in range(n):
        a=-w/2+i*w/n
        b=a+w/n
        c=CREAM if striped and i%2 else col
        m.face([(a,y,depth),(b,y,depth),(b,y+.68,.02),(a,y+.68,.02)],c)
        m.face([(a,y+.68,.02),(b,y+.68,.02),(b,y,depth),(a,y,depth)],c,shade=.56)
        m.panel((a+b)/2,y-.22,depth,w/n,.22,c)
    for s in [-1,1]:
        a=s*w/2
        pts=[(a,y,depth),(a,y,0),(a,y+.68,0)]
        m.face(pts if s>0 else pts[::-1],col)
    m.box(0,y-.08,.46,w*.77,.052,.075,'ffe4a8','Bulb')

def retail(m,width,index,awning=True,store=True):
    # Exterior only. Door leaves, bulkhead, lintels, recessed glass, lit transom and valance.
    n=max(1,round((width-2.65)/3.3))
    bay=(width-2.65)/n
    trim=SIGNS[index][2]
    m.panel(0,0,.017,width,4.43,trim)
    entrance(m,1.26-width/2,.03,.048,1.98,2.88)
    for j in range(n):
        x=-width/2+2.52+(j+.5)*bay
        m.panel(x,.52,.055,bay-.115,2.56,WHITE,'Glass',window(48+(j+index)%16 if store else 16+(j+index)%16))
        m.box(x-bay/2,.09,.13,.103,3.16,.22,IRON)
        m.box(x,.35,.16,bay,.15,.31,BRONZE)
    for s in [-1,1]:m.box(s*(width*.5-.1),0,.14,.19,4.44,.28,IRON)
    if awning:
        canopy(m,width-.15,3.05,1.28,trim,index in [9,15,24,27])
        placard(m,0,3.08,1.31,min(5.45,width*.85),.83,index,trim)
    else:
        m.box(0,3.13,.58,width,.21,1.16,IRON)
        placard(m,0,3.32,.22,min(5.7,width*.9),1,index,trim)
        m.box(0,3.04,.92,width*.76,.084,.08,'ffeac9','Bulb')

def roof(m,w,d,y,rng):
    for span,_ in bays(m,w,d):
        m.box(0,y,0,span+.19,.36,.19,IRON)
    for k in [-1,1]:
        m.box(k*w*.22,y,0,w*.21,1.43,d*.3,'7a7770')
        for j in range(4):
            m.panel(k*w*.22,y+.25+j*.24,d*.15+.008,w*.18,.12,IRON)
    m.beam((0,y,0),(0,y+5.4,0),.068,IRON)
    for k in range(3):m.box(0,y+4+k*.56,0,1.34,.04,.045,IRON)

def upper(m,w,d,y,floors,rng,style,col,floor=3.25):
    # Curtain-wall, Deco and punched masonry bays share the same window sheet.
    H=floor*floors
    mat=['Metal','Stone','Brick','Stone'][style]
    m.box(0,y,0,w,H,d,col,mat)
    for span,turn in bays(m,w,d):
        n=max(2,round((span-.8)/[2.42,2.63,2.86,3.3][style]))
        step=(span-.8)/n
        for j in range(n):
            x=(j-(n-1)*.5)*step
            if style in [0,1,3]:
                width=[.083,.29,.18,.53][style]
                m.box(x-step/2,y,.069,width,H,.16,['52616d',CREAM,IRON,'afa08b'][style])
                if j==n-1:m.box(x+step/2,y,.069,width,H,.16,['52616d',CREAM,IRON,'afa08b'][style])
            for f in range(floors):
                low=y+floor*f
                ww=step*[.985,.8,.58,.76][style]
                h=floor*[.83,.73,.57,.66][style]
                sill=low+floor*[.075,.18,.24,.22][style]
                ix=(0 if style==0 else 16 if style!=2 else 32)+rng.randrange(16)
                m.panel(x,sill-.081,.018,ww+.12,h+.15,'222832')
                m.panel(x,sill,.035,ww,h,WHITE,'Glass',window(ix))
                if style==2 and f<5:
                    m.box(x,sill-.16,.134,ww+.32,.145,.31,'bca68e')
                    m.panel(x,sill+h+.077,.04,ww+.32,.205,'c9b39c')
                if style==3:m.panel(x,sill-.43,.055,ww,.32,'665f57')
        if style in [0,3]:
            for f in range(floors):
                m.box(0,y+floor*f,.08,span+.18,.16,.2,'535e62' if style==0 else 'cabca6')
    for delta,over,h,c in [(0,.42,.24,IRON),(.24,.69,.23,CREAM if style else '899796')]:
        m.box(0,y+H+delta,0,w+over,h,d+over,c)
    return y+H+.47

def commercial(m,x,z,w,d,turn,signs,floors,style,seed):
    rng=Random(seed)
    trim=['303f4b','ae937c','b0684b','b5b6b5'][style]
    color=rng.choice([['223747','2a3e46','2a333d'],['c1b29c','ceb397','958378'],['c48764','b88269','b86248'],['c9baa9','b9b0a4']][style])
    with m.local(x,z,turn):
        m.box(0,0,0,w,4.65,d,trim,'Stone',solid='building',base=.45)
        for span,side in bays(m,w,d):
            if side==0:
                width=span/len(signs)
                for i,index in enumerate(signs):
                    with m.local(-span/2+(i+.5)*width,0):
                        retail(m,width,index,index in [4,5,7,9,10,11,15,24,27],index not in [1,6,7,23,26])
            elif side==pi:
                m.panel(-span*.24,.02,.018,4,3.35,'b6aea2','Shutter')
                m.box(-span*.24,3.3,.13,4.2,.24,.35,IRON)
                entrance(m,span*.24,0,0,1.42,2.33,IRON)
                m.box(0,1.12,.14,.94,1.36,.27,'62696a')
                for j in range(3):m.box(j*.18,2.36,.09,.058,2.33,.09,IRON)
            else:
                n=max(2,int(span/3))
                for j in range(n):
                    a=(j-(n-1)*.5)*span/n
                    m.panel(a,.68,.025,span/n-.39,2.87,WHITE,'Glass',window(16+rng.randrange(16)))
                    m.box(a,3.62,.134,span/n-.15,.16,.29,IRON)
                m.box(0,.18,.05,span,.41,.11,IRON)
        m.box(0,4.44,0,w+.64,.27,d+.64,IRON)
        tall=floors>11
        y=upper(m,w,d,4.7,min(floors,4) if tall else floors,rng,style,color)
        if tall:
            w,d=w-2.3,d-2.3
            y=upper(m,w,d,y,floors-6,rng,style,color)
            w,d=w-2.6,d-2.6
            y=upper(m,w,d,y,2,rng,style,color)
            if style==1:
                m.box(0,y,0,w*.69,3,d*.69,trim,'Stone')
                m.box(0,y+3,0,w*.51,2,d*.51,BRONZE)
                m.beam((0,y+5,0),(0,y+14,0),1.5,BRONZE,sides=8,end=.12)
                m.box(0,y+14,0,.23,.24,.23,'f54837','Neon')
        roof(m,w,d,y,rng)

def staircase(m,width,depth,height,steps,landing,stone='e0d4bd'):
    # Front edge at z=0. Each step also contributes a walkable surface.
    run=depth/steps
    for k in range(steps):
        h=(k+1)*height/steps
        z=-(k+.5)*run
        m.box(0,0,z,width,h,run,stone,'Stone')
        m.level(0,z,width,run,h)
    if landing:
        m.box(0,0,-depth-landing/2,width,height,landing,stone,'Stone')
        m.level(0,-depth-landing/2,width,landing,height)
    for s in [-1,1]:
        x=s*(width/2-.09)
        m.solid('railing',x,-(depth+landing)/2,.18,depth+landing)
        for k in range(0,steps,2):
            m.box(x,(k+1)*height/steps,-(k+.5)*run,.057,.93,.057,IRON)
        m.beam((x,1.04,0),(x,height+1,-depth),.054,BRONZE)
        if landing:
            m.box(x,height,-depth-landing/2,.12,.98,landing,IRON)

def hall(m,x,z):
    with m.local(x,z):
        # Raised portico and civic rotunda, footprint 26 x 18 m.
        m.box(0,0,-15,26,13,18,'dccdb2','Stone',solid='city-hall')
        staircase(m,19,3,1.44,9,3)
        for s in [-1,1]:
            m.box(s*11.25,0,-4.42,3.5,1.61,3.16,'c8b59e','Stone',solid='plinth')
            m.box(s*11.25,1.61,-4.42,3.7,.23,3.42,'e9d9bc','Stone')
            m.beam((s*11.25,1.84,-4.4),(s*11.25,4.2,-4.4),.22,BRONZE,end=.12)
            m.beam((s*11.25,4.2,-4.4),(s*11.25,5.03,-4.4),.34,'ffdd91','Bulb',8,.47)
            m.beam((s*11.25,5.03,-4.4),(s*11.25,5.41,-4.4),.52,IRON,sides=8,end=.05)
        for i in range(6):
            a=(i-2.5)*3.37
            m.solid('column',a,-3.99,1.24,1.24)
            m.box(a,1.44,-4,1.44,.48,1.44,'f2e3ca','Stone')
            for y,r,h in [(1.92,.76,.22),(2.14,.67,.19),(10.03,.6,.26),(10.29,.76,.38)]:
                m.beam((a,y,-4),(a,y+h,-4),r,CREAM,'Stone',14)
            m.beam((a,2.33,-4),(a,10.03,-4),.60,'f6e4c7','Stone',16,.48)
            for k in range(12):
                ang=2*pi*k/12
                m.beam((a+.59*cos(ang),2.38,-4+.59*sin(ang)),(a+.47*cos(ang),10,-4+.47*sin(ang)),.041,'bfb096',sides=4)
            m.box(a,10.67,-4,1.66,.26,1.66,'f2e1c5','Stone')
        for a in [-6.74,-3.37,0,3.37,6.74]:
            entrance(m,a,1.44,-6,2.33,3.43)
            m.panel(a,5.33,-5.96,2.26,4.42,WHITE,'Glass',window(16))
            m.box(a,5,-5.77,2.63,.21,.53,'eddbbe','Stone')
            m.box(a,9.86,-5.74,1.44,.14,.33,'ffe4b4','Bulb')
        for y,w,h,depth,c in [(10.9,19.8,1.8,4.3,CREAM),(12.7,20.4,.26,4.8,BRONZE),(12.96,20.8,.34,5,'e9d9bb')]:
            m.box(0,y,-4.84,w,h,depth,c,'Stone')
        placard(m,0,11.03,-2.59,8.5,1.47,0,BRONZE)
        m.face([(-10.4,13.3,-2.36),(10.4,13.3,-2.36),(0,17.61,-2.36)],'c3ab8b','Stone')
        for s in [-1,1]:
            m.beam((s*10.5,13.3,-2.29),(0,17.7,-2.29),.32,CREAM,sides=8)
            m.beam((s*9.1,13.51,-2.28),(0,17.2,-2.28),.093,BRONZE,sides=6)
        for r,z2,c in [(1.33,-2.19,BRONZE),(.99,-2.08,'355452'),(.68,-2.01,'dcb567')]:
            m.beam((0,15.04,-2.4),(0,15.04,z2),r,c,sides=16)
        # Relief above the entablature: eight-point seal and gilded dentil moulding.
        for k in range(8):
            a=k*pi/4
            m.face([(cos(a-.36)*.47,15.04+sin(a-.36)*.47,-1.98),(cos(a)*.96,15.04+sin(a)*.96,-1.98),(cos(a+.36)*.47,15.04+sin(a+.36)*.47,-1.98)],'fde4a6')
        for i in range(-22,23):
            m.box(i*.44,12.51,-2.61,.21,.21,.24,'f5e4bf','Stone')
        for i in [-1,1]:
            m.box(i*7,11.52,-2.64,3.34,.23,.22,BRONZE)
            for j in range(5):
                m.box(i*(5.84+j*.56),11.28,-2.56,.15,.67,.12,BRONZE)
        with m.local(0,-15):
            for span,side in bays(m,26,18):
                n=int(span/3)
                for i in range(n):
                    a=(i-(n-1)/2)*span/n
                    if side==0 and abs(a)<9:continue
                    for y in [1.13,5.59,9.4]:
                        m.panel(a,y,.05,1.63,2.95,WHITE,'Glass',window(16+i))
                        m.box(a,y-.19,.17,2,.18,.36,CREAM,'Stone')
                    m.box(a-1.27,0,.18,.38,12.92,.35,CREAM,'Stone')
            m.box(0,13,0,26.8,.51,18.8,'e7d7bc','Stone')
            m.box(0,13.51,0,26,.47,18,BRONZE)
            for y,h,r,t,c in [(13.98,.65,7.5,7.5,CREAM),(14.63,4.12,6.3,6.3,'6b6255'),(18.75,.59,7.14,7.14,CREAM),(19.34,.62,6.7,6.52,'486560'),(19.96,2.26,6.52,5.66,'4b726b'),(22.22,2.27,5.66,3.71,'46675e'),(24.49,1.51,3.71,1.28,'395650'),(26,1.98,1.28,1.28,CREAM),(27.98,2.39,1.49,.09,BRONZE)]:
                m.beam((0,y,0),(0,y+h,0),r,c,sides=24,end=t)
            for i in range(16):
                with m.local(0,0,i*pi/8):
                    m.beam((0,14.6,6.51),(0,18.76,6.51),.31,CREAM,sides=8)
                    m.box(0,14.8,6.83,.36,.16,.25,CREAM,'Bulb')
                    pts=[(0,19.36,6.76),(0,20,6.6),(0,22.24,5.72),(0,24.51,3.79),(0,26.09,1.31)]
                    for a,b in zip(pts,pts[1:]):m.beam(a,b,.087,BRONZE,sides=4)
