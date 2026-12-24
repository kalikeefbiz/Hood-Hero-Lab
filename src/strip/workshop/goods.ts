// What the goods look like at each stage: a crate of raw stuff, a tray of worked stuff, packed units.
import * as THREE from "three";
import type { MerchandiseId } from "../../content/street";
import type { CarriedBox } from "../player/controller";
import { Kit } from "./kit";

export const CRATE: CarriedBox = { w: 0.46, h: 0.28, d: 0.34 };
export const TRAY: CarriedBox = { w: 0.5, h: 0.09, d: 0.34 };

/** Fictional goods, so the colours are ours: [raw, worked, packed]. */
const LOOK: Record<MerchandiseId, readonly [number, number, number]> = {
  nightgoods: [0x9c5a78, 0xf07fb4, 0xf39ac4],
  knockoffs: [0xe9e6dc, 0xf3f1ea, 0x2d3140],
  spaceglue: [0x4f7a52, 0x77d6c4, 0xb9c3cc],
};
/** Repeatable scatter: the same crate looks the same every time it's built. */
const scatter = (i: number) => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

function shirts(kit: Kit, base: number, y: number, printed: boolean) {
  for (const x of [-0.115, 0.115]) for (let i = 0; i < 3; i++) {
    const top = y + 0.018 + i * 0.03;
    kit.box(0.2, 0.026, 0.26, i % 2 ? 0x33363f : base, [x, top, 0]);
    if (printed) kit.box(0.09, 0.004, 0.09, i % 2 ? 0xf0c24b : 0xc8372d, [x, top + 0.014, 0.01]);
  }
}
/** Raw goods in a wooden crate, its middle at the origin. */
export function crateMesh(id: MerchandiseId): THREE.Group {
  const { w, h, d } = CRATE, kit = new Kit(), wood = 0x9a7347;
  kit.box(w, 0.02, d, 0x7d5b37, [0, -h / 2 + 0.01, 0]);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const y = -h / 2 + 0.05 + i * 0.09;
    kit.box(w, 0.076, 0.016, wood, [0, y, s * (d / 2 - 0.008)]);
    kit.box(0.016, 0.076, d - 0.034, wood, [s * (w / 2 - 0.008), y, 0]);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) kit.box(0.03, h - 0.01, 0.03, 0x7d5b37, [x * (w / 2 - 0.03), 0, z * (d / 2 - 0.03)]);
  if (id === "knockoffs") shirts(kit, LOOK[id][0], h / 2 - 0.12, false);
  else for (let i = 0; i < 22; i++) {
    const at: [number, number, number] = [(scatter(i) - 0.5) * (w - 0.12), h / 2 - 0.075 + scatter(i + 50) * 0.05, (scatter(i + 90) - 0.5) * (d - 0.12)];
    const r = 0.03 + scatter(i + 7) * 0.024, turn: [number, number, number] = [scatter(i) * 6, scatter(i + 3) * 6, 0];
    if (id === "nightgoods") kit.add(new THREE.IcosahedronGeometry(r, 0), LOOK[id][0], at, "matte", turn);
    else kit.add(new THREE.ConeGeometry(r * 0.8, r * 4, 5), i % 3 ? LOOK[id][0] : 0x7da065, at, "matte", turn);
  }
  return kit.build();
}
/** Worked goods on a steel tray, its middle at the origin. */
export function trayMesh(id: MerchandiseId): THREE.Group {
  const { w, h, d } = TRAY, kit = new Kit(), floor = -h / 2 + 0.008;
  kit.box(w, 0.012, d, 0xb9bec6, [0, floor, 0], "metal");
  for (const s of [-1, 1]) {
    kit.box(w, 0.035, 0.012, 0xa9aeb6, [0, floor + 0.016, s * (d / 2 - 0.006)], "metal");
    kit.box(0.012, 0.035, d, 0xa9aeb6, [s * (w / 2 - 0.006), floor + 0.016, 0], "metal");
  }
  if (id === "knockoffs") shirts(kit, LOOK[id][1], floor, true);
  else if (id === "nightgoods") for (let i = 0; i < 26; i++)
    kit.add(new THREE.IcosahedronGeometry(0.018 + scatter(i) * 0.016, 0), i % 4 ? LOOK[id][1] : 0xffb6d6, [(scatter(i + 20) - 0.5) * (w - 0.08), floor + 0.026, (scatter(i + 60) - 0.5) * (d - 0.08)], "gloss", [scatter(i) * 6, scatter(i + 9) * 6, 0]);
  else for (let x = 0; x < 5; x++) for (let z = 0; z < 3; z++)
    kit.add(new THREE.SphereGeometry(0.034, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), LOOK[id][1], [(x - 2) * 0.088, floor + 0.006, (z - 1) * 0.098], "gloss");
  return kit.build();
}
/** One packed unit, standing on its base at the origin. */
export function packMesh(id: MerchandiseId): THREE.Group {
  const kit = new Kit(), c = LOOK[id][2];
  if (id === "knockoffs") kit.box(0.17, 0.035, 0.22, c, [0, 0.0175, 0], "gloss").box(0.06, 0.004, 0.06, 0xf0c24b, [0, 0.037, 0.02]);
  else if (id === "nightgoods") kit.box(0.09, 0.11, 0.035, c, [0, 0.055, 0], "gloss").box(0.09, 0.02, 0.012, 0xffffff, [0, 0.118, 0]).box(0.04, 0.022, 0.004, 0xc02f6b, [0, 0.055, 0.0185]);
  else kit.box(0.1, 0.13, 0.03, c, [0, 0.065, 0], "metal").box(0.06, 0.05, 0.004, 0x2b8f7e, [0, 0.062, 0.0165]);
  return kit.build();
}
/** A batch in the mixing bowl. */
export function mixMesh(id: MerchandiseId): THREE.Group {
  const kit = new Kit().tube(0.17, 0.012, LOOK[id][1], [0, 0, 0], "gloss");
  for (let i = 0; i < 9; i++) kit.add(new THREE.IcosahedronGeometry(0.018 + scatter(i) * 0.012, 0), i % 2 ? LOOK[id][0] : LOOK[id][1], [Math.cos(i * 2.4) * 0.11, 0.012, Math.sin(i * 2.4) * 0.11], "gloss", [i, i * 2, 0]);
  return kit.build();
}
/** A shirt laid out on the press. */
export function shirtMesh(printed: boolean): THREE.Group {
  const kit = new Kit().box(0.4, 0.012, 0.5, 0xf3f1ea, [0, 0.006, 0]);
  for (const s of [-1, 1]) kit.box(0.16, 0.01, 0.17, 0xf3f1ea, [s * 0.25, 0, -0.16], "matte", [0, s * 0.4, s * -0.25]);
  if (printed) kit.box(0.19, 0.004, 0.2, 0xc8372d, [0, 0.013, -0.02]).box(0.12, 0.004, 0.05, 0xf0c24b, [0, 0.015, -0.02]);
  return kit.build();
}
