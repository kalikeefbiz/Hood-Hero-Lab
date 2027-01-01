// Shops you walk into off the street: no loading screen, the room stands inside the building's own walls.
// Plain data, so the map, the simulation's paths, the camera and the tests all read the same room.
// Adding another shop: docs/INTERIORS.md.
import type { Rect } from "../cityMap";
import LIL_JAYS from "../generated/lilJaysInterior.json";

/** Something overhead that hides the player from the camera but that people walk under. */
export interface Overhang extends Rect {
  /** Height of its underside, metres. */
  from: number;
  top: number;
}

export interface Interior {
  id: string;
  /** The game location whose card opens at the counter. */
  locationId: string;
  /** The building's own model (layout.ts), whose door opens. */
  building: string;
  /** The room's model, drawn in the same place as the building. */
  model: string;
  /** Inside faces of the walls, and the ceiling. */
  room: { x0: number; x1: number; z0: number; z1: number; ceiling: number };
  /** The doorway: its opening, its height, the wall it goes through, and which side the hinge is on. */
  door: { x0: number; x1: number; z0: number; z1: number; top: number; hinge: "x0" | "x1" };
  /** Painted shop windows, cleared while the room behind them is there to see. */
  windows: { x0: number; x1: number; y0: number; y1: number }[];
  /** Where the customer stands to buy. */
  counter: { x: number; z: number; radius: number };
  /** Who works the counter and their way there from the door (the last point is where they stand). */
  staff: { characterId: string; path: [number, number][]; facing: number; from: number; to: number };
  /** Baked light is stored divided by this. */
  light: number;
  /** The building's walls with the doorway left open, then the furniture. */
  walls: Rect[];
  overhangs: Overhang[];
}

export const INTERIORS: readonly Interior[] = [
  {
    id: "lil-jays",
    locationId: "reservoir.lil-jays",
    building: "assets/strip/lil-jays.glb",
    model: "assets/strip/lil-jays-inside.glb",
    room: { x0: -3.7, x1: 3.7, z0: -9, z1: -0.25, ceiling: 3.05 },
    door: { x0: -0.597, x1: 0.573, z0: -0.25, z1: 0.06, top: 2.22, hinge: "x1" },
    windows: [{ x0: -3.24, x1: -0.76, y0: 0.78, y1: 2.54 }, { x0: 0.75, x1: 3.24, y0: 0.78, y1: 2.54 }],
    counter: { x: 0.1, z: -6.25, radius: 1.7 },
    // In the building until the light goes: the engine sells here in the daytime only.
    staff: { characterId: "mr-lewis", path: [[0, -1.2], [2.35, -6.2], [2.35, -8.1], [0.1, -8.1]], facing: 0, from: 330, to: 1140 },
    light: LIL_JAYS.light,
    walls: [
      { id: "lil-jays", x0: 0.573, x1: 4.79, z0: -0.25, z1: 0.06 },
      { id: "lil-jays-front-west", x0: -4.04, x1: -0.597, z0: -0.25, z1: 0.06 },
      { id: "lil-jays-west", x0: -4.04, x1: -3.7, z0: -10.05, z1: 0.06 },
      { id: "lil-jays-east", x0: 3.7, x1: 4.79, z0: -10.05, z1: 0.06 },
      { id: "lil-jays-back", x0: -4.04, x1: 4.79, z0: -10.05, z1: -9 },
      ...LIL_JAYS.solids,
    ],
    overhangs: [
      { id: "lil-jays-awning", x0: -4.04, x1: 4.79, z0: 0, z1: 0.95, from: 2.6, top: 3.4 },
      { id: "lil-jays-over-door", x0: -0.597, x1: 0.573, z0: -0.25, z1: 0.06, from: 2.22, top: 7.5 },
    ],
  },
];

export const INTERIOR_WALLS: Rect[] = INTERIORS.flatMap((i) => i.walls);
export const OVERHANGS: readonly Overhang[] = [
  ...INTERIORS.flatMap((i) => i.overhangs),
  { id: "central-canopy", x0: 123, x1: 135, z0: 17.36, z1: 21, from: 3.52, top: 5.25 },
  { id: "central-lintel", x0: 126, x1: 132, z0: 20.2, z1: 21.1, from: 3.24, top: 13 },
];
export const interiorOf = (locationId: string | null) => INTERIORS.find((i) => i.locationId === locationId);

/** The shop whose room or doorway (x, z) is in. */
export function interiorAt(x: number, z: number): Interior | undefined {
  return INTERIORS.find(({ room: r, door: d }) =>
    (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) || (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1));
}
