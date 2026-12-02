import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const sharp = require('sharp'); const BASIS = require('/tmp/basis.cjs');
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const M = await BASIS({ wasmBinary: fs.readFileSync('/tmp/basis_transcoder.wasm') }); M.initializeBasis();
const [, , out, want, ...files] = process.argv; const names = new Set(want.split(','));
for (const f of files) {
  const doc = await io.read(f);
  for (const t of doc.getRoot().listTextures()) {
    const n = t.getName(); if (!names.has(n) || fs.existsSync(path.join(out, n + '.png'))) continue;
    const img = t.getImage();
    if (t.getMimeType() === 'image/ktx2') {
      const k = new M.KTX2File(new Uint8Array(img)); const w = k.getWidth(), h = k.getHeight(); k.startTranscoding();
      const dst = new Uint8Array(k.getImageTranscodedSizeInBytes(0, 0, 0, 13)); k.transcodeImage(dst, 0, 0, 0, 13, 0, -1, -1); k.close(); k.delete();
      await sharp(Buffer.from(dst), { raw: { width: w, height: h, channels: 4 } }).png().toFile(path.join(out, n + '.png'));
    } else await sharp(Buffer.from(img)).png().toFile(path.join(out, n + '.png'));
    console.log('got', n, 'from', path.basename(f));
  }
}
