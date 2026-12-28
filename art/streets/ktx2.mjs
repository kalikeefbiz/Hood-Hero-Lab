// node art/streets/ktx2.mjs <raw RGBA file> <width> <height> <out.ktx2> [quality 1..255]
// For machines without the basisu command (vesper_textures.py). ETC1S, with mipmaps.
import { readFileSync, writeFileSync } from "node:fs";
import { encodeToKTX2 } from "ktx2-encoder";

const [, , input, width, height, output, quality = "255"] = process.argv;
console.log = () => {};
writeFileSync(output, new Uint8Array(await encodeToKTX2(new Uint8Array(readFileSync(input)), {
  isUASTC: false, generateMipmap: true, qualityLevel: Number(quality), compressionLevel: 2, isPerceptual: true, isSetKTX2SRGBTransferFunc: true,
  imageDecoder: async (data) => ({ data, width: Number(width), height: Number(height) }),
})));
