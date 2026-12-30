// Every bench in the city and the two seats on each. The street simulation sends people to a seat's `front`, a clear
// spot before the bench; crowd.ts sits them down on it. The benches are the ones public_realm.py builds.
import { NORTH_BENCHES } from "./northDoors";

/** x, z and which way someone sitting there looks (0 = +Z). The Nawf's and Downtown's come from doors.py. */
const SOUTH_AND_EAST: readonly (readonly [string, number, number, number])[] = [
  ["sw-court-w", -32.5, 285, Math.PI], ["sw-court-e", -20.5, 285, Math.PI],
  ["se-park-nw", 221.92, 224.5, 0], ["se-park-sw", 221.92, 228.9, Math.PI],
  ["se-park-ne", 238.48, 224.5, 0], ["se-park-se", 238.48, 228.9, Math.PI],
  ["se-school-w", 221.2, 289.5, Math.PI], ["se-school-e", 239.2, 289.5, Math.PI],
  ["se-market-w", 213.6, 171.9, Math.PI / 2], ["se-market-e", 246.8, 171.9, -Math.PI / 2],
  ["rio-plaza-w", 210.53, 24, Math.PI], ["rio-plaza", 218.4, 24, Math.PI], ["rio-plaza-e", 226.27, 24, Math.PI],
  ["rio-garden-w", 213.9, 67.1, Math.PI], ["rio-garden-e", 223.9, 67.1, Math.PI],
];
export const BENCHES = [
  ...NORTH_BENCHES.map((b) => ({ id: b.id, x: b.x, z: b.z, facing: b.facing })),
  ...SOUTH_AND_EAST.map(([id, x, z, facing]) => ({ id, x, z, facing })),
];

/** From the seat to the spot in front of it, and between the bench's middle and each seat, in metres. */
export const SEAT_FRONT = 0.85, SEAT_BESIDE = 0.5;
/** Top of the seat above the ground. */
export const SEAT_HEIGHT = 0.45;
export interface Seat { id: string; /** On the bench. */ x: number; z: number; /** Where to stand before sitting down. */ front: { x: number; z: number }; facing: number }
export const SEATS: readonly Seat[] = BENCHES.flatMap((b) => [-1, 1].map((s) => {
  const fx = Math.sin(b.facing), fz = Math.cos(b.facing), x = b.x + fz * s * SEAT_BESIDE, z = b.z - fx * s * SEAT_BESIDE;
  return { id: `${b.id}:${s < 0 ? "a" : "b"}`, x, z, front: { x: x + fx * SEAT_FRONT, z: z + fz * SEAT_FRONT }, facing: b.facing };
}));

const CELL = 8, grid = new Map<string, Seat[]>();
for (const s of SEATS) {
  const k = `${Math.floor(s.front.x / CELL)},${Math.floor(s.front.z / CELL)}`;
  grid.set(k, [...(grid.get(k) ?? []), s]);
}
/** Seats whose front is within `r` metres (at most 8), nearest first. */
export function seatsNear(x: number, z: number, r: number): Seat[] {
  const found: { s: Seat; d: number }[] = [], cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of grid.get(`${cx + i},${cz + j}`) ?? []) {
    const d = Math.hypot(s.front.x - x, s.front.z - z);
    if (d <= r) found.push({ s, d });
  }
  return found.sort((a, b) => a.d - b.d).map((f) => f.s);
}
