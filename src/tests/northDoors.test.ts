import { describe, expect, it } from "vitest";
import { LOCATIONS } from "../board/locations";
import { DOORS, FENCES, WALK_BOUNDS, WALLS } from "../strip/cityMap";
import { streetHeight } from "../strip/centralMap";
import { NAV_CLEARANCE } from "../strip/navMap";
import { NORTH_BENCHES, NORTH_BLOCKS, NORTH_CROSSINGS, NORTH_DOORS, NORTH_SPOTS } from "../strip/northDoors";

// Everywhere a person can walk from one kerb in the Nawf, on a 0.2 m grid of the map's own collision.
const STEP = 0.2;
const X0 = -82, Z0 = -378, W = Math.ceil((310 - X0) / STEP), H = Math.ceil((112 - Z0) / STEP);
function walkable(): Uint8Array {
  const shut = new Uint8Array(W * H), seen = new Uint8Array(W * H);
  const block = (x0: number, x1: number, z0: number, z1: number, hit: (x: number, z: number) => boolean) => {
    for (let j = Math.max(0, Math.floor((z0 - Z0) / STEP)); j <= Math.min(H - 1, (z1 - Z0) / STEP); j++)
      for (let i = Math.max(0, Math.floor((x0 - X0) / STEP)); i <= Math.min(W - 1, (x1 - X0) / STEP); i++)
        if (hit(X0 + i * STEP, Z0 + j * STEP)) shut[j * W + i] = 1;
  };
  const r = NAV_CLEARANCE;
  for (const w of WALLS)
    block(w.x0 - r, w.x1 + r, w.z0 - r, w.z1 + r, (x, z) =>
      Math.hypot(x - Math.min(Math.max(x, w.x0), w.x1), z - Math.min(Math.max(z, w.z0), w.z1)) < r);
  for (const f of FENCES) {
    const vx = f.bx - f.ax, vz = f.bz - f.az, len2 = vx * vx + vz * vz || 1;
    block(Math.min(f.ax, f.bx) - r, Math.max(f.ax, f.bx) + r, Math.min(f.az, f.bz) - r, Math.max(f.az, f.bz) + r, (x, z) => {
      const t = Math.min(1, Math.max(0, ((x - f.ax) * vx + (z - f.az) * vz) / len2));
      return Math.hypot(x - f.ax - vx * t, z - f.az - vz * t) < r;
    });
  }
  const start = Math.round((-300 - Z0) / STEP) * W + Math.round((100 - X0) / STEP);
  const queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const n = queue.pop()!, i = n % W;
    for (const m of [i > 0 ? n - 1 : -1, i < W - 1 ? n + 1 : -1, n - W, n + W])
      if (m >= 0 && m < W * H && !shut[m] && !seen[m]) { seen[m] = 1; queue.push(m); }
  }
  return seen;
}
const seen = walkable();
/** Can someone get to within `slack` metres of here? */
const reached = (x: number, z: number, slack = 0.3) => {
  const n = Math.ceil(slack / STEP), i = Math.round((x - X0) / STEP), j = Math.round((z - Z0) / STEP);
  for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++)
    if (j + a >= 0 && j + a < H && i + b >= 0 && i + b < W && seen[(j + a) * W + i + b]) return true;
  return false;
};

describe("doors of the Nawf and Downtown", () => {
  it("can all be walked up to from the street", () => {
    expect(NORTH_DOORS.filter((d) => !reached(d.x, d.z)).map((d) => `${d.id} ${d.label}`)).toEqual([]);
    expect(NORTH_SPOTS.filter((s) => !reached(s.x, s.z)).map((s) => s.id)).toEqual([]);
    expect(NORTH_BENCHES.filter((b) => !reached(b.x, b.z, 1.2)).map((b) => b.id)).toEqual([]);
    const ends = NORTH_CROSSINGS.flatMap((c) => [c.a, c.b]);
    expect(ends.filter(([x, z]) => !reached(x, z, 0.8))).toEqual([]);
  });

  it("stand on level ground in front of the door they belong to", () => {
    for (const d of NORTH_DOORS) {
      expect(streetHeight(d.x, d.z), d.id).toBe(0);
      const out = (d.x - d.door[0]) * Math.sin(d.facing) + (d.z - d.door[1]) * Math.cos(d.facing);
      expect(out, d.id).toBeGreaterThan(0.4);
      expect(Math.hypot(d.x - d.door[0], d.z - d.door[1]) - out, d.id).toBeLessThan(0.02);
      expect(d.x > WALK_BOUNDS.x0 && d.x < WALK_BOUNDS.x1 && d.z > WALK_BOUNDS.z0 && d.z < WALK_BOUNDS.z1, d.id).toBe(true);
    }
  });

  it("have stable, unique ids and sit in a real block", () => {
    const all = [...NORTH_DOORS, ...NORTH_SPOTS, ...NORTH_BENCHES];
    expect(new Set(all.map((a) => a.id)).size).toBe(all.length);
    const blocks = new Set(NORTH_BLOCKS.map((b) => b.id));
    expect(all.filter((a) => !blocks.has(a.block))).toEqual([]);
  });

  it("cover every place the game knows in both hoods, without giving the player new doors", () => {
    const known = LOCATIONS.filter((l) => l.zone === "nawf" || l.zone === "downtown").map((l) => l.id).sort();
    const placed = new Set([...NORTH_DOORS, ...NORTH_SPOTS].map((a) => a.locationId).filter(Boolean));
    expect([...placed].sort()).toEqual(known);
    expect(DOORS.filter((d) => placed.has(d.locationId))).toEqual([]);
  });
});
