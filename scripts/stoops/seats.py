"""Step 3 of 3: finds the tread to sit on in each profile. See measure.cjs."""
import sys
import json,math
s=json.load(open(sys.argv[1]+'/steps.json'));out=[];n0=0
Ls=[-1,-.6,-.2,.2,.6,1]
def tread(p):
    # p index i -> d=-3.4+.1i ; walk in from the street
    g=None
    for i in range(len(p)-1,-1,-1):
        if p[i]>0.06: g=i+1;break
    if g is None: return None
    i=g-1; runs=[]
    while i>=0:
        y=p[i]; j=i
        while j-1>=0 and abs(p[j-1]-y)<0.03: j-=1
        runs.append((y,i,j)); i=j-1
        if len(runs)>6: break
    prev=0
    for k,(y,a,b) in enumerate(runs):
        if y-prev>0.27 or y<prev: return None   # a wall, not a step
        prev=y
        if 0.3<=y<=0.62 and (a-b+1)>=3:
            f=min(len(p)-1,a+3); return (y,a,max(0,p[f]),g)
    return None
for h in s:
    t={l:tread(h['L'][{-1:'-1',1:'1'}.get(l,str(l))]) for l in Ls}
    seats=[]
    for side in(-1,1):
        o=[abs(l) for l in Ls if l*side>0 and t[l]]
        ref=t[side*.2]
        if not ref: continue
        o=[l for l in(.2,.6,1) if t[side*l] and abs(t[side*l][0]-ref[0])<.03 and abs(t[side*l][1]-ref[1])<=1]
        if .6 not in o: continue
        seats.append((side*(.75 if 1 in o else .45),ref))
    if not seats: n0+=1; continue
    if abs(seats[0][0])<.6: seats=seats[:1]
    fx,fz=math.sin(h['f']),math.cos(h['f'])
    for l,(y,a,foot,g) in seats:
        de=-3.4+.1*a+.05; dh=de-.15; dg=max(-3.4+.1*g+.35, dh+.75)
        P=lambda d:(round(h['x']+fx*d+fz*l,2),round(h['z']+fz*d-fx*l,2))
        out.append([h['id'],*P(dh),*P(dg),round(h['f'],3),round(y,2),round(foot,2)])
print(len(s),'homes, without',n0,'seats',len(out));
from collections import Counter
print(Counter(h['hood'] for h in s if any(o[0]==h['id'] for o in out)));print(Counter((o[6],o[7]) for o in out))
json.dump(out,open('src/strip/generated/stoops.json','w'))
