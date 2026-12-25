// Reads triangles out of a street or building model (Claude). Used by measure-fences.mjs (how high each fence is
// drawn), trace-fences.mjs (where fences are drawn) and src/tests/roofs.test.ts (roofs that face the sky).
import fs from "node:fs";
import path from "node:path";
import { Matrix4, Vector3, Quaternion } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const root = path.resolve(import.meta.dirname, "..");
await MeshoptDecoder.ready;

const READ = { 5120: ["getInt8", 1, 127], 5121: ["getUint8", 1, 255], 5122: ["getInt16", 2, 32767], 5123: ["getUint16", 2, 65535], 5126: ["getFloat32", 4, 1] };

/** Edges of a GLB's fence triangles, in the model's own space: three to a triangle, in order. */
export const fenceEdges = (file) => triangles(file, (m) => /Fence/.test(m?.name ?? "")).flatMap(([u, v, w]) => [[u, v], [v, w], [w, u]]);

/** Triangles of a GLB whose material passes `wanted`, in the model's own space. */
export function triangles(file, wanted) {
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
      if (!wanted(gltf.materials?.[p.material])) continue;
      const at = read(p.attributes.POSITION, 3).map((c) => new Vector3(...c).applyMatrix4(m));
      const index = p.indices === undefined ? at.map((_, i) => i) : read(p.indices, 1).map(([i]) => i);
      for (let i = 0; i + 2 < index.length; i += 3) {
        out.push([at[index[i]], at[index[i + 1]], at[index[i + 2]]]);
      }
    }
    for (const c of n.children ?? []) visit(c, m);
  };
  for (const i of gltf.scenes[gltf.scene ?? 0].nodes) visit(i, new Matrix4());
  return out;
}
