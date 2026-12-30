import { STATION_HOUSES } from "./stations";
import { indexCityWalls } from "./wallIndex";
import { SOUTH_WALLS, SOUTH_FENCES, SOUTH_DOORS, SOUTH_HOMES } from "./southsideMap";
import { FLANK_WALLS } from "./southFlanksMap";
import { EAST_WALLS, EAST_FENCES, EAST_PLACES, EAST_STOREFRONTS, EAST_HOMES, EAST_BOUNDS } from "./eastsideMap";
import { CENTRAL_WALLS } from "./centralMap";
import { CITY_BUILT_BOUNDS } from "./cityGeography";
// Lil Bit Lane's fences and solid props, written by art/strip/scripts/street.py with the same
// numbers that draw them (HH-ENV-01: visual and collision from one source).
import LIL_BIT_LANE from "./generated/lilBitLane.json";
// Every other fence a model draws and no list below names, traced from the models (scripts/trace-fences.mjs).
import DRAWN_FENCES from "./generated/drawnFences.json";
import { INTERIOR_WALLS, INTERIORS } from "./interiors/registry";
// Walkable map of the Reservoir for gameplay wiring (Claude owns this file; Codex reads it).
// Units: metres, three.js world coords (x east, z south, y up), same as layout.ts.
// Regenerate the wall rectangles when buildings move (art/reservoir/README.md, "Map data").
// Check it visually: open strip.html?map — walls draw red, fences orange, doors green.

/** `top`: low enough to climb or take cover behind. `eye`: how high it hides the player from the camera (furniture). */
export interface Rect { id: string; top?: number; eye?: number; x0: number; x1: number; z0: number; z1: number }
export interface Segment { id: string; ax: number; az: number; bx: number; bz: number }
export interface Door {
  /** Game location id from src/board/locations.ts, or null for scenery/unassigned. */
  locationId: string | null;
  label: string;
  /** Where the player stands to use it (on the sidewalk / at the gate). */
  x: number; z: number;
  /** Tap / proximity radius in metres. */
  radius: number;
  /** Direction the doorway faces, radians about +Y (0 = +Z). */
  facing: number;
  /** A shop you walk into: its card opens here, at the counter, instead of at the door. */
  counter?: { x: number; z: number; radius: number };
}
export interface NpcSpot {
  characterId: string; x: number; z: number; rotY: number;
  /** The game location this spot belongs to (for co-presence checks). */
  locationId: string;
  /** The way there from the place's door, for a spot inside it. */
  path?: readonly (readonly [number, number])[];
}

/** Building footprints (everything above 1.6 m). Solid: the player can't enter them. */
export const WALLS: Rect[] = [
  // Southside buildings (generated, src/strip/southsideMap.ts) South-West and South-East (generated, src/strip/southFlanksMap.ts).
  ...SOUTH_WALLS,
  ...FLANK_WALLS,
  // Eastside buildings (generated, src/strip/eastsideMap.ts), and the unbuilt land east of it.
  ...EAST_WALLS,
  { id: "edge-east-of-eastside", x0: EAST_BOUNDS.x1, x1: EAST_BOUNDS.x1 + 8, z0: -118, z1: 380 },
  ...CENTRAL_WALLS,
  ...STATION_HOUSES.flatMap((s) => s.walls),
  { id: "edge-west-of-reservoir", x0: -89, x1: -81, z0: -118, z1: 380 },
  { id: "edge-west-of-nawf", x0: -90, x1: -82, z0: -386, z1: -118 },
  { id: "edge-east-of-nawf", x0: 310, x1: 318, z0: -386, z1: -118 },
  { id: "edge-north-of-nawf", x0: -90, x1: 318, z0: -386, z1: -378 },
  // Shops you can walk into (Lil Jay's on Lil Bit Lane): walls with a doorway, and what stands inside.
  ...INTERIOR_WALLS,
  { id: "house-dark", x0: -14.05, x1: -6.2, z0: -13.75, z1: -2.0 },  // Lil Bit Lane
  { id: "house-tan", x0: -23.5, x1: -15.25, z0: -15.3, z1: -2.03 },  // Lil Bit Lane
  { id: "house-tan-garage", x0: -18.9, x1: -15.5, z0: -21.3, z1: -15.8 },  // Lil Bit Lane (its detached garage)
  ...(LIL_BIT_LANE.solids as Rect[]),  // Lil Bit Lane: dead-end rail, bench, dumpster
  { id: "house-abandoned", x0: -32.3, x1: -24.55, z0: -14.5, z1: -2.08 },  // Lil Bit Lane
  { id: "house-tan", x0: -6.75, x1: 1.5, z0: 17.83, z1: 30.5 },  // Lil Bit Lane (no garage on this lot)
  { id: "house-abandoned", x0: -17.45, x1: -9.7, z0: 17.88, z1: 30.3 },  // Lil Bit Lane
  { id: "house-dark", x0: -29.8, x1: -21.95, z0: 17.9, z1: 29.65 },  // Lil Bit Lane
  { id: "house-dark", x0: 17.7, x1: 25.55, z0: 17.9, z1: 29.65 },  // Lil Bit Lane
  { id: "reservoir-barber-shop", x0: -25.64, x1: -19.56, z0: 34.75, z1: 45.11 },  // Blocc Boy Boulevard
  { id: "reservoir-liquor-deli", x0: -18.36, x1: -10.84, z0: 33.55, z1: 45.55 },  // Blocc Boy Boulevard
  { id: "reservoir-beauty-supply", x0: -10.43, x1: -3.57, z0: 33.75, z1: 45.4 },  // Blocc Boy Boulevard
  { id: "reservoir-pawn", x0: -2.66, x1: 3.66, z0: 34.75, z1: 45.33 },  // Blocc Boy Boulevard
  { id: "reservoir-water-tower", x0: -74.79, x1: -61.21, z0: -42.69, z1: -29.11 },  // Big Mouth Boulevard
  { id: "boarded-house", x0: -54.27, x1: -45.44, z0: -57.45, z1: -45.75 },  // Big Mouth Boulevard
  { id: "house-dark-two-story", x0: -42.19, x1: -35.81, z0: -57.3, z1: -45.7 },  // Big Mouth Boulevard
  { id: "house-dark", x0: -33.05, x1: -25.2, z0: -57.55, z1: -45.8 },  // Big Mouth Boulevard
  { id: "reservoir-laundry", x0: -3.68, x1: 3.68, z0: -107.25, z1: -94.67 },  // Dirty Money Drive
  { id: "house-dark", x0: -14.05, x1: -6.2, z0: -108.95, z1: -97.2 },  // Dirty Money Drive
  { id: "house-dark-two-story", x0: -33.69, x1: -27.31, z0: -108.7, z1: -97.1 },  // Dirty Money Drive
  { id: "house-tan-bungalow", x0: -44.86, x1: -38.28, z0: -109.3, z1: -98.75 },  // Dirty Money Drive
  { id: "house-duplex-721", x0: -9.82, x1: -0.18, z0: -78.0, z1: -67.1 },  // Dirty Money Drive
  { id: "house-abandoned", x0: -29.95, x1: -22.2, z0: -77.62, z1: -65.2 },  // Dirty Money Drive
  { id: "house-tan-bungalow", x0: -50.22, x1: -43.64, z0: -75.85, z1: -65.3 },  // Dirty Money Drive
  { id: "westside-warehouse", x0: -44.08, x1: -31.92, z0: 66.75, z1: 89.33 },  // No Refund Road
  { id: "no-refund-auto", x0: -4.9, x1: 3.9, z0: 76.75, z1: 89.9 },  // No Refund Road
  // The west side of the Westside, and homes and shops on its empty lots. Scenery: no property ids yet.
  { id: "west-house-dark-1", x0: -79.95, x1: -68.20, z0: -23.30, z1: -15.45 },  // Baylor Avenue
  { id: "west-house-tan-bungalow-2", x0: -80.30, x1: -69.75, z0: -8.72, z1: -2.14 },  // Baylor Avenue
  { id: "west-house-abandoned-3", x0: -80.40, x1: -67.98, z0: 4.05, z1: 11.80 },  // Baylor Avenue
  { id: "west-house-dark-two-story-4", x0: -79.90, x1: -68.30, z0: 18.31, z1: 24.69 },  // Baylor Avenue
  { id: "west-laundromat-5", x0: -78.20, x1: -67.20, z0: 31.50, z1: 41.50 },  // Baylor Avenue
  { id: "west-corner-flats-6", x0: -78.20, x1: -67.20, z0: 47.20, z1: 58.20 },  // Baylor Avenue
  { id: "west-check-cashing-7", x0: -78.20, x1: -67.20, z0: 61.75, z1: 70.25 },  // Baylor Avenue
  { id: "west-house-abandoned-8", x0: -80.40, x1: -67.98, z0: 77.05, z1: 84.80 },  // Baylor Avenue
  { id: "west-house-dark-9", x0: -79.95, x1: -68.20, z0: 92.70, z1: 100.55 },  // Baylor Avenue
  { id: "west-dollar-store-10", x0: -29.20, x1: -18.80, z0: 60.80, z1: 71.40 },  // Blocc Boy Boulevard
  { id: "west-phone-repair-11", x0: -15.70, x1: -6.30, z0: 60.80, z1: 71.40 },  // Blocc Boy Boulevard
  { id: "west-house-abandoned-12", x0: -22.30, x1: -14.55, z0: -57.90, z1: -45.48 },  // Big Mouth Boulevard
  { id: "west-house-dark-two-story-13", x0: -10.19, x1: -3.81, z0: -57.30, z1: -45.70 },  // Big Mouth Boulevard
  { id: "west-house-dark-two-story-14", x0: -74.70, x1: -63.10, z0: -90.49, z1: -84.11 },  // Dirty Money Drive
  { id: "west-house-abandoned-15", x0: -57.30, x1: -49.55, z0: -109.40, z1: -96.98 },  // Dirty Money Drive
  { id: "west-house-dark-16", x0: -23.85, x1: -16.00, z0: -108.95, z1: -97.20 },  // Dirty Money Drive
  { id: "west-house-dark-two-story-18", x0: -18.99, x1: -12.61, z0: -77.90, z1: -66.30 },  // Dirty Money Drive
  { id: "west-mr-phams-19", x0: -76.00, x1: -65.00, z0: -62.00, z1: -52.00 },  // Dirty Money Drive
  { id: "west-house-tan-bungalow-20", x0: -39.22, x1: -32.64, z0: 106.35, z1: 116.90 },  // No Refund Road
  { id: "west-house-dark-21", x0: -26.30, x1: -18.45, z0: 105.00, z1: 116.75 },  // No Refund Road
  { id: "west-house-abandoned-22", x0: -11.95, x1: -4.20, z0: 104.78, z1: 117.20 },  // No Refund Road
];
indexCityWalls(WALLS);

/** Thin solid lines: chain-link fences you can see through but not walk through. */
export const FENCES: Segment[] = [
  ...SOUTH_FENCES,
  ...EAST_FENCES,
  ...(LIL_BIT_LANE.fences as Segment[]),
  // Lot Court: open gate in the middle of the front fence
  { id: "lot-court-front-w", ax: -27.98, az: 88.7, bx: -18.83, bz: 88.7 },
  { id: "lot-court-front-e", ax: -15.13, az: 88.7, bx: -5.98, bz: 88.7 },
  { id: "lot-court-west", ax: -27.98, az: 88.7, bx: -27.98, bz: 75.8 },
  { id: "lot-court-back", ax: -27.98, az: 75.8, bx: -5.98, bz: 75.8 },
  { id: "lot-court-east", ax: -5.98, az: 75.8, bx: -5.98, bz: 88.7 },
  ...(DRAWN_FENCES as Segment[]),
];

const S = Math.PI; // facing -Z (north-facing fronts on a street's south side)
/** Game locations standing in the city, at their doors. */
export const DOORS: Door[] = [
  // Southside places (generated, src/strip/southsideMap.ts); gameplay resolves them since #105.
  ...SOUTH_DOORS,
  // Rio Gabriel's places (generated, src/strip/eastsideMap.ts); the location API resolves rio.* since #150.
  ...EAST_PLACES,
  { locationId: "reservoir.lil-jays", label: "Lil Jay's Market", x: 0.0, z: 1.9, radius: 2.2, facing: 0, counter: INTERIORS[0].counter },
  { locationId: "reservoir.pawn", label: "Reservoir Pawn & Resale", x: 0.52, z: 46.2, radius: 2.0, facing: 0 },
  { locationId: "reservoir.warehouse", label: "Westside Warehouse", x: -33.85, z: 91.2, radius: 2.4, facing: 0 },
  { locationId: "reservoir.lot-court", label: "Reservoir Lot Court", x: -16.25, z: 89.5, radius: 2.4, facing: 0 },
  { locationId: "reservoir.laundry", label: "Reservoir Laundry", x: 0.0, z: -94.0, radius: 2.0, facing: 0 },
  { locationId: "reservoir.boarded-house", label: "Boarded house (327)", x: -49.9, z: -43.3, radius: 2.0, facing: 0 },
  { locationId: "reservoir.water-tower", label: "Reservoir Water Tower", x: -60.2, z: -35.9, radius: 2.6, facing: Math.PI / 2 },
];

/** Storefronts that are scenery for now. Give one a locationId to make it a place. */
export interface Storefront extends Door { /** Stable anchor id; keep it when the store gets a locationId. */ id: string }
export const STOREFRONTS: Storefront[] = [
  { id: "res-store-barber", locationId: null, label: "Reservoir Barber Shop", x: -22.6, z: 45.9, radius: 2.0, facing: 0 },
  { id: "res-store-liquor-deli", locationId: null, label: "Reservoir Liquor & Deli", x: -14.6, z: 46.4, radius: 2.0, facing: 0 },
  { id: "res-store-beauty-supply", locationId: null, label: "Reservoir Beauty Supply", x: -6.95, z: 46.2, radius: 2.0, facing: 0 },
  { id: "res-store-auto", locationId: null, label: "No Refund Auto & Tires", x: -2.32, z: 90.9, radius: 2.0, facing: 0 },
  // Eastside (generated, src/strip/eastsideMap.ts). Rio Gabriel's seven places are DOORS since #150.
  ...EAST_STOREFRONTS,
];

/**
 * Reservoir Homes: the section of properties a player can case and break into.
 * Every house in the city belongs to it (`locationId` is always "reservoir.homes"); `id` says which
 * one. `targetId` links a house to an existing engine target in src/content/robberyCareer.ts
 * (home.reservoir.1..3). A null `targetId` is a real, enterable-looking house with no job attached
 * yet: Codex/content can attach new targets to it without moving anything. Other hoods follow the
 * same shape (southside.homes, eastside.homes, ...).
 */
export interface HomeProperty extends Door {
  /** Stable id for this property. Never reuse; saves may point at it. */
  id: string;
  street: string;
  /** What it looks like, for picking targets that fit ("dark", "tan", "abandoned", "two-story", "duplex", "bungalow"). */
  look: string;
  /** Engine robbery target (src/content/robberyCareer.ts) or null if none is attached yet. */
  targetId: string | null;
}
const HOME = "reservoir.homes";
export const HOUSES: HomeProperty[] = [
  // Lil Bit Lane, north side (fronts face south)
  { id: "res-home-01", street: "Lil Bit Lane", look: "dark", targetId: null, locationId: HOME, label: "Lil Bit Lane, dark house", x: -10.5, z: -1.0, radius: 1.8, facing: 0 },
  { id: "res-home-02", street: "Lil Bit Lane", look: "tan", targetId: "home.reservoir.1", locationId: HOME, label: "Lil Bit Lane, tan house", x: -19.5, z: -1.0, radius: 1.8, facing: 0 },
  { id: "res-home-03", street: "Lil Bit Lane", look: "abandoned", targetId: null, locationId: HOME, label: "Lil Bit Lane, abandoned house", x: -27.6, z: -1.0, radius: 1.8, facing: 0 },
  // Lil Bit Lane, south side (fronts face north)
  { id: "res-home-04", street: "Lil Bit Lane", look: "tan", targetId: null, locationId: HOME, label: "Lil Bit Lane, tan house (south)", x: -2.5, z: 16.9, radius: 1.8, facing: S },
  { id: "res-home-05", street: "Lil Bit Lane", look: "abandoned", targetId: null, locationId: HOME, label: "Lil Bit Lane, abandoned house (south)", x: -14.4, z: 16.4, radius: 1.8, facing: S },
  { id: "res-home-06", street: "Lil Bit Lane", look: "dark", targetId: null, locationId: HOME, label: "Lil Bit Lane, dark house (south)", x: -25.5, z: 16.9, radius: 1.8, facing: S },
  { id: "res-home-07", street: "Lil Bit Lane", look: "dark", targetId: null, locationId: HOME, label: "Lil Bit Lane, dark house (Kirkwood)", x: 22.0, z: 16.9, radius: 1.8, facing: S },
  // Big Mouth Blvd (south side; the boarded house at x -49.9 is its own place, reservoir.boarded-house)
  { id: "res-home-08", street: "Big Mouth Blvd", look: "dark two-story", targetId: "home.reservoir.3", locationId: HOME, label: "Big Mouth Blvd, dark two-story", x: -39.0, z: -43.3, radius: 1.8, facing: 0 },
  { id: "res-home-09", street: "Big Mouth Blvd", look: "dark", targetId: null, locationId: HOME, label: "Big Mouth Blvd, dark house", x: -29.1, z: -43.3, radius: 1.8, facing: 0 },
  // Dirty Money Dr, south side (fronts face south)
  { id: "res-home-10", street: "Dirty Money Dr", look: "dark", targetId: null, locationId: HOME, label: "Dirty Money Dr, dark house", x: -10.1, z: -94.7, radius: 1.8, facing: 0 },
  { id: "res-home-11", street: "Dirty Money Dr", look: "dark two-story", targetId: null, locationId: HOME, label: "Dirty Money Dr, dark two-story", x: -30.5, z: -94.7, radius: 1.8, facing: 0 },
  { id: "res-home-12", street: "Dirty Money Dr", look: "tan bungalow", targetId: "home.reservoir.2", locationId: HOME, label: "Dirty Money Dr, tan bungalow", x: -41.4, z: -94.7, radius: 1.8, facing: 0 },
  // Dirty Money Dr, north side (fronts face north)
  { id: "res-home-13", street: "Dirty Money Dr", look: "duplex 721", targetId: null, locationId: HOME, label: "Dirty Money Dr, duplex 721", x: -7.2, z: -79.9, radius: 1.6, facing: S },
  { id: "res-home-14", street: "Dirty Money Dr", look: "duplex 723", targetId: null, locationId: HOME, label: "Dirty Money Dr, duplex 723", x: -2.8, z: -79.9, radius: 1.6, facing: S },
  { id: "res-home-15", street: "Dirty Money Dr", look: "abandoned", targetId: null, locationId: HOME, label: "Dirty Money Dr, abandoned house", x: -26.1, z: -79.9, radius: 1.8, facing: S },
  { id: "res-home-16", street: "Dirty Money Dr", look: "tan bungalow", targetId: null, locationId: HOME, label: "Dirty Money Dr, tan bungalow (south)", x: -47.1, z: -79.9, radius: 1.8, facing: S },
  // Southside: the four No Love Lane rowhouse units, each at its own stoop (generated, southsideMap.ts)
  ...SOUTH_HOMES,
  // Rio Gabriel: Santa Rosa St and Lorena Rd (rio.homes, generated, eastsideMap.ts)
  ...EAST_HOMES,
];

/**
 * BHWE Property & Residence: every residential property or unit the city registers, by stable id.
 * Physical identity only (which building, which door you reach it through). Ownership, tenancy,
 * occupancy, market availability, crew control and access are gameplay state (Codex), never fields
 * here; a property's role can change without its id changing. Ids are never reused.
 */
export interface PropertyRecord {
  id: string;
  kind: "house" | "rowhouse-unit" | "apartment";
  /** Building the property is in (a house is its own building). */
  building: string;
  street: string;
  /** Game location the property belongs to. */
  locationId: string;
  /** City anchor you reach it through: the house itself, or the building's lobby door. */
  anchorId: string;
  /** Apartments: floor (ground = 1) and unit letter. */
  floor?: number;
  unit?: string;
}
/** Southside Towers apartments: Tower A floors 2-15 and Tower B floors 2-13, units A-D per floor,
 *  all reached through the Towers lobby door (south.towers). Ids: south-tower-a-0201 = A, floor 2, unit A. */
const towerUnits = ([["a", 15], ["b", 13]] as const).flatMap(([t, top]) =>
  Array.from({ length: top - 1 }, (_, f) => f + 2).flatMap((floor) =>
    ["A", "B", "C", "D"].map((unit, u): PropertyRecord => ({
      id: `south-tower-${t}-${String(floor).padStart(2, "0")}${String(u + 1).padStart(2, "0")}`,
      kind: "apartment", building: `south-tower-${t}`, street: "No Love Lane",
      locationId: "south.towers", anchorId: "south.towers", floor, unit,
    }))));
export const PROPERTIES: PropertyRecord[] = [
  ...HOUSES.map((h): PropertyRecord => ({
    id: h.id, kind: h.look === "rowhouse" ? "rowhouse-unit" : "house", building: h.look === "rowhouse" ? "south-rowhouses-1" : h.id,
    street: h.street, locationId: h.locationId!, anchorId: h.id,
  })),
  ...towerUnits,
];

/**
 * Where people stand when they are at a place. These are physical anchors, not schedules:
 * who is actually here, and when, is decided by the NPC simulation (Gemini) and the engine.
 * Quanny posts up outside Lil Jay's; Mr. Lewis works his own counter, inside.
 */
export const NPC_SPOTS: NpcSpot[] = [
  { characterId: "quanny", locationId: "reservoir.lil-jays", x: 2.7, z: 1.5, rotY: 0.35 },
  // Behind the counter of a shop you can walk into.
  ...INTERIORS.map(({ locationId, staff }): NpcSpot => {
    const [x, z] = staff.path[staff.path.length - 1];
    return { characterId: staff.characterId, locationId, x, z, rotY: staff.facing, path: staff.path };
  }),
  // Season 1, Week 1: the Southside's neighbors (src/content/southsideResidents.ts)...
  { characterId: "miss-rochelle", locationId: "south.towers", x: 36.8, z: 209.8, rotY: Math.PI - 0.3 },
  { characterId: "dre-towers", locationId: "south.towers", x: 43.3, z: 209.8, rotY: Math.PI + 0.3 },
  { characterId: "pops-leonard", locationId: "south.court", x: 38.8, z: 256.8, rotY: Math.PI - 0.3 },
  { characterId: "tre-court", locationId: "south.court", x: 45.2, z: 256.8, rotY: Math.PI + 0.4 },
  { characterId: "nique", locationId: "south.the-lot", x: 94.8, z: 256.8, rotY: Math.PI - 0.3 },
  { characterId: "miss-viv", locationId: "south.food-mart", x: 30.6, z: 305, rotY: Math.PI + 0.2 },
  { characterId: "smoke", locationId: "south.liquor", x: 51.2, z: 304.8, rotY: Math.PI + 0.3 },
  { characterId: "hector-auto", locationId: "south.auto-repair", x: 81.8, z: 308.4, rotY: Math.PI - 0.2 },
  // ...and the three who took the chains, out front of the courtyard apartments in Rio Gabriel.
  { characterId: "joker", locationId: "rio.courtyard", x: 220, z: 47.6, rotY: 0 },
  { characterId: "dizzy", locationId: "rio.courtyard", x: 218.2, z: 47.6, rotY: 0.7 },
  { characterId: "babycanon", locationId: "rio.courtyard", x: 221.8, z: 47.6, rotY: -0.7 },
];

/**
 * Hangout anchors: places where people gather that aren't a single character's spot. The NPC
 * simulation (Gemini) decides who goes where and when; these say only where the spot is, which
 * game location it belongs to, and how many people fit before it reads as a crowd.
 *
 * `locationId` is always a real Reservoir location (src/board/locations.ts via the location API),
 * so co-presence works: someone at the Blocc Boy Blvd corner is at Reservoir Pawn & Resale, the
 * only real place on that block; someone in a bando's yard is at that house (`propertyId`).
 * `via` names the nav node a spot is reached from when it isn't on a sidewalk (inside the court
 * fence, a side yard behind a porch). Spot ids are stable: never reuse one.
 */
export interface GatheringSpot {
  id: string;
  locationId: string;
  label: string;
  street: string;
  x: number; z: number;
  radius: number;
  /** How many people stand here comfortably. The simulation should send others elsewhere. */
  capacity: number;
  /** HOUSES id when the spot is part of a house's lot (porch, yard). */
  propertyId?: string;
  /** Nav node this spot is reached from, when it isn't reached from the nearest sidewalk. */
  via?: string;
}
export const GATHERING_SPOTS: GatheringSpot[] = [
  // ---- Lil Bit Lane
  // The stoop outside Lil Jay's, where the Blocc Boys link up without making Mr. Lewis part of it.
  { id: "res-lil-jays-stoop", locationId: "reservoir.lil-jays", label: "Outside Lil Jay's", street: "Lil Bit Lane", x: 3.6, z: 2.6, radius: 2.4, capacity: 5 },
  // Splash Gang's bando: the open side yard west of the house, reached past its porch.
  { id: "res-yard-splash-bando", locationId: "reservoir.homes", propertyId: "res-home-03", via: "home:res-home-03", label: "Splash Gang's bando yard", street: "Lil Bit Lane", x: -34.6, z: -0.8, radius: 2.2, capacity: 6 },
  // Second Blocc Boys bando: the lawn between it and the dark house, in front of the side yard.
  { id: "res-yard-bb-lil-bit", locationId: "reservoir.homes", propertyId: "res-home-05", label: "Blocc Boys bando yard (Lil Bit Lane)", street: "Lil Bit Lane", x: -19.6, z: 17.0, radius: 1.8, capacity: 5 },
  // ---- Blocc Boy Blvd (Reservoir Pawn & Resale is the block's only real place)
  { id: "res-corner-blocc-kirkwood", locationId: "reservoir.pawn", label: "Blocc Boy Blvd & Kirkwood corner", street: "Blocc Boy Blvd", x: 5.0, z: 45.0, radius: 1.8, capacity: 5 },
  { id: "res-corner-blocc-kirkwood-sw", locationId: "reservoir.pawn", label: "Blocc Boy Blvd, across from the pawn", street: "Blocc Boy Blvd", x: 4.6, z: 60.0, radius: 1.8, capacity: 4 },
  { id: "res-corner-blocc-west", locationId: "reservoir.pawn", label: "Blocc Boy Blvd, by the barber lot", street: "Blocc Boy Blvd", x: -27.4, z: 46.6, radius: 1.8, capacity: 4 },
  // ---- No Refund Road
  // Inside the Lot Court gate, on the sideline (the gate's open half is at x -17.0..-15.2, z 88.7).
  { id: "res-court-sideline", locationId: "reservoir.lot-court", via: "door:reservoir.lot-court", label: "Lot Court sideline", street: "No Refund Road", x: -16.4, z: 86.4, radius: 3.0, capacity: 8 },
  { id: "res-court-east-hoop", locationId: "reservoir.lot-court", via: "spot:res-court-sideline", label: "Lot Court, under the east hoop", street: "No Refund Road", x: -10.5, z: 82.2, radius: 2.4, capacity: 6 },
  { id: "res-court-fence", locationId: "reservoir.lot-court", label: "Outside the Lot Court fence", street: "No Refund Road", x: -23.0, z: 90.4, radius: 1.8, capacity: 4 },
  { id: "res-warehouse-dock", locationId: "reservoir.warehouse", label: "Westside Warehouse dock", street: "No Refund Road", x: -40.5, z: 91.0, radius: 1.8, capacity: 3 },
  // ---- Big Mouth Blvd
  { id: "res-front-327", locationId: "reservoir.boarded-house", label: "Out front of 327", street: "Big Mouth Blvd", x: -55.6, z: -43.9, radius: 1.6, capacity: 3 },
  { id: "res-porch-big-mouth", locationId: "reservoir.homes", propertyId: "res-home-09", label: "Big Mouth Blvd porch (dark house)", street: "Big Mouth Blvd", x: -27.0, z: -44.6, radius: 1.3, capacity: 3 },
  // ---- Dirty Money Dr
  // Blocc Boys bando: the wide lawn west of the house.
  { id: "res-yard-bb-dirty-money", via: "home:res-home-15", locationId: "reservoir.homes", propertyId: "res-home-15", label: "Blocc Boys bando yard (Dirty Money Dr)", street: "Dirty Money Dr", x: -33.6, z: -76.8, radius: 2.4, capacity: 6 },
  { id: "res-stoop-duplex", locationId: "reservoir.homes", propertyId: "res-home-13", label: "Duplex stoop (721-723)", street: "Dirty Money Dr", x: -5.0, z: -79.3, radius: 1.3, capacity: 3 },
  { id: "res-porch-miss-pat", via: "home:res-home-16", locationId: "reservoir.homes", propertyId: "res-home-16", label: "Miss Pat's porch", street: "Dirty Money Dr", x: -46.5, z: -78.3, radius: 1.2, capacity: 2 },
  { id: "res-laundry-bench", locationId: "reservoir.laundry", label: "Bench outside the laundry", street: "Dirty Money Dr", x: 2.8, z: -93.2, radius: 1.4, capacity: 3 },
];

/**
 * Who lives where (docs/RESERVOIR_CANON.md section E). Several people share a house; most houses
 * are not owned by anyone the player has met. `residents` uses ids that exist in the engine today.
 * `canonResidents` uses the canon's suggested ids for approved cast who have no engine record yet:
 * Codex creates those records, and keeps or renames the id there.
 * A household is a destination, not a schedule, and never makes a house buyable.
 */
export type HouseholdKind = "owner-occupied" | "bando" | "family" | "shared";
export interface Household {
  /** Stable household id. Never reuse; saves and the NPC simulation may point at it. */
  id: string;
  /** HOUSES[].id this household lives in. */
  propertyId: string;
  kind: HouseholdKind;
  residents: string[];
  canonResidents: string[];
  note: string;
}
export const HOUSEHOLDS: Household[] = [
  {
    id: "household.lewis", propertyId: "res-home-04", kind: "owner-occupied",
    residents: ["mr-lewis"], canonResidents: [],
    note: "Mr. Lewis owns it. Across Lil Bit Lane from his market; no robbery target attached.",
  },
  {
    id: "household.splash-gang", propertyId: "res-home-03", kind: "bando",
    residents: ["quanny", "baby-reek", "tay-savage", "lil-deuce", "k3"], canonResidents: [],
    note: "Splash Gang's shared bando: the abandoned house at the west end of Lil Bit Lane, the Blocc Boys' link-up street. Separate from the 327 boarded house (reservoir.boarded-house), which stays street work.",
  },
  {
    id: "household.bb-dirty-money", propertyId: "res-home-15", kind: "bando",
    residents: ["ty-ty", "mookie", "big-riq", "dooda", "j-money"], canonResidents: [],
    note: "Shared bando for other Blocc Boys (canon: other BB share bandos or live with relatives).",
  },
  {
    id: "household.bb-lil-bit-south", propertyId: "res-home-05", kind: "bando",
    residents: ["bam", "trell", "boogie", "nook"], canonResidents: [],
    note: "Second Blocc Boys bando: the abandoned house on the south side of Lil Bit Lane, the link-up street.",
  },
  {
    id: "household.duplex-721", propertyId: "res-home-13", kind: "family",
    residents: ["shay-reservoir"], canonResidents: [],
    note: "Shay and the relatives she raises her child with.",
  },
  {
    id: "household.duplex-723", propertyId: "res-home-14", kind: "family",
    residents: ["keisha-reservoir"], canonResidents: [],
    note: "Keisha's family. Works an ordinary job; stays out of gang business.",
  },
  {
    id: "household.pat", propertyId: "res-home-16", kind: "owner-occupied",
    residents: ["miss-pat"], canonResidents: [],
    note: "Miss Pat's house; she has been on Dirty Money Drive since its better years.",
  },
];

/** Player spawn on Lil Bit Lane's sidewalk, by Lil Jay's. */
export const PLAYER_START = { x: 6.0, z: 2.4, rotY: -Math.PI / 2 };

/** The Nawf defines the north and west limits. Edge walls retain the narrower districts. */
export const WALK_BOUNDS = { x0: CITY_BUILT_BOUNDS.x0, x1: CITY_BUILT_BOUNDS.x1, z0: CITY_BUILT_BOUNDS.z0, z1: 376 };
