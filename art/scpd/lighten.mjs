// Makes the game's police cruiser out of the full quality one, with no visible drop.
//   node art/scpd/lighten.mjs <full quality .glb> public/assets/models/police-cruiser-214.glb
// The full quality file is the owner's, and lives in BHLab: public/vehicle/police-cruiser.glb.
//
// 1. Drops triangles that cannot be seen from outside at any angle, with the wheels turned every way (the engine,
//    the backs of panels, the chassis). What shows through the glass stays.
// 2. Simplifies the rest to within TOLERANCE of where it was. Lettering, badges, glass and lamps are not touched.
// 3. Puts the plain opaque materials on one small palette, so they draw in one call instead of one each.
//    Colour, metal, roughness and glow are the same values, read from a texture.
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";

const TOLERANCE = 0.0025; // metres. At 0.004 the tail lights and wheel arches start to dent up close.
const BEND = 0.006; // metres of error that a fully turned normal counts as
const [, , from, to] = process.argv;
if (!from || !to) throw Error("lighten.mjs <full quality .glb> <out .glb>");
await MeshoptSimplifier.ready;

// ---------------------------------------------------------------- read
const file = readFileSync(from);
const jsonLength = file.readUInt32LE(12);
const src = JSON.parse(file.subarray(20, 20 + jsonLength).toString());
const bin = file.subarray(28 + jsonLength);
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const TYPE = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
function read(i) {
  const a = src.accessors[i], v = src.bufferViews[a.bufferView], T = TYPE[a.componentType], w = WIDTH[a.type];
  if (v.byteStride && v.byteStride !== w * T.BYTES_PER_ELEMENT) throw Error("interleaved data is not handled");
  const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), n = a.count * w * T.BYTES_PER_ELEMENT;
  const raw = new T(Uint8Array.from(bin.subarray(at, at + n)).buffer);
  return a.normalized ? Float32Array.from(raw, (x) => x / (T === Uint8Array ? 255 : 65535)) : raw;
}
const main = new Set(src.nodes[src.scenes[0].nodes[0]].children);
const parts = [];
src.nodes.forEach((node, n) => {
  if (node.mesh === undefined) return;
  for (const p of src.meshes[node.mesh].primitives) {
    const A = p.attributes;
    parts.push({
      node: n, axle: !!node.extras?.tireRadius, main: main.has(n), at: node.translation ?? [0, 0, 0],
      material: p.material, mat: src.materials[p.material],
      index: Uint32Array.from(read(p.indices)), pos: read(A.POSITION), nor: read(A.NORMAL),
      uv: A.TEXCOORD_0 === undefined ? null : read(A.TEXCOORD_0), col: A.COLOR_0 === undefined ? null : read(A.COLOR_0),
    });
  }
});
const count = (list) => list.reduce((n, p) => n + p.index.length / 3, 0);
const before = count(parts.filter((p) => p.main));

// ---------------------------------------------------------------- 1. what can be seen
const seeThrough = (p) => p.mat.alphaMode === "BLEND" || p.mat.alphaMode === "MASK";
const fixed = (p) => seeThrough(p) || /^SCPD|^Unit$|Reflective tape|Projector|Running/.test(p.mat.name);
const W = 1800, H = 1100, CELL = 5.9 / W; // about 3 mm a pixel
const depth = new Float32Array(W * H), owner = new Int32Array(W * H);
const body = parts.filter((p) => p.main);
body.forEach((p) => { p.seen = new Uint8Array(p.index.length / 3); p.base = 0; });
body.reduce((n, p) => ((p.base = n), n + p.seen.length), 1);
const owners = body.flatMap((p) => Array.from(p.seen, (_, t) => [p, t]));
let view = 0;
for (const tilt of [-24, -12, -4, 3, 10, 18, 27, 38, 52, 68, 86])
  for (let turn = 0; turn < 28; turn++, view++) {
    const yaw = ((turn + (view % 11) / 11) / 28) * 2 * Math.PI, e = (tilt * Math.PI) / 180;
    const back = [Math.cos(e) * Math.cos(yaw), Math.sin(e), Math.cos(e) * Math.sin(yaw)];
    const right = [-Math.sin(yaw), 0, Math.cos(yaw)];
    const up = [-Math.sin(e) * Math.cos(yaw), Math.cos(e), -Math.sin(e) * Math.sin(yaw)];
    const roll = view * 2.39996, c = Math.cos(roll), s = Math.sin(roll);
    depth.fill(-1e9); owner.fill(0);
    for (const p of body) {
      const n = p.pos.length / 3, q = (p.screen ??= new Float32Array(n * 3));
      for (let i = 0; i < n; i++) {
        let x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2];
        if (p.axle) [x, y] = [x * c - y * s, x * s + y * c];
        x += p.at[0]; y += p.at[1] - 0.73; z += p.at[2];
        q[i * 3] = (x * right[0] + z * right[2]) / CELL + W / 2;
        q[i * 3 + 1] = (x * up[0] + y * up[1] + z * up[2]) / CELL + H / 2;
        q[i * 3 + 2] = x * back[0] + y * back[1] + z * back[2];
      }
      if (seeThrough(p)) continue;
      for (let t = 0; t < p.seen.length; t++) {
        const [a, b, d] = [p.index[t * 3] * 3, p.index[t * 3 + 1] * 3, p.index[t * 3 + 2] * 3];
        const ax = q[a], ay = q[a + 1], bx = q[b], by = q[b + 1], dx = q[d], dy = q[d + 1];
        const area = (bx - ax) * (dy - ay) - (dx - ax) * (by - ay);
        if (Math.abs(area) < 1e-6) continue;
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, dx))), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, dx)));
        const y0 = Math.max(0, Math.ceil(Math.min(ay, by, dy))), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, dy)));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const u = ((bx - x) * (dy - y) - (dx - x) * (by - y)) / area, v = ((dx - x) * (ay - y) - (ax - x) * (dy - y)) / area, w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const z = u * q[a + 2] + v * q[b + 2] + w * q[d + 2], k = y * W + x;
          if (z > depth[k]) { depth[k] = z; owner[k] = p.base + t; }
        }
      }
    }
    for (const id of owner) if (id) { const [p, t] = owners[id - 1]; p.seen[t] = 1; }
    // Slivers can fall between pixels: ask the depth there directly.
    for (const p of body) for (let t = 0; t < p.seen.length; t++) {
      if (p.seen[t]) continue;
      let x = 0, y = 0, z = 0;
      for (let k = 0; k < 3; k++) { const i = p.index[t * 3 + k] * 3; x += p.screen[i] / 3; y += p.screen[i + 1] / 3; z += p.screen[i + 2] / 3; }
      const k = Math.round(y) * W + Math.round(x);
      if (z > depth[k] - 0.003) p.seen[t] = 1;
    }
  }
for (const p of body) if (!fixed(p)) p.index = p.index.filter((_, i) => p.seen[(i / 3) | 0]);
const visible = count(body);

// ---------------------------------------------------------------- 2. simplify
for (const p of parts) {
  if (fixed(p) || !p.index.length) continue;
  const n = p.pos.length / 3, stride = 3 + (p.uv ? 2 : 0) + (p.col ? 3 : 0), extra = new Float32Array(n * stride);
  for (let i = 0; i < n; i++) {
    let k = i * stride;
    for (let c = 0; c < 3; c++) extra[k++] = p.nor[i * 3 + c];
    if (p.uv) for (let c = 0; c < 2; c++) extra[k++] = p.uv[i * 2 + c];
    if (p.col) for (let c = 0; c < 3; c++) extra[k++] = p.col[i * 4 + c];
  }
  const weights = [BEND, BEND, BEND, ...(p.uv ? [0.05, 0.05] : []), ...(p.col ? [0.02, 0.02, 0.02] : [])];
  p.index = MeshoptSimplifier.simplifyWithAttributes(p.index, p.pos, 3, extra, stride, weights, null, 0, TOLERANCE, ["ErrorAbsolute"])[0];
}

// ---------------------------------------------------------------- 3. one palette
const plain = (m) => !m.pbrMetallicRoughness.baseColorTexture && !m.emissiveTexture && (m.alphaMode ?? "OPAQUE") === "OPAQUE" && !/^SCPD/.test(m.name);
const swatches = [...new Set(parts.filter((p) => plain(p.mat)).map((p) => p.material))];
const SIZE = 16; // swatches sit in one row, each 1 texel, read without filtering
const srgb = (x) => Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
const row = (f) => { const px = Buffer.alloc(SIZE * 3); swatches.forEach((m, i) => px.set(f(src.materials[m]), i * 3)); return px; };
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
function png(px) {
  const chunk = (name, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(name, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(SIZE, 0); head.writeUInt32BE(1, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat([Buffer.from([0]), px]))), chunk("IEND", Buffer.alloc(0))]);
}
const palette = [
  png(row((m) => m.pbrMetallicRoughness.baseColorFactor.slice(0, 3).map(srgb))),
  png(row((m) => [255, Math.round(255 * m.pbrMetallicRoughness.roughnessFactor), Math.round(255 * m.pbrMetallicRoughness.metallicFactor)])),
  png(row((m) => (m.emissiveFactor ?? [0, 0, 0]).map(srgb))),
];

// ---------------------------------------------------------------- write
const chunks = []; let size = 0;
const out = { ...src, accessors: [], bufferViews: [], meshes: [], images: [], textures: [], samplers: [],
  extensionsUsed: ["KHR_mesh_quantization"], extensionsRequired: ["KHR_mesh_quantization"] };
function view_(data, target) {
  const b = Buffer.from(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength), pad = (4 - (b.length % 4)) % 4;
  out.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: b.length, ...(target && { target }) });
  chunks.push(b, Buffer.alloc(pad)); size += b.length + pad;
  return out.bufferViews.length - 1;
}
/** Directions as signed bytes, padded to four so each stays aligned. */
function directions(nor) {
  const b = new Int8Array((nor.length / 3) * 4);
  for (let i = 0; i < nor.length; i++) b[((i / 3) | 0) * 4 + (i % 3)] = Math.round(nor[i] * 127);
  const bufferView = view_(b, 34962);
  out.bufferViews[bufferView].byteStride = 4;
  out.accessors.push({ bufferView, componentType: 5120, normalized: true, count: nor.length / 3, type: "VEC3" });
  return out.accessors.length - 1;
}
function accessor(data, type, componentType, more = {}, target = 34962) {
  out.accessors.push({ bufferView: view_(data, target), componentType, count: data.length / WIDTH[type], type, ...more });
  return out.accessors.length - 1;
}
const images = src.images.map((im) => { const v = src.bufferViews[im.bufferView]; return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength); });
src.images.forEach((im, i) => out.images.push({ ...im, bufferView: view_(images[i]) }));
palette.forEach((b) => out.images.push({ mimeType: "image/png", bufferView: view_(b) }));
out.samplers.push({ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 });
const first = src.textures.length;
out.textures = [...src.textures, ...palette.map((_, i) => ({ sampler: 0, source: src.images.length + i }))];
const finish = src.materials.length;
out.materials = [...src.materials, {
  name: "Finishes", doubleSided: true, emissiveFactor: [1, 1, 1], emissiveTexture: { index: first + 2 },
  pbrMetallicRoughness: { baseColorTexture: { index: first }, metallicRoughnessTexture: { index: first + 1 } },
}];
/** One primitive from several parts, keeping only the vertices still in use. */
function primitive(list, material) {
  const pos = [], nor = [], uv = [], col = [], index = [];
  const swatched = material === finish, hasUv = swatched || list.some((p) => p.uv), hasCol = list.some((p) => p.col);
  for (const p of list) {
    const moved = new Map(), u = (swatches.indexOf(p.material) + 0.5) / SIZE;
    for (const i of p.index) {
      if (!moved.has(i)) {
        moved.set(i, pos.length / 3);
        pos.push(...p.pos.subarray(i * 3, i * 3 + 3)); nor.push(...p.nor.subarray(i * 3, i * 3 + 3));
        if (swatched) uv.push(u, 0.5); else if (hasUv) uv.push(...p.uv.subarray(i * 2, i * 2 + 2));
        if (hasCol) col.push(...(p.col ? p.col.subarray(i * 4, i * 4 + 4) : [1, 1, 1, 1]));
      }
      index.push(moved.get(i));
    }
  }
  if (pos.length / 3 > 65535) throw Error("too many vertices for one part");
  const P = Float32Array.from(pos), min = [0, 1, 2].map((c) => P.reduce((m, x, i) => (i % 3 === c ? Math.min(m, x) : m), Infinity));
  const max = [0, 1, 2].map((c) => P.reduce((m, x, i) => (i % 3 === c ? Math.max(m, x) : m), -Infinity));
  const attributes = { POSITION: accessor(P, "VEC3", 5126, { min, max }), NORMAL: directions(nor) };
  if (hasUv) attributes.TEXCOORD_0 = accessor(Uint16Array.from(uv, (x) => Math.round(x * 65535)), "VEC2", 5123, { normalized: true });
  if (hasCol) attributes.COLOR_0 = accessor(Uint8Array.from(col, (x) => Math.round(x * 255)), "VEC4", 5121, { normalized: true });
  return { attributes, indices: accessor(Uint16Array.from(index), "SCALAR", 5123, {}, 34963), material };
}
let calls = 0;
const left = parts.filter((p) => p.index.length);
const build = (name, list) => {
  const groups = new Map();
  for (const p of list) { const m = plain(p.mat) ? finish : p.material; groups.set(m, [...(groups.get(m) ?? []), p]); }
  const primitives = [...groups].map(([m, l]) => primitive(l, m));
  if (main.has(list[0].node)) calls += primitives.length;
  out.meshes.push({ name, primitives });
  return out.meshes.length - 1;
};
// Fixed bodywork in plain finishes becomes one node; everything else keeps its own node, name and pivot.
const shell = left.filter((p) => p.main && !p.axle && plain(p.mat));
const host = shell[0].node, gone = new Set(shell.map((p) => p.node).filter((n) => n !== host));
out.nodes = src.nodes.map((node, n) => {
  if (node.mesh === undefined) return node;
  const { mesh: _, ...rest } = node, own = n === host ? shell : left.filter((p) => p.node === n);
  return own.length && !gone.has(n) ? { ...rest, ...(n === host && { name: "Finishes" }), mesh: build(n === host ? "Finishes" : node.name, own) } : rest;
});
// Nodes left empty go, and the numbers that point at nodes follow.
const keep = out.nodes.map((n, i) => n.mesh !== undefined || n.children || /Socket/.test(n.name ?? "") ? i : -1).filter((i) => i >= 0);
const moved = (i) => keep.indexOf(i);
out.nodes = keep.map((i) => { const n = out.nodes[i]; return n.children ? { ...n, children: n.children.map(moved).filter((c) => c >= 0) } : n; });
out.scenes = src.scenes.map((s) => ({ ...s, nodes: s.nodes.map(moved) }));
// Materials nobody uses any more.
const used = [...new Set(out.meshes.flatMap((m) => m.primitives.map((p) => p.material)))].sort((a, b) => a - b);
out.materials = used.map((m) => out.materials[m]);
for (const m of out.meshes) for (const p of m.primitives) p.material = used.indexOf(p.material);
out.buffers = [{ byteLength: size }];
let text = Buffer.from(JSON.stringify(out)); text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]);
const head = (n, kind) => { const b = Buffer.alloc(8); b.writeUInt32LE(n); b.writeUInt32LE(kind, 4); return b; };
const top = Buffer.alloc(12); top.writeUInt32LE(0x46546c67); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + text.length + size, 8);
writeFileSync(to, Buffer.concat([top, head(text.length, 0x4e4f534a), text, head(size, 0x004e4942), ...chunks]));
console.log(`triangles ${before} -> ${visible} in view -> ${count(left.filter((p) => p.main))}; draws ${parts.filter((p) => p.main).length} -> ${calls}; ${file.length} -> ${28 + text.length + size} bytes`);
