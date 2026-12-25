// A lowrider built in code (cruise.ts): a long sixties body on small wire wheels, with a front end, a back end and
// two sides that lift. Five draws a car. No make or badge: it is nobody's real car.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

/** Metres. The nose points along +x. `half` is half its width. */
export const LOWRIDER = { length: 5.5, half: 0.95, top: 1.4, axle: 1.55 };
const WHEEL = 0.31, ARCH = 0.4;

export interface Finish { paint: string; stripe: string; seats: string; /** A painted hardtop instead of an open top. */ roof?: string }

const flat = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!["position", "normal", "uv"].includes(k)) n.deleteAttribute(k); return n; };
const box = (w: number, h: number, d: number, x: number, y: number, z: number, r = 0) => flat(r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d)).translate(x, y, z);
const drum = (r: number, d: number, x: number, y: number, z: number, along: "x" | "z", n = 20) => { const g = flat(new THREE.CylinderGeometry(r, r, d, n)); if (along === "x") g.rotateZ(Math.PI / 2); else g.rotateX(Math.PI / 2); return g.translate(x, y, z); };
function tint(g: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
}
/** A side-on outline pushed out to `width`, its edges rounded off. */
function slab(shape: THREE.Shape, width: number, bevel: number) {
  const g = flat(new THREE.ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.7, bevelOffset: -bevel * 0.7, bevelSegments: 3, curveSegments: 14 }));
  return g.translate(0, 0, -(width - 2 * bevel) / 2);
}
const outline = (pts: [number, number][]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));

/** The nose and tail pull in a little, seen from above. */
function pullIn(g: THREE.BufferGeometry) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = Math.max(0, Math.abs(p.getX(i)) - 1.7); p.setZ(i, p.getZ(i) * (1 - 0.085 * k * k)); }
  return g;
}
function body(roof: boolean) {
  const s = new THREE.Shape();
  s.moveTo(-2.62, 0.36); s.lineTo(-2.05, 0.25); s.lineTo(-LOWRIDER.axle - ARCH, 0.25);
  s.absarc(-LOWRIDER.axle, WHEEL, ARCH, Math.PI + 0.14, -0.14, true);
  s.lineTo(LOWRIDER.axle - ARCH, 0.25);
  s.absarc(LOWRIDER.axle, WHEEL, ARCH, Math.PI + 0.14, -0.14, true);
  s.lineTo(2.2, 0.27); s.lineTo(2.62, 0.38); s.lineTo(2.68, 0.76); s.lineTo(2.55, 0.82); s.lineTo(1.6, 0.87); s.lineTo(0.84, 0.9);
  if (!roof) { s.lineTo(0.72, 0.89); s.lineTo(0.62, 0.42); s.lineTo(-1.02, 0.42); s.lineTo(-1.1, 0.9); }
  s.lineTo(-1.25, 0.91); s.lineTo(-2.1, 0.9); s.lineTo(-2.66, 0.85); s.lineTo(-2.74, 0.62);
  s.closePath();
  const parts = [slab(s, 2 * LOWRIDER.half, 0.07)];
  if (!roof) for (const z of [-1, 1]) parts.push(slab(outline([[-1.16, 0.4], [0.76, 0.4], [0.86, 0.89], [-1.16, 0.89]]), 0.12, 0.035).translate(0, 0, z * (LOWRIDER.half - 0.06)));
  return pullIn(mergeGeometries(parts));
}
/** Lean everything above the doors in towards the middle. */
function leanIn(g: THREE.BufferGeometry) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - 0.36 * Math.max(0, p.getY(i) - 0.88)));
  g.computeVertexNormals();
  return g;
}

/** Wire wheels on the left half, gold scallops for the sides on the right. */
function artwork(stripe: string) {
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 256;
  const g = c.getContext("2d")!;
  g.translate(128, 128);
  g.fillStyle = "#1b1712"; g.beginPath(); g.arc(0, 0, 125, 0, 7); g.fill();
  g.strokeStyle = "#e7c25a"; g.lineWidth = 3.4;
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, b = a + (i % 2 ? 0.42 : -0.42); g.beginPath(); g.moveTo(Math.cos(a) * 26, Math.sin(a) * 26); g.lineTo(Math.cos(b) * 108, Math.sin(b) * 108); g.stroke(); }
  g.lineWidth = 15; g.strokeStyle = "#f4dc90"; g.beginPath(); g.arc(0, 0, 113, 0, 7); g.stroke();
  g.fillStyle = "#f7e3a0"; g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill();
  g.fillStyle = "#a57a22"; for (let i = 0; i < 3; i++) { g.save(); g.rotate((i * Math.PI * 2) / 3); g.fillRect(-6, 0, 12, 40); g.restore(); }
  g.setTransform(1, 0, 0, 1, 256, 0);
  g.strokeStyle = stripe; g.fillStyle = stripe; g.lineCap = "round";
  g.lineWidth = 7; g.beginPath(); g.moveTo(10, 60); g.lineTo(752, 60); g.stroke();
  for (let i = 0; i < 3; i++) {
    const x = 750 - i * 215;
    g.beginPath(); g.moveTo(x, 84); g.bezierCurveTo(x - 60, 84, x - 120, 200, x - 290, 128); g.bezierCurveTo(x - 150, 150, x - 110, 112, x, 112); g.fill();
    g.lineWidth = 4; g.beginPath(); g.moveTo(x, 134); g.bezierCurveTo(x - 70, 140, x - 120, 222, x - 260, 176); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const window2 = (g: THREE.BufferGeometry, u0: number, u1: number) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0)); return g; };

export function buildLowrider(finish: Finish) {
  const paint = new THREE.MeshStandardMaterial({ color: finish.paint, metalness: 0.35, roughness: 0.2, envMapIntensity: 1.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: "#e6eaee", metalness: 0.95, roughness: 0.13, envMapIntensity: 1.8 });
  const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const lights = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const picture = artwork(finish.stripe);
  const art = new THREE.MeshStandardMaterial({ map: picture, alphaTest: 0.4, roughness: 0.35, metalness: 0.4 });
  const group = new THREE.Group(), tilt = new THREE.Group(), shell = new THREE.Group();
  group.name = "lowrider"; group.add(tilt); tilt.add(shell);
  const made: THREE.BufferGeometry[] = [], extra: { dispose(): void }[] = [];
  const add = (parts: THREE.BufferGeometry[], m: THREE.Material, into: THREE.Object3D, shadow = true) => {
    const g = mergeGeometries(parts); made.push(g);
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = shadow; mesh.receiveShadow = m !== lights; into.add(mesh); return mesh;
  };
  const L = LOWRIDER.half, both = [-1, 1];

  // ------------------------------------------------------------ the body, which rides on the wheels
  add([body(Boolean(finish.roof))], paint, shell);
  const shine = [
    box(0.13, 0.13, 1.78, 2.74, 0.44, 0, 0.05), box(0.13, 0.13, 1.78, -2.76, 0.46, 0, 0.05),
    box(0.03, 0.03, 1.6, 2.68, 0.775, 0),
    ...both.flatMap((z) => [
      box(3.6, 0.028, 0.02, -0.05, 0.7, z * (L + 0.002)), box(2.2, 0.035, 0.03, 0, 0.275, z * (L - 0.005)),
      box(0.15, 0.022, 0.03, -0.62, 0.8, z * (L + 0.01)), box(0.07, 0.07, 0.12, 0.7, 0.97, z * (L - 0.02), 0.02),
      drum(0.085, 0.03, 2.685, 0.63, z * 0.6, "x"), drum(0.085, 0.03, 2.685, 0.63, z * 0.78, "x"),
    ]),
  ];
  for (let i = 0; i < 5; i++) shine.push(box(0.03, 0.016, 0.96, 2.69, 0.54 + i * 0.045, 0));
  if (!finish.roof) {
    // The windshield's frame, leaning back.
    for (const z of both) shine.push(box(0.035, 0.44, 0.035, 0, 0.22, z * 0.76).rotateZ(0.5).translate(0.8, 0.88, 0));
    shine.push(box(0.035, 0.035, 1.55, 0, 0.44, 0).rotateZ(0.5).translate(0.8, 0.88, 0));
    shine.push(flat(new THREE.TorusGeometry(0.17, 0.014, 6, 20)).rotateY(Math.PI / 2).rotateZ(-0.35).translate(0.33, 0.86, 0.38));
  }
  add(shine, chrome, shell);
  const dark = "#121317", seat = finish.seats;
  const bits = [tint(box(4.6, 0.32, 1.34, 0, 0.38, 0), dark), tint(box(0.02, 0.24, 1.0, 2.675, 0.62, 0), dark), tint(box(0.02, 0.09, 1.5, -2.72, 0.7, 0), dark)];
  for (const z of both) bits.push(tint(box(0.012, 0.44, 0.012, -0.72, 0.62, z * (L + 0.001)), dark), tint(box(0.012, 0.44, 0.012, 0.74, 0.62, z * (L + 0.001)), dark));
  if (finish.roof) {
    bits.push(tint(leanIn(slab(outline([[0.82, 0.86], [0.22, 1.33], [-0.95, 1.35], [-1.62, 0.88]]), 1.72, 0.05)), "#1a2028"));
  } else {
    bits.push(tint(box(0.24, 0.16, 1.6, 0.62, 0.78, 0, 0.05), dark));
    for (const x of [-0.12, -0.92]) {
      bits.push(tint(box(0.5, 0.17, 1.52, x + 0.16, 0.5, 0, 0.05), seat));
      // Tuck and roll.
      for (let i = 0; i < 9; i++) bits.push(tint(box(0.15, 0.46, 0.165, 0, 0, 0, 0.05).rotateZ(0.16).translate(x - 0.12, 0.72, -0.68 + i * 0.17), i % 2 ? seat : "#ffffff"));
    }
  }
  add(bits, plain, shell);
  if (finish.roof) {
    const top = new THREE.MeshStandardMaterial({ color: finish.roof, metalness: 0.2, roughness: 0.35 });
    const posts = both.map((z) => slab(outline([[-0.62, 1.34], [-1.0, 1.36], [-1.66, 0.88], [-1.2, 0.88]]), 0.07, 0.015).translate(0, 0, z * 0.86));
    add([leanIn(mergeGeometries([slab(outline([[0.26, 1.33], [0.18, 1.38], [-0.4, 1.41], [-0.98, 1.385], [-1.02, 1.34]]), 1.76, 0.03), ...posts]))], top, shell);
    extra.push(top);
  }
  add(both.map((z) => window2(flat(new THREE.PlaneGeometry(4.3, 0.36)).scale(z, 1, 1).rotateY(z > 0 ? 0 : Math.PI), 0.25, 1).translate(0, 0.53, z * (L + 0.004))), art, shell, false);
  add([
    ...both.flatMap((z) => [0.6, 0.78].map((w) => tint(drum(0.068, 0.02, 2.697, 0.63, z * w, "x"), "#fff3cf"))),
    ...both.flatMap((z) => [0.42, 0.6, 0.78].map((w) => tint(drum(0.05, 0.02, -2.735, 0.7, z * w, "x"), "#ff2a1c"))),
  ], lights, shell, false);

  // ------------------------------------------------------------ the wheels
  const axles = [LOWRIDER.axle, -LOWRIDER.axle].map((x) => {
    const at = new THREE.Group(); at.position.set(x, WHEEL, 0); tilt.add(at);
    const rubber: THREE.BufferGeometry[] = [], faces: THREE.BufferGeometry[] = [];
    for (const z of both) {
      rubber.push(tint(drum(WHEEL, 0.17, 0, 0, z * 0.79, "z", 28), "#17181a"));
      const wall = (g: THREE.BufferGeometry, out: number) => { if (z < 0) g.rotateY(Math.PI); return g.translate(0, 0, z * out); };
      rubber.push(tint(wall(flat(new THREE.RingGeometry(0.2, 0.262, 28)), 0.879), "#f3f0e8"));
      faces.push(wall(window2(flat(new THREE.CircleGeometry(0.205, 28)), 0, 0.25), 0.881));
    }
    add(rubber, plain, at); add(faces, art, at, false);
    return at;
  });

  const span = 2 * LOWRIDER.axle;
  return {
    group,
    /** How high each end and side is off the road, in metres, and how far the body has squatted on its wheels. */
    pose(front: number, back: number, side: number, squat = 0) {
      const lean = Math.asin(THREE.MathUtils.clamp((front - back) / span, -0.6, 0.6));
      // Nothing goes through the road: the end that stays down is pushed up by its own overhang.
      const scrape = Math.max(0, 1.2 * Math.sin(Math.abs(lean)) - 0.27);
      tilt.rotation.set(Math.sign(side) * Math.asin(Math.min(0.5, Math.abs(side) / 1.7)), 0, lean, "ZXY");
      tilt.position.y = (front + back) / 2 + Math.abs(side) / 2 + scrape - WHEEL * (1 - Math.cos(lean));
      const air = (h: number) => Math.min(0.13, h * 0.5);
      axles[0].position.y = WHEEL - air(front); axles[1].position.y = WHEEL - air(back);
      shell.position.y = -squat;
    },
    dispose() {
      for (const g of made) g.dispose();
      for (const m of [paint, chrome, plain, lights, art, picture, ...extra]) m.dispose();
    },
  };
}
