// Writes the embedded base-colour textures of a GLB (as stored, e.g. KTX2) to a folder: node extract_textures.mjs <in.glb> <outDir>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import fs from 'fs';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const [file, out] = process.argv.slice(2);
const doc = await io.read(file);
fs.mkdirSync(out, { recursive: true });
for (const m of doc.getRoot().listMaterials()) {
  const t = m.getBaseColorTexture();
  console.log(m.getName(), t?.getName(), t?.getURI(), t?.getMimeType(), JSON.stringify(m.getExtras()));
  if (t?.getImage()) fs.writeFileSync(`${out}/${(t.getName() || t.getURI() || m.getName()).replace(/\.[a-z]+$/, '')}.${t.getMimeType().split('/')[1]}`, t.getImage());
}
