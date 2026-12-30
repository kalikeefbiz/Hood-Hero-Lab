// Turn people dressed in BHLab into one-piece models light enough for a crowd on a phone.
//
//   node scripts/bake-cast.mjs <path to BHLab> <id> [<id> …]
//
// An id is somebody in BHLab's wardrobe/gangs.js, in bake-cast/people.mjs (Mega, the Angels), or in
// bake-cast/crowd/people.mjs (neighbours and passersby made here: run build-crowd.mjs first).
//
// BHLab stays the source of truth: when a face, body or outfit changes there, run this again for that id
// and commit the new file. What it does (bake-cast/page.js has the browser half):
//   1. dresses them with BHLab's own code, so they look as they do on BHLab's pages;
//   2. drops every triangle nobody can see (skin under clothes, a tee under a jacket);
//   3. paints skin, face and every garment, dye included, into one picture, so a person is one draw;
//   4. saves three versions, for close, middle and far, on Astra's joints with the corrective shapes.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { encodeToKTX2 } from "ktx2-encoder";
import { MeshoptSimplifier } from "meshoptimizer";
import { OWN } from "./bake-cast/people.mjs";
import { CROWD } from "./bake-cast/crowd/people.mjs";
import { openBakery } from "./bake-cast/browser.mjs";
import { rewrap } from "./bake-cast/rewrap.mjs";

const here = dirname(fileURLToPath(import.meta.url)), out = join(here, "../public/assets/models/characters/cast");
const [bhlab, ...rest] = process.argv.slice(2);
if (!bhlab || !rest.length) throw new Error("Usage: node scripts/bake-cast.mjs <path to BHLab> <id …>");
/** People made here (build-crowd.mjs): the model comes from its cache, and the wardrobe dresses it. */
const made = (id) => ({ type: CROWD[id].type, look: CROWD[id].look, model: `/@fs${join(here, "../node_modules/.cache/crowd", `${id}.glb`)}`, own: false, civilian: true });
const jobs = rest.map((id) => ({ id, ...(CROWD[id] ? made(id) : OWN[id]), extra: id in CROWD, thin: id in CROWD ? 6000 : Number(process.env.HEAD) || 0 }));

/** Triangles for each part, close / middle / far. Faces keep the most; what a phone can't resolve goes first. */
const BUDGET = {
  head: [9000, 2600, 420], hands: [2000, 380, 60], ink: [900, 250, 50], legs: [3400, 1100, 240], feet: [2200, 500, 90],
  top: [3400, 1100, 240], outer: [4600, 1500, 300], waist: [600, 200, 40], neck: [1800, 240, 0], wrist: [900, 100, 0], face: [600, 100, 20],
  apart: [9000, 700, 60],
};
const EXTRA = 0.6; // for the people made here: there are many of them, and few are met face to face
/** How far a surface may move, in metres, before a part keeps more triangles than its budget. */
const SLACK = [0.004, 0.014, 0.05];
/** Tighter for a face up close: a scan's picture is in small islands, and a cut that moves shows its neighbour
    as a fleck. The Angels' pictures are in crumbs, so their close versions stay large: their heads need a new unwrap in BHLab. */
const HEAD_SLACK = 0.001;
/** Which dye zone a part belongs to (castModel.ts tints passersby by zone). */
const ZONE = { top: 1, outer: 2, legs: 3, head: 4, hands: 4, ink: 4, feet: 5 };

const bytes = (b64) => new Uint8Array(Buffer.from(b64, "base64"));
const as = (Type, b64) => { const b = bytes(b64); return new Type(b.buffer, b.byteOffset, b.byteLength / Type.BYTES_PER_ELEMENT); };
await MeshoptSimplifier.ready;

/** The colour painted at a point of the picture, as linear light. */
const linear = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
function sampler(baked) {
  const px = bytes(baked.pictures.color), S = baked.size;
  return (u, v) => { const i = 4 * (Math.min(S - 1, Math.max(0, Math.floor(v * S))) * S + Math.min(S - 1, Math.max(0, Math.floor(u * S)))); return [linear[px[i]], linear[px[i + 1]], linear[px[i + 2]]]; };
}

/**
 * A light copy of a part for people at a distance. A scanned head's picture is cut into hundreds of islands, and the
 * points along those cuts can't be merged; so here the cuts are sewn up and the colour is kept on the points instead.
 */
function sewn(p, want, slack, color) {
  const position = as(Float32Array, p.position), uv = as(Float32Array, p.uv), normal = as(Float32Array, p.normal), index = as(Uint32Array, p.index);
  const at = new Map(), of = new Uint32Array(position.length / 3), first = [];
  const pos = [], nor = [];
  for (const v of index) {
    const k = [0, 1, 2].map((c) => Math.round(position[3 * v + c] * 5000)).join();
    let q = at.get(k);
    if (q === undefined) { at.set(k, (q = first.length)); first.push(v); pos.push(...position.subarray(3 * v, 3 * v + 3)); nor.push(0, 0, 0); }
    of[v] = q; for (let c = 0; c < 3; c++) nor[3 * q + c] += normal[3 * v + c];
  }
  const P = Float32Array.from(pos), welded = Uint32Array.from(index, (v) => of[v]).filter((_, i, a) => { const t = i - (i % 3); return a[t] !== a[t + 1] && a[t + 1] !== a[t + 2] && a[t] !== a[t + 2]; });
  want = Math.min(want, welded.length / 3); // a flat little piece can weld down to less than its share
  let small = MeshoptSimplifier.simplify(welded, P, 3, want * 3, slack, ["ErrorAbsolute", "Prune"])[0];
  if (small.length / 3 > want * 1.4) small = MeshoptSimplifier.simplifySloppy(welded, P, 3, null, want * 3, 1)[0];
  // each point left takes the average colour of the surface nearest to it
  const left = [...new Set(small)], sum = new Map(left.map((v) => [v, [0, 0, 0, 0]])), C = 0.02, grid = new Map();
  const cell = (x, y, z) => `${x},${y},${z}`;
  for (const v of left) { const k = cell(...[0, 1, 2].map((c) => Math.floor(P[3 * v + c] / C))); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(v); }
  const nearest = (x, y, z) => {
    let best = -1, d = Infinity; const g = [x, y, z].map((c) => Math.floor(c / C));
    for (let r = 1; r <= 5 && best < 0; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++)
      for (const v of grid.get(cell(g[0] + i, g[1] + j, g[2] + k)) ?? []) { const e = (P[3 * v] - x) ** 2 + (P[3 * v + 1] - y) ** 2 + (P[3 * v + 2] - z) ** 2; if (e < d) { d = e; best = v; } }
    return best;
  };
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.subarray(t, t + 3), mid = (A, w) => [0, 1, 2].slice(0, w).map((k) => (A[w * a + k] + A[w * b + k] + A[w * c + k]) / 3);
    const s = sum.get(nearest(...mid(position, 3))); if (!s) continue;
    const e = [0, 1, 2].map((k) => position[3 * b + k] - position[3 * a + k]), f = [0, 1, 2].map((k) => position[3 * c + k] - position[3 * a + k]);
    const area = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) + 1e-9, rgb = color(...mid(uv, 2));
    for (let k = 0; k < 3; k++) s[k] += rgb[k] * area; s[3] += area;
  }
  return { index: small, source: first, normal: nor, color: (v) => { const s = sum.get(v); return s[3] ? s.slice(0, 3).map((n) => n / s[3]) : color(uv[2 * first[v]], uv[2 * first[v] + 1]); } };
}

/** All of a person's parts at one level, as one mesh. */
function level(baked, lod, share, color, piece = null) {
  const parts = baked.parts.filter((p) => (p.apart ?? null) === piece), slot = (p) => (piece ? "apart" : p.part);
  const g = { index: [], position: [], normal: [], uv: [], color: [], joints: [], weights: [], aux: [], correct: [[], [], [], []], parts: {} };
  let base = 0;
  // One budget for a slot, shared out by how much of it each mesh is.
  const total = {};
  for (const p of parts) total[slot(p)] = (total[slot(p)] ?? 0) + as(Uint32Array, p.index).length / 3;
  for (const p of parts) {
    let index = as(Uint32Array, p.index), sew = null;
    const position = as(Float32Array, p.position), want = Math.round(BUDGET[slot(p)][lod] * share * (index.length / 3) / total[slot(p)]);
    if (!want) continue;
    if (lod) { sew = sewn(p, want, SLACK[lod], color); index = sew.index; }
    else if (index.length / 3 > want && !p.wrapped) index = MeshoptSimplifier.simplify(index, position, 3, want * 3, p.part === "head" ? HEAD_SLACK : SLACK[lod], ["ErrorAbsolute"])[0];
    const normal = as(Float32Array, p.normal), uv = as(Float32Array, p.uv);
    const joints = as(Uint8Array, p.joints), weights = as(Float32Array, p.weights), lift = as(Float32Array, p.lift);
    const correct = p.correct.map((c) => c && as(Int16Array, c)), at = new Map();
    for (const q of index) {
      if (!at.has(q)) {
        const v = sew ? sew.source[q] : q;
        at.set(q, base + at.size);
        g.position.push(...position.subarray(3 * v, 3 * v + 3)); g.normal.push(...(sew ? sew.normal.slice(3 * q, 3 * q + 3) : normal.subarray(3 * v, 3 * v + 3))); g.uv.push(...uv.subarray(2 * v, 2 * v + 2));
        if (sew) g.color.push(...sew.color(q).map((c) => Math.round(Math.sqrt(c) * 255)), 255);
        g.joints.push(...joints.subarray(4 * v, 4 * v + 4)); g.weights.push(...weights.subarray(4 * v, 4 * v + 4));
        g.aux.push(Math.max(-127, Math.min(127, Math.round(lift[v] * 5000))), Math.round(p.metal * 100), Math.round(p.rough * 100), ZONE[p.part] ?? 0);
        if (!lod) g.correct.forEach((c, k) => c.push(...(correct[k] ? correct[k].subarray(4 * v, 4 * v + 4) : [0, 0, 0, 0])));
      }
      g.index.push(at.get(q));
    }
    g.parts[p.part] = (g.parts[p.part] ?? 0) + index.length / 3;
    base += at.size;
  }
  return g;
}

function writeGlb(file, levels, pictures, extrasJson) {
  const json = {
    asset: { version: "2.0", generator: "Hood-Hero-Lab scripts/bake-cast.mjs" }, scene: 0, scenes: [{ nodes: levels.map((_, i) => i) }],
    nodes: levels.map((g, i) => ({ name: g.name, mesh: i })), meshes: [], accessors: [], bufferViews: [],
    extensionsUsed: ["KHR_texture_basisu"], extensionsRequired: ["KHR_texture_basisu"],
    materials: [{ name: "Person", doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.85 }, normalTexture: { index: 1 } }],
    textures: pictures.map((_, i) => ({ extensions: { KHR_texture_basisu: { source: i } } })), images: [], extras: extrasJson,
  };
  const chunks = []; let length = 0;
  const view = (data) => {
    const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = (4 - (b.length % 4)) % 4;
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: b.length }); chunks.push(b, Buffer.alloc(pad)); length += b.length + pad;
    return json.bufferViews.length - 1;
  };
  const accessor = (data, componentType, type, width, more = {}) => { json.accessors.push({ bufferView: view(data), componentType, type, count: data.length / width, ...more }); return json.accessors.length - 1; };
  const bounds = (p) => { const min = [Infinity, Infinity, Infinity], max = min.map((v) => -v); p.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); }); return { min, max }; };
  levels.forEach((g) => {
    const position = Float32Array.from(g.position);
    const attributes = {
      POSITION: accessor(position, 5126, "VEC3", 3, bounds(position)), NORMAL: accessor(Float32Array.from(g.normal), 5126, "VEC3", 3),
      ...(g.color.length ? { _TONE: accessor(Uint8Array.from(g.color), 5121, "VEC4", 4) } : { TEXCOORD_0: accessor(Float32Array.from(g.uv), 5126, "VEC2", 2) }), JOINTS_0: accessor(Uint8Array.from(g.joints), 5121, "VEC4", 4),
      WEIGHTS_0: accessor(Float32Array.from(g.weights), 5126, "VEC4", 4), _AUX: accessor(Int8Array.from(g.aux), 5120, "VEC4", 4),
    };
    if (g.correct[0].length) g.correct.forEach((c, k) => { attributes[`_CORRECT${k}`] = accessor(Int16Array.from(c), 5122, "VEC4", 4); });
    json.meshes.push({ name: g.name, primitives: [{ attributes, indices: accessor(Uint32Array.from(g.index), 5125, "SCALAR", 1), material: 0 }] });
  });
  pictures.forEach((p) => json.images.push({ mimeType: "image/ktx2", bufferView: view(p) }));
  json.buffers = [{ byteLength: length }];
  let head = Buffer.from(JSON.stringify(json)); head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 0x20)]);
  const h = Buffer.alloc(20), b = Buffer.alloc(8);
  h.write("glTF", 0, "latin1"); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + head.length + length, 8); h.writeUInt32LE(head.length, 12); h.write("JSON", 16, "latin1");
  b.writeUInt32LE(length, 0); b.write("BIN\0", 4, "latin1");
  writeFileSync(file, Buffer.concat([h, head, b, ...chunks]));
}

// The encoder prints a page of its own progress for every picture.
const log = console.log;
const quiet = async (work) => { console.log = () => {}; try { return await work(); } finally { console.log = log; } };
const picture = (rgba, size, color) => quiet(() => encodeToKTX2(rgba, {
  isUASTC: false, generateMipmap: true, qualityLevel: color ? 230 : 200, compressionLevel: 2, isNormalMap: !color, isPerceptual: color, isSetKTX2SRGBTransferFunc: color,
  imageDecoder: async (data) => ({ data, width: size, height: size }),
}));

mkdirSync(out, { recursive: true });
const bakery = await openBakery(resolve(bhlab));
try {
  for (const { id, extra, thin, ...who } of jobs) {
    const t = Date.now();
    const baked = await bakery.page.evaluate(([w, o]) => window.bake(w, o), [{ id, ...who }, extra ? { size: 1024, bump: 512 } : {}]);
    if (thin) await rewrap(baked, extra ? await bakery.page.evaluate(([w]) => window.bake(w, {}), [{ id, ...who }]) : structuredClone(baked), thin);
    if (process.env.PARTS) console.log(JSON.stringify(baked.map));
    const color = sampler(baked), levels = [null, ...(who.apart ?? [])].flatMap((piece) => [0, 1, 2].map((lod) => ({ ...level(baked, lod, extra ? EXTRA : 1, color, piece), name: `LOD${lod}${piece ? `:${piece}` : ""}` })));
    const pictures = [new Uint8Array(await picture(bytes(baked.pictures.color), baked.size, true)), new Uint8Array(await picture(bytes(baked.pictures.bump), baked.bump, false))];
    const file = join(out, `${id}.glb`), plain = `${file}.plain`;
    writeGlb(plain, levels, pictures, { body: baked.type.id, raise: baked.raise });
    execFileSync(process.execPath, [join(here, "compress-astra.mjs"), plain, file]);
    rmSync(plain);
    const before = baked.parts.reduce((n, p) => n + p.of, 0);
    if (process.env.PARTS) console.log(levels.map((l) => l.parts));
    console.log(`${id}: ${before} triangles in ${baked.parts.length} pieces → ${levels.map((l) => l.index.length / 3).join(" / ")} in one, ${(statSync(file).size / 1048576).toFixed(2)} MB (${((Date.now() - t) / 1000).toFixed(0)} s)`);
  }
} finally { await bakery.close(); }
