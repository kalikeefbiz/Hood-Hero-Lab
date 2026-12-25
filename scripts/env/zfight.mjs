// Lists surfaces that lie in the same plane and are drawn at the same depth, so they flicker (z-fighting).
//   node scripts/env/zfight.mjs <out.json> [--base http://127.0.0.1:4173/]
// Pairs separated by surfaceLayers.ts are left out: those are settled. Needs a built site being served.
import { chromium } from "playwright";
import fs from "node:fs";
const [out, ...rest] = process.argv.slice(2);
const base = rest.includes("--base") ? rest[rest.indexOf("--base") + 1] : "http://127.0.0.1:4173/";
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined), args:["--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"] });
const p = await b.newPage({viewport:{width:400,height:300}}); p.on("pageerror",e=>console.error(e.message));
await p.goto(`${base}strip.html?select&sandbox&full`);
await p.waitForFunction(()=>window.__strip&&!document.querySelector("#progress"),null,{timeout:200000});
const res=await p.evaluate(()=>{ const s=__strip; window.requestAnimationFrame=()=>0; s.scene.updateMatrixWorld(true);
 const T=[]; let V=null; const skip=/Decal|SC_Far|Leaves|Wire/;
 const roots=s.scene.children.filter(c=>c.userData.placed||Object.values(c.userData).some(x=>x&&x.file)||/^assets\//.test(c.name));
 const nameOf=r=>(Object.values(r.userData).find(x=>x&&x.file)?.file||r.name).split("/").pop();
 for(const r of roots) r.traverse(o=>{ if(!o.isMesh||Array.isArray(o.material)||skip.test(o.material.name)||o.name==="shadow-shape")return;
  const pos=o.geometry.attributes.position, ix=o.geometry.index, n=ix?ix.count:pos.count; V??=s.camera.position.clone().constructor;
  const vs=new Float32Array(pos.count*3), v=new V(); for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);vs[i*3]=v.x;vs[i*3+1]=v.y;vs[i*3+2]=v.z}
  for(let i=0;i<n;i+=3){const a=(ix?ix.getX(i):i)*3,c=(ix?ix.getX(i+1):i+1)*3,d=(ix?ix.getX(i+2):i+2)*3;
   const ux=vs[c]-vs[a],uy=vs[c+1]-vs[a+1],uz=vs[c+2]-vs[a+2],wx=vs[d]-vs[a],wy=vs[d+1]-vs[a+1],wz=vs[d+2]-vs[a+2];
   let nx=uy*wz-uz*wy,ny=uz*wx-ux*wz,nz=ux*wy-uy*wx;const L=Math.hypot(nx,ny,nz);if(L<0.02)continue;nx/=L;ny/=L;nz/=L;
   T.push({p:[[vs[a],vs[a+1],vs[a+2]],[vs[c],vs[c+1],vs[c+2]],[vs[d],vs[d+1],vs[d+2]]],n:[nx,ny,nz],d:nx*vs[a]+ny*vs[a+1]+nz*vs[a+2],f:nameOf(r),m:o.material.name,o:o.id,u:o.material.polygonOffset?o.material.polygonOffsetUnits:0}); } });
 const clip=(P,Q)=>{let out=P;const sg=Math.sign((Q[1][0]-Q[0][0])*(Q[2][1]-Q[0][1])-(Q[1][1]-Q[0][1])*(Q[2][0]-Q[0][0]));for(let i=0;i<3&&out.length;i++){const A=Q[i],B=Q[(i+1)%3],h=X=>sg*((B[0]-A[0])*(X[1]-A[1])-(B[1]-A[1])*(X[0]-A[0]));const inp=out;out=[];for(let j=0;j<inp.length;j++){const X=inp[j],Y=inp[(j+1)%inp.length],hx=h(X),hy=h(Y);if(hx>=0)out.push(X);if(hx*hy<0){const t=hx/(hx-hy);out.push([X[0]+t*(Y[0]-X[0]),X[1]+t*(Y[1]-X[1])])}}}let a=0;for(let i=1;i+1<out.length;i++)a+=(out[i][0]-out[0][0])*(out[i+1][1]-out[0][1])-(out[i][1]-out[0][1])*(out[i+1][0]-out[0][0]);return Math.abs(a)/2};
 const G=new Map(), C=3; T.forEach((t,i)=>{const ax=t.ax=[0,1,2].reduce((a,k)=>Math.abs(t.n[k])>Math.abs(t.n[a])?k:a,0),[u,w]=[[1,2],[0,2],[0,1]][ax];t.q=t.p.map(x=>[x[u],x[w]]);
  const us=t.q.map(x=>x[0]),ws=t.q.map(x=>x[1]);t.b=[Math.min(...us),Math.max(...us),Math.min(...ws),Math.max(...ws)];const db=Math.round(t.d/0.02);
  for(let a=Math.floor(t.b[0]/C);a<=Math.floor(t.b[1]/C);a++)for(let c=Math.floor(t.b[2]/C);c<=Math.floor(t.b[3]/C);c++){const k=ax+(t.n[ax]>0?"+":"-")+db+","+a+","+c;let g=G.get(k);if(!g)G.set(k,g=[]);g.push(i)}});
 const done=new Set(), hits=new Map(); let pairs=0;
 for(const [k,g] of G){const m=k.match(/^(\d[+-])(-?\d+),(.*)$/);const nb=G.get(m[1]+(Number(m[2])+1)+","+m[3])??[];
  const go=(i,j)=>{if(i===j)return;const A=T[i],B=T[j];if(Math.abs(A.u-B.u)>=2)return;if(A.b[0]>=B.b[1]||B.b[0]>=A.b[1]||A.b[2]>=B.b[3]||B.b[2]>=A.b[3])return;
   if(A.n[0]*B.n[0]+A.n[1]*B.n[1]+A.n[2]*B.n[2]<0.9995)return;const gap=Math.max(...B.p.map(x=>Math.abs(A.n[0]*x[0]+A.n[1]*x[1]+A.n[2]*x[2]-A.d)));if(gap>0.006)return;
   const id=i<j?i*1e6+j:j*1e6+i;if(done.has(id))return;done.add(id);const ar=clip(A.q,B.q)/Math.abs(A.n[A.ax]);if(ar<0.003)return;pairs++;
   const near=gap<0.001,key=[[A.f+":"+A.m,B.f+":"+B.m].sort().join(" + "),near?"touching":"1-6mm"].join(" | ");let h=hits.get(key);if(!h)hits.set(key,h={area:0,n:0,diff:A.m!==B.m,spots:{},best:0});h.area+=ar;h.n++;
   const c=B.p.reduce((s,x)=>s.map((q,z)=>q+x[z]/3),[0,0,0]);if(ar>h.best){h.best=ar;h.at=c.map(x=>+x.toFixed(1));h.nrm=A.n.map(x=>+x.toFixed(1))}h.spots[Math.round(c[0]/15)+","+Math.round(c[2]/15)]=1};
  for(let x=0;x<g.length;x++){for(let y=x+1;y<g.length;y++)go(g[x],g[y]);for(const j of nb)go(g[x],j)}}
 return {roots:roots.length,tris:T.length,pairs,hits:[...hits].map(([k,h])=>({k,area:+h.area.toFixed(2),n:h.n,diff:h.diff,spots:Object.keys(h.spots).length,at:h.at,nrm:h.nrm})).sort((a,b)=>b.area-a.area)};
});
fs.writeFileSync(out,JSON.stringify(res)); console.log(res.roots,res.tris,res.pairs,res.hits.length);
for(const t of ["touching","1-6mm"]) for(const d of [true,false]){const h=res.hits.filter(x=>x.k.endsWith(t)&&x.diff===d);console.log("\n##",t,d?"different surfaces":"same surface",h.length,"kinds",h.reduce((a,x)=>a+x.area,0).toFixed(0),"m2");for(const x of h.slice(0,d?32:8))console.log(x.area,x.n,x.spots,x.at.join(","),x.nrm.join(","),x.k)}
await b.close();
