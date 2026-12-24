// Pack a room for phones: the baked light keeps its smooth steps (UASTC), the pictures go small (ETC1S), geometry meshopt.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, meshopt } from '@gltf-transform/functions';
import { ktx2 } from 'ktx2-encoder/gltf-transform';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
const [, , src, dst] = process.argv;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const imageDecoder = async (buf) => { const { data, info } = await sharp(Buffer.from(buf)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { width: info.width, height: info.height, data: new Uint8Array(data) }; };
await doc.transform(
  dedup(), prune({ keepAttributes: true }),
  ktx2({ pattern: /light_atlas/, isUASTC: true, needSupercompression: true, uastcLDRQualityLevel: 1, enableRDO: true, rdoQualityLevel: 2, generateMipmap: true, isPerceptual: true, imageDecoder }),
  ktx2({ pattern: /^(?!.*light_atlas).*$/, isUASTC: false, qualityLevel: 245, generateMipmap: true, isPerceptual: true, imageDecoder }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(dst, doc);
