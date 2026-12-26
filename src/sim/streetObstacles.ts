// Street furniture circular obstacles (poles, street lamps, hydrants, trash bins, street trees,
// palm trunks, newspaper boxes) derived directly from the city's authored street configs so both
// named NPCs and unnamed street walkers steer smoothly around them with zero collisions.
//
// When Claude exports a canonical street-furniture list from cityMap.ts (C14), this module can
// switch to consuming it directly without changing any simulation call sites.
import { DISTRICT_FRAMES } from "../strip/cityGeography";
import reservoirStreets from "../../art/reservoir/streets.json" with { type: "json" };
import southsideStreets from "../../art/southside/streets.json" with { type: "json" };
import eastsideStreets from "../../art/eastside/streets.json" with { type: "json" };
import flankStreets from "../../art/southside/flank_streets.json" with { type: "json" };

export type StreetObstacleKind = "pole" | "lamp" | "hydrant" | "bin" | "tree" | "palm" | "box";

export interface StreetObstacle {
  readonly id: string;
  readonly kind: StreetObstacleKind;
  readonly x: number;
  readonly z: number;
  /** Physical trunk/post radius in metres (without body clearance). */
  readonly r: number;
}

interface AvenueConfig {
  zn: number;
  poles_n?: readonly number[];
  lights_s?: readonly number[];
  hydrants?: readonly (readonly [number, number])[];
  bins?: readonly (readonly [number, number])[];
  trees?: readonly (readonly [number, number, ...unknown[]])[];
  palms?: readonly (readonly [number, number, ...unknown[]])[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function collectFromConfig(
  out: StreetObstacle[],
  prefix: string,
  cfg: AvenueConfig,
  ox = 0,
  oz = 0,
  rot90 = false,
): void {
  const xform = (lx: number, lz: number): [number, number] =>
    rot90 ? [lz + ox, -lx + oz] : [lx + ox, lz + oz];
  const push = (id: string, kind: StreetObstacleKind, lx: number, lz: number, r: number) => {
    const [wx, wz] = xform(lx, lz);
    out.push({ id, kind, x: r2(wx), z: r2(wz), r });
  };
  const zn = cfg.zn;
  cfg.poles_n?.forEach((x, i) => push(`${prefix}-pole-${i}`, "pole", x, zn - 0.45, 0.18));
  cfg.lights_s?.forEach((x, i) => push(`${prefix}-lamp-${i}`, "lamp", x, zn + 9.4 + 0.45, 0.14));
  cfg.hydrants?.forEach(([x, z], i) => push(`${prefix}-hydrant-${i}`, "hydrant", x, z, 0.18));
  cfg.bins?.forEach(([x, z], i) => push(`${prefix}-bin-${i}`, "bin", x, z, 0.36));
  cfg.trees?.forEach(([x, z], i) => push(`${prefix}-tree-${i}`, "tree", x, z, 0.24));
  cfg.palms?.forEach(([x, z], i) => push(`${prefix}-palm-${i}`, "palm", x, z, 0.26));
}

function buildStreetObstacles(): StreetObstacle[] {
  const out: StreetObstacle[] = [];
  const add = (id: string, kind: StreetObstacleKind, x: number, z: number, r: number) =>
    out.push({ id, kind, x: r2(x), z: r2(z), r });

  // 1. Lil Bit Lane (art/strip/scripts/street.py: world z = -y)
  [-38.0, -20.5, -5.0, 16.5].forEach((x, i) => add(`lilbit-pole-${i}`, "pole", x, 2.75, 0.18));
  add("lilbit-hydrant-0", "hydrant", 5.4, 2.7, 0.18);
  [-13.0, -21.5, -23.0].forEach((x, i) => add(`lilbit-bin-${i}`, "bin", x, 0.6, 0.36));
  add("lilbit-crates-0", "box", -2.9, -1.0, 0.28);
  add("lilbit-newsbox-0", "box", 3.2, -0.7, 0.30);
  add("lilbit-tree-0", "tree", 17.5, 14.6, 0.24);

  // 2. Blocc Boy Blvd (art/reservoir/scripts/blocc_boy_street.py: world z = -y)
  [-40.0, -22.0, -6.5, 18.5].forEach((x, i) => add(`blocc-pole-${i}`, "pole", x, 47.55, 0.18));
  [-31.0, -12.0, 20.0].forEach((x, i) => add(`blocc-lamp-${i}`, "lamp", x, 57.85, 0.14));
  add("blocc-hydrant-0", "hydrant", -8.8, 47.5, 0.18);
  add("blocc-hydrant-1", "hydrant", 15.0, 57.9, 0.18);
  [-24.5, -16.0, 1.8].forEach((x, i) => add(`blocc-bin-${i}`, "bin", x, 45.4, 0.36));
  add("blocc-newsbox-0", "box", -5.5, 45.5, 0.30);
  add("blocc-dumpster-0", "box", -28.4, 41.5, 0.95);

  // 3. Reservoir avenues (art/reservoir/streets.json)
  for (const [k, cfg] of Object.entries(reservoirStreets)) {
    if (k.startsWith("_")) continue;
    collectFromConfig(out, `res-${k}`, cfg as unknown as AvenueConfig, 0, 0, k === "baylor");
  }

  // 4. Southside streets (art/southside/streets.json)
  for (const [k, cfg] of Object.entries(southsideStreets)) {
    if (k.startsWith("_")) continue;
    collectFromConfig(out, `south-${k}`, cfg as unknown as AvenueConfig);
  }

  // 5. Rio Gabriel / Eastside (art/eastside/streets.json + canonical district origin)
  const [rioOx, rioOz] = DISTRICT_FRAMES.rio.origin;
  for (const [k, cfg] of Object.entries(eastsideStreets)) {
    if (k.startsWith("_")) continue;
    collectFromConfig(out, `east-${k}`, cfg as unknown as AvenueConfig, rioOx, rioOz);
  }

  // 6. South-West & South-East flanks (art/southside/flank_streets.json)
  const flanks = flankStreets as unknown as Record<string, AvenueConfig>;
  for (const zn of [150, 198, 246, 294, 342]) {
    collectFromConfig(out, `sw-${zn}`, flanks["southwest-street"]!, 0, zn);
    const seKey = zn < 246 ? "southeast-street" : "southeast-lower-street";
    collectFromConfig(out, `se-${zn}`, flanks[seKey]!, 0, zn);
  }

  return out;
}

export const STREET_OBSTACLES: readonly StreetObstacle[] = buildStreetObstacles();

const CELL = 16;
const cellKey = (cx: number, cz: number) => cx * 4096 + cz;

/** Spatial hash for O(1) street furniture queries on mobile. */
export class StreetObstacleIndex {
  private readonly cells = new Map<number, StreetObstacle[]>();

  constructor(obstacles: readonly StreetObstacle[]) {
    for (const o of obstacles) {
      const cx0 = Math.floor((o.x - o.r) / CELL);
      const cx1 = Math.floor((o.x + o.r) / CELL);
      const cz0 = Math.floor((o.z - o.r) / CELL);
      const cz1 = Math.floor((o.z + o.r) / CELL);
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cz = cz0; cz <= cz1; cz++) {
          const k = cellKey(cx, cz);
          let list = this.cells.get(k);
          if (!list) {
            list = [];
            this.cells.set(k, list);
          }
          list.push(o);
        }
      }
    }
  }

  /** Appends nearby obstacles within `radius` metres of (x, z) into `out` (zero-alloc hot path). */
  queryInto(x: number, z: number, radius: number, out: StreetObstacle[]): StreetObstacle[] {
    out.length = 0;
    const cx0 = Math.floor((x - radius) / CELL);
    const cx1 = Math.floor((x + radius) / CELL);
    const cz0 = Math.floor((z - radius) / CELL);
    const cz1 = Math.floor((z + radius) / CELL);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const list = this.cells.get(cellKey(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const o = list[i]!;
          const dx = o.x - x;
          const dz = o.z - z;
          const lim = radius + o.r;
          if (dx * dx + dz * dz <= lim * lim) {
            if (cx0 === cx1 && cz0 === cz1) {
              out.push(o);
            } else if (!out.includes(o)) {
              out.push(o);
            }
          }
        }
      }
    }
    return out;
  }
}

export const DEFAULT_STREET_OBSTACLE_INDEX = new StreetObstacleIndex(STREET_OBSTACLES);

const scratchObstacles: StreetObstacle[] = [];

/** Returns true if a pedestrian body of `bodyRadius` at (x, z) touches any street furniture obstacle. */
export function touchesStreetObstacle(
  x: number,
  z: number,
  bodyRadius = 0.24,
  index: StreetObstacleIndex = DEFAULT_STREET_OBSTACLE_INDEX,
): StreetObstacle | null {
  const list = index.queryInto(x, z, bodyRadius + 1.0, scratchObstacles);
  for (let i = 0; i < list.length; i++) {
    const o = list[i]!;
    const minD = o.r + bodyRadius;
    const dx = x - o.x;
    const dz = z - o.z;
    if (dx * dx + dz * dz < minD * minD) return o;
  }
  return null;
}

/** Pushes a circle of `bodyRadius` clear of any overlapping street furniture obstacles. */
export function resolveStreetObstacleCollision(
  x: number,
  z: number,
  bodyRadius = 0.30,
  index: StreetObstacleIndex = DEFAULT_STREET_OBSTACLE_INDEX,
): { x: number; z: number; collided: boolean } {
  let rx = x;
  let rz = z;
  let collided = false;
  const eps = 0.005;
  const list = index.queryInto(rx, rz, bodyRadius + 1.2, scratchObstacles);
  for (let pass = 0; pass < 2; pass++) {
    let hit = false;
    for (let i = 0; i < list.length; i++) {
      const o = list[i]!;
      const minD = o.r + bodyRadius;
      const dx = rx - o.x;
      const dz = rz - o.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < minD * minD) {
        collided = true;
        hit = true;
        const dist = Math.sqrt(distSq);
        if (dist > 1e-6) {
          const push = minD + eps - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          rx += minD + eps;
        }
      }
    }
    if (!hit) break;
  }
  return { x: rx, z: rz, collided };
}
