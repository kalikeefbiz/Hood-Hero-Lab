// The browser half of scripts/bake-chair.mjs: renders one head from where the barber stands, then paints the two
// layers the game needs over it: bare skin on the hair side of the line, and hair that hangs in front.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { HEADS, TALL, WIDE, type Pt } from "../../src/strip/story/chairHeads";
import type { CustomerId } from "../../src/systems/SidewalkCuts";

const VIEW: Record<CustomerId, { file: string; from: Pt3; at: Pt3 }> = {
  "mr-lewis": { file: "mr-lewis", from: [0, 2.0, 0.8], at: [0, 1.71, 0] },
  "big-riq": { file: "cast/big-riq", from: [0, 1.66, 1.0], at: [0, 1.6, 0] },
  boogie: { file: "cast/boogie", from: [0, 2.0, 0.88], at: [0, 1.71, 0.03] },
};
type Pt3 = [number, number, number];
/** How far past the line there is bare skin to show, in picture pixels. */
const DEEP = 84;
/** It starts this far short of the line, so no edge of the old hairline is left behind. */
const EASE = 14;

const sheet = () => { const c = document.createElement("canvas"); c.width = WIDE; c.height = TALL; return c; };
const random = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
function trace(g: CanvasRenderingContext2D, points: readonly Pt[], close = true) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (close) g.closePath();
}

async function render(id: CustomerId) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(WIDE * 2, TALL * 2);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.15;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(new KTX2Loader().setTranscoderPath("/basis/").detectSupport(r));
  const { file, from, at } = VIEW[id], { scene: model } = await loader.loadAsync(`/assets/models/characters/${file}.glb`);
  const scene = new THREE.Scene();
  if (!file.startsWith("cast/")) scene.add(model);
  else model.traverse((o) => {
    const m = o as THREE.Mesh, own = m.material as THREE.MeshStandardMaterial;
    if (!m.isMesh || !String(m.userData.name ?? m.name).startsWith("LOD0")) return;
    const material = new THREE.MeshStandardMaterial({ map: own.map, normalMap: own.normalMap, roughness: 0.75 });
    // Layers that lie on each other carry how much nearer they are drawn (castModel.ts).
    material.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 _aux;").replace("#include <project_vertex>",
        "#include <project_vertex>\n{ vec4 near=projectionMatrix*vec4(mvPosition.xy,mvPosition.z+_aux.x*.0002,1.); gl_Position.z=near.z/near.w*gl_Position.w; }");
    };
    scene.add(new THREE.Mesh(m.geometry, material));
  });
  const sun = new THREE.DirectionalLight("#fff0dc", 2.6);
  sun.position.set(1.2, 3, 2.4);
  scene.add(new THREE.HemisphereLight("#fff3e0", "#7a6a60", 1.6), sun);
  const camera = new THREE.PerspectiveCamera(18, WIDE / TALL, 0.05, 20);
  camera.position.set(...from);
  camera.lookAt(...at);
  r.render(scene, camera);
  const c = sheet();
  c.getContext("2d", { willReadFrequently: true })!.drawImage(r.domElement, 0, 0, WIDE, TALL);
  return c;
}

/** Mr. Lewis is an older, rougher model than this close a look allows: smooth his skin and give him real coils. */
function tidy(c: HTMLCanvasElement, line: readonly Pt[]) {
  const g = c.getContext("2d")!, soft = sheet(), s = soft.getContext("2d")!;
  s.filter = "blur(11px)";
  s.drawImage(c, 0, 0);
  const forehead: Pt[] = [...line, [610, 700], [180, 700]];
  g.save(); trace(g, forehead); g.clip(); g.drawImage(soft, 0, 0); g.restore();
  // Coils over everything above the line, inside his own outline.
  const hair = sheet(), h = hair.getContext("2d")!, rnd = random(7);
  h.lineCap = "round";
  for (let i = 0; i < 15000; i++) {
    const x = rnd() * WIDE, y = 200 + rnd() * 460, lit = Math.max(0, 1 - Math.hypot((x - 440) / 330, (y - 270) / 230)), v = 34 + lit * 70 + rnd() * 48;
    h.strokeStyle = `rgba(${v},${v * 0.97},${v * 0.92},0.85)`;
    h.lineWidth = 1.3 + rnd() * 1.2;
    const a = rnd() * 6.3;
    h.beginPath(); h.arc(x, y, 2 + rnd() * 3.4, a, a + 3 + rnd() * 2); h.stroke();
  }
  const [first, last] = [line[0], line.at(-1)!];
  h.globalCompositeOperation = "destination-out"; trace(h, [...line, [last[0] - 6, 680], [first[0] + 6, 680]]); h.fill();
  h.fillRect(0, 640, WIDE, 60);
  h.globalCompositeOperation = "destination-in"; h.drawImage(c, 0, 0);
  g.drawImage(hair, 0, 0);
}

/** Skin where there is hair now: each point past the line takes its colour from as far on the other side of it. */
function bare(c: HTMLCanvasElement, id: CustomerId) {
  const from = c.getContext("2d")!.getImageData(0, 0, WIDE, TALL), out = sheet(), g = out.getContext("2d")!, to = g.createImageData(WIDE, TALL);
  for (const { points, side } of HEADS[id].lines) {
    for (let y = 0; y < TALL; y++) for (let x = 0; x < WIDE; x++) {
      let best = Infinity, nx = 0, ny = 0, d = 0;
      for (let i = 1; i < points.length; i++) {
        const [ax, ay] = points[i - 1], [bx, by] = points[i], dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len ** 2)), px = x - ax - t * dx, py = y - ay - t * dy, far = Math.hypot(px, py);
        if (far < best) { best = far; nx = (dy / len) * side; ny = (-dx / len) * side; d = Math.sign(px * nx + py * ny) * far; }
      }
      if (d <= -EASE || d > DEEP) continue;
      const sx = Math.round(x - nx * (d * 0.8 + 14)), sy = Math.round(y - ny * (d * 0.8 + 14)), k = 4 * (y * WIDE + x), q = 4 * (sy * WIDE + sx);
      if (!from.data[k + 3] || sx < 0 || sx >= WIDE || sy < 0 || sy >= TALL || !from.data[q + 3]) continue;
      for (let i = 0; i < 3; i++) to.data[k + i] = from.data[q + i] * 0.95;
      to.data[k + 3] = 255 * Math.min(1, (DEEP - d) / 14, (d + EASE) / EASE);
    }
  }
  const raw = sheet();
  raw.getContext("2d")!.putImageData(to, 0, 0);
  g.filter = "blur(2px)";
  g.drawImage(raw, 0, 0);
  return out;
}
function towel(c: HTMLCanvasElement, top: number) {
  const g = c.getContext("2d")!, rnd = random(3), edge: Pt[] = [[70, top + 26], [230, top - 8], [390, top - 18], [550, top - 8], [710, top + 26]];
  g.save();
  trace(g, [...edge, [725, 830], [560, 945], [390, 965], [220, 945], [55, 830]]);
  g.shadowColor = "#0008"; g.shadowBlur = 22; g.shadowOffsetY = -3;
  const shade = g.createLinearGradient(60, 0, 720, 0);
  for (const [t, color] of [[0, "#a39c90"], [0.3, "#e4ded2"], [0.5, "#f6f1e7"], [0.72, "#e2dbce"], [1, "#9b9488"]] as const) shade.addColorStop(t, color);
  g.fillStyle = shade; g.fill(); g.shadowColor = "transparent"; g.clip();
  // Where it lies over the brow, nose and mouth, and its weave.
  for (const [x, y, rx, ry, a] of [[270, top + 78, 86, 32, 0.2], [510, top + 78, 86, 32, 0.2], [390, top + 215, 84, 24, 0.2], [390, top + 290, 130, 17, 0.14]]) {
    const dark = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    dark.addColorStop(0, `rgba(80,66,50,${a})`); dark.addColorStop(1, "rgba(80,66,50,0)");
    g.save(); g.translate(x, y); g.scale(rx, ry); g.fillStyle = dark; g.fillRect(-1, -1, 2, 2); g.restore();
  }
  for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() > 0.5 ? "#ffffff24" : "#6b5d4a1c"; g.fillRect(rnd() * WIDE, top - 30 + rnd() * 420, 2, 3); }
  g.strokeStyle = "#7d9cc0aa"; g.lineWidth = 7;
  for (const y of [32, 48]) { g.beginPath(); g.moveTo(40, top + y + 28); g.quadraticCurveTo(390, top + y - 58, 740, top + y + 28); g.stroke(); }
  g.restore();
}

declare global { interface Window { bakeChair(id: CustomerId): Promise<Record<string, string>> } }
window.bakeChair = async (id) => {
  const head = HEADS[id], c = await render(id);
  // Slivers of a collar seen edge on, out past the cape.
  if (id === "boogie") for (const x of [0, 690]) c.getContext("2d")!.clearRect(x, 760, 90, 170);
  if (id === "mr-lewis") tidy(c, head.lines[0].points);
  const out: Record<string, HTMLCanvasElement> = { [id]: c, [`${id}-bare`]: bare(c, id) };
  if (head.towel) towel(c, head.towel);
  if (head.front) {
    const front = sheet(), g = front.getContext("2d")!;
    for (const p of head.front) { g.save(); trace(g, p); g.clip(); g.drawImage(c, 0, 0); g.restore(); }
    out[`${id}-front`] = front;
  }
  return Object.fromEntries(Object.entries(out).map(([name, x]) => [name, x.toDataURL("image/webp", 0.86).split(",")[1]]));
};
