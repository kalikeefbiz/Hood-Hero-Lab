// Stixx City's canonical district layout (Claude, AGENTS.md 00A; owner decision 2026-12-08).
// One source for where each district stands: src/strip/cityGeography.json. Docs: docs/CITY_GEOGRAPHY.md.
//
//                 The Nawf (north, planned)
//   The Reservoir | Downtown (reserved) | Rio Gabriel
//      (west)     |      (central)      |    (east)
//                 Southside (south)
//
// A district's builder works in its own local metres; `origin` places that local (0, 0) in the
// world (world = local + origin). Generated district maps (gen_eastside_map.mjs) read the origin
// from the JSON, so moving a district is one edit there and a regenerate, never offsets scattered
// through the code. Gameplay never sees these numbers: it works with stable location, property,
// anchor and character ids.
//
// Downtown is reserved, not built: no buildings, businesses, people or gameplay. Until it is built,
// its footprint is solid except for the temporary connector roads below, which are development
// infrastructure. A connector carries no location or anchor id, so Downtown can replace it without
// any id changing.
import geo from "./cityGeography.json" with { type: "json" };
import type { Rect } from "./cityMap";

export type GeoDistrictId = "reservoir" | "downtown" | "rio" | "south" | "nawf";
export type DistrictStatus = "built" | "reserved" | "planned";
export interface Bounds { x0: number; x1: number; z0: number; z1: number }
export interface DistrictFrame {
  id: GeoDistrictId;
  name: string;
  /** Side of town, as the header's second line says it. */
  side: string;
  status: DistrictStatus;
  /** World position of the district builder's local (0, 0). */
  origin: readonly [number, number];
  /** World footprint. Districts tile; none overlaps another's footprint. */
  bounds: Bounds;
}

export const GEOGRAPHY_VERSION: number = geo.version;
export const DISTRICT_FRAMES: Readonly<Record<GeoDistrictId, DistrictFrame>> = Object.fromEntries(
  Object.entries(geo.districts).map(([id, d]) => [id, {
    id, name: d.name, side: d.side, status: d.status as DistrictStatus,
    origin: [d.origin[0], d.origin[1]] as const, bounds: { ...d.bounds },
  }]),
) as Record<GeoDistrictId, DistrictFrame>;

/** A district-local point in world coordinates. */
export function toWorld(district: GeoDistrictId, x: number, z: number): { x: number; z: number } {
  const [ox, oz] = DISTRICT_FRAMES[district].origin;
  return { x: x + ox, z: z + oz };
}
/** A world point in a district's local coordinates. */
export function toLocal(district: GeoDistrictId, x: number, z: number): { x: number; z: number } {
  const [ox, oz] = DISTRICT_FRAMES[district].origin;
  return { x: x - ox, z: z - oz };
}
export const inBounds = (b: Bounds, x: number, z: number) => x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1;

// ------------------------------------------------------------------ temporary connectors
/** Road width of every east-west street in the city (zn .. zn + 9.4). */
export const ROAD_WIDTH = 9.4;
/** Sidewalk width either side of the road. */
export const SIDEWALK = 3.2;
/** Where the Reservoir's east-west asphalt ends (x), and Rio Gabriel's begins (its local x -56). */
export const RESERVOIR_ASPHALT_END = 22;
export const RIO_ASPHALT_START = DISTRICT_FRAMES.rio.origin[0] - 56;

/**
 * A temporary road across the reserved Downtown footprint, joining a Reservoir street to the Rio
 * Gabriel street on the same line. Development infrastructure: replaced when Downtown is built.
 */
export interface DevConnector {
  id: string;
  /** Reservoir street it continues (layout.ts STREETS name). */
  west: string;
  /** Rio Gabriel street it reaches (eastsideMap.ts EAST_STREETS name). */
  east: string;
  /** North edge of the road; road zn .. zn + ROAD_WIDTH. */
  zn: number;
  /** Asphalt from x0 (Reservoir) to x1 (Rio Gabriel). */
  x0: number; x1: number;
  /** Walkable corridor: road plus a sidewalk each side. */
  corridor: Bounds;
}
export const DEV_CONNECTORS: readonly DevConnector[] = geo.connectors.map((c) => ({
  ...c, x0: RESERVOIR_ASPHALT_END, x1: RIO_ASPHALT_START,
  corridor: { x0: RESERVOIR_ASPHALT_END, x1: RIO_ASPHALT_START, z0: c.zn - SIDEWALK - 0.2, z1: c.zn + ROAD_WIDTH + SIDEWALK + 0.2 },
}));

/** Spacing of the connectors' street lamps, and the first lamp's x (Downtown's reserve is x 28..184). */
const CONNECTOR_LAMP_STEP = 24, CONNECTOR_LAMP_X0 = 34;
/**
 * Lamp heads on the connectors, on the south side over the road like Rio Gabriel's (eastsideMap.ts
 * EAST_LAMPS: z = zn + 8.2). `layout.ts` adds them to STREET_LAMPS (the moving light pool);
 * `devConnectors.ts` draws the posts. Development infrastructure, gone with the connectors.
 */
export const CONNECTOR_LAMPS: [number, number, number][] = DEV_CONNECTORS.flatMap((c) => {
  const out: [number, number, number][] = [];
  for (let x = CONNECTOR_LAMP_X0; x < DISTRICT_FRAMES.downtown.bounds.x1; x += CONNECTOR_LAMP_STEP) out.push([x, 6.1, c.zn + 8.2]);
  return out;
});

/**
 * The reserved Downtown footprint, made solid around the connectors: one wall per band between
 * them. Ids `downtown-reserve-N` are development infrastructure, not map anchors.
 */
export function reserveWalls(): Rect[] {
  const b = DISTRICT_FRAMES.downtown.bounds;
  const cuts = [...DEV_CONNECTORS].sort((a, c) => a.zn - c.zn).map((c) => c.corridor);
  const walls: Rect[] = [];
  let z = b.z0;
  for (const c of [...cuts, { z0: b.z1, z1: b.z1 }]) {
    if (c.z0 > z) walls.push({ id: `downtown-reserve-${walls.length + 1}`, x0: b.x0, x1: b.x1, z0: z, z1: c.z0 });
    z = Math.max(z, c.z1);
  }
  return walls;
}

/** Everything the city's walkable box must hold: the built districts and Downtown's reserve. */
export const CITY_BUILT_BOUNDS: Bounds = (() => {
  const fs = Object.values(DISTRICT_FRAMES).filter((d) => d.status !== "planned").map((d) => d.bounds);
  return { x0: Math.min(...fs.map((f) => f.x0)), x1: Math.max(...fs.map((f) => f.x1)), z0: Math.min(...fs.map((f) => f.z0)), z1: Math.max(...fs.map((f) => f.z1)) };
})();
