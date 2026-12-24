// Buildings throw their shadow from one merged shape each (Claude). A building is a dozen or more meshes, one per
// material, and each one was drawn again for the shadow map every frame, though a shadow has no materials.
import * as THREE from "three";

/** Only the shadow pass sees this layer (drawShadowShapes). */
export const SHADOW_LAYER = 4;
export const SHADOW_SHAPE = "shadow-shape";
const material = new THREE.MeshBasicMaterial({ name: SHADOW_SHAPE });

/** What can share one shape: solid and one-sided. Leaves, fences and glass decals keep their own shadow. */
const solid = (m: THREE.Mesh) => {
  const mat = m.material;
  return m.castShadow && !Array.isArray(mat) && mat.side === THREE.FrontSide && !mat.alphaTest && !mat.transparent;
};

/**
 * Give a freshly loaded building its shadow shapes; its own solid meshes stop casting. Clones made afterwards share
 * them. `apart` names the parts a placement may leave out (layout.ts `omit`): each has its own shape, hidden with it.
 */
export function mergeShadows(root: THREE.Object3D, apart: ReadonlySet<string> = new Set()) {
  root.updateMatrixWorld(true);
  const groups = new Map<THREE.Object3D, THREE.Mesh[]>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !solid(mesh)) return;
    let owner: THREE.Object3D = mesh;
    while (owner !== root && !apart.has(owner.name)) owner = owner.parent!;
    const list = groups.get(owner);
    if (list) list.push(mesh); else groups.set(owner, [mesh]);
  });
  for (const [owner, meshes] of groups) {
    const shape = new THREE.Mesh(shapeOf(owner, meshes), material);
    shape.name = SHADOW_SHAPE;
    shape.castShadow = true;
    shape.layers.set(SHADOW_LAYER);
    owner.add(shape);
    for (const m of meshes) m.castShadow = false;
  }
}

/** Corners only, each one once: no normals or picture coordinates. */
function shapeOf(owner: THREE.Object3D, meshes: THREE.Mesh[]) {
  const at: number[] = [], index: number[] = [], known = new Map<number, number>();
  const toOwner = new THREE.Matrix4(), inverse = owner.matrixWorld.clone().invert(), v = new THREE.Vector3();
  for (const mesh of meshes) {
    toOwner.multiplyMatrices(inverse, mesh.matrixWorld);
    const pos = mesh.geometry.getAttribute("position"), idx = mesh.geometry.getIndex();
    const own = new Uint32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toOwner);
      // Corners within 2 mm are one: 18 bits each for x and z, 16 for the height.
      const key = (Math.round(v.x * 500) + 131072) * 2 ** 34 + (Math.round(v.z * 500) + 131072) * 2 ** 16 + Math.round(v.y * 500) + 8192;
      let n = known.get(key);
      if (n === undefined) { known.set(key, (n = at.length / 3)); at.push(v.x, v.y, v.z); }
      own[i] = n;
    }
    const flip = toOwner.determinant() < 0, count = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = own[idx ? idx.getX(i) : i], b = own[idx ? idx.getX(i + 1) : i + 1], c = own[idx ? idx.getX(i + 2) : i + 2];
      if (a !== b && b !== c && a !== c) index.push(a, flip ? c : b, flip ? b : c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index); // 16-bit when it fits
  return g;
}

/** Let the camera see the shapes while the shadow map is drawn, and at no other time. */
export function drawShadowShapes(renderer: THREE.WebGLRenderer) {
  const map = renderer.shadowMap, draw = map.render;
  map.render = function (lights, scene, camera) {
    camera.layers.enable(SHADOW_LAYER);
    try { draw.call(map, lights, scene, camera); } finally { camera.layers.disable(SHADOW_LAYER); }
  };
}
