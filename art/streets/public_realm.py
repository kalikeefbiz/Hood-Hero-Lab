"""Shared kerbs, street furniture and street trees for the central and north districts."""
from math import pi,cos,sin
from random import Random
from textures import sign
from mesh import WHITE
IRON='31363b'
BRONZE='84613c'
CREAM='e0d1b6'

def placard(m,x,y,z,w,h,index,trim=IRON):
    m.box(x,y,z,w+.12,h+.12,.12,trim)
    m.panel(x,y+.06,z+.064,w,h,WHITE,'Lettering',sign(index))

def lamp(m,x,z,direction,classic=False):
    with m.local(x,z,direction):
        m.solid('lamp',0,0,.34,.34)
        m.beam((0,0,0),(0,.52,0),.21,IRON,end=.14)
        m.beam((0,.52,0),(0,5.85,0),.105,IRON,end=.068)
        m.beam((0,5.32,0),(0,6.03,1.25),.045,IRON,sides=4)
        m.beam((0,5.85,0),(0,6.14,.78),.073,IRON)
        m.beam((0,6.14,.78),(0,6.14,2.05),.063,IRON)
        m.box(0,6.08,2,.38,.16,.85,IRON)
        m.box(0,6.025,2,.31,.06,.72,'ffd992','Bulb')
        a,b=m.transform(0,2)
        m.lamps.append([round(a,2),6,round(b,2)])
        if classic:
            m.beam((0,3.45,0),(0,3.45,-.63),.05,IRON)
            m.beam((0,3.45,-.63),(0,3.92,-.63),.15,'ffdfaa','Bulb',end=.245)
            m.beam((0,3.92,-.63),(0,4.17,-.63),.28,IRON,end=.04)
            for h in [.57,3.39,4.4,5.81]:m.beam((0,h,0),(0,h+.09,0),.134,BRONZE)

def tree(m,x,z,seed,height=5):
    rng=Random(seed)
    with m.local(x,z):
        m.solid('tree',0,0,.49,.49)
        m.ground(0,.012,0,1.56,1.56,'625547','Lawn')
        for s in [-1,1]:
            m.box(.77*s,0,0,.07,.044,1.6,IRON)
            m.box(0,0,.77*s,1.5,.044,.07,IRON)
        m.beam((0,0,0),(.06,height*.73,0),.19,'503e30',end=.099)
        for k in range(6):
            a=k*2.4
            r=rng.uniform(.85,1.44) if k else 0
            h=height+rng.uniform(-.7,.65) if k else height+1
            dx,dz=cos(a)*r,sin(a)*r
            m.beam((.04,height*.51,0),(dx,h,dz),.082,'46382c',sides=4,end=.021)
            with m.local(dx,dz,a):
                for side in [0,pi/2]:
                    with m.local(0,0,side):
                        w=rng.uniform(1.12,1.75)
                        m.face([(-w,h-w,.4),(w,h-w,.4),(w,h+w,-.42),(-w,h+w,-.42)],rng.choice([WHITE,'ebd783','b6cc9a']),'Leaves',(0,0,1,1),(.5,.5,1,1))
                m.ground(0,h,0,2.25,2.25,'dcdeae','Leaves',(0,0,1,1))

def bench(m,x,z,turn=0):
    with m.local(x,z,turn):
        m.solid('bench',0,0,2.13,.63)
        for k in range(4):m.box(0,.415,.23-k*.15,2.1,.065,.13,'96603c')
        for k in range(3):m.box(0,.57+k*.135,-.27,2.1,.107,.055,'835036')
        for i in [-.8,.8]:
            m.box(i,0,0,.095,.43,.48,IRON)
            m.box(i,.38,-.31,.075,.56,.08,IRON)
            m.box(i,.48,.2,.055,.2,.055,IRON)
            m.box(i,.67,-.04,.075,.053,.57,IRON)

def bin_(m,x,z):
    m.solid('bin',x,z,.61,.61)
    m.beam((x,0,z),(x,.89,z),.32,'35413e',sides=9,end=.38)
    m.beam((x,.87,z),(x,.98,z),.395,IRON,sides=9)
    m.beam((x,.98,z),(x,.99,z),.28,'10141a',sides=9)

def bollard(m,x,z):
    m.solid('bollard',x,z,.24,.24)
    m.beam((x,0,z),(x,.94,z),.127,IRON,end=.093)
    m.beam((x,.78,z),(x,.85,z),.11,'efbc62')

def signal(m,x,z,turn,index):
    with m.local(x,z,turn):
        m.solid('signal',0,0,.29,.29)
        m.beam((0,0,0),(0,6.2,0),.135,IRON,end=.087)
        m.beam((0,5.95,0),(4.6,5.95,0),.085,IRON)
        m.beam((0,5.22,0),(1.46,5.95,0),.047,IRON,sides=4)
        placard(m,1.45,4.94,0,2.2,.49,index)
        m.box(4.3,4.62,0,.53,1.34,.38,'bf8429')
        for s in (1,-1):
            if s==1:m.panel(4.3,4.66,.2,.44,1.24,'252928')
            for j,col in enumerate(['37c798','594739','683536']):
                h=4.89+.39*j
                m.beam((4.3,h,.19*s),(4.3,h,.26*s),.148,col,sides=8)
                m.box(4.3,h+.15,.29*s,.34,.037,.23,IRON)

def shelter(m,x,z,turn,index=21):
    with m.local(x,z,turn):
        m.box(0,0,-.86,5.55,2.47,.12,IRON,solid='shelter')
        for s in [-1,1]:
            m.box(2.7*s,0,.105,.1,2.5,1.81,IRON,solid='shelter')
            m.panel(s*1.23,.45,-.79,2.33,1.78,WHITE,'Glass',(.01,.01,.119,.119))
        m.box(0,2.45,.06,5.96,.23,2.38,IRON)
        m.box(0,2.39,.76,4.85,.07,.12,CREAM,'Bulb')
        placard(m,0,2.25,1.29,2.43,.54,index)
        bench(m,-.56,-.33)

def segment(m,x,z,turn,length,north=False):
    # Two-lane road. At intersections the adjoining block supplies the asphalt.
    with m.local(x,z,turn):
        m.ground(0,-.15,0,length,9.4,'eeeeef','Road')
        m.level(0,0,length,9.4,-.15)
        for s in (-1,1):
            m.ground(0,-.142,s*.108,length,.085,'dfb35b','Metal')
            m.ground(0,-.143,s*4.48,length,.117,'cbc3b4','Metal')
            m.ground(0,-.141,s*4.07,length,.063,'b6aca0','Metal')
            for a in range(-int(length/2)+4,int(length/2)-2,6):
                m.ground(a,-.141,s*2.46,2.7,.093,'ded5c3','Metal')
        for a in (-length/2+1.45,length/2-1.45):
            for k in range(10):
                m.ground(a,-.135,-4.05+k*.9,2.55,.46,'d5cdb8','Metal')
            m.ground(a-1.75*(1 if a>0 else -1),-.137,0,.19,9.1,'d1c7b8','Metal')
        for s in [-1,1]:
            a=s*length*.22
            m.ground(a,-.132,4.28*s,.86,.49,IRON,'Metal')
            for k in range(6):m.ground(a-.33+k*.126,-.128,4.28*s,.055,.41,'74716d','Metal')

def pavement(m,x,z,w,d):
    m.box(x,-.165,z,w,.165,d,WHITE,'Paving')
    for dx,dz,width,dep in [(w/2-.135,0,.27,d),(0,d/2-.135,w-.54,.27)]:
        for s in [-1,1]:
            m.ground(x+dx*s,.006,z+dz*s,width,dep,'d1c9bf','Stone')

def street_grid(m,x0,x1,z0,z1,left,above):
    # A block owns its north and west streets, including their intersection.
    w,d=x1-x0,z1-z0
    x,z=(x0+x1)/2,(z0+z1)/2
    pavement(m,x,z,w,d)
    if above:segment(m,x,z0-4.7,0,w)
    if left:segment(m,x0-4.7,z,pi/2,d)
    if left and above:
        m.ground(x0-4.7,-.15,z0-4.7,9.4,9.4,'eeeeef','Road')
        m.level(x0-4.7,z0-4.7,9.4,9.4,-.15)

def manhole(m,x,z):
    with m.local(x,z):
        for radius,height,color in [(.47,-.137,'514c47'),(.41,-.134,'27282a'),(.37,-.131,'464344')]:
            m.beam((0,-.149,0),(0,height,0),radius,color,sides=12)
        for s in range(-2,3):
            m.ground(0,-.125,s*.113,.58-abs(s)*.068,.046,'272829','Metal')

def hydrant(m,x,z):
    with m.local(x,z):
        m.solid('hydrant',0,0,.52,.34)
        for y,r,h,c,t in [(0,.175,.63,'9b3022',.15),(.63,.197,.063,'c2422c',.197),(.693,.179,.134,'ad3225',.08),(.825,.065,.081,IRON,.065)]:
            m.beam((0,y,0),(0,y+h,0),r,c,sides=8,end=t)
        for s in [-1,1]:
            m.beam((0,.46,0),(s*.24,.46,0),.088,'ae3e29')
            m.beam((s*.24,.46,0),(s*.29,.46,0),.11,BRONZE)

def newsrack(m,x,z,turn):
    with m.local(x,z,turn):
        m.solid('rack',0,0,1.46,.51)
        for i in [-1,1]:
            a=i*.363
            c='234861' if i<0 else 'b35b31'
            m.box(a,0,0,.44,.57,.4,c)
            m.box(a,.57,0,.675,.81,.5,c)
            m.panel(a,.65,.254,.51,.54,'d4cdbd')
            m.panel(a,.81,.256,.44,.23,'554a43')
            for k in range(3):m.panel(a,.682+k*.036,.258,.43,.014,IRON)
            m.panel(a,1.09,.258,.44,.045,'8f3025')
            m.box(a,1.27,.28,.44,.031,.06,IRON)

def contact(m):
    # Soft baked contact over the paving, with no extra textures or transparent draws.
    for w in m.walls:
        label=w['id'].split('-')[3]
        if label in ('column','railing','flag','entry'):continue
        x0,x1,z0,z1=[w[k] for k in ('x0','x1','z0','z1')]
        width=min(.82,.23+.055*min(x1-x0,z1-z0))
        y=.0125
        if label in ('lamp','signal','hydrant','bollard'):width=.19
        ring=[(x0,z1),(x1,z1),(x1,z0),(x0,z0)]
        outer=[(x0-width,z1+width),(x1+width,z1+width),(x1+width,z0-width),(x0-width,z0-width)]
        for i in range(4):
            points=[outer[i-1],outer[i],ring[i],ring[i-1]]
            m.face([(x,y,z) for x,z in points],WHITE,'Paving',(0,0,1,.17),(1,1,.38,.38))
