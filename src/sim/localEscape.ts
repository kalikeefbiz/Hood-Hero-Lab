// Obstacle-aware nav-graph entry and local escape pathfinder (src/sim).
//
// Finds a real, unobstructed walking route from any physical point (x, z) — including deep inside
// fenced lots, courts, yards, parks, gardens, or around L-shaped walls and interior props — out
// through the real gate/opening onto a connected NavNode without cutting across fences, walls, or
// roadbeds.
import { localWalls } from "../strip/wallIndex";
import {
  distancePointToSegment,
  isPointWalkable,
  localFences,
  resolveWorldCollision,
  segmentIntersectsRect,
  segmentsIntersect,
} from "./derivedNavMap";
import type { NavGraphIndex } from "./pathfinding";
import {
  DEFAULT_STREET_OBSTACLE_INDEX,
  touchesStreetObstacle,
  type StreetObstacleIndex,
} from "./streetObstacles";
import { isPointOnCityRoad } from "./streetSituations";
import type { NavMap, NavNode } from "./types";

export interface EscapePoint {
  x: number;
  z: number;
}

export interface LocalEscapeResult {
  /** Connected destination NavNode on the navigation graph. */
  node: NavNode;
  /**
   * Ordered intermediate waypoints leading out through the real opening and ending at
   * `(node.x, node.z)`. Empty when the walker is already within arrival distance of `node`.
   */
  waypoints: EscapePoint[];
  /** True when local grid BFS was needed (no direct line-of-sight to any valid NavNode). */
  usedLocalSearch: boolean;
}

export interface LocalEscapeOptions {
  navMap: NavMap;
  navIndex: NavGraphIndex;
  obstacleIndex?: StreetObstacleIndex;
  /** Pre-filtered connected candidate nodes near `(x, z)` (if omitted, scans `navMap.nodes`). */
  candidates?: readonly NavNode[];
  /** Optional nodes to avoid as the immediate entry target (e.g., a waypoint that just proved blocked). */
  avoidNodeIds?: ReadonlySet<string>;
  /** Optional filter returning true for nodes that must not be chosen (e.g., Downtown exclusion or stairs). */
  excludeNode?: (n: NavNode) => boolean;
  /** When true (and start is not already on a roadbed), refuses straight/BFS steps across city roads. */
  avoidRoadCrossing?: boolean;
  /** Optional direction preference (e.g., away from a threat) when multiple openings exist. */
  preferToward?: EscapePoint | null;
  /** Wall/fence body clearance in metres (defaults to 0.36 m, matching street walker collision). */
  wallMargin?: number;
}

/** Exact minimum Euclidean distance between two 2D line segments `a->b` and `c->d`. */
export function segmentToSegmentDistance(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): number {
  if (segmentsIntersect(ax, az, bx, bz, cx, cz, dx, dz)) return 0;
  return Math.min(
    distancePointToSegment(ax, az, cx, cz, dx, dz),
    distancePointToSegment(bx, bz, cx, cz, dx, dz),
    distancePointToSegment(cx, cz, ax, az, bx, bz),
    distancePointToSegment(dx, dz, ax, az, bx, bz),
  );
}

/**
 * Exact swept-circle vs AABB test (Minkowski sum of rect + disk of radius `margin`):
 * rejects false positives at the 4 diagonal corners where `segmentIntersectsRect` uses
 * square corners (`sqrt(2) * margin`) while `isPointWalkable`/`resolveWorldCollision` use
 * exact Euclidean circle distance (`margin`).
 */
function segmentHitsRoundedRect(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  w: { id: string; x0: number; x1: number; z0: number; z1: number },
  margin: number,
): boolean {
  // Fast outer AABB reject.
  if (!segmentIntersectsRect(ax, az, bx, bz, w, margin)) return false;
  // Exact cross-slabs: [x0 - m, x1 + m] x [z0, z1] and [x0, x1] x [z0 - m, z1 + m].
  if (
    segmentIntersectsRect(ax, az, bx, bz, { id: w.id, x0: w.x0 - margin, x1: w.x1 + margin, z0: w.z0, z1: w.z1 }, 0) ||
    segmentIntersectsRect(ax, az, bx, bz, { id: w.id, x0: w.x0, x1: w.x1, z0: w.z0 - margin, z1: w.z1 + margin }, 0)
  ) {
    return true;
  }
  // Exact 4 corner disks of radius `margin`.
  return (
    distancePointToSegment(w.x0, w.z0, ax, az, bx, bz) < margin ||
    distancePointToSegment(w.x1, w.z0, ax, az, bx, bz) < margin ||
    distancePointToSegment(w.x1, w.z1, ax, az, bx, bz) < margin ||
    distancePointToSegment(w.x0, w.z1, ax, az, bx, bz) < margin
  );
}

/**
 * True if walking straight from `(ax, az)` to `(bx, bz)` clears every wall AABB and every
 * chain-link fence segment (including fence endpoints/gateposts) by at least `wallMargin` metres.
 */
export function isSegmentClearOfWorld(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  navMap: Pick<NavMap, "obstacles" | "fences">,
  wallMargin = 0.36,
): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  const mx = (ax + bx) * 0.5;
  const mz = (az + bz) * 0.5;
  const reach = len * 0.5 + wallMargin + 0.25;

  const walls = localWalls(navMap.obstacles, mx, mz, reach);
  for (let i = 0; i < walls.length; i++) {
    if (segmentHitsRoundedRect(ax, az, bx, bz, walls[i]!, wallMargin)) return false;
  }

  const fences = localFences(navMap.fences, mx, mz, reach);
  for (let i = 0; i < fences.length; i++) {
    const f = fences[i]!;
    if (segmentToSegmentDistance(ax, az, bx, bz, f.ax, f.az, f.bx, f.bz) < wallMargin) {
      return false;
    }
  }

  return true;
}

/**
 * True if the straight segment `(ax, az) -> (bx, bz)` crosses a city roadbed (sampled along
 * the segment so wide segments cannot skip over a 9.4 m roadway).
 */
export function segmentCrossesCityRoad(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  margin = 0.05,
): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.8) return false;
  const samples = Math.max(3, Math.ceil(len / 2.2));
  for (let i = 1; i < samples; i++) {
    const t = i / samples;
    if (isPointOnCityRoad(ax + (bx - ax) * t, az + (bz - az) * t, margin)) {
      return true;
    }
  }
  return false;
}

/**
 * True if the straight segment `(ax, az) -> (bx, bz)` hits a bulky street-furniture obstacle
 * (radius >= 0.45 m, e.g. a dumpster) that steering cannot simply slip past.
 */
function segmentBlockedByLargeFurniture(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  obstacleIndex: StreetObstacleIndex,
): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.6) return false;
  const steps = Math.max(2, Math.ceil(len / 0.8));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const hit = touchesStreetObstacle(ax + (bx - ax) * t, az + (bz - az) * t, 0.24, obstacleIndex);
    if (hit && hit.r >= 0.45) return true;
  }
  return false;
}

function nodePriorityBonus(n: NavNode): number {
  if (n.kind === "sidewalk") return 0.75;
  if (n.kind === "portal") return 0.65;
  if (n.kind === "crosswalk") return 0.2;
  return 0;
}

/**
 * Finds the best reachable connected NavNode from `(x, z)` along with obstacle-free waypoints
 * leading out through any fenced lot, court, yard, park, garden, or walled corner.
 *
 * Strategy:
 * 1. Fast path: check direct line-of-sight (clearing walls, fences, gateposts, and roads) to
 *    nearby connected NavNodes — O(k), zero grid allocation.
 * 2. Local grid BFS fallback: expands a bounded 8-connected grid around `(x, z)` (1.0 m pass,
 *    then 0.5 m pass for narrow 1.4 m house gates, then 1.5 m wide pass for huge parks) until
 *    a walkable cell sees a connected NavNode, then string-pulls the path through the opening.
 */
export function findLocalEscapeRoute(
  x: number,
  z: number,
  options: LocalEscapeOptions,
): LocalEscapeResult | null {
  const { navMap, navIndex } = options;
  const obstacleIndex = options.obstacleIndex ?? DEFAULT_STREET_OBSTACLE_INDEX;
  const avoidNodeIds = options.avoidNodeIds;
  const excludeNode = options.excludeNode;
  const wallMargin = options.wallMargin ?? 0.35;
  const startOnRoad = isPointOnCityRoad(x, z, 0.12);
  const blockRoads = (options.avoidRoadCrossing ?? true) && !startOnRoad;

  // If `(x, z)` is pressed tightly against a wall/fence (within wallMargin), nudge the search
  // origin slightly away from the wall so rays and BFS cells can leave the corner cleanly.
  const nudged = isPointWalkable(x, z, navMap, wallMargin + 0.01)
    ? { x, z }
    : resolveWorldCollision(x, z, navMap, wallMargin + 0.03);
  const sx = nudged.x;
  const sz = nudged.z;

  // Collect nearby connected NavNodes within 42 m.
  const source = options.candidates ?? navMap.nodes;
  const nearby: NavNode[] = [];
  for (let i = 0; i < source.length; i++) {
    const n = source[i]!;
    if (excludeNode?.(n)) continue;
    const adj = navIndex.adjacency.get(n.id);
    if (!adj || adj.length === 0) continue;
    const d = Math.hypot(n.x - sx, n.z - sz);
    if (d <= 42) nearby.push(n);
  }
  if (nearby.length === 0) return null;
  nearby.sort((a, b) => Math.hypot(a.x - sx, a.z - sz) - Math.hypot(b.x - sx, b.z - sz));

  const prefer = options.preferToward ?? null;
  let prefDirX = 0;
  let prefDirZ = 0;
  if (prefer) {
    const pdx = prefer.x - sx;
    const pdz = prefer.z - sz;
    const plen = Math.hypot(pdx, pdz);
    if (plen > 0.5) {
      prefDirX = pdx / plen;
      prefDirZ = pdz / plen;
    }
  }

  const clearDirect = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    margin: number,
    checkRoads: boolean,
  ): boolean => {
    if (!isSegmentClearOfWorld(ax, az, bx, bz, navMap, margin)) return false;
    if (checkRoads && segmentCrossesCityRoad(ax, az, bx, bz, 0.05)) return false;
    if (segmentBlockedByLargeFurniture(ax, az, bx, bz, obstacleIndex)) return false;
    return true;
  };

  // Stage 1: Direct unobstructed sight to a nearby connected NavNode (fast path).
  const pickDirect = (respectAvoid: boolean, checkRoads: boolean): LocalEscapeResult | null => {
    let best: NavNode | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < nearby.length; i++) {
      const n = nearby[i]!;
      if (respectAvoid && avoidNodeIds?.has(n.id)) continue;
      const d = Math.hypot(n.x - sx, n.z - sz);
      if (d > 26) break;
      if (d > 0.35 && !clearDirect(sx, sz, n.x, n.z, wallMargin, checkRoads)) continue;
      let score = d - nodePriorityBonus(n);
      if (prefer && d > 0.8) {
        const dot = ((n.x - sx) * prefDirX + (n.z - sz) * prefDirZ) / d;
        score -= dot * Math.min(2.2, d * 0.2);
      }
      if (score < bestScore) {
        bestScore = score;
        best = n;
      }
    }
    if (!best) return null;
    const dist = Math.hypot(best.x - x, best.z - z);
    return {
      node: best,
      waypoints: dist > 0.45 ? [{ x: best.x, z: best.z }] : [],
      usedLocalSearch: false,
    };
  };

  const direct = pickDirect(true, blockRoads);
  if (direct) return direct;

  // Stage 2: Bounded local 8-connected grid BFS to route around fences, walls, and interior props.
  const runBfs = (
    step: number,
    halfSpan: number,
    pad: number,
    checkRoads: boolean,
    respectAvoid: boolean,
  ): LocalEscapeResult | null => {
    const halfCols = Math.ceil(halfSpan / step);
    const cols = halfCols * 2 + 1;
    const total = cols * cols;
    const parent = new Int32Array(total).fill(-1);
    const startKey = halfCols * cols + halfCols;
    parent[startKey] = startKey;
    const queue = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;
    queue[qTail++] = startKey;

    const sightMargin = Math.max(0.30, pad - 0.02);
    const sightRange = Math.max(10, step * 12);

    // Pre-filter candidate nodes within reach of this BFS box.
    const localNodes: NavNode[] = [];
    for (let i = 0; i < nearby.length; i++) {
      const n = nearby[i]!;
      if (respectAvoid && avoidNodeIds?.has(n.id)) continue;
      if (Math.abs(n.x - sx) <= halfSpan + sightRange && Math.abs(n.z - sz) <= halfSpan + sightRange) {
        localNodes.push(n);
      }
    }
    if (localNodes.length === 0) return null;

    let hitNode: NavNode | null = null;
    let hitCell = -1;

    const dirs: readonly (readonly [number, number])[] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];

    while (qHead < qTail && !hitNode) {
      const cur = queue[qHead++]!;
      const cc = cur % cols;
      const cr = Math.floor(cur / cols);
      const cx = sx + (cc - halfCols) * step;
      const cz = sz + (cr - halfCols) * step;

      if (cur !== startKey) {
        let bestLocal: NavNode | null = null;
        let bestLocalDist = Infinity;
        for (let i = 0; i < localNodes.length; i++) {
          const n = localNodes[i]!;
          const d = Math.hypot(n.x - cx, n.z - cz);
          if (d > sightRange || d >= bestLocalDist) continue;
          if (!clearDirect(cx, cz, n.x, n.z, sightMargin, checkRoads)) continue;
          bestLocalDist = d;
          bestLocal = n;
        }
        if (bestLocal) {
          hitNode = bestLocal;
          hitCell = cur;
          break;
        }
      }

      for (let d = 0; d < dirs.length; d++) {
        const [dc, dr] = dirs[d]!;
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= cols) continue;
        const nk = nr * cols + nc;
        if (parent[nk] !== -1) continue;
        const nx = sx + (nc - halfCols) * step;
        const nz = sz + (nr - halfCols) * step;
        if (checkRoads && isPointOnCityRoad(nx, nz, 0.14)) continue;
        if (!isPointWalkable(nx, nz, navMap, pad)) continue;
        if (touchesStreetObstacle(nx, nz, 0.24, obstacleIndex)) continue;
        if (!isSegmentClearOfWorld(cx, cz, nx, nz, navMap, sightMargin)) continue;
        parent[nk] = cur;
        queue[qTail++] = nk;
      }
    }

    if (!hitNode || hitCell < 0) return null;

    // Reconstruct raw grid polyline.
    const raw: EscapePoint[] = [];
    let cur = hitCell;
    while (cur !== startKey) {
      const cc = cur % cols;
      const cr = Math.floor(cur / cols);
      raw.push({ x: sx + (cc - halfCols) * step, z: sz + (cr - halfCols) * step });
      cur = parent[cur]!;
    }
    raw.reverse();

    const full: EscapePoint[] = [{ x: sx, z: sz }, ...raw, { x: hitNode.x, z: hitNode.z }];

    // Line-of-sight string-pulling so the walker moves cleanly through openings instead of zigzagging.
    const pullMargin = Math.max(0.32, pad);
    const kept: EscapePoint[] = [full[0]!];
    let idx = 0;
    while (idx < full.length - 1) {
      let far = full.length - 1;
      while (
        far > idx + 1 &&
        !clearDirect(full[idx]!.x, full[idx]!.z, full[far]!.x, full[far]!.z, pullMargin, checkRoads)
      ) {
        far--;
      }
      kept.push(full[far]!);
      idx = far;
    }

    return {
      node: hitNode,
      waypoints: kept.slice(1),
      usedLocalSearch: true,
    };
  };

  // Pass 1: fast 1.0 m grid (covers standard lots, courts, yards, parks up to 56 m across).
  const p1 = runBfs(1.0, 26, 0.36, blockRoads, true);
  if (p1) return p1;

  // Pass 2: fine 0.5 m grid (threads narrow 1.4 m bungalow/Rio yard gates and tight prop aisles).
  const p2 = runBfs(0.5, 16, 0.33, blockRoads, true);
  if (p2) return p2;

  // Pass 3: wide 1.5 m grid for oversized enclosures (e.g., 46 m SE Park from far back corner).
  const p3 = runBfs(1.5, 40, 0.36, blockRoads, true);
  if (p3) return p3;

  // Pass 4: relax avoidNodeIds or road constraint only if strictly trapped otherwise.
  if (avoidNodeIds && avoidNodeIds.size > 0) {
    const relaxedAvoid = pickDirect(false, blockRoads) ?? runBfs(1.0, 26, 0.36, blockRoads, false);
    if (relaxedAvoid) return relaxedAvoid;
  }
  if (blockRoads) {
    const relaxedRoad = pickDirect(false, false) ?? runBfs(1.0, 26, 0.36, false, false);
    if (relaxedRoad) return relaxedRoad;
  }

  return null;
}
