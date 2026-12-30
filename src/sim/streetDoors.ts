// Unified city-wide place & door catalog for G6 Stage 2 ("Everyone has a reason to be here").
//
// Aggregates every real door, house, storefront, and gathering spot from cityMap.ts (Reservoir,
// Southside, Rio Gabriel) and northDoors.ts (The Nawf, Downtown) — zero hand-moved copies —
// indexed into a 16 m spatial grid for O(1) trip origin/destination queries.
import { STATIONS } from "../strip/stations";
import {
  DOORS,
  GATHERING_SPOTS,
  HOUSES,
  STOREFRONTS,
  WALLS,
} from "../strip/cityMap";
import { districtAt } from "../strip/districts";
import type { GeoDistrictId } from "../strip/cityGeography";
import {
  NORTH_DOORS,
  NORTH_SPOTS,
  type NorthDoorKind,
} from "../strip/northDoors";
import { SOUTH_NPC_DOORS, SOUTH_NPC_SPOTS } from "../strip/southDoors";
import { localWalls } from "../strip/wallIndex";

export type CityPlaceRole =
  | "home"
  | "work"
  | "shop"
  | "food"
  | "service"
  | "civic"
  | "nightlife"
  | "transit"
  | "hangout";

export interface CityPlace {
  id: string;
  navNodeId: string;
  hood: GeoDistrictId;
  role: CityPlaceRole;
  label: string;
  /** True for building doors people can physically enter and emerge from; false for open yards/courts/stalls. */
  canEnter: boolean;
  /** Standing point in front of the door (level ground, clear of walls). */
  x: number;
  z: number;
  /** Doorway threshold point (stepped to when entering/exiting; kept strictly outside WALLS boxes). */
  doorX: number;
  doorZ: number;
  /** Outward facing direction from the door in radians about +Y (0 = +Z). */
  facing: number;
  /** Typical opening hour [0..24) (wrap-around supported when openHour > closeHour, e.g. nightlife 18..4). */
  openHour: number;
  closeHour: number;
}

const CELL = 16;
const cellKey = (cx: number, cz: number) => cx * 4096 + cz;

/** Returns true if `hour` (0..24) falls within `[openHour, closeHour)` (handles midnight wrap). */
export function isPlaceOpen(place: Pick<CityPlace, "openHour" | "closeHour">, hourOfDay: number): boolean {
  const h = ((hourOfDay % 24) + 24) % 24;
  if (place.openHour === 0 && place.closeHour === 24) return true;
  if (place.openHour < place.closeHour) {
    return h >= place.openHour && h < place.closeHour;
  }
  return h >= place.openHour || h < place.closeHour;
}

/**
 * Computes a safe doorway threshold point along `(x, z) -> (rawDoorX, rawDoorZ)` that stops
 * just outside any solid `WALLS` AABB so entering/exiting a door never registers as inside a wall.
 */
function safeDoorThreshold(
  x: number,
  z: number,
  rawDoorX: number,
  rawDoorZ: number,
): [number, number] {
  const dx = rawDoorX - x;
  const dz = rawDoorZ - z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) return [x, z];

  const mx = (x + rawDoorX) * 0.5;
  const mz = (z + rawDoorZ) * 0.5;
  const walls = localWalls(WALLS, mx, mz, dist * 0.5 + 0.5);
  const insideAny = (px: number, pz: number) =>
    walls.some((w) => px > w.x0 - 0.24 && px < w.x1 + 0.24 && pz > w.z0 - 0.24 && pz < w.z1 + 0.24);

  if (!insideAny(rawDoorX, rawDoorZ)) return [rawDoorX, rawDoorZ];

  // Binary search furthest clear threshold point along the stoop/approach segment.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) * 0.5;
    if (insideAny(x + dx * mid, z + dz * mid)) hi = mid;
    else lo = mid;
  }
  return [x + dx * lo, z + dz * lo];
}

function classifyDoorLocation(locationId: string, label: string): {
  role: CityPlaceRole;
  canEnter: boolean;
  openHour: number;
  closeHour: number;
} {
  const lower = `${locationId} ${label}`.toLowerCase();
  if (lower.includes("tower") && !lower.includes("water") || /courtyard|duplex|walk-up|apartments?\b|apt\b/.test(lower)) {
    return { role: "home", canEnter: true, openHour: 0, closeHour: 24 };
  }
  if (lower.includes("mural") || lower.includes("boarded")) {
    return { role: "hangout", canEnter: false, openHour: 6, closeHour: 23 };
  }
  if (lower.includes("court") || lower.includes("lot") || lower.includes("water-tower") || lower.includes("park")) {
    return { role: "hangout", canEnter: false, openHour: 6, closeHour: 23 };
  }
  if (lower.includes("home")) {
    return { role: "home", canEnter: true, openHour: 0, closeHour: 24 };
  }
  if (lower.includes("taqueria") || lower.includes("deli") || lower.includes("food") || lower.includes("market") || lower.includes("bodega") || lower.includes("lil-jays")) {
    return { role: "food", canEnter: true, openHour: 7, closeHour: 22 };
  }
  if (lower.includes("liquor")) {
    return { role: "shop", canEnter: true, openHour: 10, closeHour: 2 };
  }
  if (lower.includes("laundry") || lower.includes("barber") || lower.includes("beauty") || lower.includes("pawn") || lower.includes("check") || lower.includes("pharmacy")) {
    return { role: "service", canEnter: true, openHour: 8, closeHour: 20 };
  }
  if (lower.includes("warehouse") || lower.includes("garage") || lower.includes("auto") || lower.includes("dock") || lower.includes("courier")) {
    return { role: "work", canEnter: true, openHour: 6, closeHour: 21 };
  }
  if (lower.includes("church") || lower.includes("mission") || lower.includes("community") || lower.includes("gym") || lower.includes("city-hall") || lower.includes("precinct")) {
    return { role: "civic", canEnter: true, openHour: 7, closeHour: 21 };
  }
  return { role: "shop", canEnter: true, openHour: 8, closeHour: 21 };
}

function classifyNorthDoor(kind: NorthDoorKind, side: "front" | "back"): {
  role: CityPlaceRole;
  canEnter: boolean;
  openHour: number;
  closeHour: number;
} {
  switch (kind) {
    case "home":
      return { role: "home", canEnter: true, openHour: 0, closeHour: 24 };
    case "food":
      return { role: "food", canEnter: true, openHour: 7, closeHour: 22 };
    case "shop":
      return { role: "shop", canEnter: true, openHour: 8, closeHour: 21 };
    case "service":
    case "gym":
      return { role: "service", canEnter: true, openHour: 7, closeHour: 21 };
    case "office":
      return { role: "work", canEnter: true, openHour: 7, closeHour: 19 };
    case "warehouse":
    case "dock":
      return { role: "work", canEnter: true, openHour: 5, closeHour: 23 };
    case "civic":
    case "church":
    case "police":
      return { role: "civic", canEnter: true, openHour: 0, closeHour: 24 };
    case "hotel":
      return { role: "home", canEnter: true, openHour: 0, closeHour: 24 };
    case "nightlife":
      return { role: "nightlife", canEnter: true, openHour: 18, closeHour: 4 };
    case "station":
      return { role: "transit", canEnter: false, openHour: 0, closeHour: 24 };
    case "stall":
      return { role: "shop", canEnter: false, openHour: 8, closeHour: 19 };
    default:
      return { role: side === "back" ? "work" : "shop", canEnter: true, openHour: 8, closeHour: 20 };
  }
}

export class CityPlaceIndex {
  readonly places: readonly CityPlace[];
  readonly byId = new Map<string, CityPlace>();
  readonly byNavNodeId = new Map<string, CityPlace>();
  readonly byHood = new Map<GeoDistrictId, CityPlace[]>();
  private readonly grid = new Map<number, CityPlace[]>();

  constructor(places: readonly CityPlace[]) {
    this.places = places;
    for (const p of places) {
      this.byId.set(p.id, p);
      this.byNavNodeId.set(p.navNodeId, p);
      let hoodArr = this.byHood.get(p.hood);
      if (!hoodArr) {
        hoodArr = [];
        this.byHood.set(p.hood, hoodArr);
      }
      hoodArr.push(p);

      const k = cellKey(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
      let bucket = this.grid.get(k);
      if (!bucket) {
        bucket = [];
        this.grid.set(k, bucket);
      }
      bucket.push(p);
    }
  }

  /** Appends all places within `radius` m of `(x, z)` into `out` (zero-alloc when reused). */
  queryRadius(x: number, z: number, radius: number, out: CityPlace[]): CityPlace[] {
    out.length = 0;
    const span = Math.ceil(radius / CELL);
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const rSq = radius * radius;
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const list = this.grid.get(cellKey(cx + dx, cz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const p = list[i]!;
          const px = p.x - x;
          const pz = p.z - z;
          if (px * px + pz * pz <= rSq) out.push(p);
        }
      }
    }
    return out;
  }
}

export function buildCityPlaceIndex(): CityPlaceIndex {
  const places: CityPlace[] = [];

  // 1. Canonical playable doors (Reservoir, Southside, Rio Gabriel).
  for (const d of DOORS) {
    if (!d.locationId) continue;
    const meta = classifyDoorLocation(d.locationId, d.label);
    const intoX = d.x - Math.sin(d.facing) * 0.65;
    const intoZ = d.z - Math.cos(d.facing) * 0.65;
    const [doorX, doorZ] = meta.canEnter ? safeDoorThreshold(d.x, d.z, intoX, intoZ) : [d.x, d.z];
    places.push({
      id: `door:${d.locationId}`,
      navNodeId: `door:${d.locationId}`,
      hood: districtAt(d.x, d.z).id,
      role: meta.role,
      label: d.label,
      canEnter: meta.canEnter,
      x: d.x,
      z: d.z,
      doorX,
      doorZ,
      facing: d.facing,
      openHour: meta.openHour,
      closeHour: meta.closeHour,
    });
  }

  // 2. Storefronts (Reservoir, Southside, Rio Gabriel).
  for (const s of STOREFRONTS) {
    const meta = classifyDoorLocation(s.locationId ?? s.id, s.label);
    const intoX = s.x - Math.sin(s.facing) * 0.65;
    const intoZ = s.z - Math.cos(s.facing) * 0.65;
    const [doorX, doorZ] = meta.canEnter ? safeDoorThreshold(s.x, s.z, intoX, intoZ) : [s.x, s.z];
    places.push({
      id: `door:${s.id}`,
      navNodeId: `door:${s.id}`,
      hood: districtAt(s.x, s.z).id,
      role: meta.role,
      label: s.label,
      canEnter: meta.canEnter,
      x: s.x,
      z: s.z,
      doorX,
      doorZ,
      facing: s.facing,
      openHour: meta.openHour,
      closeHour: meta.closeHour,
    });
  }

  // 3. Houses / porches (Reservoir & Rio Gabriel).
  for (const h of HOUSES) {
    const intoX = h.x - Math.sin(h.facing) * 0.7;
    const intoZ = h.z - Math.cos(h.facing) * 0.7;
    const [doorX, doorZ] = safeDoorThreshold(h.x, h.z, intoX, intoZ);
    places.push({
      id: `home:${h.id}`,
      navNodeId: `home:${h.id}`,
      hood: districtAt(h.x, h.z).id,
      role: "home",
      label: h.label,
      canEnter: true,
      x: h.x,
      z: h.z,
      doorX,
      doorZ,
      facing: h.facing,
      openHour: 0,
      closeHour: 24,
    });
  }

  // 4. Gathering spots (Reservoir outdoor hangouts).
  for (const g of GATHERING_SPOTS) {
    places.push({
      id: `spot:${g.id}`,
      navNodeId: `spot:${g.id}`,
      hood: districtAt(g.x, g.z).id,
      role: "hangout",
      label: g.label,
      canEnter: false,
      x: g.x,
      z: g.z,
      doorX: g.x,
      doorZ: g.z,
      facing: 0,
      openHour: 7,
      closeHour: 23,
    });
  }

  // 5. Nawf & Downtown NPC doors (256 doors from src/strip/northDoors.ts).
  for (const d of NORTH_DOORS) {
    const meta = classifyNorthDoor(d.kind, d.side);
    const [doorX, doorZ] = meta.canEnter
      ? safeDoorThreshold(d.x, d.z, d.door[0], d.door[1])
      : [d.x, d.z];
    places.push({
      id: `ndoor:${d.id}`,
      navNodeId: `ndoor:${d.id}`,
      hood: d.hood,
      role: meta.role,
      label: d.label,
      canEnter: meta.canEnter,
      x: d.x,
      z: d.z,
      doorX,
      doorZ,
      facing: d.facing,
      openHour: meta.openHour,
      closeHour: meta.closeHour,
    });
  }

  // 6. Nawf & Downtown outdoor spots (courts, playgrounds, plazas, bus shelters, station platform).
  for (const s of NORTH_SPOTS) {
    places.push({
      id: `nspot:${s.id}`,
      navNodeId: `nspot:${s.id}`,
      hood: s.hood,
      role: s.kind === "platform" || s.kind === "bus" ? "transit" : "hangout",
      label: s.label,
      canEnter: false,
      x: s.x,
      z: s.z,
      doorX: s.x,
      doorZ: s.z,
      facing: 0,
      openHour: s.kind === "platform" || s.kind === "bus" ? 0 : 7,
      closeHour: s.kind === "platform" || s.kind === "bus" ? 24 : 22,
    });
  }

  // 7. Southside, South-West and South-East doors (src/strip/southDoors.ts). Boarded-up buildings stay empty here.
  for (const d of SOUTH_NPC_DOORS) {
    if (d.kind === "vacant") continue;
    const canEnter = d.kind !== "stall";
    const [doorX, doorZ] = canEnter ? safeDoorThreshold(d.x, d.z, d.door[0], d.door[1]) : [d.x, d.z];
    const [openHour, closeHour] = d.kind === "home" ? [0, 24] : d.kind === "school" ? [7, 17] : [8, 19];
    places.push({
      id: `sdoor:${d.id}`,
      navNodeId: `sdoor:${d.id}`,
      hood: d.hood,
      role: d.kind === "home" ? "home" : d.kind === "school" ? "civic" : "shop",
      label: d.label,
      canEnter,
      x: d.x,
      z: d.z,
      doorX,
      doorZ,
      facing: d.facing,
      openHour,
      closeHour,
    });
  }

  // 8. Southside, South-West, South-East and Rio Gabriel hangouts.
  for (const s of SOUTH_NPC_SPOTS) {
    places.push({
      id: `sspot:${s.id}`,
      navNodeId: `sspot:${s.id}`,
      hood: s.hood,
      role: "hangout",
      label: s.label,
      canEnter: false,
      x: s.x,
      z: s.z,
      doorX: s.x,
      doorZ: s.z,
      facing: 0,
      openHour: 7,
      closeHour: 23,
    });
  }

  // 9. Train stations people walk into (src/strip/stations.ts). Nawf Ave's platform is one of the spots above.
  for (const s of STATIONS) {
    if (!s.house) continue;
    const [doorX, doorZ] = safeDoorThreshold(s.x, s.z, s.house.door[0], s.house.door[1]);
    places.push({
      id: s.placeId, navNodeId: s.placeId, hood: s.hood, role: "transit", label: `${s.name} station`, canEnter: true,
      x: s.x, z: s.z, doorX, doorZ, facing: s.house.facing, openHour: 0, closeHour: 24,
    });
  }

  return new CityPlaceIndex(places);
}

export const DEFAULT_CITY_PLACE_INDEX: CityPlaceIndex = buildCityPlaceIndex();
