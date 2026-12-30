// Authored navigation graph for the Reservoir, the Southside and the Eastside (Claude). The NPC simulation (src/sim, Gemini)
// walks this graph; the player controller doesn't need it. Built from cityMap.ts so it moves
// when the map moves.
//
// Shape: each street has sidewalk lines; Kirkwood St's west sidewalk (x 6) runs north-south and
// links them, crossing each road at a crosswalk. Every door, porch, NPC spot and gathering spot
// gets an approach edge to the point on its sidewalk straight in front of it. Every edge is
// checked against WALLS and FENCES (inflated by the NPC radius); one that fails is dropped and
// listed in `missingConnections`, never fabricated.
//
// Node ids follow the simulation's convention: door:<locationId | storefront id>,
// home:<res-home-NN>, spot:<characterId>, spot:<gathering id>, sw:<street>:<n>, cw:<name>.
import { WALLS, FENCES, WALK_BOUNDS, DOORS, HOUSES, STOREFRONTS, NPC_SPOTS, GATHERING_SPOTS, type Rect, type Segment } from "./cityMap";
import { EAST_GRID, EAST_AVENUES } from "./eastsideMap";
import { DEV_CONNECTORS } from "./cityGeography";
import { NORTH_BLOCKS, NORTH_CROSSINGS, NORTH_DOORS, NORTH_SPOTS, type NorthBlock } from "./northDoors";
import { SOUTH_NPC_DOORS, SOUTH_NPC_SPOTS } from "./southDoors";
import { STATION_HOUSES } from "./stations";
import { localWalls } from "./wallIndex";

import type { NavMap, NavNode, NavEdge } from "../sim/types";
export type { NavMap, NavNode, NavEdge };

/** NPC body radius the simulation collides with (src/sim NPC_COLLISION_RADIUS). Edges keep this clear. */
export const NAV_CLEARANCE = 0.42;
/** Longest straight sidewalk edge; longer runs get intermediate nodes so NPCs can pass and yield. */
const MAX_RUN = 8;

/** Kirkwood St west sidewalk centre (clears Kirkwood El piers x <= 5.4 and curb at 6.6). */
const KIRKWOOD_X = 6.0;
/** Kirkwood St east sidewalk centre (pavement x 14.0..16.6, curb at 14.0). */
const KIRKWOOD_EAST_X = 15.3;

/** Baylor Ave east and west sidewalk centres (road x -63.8..-54.4, sidewalks 3.2 m each side). */
const BAYLOR_EAST_X = -52.8;
const BAYLOR_WEST_X = -65.4;

interface Line { id: string; street: string; axis: "x" | "z"; at: number; from: number; to: number; width?: number }
/** Southside streets: [line id, street name, zn (north edge of the road)]. */
const SOUTH: [string, string, number][] = [
  ["mercy", "Mercy St", 150], ["nolove", "No Love Lane", 198], ["backstreet", "Back Street Blvd", 246],
  ["hardtimes", "Hard Times Rd", 294], ["lastchance", "Last Chance Ave", 342],
];
/** Sidewalk centre lines centered on their drawn 3.2 m / 2.6 m pavement strips away from curbs. */
const LINES: Line[] = [
  // Lil Bit Lane (road z 3.2..12.6, sidewalks 0.0..3.2 and 12.6..15.8; Downtown trees/benches reach z 1.25).
  { id: "lilbit-n", street: "Lil Bit Lane", axis: "x", at: 2.05, from: BAYLOR_EAST_X, to: KIRKWOOD_X, width: 1.9 },
  { id: "lilbit-s", street: "Lil Bit Lane", axis: "x", at: 14.1, from: BAYLOR_EAST_X, to: KIRKWOOD_EAST_X, width: 2.2 },
  { id: "lilbit-west-end", street: "Lil Bit Lane", axis: "z", at: -50.2, from: 2.05, to: 14.1, width: 1.9 },
  { id: "lilbit-se", street: "Lil Bit Lane", axis: "x", at: 14.1, from: KIRKWOOD_EAST_X, to: 22.0, width: 2.2 },
  // Blocc Boy Blvd (road z 48.0..57.4, sidewalks 44.8..48.0 and 57.4..60.6).
  { id: "blocc-n", street: "Blocc Boy Blvd", axis: "x", at: 46.75, from: BAYLOR_EAST_X, to: KIRKWOOD_X, width: 2.1 },
  { id: "blocc-s", street: "Blocc Boy Blvd", axis: "x", at: 58.9, from: BAYLOR_EAST_X, to: KIRKWOOD_X, width: 2.4 },
  { id: "blocc-se", street: "Blocc Boy Blvd", axis: "x", at: 58.9, from: KIRKWOOD_EAST_X, to: 22.0, width: 2.4 },
  // No Refund Road (road z 92.0..101.4, north wall ends at 89.9, south bungalow fence at 103.1).
  { id: "norefund-n", street: "No Refund Road", axis: "x", at: 90.8, from: BAYLOR_EAST_X, to: KIRKWOOD_X, width: 1.9 },
  { id: "norefund-s", street: "No Refund Road", axis: "x", at: 102.3, from: BAYLOR_EAST_X, to: KIRKWOOD_X, width: 1.5 },
  { id: "norefund-se", street: "No Refund Road", axis: "x", at: 102.3, from: KIRKWOOD_EAST_X, to: 22.0, width: 1.8 },
  // Big Mouth Blvd (road z -40.6..-31.2, sidewalks -43.8..-40.6 and -31.2..-28.0).
  { id: "bigmouth-n", street: "Big Mouth Blvd", axis: "x", at: -42.2, from: -60.2, to: KIRKWOOD_X, width: 2.4 },
  { id: "bigmouth-s", street: "Big Mouth Blvd", axis: "x", at: -29.6, from: BAYLOR_EAST_X, to: KIRKWOOD_X, width: 2.4 },
  { id: "bigmouth-se", street: "Big Mouth Blvd", axis: "x", at: -29.6, from: KIRKWOOD_EAST_X, to: 22.0, width: 2.4 },
  // Dirty Money Dr (road z -92.0..-82.6, sidewalks -95.2..-92.0 and -82.6..-79.4).
  { id: "dirty-n", street: "Dirty Money Dr", axis: "x", at: -93.4, from: -60.0, to: KIRKWOOD_X, width: 2.2 },
  { id: "dirty-s", street: "Dirty Money Dr", axis: "x", at: -81.0, from: -60.0, to: KIRKWOOD_X, width: 2.4 },
  // Baylor Avenue east and west sidewalks across the Reservoir (joins South-West via PASSERSBY_LINES).
  { id: "baylor-e-bigmouth-lilbit", street: "Baylor Avenue", axis: "z", at: BAYLOR_EAST_X, from: -29.6, to: 2.05, width: 2.4 },
  { id: "baylor-e-lilbit-blocc", street: "Baylor Avenue", axis: "z", at: BAYLOR_EAST_X, from: 14.1, to: 46.75, width: 2.4 },
  { id: "baylor-e-blocc-norefund", street: "Baylor Avenue", axis: "z", at: BAYLOR_EAST_X, from: 58.9, to: 90.8, width: 2.4 },
  { id: "baylor-w-bigmouth-lilbit", street: "Baylor Avenue", axis: "z", at: BAYLOR_WEST_X, from: -26.0, to: 2.05, width: 2.4 },
  { id: "baylor-w-lilbit-blocc", street: "Baylor Avenue", axis: "z", at: BAYLOR_WEST_X, from: 14.1, to: 46.75, width: 2.4 },
  { id: "baylor-w-blocc-norefund", street: "Baylor Avenue", axis: "z", at: BAYLOR_WEST_X, from: 58.9, to: 90.8, width: 2.4 },
  // Kirkwood St west sidewalk (x 6.0 clears El piers on west & curb at 6.6 on east -> 1.1 m clear lane).
  { id: "kirk-dirty-bigmouth", street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: -81.0, to: -42.2, width: 1.1 },
  { id: "kirk-bigmouth-lilbit", street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: -29.6, to: 2.05, width: 1.1 },
  { id: "kirk-lilbit-blocc", street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: 14.1, to: 46.75, width: 1.1 },
  { id: "kirk-blocc-norefund", street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: 58.9, to: 90.8, width: 1.1 },
  // Kirkwood St west sidewalk south of No Refund Road, down to the Southside.
  { id: "kirk-norefund-mercy", street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: 102.3, to: 148.4, width: 1.1 },
  // Southside (src/strip/southsideMap.ts): sidewalks on both sides of each street, and both sides of Kirkwood St
  // (north of Mercy, Kirkwood El piers occupy x 15.2..16.1, so Kirkwood east starts at Mercy St).
  ...SOUTH.flatMap(([id, street, zn]): Line[] => [
    { id: `${id}-n`, street, axis: "x", at: zn - 1.6, from: KIRKWOOD_X, to: 174, width: 2.5 },
    { id: `${id}-s`, street, axis: "x", at: zn + 11.0, from: KIRKWOOD_X, to: 174, width: 2.5 },
  ]),
  ...SOUTH.slice(0, -1).flatMap(([id, , zn], i): Line[] => [
    { id: `kirk-${id}`, street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: zn + 11.0, to: SOUTH[i + 1][2] - 1.6, width: 1.1 },
    { id: `kirk-e-${id}`, street: "Kirkwood St", axis: "z", at: KIRKWOOD_EAST_X, from: zn + 11.0, to: SOUTH[i + 1][2] - 1.6, width: 2.0 },
  ]),
];
// Keep the three existing through-sidewalk routes and their stable node IDs across Downtown.
// The walkable pavement extends to all five Rio streets, with both sidewalks on every Eastside avenue.
const EAST = [...EAST_GRID].sort((a, b) => a.zn - b.zn).map((g) => {
  const connected = DEV_CONNECTORS.some((c) => c.east === g.street);
  const res = connected ? LINES.find((l) => l.axis === "x" && l.to === KIRKWOOD_X && l.at > g.zn - 3.2 && l.at < g.zn) : undefined;
  return { ...g, id: g.street.toLowerCase().replace(/[^a-z]+/g, "-"), n: res ? res.at : g.zn - 1.6, nFrom: res ? KIRKWOOD_X : g.x0 + 4, s: g.zn + 11.0 };
});
LINES.push(
  ...EAST.flatMap((g): Line[] => [
    { id: `east-${g.id}-n`, street: g.street, axis: "x", at: g.n, from: g.nFrom, to: g.x1 - 4, width: 2.5 },
    { id: `east-${g.id}-s`, street: g.street, axis: "x", at: g.s, from: g.x0 + 4, to: g.x1 - 4, width: 2.5 },
  ]),
  ...EAST_AVENUES.flatMap((a) => {
    const slug = a.street.toLowerCase().replace(/[^a-z]+/g, "-");
    return EAST.slice(0, -1).flatMap((g, i): Line[] => [
      { id: `east-${slug}-${g.id}`, street: a.street, axis: "z", at: a.x0 - 1.6, from: g.s, to: EAST[i + 1].n, width: 2.0 },
      { id: `east-${slug}-e-${g.id}`, street: a.street, axis: "z", at: a.x1 + 1.6, from: g.s, to: EAST[i + 1].n, width: 2.0 },
    ]);
  }),
);
/** Real painted corner road crossings: [id, ax, az, bx, bz]. No unpainted mid-block crossings. */
const CROSSWALKS: [string, number, number, number, number][] = [
  // Kirkwood St north-south crossings (west side, and east side where sidewalk exists on both sides)
  ["kirk-dirty", KIRKWOOD_X, -93.4, KIRKWOOD_X, -81.0],
  ["kirk-bigmouth", KIRKWOOD_X, -42.2, KIRKWOOD_X, -29.6],
  ["kirk-lilbit", KIRKWOOD_X, 2.05, KIRKWOOD_X, 14.1],
  ["kirk-blocc", KIRKWOOD_X, 46.75, KIRKWOOD_X, 58.9],
  ["kirk-norefund", KIRKWOOD_X, 90.8, KIRKWOOD_X, 102.3],
  // Kirkwood St east-west crossings at painted Reservoir intersections
  ["bigmouth-kirkwood-east", KIRKWOOD_X, -29.6, KIRKWOOD_EAST_X, -29.6],
  ["lilbit-kirkwood-east", KIRKWOOD_X, 14.1, KIRKWOOD_EAST_X, 14.1],
  ["blocc-kirkwood-east", KIRKWOOD_X, 58.9, KIRKWOOD_EAST_X, 58.9],
  ["norefund-kirkwood-east", KIRKWOOD_X, 102.3, KIRKWOOD_EAST_X, 102.3],
  // Baylor Ave corner crossings (both north-south across Reservoir streets and east-west across Baylor)
  ["baylor-e-lilbit", BAYLOR_EAST_X, 2.05, BAYLOR_EAST_X, 14.1],
  ["baylor-e-blocc", BAYLOR_EAST_X, 46.75, BAYLOR_EAST_X, 58.9],
  ["baylor-e-norefund", BAYLOR_EAST_X, 90.8, BAYLOR_EAST_X, 102.3],
  ["baylor-w-lilbit", BAYLOR_WEST_X, 2.05, BAYLOR_WEST_X, 14.1],
  ["baylor-w-blocc", BAYLOR_WEST_X, 46.75, BAYLOR_WEST_X, 58.9],
  ["baylor-w-norefund", BAYLOR_WEST_X, 90.8, BAYLOR_WEST_X, 102.3],
  ["baylor-lilbit-n", BAYLOR_WEST_X, 2.05, BAYLOR_EAST_X, 2.05],
  ["baylor-lilbit-s", BAYLOR_WEST_X, 14.1, BAYLOR_EAST_X, 14.1],
  ["baylor-blocc-n", BAYLOR_WEST_X, 46.75, BAYLOR_EAST_X, 46.75],
  ["baylor-blocc-s", BAYLOR_WEST_X, 58.9, BAYLOR_EAST_X, 58.9],
  ["baylor-norefund-n", BAYLOR_WEST_X, 90.8, BAYLOR_EAST_X, 90.8],
  ["baylor-norefund-s", BAYLOR_WEST_X, 102.3, BAYLOR_EAST_X, 102.3],
  // Southside Kirkwood St corner crossings (west & east sides of Kirkwood; no mid-block x=90 jaywalking)
  ...SOUTH.flatMap(([id, , zn]): [string, number, number, number, number][] => [
    [`kirk-${id}`, KIRKWOOD_X, zn - 1.6, KIRKWOOD_X, zn + 11.0],
    [`kirk-e-${id}`, KIRKWOOD_EAST_X, zn - 1.6, KIRKWOOD_EAST_X, zn + 11.0],
  ]),
  // Eastside (Rio Gabriel): both west and east corner crossings on every avenue
  ...EAST_AVENUES.flatMap((a) => {
    const slug = a.street.toLowerCase().replace(/[^a-z]+/g, "-");
    return EAST.flatMap((g): [string, number, number, number, number][] => [
      [`east-${g.id}-${slug}`, a.x0 - 1.6, g.n, a.x0 - 1.6, g.s],
      [`east-${g.id}-${slug}-e`, a.x1 + 1.6, g.n, a.x1 + 1.6, g.s],
    ]);
  }),
];

/**
 * Sidewalks used across South-West and South-East (src/strip/southFlanksMap.ts), with both sides of
 * Baylor Ave and the Eastside avenues that link their streets.
 */
const FLANK_AVENUES = [BAYLOR_WEST_X, BAYLOR_EAST_X, 194.7, 204.7, 255.7, 265.7, 288.7, 298.7];
const PASSERSBY_LINES: Line[] = [
  { id: "baylor-e-norefund-mercy", street: "Baylor Avenue", axis: "z", at: BAYLOR_EAST_X, from: 102.3, to: 148.4, width: 2.4 },
  { id: "baylor-w-norefund-mercy", street: "Baylor Avenue", axis: "z", at: BAYLOR_WEST_X, from: 102.3, to: 148.4, width: 2.4 },
  ...SOUTH.flatMap(([id, street, zn]): Line[] => [
    { id: `${id}-wn`, street, axis: "x", at: zn - 1.6, from: -78, to: KIRKWOOD_X, width: 2.6 },
    { id: `${id}-ws`, street, axis: "x", at: zn + 11.0, from: -78, to: KIRKWOOD_X, width: 2.6 },
    { id: `${id}-en`, street, axis: "x", at: zn - 1.6, from: 174, to: 302, width: 2.6 },
    { id: `${id}-es`, street, axis: "x", at: zn + 11.0, from: 174, to: 302, width: 2.6 },
  ]),
  ...FLANK_AVENUES.flatMap((at) => SOUTH.slice(0, -1).map(([id, , zn], i): Line => (
    { id: `flank-${at}-${id}`, street: "", axis: "z", at, from: zn + 11.0, to: SOUTH[i + 1][2] - 1.6, width: 2.1 }))),
];
const PASSERSBY_CROSSWALKS = FLANK_AVENUES.flatMap((at) => SOUTH.map(([id, , zn]): [string, number, number, number, number] =>
  [`flank-${at}-${id}`, at, zn - 1.6, at, zn + 11.0]));

// ------------------------------------------------------------------ geometry checks
function segHitsRect(ax: number, az: number, bx: number, bz: number, w: Rect, pad: number) {
  const x0 = w.x0 - pad, x1 = w.x1 + pad, z0 = w.z0 - pad, z1 = w.z1 + pad;
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, d, lo, hi] of [[ax, dx, x0, x1], [az, dz, z0, z1]] as const) {
    if (Math.abs(d) < 1e-9) { if (p <= lo || p >= hi) return false; continue; }
    let ta = (lo - p) / d, tb = (hi - p) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 >= t1) return false;
  }
  return true;
}
function segSegDist(ax: number, az: number, bx: number, bz: number, s: Segment) {
  const cross = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const d1 = cross(ax, az, bx, bz, s.ax, s.az), d2 = cross(ax, az, bx, bz, s.bx, s.bz);
  const d3 = cross(s.ax, s.az, s.bx, s.bz, ax, az), d4 = cross(s.ax, s.az, s.bx, s.bz, bx, bz);
  if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return 0;
  const pd = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => {
    const vx = rx - qx, vz = rz - qz, l = vx * vx + vz * vz || 1;
    const t = Math.max(0, Math.min(1, ((px - qx) * vx + (pz - qz) * vz) / l));
    return Math.hypot(px - (qx + vx * t), pz - (qz + vz * t));
  };
  return Math.min(pd(ax, az, s.ax, s.az, s.bx, s.bz), pd(bx, bz, s.ax, s.az, s.bx, s.bz), pd(s.ax, s.az, ax, az, bx, bz), pd(s.bx, s.bz, ax, az, bx, bz));
}
/** True if a body of radius `pad` walking a→b would touch a building or fence. */
export function edgeBlocked(ax: number, az: number, bx: number, bz: number, pad = NAV_CLEARANCE) {
  // Endpoints themselves may sit close to a wall (a porch); test the walked segment with a
  // slightly smaller pad at the ends by shrinking the segment 0.15 m each side.
  const len = Math.hypot(bx - ax, bz - az);
  const k = len > 0.4 ? 0.15 / len : 0;
  const sx = ax + (bx - ax) * k, sz = az + (bz - az) * k, ex = bx - (bx - ax) * k, ez = bz - (bz - az) * k;
  const mx = (sx + ex) * 0.5, mz = (sz + ez) * 0.5, half = Math.hypot(ex - sx, ez - sz) * 0.5 + pad + 0.2;
  return localWalls(WALLS, mx, mz, half).some((w) => segHitsRect(sx, sz, ex, ez, w, pad))
    || FENCES.some((f) => segSegDist(sx, sz, ex, ez, f) < pad);
}

function pointBlocked(x: number, z: number, pad = NAV_CLEARANCE) {
  for (const w of localWalls(WALLS, x, z, pad + 0.5)) {
    const cx = Math.max(w.x0, Math.min(x, w.x1)), cz = Math.max(w.z0, Math.min(z, w.z1));
    if (Math.hypot(x - cx, z - cz) < pad) return true;
  }
  for (const f of FENCES) {
    if (segSegDist(x, z, x, z, f) < pad) return true;
  }
  return false;
}

/** Full-segment clearance check (no 0.15 m endpoint shrink) matching segmentBlockedByWorld. */
function strictEdgeBlocked(ax: number, az: number, bx: number, bz: number, pad = NAV_CLEARANCE) {
  const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5, half = Math.hypot(bx - ax, bz - az) * 0.5 + pad + 0.2;
  return localWalls(WALLS, mx, mz, half).some((w) => segHitsRect(ax, az, bx, bz, w, pad))
    || FENCES.some((f) => segSegDist(ax, az, bx, bz, f) < pad);
}

// ------------------------------------------------------------------ build
export function buildReservoirNavMap(
  moreLines: readonly Line[] = [],
  moreCrosswalks: typeof CROSSWALKS = [],
  includeDowntownPlaces = false,
): NavMap {
  const lines = [...LINES, ...moreLines], crosswalks = [...CROSSWALKS, ...moreCrosswalks];
  const nodes: NavNode[] = [];
  const edges: NavEdge[] = [];
  const byId = new Map<string, NavNode>();
  const missing: string[] = [];
  const add = (n: NavNode) => { if (!byId.has(n.id)) { byId.set(n.id, n); nodes.push(n); } return byId.get(n.id)!; };
  const link = (a: NavNode, b: NavNode, kind: NavEdge["kind"], width: number) => {
    if (a.id === b.id) return;
    if (edgeBlocked(a.x, a.z, b.x, b.z)) { missing.push(`Blocked ${kind} edge dropped: ${a.id} -> ${b.id}`); return; }
    edges.push({ from: a.id, to: b.id, kind, cost: Math.hypot(b.x - a.x, b.z - a.z) * (kind === "crosswalk" ? 1.15 : 1), width, bidirectional: true });
  };

  // Destinations, and the sidewalk point in front of each.
  type Dest = { node: NavNode; line: Line };
  const dests: Dest[] = [];
  const lineFor = (x: number, z: number) => {
    let best: Line | null = null, bestD = 9;
    for (const l of lines) {
      const along = l.axis === "x" ? x : z, across = l.axis === "x" ? z : x;
      if (along < l.from - 0.5 || along > l.to + 0.5) continue;
      const d = Math.abs(across - l.at);
      if (d < bestD) { bestD = d; best = l; }
    }
    return best;
  };
  const dest = (n: NavNode) => {
    const node = add(n);
    const line = lineFor(n.x, n.z);
    if (!line) { missing.push(`No sidewalk within 9 m of ${n.id}`); return; }
    dests.push({ node, line });
  };
  for (const d of DOORS) dest({ id: `door:${d.locationId}`, kind: "door", x: d.x, z: d.z, locationId: d.locationId, facing: d.facing, radius: d.radius });
  for (const s of STOREFRONTS) dest({ id: `door:${s.id}`, kind: "door", x: s.x, z: s.z, locationId: s.locationId, facing: s.facing, radius: s.radius });
  for (const h of HOUSES) dest({ id: `home:${h.id}`, kind: "porch", x: h.x, z: h.z, street: h.street, locationId: h.locationId, homeId: h.id, facing: h.facing, radius: h.radius });
  for (const s of NPC_SPOTS) {
    const n: NavNode = { id: `spot:${s.characterId}`, kind: "spot", x: s.x, z: s.z, locationId: s.locationId, facing: s.rotY, radius: 1.5 };
    // Spots inside a shop are reached through its door, not from the sidewalk.
    if (s.path) add(n); else dest(n);
  }
  for (const g of GATHERING_SPOTS) {
    const n: NavNode = { id: `spot:${g.id}`, kind: "spot", x: g.x, z: g.z, street: g.street, locationId: g.locationId, homeId: g.propertyId ?? null, radius: g.radius, capacity: g.capacity };
    // Spots off the sidewalk (inside the court fence, a side yard) are reached from `via` instead.
    if (g.via) add(n); else dest(n);
  }

  // Southside, South-West, South-East doors and hangouts, and Rio Gabriel's hangouts (southDoors.ts). Street people
  // only, like Downtown's. Each joins the sidewalk straight in front of it, or of the gate it is behind.
  const southPlaces: (NavNode & { via: [number, number] | null })[] = includeDowntownPlaces ? [
    ...SOUTH_NPC_DOORS.map((d) => ({ id: `sdoor:${d.id}`, kind: "door" as const, x: d.x, z: d.z, street: d.street, facing: d.facing, radius: 1.2, via: d.via })),
    ...SOUTH_NPC_SPOTS.map((s) => ({ id: `sspot:${s.id}`, kind: "spot" as const, x: s.x, z: s.z, street: s.street, radius: s.radius, capacity: s.capacity, via: s.via })),
    ...STATION_HOUSES.filter((s) => s.hood !== "downtown").map((s) => ({ id: `station:${s.id}`, kind: "door" as const, x: s.front[0], z: s.front[1], street: s.street, facing: s.facing, radius: 1.2, via: null })),
  ] : [];
  const gateId = ([x, z]: [number, number]) => `gate:${x},${z}`;
  for (const { via, ...n } of southPlaces) {
    if (!via) { dest(n); continue; }
    add(n);
    if (!byId.has(gateId(via))) dest({ id: gateId(via), kind: "portal", x: via[0], z: via[1], street: n.street, radius: 0.5 });
  }

  // Sidewalk lines: endpoints + each destination's foot point + crosswalk ends + perpendicular junctions + subdivisions.
  const lineNodes = new Map<string, NavNode[]>();
  for (const l of lines) {
    const stops = new Set<number>([l.from, l.to]);
    for (const d of dests) {
      const along = l.axis === "x" ? d.node.x : d.node.z;
      const across = l.axis === "x" ? d.node.z : d.node.x;
      if (d.line === l || (along >= l.from && along <= l.to && Math.abs(across - l.at) < 2.5)) {
        stops.add(Math.min(l.to, Math.max(l.from, along)));
      }
    }
    for (const other of lines) {
      if (other.axis === l.axis) continue;
      if (other.at >= l.from - 0.01 && other.at <= l.to + 0.01 && l.at >= other.from - 0.01 && l.at <= other.to + 0.01) {
        stops.add(Math.min(l.to, Math.max(l.from, other.at)));
      }
    }
    for (const [, ax, az, bx, bz] of crosswalks) for (const [px, pz] of [[ax, az], [bx, bz]]) {
      const along = l.axis === "x" ? px : pz, across = l.axis === "x" ? pz : px;
      if (Math.abs(across - l.at) < 0.01 && along >= l.from - 0.01 && along <= l.to + 0.01) stops.add(along);
    }
    const sorted = [...stops].sort((a, b) => a - b);
    const full: number[] = [];
    for (let i = 0; i < sorted.length; i++) {
      if (i > 0) {
        const gap = sorted[i] - sorted[i - 1];
        const n = Math.ceil(gap / MAX_RUN);
        for (let k = 1; k < n; k++) full.push(sorted[i - 1] + (gap * k) / n);
      }
      full.push(sorted[i]);
    }
    const ns = full
      .filter((v, i) => i === 0 || v - full[i - 1] > 0.05)
      .map((v) => {
        const x = l.axis === "x" ? v : l.at, z = l.axis === "x" ? l.at : v;
        // Shared corners (where lines meet) reuse one node.
        const key = `${x.toFixed(2)},${z.toFixed(2)}`;
        const existing = nodes.find((n) => n.kind === "sidewalk" && `${n.x.toFixed(2)},${n.z.toFixed(2)}` === key);
        return existing ?? add({ id: `sw:${l.id}:${key}`, kind: "sidewalk", x, z, street: l.street });
      });
    const edgeWidth = l.width ?? 2.2;
    for (let i = 1; i < ns.length; i++) link(ns[i - 1], ns[i], "sidewalk", edgeWidth);
    lineNodes.set(l.id, ns);
  }
  const sidewalkAt = (x: number, z: number) =>
    nodes.find((n) => n.kind === "sidewalk" && Math.abs(n.x - x) < 0.02 && Math.abs(n.z - z) < 0.02);

  // Approaches: destination -> its foot point on the sidewalk.
  for (const d of dests) {
    const l = d.line;
    const along = Math.min(l.to, Math.max(l.from, l.axis === "x" ? d.node.x : d.node.z));
    const foot = l.axis === "x" ? sidewalkAt(along, l.at) : sidewalkAt(l.at, along);
    if (foot) link(d.node, foot, "approach", 1.4);
    else missing.push(`No sidewalk node in front of ${d.node.id}`);
  }
  // Off-sidewalk spots: from the node they're reached through (court gate, porch).
  for (const g of GATHERING_SPOTS) {
    if (!g.via) continue;
    const from = byId.get(g.via), spot = byId.get(`spot:${g.id}`)!;
    if (from) link(from, spot, "approach", 2.4);
    else missing.push(`No node ${g.via} to reach spot:${g.id}`);
  }

  for (const { via, id } of southPlaces) if (via) link(byId.get(gateId(via))!, byId.get(id)!, "approach", 1.4);

  // Inside a shop: door, the way round to the counter, and the spot behind it. A dead end, so nobody cuts through.
  for (const s of NPC_SPOTS) {
    if (!s.path) continue;
    let from = byId.get(`door:${s.locationId}`)!;
    s.path.forEach(([x, z], i) => {
      const last = i === s.path!.length - 1;
      const to = last ? byId.get(`spot:${s.characterId}`)! : add({ id: `in:${s.locationId}:${i}`, kind: "portal", x, z, locationId: s.locationId, radius: 0.5 });
      link(from, to, "approach", 0.9);
      from = to;
    });
  }

  // Crosswalks.
  for (const [id, ax, az, bx, bz] of crosswalks) {
    const a = sidewalkAt(ax, az), b = sidewalkAt(bx, bz);
    if (!a || !b) { missing.push(`Crosswalk ${id} has no sidewalk at one end`); continue; }
    const mid = add({ id: `cw:${id}`, kind: "crosswalk", x: (ax + bx) / 2, z: (az + bz) / 2 });
    link(a, mid, "crosswalk", 2.6);
    link(mid, b, "crosswalk", 2.6);
  }

  // ------------------------------------------------------------------ The Nawf & Downtown (G6 Stage 2)
  // Built directly from src/strip/northDoors.ts (blocks, painted crossings, doors, spots) — no hand-moved copies.
  const NORTH_INSET = 1.45;
  const INSET_CANDIDATES = [1.45, 1.35, 1.6, 1.25, 1.8, 3.4, 3.6, 2.1, 2.5, 3.1, 1.05, 3.9, 4.2];
  const blockStreetName = (b: NorthBlock): string => {
    if (b.id.startsWith("downtown")) {
      if (b.z1 <= -88) return "Pier Street";
      if (b.z1 <= -38) return "Exchange Row";
      if (b.z1 <= 8) return "Civic Plaza";
      if (b.z1 <= 52) return "Downtown Midtown";
      return "Downtown South";
    }
    if (b.z1 <= -344) return "North End";
    if (b.z1 <= -300) return "Nawf Ave";
    if (b.z1 <= -252) return "Nawf Projects";
    if (b.z1 <= -210) return "Upper Nawf";
    if (b.z1 <= -162) return "Freeman Blvd";
    return "Lower Nawf";
  };

  const swKey = (x: number, z: number) => `${x.toFixed(2)},${z.toFixed(2)}`;
  const swByKey = new Map<string, NavNode>();
  for (const n of nodes) if (n.kind === "sidewalk") swByKey.set(swKey(n.x, n.z), n);
  const addNorthSw = (prefix: string, x: number, z: number, street: string): NavNode => {
    const k = swKey(x, z);
    const existing = swByKey.get(k);
    if (existing) return existing;
    const node = add({ id: `sw:${prefix}:${k}`, kind: "sidewalk", x, z, street });
    swByKey.set(k, node);
    return node;
  };
  const safeLink = (a: NavNode, b: NavNode, kind: NavEdge["kind"], width: number): boolean => {
    if (a.id === b.id) return true;
    if (edgeBlocked(a.x, a.z, b.x, b.z)) return false;
    edges.push({ from: a.id, to: b.id, kind, cost: Math.hypot(b.x - a.x, b.z - a.z) * (kind === "crosswalk" ? 1.15 : 1), width, bidirectional: true });
    return true;
  };

  // Track every sidewalk node created per block for crossings and door approaches.
  const blockSwNodes = new Map<string, NavNode[]>();
  const blockCorners = new Map<string, { nw: NavNode; ne: NavNode; sw: NavNode; se: NavNode }>();
  const pushBlockSw = (blockId: string, node: NavNode) => {
    let arr = blockSwNodes.get(blockId);
    if (!arr) { arr = []; blockSwNodes.set(blockId, arr); }
    if (!arr.includes(node)) arr.push(node);
  };

  /** Connect two points along a block edge, subdividing at MAX_RUN and nudging laterally around curb furniture if needed. */
  const buildBlockSide = (
    b: NorthBlock,
    side: "n" | "s" | "w" | "e",
    startCorner: NavNode,
    endCorner: NavNode,
    street: string,
  ) => {
    const isH = side === "n" || side === "s";
    const fromA = isH ? b.x0 + NORTH_INSET : b.z0 + NORTH_INSET;
    const toA = isH ? b.x1 - NORTH_INSET : b.z1 - NORTH_INSET;
    const coordFor = (along: number, ins: number): [number, number] => {
      if (side === "n") return [along, b.z0 + ins];
      if (side === "s") return [along, b.z1 - ins];
      if (side === "w") return [b.x0 + ins, along];
      return [b.x1 - ins, along];
    };

    // Subdivide along-axis cleanly at MAX_RUN.
    const count = Math.max(1, Math.ceil((toA - fromA) / MAX_RUN));
    const stops: number[] = [];
    for (let i = 0; i <= count; i++) stops.push(fromA + ((toA - fromA) * i) / count);

    // 1. Fast path: try a single straight inset across the entire side (succeeds on 281/288 sides).
    for (const ins of INSET_CANDIDATES) {
      const [sx, sz] = coordFor(fromA, ins);
      const [ex, ez] = coordFor(toA, ins);
      if (edgeBlocked(sx, sz, ex, ez)) continue;
      if (Math.abs(ins - NORTH_INSET) > 0.01) {
        if (edgeBlocked(startCorner.x, startCorner.z, sx, sz) || edgeBlocked(endCorner.x, endCorner.z, ex, ez)) continue;
      }
      let allClear = true;
      for (const a of stops) {
        const [px, pz] = coordFor(a, ins);
        if (pointBlocked(px, pz)) { allClear = false; break; }
      }
      if (!allClear) continue;
      const chain: NavNode[] = [startCorner];
      for (let i = 0; i < stops.length; i++) {
        const [px, pz] = coordFor(stops[i], ins);
        const node = addNorthSw(`${b.id}-${side}`, px, pz, street);
        pushBlockSw(b.id, node);
        if (chain[chain.length - 1]!.id !== node.id) chain.push(node);
      }
      if (chain[chain.length - 1]!.id !== endCorner.id) chain.push(endCorner);
      for (let i = 1; i < chain.length; i++) link(chain[i - 1]!, chain[i]!, "sidewalk", 2.3);
      return;
    }

    // 2. Fallback for sides with staggered curb furniture (trees + bins + lamps): pick a clear inset per span.
    let prev = startCorner;
    for (let i = 1; i < stops.length; i++) {
      const a0 = stops[i - 1]!, a1 = stops[i]!;
      const isLast = i === stops.length - 1;
      let bridged = false;
      for (const ins of INSET_CANDIDATES) {
        const [x0, z0] = coordFor(a0, ins);
        const [x1, z1] = coordFor(a1, ins);
        if (pointBlocked(x0, z0) || pointBlocked(x1, z1)) continue;
        if (edgeBlocked(x0, z0, x1, z1)) continue;
        if (edgeBlocked(prev.x, prev.z, x0, z0)) continue;
        if (isLast && edgeBlocked(x1, z1, endCorner.x, endCorner.z)) continue;
        const n0 = addNorthSw(`${b.id}-${side}`, x0, z0, street);
        const n1 = isLast && Math.abs(ins - NORTH_INSET) < 0.01 ? endCorner : addNorthSw(`${b.id}-${side}`, x1, z1, street);
        pushBlockSw(b.id, n0);
        pushBlockSw(b.id, n1);
        if (prev.id !== n0.id) link(prev, n0, "sidewalk", 2.1);
        link(n0, n1, "sidewalk", 2.1);
        if (isLast && n1.id !== endCorner.id) link(n1, endCorner, "sidewalk", 2.1);
        prev = isLast ? endCorner : n1;
        bridged = true;
        break;
      }
      if (!bridged && isLast && !edgeBlocked(prev.x, prev.z, endCorner.x, endCorner.z)) {
        link(prev, endCorner, "sidewalk", 2.0);
        prev = endCorner;
      }
    }
  };

  for (const b of NORTH_BLOCKS) {
    const street = blockStreetName(b);
    const nw = addNorthSw(b.id, b.x0 + NORTH_INSET, b.z0 + NORTH_INSET, street);
    const ne = addNorthSw(b.id, b.x1 - NORTH_INSET, b.z0 + NORTH_INSET, street);
    const sw = addNorthSw(b.id, b.x0 + NORTH_INSET, b.z1 - NORTH_INSET, street);
    const se = addNorthSw(b.id, b.x1 - NORTH_INSET, b.z1 - NORTH_INSET, street);
    for (const c of [nw, ne, sw, se]) pushBlockSw(b.id, c);
    blockCorners.set(b.id, { nw, ne, sw, se });
    buildBlockSide(b, "n", nw, ne, street);
    buildBlockSide(b, "s", sw, se, street);
    buildBlockSide(b, "w", nw, sw, street);
    buildBlockSide(b, "e", ne, se, street);
  }

  // Painted crosswalks between Nawf / Downtown blocks (all 240 crossings from northDoors.ts).
  const nearestCornerForCrossing = (px: number, pz: number): NavNode | null => {
    let best: NavNode | null = null, bestD = 3.2;
    for (const b of NORTH_BLOCKS) {
      if (px < b.x0 - 0.5 || px > b.x1 + 0.5 || pz < b.z0 - 0.5 || pz > b.z1 + 0.5) continue;
      const c = blockCorners.get(b.id);
      if (!c) continue;
      for (const n of [c.nw, c.ne, c.sw, c.se]) {
        const d = Math.hypot(n.x - px, n.z - pz);
        if (d < bestD) { bestD = d; best = n; }
      }
    }
    return best;
  };
  NORTH_CROSSINGS.forEach((c, idx) => {
    const a = nearestCornerForCrossing(c.a[0], c.a[1]);
    const b = nearestCornerForCrossing(c.b[0], c.b[1]);
    if (!a || !b || a.id === b.id) return;
    const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
    if (pointBlocked(mx, mz) || edgeBlocked(a.x, a.z, mx, mz) || edgeBlocked(mx, mz, b.x, b.z)) {
      if (!edgeBlocked(a.x, a.z, b.x, b.z)) safeLink(a, b, "crosswalk", c.width);
      return;
    }
    const mid = add({ id: `cw:north-${idx}`, kind: "crosswalk", x: mx, z: mz });
    link(a, mid, "crosswalk", c.width);
    link(mid, b, "crosswalk", c.width);
  });

  // Helper: route a recessed door/spot (market stalls, fenced courts/playgrounds) through its block's real gate/aisle.
  const routeThroughBlock = (b: NorthBlock, target: NavNode, candidates: readonly NavNode[], street: string): boolean => {
    // 1. Direct clear approach to the closest block sidewalk node.
    const sorted = [...candidates].sort((u, v) => Math.hypot(u.x - target.x, u.z - target.z) - Math.hypot(v.x - target.x, v.z - target.z));
    for (const sw of sorted) {
      if (!strictEdgeBlocked(target.x, target.z, sw.x, sw.z)) {
        link(target, sw, "approach", 1.6);
        return true;
      }
    }
    // 2. Bounded local BFS inside this single block to find the real gate/aisle opening.
    const tryGrid = (step: number): boolean => {
      const cols = Math.max(2, Math.ceil((b.x1 - b.x0) / step) + 1);
      const rows = Math.max(2, Math.ceil((b.z1 - b.z0) / step) + 1);
      const toCell = (x: number, z: number): [number, number] => [
        Math.max(0, Math.min(cols - 1, Math.round((x - b.x0) / step))),
        Math.max(0, Math.min(rows - 1, Math.round((z - b.z0) / step))),
      ];
      const [sc, sr] = toCell(target.x, target.z);
      const key = (c: number, r: number) => r * cols + c;
      const parent = new Int32Array(cols * rows).fill(-1);
      const startK = key(sc, sr);
      parent[startK] = startK;
      const queue: number[] = [startK];
      let hitSw: NavNode | null = null;
      let hitCell = -1;

      for (let head = 0; head < queue.length && !hitSw; head++) {
        const cur = queue[head]!;
        const cc = cur % cols, cr = Math.floor(cur / cols);
        const cx = cur === startK ? target.x : b.x0 + cc * step;
        const cz = cur === startK ? target.z : b.z0 + cr * step;
        // Check if we have line of sight to any perimeter sidewalk node (skip startK since step 1 already checked it).
        if (cur !== startK) {
          for (let i = 0; i < sorted.length; i++) {
            const sw = sorted[i]!;
            if (Math.hypot(sw.x - cx, sw.z - cz) <= 12 && !strictEdgeBlocked(cx, cz, sw.x, sw.z)) {
              hitSw = sw;
              hitCell = cur;
              break;
            }
          }
          if (hitSw) break;
        }
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const nc = cc + dc, nr = cr + dr;
          if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
          const nk = key(nc, nr);
          if (parent[nk] !== -1) continue;
          const nx = b.x0 + nc * step, nz = b.z0 + nr * step;
          if (pointBlocked(nx, nz)) continue;
          if (strictEdgeBlocked(cx, cz, nx, nz)) continue;
          parent[nk] = cur;
          queue.push(nk);
        }
      }
      if (!hitSw || hitCell < 0) return false;

      // Reconstruct raw polyline and simplify via line-of-sight.
      const raw: { x: number; z: number }[] = [];
      let cur = hitCell;
      while (cur !== startK) {
        const cc = cur % cols, cr = Math.floor(cur / cols);
        raw.push({ x: b.x0 + cc * step, z: b.z0 + cr * step });
        cur = parent[cur]!;
      }
      raw.reverse();
      const pts: { x: number; z: number }[] = [{ x: target.x, z: target.z }, ...raw, { x: hitSw.x, z: hitSw.z }];
      const kept: { x: number; z: number }[] = [pts[0]!];
      let idx = 0;
      while (idx < pts.length - 1) {
        let far = pts.length - 1;
        while (far > idx + 1 && strictEdgeBlocked(pts[idx]!.x, pts[idx]!.z, pts[far]!.x, pts[far]!.z)) far--;
        kept.push(pts[far]!);
        idx = far;
      }
      let prev = target;
      for (let i = 1; i < kept.length - 1; i++) {
        const wp = addNorthSw(`${b.id}-in`, kept[i]!.x, kept[i]!.z, street);
        link(prev, wp, "approach", 1.5);
        prev = wp;
      }
      link(prev, hitSw, "approach", 1.5);
      return true;
    };
    return tryGrid(1.0) || tryGrid(0.5);
  };

  const northBlockById = new Map(NORTH_BLOCKS.map((b) => [b.id, b]));
  // Attach Nawf NPC doors on both maps, and Downtown NPC doors on PASSERSBY_NAV_MAP (kept separate from player DOORS).
  for (const d of NORTH_DOORS) {
    if (d.hood === "downtown" && !includeDowntownPlaces) continue;
    const b = northBlockById.get(d.block);
    if (!b) continue;
    const street = blockStreetName(b);
    const doorNode = add({
      id: `ndoor:${d.id}`,
      kind: "door",
      x: d.x,
      z: d.z,
      street,
      facing: d.facing,
      radius: 1.2,
    });
    const sws = blockSwNodes.get(d.block) ?? [];
    if (!routeThroughBlock(b, doorNode, sws, street)) {
      missing.push(`No sidewalk route to ${doorNode.id}`);
    }
  }
  // Attach Nawf spots (plus Downtown spots on PASSERSBY_NAV_MAP); station platform uses the real station stairs.
  const clearSpotPos = (x: number, z: number): [number, number] => {
    if (!pointBlocked(x, z)) return [x, z];
    for (const r of [0.15, 0.25, 0.4, 0.6]) {
      for (const [dx, dz] of [[0, -r], [0, r], [-r, 0], [r, 0], [-r, -r], [r, -r], [-r, r], [r, r]]) {
        if (!pointBlocked(x + dx, z + dz)) return [x + dx, z + dz];
      }
    }
    return [x, z];
  };
  for (const s of NORTH_SPOTS) {
    if (s.hood === "downtown" && !includeDowntownPlaces) continue;
    const b = northBlockById.get(s.block);
    if (!b) continue;
    const street = blockStreetName(b);
    const [sx, sz] = clearSpotPos(s.x, s.z);
    const spotNode = add({
      id: `nspot:${s.id}`,
      kind: "spot",
      x: sx,
      z: sz,
      street,
      radius: s.radius,
      capacity: s.capacity,
    });
    if (s.kind === "platform") {
      // Nawf Ave Station stairs: walk strictly from foot of stairs (66.5, -308.98) up to platform (89.3, -308.98).
      const foot = byId.get("ndoor:nawf-1-3-door-0");
      if (foot) {
        let prev = foot;
        for (const sx of [70, 74, 78, 82, 86]) {
          const stepNode = add({ id: `sw:nawf-stairs:${sx}`, kind: "sidewalk", x: sx, z: s.z, street: "Nawf Ave Station" });
          link(prev, stepNode, "sidewalk", 2.0);
          prev = stepNode;
        }
        link(prev, spotNode, "approach", 2.0);
      }
      continue;
    }
    const sws = blockSwNodes.get(s.block) ?? [];
    if (!routeThroughBlock(b, spotNode, sws, street)) {
      missing.push(`No sidewalk route to ${spotNode.id}`);
    }
  }

  // Downtown's train station stands inside a block, like the doors above.
  for (const st of includeDowntownPlaces ? STATION_HOUSES.filter((t) => t.hood === "downtown") : []) {
    const [x, z] = st.front, b = NORTH_BLOCKS.find((o) => x > o.x0 - 1 && x < o.x1 + 1 && z > o.z0 - 1 && z < o.z1 + 1);
    const node = b && add({ id: `station:${st.id}`, kind: "door", x, z, street: blockStreetName(b), facing: st.facing, radius: 1.2 });
    if (!b || !node || !routeThroughBlock(b, node, blockSwNodes.get(b.id) ?? [], blockStreetName(b))) missing.push(`No sidewalk route to station:${st.id}`);
  }

  // Inter-district seams: connect Nawf <-> Downtown <-> Reservoir / Rio Gabriel / Southside along clear sidewalks.
  const existingSw = nodes.filter((n) => n.kind === "sidewalk" && !n.id.startsWith("sw:nawf-") && !n.id.startsWith("sw:downtown-"));
  const nearestIn = (pool: readonly NavNode[], x: number, z: number, maxDist = 28): NavNode | null => {
    let best: NavNode | null = null, bestD = maxDist;
    for (const n of pool) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD && !edgeBlocked(n.x, n.z, x, z)) { bestD = d; best = n; }
    }
    return best;
  };
  const connectSeam = (id: string, ax: number, az: number, bx: number, bz: number, street: string) => {
    const a = nearestIn(nodes.filter((n) => n.kind === "sidewalk"), ax, az, 6);
    const b = nearestIn(nodes.filter((n) => n.kind === "sidewalk"), bx, bz, 6);
    if (!a || !b || a.id === b.id) return;
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    if (edgeBlocked(a.x, a.z, b.x, b.z)) return;
    const steps = Math.max(1, Math.ceil(dist / MAX_RUN));
    let prev = a;
    for (let i = 1; i < steps; i++) {
      const px = a.x + ((b.x - a.x) * i) / steps;
      const pz = a.z + ((b.z - a.z) * i) / steps;
      if (pointBlocked(px, pz)) return;
      const mid = addNorthSw(`seam-${id}`, px, pz, street);
      link(prev, mid, "sidewalk", 2.2);
      prev = mid;
    }
    link(prev, b, "sidewalk", 2.2);
  };

  // 1. Nawf <-> Downtown across z = -118 on all 6 sidewalks of the 3 shared N-S avenues.
  for (const ax of [53.85, 66.15, 99.85, 112.15, 145.85, 158.15]) {
    connectSeam(`nawf-dt-${Math.round(ax)}`, ax, -119.45, ax, -116.55, "Downtown Avenue");
  }
  // 2. Nawf <-> Rio Gabriel along Rio Gabriel's 3 N-S avenues (z = -93.6 -> -119.45).
  for (const a of EAST_AVENUES) {
    connectSeam(`nawf-rio-w-${Math.round(a.x0)}`, a.x0 - 1.6, -93.6, a.x0 - 1.6, -119.45, a.street);
    connectSeam(`nawf-rio-e-${Math.round(a.x1)}`, a.x1 + 1.6, -93.6, a.x1 + 1.6, -119.45, a.street);
  }
  // 3. Nawf <-> Reservoir across z = -93.4 -> -119.45 on clear north-south seams.
  for (const ax of [-46.15, -33.85]) {
    connectSeam(`nawf-res-${Math.round(Math.abs(ax))}`, ax, -93.4, ax, -119.45, "Reservoir North");
  }
  // 4. Downtown <-> Reservoir across x = 22 -> 29.45 on east-west streets.
  for (const [id, z] of [["bigmouth-s", -29.6], ["lilbit-s", 14.1], ["blocc-s", 58.9], ["norefund-s", 102.3]] as const) {
    connectSeam(`dt-res-${id}`, 22.0, z, 29.45, z, "Downtown Connector");
  }
  // 5. Downtown <-> existing 3 DEV_CONNECTORS east-west lines at Downtown's N-S avenues.
  const dtConnectors = existingSw.filter((n) => n.x >= 28 && n.x <= 184);
  for (const dc of dtConnectors) {
    for (const b of NORTH_BLOCKS) {
      if (!b.id.startsWith("downtown")) continue;
      const c = blockCorners.get(b.id);
      if (!c) continue;
      for (const corner of [c.nw, c.ne, c.sw, c.se]) {
        if (Math.hypot(corner.x - dc.x, corner.z - dc.z) < 4.5) {
          safeLink(dc, corner, "sidewalk", 2.2);
        }
      }
    }
  }
  // 6. Downtown <-> Rio Gabriel across x = 182.55 -> 194.7 on east-west streets.
  for (const z of [-93.6, -81.0, -42.2, -29.6, 1.7, 14.3, 46.4, 59.0, 90.4, 103.0]) {
    connectSeam(`dt-rio-${Math.round(z)}`, 182.55, z, 194.7, z, "Rio Gabriel Connector");
  }
  // 7. Downtown <-> Southside along clear N-S avenues (z = 110.55 -> 148.4).
  for (const ax of [66.15, 99.85, 112.15]) {
    connectSeam(`dt-south-${Math.round(ax)}`, ax, 110.55, ax, 148.4, "Mercy Connector");
  }

  missing.push(
    "Additional district gathering spots and transit portals remain scheduled for later G6 stages.",
  );
  return {
    version: 1,
    hood: "reservoir",
    source: "authored-navMap",
    nodes,
    edges,
    obstacles: WALLS,
    fences: FENCES,
    bounds: WALK_BOUNDS,
    missingConnections: missing,
  };
}

export const RESERVOIR_NAV_MAP: NavMap = buildReservoirNavMap();
/** The same, with flank sidewalks and Downtown NPC door portals for street people. */
export const PASSERSBY_NAV_MAP: NavMap = buildReservoirNavMap(PASSERSBY_LINES, PASSERSBY_CROSSWALKS, true);
