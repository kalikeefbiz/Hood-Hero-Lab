// Final GLB compression for an untextured foundation body: meshopt geometry and animation with
// quantization; no animation resampling or key dropping (both moved the feet by up to 1 cm).
//   node compress.mjs in.glb out.glb   (needs @gltf-transform/{core,extensions,functions} + meshoptimizer)
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt, prune, dedup } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
const [inp, out] = process.argv.slice(2);
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(inp);
await doc.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
await io.write(out, doc);
const fs = await import("node:fs");
console.log("COMPRESS", JSON.stringify({ in: fs.statSync(inp).size, out: fs.statSync(out).size }));
