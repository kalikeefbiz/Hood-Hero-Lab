// A compressed picture (KTX2) is needed in ordinary memory only until the graphics chip has it. three.js
// keeps that copy for good, which on a phone means every street and face is held twice. The city never needs
// it again: a lost WebGL context reloads the page (city.ts), and nothing uploads a picture a second time.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Let go of a compressed picture's ordinary-memory copy as soon as it has been uploaded. */
export function releaseAfterUpload(texture: THREE.Texture) {
  if (!(texture as THREE.CompressedTexture).isCompressedTexture) return;
  // A new list, not an emptied one: a clone with other settings has its own upload still to come.
  texture.onUpdate = () => { texture.mipmaps = []; };
}

/** The same for every picture in every model this loader brings in. */
export function releaseModelPictures(loader: GLTFLoader) {
  loader.register(() => ({
    name: "HH_release_pictures",
    afterRoot: async (gltf) => {
      for (const scene of gltf.scenes) scene.traverse((o) => {
        const material = (o as THREE.Mesh).material;
        for (const m of material ? [material].flat() : [])
          for (const v of Object.values(m)) if (v instanceof THREE.Texture) releaseAfterUpload(v);
      });
    },
  }));
}
