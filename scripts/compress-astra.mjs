// Pack the geometry of a character on Astra's body for download (EXT_meshopt_compression).
//
//   node scripts/compress-astra.mjs <in.glb> <out.glb> [--drop Mesh,Mesh] [--thin Mesh=millimetres]
//
// --drop leaves out meshes the character never shows (base clothes under an outfit from the wardrobe), or one part of a
// mesh as Mesh/material.
// --thin removes triangles from an over-dense mesh, moving its surface by at most that many millimetres.
//
// BHLab's builds ship plain float geometry. This keeps every triangle, joint and corrective shape and
// all images byte for byte; vertices are only put in a better order and rounded far below what a
// screen shows. Positions stay ordinary floats in metres, because the body's shader works in them
// (src/astra/deform.js), so the usual KHR_mesh_quantization route with a scaled node can't be used.
// The script measures the result against the original and fails if anything moved more than allowed.
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const [, , input, output, ...rest] = process.argv;
const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1].split(",") : []);
const drop = new Set(option("--drop")), thin = new Map(option("--thin").map((t) => t.split("=")).map(([n, mm]) => [n, mm / 1000]));
if (!input || !output) throw new Error("Usage: node scripts/compress-astra.mjs <in.glb> <out.glb>");
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);

const file = readFileSync(input);
if (file.toString("latin1", 0, 4) !== "glTF") throw new Error(`${input} is not a GLB`);
const jsonLength = file.readUInt32LE(12);
const g = JSON.parse(file.toString("utf8", 20, 20 + jsonLength));
const bin = file.subarray(28 + jsonLength);
if (g.extensionsUsed?.includes("EXT_meshopt_compression")) throw new Error(`${input} is already compressed`);

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const viewBytes = (i) => {
  const v = g.bufferViews[i];
  return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
};
const read = (view, offset, Type, count, width) => {
  const v = g.bufferViews[view], size = Type.BYTES_PER_ELEMENT, stride = v.byteStride ?? size * width;
  const bytes = viewBytes(view), out = new Uint8Array(count * width * size);
  for (let i = 0; i < count; i++) out.set(bytes.subarray(offset + i * stride, offset + i * stride + width * size), i * width * size);
  return new Type(out.buffer);
};
/** An accessor's values, with a sparse one filled in. */
function values(index) {
  const a = g.accessors[index], Type = TYPES[a.componentType], width = WIDTH[a.type];
  const out = a.bufferView === undefined ? new Type(a.count * width) : read(a.bufferView, a.byteOffset ?? 0, Type, a.count, width);
  if (a.sparse) {
    const at = read(a.sparse.indices.bufferView, a.sparse.indices.byteOffset ?? 0, TYPES[a.sparse.indices.componentType], a.sparse.count, 1);
    const to = read(a.sparse.values.bufferView, a.sparse.values.byteOffset ?? 0, Type, a.sparse.count, width);
    at.forEach((vertex, i) => out.set(to.subarray(i * width, (i + 1) * width), vertex * width));
  }
  if (a.normalized) return Float32Array.from(out, (v) => v / (a.componentType === 5121 ? 255 : 65535));
  return out;
}

const chunks = [], views = [], accessors = [];
let binLength = 0, plainLength = 0;
const push = (bytes) => {
  const offset = binLength;
  const pad = (4 - (bytes.length % 4)) % 4;
  chunks.push(bytes, new Uint8Array(pad));
  binLength += bytes.length + pad;
  return offset;
};
function pack(data, count, stride, mode, filter) {
  const source = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const encoded = MeshoptEncoder.encodeGltfBuffer(source, count, stride, mode);
  const check = new Uint8Array(count * stride);
  MeshoptDecoder.decodeGltfBuffer(check, count, stride, encoded, mode, filter);
  const byteOffset = plainLength;
  plainLength += Math.ceil((count * stride) / 4) * 4;
  views.push({
    buffer: 1, byteOffset, byteLength: count * stride, ...(mode === "ATTRIBUTES" ? { byteStride: stride } : {}),
    extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: push(encoded), byteLength: encoded.length, byteStride: stride, count, mode, ...(filter ? { filter } : {}) } },
  });
  return { view: views.length - 1, decoded: check };
}

/** Furthest any value moved, by kind of attribute, and what is allowed. */
const LIMIT = { POSITION: 0.0001, TEXCOORD_0: 0.0002, WEIGHTS_0: 0.001, target: 0.0001, NORMAL: 0.004 };
const moved = { POSITION: 0, TEXCOORD_0: 0, WEIGHTS_0: 0, target: 0, NORMAL: 0 };
const note = (kind, a, b) => { for (let i = 0; i < a.length; i++) moved[kind] = Math.max(moved[kind], Math.abs(a[i] - b[i])); };
const bounds = (data, width) => {
  const min = Array(width).fill(Infinity), max = Array(width).fill(-Infinity);
  data.forEach((v, i) => { min[i % width] = Math.min(min[i % width], v); max[i % width] = Math.max(max[i % width], v); });
  return { min, max };
};

function floats(kind, data, width, bits, withBounds = false) {
  const count = data.length / width;
  const { view, decoded } = pack(MeshoptEncoder.encodeFilterExp(data, count, width * 4, bits, "SharedComponent"), count, width * 4, "ATTRIBUTES", "EXPONENTIAL");
  const back = new Float32Array(decoded.buffer);
  note(kind, data, back);
  accessors.push({ bufferView: view, componentType: 5126, count, type: `VEC${width}`, ...(withBounds ? bounds(back, width) : {}) });
  return accessors.length - 1;
}
function normals(data) {
  const count = data.length / 3, four = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const n = data.subarray(i * 3, i * 3 + 3), length = Math.hypot(...n);
    // A point with no direction at all can't be packed: point it up.
    four.set(length ? [n[0] / length, n[1] / length, n[2] / length, 0] : [0, 1, 0, 0], i * 4);
  }
  const { view, decoded } = pack(MeshoptEncoder.encodeFilterOct(four, count, 8, 12), count, 8, "ATTRIBUTES", "OCTAHEDRAL");
  const back = new Int16Array(decoded.buffer);
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++)
    moved.NORMAL = Math.max(moved.NORMAL, Math.abs(four[i * 4 + k] - back[i * 4 + k] / 32767));
  accessors.push({ bufferView: view, componentType: 5122, normalized: true, count, type: "VEC3" });
  return accessors.length - 1;
}

const reordered = (data, width, remap, unique) => {
  const out = new data.constructor(unique * width);
  for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) out.set(data.subarray(i * width, (i + 1) * width), remap[i] * width);
  return out;
};

const keepAccessors = new Map();
/** Accessors that aren't mesh data (inverse bind matrices) are copied as they are. */
function keep(index) {
  if (!keepAccessors.has(index)) {
    const data = values(index), a = g.accessors[index];
    views.push({ buffer: 0, byteOffset: push(new Uint8Array(data.buffer)), byteLength: data.byteLength });
    const { sparse: _sparse, byteOffset: _offset, ...rest } = a;
    accessors.push({ ...rest, bufferView: views.length - 1 });
    keepAccessors.set(index, accessors.length - 1);
  }
  return keepAccessors.get(index);
}

// One part of a mesh: the rest of it stays.
let parts = 0;
for (const name of [...drop].filter((n) => n.includes("/"))) {
  const [of, material] = name.split("/"), mesh = g.meshes.find((m) => m.name === of);
  const left = mesh?.primitives.filter((p) => g.materials[p.material]?.name !== material);
  if (!left?.length || left.length === mesh.primitives.length) throw new Error(`No part "${name}" to leave out`);
  mesh.primitives = left;
  drop.delete(name); parts++;
}
for (const name of [...drop, ...thin.keys()]) if (!g.meshes.some((m) => m.name === name)) throw new Error(`No mesh "${name}"`);
if (drop.size || parts) {
  // The nodes stay (their numbers are the skeleton's); they just draw nothing.
  const kept = g.meshes.map((m, i) => i).filter((i) => !drop.has(g.meshes[i].name));
  for (const n of g.nodes) if (n.mesh !== undefined && !kept.includes(n.mesh)) { delete n.mesh; delete n.skin; } else if (n.mesh !== undefined) n.mesh = kept.indexOf(n.mesh);
  g.meshes = kept.map((i) => g.meshes[i]);
  dropUnused();
}
/** Leave out materials, textures and images nothing draws any more. */
function dropUnused() {
  const materials = [...new Set(g.meshes.flatMap((m) => m.primitives.map((p) => p.material)))].filter((i) => i !== undefined).sort((a, b) => a - b);
  for (const m of g.meshes) for (const p of m.primitives) if (p.material !== undefined) p.material = materials.indexOf(p.material);
  g.materials = materials.map((i) => g.materials[i]);
  const infos = [];
  const find = (o) => { for (const [k, v] of Object.entries(o ?? {})) if (v && typeof v === "object") { if (/Texture$/.test(k) && "index" in v) infos.push(v); else find(v); } };
  g.materials.forEach(find);
  const textures = [...new Set(infos.map((t) => t.index))].sort((a, b) => a - b);
  for (const t of infos) t.index = textures.indexOf(t.index);
  g.textures = textures.map((i) => g.textures[i]);
  const images = [...new Set(g.textures.map((t) => t.source))].sort((a, b) => a - b);
  for (const t of g.textures) t.source = images.indexOf(t.source);
  g.images = images.map((i) => g.images[i]);
}

let trianglesIn = 0, trianglesOut = 0;
for (const mesh of g.meshes) for (const p of mesh.primitives) {
  const known = ["POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"], correctives = /^_CORRECT[0-3]$/;
  for (const name of Object.keys(p.attributes)) if (!known.includes(name) && !correctives.test(name) && !["_AUX", "_TONE"].includes(name)) throw new Error(`Unexpected attribute ${name}`);
  let index = Uint32Array.from(values(p.indices));
  trianglesIn += index.length / 3;
  if (thin.has(mesh.name)) {
    const at = values(p.attributes.POSITION);
    index = MeshoptSimplifier.simplify(index, at, 3, 0, thin.get(mesh.name) / MeshoptSimplifier.getScale(at, 3))[0];
  }
  trianglesOut += index.length / 3;
  const [remap, unique] = MeshoptEncoder.reorderMesh(index, true, true);
  const attribute = (name, width) => reordered(values(p.attributes[name]), width, remap, unique);
  const attributes = {
    POSITION: floats("POSITION", attribute("POSITION", 3), 3, 16, true),
    NORMAL: normals(attribute("NORMAL", 3)),
  };
  if (p.attributes.TEXCOORD_0 !== undefined) attributes.TEXCOORD_0 = floats("TEXCOORD_0", attribute("TEXCOORD_0", 2), 2, 15);
  const joints = Uint16Array.from(attribute("JOINTS_0", 4));
  accessors.push({ bufferView: pack(joints, unique, 8, "ATTRIBUTES").view, componentType: 5123, count: unique, type: "VEC4" });
  attributes.JOINTS_0 = accessors.length - 1;
  attributes.WEIGHTS_0 = floats("WEIGHTS_0", attribute("WEIGHTS_0", 4), 4, 12);
  // The wardrobe's packed corrective shapes: whole numbers, kept exactly.
  for (const name of Object.keys(p.attributes)) if (correctives.test(name)) {
    accessors.push({ bufferView: pack(attribute(name, 4), unique, 8, "ATTRIBUTES").view, componentType: 5122, count: unique, type: "VEC4" });
    attributes[name] = accessors.length - 1;
  }
  // One-piece people (bake-cast.mjs): layer, metal, shine and dye zone, four small whole numbers a point.
  // _TONE is a distant copy's colour, kept on its points.
  for (const [name, componentType] of [["_AUX", 5120], ["_TONE", 5121]]) if (p.attributes[name] !== undefined) {
    accessors.push({ bufferView: pack(attribute(name, 4), unique, 4, "ATTRIBUTES").view, componentType, count: unique, type: "VEC4" });
    attributes[name] = accessors.length - 1;
  }
  p.attributes = attributes;
  p.targets = p.targets?.map((t) => ({ POSITION: floats("target", reordered(values(t.POSITION), 3, remap, unique), 3, 14, true) }));
  if (!p.targets) delete p.targets;
  const small = unique < 65535, packed = small ? Uint16Array.from(index) : index;
  accessors.push({ bufferView: pack(packed, index.length, small ? 2 : 4, "TRIANGLES").view, componentType: small ? 5123 : 5125, count: index.length, type: "SCALAR" });
  p.indices = accessors.length - 1;
}
for (const skin of g.skins ?? []) if (skin.inverseBindMatrices !== undefined) skin.inverseBindMatrices = keep(skin.inverseBindMatrices);
if (g.animations?.length) throw new Error("Astra characters carry no clips; this file has some");
for (const image of g.images ?? []) {
  const bytes = viewBytes(image.bufferView);
  views.push({ buffer: 0, byteOffset: push(bytes), byteLength: bytes.length });
  image.bufferView = views.length - 1;
}

for (const kind of Object.keys(LIMIT)) if (moved[kind] > LIMIT[kind]) throw new Error(`${kind} moved ${moved[kind]}, more than ${LIMIT[kind]}`);
g.accessors = accessors;
g.bufferViews = views;
g.buffers = [{ byteLength: binLength }, { byteLength: plainLength, extensions: { EXT_meshopt_compression: { fallback: true } } }];
for (const key of ["extensionsUsed", "extensionsRequired"])
  g[key] = [...new Set([...(g[key] ?? []), "EXT_meshopt_compression", "KHR_mesh_quantization"])];

let json = Buffer.from(JSON.stringify(g));
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const header = Buffer.alloc(20), binHeader = Buffer.alloc(8);
header.write("glTF", 0, "latin1");
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + json.length + binLength, 8);
header.writeUInt32LE(json.length, 12);
header.write("JSON", 16, "latin1");
binHeader.writeUInt32LE(binLength, 0);
binHeader.write("BIN\0", 4, "latin1");
const result = Buffer.concat([header, json, binHeader, ...chunks]);
writeFileSync(output, result);
console.log(`${output}: ${(file.length / 1048576).toFixed(2)} MB → ${(result.length / 1048576).toFixed(2)} MB, ${trianglesIn} → ${trianglesOut} triangles; moved at most`, moved);
