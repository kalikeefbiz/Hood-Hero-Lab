// Take some triangles out of a finished building model as their own object: a door that can swing, a window
// that can clear. The picture and the points are shared with the building, so nothing is stored twice.
import * as THREE from "three";

export interface Box { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }

/** Moves every triangle whose three corners satisfy `take` (world metres) out of `root` into the returned group. */
export function splitTriangles(root: THREE.Object3D, take: (corners: readonly THREE.Vector3[], material: string) => boolean): THREE.Group {
  root.updateWorldMatrix(true, true);
  const out = new THREE.Group();
  const found: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) found.push(o as THREE.Mesh); });
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const mesh of found) {
    const index = mesh.geometry.getIndex();
    if (!index || Array.isArray(mesh.material)) continue;
    const at = mesh.geometry.getAttribute("position");
    const kept: number[] = [], taken: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      tri.forEach((k, n) => v[n].fromBufferAttribute(at, k).applyMatrix4(mesh.matrixWorld));
      (take(v, mesh.material.name) ? taken : kept).push(...tri);
    }
    if (!taken.length) continue;
    const whole = mesh.geometry;
    const share = (triangles: number[]) => {
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(whole.attributes)) g.setAttribute(name, a);
      g.setIndex(triangles);
      return g;
    };
    const part = share(taken);
    // Bounds come from the attribute, which is the whole building's: measure the part itself.
    const box = new THREE.Box3(), p = new THREE.Vector3();
    for (const k of taken) box.expandByPoint(p.fromBufferAttribute(at, k));
    part.boundingBox = box;
    part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const piece = new THREE.Mesh(part, mesh.material);
    piece.name = `${mesh.name}-part`;
    piece.castShadow = mesh.castShadow;
    piece.receiveShadow = mesh.receiveShadow;
    piece.layers.mask = mesh.layers.mask; // a piece of the building's shadow shape stays out of the picture (streetShadows.ts)
    piece.applyMatrix4(mesh.matrixWorld);
    out.add(piece);
    // The model itself is left whole: another copy of the building may be using it.
    mesh.geometry = share(kept);
    mesh.geometry.boundingBox = whole.boundingBox;
    mesh.geometry.boundingSphere = whole.boundingSphere;
  }
  return out;
}

export const inside = (b: Box, corners: readonly THREE.Vector3[]) =>
  corners.every((p) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1 && p.z >= b.z0 && p.z <= b.z1);
