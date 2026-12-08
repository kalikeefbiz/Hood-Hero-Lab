// Read-only variant of art/reservoir/scripts/share_textures.mjs for Eastside builds.
// Strips tiling textures already present in public/assets/tex/ out of Eastside GLBs and
// records them in material extras.shared so src/strip/sharedTextures.ts binds the shared GPU
// texture at runtime. NEVER writes or modifies any file in public/assets/tex/.
//
// node share_textures_readonly.mjs <existing tex dir> <eastside glb...>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import fs from 'fs';
import path from 'path';

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const [, , texDir, ...files] = process.argv;
const existing = new Set(
  fs.readdirSync(texDir)
    .filter((f) => f.endsWith('.ktx2'))
    .map((f) => f.replace(/\.ktx2$/, ''))
);

const slots = [
  ['map', 'getBaseColorTexture', 'setBaseColorTexture', 'getBaseColorTextureInfo'],
  ['normalMap', 'getNormalTexture', 'setNormalTexture', 'getNormalTextureInfo'],
  ['emissiveMap', 'getEmissiveTexture', 'setEmissiveTexture', 'getEmissiveTextureInfo'],
];

for (const f of files) {
  const doc = await io.read(f);
  let moved = 0;
  for (const m of doc.getRoot().listMaterials()) {
    const shared = {};
    for (const [slot, get, set, info] of slots) {
      const t = m[get]();
      const name = t && t.getName();
      if (!t || !existing.has(name)) continue;
      if (m[info]().getTexCoord() !== 0) {
        throw new Error(`${f} ${m.getName()} ${slot} uses texcoord ${m[info]().getTexCoord()}`);
      }
      shared[slot] = name;
      if (slot === 'normalMap') shared.normalScale = m.getNormalScale();
      m[set](null);
      moved++;
    }
    if (Object.keys(shared).length) m.setExtras({ ...m.getExtras(), shared });
  }
  await doc.transform(prune());
  const before = fs.statSync(f).size;
  await io.write(f, doc);
  const after = fs.statSync(f).size;
  console.log(path.basename(f), (before / 1048576).toFixed(2), '->', (after / 1048576).toFixed(2), 'MB,', moved, 'shared slots');
}
