// Stixx City's built districts and which streets belong to each (Claude). The loader uses this to
// decide what must be in memory before play starts (the district you start in) and what can arrive
// afterwards (the rest). District streaming will grow from here: load a district on approach and
// release one you've left, through `planStreets`, without changing the application lifecycle.
import { STREETS, type Street } from "./layout";
import { SOUTH_STREETS } from "./southsideMap";
import { EAST_STREETS, EAST_BOUNDS } from "./eastsideMap";

export type DistrictId = "reservoir" | "south" | "rio";
export interface District {
  id: DistrictId;
  /** Header title while you stand in it. */
  title: string;
  /** The side of town, as the header's second line says it. */
  side: string;
  streets: readonly Street[];
  contains(x: number, z: number): boolean;
}

const southSet = new Set(SOUTH_STREETS);
const eastSet = new Set(EAST_STREETS);

/** Checked in order: the first that contains a point is the district you're in. */
export const DISTRICTS: readonly District[] = [
  { id: "south", title: "Southside", side: "Southside", streets: SOUTH_STREETS, contains: (x, z) => z > 112 && x > -2 },
  { id: "rio", title: "Rio Gabriel", side: "Eastside", streets: EAST_STREETS, contains: (x) => x > EAST_BOUNDS.x0 + 4 },
  { id: "reservoir", title: "The Reservoir", side: "Westside", streets: STREETS.filter((s) => !southSet.has(s) && !eastSet.has(s)), contains: () => true },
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
  /** Loaded during play: the rest of the start district first, then the other districts, nearest first. */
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

/** Distinct files in a set of streets (a house used five times downloads once). */
export const filesOf = (streets: readonly Street[]) => [...new Set(streets.flatMap((s) => s.assets.map((a) => a.file)))];
