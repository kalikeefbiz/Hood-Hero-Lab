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
  return WALLS.some((w) => segHitsRect(sx, sz, ex, ez, w, pad)) || FENCES.some((f) => segSegDist(sx, sz, ex, ez, f) < pad);
}

// ------------------------------------------------------------------ build
export function buildReservoirNavMap(moreLines: readonly Line[] = [], moreCrosswalks: typeof CROSSWALKS = []): NavMap {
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

  missing.push(
    "No district portals yet. Downtown and the Nawf have exterior geometry without new destination anchors (planned for G6 Stage 2).",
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
/** The same, with the sidewalks only passersby use yet. */
export const PASSERSBY_NAV_MAP: NavMap = buildReservoirNavMap(PASSERSBY_LINES, PASSERSBY_CROSSWALKS);
