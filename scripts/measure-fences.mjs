// Writes src/strip/generated/fenceTops.json: how high each authored fence (cityMap FENCES) is drawn,
// read from the street models themselves, so the player vaults or climbs the fence you see.
//   node scripts/measure-fences.mjs
// Run it again after a street with fences is rebuilt or a fence is added to cityMap.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Matrix4, Vector3, Quaternion } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const root = path.resolve(import.meta.dirname, "..");
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fences-")), "map.mjs");
await build({
  stdin: { contents: `export { STREETS } from "./src/strip/layout"; export { FENCES } from "./src/strip/cityMap";`, resolveDir: root, loader: "ts" },
  bundle: true, platform: "node", format: "esm", outfile: tmp, logLevel: "error",
});
const { STREETS, FENCES } = await import(pathToFileURL(tmp).href);
await MeshoptDecoder.ready;

const READ = { 5120: ["getInt8", 1, 127], 5121: ["getUint8", 1, 255], 5122: ["getInt16", 2, 32767], 5123: ["getUint16", 2, 65535], 5126: ["getFloat32", 4, 1] };

/** Edges of a GLB's fence triangles, in the model's own space. */
function fenceEdges(file) {
  const glb = fs.readFileSync(path.join(root, "public", file));
  const jsonLength = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength));
  const bin = glb.subarray(28 + jsonLength);
  const views = new Map();
  const view = (i) => {
    if (views.has(i)) return views.get(i);
    const v = gltf.bufferViews[i], c = v.extensions?.EXT_meshopt_compression;
    let bytes;
    if (c) {
      bytes = new Uint8Array(c.count * c.byteStride);
      MeshoptDecoder.decodeGltfBuffer(bytes, c.count, c.byteStride, bin.subarray(c.byteOffset ?? 0, (c.byteOffset ?? 0) + c.byteLength), c.mode, c.filter);
    } else bytes = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    const out = { bytes, stride: c?.byteStride ?? v.byteStride };
    views.set(i, out);
    return out;
  };
  const read = (accessor, width) => {
    const a = gltf.accessors[accessor], { bytes, stride } = view(a.bufferView);
    const [get, size, max] = READ[a.componentType];
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), step = stride ?? size * width;
    return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, k) =>
      data[get]((a.byteOffset ?? 0) + i * step + k * size, true) / (a.normalized ? max : 1)));
  };
  const out = [];
  const visit = (index, parent) => {
    const n = gltf.nodes[index];
    const m = n.matrix ? new Matrix4().fromArray(n.matrix)
      : new Matrix4().compose(new Vector3(...(n.translation ?? [0, 0, 0])), new Quaternion(...(n.rotation ?? [0, 0, 0, 1])), new Vector3(...(n.scale ?? [1, 1, 1])));
    m.premultiply(parent);
    for (const p of n.mesh === undefined ? [] : gltf.meshes[n.mesh].primitives) {
      if (!/Fence/.test(gltf.materials?.[p.material]?.name ?? "")) continue;
      const at = read(p.attributes.POSITION, 3).map((c) => new Vector3(...c).applyMatrix4(m));
      const index = p.indices === undefined ? at.map((_, i) => i) : read(p.indices, 1).map(([i]) => i);
      for (let i = 0; i + 2 < index.length; i += 3) {
        const [u, v, w] = [at[index[i]], at[index[i + 1]], at[index[i + 2]]];
        out.push([u, v], [v, w], [w, u]);
      }
    }
    for (const c of n.children ?? []) visit(c, m);
  };
  for (const i of gltf.scenes[gltf.scene ?? 0].nodes) visit(i, new Matrix4());
  return out;
}

// Heights are read at points along each fence, away from its ends, so a taller fence meeting it at the
// corner doesn't count as this one's height.
const POINTS = [0.2, 0.35, 0.5, 0.65, 0.8];
const cache = new Map();
const tops = Object.fromEntries(FENCES.map((f) => [f.id, 0]));
for (const a of STREETS.flatMap((s) => s.assets)) {
  if (!cache.has(a.file)) cache.set(a.file, fenceEdges(a.file));
  const place = new Matrix4().makeRotationY(a.rotY ?? 0).setPosition(a.x, 0, a.z);
  const edges = cache.get(a.file).map((e) => e.map((v) => v.clone().applyMatrix4(place)));
  for (const f of FENCES) {
    const dx = f.bx - f.ax, dz = f.bz - f.az, len = Math.hypot(dx, dz);
    const along = (v) => ((v.x - f.ax) * dx + (v.z - f.az) * dz) / (len * len);
    const off = (v) => Math.abs((v.x - f.ax) * dz - (v.z - f.az) * dx) / len;
    for (const [u, v] of edges) {
      const s = along(u), e = along(v);
      if (Math.max(s, e) < POINTS[0] || Math.min(s, e) > POINTS[4] || off(u) > 0.2 || off(v) > 0.2) continue;
      for (const t of POINTS) if (t >= Math.min(s, e) && t <= Math.max(s, e)) {
        tops[f.id] = Math.max(tops[f.id], s === e ? Math.max(u.y, v.y) : u.y + ((v.y - u.y) * (t - s)) / (e - s));
      }
    }
  }
}
const drawn = Object.fromEntries(Object.entries(tops).filter(([, y]) => y > 0.3).map(([id, y]) => [id, Number(y.toFixed(2))]));
fs.writeFileSync(path.join(root, "src/strip/generated/fenceTops.json"), JSON.stringify(drawn, null, 1) + "\n");
const missing = FENCES.filter((f) => !drawn[f.id]).map((f) => f.id);
console.log(`${Object.keys(drawn).length} of ${FENCES.length} fences measured; heights: ${[...new Set(Object.values(drawn))].sort((a, b) => a - b).join(", ")}`);
if (missing.length) console.log(`No drawn fence found for: ${missing.join(", ")}`);
