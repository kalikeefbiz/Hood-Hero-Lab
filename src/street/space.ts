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

// Shared obstacle clearance for the local sidewalk graph. Solve the graph once;
// each resident only picks an entry and an exit when their direct path is blocked.
const clearance = [
  ...solid,
  ...obstacles.map((o) => rect("prop", o.x, o.z, o.r, o.r)),
].map((r) => ({
  ...r,
  x0: r.x0 - 0.355,
  x1: r.x1 + 0.355,
  z0: r.z0 - 0.355,
  z1: r.z1 + 0.355,
}));
const routeClear = (a: Point, b: Point) =>
  firstWallHit(a.x, a.z, b.x, b.z, clearance) === 1;
const gates: Point[] = [];
for (const z of [46.28, 51, 54.42, 58.96]) {
  for (const x of [-39, -34, -27.5, -24, -18, -14, -10, -6, -3.9, 4.25, 10, 16])
    gates.push({ x, z });
}
const paths = gates.map((a) =>
  gates.map((b) => (routeClear(a, b) ? distance(a, b) : Infinity)),
);
for (let k = 0; k < gates.length; k++) {
  for (let i = 0; i < gates.length; i++) {
    for (let j = 0; j < gates.length; j++) {
      paths[i][j] = Math.min(paths[i][j], paths[i][k] + paths[k][j]);
    }
  }
}
export function waypoint(a: Point, b: Point) {
  if (routeClear(a, b)) return b;
  const exits = gates.map((g) =>
    routeClear(g, b) ? distance(g, b) : Infinity,
  );
  let best = Infinity,
    goal = b;
  for (let i = 0; i < gates.length; i++) {
    const g = gates[i],
      d = distance(a, g);
    if (d < 0.25 || !routeClear(a, g)) continue;
    for (let j = 0; j < gates.length; j++) {
      const cost = d + paths[i][j] + exits[j];
      if (cost < best) {
        best = cost;
        goal = g;
      }
    }
  }
  return goal;
}
export function crossing(a: Point, b: Point, actors: Point[]) {
  const vx = b.x - a.x,
    vz = b.z - a.z;
  const len = vx * vx + vz * vz || 1;
  return actors.some((c) => {
    if (c === a || c === b) return false;
    const t = ((c.x - a.x) * vx + (c.z - a.z) * vz) / len;
    return (
      t > 0 &&
      t < 1 &&
      Math.hypot(a.x + t * vx - c.x, a.z + t * vz - c.z) < 0.41
    );
  });
}
