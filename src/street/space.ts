import { WALLS, type Rect } from "../strip/cityMap";
import {
  firstWallHit,
  moveCircle,
  type Solids,
} from "../strip/player/collision";
export interface Point {
  x: number;
  z: number;
}
export const distance = (a: Point, b: Point) =>
  Math.hypot(b.x - a.x, b.z - a.z);
export const toward = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.z - a.z);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const clamp = (x: number, l = 0, h = 1) => Math.max(l, Math.min(x, h));
export const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
export const damp = (x: number, y: number, k: number, dt: number) =>
  y + (x - y) * Math.exp(-k * dt);
export const ground = (p: Point) =>
  -0.15 *
  Math.max(
    smooth((p.z - 47.85) / 0.28) * smooth((57.55 - p.z) / 0.28),
    smooth((p.x - 6.46) / 0.28) * smooth((14.14 - p.x) / 0.28),
  );
export const parked = [
  [-21, 49.35],
  [-2, 56.15],
  [-31, 56.15],
  [1, 49.35],
];
const poles = [
  [-40, 47.55],
  [-22, 47.55],
  [-6.5, 47.55],
  [18.5, 47.55],
  [-31, 57.85],
  [-12, 57.85],
];
const buildings = WALLS.filter((o) => o.z1 > 44 && o.z0 < 46 && o.x1 < 5);
const rect = (
  id: string,
  x: number,
  z: number,
  w: number,
  d: number,
): Rect => ({ id, x0: x - w, x1: x + w, z0: z - d, z1: z + d });
export const walls = [
  ...buildings,
  ...poles.map(([x, z]) => rect("pole", x, z, 0.13, 0.13)),
];
export const solid = [
  ...walls,
  ...parked.map(([x, z]) => rect("car", x, z, 2.38, 0.93)),
];
const obstacles = [
  [-24.5, 45.4],
  [-16, 45.4],
  [1.8, 45.4],
  [-5.5, 45.5],
  [-8.8, 47.5],
  [15, 57.9],
].map(([x, z]) => ({ x, z, r: 0.29 }));
export const bounds = { x0: -41, x1: 17, z0: 45.2, z1: 60.55 };
export function walk(p: Point, x: number, z: number, others: Point[]) {
  const solids: Solids = {
    bounds,
    rects: solid,
    segments: [],
    circles: [
      ...obstacles,
      ...others
        .filter((o) => o !== p)
        .map((o) => ({ x: o.x, z: o.z, r: 0.35 })),
    ],
  };
  return moveCircle(p.x, p.z, x, z, 0.33, solids);
}
export const visible = (p: Point, q: Point) =>
  firstWallHit(p.x, p.z, q.x, q.z, solid) === 1;
