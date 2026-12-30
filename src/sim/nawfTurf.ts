// Who holds each of the Nawf's 48 blocks: Vesper's territory map (docs/NAWF_TERRITORY.md has the reason for each).
// To move a block to the other crew, change its letter in ROWS. Nothing else has to change.
import type { FactionId } from "../core/GameState";
import type { BlockVibe, KindWeights, TurfBlock } from "./hoodProfiles";

/** Road centerlines, west to east and north to south. */
const X = [-82, -40, 10.3, 60, 106, 152, 204, 260, 310], Z = [-378, -344, -300, -252, -210, -162, -118];

/** B: Blips. M: Mudgang. BM and MB: contested, the first one's claim named first. */
type Hold = "B" | "M" | "BM" | "MB";
type Cell = readonly [hold: Hold, vibe: BlockVibe, label: string, id?: string];
/** North End, Nawf Avenue, Union, Mason, Freeman and Kirkwood North; eight blocks each, from the west. */
const ROWS: readonly (readonly Cell[])[] = [
  [
    ["B", "industrial", "West freight"], ["B", "residential", "West walk-ups"], ["B", "residential", "Tower approach"], ["B", "projects", "North tower"],
    ["B", "industrial", "Rail freight"], ["B", "residential", "East walk-ups"], ["B", "residential", "Shop flats"], ["B", "industrial", "East freight"],
  ],
  [
    ["B", "residential", "Wood & Vern"], ["B", "industrial", "Freight yard"], ["B", "residential", "Stair approach"], ["BM", "transit", "Nawf Ave Stn", "station-corridor"],
    ["B", "plaza", "Ball court"], ["B", "residential", "Tower flats"], ["B", "commercial", "Union Hardware", "blips-east"], ["B", "residential", "East passage"],
  ],
  [
    ["B", "projects", "West Projects"], ["B", "plaza", "Playground", "blips-west"], ["B", "commercial", "Northside Gym"], ["BM", "residential", "Station flats"],
    ["MB", "plaza", "Union green"], ["BM", "projects", "Union tower"], ["MB", "residential", "Bend houses"], ["MB", "industrial", "East depot"],
  ],
  [
    ["BM", "residential", "West walk-up"], ["MB", "commercial", "Martínez"], ["BM", "plaza", "Four-way green"], ["BM", "frontline", "Mason St Deli", "frontline-mason"],
    ["M", "commercial", "Soto Auto"], ["MB", "plaza", "Playground"], ["M", "projects", "East tower"], ["M", "plaza", "Garden"],
  ],
  [
    ["M", "civic", "Civic corner"], ["M", "residential", "Freeman stoops"], ["BM", "frontline", "Bodega + wall"], ["M", "plaza", "Ball court"],
    ["M", "residential", "Freeman flats"], ["M", "projects", "Deli tower"], ["M", "projects", "Market tower"], ["M", "residential", "Market flats"],
  ],
  [
    ["M", "plaza", "Court green"], ["M", "linkup", "The Court", "muds-west"], ["M", "commercial", "Kirkwood Grocery"], ["M", "commercial", "Fish & Chips"],
    ["M", "commercial", "Barbershop"], ["M", "commercial", "River Deli", "muds-east"], ["M", "commercial", "B & G Liquors"], ["M", "commercial", "Street market"],
  ],
];

/** How rough each kind of place is by day, how much more at night, how much its crews are around, and who else is. */
const PLACES: Partial<Record<BlockVibe, { rough: number; night: number; crew: number; others: KindWeights }>> = {
  projects: { rough: 0.42, night: 0.3, crew: 2.1, others: { resident: 1.2, youth: 1.3, hustler: 1.5, unhoused: 1.2 } },
  residential: { rough: 0.36, night: 0.28, crew: 1.5, others: { resident: 1.5, elder: 1.2, worker: 1.1, youth: 1.15, hustler: 1.1 } },
  industrial: { rough: 0.38, night: 0.3, crew: 1.2, others: { worker: 1.8, unhoused: 1.4, hustler: 1.2, resident: 0.7, shopper: 0.4 } },
  commercial: { rough: 0.34, night: 0.3, crew: 1.6, others: { shopper: 1.6, worker: 1.3, resident: 1.2, hustler: 1.2 } },
  plaza: { rough: 0.36, night: 0.32, crew: 1.8, others: { youth: 1.6, resident: 1.2, hustler: 1.4, unhoused: 1.3 } },
  civic: { rough: 0.28, night: 0.28, crew: 0.9, others: { resident: 1.3, elder: 1.3, youth: 1.3, worker: 1.2, hustler: 0.6 } },
  linkup: { rough: 0.46, night: 0.3, crew: 2.2, others: { resident: 1.1, youth: 1.35, hustler: 1.7, unhoused: 1.2 } },
  transit: { rough: 0.34, night: 0.34, crew: 1, others: { commuter: 2.2, worker: 1.7, shopper: 1.2, hustler: 1.1 } },
  frontline: { rough: 0.54, night: 0.34, crew: 1.8, others: { hustler: 2.2, unhoused: 1.5, elder: 0.3, shopper: 0.4 } },
};

export const NAWF_TURF: readonly TurfBlock[] = ROWS.flatMap((row, r) => row.map(([hold, vibe, label, id], c): TurfBlock => {
  const crews = [...hold].map((h): FactionId => (h === "B" ? "blips" : "muds")), { rough, night, crew, others } = PLACES[vibe]!;
  return {
    id: `nawf:${id ?? `${r}-${c}`}`, hood: "nawf", label, vibe,
    bounds: { x0: X[c], x1: X[c + 1], z0: Z[r], z1: Z[r + 1] },
    controller: crews[0], contestedWith: crews[1] ?? null,
    baseRoughness: rough, nightRoughnessBoost: night,
    kindBias: { ...others, blips: crews.includes("blips") ? crew : 0, muds: crews.includes("muds") ? crew : 0 },
  };
}));
