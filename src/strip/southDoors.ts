// Where people can go in Southside, South-West and South-East: every front door drawn there that isn't
// already one of cityMap's DOORS, HOUSES or STOREFRONTS, plus places to hang out there and in Rio Gabriel.
// Worked out from where the buildings stand (southsideMap.ts, southFlanksMap.ts), so it moves with them.
//
// For the NPC simulation (G6). These are NOT the player's doors: DOORS turns on location cards and
// prompts, so keep the two apart (same rule as northDoors.ts).
import type { Placed, Street } from "./layout";
import { DOORS, HOUSES, STOREFRONTS } from "./cityMap";
import { SOUTH_STREETS } from "./southsideMap";
import { SOUTHEAST_STREETS, SOUTHWEST_STREETS } from "./southFlanksMap";
import eastLots from "./generated/eastLots.json";

export type SouthHood = "south" | "southwest" | "southeast";
/** "vacant": boarded up, nobody lives there. Kept for stage 3; ordinary people don't go in. */
export type SouthDoorKind = "home" | "school" | "stall" | "vacant";

export interface SouthDoor {
  id: string;
  hood: SouthHood;
  street: string;
  kind: SouthDoorKind;
  label: string;
  /** The doorway, or the top of the porch steps. */
  door: [x: number, z: number];
  /** Where to stand in front of it, on level ground. */
  x: number;
  z: number;
  /** The way out of the door, in radians about +Y (0 = +Z). */
  facing: number;
  /** The gate or gap it is reached through, when it isn't straight in from the sidewalk. */
  via: [x: number, z: number] | null;
}

export interface SouthSpot {
  id: string;
  hood: SouthHood | "rio";
  street: string;
  kind: "court" | "lot" | "corner" | "park" | "playground" | "market" | "plaza" | "garden" | "pitch" | "school";
  label: string;
  x: number;
  z: number;
  radius: number;
  capacity: number;
  via: [x: number, z: number] | null;
}

/** In a building's own metres: across, out from the wall to the door, and out to where people stand. */
type Door = [across: number, door: number, stand: number, turn?: number];
type Doors = { kind: SouthDoorKind; label: string; at: Door[] };
const home = (label: string, ...at: Door[]): Doors => ({ kind: "home", label, at });
const vacant = (label: string, ...at: Door[]): Doors => ({ kind: "vacant", label, at });

// One row per model. The numbers come from the scripts that draw them and, for the Westside and
// Eastside houses, from where HOUSES and STOREFRONTS already put people in front of the same model.
const BUILDINGS: Record<string, Doors> = {
  "southside-two-flat": home("Two-flat", [0, 2.2, 3.9]),
  "southside-bungalow": home("Brick bungalow", [0, 2.6, 4.2]),
  "southside-rowhouses": home("Rowhouse", [-8.9, 0, 2.6], [-1.1, 0, 2.6], [1.1, 0, 2.6], [8.9, 0, 2.6]),
  "southside-tower-b": home("Southside Towers, east tower", [0, 0, 2.9]),
  "house-dark": home("Dark frame house", [0, 1.6, 3.6]),
  "house-dark-two-story": home("Dark two-story house", [0, 1.8, 4.2]),
  "house-tan-bungalow": home("Tan bungalow", [0.1, 0, 3.4]),
  "house-duplex-721": home("Duplex", [-2.2, 1.4, 3.5], [2.2, 1.4, 3.5]),
  "corner-flats": home("Flats above the empty corner store", [0, 0, 1.2]),
  "rio-home-blue-stucco": home("Blue stucco house", [-1.35, 0, 3.2]),
  "rio-home-corner-bungalow": home("Stucco bungalow", [0, 0, 3.2]),
  "rio-home-courtyard-end": home("Terracotta stucco house", [1.45, 0, 3.2]),
  "rio-duplex-1508": home("Stucco duplex", [-1.2, 0, 1.4], [1.3, 0, 1.4]),
  "rio-terracotta-apt": home("Terracotta apartments", [-3.2, 0, 1.6], [3.35, 0, 1.6]),
  "house-abandoned": vacant("Abandoned house", [0.1, 1.6, 3.9]),
  "southside-two-flat-vacant": vacant("Boarded two-flat", [0, 2.2, 3.9]),
  "southside-vacant-house": vacant("Vacant house", [0, 1.6, 4.2]),
  "southside-bando": vacant("Back Street bando", [0, 1.6, 4.2]),
  "southside-vacant-store": vacant("Boarded corner store", [0, 0, 1.2]),
  "lot-se-school": { kind: "school", label: "South-East school", at: [[-1.25, 5.9, 7], [1.25, 5.9, 7]] },
  // Stalls on both sides of the aisle, facing in.
  "lot-se-market": {
    kind: "stall", label: "South-East market stall",
    at: [[-9.15, -4.7, -3.6], [-3.05, -4.7, -3.6], [3.05, -4.7, -3.6], [9.15, -4.7, -3.6], [-3.05, 4.7, 3.6, Math.PI], [3.05, 4.7, 3.6, Math.PI], [-9.15, 4.7, 3.6, Math.PI], [9.15, 4.7, 3.6, Math.PI]],
  },
};

type Spot = [id: string, kind: SouthSpot["kind"], label: string, across: number, out: number, radius: number, capacity: number];
const SPOTS: Record<string, Spot[]> = {
  "southside-the-court": [["court-sideline", "court", "The Court, on the sideline", -5, -6, 2.4, 8]],
  "southside-the-lot": [["lot-barrel", "lot", "The Lot, by the burn barrel", 2, -11, 1.6, 6]],
  "southside-towers-court": [["towers-courtyard", "plaza", "Southside Towers courtyard", 0, -14.5, 2.2, 7]],
  "southside-food-mart": [["food-mart-corner", "corner", "Outside the Food Mart", -4, 2, 1.2, 4]],
  "southside-liquor": [["liquor-corner", "corner", "Outside Back Street Liquor", -3.4, 1.6, 1.2, 4]],
  "lot-sw-court": [
    ["sw-court-sideline", "court", "Back Street ball court", -5, 4, 2.4, 8],
    ["sw-court-benches", "court", "Benches behind the ball court", 0, 11.6, 1.6, 5],
  ],
  "lot-se-park": [
    ["se-park-paths", "park", "No Love Lane park", 0, 0, 1.4, 5],
    ["se-park-playground", "playground", "No Love Lane playground", 5.9, -5.2, 1.2, 5],
  ],
  "lot-se-school": [["se-school-front", "school", "Outside the school", -5, 8.6, 1.2, 5]],
  "lot-se-market": [["se-market-aisle", "market", "Mercy Street market", 0, 0, 1.8, 7]],
  "lot-rio-market": [["rio-market-aisle", "market", "Cerveza market", 0, 0, 1.8, 7]],
  "lot-rio-soccer": [["rio-pitch-sideline", "pitch", "Soccer pitch sideline", -6.5, 0, 1.8, 7]],
  "lot-rio-plaza": [["rio-plaza", "plaza", "Cerveza plaza", 2, -2.6, 1.4, 6]],
  "lot-rio-garden": [["rio-garden", "garden", "Lorena garden", 0, 0, 1.3, 5]],
};

/** The way into a fenced or crowded lot, straight in from its sidewalk. */
const GATES: Record<string, [across: number, out: number][]> = {
  "southside-the-court": [[0, -1.5]],
  "southside-the-lot": [[0, -1.5]],
  "southside-towers-court": [[0, -1.5]],
  "lot-sw-court": [[0, -10]],
  "lot-se-park": [[0, -13.5]],
  "lot-se-market": [[-13.6, -3], [13.6, -3]],
  "lot-rio-market": [[1.6, 12.5]],
  "lot-rio-soccer": [[-10.2, 0]],
};

const model = (a: Placed) => a.file.split("/").pop()!.replace(".glb", "");
const cm = (v: number) => Math.round(v * 100) / 100;
/** From a building's own metres to the map's. */
const world = (a: Placed, across: number, out: number): [number, number] => {
  const c = Math.cos(a.rotY ?? 0), s = Math.sin(a.rotY ?? 0);
  return [cm(a.x + across * c + out * s), cm(a.z - across * s + out * c)];
};

const gate = (a: Placed, across: number, out: number): [number, number] | null => {
  const ways = [...(GATES[model(a)] ?? [])].sort((p, q) => Math.hypot(p[0] - across, p[1] - out) - Math.hypot(q[0] - across, q[1] - out));
  return ways.length ? world(a, ...ways[0]) : null;
};

/** Doors the map already has in front of the same building. */
const known = [...DOORS, ...HOUSES, ...STOREFRONTS];
const doors: SouthDoor[] = [];
const spots: SouthSpot[] = [];
const addSpots = (hood: SouthSpot["hood"], street: string, a: Placed) => {
  for (const [id, kind, label, across, out, radius, capacity] of SPOTS[model(a)] ?? []) {
    const [x, z] = world(a, across, out);
    spots.push({ id, hood, street, kind, label, x, z, radius, capacity, via: gate(a, across, out) });
  }
};
const HOODS: [SouthHood, Street[]][] = [["south", SOUTH_STREETS], ["southwest", SOUTHWEST_STREETS], ["southeast", SOUTHEAST_STREETS]];
for (const [hood, streets] of HOODS)
  for (const street of streets)
    for (const a of street.assets) {
      addSpots(hood, street.name, a);
      const type = BUILDINGS[model(a)];
      type?.at.forEach(([across, out, stand, turn = 0], i) => {
        const [x, z] = world(a, across, stand);
        if (known.some((k) => Math.hypot(k.x - x, k.z - z) < 1.5)) return;
        doors.push({
          // Named by where the building stands, so adding one doesn't rename the rest.
          id: `${hood}-${Math.round(a.x)}-${Math.round(a.z)}-${i}`,
          hood, street: street.name, kind: type.kind, label: `${street.name}, ${type.label.charAt(0).toLowerCase()}${type.label.slice(1)}`,
          door: world(a, across, out), x, z, facing: cm(((a.rotY ?? 0) + turn) % (2 * Math.PI)),
          via: gate(a, across, stand),
        });
      });
    }
for (const lot of eastLots) addSpots("rio", lot.street, lot.assets[0]);

export const SOUTH_NPC_DOORS: readonly SouthDoor[] = doors;
export const SOUTH_NPC_SPOTS: readonly SouthSpot[] = spots;
