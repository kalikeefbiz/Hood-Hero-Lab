// idle_arms.mjs -- a character's idle arms clear a bulky outfit (the MC, owner playtest 2026-12-10).
//
// Usage: node art/pipeline/character/idle_arms.mjs <in.glb> <out.glb> [degrees]
//
// The shared library's Idle hangs the arms straight down, as it was authored on the bare base body. On the
// MC the hands then sit inside his loose jeans: invisible from the front and melted into the thighs from
// behind, as the owner saw on his iPhone. Each upper arm swings out by DEG (default 9) about the body's
// forward axis, in the clavicle's frame, on every Idle key; the elbows, wrists and fingers keep their own
// motion, so the hands hang clear of the thighs all through the clip (tested at 6 and 9 degrees: 6 cleared
// the right hand only).
//
// It edits the runtime GLB in place of a full rebuild: the KTX2 textures and the quantized geometry pass
// through untouched, and the file is written back with meshopt. The Idle animation is marked in its extras
// (`idleArmsDeg`), so running it twice does not swing the arms twice.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [src, dst, degArg] = process.argv.slice(2);
if (!src || !dst) { console.error('usage: idle_arms.mjs <in.glb> <out.glb> [degrees]'); process.exit(2); }
const DEG = Number(degArg ?? 9);
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const root = doc.getRoot();

// quaternion helpers, [x, y, z, w]
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
const qrot = (q, v) => { const p = qmul(qmul(q, [...v, 0]), qinv(q)); return [p[0], p[1], p[2]]; };
const qaxis = (ax, rad) => { const s = Math.sin(rad / 2), n = Math.hypot(...ax); return [ax[0] / n * s, ax[1] / n * s, ax[2] / n * s, Math.cos(rad / 2)]; };
const parentOf = new Map();
for (const n of root.listNodes()) for (const c of n.listChildren()) parentOf.set(c, n);
const worldRot = (n) => { let q = [0, 0, 0, 1]; for (let p = n; p; p = parentOf.get(p)) q = qmul(p.getRotation(), q); return q; };

const idle = root.listAnimations().find((a) => a.getName() === 'Idle');
if (!idle) throw new Error('no Idle animation');
if (idle.getExtras().idleArmsDeg !== undefined) {
  console.log(`Idle already has idleArmsDeg ${idle.getExtras().idleArmsDeg}; nothing to do`);
} else {
  const report = {};
  // glTF: +Y up, the character faces +Z, his left is +X. Outward is +angle about +Z for the left arm.
  for (const [side, sign] of [['l', 1], ['r', -1]]) {
    const ch = idle.listChannels().find((c) => c.getTargetNode()?.getName() === `upperarm_${side}` && c.getTargetPath() === 'rotation');
    if (!ch) throw new Error(`Idle has no rotation channel for upperarm_${side}`);
    const parent = parentOf.get(ch.getTargetNode());
    const axis = qrot(qinv(worldRot(parent)), [0, 0, 1]);       // the body's forward axis, in the clavicle's frame
    const D = qaxis(axis, sign * DEG * Math.PI / 180);
    const sampler = ch.getSampler();
    if (sampler.getInterpolation() === 'CUBICSPLINE') throw new Error('cubic-spline rotations are not handled');
    const out = sampler.getOutput();
    // the output accessor may be shared with another channel: give this one its own copy
    const acc = out.clone(); sampler.setOutput(acc);
    const el = [];
    for (let i = 0; i < acc.getCount(); i++) {
      const q = qmul(D, acc.getElement(i, el).slice(0, 4));
      const n = Math.hypot(...q); acc.setElement(i, q.map((x) => x / n));
    }
    report[side] = acc.getCount();
  }
  idle.setExtras({ ...idle.getExtras(), idleArmsDeg: DEG });
  console.log('IDLE_ARMS', JSON.stringify({ deg: DEG, keys: report }));
}
await io.write(dst, doc);
console.log('wrote', dst);
