// What Flacco's uncle's move is made of (moving.ts): the truck, his things, and the bits that fly when one
// breaks. Built in code, one picture shared by everything, one mesh per thing.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { MovingItemId } from "../../systems/MovingJob";
import type { CarriedBox } from "../player/controller";

/** The truck at the kerb: its back is open toward -x. Metres, in its own frame with the back at x 0. */
export const TRUCK = { length: 6.3, half: 1.12, floor: 0.82, top: 3.05, cargo: 4.1 };

type Look = "box" | "bag" | "tv" | "lamp" | "tools";
export const LOOKS: Record<MovingItemId, CarriedBox & { look: Look; label: string; color: string }> = {
  kitchen: { w: 0.56, h: 0.42, d: 0.42, look: "box", label: "KITCHEN", color: "#b98d5c" },
  clothes: { w: 0.6, h: 0.5, d: 0.44, look: "bag", label: "", color: "#26282d" },
  dishes: { w: 0.48, h: 0.4, d: 0.4, look: "box", label: "FRAGILE!|GRANNY’S DISHES", color: "#c79a66" },
  books: { w: 0.44, h: 0.32, d: 0.36, look: "box", label: "BOOKS", color: "#a97e4f" },
  tv: { w: 0.98, h: 0.6, d: 0.12, look: "tv", label: "", color: "#15171b" },
  bedding: { w: 0.64, h: 0.52, d: 0.46, look: "bag", label: "", color: "#d9d6cd" },
  tools: { w: 0.54, h: 0.28, d: 0.28, look: "tools", label: "", color: "#a8322a" },
  records: { w: 0.4, h: 0.38, d: 0.4, look: "box", label: "FRAGILE!|MY RECORDS", color: "#c19361" },
  coats: { w: 0.62, h: 0.48, d: 0.44, look: "bag", label: "", color: "#3a4350" },
  shoes: { w: 0.52, h: 0.36, d: 0.4, look: "box", label: "SHOES", color: "#b58957" },
  lamp: { w: 0.4, h: 0.68, d: 0.4, look: "lamp", label: "", color: "#e6d3a6" },
  grill: { w: 0.58, h: 0.4, d: 0.46, look: "box", label: "COOKOUT|STUFF", color: "#ad8152" },
};

// ---------------------------------------------------------------- the shared picture
const CELL = 256, COLS = 4, ROWS = 4;
const LABELS = Object.values(LOOKS).filter((l) => l.look === "box").map((l) => l.label);
/** Cell 0 is plain white (vertex colours do the work), 1 is tape for lids, 2 a dark screen; then the labels, then the truck's sign over the last row. */
const cellOf = (label: string) => 3 + LABELS.indexOf(label);
function picture() {
  const c = document.createElement("canvas");
  c.width = CELL * COLS; c.height = CELL * ROWS;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  const cell = (i: number, draw: () => void) => { g.save(); g.translate((i % COLS) * CELL, Math.floor(i / COLS) * CELL); g.beginPath(); g.rect(0, 0, CELL, CELL); g.clip(); draw(); g.restore(); };
  const tape = () => { g.fillStyle = "#e9dcc0"; g.fillRect(CELL / 2 - 20, 0, 40, CELL); g.fillStyle = "#0002"; g.fillRect(CELL / 2 - 1, 0, 2, CELL); };
  cell(1, tape);
  cell(2, () => { const s = g.createLinearGradient(0, 0, CELL, CELL); s.addColorStop(0, "#7d8894"); s.addColorStop(0.45, "#3a4048"); s.addColorStop(1, "#1a1d22"); g.fillStyle = s; g.fillRect(0, 0, CELL, CELL); });
  LABELS.forEach((label, i) => cell(3 + i, () => {
    g.fillStyle = "#e9dcc0"; g.fillRect(CELL / 2 - 20, 0, 40, 44);
    const lines = label.split("|");
    g.textAlign = "center"; g.textBaseline = "middle";
    lines.forEach((line, n) => {
      const loud = line.endsWith("!");
      g.fillStyle = loud ? "#b3221a" : "#2a211a";
      g.font = `700 ${line.length > 9 ? 34 : 54}px "Barlow Condensed", "Arial Narrow", sans-serif`;
      g.save(); g.translate(CELL / 2, CELL * (lines.length > 1 ? 0.45 + n * 0.25 : 0.56)); g.rotate(-0.04 + 0.05 * (i % 3)); g.fillText(line, 0, 0); g.restore();
    });
  }));
  g.save(); g.translate(0, CELL * 3);
  g.fillStyle = "#f1ede2"; g.fillRect(0, 0, CELL * 4, CELL);
  g.fillStyle = "#d9622b"; g.fillRect(0, CELL * 0.72, CELL * 4, CELL * 0.14);
  g.fillStyle = "#1f3a5c"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = '800 132px "Barlow Condensed", "Arial Narrow", sans-serif'; g.fillText("TWO TRIPS", CELL * 2, CELL * 0.36);
  g.font = '600 32px "Barlow Condensed", "Arial Narrow", sans-serif'; g.fillStyle = "#fff"; g.fillText("TRUCK RENTAL · MOVE IT YOURSELF", CELL * 2, CELL * 0.795);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Squeeze a geometry's picture coordinates into one part of the shared picture. */
function onto(geo: THREE.BufferGeometry, x: number, y: number, w = 1, h = 1, from = 0, count = Infinity) {
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute, pad = 0.01;
  for (let i = from; i < Math.min(uv.count, from + count); i++)
    uv.setXY(i, (x + pad + uv.getX(i) * (w - 2 * pad)) / COLS, 1 - (y + h - pad - uv.getY(i) * (h - 2 * pad)) / ROWS);
  return geo;
}
const cell = (geo: THREE.BufferGeometry, i: number, from = 0, count = Infinity) => onto(geo, i % COLS, Math.floor(i / COLS), 1, 1, from, count);
function paint(geo: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color), n = geo.getAttribute("position").count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geo.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return geo;
}
const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string) =>
  paint(cell(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), 0), color);
function join(parts: THREE.BufferGeometry[]) {
  const out = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return out;
}

function itemGeometry(id: MovingItemId) {
  const { w, h, d, look, label, color } = LOOKS[id];
  if (look === "box") {
    const g = new THREE.BoxGeometry(w, h, d);
    // Faces run +x -x +y -y +z -z, four corners each: taped lid, the writing on both long sides.
    cell(g, 0, 0, 8); cell(g, 1, 8, 8); cell(g, cellOf(label), 16, 8);
    return paint(g, color);
  }
  if (look === "bag") {
    const g = new THREE.SphereGeometry(0.5, 14, 10), p = g.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
      // Slumped at the bottom, gathered at the neck, creased round the sides.
      const pinch = y > 0.36 ? 0.45 : 1, crease = 1 + 0.06 * Math.sin(a * 7) * Math.min(1, (y + 0.5) * 2);
      p.setXYZ(i, x * 1.06 * pinch * crease * w, Math.max(-0.4, y) * h * 1.12, z * 1.06 * pinch * crease * d);
    }
    g.computeVertexNormals();
    return paint(cell(g, 0), color);
  }
  if (look === "tv") {
    const g = new THREE.BoxGeometry(w, h - 0.06, d * 0.5).translate(0, 0.03, 0);
    cell(g, 0); paint(g, color);
    const screen = paint(cell(new THREE.PlaneGeometry(w - 0.05, h - 0.12).translate(0, 0.03, d * 0.25 + 0.004), 2), "#ffffff");
    return join([g, screen, block(-0.2, 0.2, -h / 2, -h / 2 + 0.03, -d / 2, d / 2, "#0d0e10")]);
  }
  if (look === "tools")
    return join([block(-w / 2, w / 2, -h / 2, h / 2 - 0.08, -d / 2, d / 2, color), block(-w / 2, w / 2, h / 2 - 0.1, h / 2 - 0.08, -d / 2 - 0.004, d / 2 + 0.004, "#1b1c1f"),
      block(-0.13, 0.13, h / 2 - 0.03, h / 2, -0.02, 0.02, "#1b1c1f"), block(-0.13, -0.1, h / 2 - 0.08, h / 2, -0.02, 0.02, "#1b1c1f"), block(0.1, 0.13, h / 2 - 0.08, h / 2, -0.02, 0.02, "#1b1c1f")]);
  const shade = paint(cell(new THREE.CylinderGeometry(0.12, 0.2, 0.26, 16, 1).translate(0, h / 2 - 0.13, 0), 0), color);
  const body = paint(cell(new THREE.LatheGeometry([[0.13, 0], [0.13, 0.03], [0.05, 0.07], [0.1, 0.2], [0.09, 0.28], [0.03, 0.36], [0.02, 0.46]].map(([x, y]) => new THREE.Vector2(x, y)), 14).translate(0, -h / 2, 0), 0), "#2f6f78");
  return join([shade, body]);
}

function truckGeometry() {
  const { length: L, half: H, floor: F, top: T, cargo: C } = TRUCK, t = 0.05, skin = "#efeae0", inside = "#b9b2a4";
  const cab = C + 0.12;
  const parts = [
    block(0, C, F - 0.12, F, -H, H, "#6f675b"),                                   // the bed
    block(0, C, F, T, -H, -H + t, skin), block(0, C, F, T, H - t, H, skin),        // sides
    block(C - t, C, F, T, -H + t, H - t, inside), block(0, C, T - t, T, -H, H, skin), // front wall, roof
    block(0.02, C - t, F + 0.55, F + 0.6, -H + t, -H + t + 0.03, "#8b8478"), block(0.02, C - t, F + 0.55, F + 0.6, H - t - 0.03, H - t, "#8b8478"), // rub rails
    block(-0.1, 0.02, F - 0.24, F - 0.08, -H, H, "#2a2b2e"),                       // back bumper
    block(-0.02, 0.01, F - 0.05, F + 0.1, -H, -H + 0.12, "#b3221a"), block(-0.02, 0.01, F - 0.05, F + 0.1, H - 0.12, H, "#b3221a"),
    block(0.1, L - 0.3, 0.46, F - 0.12, -0.45, 0.45, "#232427"),                   // frame
    block(C + 0.6, C + 2.1 - 0.02, F - 0.3, F + 0.02, -0.98, 0.98, "#232427"),
    block(cab, L - 0.72, 0.42, 1.32, -1, 1, "#d9622b"), block(L - 0.74, L, 0.42, 1.2, -0.96, 0.96, "#d9622b"), // cab, bonnet
    block(cab, L - 0.95, 1.32, 2.12, -0.95, 0.95, "#1c2329"), block(cab, L - 1.0, 2.12, 2.24, -0.97, 0.97, "#d9622b"), // glass, cab roof
    block(cab, cab + 0.22, 1.3, 2.14, -0.98, 0.98, "#d9622b"),
    block(L - 0.02, L + 0.02, 0.62, 1.02, -0.5, 0.5, "#26282b"), block(L - 0.02, L + 0.03, 0.72, 0.94, -0.88, -0.62, "#f6efd6"), block(L - 0.02, L + 0.03, 0.72, 0.94, 0.62, 0.88, "#f6efd6"),
    block(L - 0.06, L + 0.08, 0.4, 0.56, -1, 1, "#3a3c40"),
  ];
  for (const x of [0.95, L - 0.95]) for (const z of [-0.9, 0.9]) {
    parts.push(paint(cell(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 18).rotateX(Math.PI / 2).translate(x, 0.42, z), 0), "#17181a"));
    parts.push(paint(cell(new THREE.CylinderGeometry(0.2, 0.2, 0.28, 12).rotateX(Math.PI / 2).translate(x, 0.42, z), 0), "#9a9da1"));
  }
  const sign = (turn: number, z: number) => paint(onto(new THREE.PlaneGeometry(3.7, 0.93).rotateY(turn).translate(C / 2, F + 1.4, z), 0, 3, 4, 1), "#ffffff");
  parts.push(sign(0, H + 0.006), sign(Math.PI, -H - 0.006));
  return join(parts);
}

export function movingProps() {
  const map = picture();
  const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.82 });
  const made: THREE.BufferGeometry[] = [];
  const mesh = (geo: THREE.BufferGeometry, name: string) => {
    made.push(geo);
    const m = new THREE.Mesh(geo, material);
    m.name = name; m.castShadow = m.receiveShadow = true;
    return m;
  };
  const truck = new THREE.Group();
  truck.name = "moving-truck";
  /** The roll-up door, hung from its top edge: scale.y 0 is open, 1 is shut. */
  const door = mesh(block(0.01, 0.05, TRUCK.floor - TRUCK.top, 0, -TRUCK.half, TRUCK.half, "#d8d2c5"), "moving-truck-door");
  door.position.y = TRUCK.top - 0.02;
  door.visible = false;
  truck.add(mesh(truckGeometry(), "moving-truck-body"), door);

  const bits = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.055), new THREE.MeshStandardMaterial({ roughness: 0.5 }), 16);
  bits.count = 0; bits.frustumCulled = false; bits.name = "moving-bits";
  return {
    truck, door, bits,
    item: (id: MovingItemId) => mesh(itemGeometry(id), `moving-${id}`),
    dispose() {
      for (const g of made) g.dispose();
      bits.geometry.dispose(); (bits.material as THREE.Material).dispose(); bits.dispose();
      material.dispose(); map.dispose();
    },
  };
}
