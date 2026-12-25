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

/** Kirkwood St west sidewalk, the north-south spine. */
const KIRKWOOD_X = 6.0;
/** Kirkwood St east sidewalk (only the house east of Kirkwood on Lil Bit Lane needs it). */
const KIRKWOOD_EAST_X = 15.3;

interface Line { id: string; street: string; axis: "x" | "z"; at: number; from: number; to: number }
/** Southside streets: [line id, street name, zn (north edge of the road)]. */
const SOUTH: [string, string, number][] = [
  ["mercy", "Mercy St", 150], ["nolove", "No Love Lane", 198], ["backstreet", "Back Street Blvd", 246],
  ["hardtimes", "Hard Times Rd", 294], ["lastchance", "Last Chance Ave", 342],
];
/** Sidewalk centre lines (roads per docs/RESERVOIR_LAYOUT.md "Street grid as built"). */
const LINES: Line[] = [
  { id: "lilbit-n", street: "Lil Bit Lane", axis: "x", at: 2.2, from: -28.4, to: KIRKWOOD_X },
  { id: "lilbit-s", street: "Lil Bit Lane", axis: "x", at: 14.6, from: -25.9, to: KIRKWOOD_EAST_X },
  { id: "lilbit-se", street: "Lil Bit Lane", axis: "x", at: 14.6, from: KIRKWOOD_EAST_X, to: 22.0 },
  { id: "blocc-n", street: "Blocc Boy Blvd", axis: "x", at: 47.1, from: -27.4, to: KIRKWOOD_X },
  { id: "norefund-n", street: "No Refund Road", axis: "x", at: 91.6, from: -40.5, to: KIRKWOOD_X },
  { id: "bigmouth-n", street: "Big Mouth Blvd", axis: "x", at: -41.8, from: -60.2, to: KIRKWOOD_X },
  { id: "dirty-n", street: "Dirty Money Dr", axis: "x", at: -92.9, from: -41.4, to: KIRKWOOD_X },
  { id: "dirty-s", street: "Dirty Money Dr", axis: "x", at: -81.4, from: -47.1, to: KIRKWOOD_X },
  // Kirkwood St west sidewalk, split at each road so the road crossings are crosswalk edges.
  { id: "kirk-dirty-bigmouth", street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: -81.4, to: -41.8 },
  { id: "kirk-bigmouth-lilbit", street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: -30.0, to: 2.2 },
  { id: "kirk-lilbit-blocc", street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: 14.6, to: 47.1 },
  { id: "kirk-blocc-norefund", street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: 58.6, to: 91.6 },
  // Kirkwood St west sidewalk south of No Refund Road, down to the Southside.
  { id: "kirk-norefund-mercy", street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: 103.0, to: 148.4 },
  // Southside (src/strip/southsideMap.ts): sidewalks on both sides of each street, and Kirkwood St
  // between them. North sidewalk centre zn - 1.6, south zn + 11.0 (road zn..zn + 9.4).
  ...SOUTH.flatMap(([id, street, zn]): Line[] => [
    { id: `${id}-n`, street, axis: "x", at: zn - 1.6, from: KIRKWOOD_X, to: 174 },
    { id: `${id}-s`, street, axis: "x", at: zn + 11.0, from: KIRKWOOD_X, to: 174 },
  ]),
  ...SOUTH.slice(0, -1).map(([id, , zn], i): Line => (
    { id: `kirk-${id}`, street: "Kirkwood St", axis: "z", at: KIRKWOOD_X, from: zn + 11.0, to: SOUTH[i + 1][2] - 1.6 })),
];
// Keep the three existing through-sidewalk routes and their stable node IDs across Downtown.
// The walkable pavement extends to all five Rio streets. No new NPC routes are registered here.
const EAST = [...EAST_GRID].sort((a, b) => a.zn - b.zn).map((g) => {
  const connected = DEV_CONNECTORS.some((c) => c.east === g.street);
  const res = connected ? LINES.find((l) => l.axis === "x" && l.to === KIRKWOOD_X && l.at > g.zn - 3.2 && l.at < g.zn) : undefined;
  return { ...g, id: g.street.toLowerCase().replace(/[^a-z]+/g, "-"), n: res ? res.at : g.zn - 1.6, nFrom: res ? KIRKWOOD_X : g.x0 + 4, s: g.zn + 11.0 };
});
LINES.push(
  ...EAST.flatMap((g): Line[] => [
    { id: `east-${g.id}-n`, street: g.street, axis: "x", at: g.n, from: g.nFrom, to: g.x1 - 4 },
    { id: `east-${g.id}-s`, street: g.street, axis: "x", at: g.s, from: g.x0 + 4, to: g.x1 - 4 },
  ]),
  ...EAST_AVENUES.flatMap((a) => EAST.slice(0, -1).map((g, i): Line => (
    { id: `east-${a.street.toLowerCase().replace(/[^a-z]+/g, "-")}-${g.id}`, street: a.street, axis: "z", at: a.x0 - 1.6, from: g.s, to: EAST[i + 1].n }))),
);
/** Road crossings: [id, ax, az, bx, bz]. Ends land on sidewalk-line nodes. */
const CROSSWALKS: [string, number, number, number, number][] = [
  ["kirk-dirty", KIRKWOOD_X, -92.9, KIRKWOOD_X, -81.4],
  ["kirk-bigmouth", KIRKWOOD_X, -41.8, KIRKWOOD_X, -30.0],
  ["kirk-lilbit", KIRKWOOD_X, 2.2, KIRKWOOD_X, 14.6],
  ["kirk-blocc", KIRKWOOD_X, 47.1, KIRKWOOD_X, 58.6],
  ["lilbit-kirkwood-east", KIRKWOOD_X, 14.6, KIRKWOOD_EAST_X, 14.6],
  ["lilbit-mid", -13.6, 2.2, -13.6, 14.6],
  ["lilbit-west", -25.9, 2.2, -25.9, 14.6],
  ["dirty-west", -41.4, -92.9, -41.4, -81.4],
  ["kirk-norefund", KIRKWOOD_X, 91.6, KIRKWOOD_X, 103.0],
  ...SOUTH.flatMap(([id, , zn]): [string, number, number, number, number][] => [
    [`kirk-${id}`, KIRKWOOD_X, zn - 1.6, KIRKWOOD_X, zn + 11.0],
    [`${id}-mid`, 90, zn - 1.6, 90, zn + 11.0],
  ]),
  ...EAST_AVENUES.flatMap((a) => EAST.map((g): [string, number, number, number, number] =>
    [`east-${g.id}-${a.street.toLowerCase().replace(/[^a-z]+/g, "-")}`, a.x0 - 1.6, g.n, a.x0 - 1.6, g.s])),
];

/**
 * Sidewalks only passersby use so far (crowd.ts): South-West and South-East (src/strip/southFlanksMap.ts), with the
 * near sidewalk of the avenues that link their streets. The simulated residents' graph stays as it was.
 */
const FLANK_AVENUES = [-52.8, 194.7, 255.7, 288.7];
const PASSERSBY_LINES: Line[] = [
  ...SOUTH.flatMap(([id, street, zn]): Line[] => [
    { id: `${id}-wn`, street, axis: "x", at: zn - 1.6, from: -78, to: KIRKWOOD_X },
    { id: `${id}-ws`, street, axis: "x", at: zn + 11.0, from: -78, to: KIRKWOOD_X },
    { id: `${id}-en`, street, axis: "x", at: zn - 1.6, from: 174, to: 302 },
    { id: `${id}-es`, street, axis: "x", at: zn + 11.0, from: 174, to: 302 },
  ]),
  ...FLANK_AVENUES.flatMap((at) => SOUTH.slice(0, -1).map(([id, , zn], i): Line => (
    { id: `flank-${at}-${id}`, street: "", axis: "z", at, from: zn + 11.0, to: SOUTH[i + 1][2] - 1.6 }))),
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

  // Sidewalk lines: endpoints + each destination's foot point + crosswalk ends + subdivisions.
  const lineNodes = new Map<string, NavNode[]>();
  for (const l of lines) {
    const stops = new Set<number>([l.from, l.to]);
    for (const d of dests) if (d.line === l) stops.add(Math.min(l.to, Math.max(l.from, l.axis === "x" ? d.node.x : d.node.z)));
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
    for (let i = 1; i < ns.length; i++) link(ns[i - 1], ns[i], "sidewalk", 2.2);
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
    link(a, mid, "crosswalk", 2.4);
    link(mid, b, "crosswalk", 2.4);
  }

  missing.push(
    "No district portals yet. Downtown and the Nawf have exterior geometry without new destination anchors. Existing paths cross Downtown on Lil Bit Lane, Big Mouth Blvd and Blocc Boy Blvd.",
    "People don't use Baylor Ave or the back alleys yet: all north-south travel is Kirkwood St.",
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
