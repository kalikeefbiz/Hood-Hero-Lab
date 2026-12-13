// Production packaging only: keep the source rigs, GLBs and KTX2 images intact.
import { readFile, writeFile } from "node:fs/promises";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

// The independent walk library also contains an entire mannequin. Package the
// authored Walk clip alone, omitting constants that are identical to rest.
export async function exportWalk(out) {
  const bytes = await readFile(
    "public/assets/models/characters/anim-walk-idle-v2.glb",
  );
  const gl = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      "",
    );
  const walk = gl.animations.find((c) => c.name === "Walk");
  if (!walk) throw new Error("Missing Walk v2");
  walk.optimize();
  const json = JSON.stringify(walk.toJSON(), (_, value) =>
    typeof value === "number" ? Math.round(value * 1e6) / 1e6 : value,
  );
  await writeFile(out + "/people/walk.json", json);
}

// Keep the full color maps. On the MC, use the already-authored 512px level of
// large UASTC detail maps. Zstd KTX2 stores each mip independently, coarsest
// first. Preserve the level offsets, DFD and metadata and trim only the tail.
function smallerDetail(image) {
  if (
    image.toString("ascii", 1, 7) !== "KTX 20" ||
    image.readUInt32LE(40) !== 11 ||
    image.readUInt32LE(20) !== 1024 ||
    image.readUInt32LE(24) !== 1024 ||
    image.readUInt32LE(44) !== 2
  )
    return image;
  const end = Number(image.readBigUInt64LE(80));
  if (end + Number(image.readBigUInt64LE(88)) !== image.length) return image;
  const copy = Buffer.from(image.subarray(0, end));
  copy.writeUInt32LE(512, 20);
  copy.writeUInt32LE(512, 24);
  copy.writeUInt32LE(10, 40);
  copy.copyWithin(80, 104, 344);
  copy.fill(0, 320, 344);
  return copy;
}
export async function phoneModel(path) {
  const glb = await readFile(path);
  const offset = glb.readUInt32LE(12) + 20;
  const doc = JSON.parse(glb.toString("utf8", 20, offset));
  const source = glb.subarray(offset + 8);
  const images = new Set(
    doc.images
      .filter((i) => i.mimeType === "image/ktx2")
      .map((i) => doc.bufferViews[i.bufferView]),
  );
  const parts = [];
  let bytes = 0;
  for (const view of doc.bufferViews) {
    for (const ref of [view, view.extensions?.EXT_meshopt_compression]) {
      if (!ref || ref.buffer !== 0) continue;
      const start = ref.byteOffset ?? 0;
      let data = source.subarray(start, start + ref.byteLength);
      if (data.length !== ref.byteLength) throw Error("Invalid GLB range");
      if (images.has(ref)) data = smallerDetail(data);
      ref.byteOffset = bytes;
      ref.byteLength = data.length;
      const pad = Buffer.alloc((8 - (data.length % 8)) % 8);
      parts.push(data, pad);
      bytes += data.length + pad.length;
    }
  }
  doc.buffers[0].byteLength = bytes;
  const json = Buffer.from(JSON.stringify(doc));
  const padding = Buffer.alloc((4 - (json.length % 4)) % 4, 32);
  const header = Buffer.from(glb.subarray(0, 20));
  const bin = Buffer.from(glb.subarray(offset, offset + 8));
  header.writeUInt32LE(28 + json.length + padding.length + bytes, 8);
  header.writeUInt32LE(json.length + padding.length, 12);
  bin.writeUInt32LE(bytes, 0);
  await writeFile(path, Buffer.concat([header, json, padding, bin, ...parts]));
}
