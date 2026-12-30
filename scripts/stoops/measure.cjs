// Makes src/strip/generated/stoops.json: where people can sit on the front steps of the city's homes, measured from
// the street models as the game loads them. Run again when homes or their doors move (`npx vite preview --port 4199` first):
//   W=$(mktemp -d); npx vite-node scripts/stoops/homes.ts $W; node scripts/stoops/measure.cjs $W; python3 scripts/stoops/seats.py $W
const W = process.argv[2];
const { chromium } = require('playwright');const fs=require('fs');
(async()=>{ const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:300,height:200}});p.on('pageerror',e=>console.log('ERR',String(e).slice(0,300)));
await p.goto('http://127.0.0.1:4199/strip.html?sandbox&dev&crowd=0&fly=80,300,60,180,-80');
await p.waitForFunction(()=>window.__strip,null,{timeout:180000});
let last=-1;for(let i=0;i<60;i++){await p.waitForTimeout(4000);const n=await p.evaluate(()=>{let n=0;window.__strip.scene.traverse(o=>{if(o.isMesh)n++});return n});console.log(n);if(n===last&&i>6)break;last=n;}
const homes=JSON.parse(fs.readFileSync(W+'/homes.json'));
const out=await p.evaluate((homes)=>{
 const s=window.__strip.scene;s.updateMatrixWorld(true);const V=s.position.constructor;const cell=2;const g=new Map();const want=new Set();
 const key=(i,j)=>i+","+j;
 for(const h of homes)for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++)want.add(key(Math.floor(h.x/cell)+i,Math.floor(h.z/cell)+j));
 const a=new V(),b=new V(),c=new V();
 s.traverse(o=>{if(!o.isMesh||o.isSkinnedMesh||!o.geometry?.attributes?.position)return;let q=o;while(q){if(/passerby|player|sky|edge/i.test(q.name))return;q=q.parent}
  const P=o.geometry.attributes.position,I=o.geometry.index,n=I?I.count:P.count;const mats=o.isInstancedMesh?[...Array(o.count).keys()].map(k=>{const m=o.matrixWorld.clone();o.getMatrixAt(k,m);return o.matrixWorld.clone().multiply(m)}):[o.matrixWorld];
  for(const M of mats)for(let k=0;k<n;k+=3){a.fromBufferAttribute(P,I?I.getX(k):k).applyMatrix4(M);b.fromBufferAttribute(P,I?I.getX(k+1):k+1).applyMatrix4(M);c.fromBufferAttribute(P,I?I.getX(k+2):k+2).applyMatrix4(M);
   if(Math.min(a.y,b.y,c.y)>2.2)continue;const x0=Math.floor(Math.min(a.x,b.x,c.x)/cell),x1=Math.floor(Math.max(a.x,b.x,c.x)/cell),z0=Math.floor(Math.min(a.z,b.z,c.z)/cell),z1=Math.floor(Math.max(a.z,b.z,c.z)/cell);if((x1-x0)*(z1-z0)>4000)continue;
   let t=null;for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++){const kk=key(i,j);if(!want.has(kk))continue;t??=[a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z];(g.get(kk)??g.set(kk,[]).get(kk)).push(t);}}});
 const top=(x,z)=>{let y=-9;for(const t of g.get(key(Math.floor(x/cell),Math.floor(z/cell)))??[]){const d=(t[5]-t[8])*(t[0]-t[6])+(t[6]-t[3])*(t[2]-t[8]);if(Math.abs(d)<1e-9)continue;const u=((t[5]-t[8])*(x-t[6])+(t[6]-t[3])*(z-t[8]))/d,v=((t[8]-t[2])*(x-t[6])+(t[0]-t[6])*(z-t[8]))/d,w=1-u-v;if(u<-1e-6||v<-1e-6||w<-1e-6)continue;const h=u*t[1]+v*t[4]+w*t[7];if(h<2&&h>y)y=h;}return y};
 return homes.map(h=>{const fx=Math.sin(h.f),fz=Math.cos(h.f);const L={};for(const l of [-1,-.6,-.2,.2,.6,1]){L[l]=[];for(let d=-3.4;d<=0.6;d+=0.1)L[l].push(+top(h.x+fx*d+fz*l,h.z+fz*d-fx*l).toFixed(2));}return {...h,L};});
},homes);
fs.writeFileSync(W+'/steps.json',JSON.stringify(out));await b.close();})();
