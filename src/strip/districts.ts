// Stixx City's built districts and which streets belong to each (Claude). The loader uses this to
// decide what must be in memory before play starts (the district you start in) and what can arrive
// afterwards (the rest). What isn't near you isn't fetched: each remaining street arrives as you
// come within reach of it (`streetsInReach`), and is let go of again well behind you
// (`streetsLeftBehind`), so a phone downloads and holds only the city around you.
import { DOWNTOWN_STREETS, NAWF_STREETS } from "./centralMap";
import { STREETS, type Street } from "./layout";
import { SOUTH_STREETS } from "./southsideMap";
import { SOUTHWEST_STREETS, SOUTHEAST_STREETS } from "./southFlanksMap";
import { EAST_STREETS } from "./eastsideMap";
import { DISTRICT_FRAMES, inBounds } from "./cityGeography";

export type DistrictId = "reservoir" | "downtown" | "south" | "southwest" | "southeast" | "rio" | "nawf";
export interface District {
  id: DistrictId;
  /** Header title while you stand in it. */
  title: string;
  /** The side of town, as the header's second line says it. */
  side: string;
  streets: readonly Street[];
  contains(x: number, z: number): boolean;
}

const centralSet = new Set([...DOWNTOWN_STREETS, ...NAWF_STREETS]);
const southSet = new Set([...SOUTH_STREETS, ...SOUTHWEST_STREETS, ...SOUTHEAST_STREETS]);
const eastSet = new Set(EAST_STREETS);

const F = DISTRICT_FRAMES;
/** Checked in order: the first whose footprint (cityGeography.json) holds a point is the district
 *  you're in. */
export const DISTRICTS: readonly District[] = [
  { id: "nawf", title: F.nawf.name, side: F.nawf.side, streets: NAWF_STREETS, contains: (x, z) => inBounds(F.nawf.bounds, x, z) },
  { id: "south", title: F.south.name, side: F.south.side, streets: SOUTH_STREETS, contains: (x, z) => inBounds(F.south.bounds, x, z) },
  { id: "southwest", title: F.southwest.name, side: F.southwest.side, streets: SOUTHWEST_STREETS, contains: (x, z) => inBounds(F.southwest.bounds, x, z) },
  { id: "southeast", title: F.southeast.name, side: F.southeast.side, streets: SOUTHEAST_STREETS, contains: (x, z) => inBounds(F.southeast.bounds, x, z) },
  { id: "rio", title: F.rio.name, side: F.rio.side, streets: EAST_STREETS, contains: (x) => x >= F.rio.bounds.x0 },
  { id: "downtown", title: F.downtown.name, side: F.downtown.side, streets: DOWNTOWN_STREETS, contains: (x, z) => inBounds(F.downtown.bounds, x, z) },
  { id: "reservoir", title: F.reservoir.name, side: F.reservoir.side, streets: STREETS.filter((s) => !southSet.has(s) && !eastSet.has(s) && !centralSet.has(s)), contains: () => true },
];

export const districtAt = (x: number, z: number): District => DISTRICTS.find((d) => d.contains(x, z))!;
export const districtOfStreet = (s: Street): District | null => DISTRICTS.find((d) => d.streets.includes(s)) ?? null;

/** Where a street's buildings stand (the road GLB sits at the origin for most streets). */
const streetX = (s: Street) => {
  const b = s.assets.length > 1 ? s.assets.slice(1) : s.assets;
  return b.reduce((n, a) => n + a.x, 0) / b.length;
};

/** Streets this close to where you start (metres, to where their buildings stand) load before play. */
export const REQUIRED_RADIUS = 60;

export interface StreetPlan {
  /** Loaded before play begins, nearest first: the start district's streets near you. */
  required: Street[];
  /** Loaded during play, each when the player comes within STREAM_RADIUS of it (streetsInReach). */
  background: Street[];
  /** The district play starts in, or null for a neighborhood preview (all of it is required). */
  district: District | null;
}

/**
 * What to load before play and what after. The streets of the district you start in that are near
 * you are required (at least the nearest one); the rest of that district follows first, then every
 * other district. Streets that aren't in any district (a builder's neighborhood preview) are all
 * required.
 */
export function planStreets(streets: readonly Street[], start: { x: number; z: number }): StreetPlan {
  const dist = (s: Street) => Math.hypot(streetX(s) - start.x, s.z - start.z);
  const near = [...streets].sort((a, b) => dist(a) - dist(b));
  const known = near.every((s) => districtOfStreet(s));
  if (!known) return { required: near, background: [], district: null };
  const district = districtAt(start.x, start.z);
  const home = near.filter((s) => district.streets.includes(s));
  const required = home.filter((s, i) => i === 0 || dist(s) <= REQUIRED_RADIUS);
  return {
    required,
    background: [...home.filter((s) => !required.includes(s)), ...near.filter((s) => !district.streets.includes(s))],
    district,
  };
}

/** Downtown and the Nawf come as whole blocks: their near edge is about this much closer than their middle (metres). */
const BLOCK_EDGE = 30;

/** How far (metres) from a point to where a street's buildings stand, along its whole length. */
export function streetDistance(s: Street, at: { x: number; z: number }): number {
  const buildings = s.assets.length > 1 ? s.assets.slice(1) : s.assets;
  const xs = buildings.map((a) => a.x), zs = [s.z, ...buildings.map((a) => a.z)];
  const dx = Math.max(Math.min(...xs) - at.x, 0, at.x - Math.max(...xs));
  const dz = Math.max(Math.min(...zs) - at.z, 0, at.z - Math.max(...zs));
  return Math.max(0, Math.hypot(dx, dz) - (centralSet.has(s) ? BLOCK_EDGE : 0));
}

/**
 * Streets are fetched when you come this close (metres). Fog hides everything past 160 m and most of
 * what is past 130 m, so even at a run there are several seconds for a street to arrive unseen.
 */
export const STREAM_RADIUS = 170;

/** A street this far behind you is let go of (metres), far enough past STREAM_RADIUS that pacing up and down a block
 *  doesn't fetch it over and over. */
export const LEAVE_RADIUS = 230;

/** The loaded streets to let go of: out of reach of everything in `from` (the player, and the camera when a story
 *  shot has it somewhere else). */
export const streetsLeftBehind = (loaded: Iterable<Street>, from: readonly { x: number; z: number }[], radius = LEAVE_RADIUS): Street[] =>
  [...loaded].filter((s) => from.every((p) => streetDistance(s, p) > radius));

/** The streets to fetch now, nearest first. */
export function streetsInReach(streets: Iterable<Street>, at: { x: number; z: number }, radius = STREAM_RADIUS): Street[] {
  return [...streets]
    .map((s) => ({ s, d: streetDistance(s, at) }))
    .filter(({ d }) => d < radius)
    .sort((a, b) => a.d - b.d)
    .map(({ s }) => s);
}

/** Distinct files in a set of streets (a house used five times downloads once). */
export const filesOf = (streets: readonly Street[]) => [...new Set(streets.flatMap((s) => s.assets.map((a) => a.file)))];
