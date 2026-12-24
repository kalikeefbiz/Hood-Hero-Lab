// Small building blocks for the workshop's props: softened boxes and turned shapes collected into one
// vertex-coloured mesh per finish, so a whole workstation costs a couple of draw calls on a phone.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Finish = "matte" | "metal" | "gloss";
const FINISH: Record<Finish, { roughness: number; metalness: number }> = {
  matte: { roughness: 0.88, metalness: 0 },
  metal: { roughness: 0.42, metalness: 0.72 },
  gloss: { roughness: 0.18, metalness: 0 },
};
const materials = new Map<Finish, THREE.MeshStandardMaterial>();
const materialOf = (f: Finish) => {
  let m = materials.get(f);
  if (!m) materials.set(f, (m = new THREE.MeshStandardMaterial({ vertexColors: true, ...FINISH[f] })));
  return m;
};

export class Kit {
  private parts = new Map<Finish, THREE.BufferGeometry[]>();
  add(geometry: THREE.BufferGeometry, color: number, at: readonly [number, number, number], finish: Finish = "matte", turn: readonly [number, number, number] = [0, 0, 0]) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)));
    const c = new THREE.Color(color), n = g.attributes.position.count, colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute("uv");
    (this.parts.get(finish) ?? this.parts.set(finish, []).get(finish)!).push(g);
    return this;
  }
  /** A box by its size, standing with its middle at `at`. */
  box(w: number, h: number, d: number, color: number, at: readonly [number, number, number], finish: Finish = "matte", turn?: readonly [number, number, number]) {
    return this.add(new RoundedBoxGeometry(w, h, d, 1, Math.min(0.012, Math.min(w, h, d) / 3)), color, at, finish, turn);
  }
  tube(r: number, h: number, color: number, at: readonly [number, number, number], finish: Finish = "matte", top = r, turn?: readonly [number, number, number]) {
    return this.add(new THREE.CylinderGeometry(top, r, h, 14), color, at, finish, turn);
  }
  /** A turned shape from its outline: pairs of radius and height. */
  turned(outline: readonly [number, number][], color: number, at: readonly [number, number, number], finish: Finish = "matte") {
    return this.add(new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), 18), color, at, finish);
  }
  build(): THREE.Group {
    const group = new THREE.Group();
    for (const [finish, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list)!, materialOf(finish));
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      for (const g of list) g.dispose();
    }
    this.parts.clear();
    return group;
  }
}
/** Lettering painted on a small texture, for signs and labels. */
export function signTexture(lines: readonly { text: string; size: number; color: string }[], w: number, h: number, back: string) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  g.textAlign = "center";
  g.textBaseline = "middle";
  const total = lines.reduce((n, l) => n + l.size * 1.15, 0);
  let y = (h - total) / 2;
  for (const l of lines) {
    g.font = `700 ${l.size}px "Barlow Condensed", system-ui, sans-serif`;
    g.fillStyle = l.color;
    g.fillText(l.text, w / 2, y + l.size * 0.6, w - 16);
    y += l.size * 1.15;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
