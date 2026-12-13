import { readFile, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  GLTFLoader,
  type GLTF,
} from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { fitActor } from "../../scripts/street-cast/index.mjs";
import { Body } from "../street/body";

// Exercise the exact same exporter, meshopt streams, bone bindings and
// Three.js loader used by the street. Only GPU texture decoding is skipped.
export async function loadActor(id: string) {
  const a = await fitActor(id);
  for (const tex of a.doc.getRoot().listTextures()) tex.dispose();
  const dir = await mkdtemp(join(tmpdir(), "hood-cast-"));
  try {
    const file = join(dir, "actor.glb");
    await a.write(file);
    const data = await readFile(file);
    return await new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(
        data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
        "",
      );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
export async function castBodies() {
  const all: Body[] = [];
  let mc: GLTF | undefined;
  for (const id of ["player", "lil-deuce", "mookie"]) {
    const gl = await loadActor(id);
    mc ??= gl;
    const b = new Body(id, gl, mc);
    b.place(-19.8, 52.85, 0.57);
    b.root.updateMatrixWorld(true);
    all.push(b);
  }
  return all;
}
