import { SOUTH_STREETS } from "./southsideMap";
import { FLANK_LAMPS, SOUTHEAST_STREETS, SOUTHWEST_STREETS } from "./southFlanksMap";
import { EAST_STREETS, EAST_LAMPS } from "./eastsideMap";
import { CENTRAL_LAMPS, DOWNTOWN_STREETS, KIRKWOOD_EL, NAWF_STREETS } from "./centralMap";
import { STATION_HOUSES } from "./stations";
import { CITY_BUILT_BOUNDS } from "./cityGeography";
// World layout for the Reservoir (metres, Y up; x east, z south). Streets run along X;
// Kirkwood St (x 6.6..14) links them north to south. Grid: docs/RESERVOIR_LAYOUT.md.
// Tiling textures shared by many GLBs live in assets/tex/ (see sharedTextures.ts).
export interface Placed {
  file: string; x: number; z: number; rotY?: number;
  /** Named nodes of the GLB left out at this spot (a part that doesn't fit the lot, e.g. a garage). */
  omit?: string[];
}
const H = "assets/strip/";
const R = "assets/reservoir/";
/** The Reservoir is built street by street; each street loads as a group, nearest first. */
export interface Street { name: string; /** z of the road centre, for load order */ z: number; assets: Placed[] }
export const STREETS: Street[] = [
  {
    name: "Lil Bit Lane", z: 8,
    assets: [
      { file: H + "street.glb", x: 0, z: 0 },
      { file: H + "lil-jays.glb", x: 0, z: 0 },
      { file: H + "house-dark.glb", x: -10.5, z: -4.4 },
      { file: H + "house-tan.glb", x: -19.5, z: -4.8 },
      { file: H + "house-abandoned.glb", x: -28.5, z: -4.7 },
      // across the street, facing back toward the store
      // Its detached garage stays out: this lot ends at Blocc Boy Blvd's storefronts (HH-ENV-01).
      { file: H + "house-tan.glb", x: -2.5, z: 20.6, rotY: Math.PI, omit: ["Garage_tan"] },
      { file: H + "house-abandoned.glb", x: -13.5, z: 20.5, rotY: Math.PI },
      { file: H + "house-dark.glb", x: -25.5, z: 20.3, rotY: Math.PI },
      { file: H + "house-dark.glb", x: 22.0, z: 20.3, rotY: Math.PI },
    ],
  },
  {
    // One block south down Kirkwood St. North-side storefronts face the boulevard
    // (+Z) with their fronts on z = 44.8. Parking lot at the west end.
    name: "Blocc Boy Boulevard", z: 52.7,
    assets: [
      { file: R + "blocc-boy-blvd.glb", x: 0, z: 0 },
      { file: R + "reservoir-barber-shop.glb", x: -22.6, z: 44.8 },
      { file: R + "reservoir-liquor-deli.glb", x: -14.6, z: 44.8 },
      { file: R + "reservoir-beauty-supply.glb", x: -7.0, z: 44.8 },
      { file: R + "reservoir-pawn.glb", x: 0.5, z: 44.8 },
      // added with Baylor Ave: homes and shops on the empty lots
      { file: R + "dollar-store.glb", x: -24, z: 60.8, rotY: Math.PI },
      { file: R + "phone-repair.glb", x: -11, z: 60.8, rotY: Math.PI },
    ],
  },
  {
    // One block north up Kirkwood St. The Reservoir Water Tower closes its west
    // end: the westernmost point of the Reservoir and the Stixx.
    name: "Big Mouth Boulevard", z: -35.9,
    assets: [
      { file: R + "big-mouth-blvd.glb", x: 0, z: 0 },
      { file: R + "reservoir-water-tower.glb", x: -68, z: -35.9, rotY: Math.PI / 2 },
      { file: R + "boarded-house.glb", x: -50, z: -48.1 },
      { file: R + "house-dark-two-story.glb", x: -39, z: -48.0 },
      { file: H + "house-dark.glb", x: -29.5, z: -48.2 },
      // added with Baylor Ave: homes and shops on the empty lots
      { file: H + "house-abandoned.glb", x: -18.5, z: -48.1 },
      { file: R + "house-dark-two-story.glb", x: -7, z: -48.0 },
    ],
  },
  {
    // North of Big Mouth Blvd, the Reservoir's last street. Thin on purpose: the
    // Laundry on the Kirkwood corner, a few houses, fenced empty lots between.
    name: "Dirty Money Drive", z: -87.3,
    assets: [
      { file: R + "dirty-money-drive.glb", x: 0, z: 0 },
      { file: R + "reservoir-laundry.glb", x: 0, z: -95.2 },
      { file: H + "house-dark.glb", x: -10.5, z: -99.6 },
      { file: R + "house-dark-two-story.glb", x: -30.5, z: -99.4 },
      { file: R + "house-tan-bungalow.glb", x: -41.5, z: -99.0 },
      // south side, facing north
      { file: R + "house-duplex-721.glb", x: -5.0, z: -76.4, rotY: Math.PI },
      { file: H + "house-abandoned.glb", x: -26.0, z: -75.0, rotY: Math.PI },
      { file: R + "house-tan-bungalow.glb", x: -47.0, z: -75.6, rotY: Math.PI },
      // added with Baylor Ave: homes and shops on the empty lots
      { file: R + "house-dark-two-story.glb", x: -65.4, z: -87.3, rotY: Math.PI / 2 },
      { file: H + "house-abandoned.glb", x: -53.5, z: -99.6 },
      { file: H + "house-dark.glb", x: -20.3, z: -99.6 },
      { file: R + "house-dark-two-story.glb", x: -15.8, z: -75.6, rotY: Math.PI },
      { file: R + "mr-phams.glb", x: -65, z: -57, rotY: Math.PI / 2 },
    ],
  },
  {
    // One block south of Blocc Boy: the industrial edge. The Lot Court's mural is
    // on Auto & Tires' west wall.
    name: "No Refund Road", z: 96.7,
    assets: [
      { file: R + "no-refund-road.glb", x: 0, z: 0 },
      { file: R + "westside-warehouse.glb", x: -38, z: 88.8 },
      { file: R + "lot-court.glb", x: -16.98, z: 88.8 },
      { file: R + "no-refund-auto.glb", x: -0.5, z: 88.8 },
      // added with Baylor Ave: homes and shops on the empty lots
      { file: R + "house-tan-bungalow.glb", x: -36, z: 106.6, rotY: Math.PI },
      { file: H + "house-dark.glb", x: -22, z: 107.4, rotY: Math.PI },
      { file: H + "house-abandoned.glb", x: -8, z: 107.4, rotY: Math.PI },
    ],
  },
  {
    // The Westside's own north-south street (docs/RESERVOIR_LAYOUT.md names it). It closes the open west ends of
    // Lil Bit Lane, Blocc Boy Blvd and No Refund Road. Its shops are blockouts until their pictures arrive.
    name: "Baylor Avenue", z: 38.3,
    assets: [
      { file: R + "baylor-ave.glb", x: 0, z: 0, rotY: Math.PI / 2 },
      { file: H + "house-dark.glb", x: -70.6, z: -19, rotY: Math.PI / 2 },
      { file: R + "house-tan-bungalow.glb", x: -70.0, z: -5.5, rotY: Math.PI / 2 },
      { file: H + "house-abandoned.glb", x: -70.6, z: 8, rotY: Math.PI / 2 },
      { file: R + "house-dark-two-story.glb", x: -70.6, z: 21.5, rotY: Math.PI / 2 },
      { file: R + "laundromat.glb", x: -67.2, z: 36.5, rotY: Math.PI / 2 },
      { file: R + "corner-flats.glb", x: -67.2, z: 52.7, rotY: Math.PI / 2 },
      { file: R + "check-cashing.glb", x: -67.2, z: 66, rotY: Math.PI / 2 },
      { file: H + "house-abandoned.glb", x: -70.6, z: 81, rotY: Math.PI / 2 },
      { file: H + "house-dark.glb", x: -70.6, z: 97, rotY: Math.PI / 2 },
    ],
  },
  // ---- Southside (Back Street territory): generated from art/southside/placement.json.
  ...SOUTH_STREETS,
  // South-West and South-East, either side of it: generated from art/southside/flanks.json.
  ...SOUTHWEST_STREETS,
  ...SOUTHEAST_STREETS,
  // ---- Eastside (Rio Gabriel, Gabriel's Angels territory): Gemini's manifest, placed at its district
  // origin east of Downtown (cityGeography.json, eastsideMap.ts).
  ...EAST_STREETS,
  ...KIRKWOOD_EL,
  ...DOWNTOWN_STREETS,
  ...NAWF_STREETS,
];
// Each train station loads with the street it stands on.
for (const s of STATION_HOUSES) STREETS.find((t) => t.name === s.street)!.assets.push(s.asset);
export const STRIP_ASSETS: Placed[] = STREETS.flatMap((s) => s.assets);
export interface StripNpc {
  id: string;
  file: string;
  /** Clip file played on a loop (in-place clips share the model's skeleton). */
  clip?: string;
  x: number; z: number; rotY: number; height: number;
}
const C = "assets/models/characters/";
export const STRIP_NPCS: StripNpc[] = [
  // Quanny is usually outside Lil Jay's, posted up and watching the block.
  { id: "quanny", file: C + "quanny.glb", clip: C + "quanny-idle.glb", x: 2.7, z: 1.5, rotY: 0.35, height: 1.8 },
];
export const STREET_LAMPS: [number, number, number][] = [
  [-38, 6.1, 2.3], [-20.5, 6.1, 2.3], [-5, 6.1, 2.3], [16.5, 6.1, 2.3],
  // Blocc Boy Blvd
  [-22, 6.1, 49.4], [-6.5, 6.1, 49.4], [-12, 6.3, 56.0],
  // Big Mouth Blvd and No Refund Road
  [-34, 6.1, -39.2], [-16, 6.1, -39.2], [-30, 6.1, 93.4], [-14, 6.1, 93.4],
  // Dirty Money Drive
  [-34, 6.1, -90.6], [-16, 6.1, -90.6],
  // Baylor Ave
  [-55.8, 6.1, 78], [-55.8, 6.1, 38], [-55.8, 6.1, 18], [-55.8, 6.1, -10],
  // Southside: the lamp heads on the south side of each street (art/southside/streets.json lights_s)
  [30, 6.1, 158.0], [54, 6.1, 158.0], [78, 6.1, 158.0], [102, 6.1, 158.0], [126, 6.1, 158.0], [150, 6.1, 158.0], [174, 6.1, 158.0],
  [30, 6.1, 206.0], [54, 6.1, 206.0], [78, 6.1, 206.0], [102, 6.1, 206.0], [126, 6.1, 206.0], [150, 6.1, 206.0], [174, 6.1, 206.0],
  [30, 6.1, 254.0], [54, 6.1, 254.0], [78, 6.1, 254.0], [102, 6.1, 254.0], [126, 6.1, 254.0], [150, 6.1, 254.0], [174, 6.1, 254.0],
  [30, 6.1, 302.0], [54, 6.1, 302.0], [78, 6.1, 302.0], [102, 6.1, 302.0], [126, 6.1, 302.0], [150, 6.1, 302.0], [174, 6.1, 302.0],
  [30, 6.1, 350.0], [54, 6.1, 350.0], [78, 6.1, 350.0], [102, 6.1, 350.0], [126, 6.1, 350.0], [150, 6.1, 350.0], [174, 6.1, 350.0],
  // Eastside: the lamp heads on the south side of each street (art/eastside/streets.json lights_s)
  ...EAST_LAMPS,
  ...FLANK_LAMPS,
  ...CENTRAL_LAMPS,
  ...STATION_HOUSES.flatMap((s) => s.lamps),
];
export const START = { eye: [12.5, 2.3, 10.5], target: [-1.5, 2.4, 0.5] };
/** Where the developer camera's target may go: the built districts. */
export const BOUNDS = { x0: CITY_BUILT_BOUNDS.x0, x1: CITY_BUILT_BOUNDS.x1, z0: CITY_BUILT_BOUNDS.z0, z1: 372 };
