// Astra's painted windows on every building that had plain code-drawn ones. Buildings from art/streets are made with
// them (textures.window, mesh.face); this gives the same windows to the older models as each one is placed, so two
// copies of a house have different homes inside.
import * as THREE from "three";
import sheet from "./windowSheet.json";

type Kind = keyof typeof sheet.sets;
const TILES = sheet.tiles as Record<string, number[]>;
/** The light in each home. */
const LIGHTS = [0xffffff, 0xffeccd, 0xfff6e4, 0xffe0cc, 0xe4ecff, 0xe2d3b8, 0xcfc5b8, 0xfff0d8].map((c) => new THREE.Color(c));
const LIT = 0.5;

/** Which windows a model gets, by its window material and its file, or null if it keeps its own. */
export function windowsFor(material: string, file: string): Kind | null {
  if (!/^(SS|CA|CM|Home|H_\w+)_Window$/.test(material)) return null;
  if (/vacant|bando|abandoned/.test(file)) return "rundown";
  if (/tower-|towers-/.test(file)) return "projects";
  if (/rio-commercial|community-center|church/.test(file)) return "civic";
  return /house-|rio-home|bungalow/.test(file) ? "homes" : "walkup";
}

/** One window cut from the sheet: left, top, right, bottom. The same rule as Pane.cut in art/streets/textures.py. */
export function cut(design: string, width: number, height: number, pick: number): [number, number, number, number] {
  let [x, y, w, h] = TILES[design];
  x += 3; y += 3; w -= 6; h -= 6;
  const wide = width / height / (w / h);
  if (wide < 1 / 1.2) { const keep = w * wide * 1.2; x += ((w - keep) * ((pick >>> 8) % 3)) / 2; w = keep; }
  else if (wide > 1.2) { const keep = (h * 1.2) / wide; y += (h - keep) * 0.6; h = keep; }
  const s = sheet.size;
  return [x / s, y / s, (x + w) / s, (y + h) / s];
}

function hash(...parts: number[]) {
  let h = 2166136261;
  for (const p of parts) {
    h = Math.imul(h ^ Math.round(p * 10), 2654435761);
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h ^= h >>> 13;
  }
  return h >>> 0;
}

/** Each window's own light, in its vertex color, colors its glow; the alpha is 0 where nobody is in. */
export function glowByWindow(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb * vColor.a;");
  };
  m.customProgramCacheKey = () => "window-light";
}

/** Before a model's shared pictures are fetched: point its window materials at the sheet. */
export function useWindowSheet(root: THREE.Object3D, file: string) {
  const done = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const m = mesh.material as THREE.MeshStandardMaterial, kind = windowsFor(m.name, file);
    if (!kind) return;
    mesh.userData.windows = kind;
    if (done.has(m)) return;
    done.add(m);
    m.map?.dispose(); m.emissiveMap?.dispose();
    m.map = m.emissiveMap = null;
    // Shading baked against the old picture's layout means nothing on the new one.
    if (m.aoMap?.channel === 0) { m.aoMap.dispose(); m.aoMap = null; }
    m.userData.shared = { map: "civic_windows", emissiveMap: "civic_lights" };
    m.vertexColors = true;
    m.roughness = Math.max(m.roughness, 0.2);
    m.color.set(0xffffff);
    m.emissive.set(0xffffff);
  });
}

const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), corner = new THREE.Vector3();
/** Once a copy stands in its place: choose who lives behind each of its windows. */
export function fillWindows(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh, kind = mesh.userData.windows as Kind | undefined;
    if (!mesh.isMesh || !kind) return;
    const g = mesh.geometry = mesh.geometry.clone(), index = g.index!, at = g.attributes.position;
    const uv = new Float32Array(at.count * 2), color = new Uint8Array(at.count * 4);
    const world = (i: number, out: THREE.Vector3) => out.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
    // Every window is a quad of its own: two triangles over four corners.
    for (let t = 0; t < index.count; t += 6) {
      const corners = [...new Set([0, 1, 2, 3, 4, 5].map((k) => index.getX(t + k)))];
      world(index.getX(t), corner);
      a.subVectors(world(index.getX(t + 1), a), corner);
      b.subVectors(world(index.getX(t + 2), b), corner);
      n.crossVectors(a, b).normalize();
      // To the right as you face it.
      const rx = n.z, rz = -n.x;
      const across = corners.map((i) => { world(i, a); return a.x * rx + a.z * rz; });
      const up = corners.map((i) => world(i, a).y);
      const left = Math.min(...across), low = Math.min(...up), width = Math.max(...across) - left, height = Math.max(...up) - low;
      const pick = hash(corner.x, corner.y, corner.z, rx * 7);
      const design = sheet.sets[kind][(pick >>> 20) % 16];
      const [l, top, r, bottom] = cut(design, width || 1, height || 1, pick);
      const light = LIGHTS[(pick >>> 4) % LIGHTS.length], lit = (pick >>> 12) % 100 < LIT * 100 ? 255 : 0;
      corners.forEach((i, k) => {
        const s = width ? (across[k] - left) / width : 0, v = height ? (up[k] - low) / height : 0, u = pick & 1 ? 1 - s : s;
        uv.set([l + (r - l) * u, bottom + (top - bottom) * v], i * 2);
        color.set([light.r * 255, light.g * 255, light.b * 255, lit], i * 4);
      });
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.BufferAttribute(color, 4, true));
  });
}

/** A copy is being taken down: its windows were its own. */
export function emptyWindows(root: THREE.Object3D) {
  root.traverse((o) => { if (o.userData.windows) (o as THREE.Mesh).geometry.dispose(); });
}
