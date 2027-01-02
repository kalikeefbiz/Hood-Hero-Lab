// Street trees (Claude). Every tree in the city is one of the models in assets/trees.glb (art/streets/trees.py makes it),
// planted when its street goes up: blocks from art/streets say where theirs stand, and the older streets' code-made
// trees are taken out and replaced on the spot. A street's trees are one draw. They sway a little in the wind.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

/** Where one stands on its street, how tall, and a number to tell it from the next one. */
type Spot = [x: number, z: number, height: number, seed: number];
const OLD = /^(S|SS)_(Bark|Leaves)$/;
const TINTS = [0xffffff, 0xf3e9b8, 0xdcebc4, 0xe8dcc0, 0xfff4d2].map((c) => new THREE.Color(c));

/** Take an older street's own trees out of it, and say where their trunks stood. */
export function uproot(root: THREE.Object3D): Spot[] {
  root.updateMatrixWorld(true);
  const old: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && OLD.test(((o as THREE.Mesh).material as THREE.Material).name)) old.push(o as THREE.Mesh); });
  const trunks: { x: number; z: number; n: number }[] = [], v = new THREE.Vector3();
  for (const mesh of old) {
    const at = mesh.geometry.attributes.position;
    if (/Bark/.test((mesh.material as THREE.Material).name)) for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
      if (v.y > 0.35) continue;
      const near = trunks.find((t) => Math.hypot(t.x / t.n - v.x, t.z / t.n - v.z) < 0.8);
      if (near) { near.x += v.x; near.z += v.z; near.n++; } else trunks.push({ x: v.x, z: v.z, n: 1 });
    }
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
  return trunks.map(({ x, z, n }, i) => [x / n, z / n, 6.2 + ((i * 7) % 5) * 0.25, Math.round(x / n * 3 + z / n * 7)]);
}

export function createTrees(loader: GLTFLoader, ktx2: KTX2Loader, base: string) {
  const time = { value: 0 };
  let kinds: Promise<{ shapes: THREE.BufferGeometry[]; material: THREE.Material }> | null = null;
  const load = () => (kinds ??= Promise.all([loader.loadAsync(`${base}trees.glb`), ktx2.loadAsync(`${base}tex/street_trees.ktx2`)]).then(([g, map]) => {
    const shapes: THREE.BufferGeometry[] = [];
    g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) shapes.push((o as THREE.Mesh).geometry); });
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({ name: "Street_Tree", map, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9, envMapIntensity: 0.7 });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.wind = time;
      shader.vertexShader = shader.vertexShader.replace("void main() {", "uniform float wind;\nvoid main() {").replace("#include <begin_vertex>", `#include <begin_vertex>
  float sway = max(0.0, position.y - 1.8) * 0.014, gust = wind + instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
  transformed.xz += sway * vec2(sin(gust * 1.1) + 0.5 * sin(gust * 2.7 + position.y), cos(gust * 0.9) + 0.5 * sin(gust * 3.1 + position.x * 2.0));`);
      // A leaf is lit by where it is on the crown, whichever side of it you see.
      shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;");
    };
    return { shapes, material };
  }).catch((e) => { kinds = null; throw e; }));

  /** Plant a street that has just been put in its place. */
  async function plant(root: THREE.Object3D): Promise<void> {
    const spots: Spot[] = [];
    const from = (o: { userData: { trees?: Spot[] } }) => spots.push(...(o.userData.trees ?? []));
    from(root);
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) for (const m of [(o as THREE.Mesh).material].flat()) from(m); });
    if (!spots.length) return;
    const { shapes, material } = await load();
    const shape = shapes[Math.abs(spots[0][3]) % shapes.length];
    const trees = new THREE.InstancedMesh(shape, material, spots.length);
    trees.name = "street-trees";
    trees.castShadow = true;
    const at = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    spots.forEach(([x, z, height, seed], i) => {
      const tall = height / 6, wide = Math.min(1.12, tall) * (0.9 + (Math.abs(seed * 13) % 7) / 35);
      trees.setMatrixAt(i, at.compose(new THREE.Vector3(x, 0, z), turn.setFromAxisAngle(up, seed * 2.399), new THREE.Vector3(wide, tall, wide)));
      trees.setColorAt(i, TINTS[Math.abs(seed) % TINTS.length]);
    });
    root.add(trees);
  }
  /** A street is coming down. The models themselves stay for the next one. */
  function fell(root: THREE.Object3D) {
    root.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh && o.name === "street-trees") (o as THREE.InstancedMesh).dispose(); });
  }
  return { plant, fell, blow: (dt: number) => { time.value = (time.value + dt) % 3600; } };
}
