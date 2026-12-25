// Pack a model's JPEG and PNG pictures as KTX2 (ETC1S), the way the city's other models carry them.
//
//   node scripts/pack-pictures.mjs <in.glb> <out.glb> [--bumps 1024] [--redo atlas_albedo]
//
// --bumps shrinks normal maps wider than that many pixels. --redo also packs again the KTX2 pictures with that in their
// name, for ones kept in the much larger UASTC form. A KTX2 picture whose sides aren't multiples of 4 is always packed
// again, stretched to the next one: desktop graphics chips refuse it otherwise. A lone .ktx2 file works too.
//
// A JPEG is small to download but the phone unpacks it to four bytes a pixel (22 MB for one 2048 picture); a KTX2
// stays packed on the graphics chip, at a quarter of that or less. Geometry and everything else is copied as it is.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";
import { encodeToKTX2 } from "ktx2-encoder";

const [, , input, output, ...options] = process.argv;
const option = (name) => (options.includes(name) ? options[options.indexOf(name) + 1] : undefined);
const widest = Number(option("--bumps") ?? Infinity), redo = option("--redo");
if (!input || !output) throw new Error("Usage: node scripts/pack-pictures.mjs <in.glb> <out.glb>");
if (input.endsWith(".ktx2")) await lonePicture();
const file = readFileSync(input), headLength = file.readUInt32LE(12);
const g = JSON.parse(file.toString("utf8", 20, 20 + headLength)), bin = file.subarray(28 + headLength);

/** Which pictures are colours (the rest are directions or amounts, and are not brightened by the screen's curve). */
const colors = new Set(), bumps = new Set();
for (const m of g.materials ?? []) {
  const image = (t) => g.textures[t.index].source;
  if (m.pbrMetallicRoughness?.baseColorTexture) colors.add(image(m.pbrMetallicRoughness.baseColorTexture));
  if (m.emissiveTexture) colors.add(image(m.emissiveTexture));
  if (m.normalTexture) bumps.add(image(m.normalTexture));
}

/** The pixels of a KTX2 picture's largest size. */
async function unpack(bytes) {
  // A CommonJS file inside an ES module package, so it can't simply be imported.
  const folder = new URL("../node_modules/three/examples/jsm/libs/basis/", import.meta.url), module = { exports: {} };
  new Function("module", "exports", "require", "__dirname", readFileSync(new URL("basis_transcoder.js", folder), "utf8"))(module, module.exports, createRequire(import.meta.url), "");
  const basis = await module.exports({ wasmBinary: readFileSync(new URL("basis_transcoder.wasm", folder)) });
  basis.initializeBasis();
  const ktx = new basis.KTX2File(new Uint8Array(bytes)), RGBA = 13;
  if (!ktx.isValid() || !ktx.startTranscoding()) throw new Error("Can't read this KTX2 picture");
  const data = new Uint8Array(ktx.getImageTranscodedSizeInBytes(0, 0, 0, RGBA));
  if (!ktx.transcodeImage(data, 0, 0, 0, RGBA, 0, -1, -1)) throw new Error("Can't unpack this KTX2 picture");
  const picture = { width: ktx.getWidth(), height: ktx.getHeight(), data: Buffer.from(data).toString("base64") };
  ktx.close(); ktx.delete();
  return picture;
}

function four(n) { return Math.ceil(n / 4) * 4; }
const uneven = (ktx2) => { const [w, h] = [ktx2.readUInt32LE(20), ktx2.readUInt32LE(24)]; return w % 4 > 0 || h % 4 > 0; };
/** Stretch a picture to sides that are multiples of 4 (at most three rows or columns more). */
function evenOut({ width, height, data }) {
  const w = four(width), h = four(height), from = Buffer.from(data, "base64");
  if (w === width && h === height) return { width, height, data };
  const to = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = Math.max(0, ((x + 0.5) * width) / w - 0.5), sy = Math.max(0, ((y + 0.5) * height) / h - 0.5);
    const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1), fx = sx - x0, fy = sy - y0;
    for (let c = 0; c < 4; c++) {
      const at = (px, py) => from[(py * width + px) * 4 + c];
      to[(y * w + x) * 4 + c] = Math.round((at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy);
    }
  }
  return { width: w, height: h, data: to.toString("base64") };
}
async function pack({ width, height, data }, { color, bump }) {
  const say = console.log;
  console.log = () => {};
  const ktx2 = new Uint8Array(await encodeToKTX2(new Uint8Array(Buffer.from(data, "base64")), {
    isUASTC: false, generateMipmap: true, qualityLevel: 255, compressionLevel: 2, isNormalMap: bump, isPerceptual: color, isSetKTX2SRGBTransferFunc: color,
    imageDecoder: async (d) => ({ data: d, width, height }),
  }));
  console.log = say;
  return ktx2;
}
/** A shared colour picture on its own (public/assets/tex). */
async function lonePicture() {
  const bytes = readFileSync(input), picture = evenOut(await unpack(bytes)), out = await pack(picture, { color: true, bump: false });
  writeFileSync(output, out);
  console.log(`${input}: ${picture.width}×${picture.height}, ${(bytes.length / 1024).toFixed(0)} KB → ${(out.length / 1024).toFixed(0)} KB`);
  process.exit(0);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage();
const log = console.log;
const packed = new Map(); // buffer view → new bytes
let before = 0, after = 0;
for (const [i, image] of (g.images ?? []).entries()) {
  const v = g.bufferViews[image.bufferView], bytes = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
  const again = image.mimeType === "image/ktx2" && ((redo && image.name?.includes(redo)) || uneven(bytes));
  if (!again && !/jpeg|png/.test(image.mimeType)) continue;
  const { width, height, data } = again ? evenOut(await unpack(bytes)) : await page.evaluate(async ([base64, type, widest]) => {
    const raw = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([raw], { type }), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const scale = Math.min(1, widest / bitmap.width), width = Math.round(bitmap.width * scale), height = Math.round(bitmap.height * scale);
    const c = new OffscreenCanvas(width, height).getContext("2d");
    c.imageSmoothingQuality = "high";
    c.drawImage(bitmap, 0, 0, width, height);
    const pixels = new Uint8Array(c.getImageData(0, 0, width, height).data.buffer);
    let out = "";
    for (let at = 0; at < pixels.length; at += 32768) out += String.fromCharCode(...pixels.subarray(at, at + 32768));
    return { width, height, data: btoa(out) };
  }, [bytes.toString("base64"), image.mimeType, bumps.has(i) ? widest : Infinity]);
  if (width % 4 || height % 4) throw new Error(`Picture ${i} is ${width}×${height}: sides must be multiples of 4`);
  const ktx2 = await pack({ width, height, data }, { color: colors.has(i), bump: bumps.has(i) });
  log(`${image.name ?? i}: ${width}×${height}, ${(bytes.length / 1024).toFixed(0)} KB → ${(ktx2.length / 1024).toFixed(0)} KB`);
  before += bytes.length; after += ktx2.length;
  packed.set(image.bufferView, ktx2);
  image.mimeType = "image/ktx2";
  if (!again) for (const t of g.textures) if (t.source === i) { delete t.source; t.extensions = { ...t.extensions, KHR_texture_basisu: { source: i } }; }
}
await browser.close();
if (!packed.size) throw new Error("Nothing to pack: no JPEG, PNG or named KTX2 pictures inside");
for (const list of ["extensionsUsed", "extensionsRequired"]) g[list] = [...new Set([...(g[list] ?? []), "KHR_texture_basisu"])];

// Write the binary part again with the new pictures in place of the old ones.
const chunks = [];
let length = 0;
const push = (bytes) => { const at = length, pad = (4 - (bytes.length % 4)) % 4; chunks.push(bytes, new Uint8Array(pad)); length += bytes.length + pad; return at; };
g.bufferViews.forEach((v, i) => {
  const meshopt = v.extensions?.EXT_meshopt_compression, at = meshopt ?? v;
  if (meshopt && meshopt.buffer !== 0) throw new Error("Unexpected buffer layout");
  if (!meshopt && v.buffer !== 0) return;
  const bytes = packed.get(i) ?? bin.subarray(at.byteOffset ?? 0, (at.byteOffset ?? 0) + at.byteLength);
  at.byteOffset = push(bytes);
  at.byteLength = bytes.length;
});
g.buffers[0].byteLength = length;
let head = Buffer.from(JSON.stringify(g));
head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 0x20)]);
const h = Buffer.alloc(20), b = Buffer.alloc(8);
h.write("glTF", 0, "latin1"); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + head.length + length, 8); h.writeUInt32LE(head.length, 12); h.write("JSON", 16, "latin1");
b.writeUInt32LE(length, 0); b.write("BIN\0", 4, "latin1");
writeFileSync(output, Buffer.concat([h, head, b, ...chunks]));
log(`Pictures ${(before / 1048576).toFixed(2)} → ${(after / 1048576).toFixed(2)} MB; file ${(file.length / 1048576).toFixed(2)} → ${((28 + head.length + length) / 1048576).toFixed(2)} MB`);
