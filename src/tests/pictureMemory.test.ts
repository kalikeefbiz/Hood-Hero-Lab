import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { releaseAfterUpload, releaseModelPictures } from "../strip/pictureMemory";

const picture = () => new THREE.CompressedTexture([{ data: new Uint8Array(16), width: 4, height: 4 }], 4, 4, THREE.RGBA_ASTC_4x4_Format);
/** What WebGLRenderer does once a texture is on the graphics chip. */
const uploaded = (t: THREE.Texture) => (t.onUpdate as ((t: THREE.Texture) => void) | null)?.(t);

describe("picture memory", () => {
  it("keeps a picture until it is uploaded, then lets it go", () => {
    const t = picture();
    releaseAfterUpload(t);
    expect(t.mipmaps).toHaveLength(1);
    uploaded(t);
    expect(t.mipmaps).toHaveLength(0);
    expect(t.image.width).toBe(4);
  });

  it("leaves a clone that has not been uploaded its picture", () => {
    const t = picture(), other = t.clone();
    releaseAfterUpload(t); releaseAfterUpload(other);
    uploaded(t);
    expect(other.mipmaps![0].data.byteLength).toBe(16);
  });

  it("leaves pictures that can change alone", () => {
    const t = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    releaseAfterUpload(t);
    expect(t.onUpdate).toBeNull();
  });

  it("covers every material of a loaded model", async () => {
    let plugin!: { afterRoot(gltf: unknown): Promise<void> };
    releaseModelPictures({ register: (make: () => typeof plugin) => { plugin = make(); } } as unknown as GLTFLoader);
    const a = picture(), b = picture(), scene = new THREE.Group();
    scene.add(new THREE.Mesh(new THREE.BufferGeometry(), [new THREE.MeshStandardMaterial({ map: a }), new THREE.MeshStandardMaterial({ normalMap: b })]));
    await plugin.afterRoot({ scenes: [scene] });
    uploaded(a); uploaded(b);
    expect([a.mipmaps, b.mipmaps]).toEqual([[], []]);
  });
});
