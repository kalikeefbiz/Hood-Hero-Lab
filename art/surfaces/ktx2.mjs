// node art/surfaces/ktx2.mjs <raw RGBA file> <width> <height> <out.ktx2>
// Four unrelated channels of plain numbers, not a color picture: UASTC, linear, with mipmaps.
import { readFileSync, writeFileSync } from "node:fs";
import { encodeToKTX2 } from "ktx2-encoder";

const [, , input, width, height, output] = process.argv;
console.log = () => {};
writeFileSync(output, new Uint8Array(await encodeToKTX2(new Uint8Array(readFileSync(input)), {
  isUASTC: true, uastcLDRQualityLevel: 1, enableRDO: true, rdoQualityLevel: 2, needSupercompression: true,
  generateMipmap: true, isPerceptual: false, isSetKTX2SRGBTransferFunc: false,
  imageDecoder: async (data) => ({ data, width: Number(width), height: Number(height) }),
})));
