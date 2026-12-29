// Swappable hood demographic profiles, street-level micro-grain, and block-level gang turf
// for G6 Stage 3 ("You can tell which hood you are in from the people").
//
// SINGLE DATA SOURCE FOR BLOCK TURF:
// Keep which block belongs to which faction right here in `DEFAULT_TURF_BLOCKS` (and inject
// overrides via `BlockDangerField` / `StreetCrowdSim` options) so Keith/Vesper's final Nawf
// territory layout can be swapped in with a single data edit — zero simulation logic changes.
//
// Canon reference: docs/CANON_BIBLE.md, docs/RESERVOIR_CANON.md, docs/handoff/gemini-living-stixx.md.
// Police note (docs/handoff/gemini-police-and-crowd.md): unnamed crowds NEVER spawn `"police"`;
// Vesper's police roster owns police presence.
import type { FactionId } from "../core/GameState";
import { inBounds, type Bounds, type GeoDistrictId } from "../strip/cityGeography";
import { SOUTH_NPC_DOORS } from "../strip/southDoors";
import type { SeededRng } from "./rng";
import type { StreetPersonKind } from "./streetTypes";

export type BlockVibe =
  | "commercial"
  | "residential"
  | "industrial"
  | "linkup"
  | "projects"
  | "frontline"
  | "civic"
  | "plaza"
  | "transit"
  | "worn_fringe";

export type TimeBucket = "morning" | "midday" | "afternoon" | "evening" | "night";

export type KindWeights = Partial<Record<StreetPersonKind, number>>;

export interface TurfBlock {
  id: string;
  hood: GeoDistrictId;
  label: string;
  bounds: Bounds;
  /** Controlling faction for this block, or null for neutral / civic / unaligned ground. */
  controller: FactionId | null;
  /** Optional rival contesting this exact block (e.g. Blips vs. Mudgang frontline in The Nawf). */
  contestedWith?: FactionId | null;
  /** Baseline daytime roughness [0..1]: higher = rougher corners, more street activity, less casual strolling. */
  baseRoughness: number;
  /** Additional roughness added across dusk -> deep night [0..1]. */
  nightRoughnessBoost: number;
  vibe: BlockVibe;
  /** Optional street-level demographic weight multipliers on top of hood baseline. */
  kindBias?: KindWeights;
}

export interface RoughAnchor {
  id: string;
  hood: GeoDistrictId;
  x: number;
  z: number;
  radius: number;
  /** Extra local roughness [0..0.35] right around this corner / bando / liquor stoop. */
  roughBoost: number;
  /** True for boarded houses / burn barrels / under-el spots where unhoused neighbors shelter. */
  shelterSpot: boolean;
  /** True for active hustle / link-up corners (liquor stores, bandos, burn barrel, Lil Bit strip). */
  hustleCorner: boolean;
  label: string;
}

/**
 * Swappable block-level territory & street-grain table covering all seven built districts.
 *
 * NOTE ON THE NAWF: Keith/Vesper's final block-by-block Blips/Mudgang map is in design.
 * This default layout reflects current canon & storyCast anchors (Blips NW projects + upper
 * Nawf Ave, Mudgang Freeman Blvd / The Court / SE shops, contested Mason & Union frontline)
 * and is kept as pure data so it can be replaced in one edit.
 */
export const DEFAULT_TURF_BLOCKS: readonly TurfBlock[] = [
  // ------------------------------------------------------------------ The Reservoir (Blocc Boys)
  {
    id: "res:dirty-money",
    hood: "reservoir",
    label: "Dirty Money Dr",
    bounds: { x0: -82, x1: 28, z0: -118, z1: -61 },
    controller: "blocks",
    baseRoughness: 0.14,
    nightRoughnessBoost: 0.16,
    vibe: "residential",
    kindBias: { resident: 2.0, elder: 2.3, shopper: 1.4, youth: 1.0, worker: 0.75, blocks: 0.30, hustler: 0.08, unhoused: 0.18 },
  },
  {
    id: "res:big-mouth",
    hood: "reservoir",
    label: "Big Mouth Blvd",
    bounds: { x0: -82, x1: 28, z0: -61, z1: -14 },
    controller: "blocks",
    baseRoughness: 0.40,
    nightRoughnessBoost: 0.28,
    vibe: "worn_fringe",
    kindBias: { unhoused: 2.2, hustler: 1.5, blocks: 1.2, resident: 0.9, shopper: 0.35 },
  },
  {
    id: "res:lil-bit",
    hood: "reservoir",
    label: "Lil Bit Lane",
    bounds: { x0: -82, x1: 28, z0: -14, z1: 30 },
    controller: "blocks",
    baseRoughness: 0.44,
    nightRoughnessBoost: 0.30,
    vibe: "linkup",
    kindBias: { blocks: 1.85, hustler: 2.1, youth: 1.25, unhoused: 1.2, elder: 0.55, shopper: 0.7 },
  },
  {
    id: "res:blocc-boy",
    hood: "reservoir",
    label: "Blocc Boy Blvd",
    bounds: { x0: -82, x1: 28, z0: 30, z1: 75 },
    controller: "blocks",
    baseRoughness: 0.18,
    nightRoughnessBoost: 0.20,
    vibe: "commercial",
    kindBias: { shopper: 1.7, resident: 1.35, worker: 1.2, elder: 1.25, blocks: 0.85, hustler: 0.35 },
  },
  {
    id: "res:no-refund",
    hood: "reservoir",
    label: "No Refund Rd",
    bounds: { x0: -82, x1: 28, z0: 75, z1: 112 },
    controller: "blocks",
    baseRoughness: 0.24,
    nightRoughnessBoost: 0.26,
    vibe: "industrial",
    kindBias: { worker: 1.9, youth: 1.35, blocks: 1.0, unhoused: 0.9, shopper: 0.45 },
  },

  // ------------------------------------------------------------------ Downtown (No gang controller)
  {
    id: "dt:north-docks",
    hood: "downtown",
    label: "Downtown North & Docks",
    bounds: { x0: 28, x1: 184, z0: -118, z1: -48 },
    controller: null,
    baseRoughness: 0.14,
    nightRoughnessBoost: 0.18,
    vibe: "industrial",
    kindBias: { worker: 2.1, commuter: 1.3, unhoused: 0.9, shopper: 0.5 },
  },
  {
    id: "dt:civic-core",
    hood: "downtown",
    label: "Civic Plaza & City Hall",
    bounds: { x0: 28, x1: 184, z0: -48, z1: 52 },
    controller: null,
    baseRoughness: 0.06,
    nightRoughnessBoost: 0.10,
    vibe: "civic",
    kindBias: { commuter: 1.7, worker: 1.5, shopper: 1.3, resident: 0.8, hustler: 0.0, unhoused: 0.35 },
  },
  {
    id: "dt:south-promenade",
    hood: "downtown",
    label: "Market & South Promenade",
    bounds: { x0: 28, x1: 184, z0: 52, z1: 112 },
    controller: null,
    baseRoughness: 0.10,
    nightRoughnessBoost: 0.14,
    vibe: "transit",
    kindBias: { commuter: 1.6, shopper: 1.5, worker: 1.2, resident: 1.0, hustler: 0.05 },
  },

  // ------------------------------------------------------------------ Rio Gabriel (Gabriel's Angels)
  {
    id: "rio:santa-rosa",
    hood: "rio",
    label: "Santa Rosa St",
    bounds: { x0: 184, x1: 310, z0: -116, z1: -61 },
    controller: "angels",
    baseRoughness: 0.12,
    nightRoughnessBoost: 0.14,
    vibe: "residential",
    kindBias: { resident: 1.6, elder: 1.8, youth: 1.1, angels: 0.75, hustler: 0.1, unhoused: 0.15 },
  },
  {
    id: "rio:mercado",
    hood: "rio",
    label: "Mercado St",
    bounds: { x0: 184, x1: 310, z0: -61, z1: -14 },
    controller: "angels",
    baseRoughness: 0.16,
    nightRoughnessBoost: 0.16,
    vibe: "commercial",
    kindBias: { shopper: 1.7, resident: 1.5, elder: 1.5, worker: 1.1, angels: 0.9, hustler: 0.15 },
  },
  {
    id: "rio:cerveza",
    hood: "rio",
    label: "Cerveza Blvd",
    bounds: { x0: 184, x1: 310, z0: -14, z1: 30 },
    controller: "angels",
    baseRoughness: 0.24,
    nightRoughnessBoost: 0.22,
    vibe: "plaza",
    kindBias: { resident: 1.4, shopper: 1.4, youth: 1.35, angels: 1.6, worker: 1.1, hustler: 0.45 },
  },
  {
    id: "rio:lorena",
    hood: "rio",
    label: "Lorena Rd",
    bounds: { x0: 184, x1: 310, z0: 30, z1: 75 },
    controller: "angels",
    baseRoughness: 0.15,
    nightRoughnessBoost: 0.16,
    vibe: "residential",
    kindBias: { resident: 1.6, elder: 1.5, youth: 1.2, angels: 1.0, hustler: 0.15 },
  },
  {
    id: "rio:guapa",
    hood: "rio",
    label: "Guapa Rd",
    bounds: { x0: 184, x1: 310, z0: 75, z1: 114 },
    controller: "angels",
    baseRoughness: 0.28,
    nightRoughnessBoost: 0.24,
    vibe: "industrial",
    kindBias: { worker: 1.7, angels: 1.25, hustler: 0.8, unhoused: 0.7 },
  },

  // ------------------------------------------------------------------ Southside (Back Street)
  {
    id: "south:mercy",
    hood: "south",
    label: "Mercy St",
    bounds: { x0: -2, x1: 184, z0: 112, z1: 178 },
    controller: "backstreet",
    baseRoughness: 0.36,
    nightRoughnessBoost: 0.26,
    vibe: "worn_fringe",
    kindBias: { resident: 1.1, backstreet: 1.2, unhoused: 1.7, hustler: 1.3 },
  },
  {
    id: "south:no-love",
    hood: "south",
    label: "No Love Lane & Towers",
    bounds: { x0: -2, x1: 184, z0: 178, z1: 228 },
    controller: "backstreet",
    baseRoughness: 0.34,
    nightRoughnessBoost: 0.26,
    vibe: "projects",
    kindBias: { resident: 1.4, youth: 1.5, elder: 1.1, backstreet: 1.45, worker: 1.0, hustler: 1.1 },
  },
  {
    id: "south:back-street",
    hood: "south",
    label: "Back Street Blvd",
    bounds: { x0: -2, x1: 184, z0: 228, z1: 276 },
    controller: "backstreet",
    baseRoughness: 0.46,
    nightRoughnessBoost: 0.30,
    vibe: "linkup",
    kindBias: { backstreet: 1.9, hustler: 2.0, youth: 1.4, unhoused: 1.6, elder: 0.6 },
  },
  {
    id: "south:hard-times",
    hood: "south",
    label: "Hard Times Rd",
    bounds: { x0: -2, x1: 184, z0: 276, z1: 324 },
    controller: "backstreet",
    baseRoughness: 0.48,
    nightRoughnessBoost: 0.32,
    vibe: "worn_fringe",
    kindBias: { hustler: 2.1, backstreet: 1.6, unhoused: 1.8, shopper: 0.8, elder: 0.55 },
  },
  {
    id: "south:last-chance",
    hood: "south",
    label: "Last Chance Ave",
    bounds: { x0: -2, x1: 184, z0: 324, z1: 378 },
    controller: "backstreet",
    baseRoughness: 0.42,
    nightRoughnessBoost: 0.28,
    vibe: "worn_fringe",
    kindBias: { resident: 1.1, unhoused: 1.9, hustler: 1.4, backstreet: 1.2 },
  },

  // ------------------------------------------------------------------ South-West (Reservoir/Southside blend)
  {
    id: "sw:north",
    hood: "southwest",
    label: "West Mercy & No Love",
    bounds: { x0: -82, x1: -2, z0: 112, z1: 228 },
    controller: "blocks",
    baseRoughness: 0.32,
    nightRoughnessBoost: 0.26,
    vibe: "worn_fringe",
    kindBias: { resident: 1.2, unhoused: 1.6, blocks: 1.1, backstreet: 0.8, worker: 1.1 },
  },
  {
    id: "sw:south",
    hood: "southwest",
    label: "West Back Street & Ball Court",
    bounds: { x0: -82, x1: -2, z0: 228, z1: 378 },
    controller: "backstreet",
    baseRoughness: 0.36,
    nightRoughnessBoost: 0.26,
    vibe: "worn_fringe",
    kindBias: { youth: 1.4, resident: 1.2, backstreet: 1.2, blocks: 0.7, unhoused: 1.5, hustler: 1.1 },
  },

  // ------------------------------------------------------------------ South-East (Rio/Southside blend)
  {
    id: "se:north",
    hood: "southeast",
    label: "East Mercy Market & Park",
    bounds: { x0: 184, x1: 310, z0: 114, z1: 245 },
    controller: "angels",
    baseRoughness: 0.22,
    nightRoughnessBoost: 0.20,
    vibe: "commercial",
    kindBias: { shopper: 1.5, resident: 1.4, elder: 1.3, youth: 1.3, angels: 0.9, backstreet: 0.6 },
  },
  {
    id: "se:south",
    hood: "southeast",
    label: "South-East School & Hard Times",
    bounds: { x0: 184, x1: 310, z0: 245, z1: 378 },
    controller: "backstreet",
    baseRoughness: 0.28,
    nightRoughnessBoost: 0.24,
    vibe: "residential",
    kindBias: { resident: 1.3, youth: 1.4, worker: 1.2, backstreet: 1.0, angels: 0.6, unhoused: 0.9 },
  },

  // ------------------------------------------------------------------ The Nawf (Blips vs. Mudgang — SWAPPABLE)
  {
    id: "nawf:station-corridor",
    hood: "nawf",
    label: "Nawf Ave Station Corridor",
    bounds: { x0: 56, x1: 154, z0: -378, z1: -292 },
    controller: "blips",
    contestedWith: "muds",
    baseRoughness: 0.34,
    nightRoughnessBoost: 0.34,
    vibe: "transit",
    kindBias: { commuter: 2.2, worker: 1.7, shopper: 1.2, blips: 1.3, muds: 0.6, hustler: 1.1 },
  },
  {
    id: "nawf:blips-west",
    hood: "nawf",
    label: "Nawf Projects West (Blips)",
    bounds: { x0: -82, x1: 56, z0: -378, z1: -250 },
    controller: "blips",
    baseRoughness: 0.44,
    nightRoughnessBoost: 0.30,
    vibe: "projects",
    kindBias: { blips: 2.2, muds: 0.0, resident: 1.2, youth: 1.3, hustler: 1.6, unhoused: 1.2 },
  },
  {
    id: "nawf:blips-east",
    hood: "nawf",
    label: "Upper Nawf East (Blips)",
    bounds: { x0: 154, x1: 310, z0: -378, z1: -250 },
    controller: "blips",
    baseRoughness: 0.40,
    nightRoughnessBoost: 0.28,
    vibe: "projects",
    kindBias: { blips: 1.9, muds: 0.0, resident: 1.2, worker: 1.2, commuter: 1.1, hustler: 1.3 },
  },
  {
    id: "nawf:frontline-mason",
    hood: "nawf",
    label: "Mason & Union Frontline",
    bounds: { x0: -82, x1: 310, z0: -250, z1: -205 },
    controller: "blips",
    contestedWith: "muds",
    baseRoughness: 0.54,
    nightRoughnessBoost: 0.34,
    vibe: "frontline",
    kindBias: { blips: 1.8, muds: 1.8, hustler: 2.2, unhoused: 1.5, elder: 0.3, shopper: 0.4 },
  },
  {
    id: "nawf:muds-west",
    hood: "nawf",
    label: "Freeman Blvd & The Court (Mudgang)",
    bounds: { x0: -82, x1: 154, z0: -205, z1: -118 },
    controller: "muds",
    baseRoughness: 0.46,
    nightRoughnessBoost: 0.30,
    vibe: "linkup",
    kindBias: { muds: 2.2, blips: 0.0, resident: 1.1, youth: 1.35, hustler: 1.7, unhoused: 1.2 },
  },
  {
    id: "nawf:muds-east",
    hood: "nawf",
    label: "Nawf Deli, Liquors & Market (Mudgang)",
    bounds: { x0: 154, x1: 310, z0: -205, z1: -118 },
    controller: "muds",
    baseRoughness: 0.38,
    nightRoughnessBoost: 0.30,
    vibe: "commercial",
    kindBias: { muds: 1.8, blips: 0.0, shopper: 1.5, worker: 1.3, resident: 1.2, hustler: 1.4 },
  },
];

/**
 * Physical rough-ground anchors derived from real map landmarks + vacant/bando doors in `southDoors.ts`.
 * No hand-invented coordinates: anchors come from existing map spots, corners, and boarded buildings.
 */
export const DEFAULT_ROUGH_ANCHORS: readonly RoughAnchor[] = (() => {
  const anchors: RoughAnchor[] = [
    // Reservoir rough / hustle corners
    { id: "rough:lil-bit-west", hood: "reservoir", x: -18, z: 8, radius: 18, roughBoost: 0.16, shelterSpot: false, hustleCorner: true, label: "Lil Bit Lane west link-up" },
    { id: "rough:big-mouth-boarded", hood: "reservoir", x: -24, z: -36, radius: 22, roughBoost: 0.18, shelterSpot: true, hustleCorner: true, label: "Big Mouth boarded strip" },
    { id: "rough:water-tower", hood: "reservoir", x: -50, z: -36, radius: 16, roughBoost: 0.14, shelterSpot: true, hustleCorner: false, label: "Water tower edge" },
    // Southside rough / hustle corners
    { id: "rough:lot-barrel", hood: "south", x: 96, z: 269.6, radius: 18, roughBoost: 0.22, shelterSpot: true, hustleCorner: true, label: "The Lot burn barrel" },
    { id: "rough:backstreet-liquor", hood: "south", x: 51.4, z: 305.6, radius: 16, roughBoost: 0.20, shelterSpot: false, hustleCorner: true, label: "Back Street Liquor corner" },
    { id: "rough:food-mart-corner", hood: "south", x: 30, z: 306, radius: 14, roughBoost: 0.14, shelterSpot: false, hustleCorner: true, label: "Southside Food Mart corner" },
    // Rio Gabriel edge
    { id: "rough:rio-liquor", hood: "rio", x: 239.8, z: 4, radius: 12, roughBoost: 0.10, shelterSpot: false, hustleCorner: true, label: "Cerveza liquor corner" },
    // The Nawf hotspots
    { id: "rough:nawf-memorial", hood: "nawf", x: 16.9, z: -196.75, radius: 18, roughBoost: 0.18, shelterSpot: false, hustleCorner: true, label: "Nawf Memorial Wall" },
    { id: "rough:nawf-bg-liquors-w", hood: "nawf", x: 165.6, z: -153.12, radius: 16, roughBoost: 0.20, shelterSpot: true, hustleCorner: true, label: "B & G Liquors corner" },
    { id: "rough:nawf-bg-liquors-e", hood: "nawf", x: 234.78, z: -153.12, radius: 16, roughBoost: 0.18, shelterSpot: false, hustleCorner: true, label: "B & G Liquors east corner" },
    { id: "rough:nawf-projects-w", hood: "nawf", x: -63.35, z: -276, radius: 22, roughBoost: 0.16, shelterSpot: true, hustleCorner: true, label: "Nawf Projects west" },
    { id: "rough:nawf-mason-spine", hood: "nawf", x: 73.85, z: -225, radius: 24, roughBoost: 0.22, shelterSpot: false, hustleCorner: true, label: "Mason St frontline" },
  ];

  // Auto-derive boarded / vacant / bando anchors directly from Claude's southDoors.ts.
  for (const d of SOUTH_NPC_DOORS) {
    if (d.kind !== "vacant") continue;
    const isBando = d.label.toLowerCase().includes("bando");
    anchors.push({
      id: `rough:vacant:${d.id}`,
      hood: d.hood,
      x: d.x,
      z: d.z,
      radius: isBando ? 15 : 11,
      roughBoost: isBando ? 0.18 : 0.10,
      shelterSpot: true,
      hustleCorner: isBando,
      label: d.label,
    });
  }
  return anchors;
})();

/** Maps an hour of day [0..24) to a coarse time-of-day demographic bucket. */
export function timeBucketForHour(hourOfDay: number): TimeBucket {
  const h = ((hourOfDay % 24) + 24) % 24;
  if (h >= 5.5 && h < 9.5) return "morning";
  if (h >= 9.5 && h < 14.5) return "midday";
  if (h >= 14.5 && h < 18.5) return "afternoon";
  if (h >= 18.5 && h < 22) return "evening";
  return "night";
}

/**
 * Base demographic weights per hood and time bucket.
 *
 * Notice:
 * - Zero `"police"` entries — Vesper's police roster owns police presence.
 * - Distinct, recognizable hood silhouettes even with buildings hidden (Stage 3 test):
 *   - Reservoir: neighbors, elders, workers, local Blocc Boys, modest hustlers/unhoused on rough blocks.
 *   - Southside: Towers families, youth, Back Street, hustlers & unhoused around bandos/Lot.
 *   - Rio Gabriel: strongest family/elder/shopper plaza life + Angels at ease.
 *   - The Nawf: dense daytime commuters & bodega shoppers + Blips/Mudgang + hustlers; shifts sparse/tense at night.
 *   - Downtown: commuters, office/dock workers, shoppers by day; thin workers/unhoused at night; zero gang posting.
 *   - South-West / South-East: blend their adjacent hoods without inventing lore.
 */
export const HOOD_DEMOGRAPHICS: Readonly<Record<GeoDistrictId, Readonly<Record<TimeBucket, KindWeights>>>> = {
  reservoir: {
    morning: { worker: 28, resident: 26, elder: 14, shopper: 12, commuter: 8, blocks: 6, youth: 4, unhoused: 4, hustler: 2 },
    midday: { resident: 24, shopper: 22, elder: 14, worker: 16, blocks: 10, youth: 6, unhoused: 5, hustler: 4 },
    afternoon: { resident: 22, youth: 18, shopper: 16, worker: 14, blocks: 12, elder: 10, hustler: 6, unhoused: 5 },
    evening: { resident: 22, blocks: 18, youth: 14, hustler: 12, shopper: 8, worker: 8, elder: 6, unhoused: 7 },
    night: { blocks: 24, hustler: 22, unhoused: 16, resident: 14, worker: 12, youth: 6 },
  },
  south: {
    morning: { worker: 24, resident: 24, youth: 12, elder: 10, commuter: 8, backstreet: 10, unhoused: 7, hustler: 5 },
    midday: { resident: 22, youth: 16, shopper: 14, worker: 14, backstreet: 14, elder: 8, hustler: 8, unhoused: 7 },
    afternoon: { youth: 20, resident: 18, backstreet: 18, hustler: 12, worker: 10, shopper: 10, elder: 6, unhoused: 8 },
    evening: { backstreet: 24, hustler: 18, resident: 16, youth: 14, unhoused: 10, worker: 6, elder: 4 },
    night: { backstreet: 28, hustler: 26, unhoused: 18, resident: 10, worker: 8, youth: 6 },
  },
  rio: {
    morning: { worker: 24, resident: 26, elder: 18, shopper: 16, youth: 8, angels: 6, commuter: 4, unhoused: 1 },
    midday: { shopper: 24, resident: 24, elder: 18, worker: 14, angels: 10, youth: 8, unhoused: 1, hustler: 2 },
    afternoon: { resident: 24, shopper: 20, youth: 16, elder: 14, angels: 14, worker: 10, hustler: 2, unhoused: 1 },
    evening: { resident: 26, angels: 18, elder: 14, youth: 14, shopper: 14, worker: 6, hustler: 4, unhoused: 2 },
    night: { angels: 26, resident: 20, worker: 16, hustler: 12, youth: 10, unhoused: 6 },
  },
  nawf: {
    morning: { commuter: 28, worker: 24, resident: 18, shopper: 12, blips: 6, muds: 6, youth: 4, unhoused: 4, hustler: 3 },
    midday: { commuter: 20, shopper: 18, resident: 16, worker: 14, blips: 10, muds: 10, youth: 8, hustler: 7, unhoused: 5 },
    afternoon: { commuter: 16, youth: 16, resident: 14, shopper: 14, blips: 13, muds: 13, hustler: 10, worker: 8, unhoused: 6 },
    evening: { blips: 18, muds: 18, hustler: 18, resident: 12, commuter: 10, youth: 10, unhoused: 8, worker: 6 },
    night: { blips: 22, muds: 22, hustler: 24, unhoused: 14, worker: 10, commuter: 6, resident: 4 },
  },
  downtown: {
    morning: { commuter: 44, worker: 34, shopper: 12, resident: 6, elder: 2, unhoused: 2 },
    midday: { commuter: 30, worker: 28, shopper: 28, resident: 8, elder: 4, unhoused: 2 },
    afternoon: { commuter: 34, shopper: 26, worker: 24, resident: 10, elder: 4, unhoused: 2 },
    evening: { commuter: 26, worker: 24, shopper: 22, resident: 16, youth: 6, unhoused: 6 },
    night: { worker: 36, commuter: 24, resident: 18, unhoused: 16, youth: 6 },
  },
  southwest: {
    morning: { worker: 26, resident: 25, elder: 12, youth: 9, shopper: 10, blocks: 5, backstreet: 5, unhoused: 6, hustler: 3 },
    midday: { resident: 23, shopper: 18, worker: 15, youth: 12, elder: 11, blocks: 6, backstreet: 6, unhoused: 6, hustler: 5 },
    afternoon: { resident: 20, youth: 18, worker: 12, shopper: 13, backstreet: 9, blocks: 8, elder: 8, hustler: 8, unhoused: 7 },
    evening: { resident: 19, backstreet: 13, blocks: 11, hustler: 14, youth: 14, unhoused: 9, worker: 7, elder: 5 },
    night: { backstreet: 16, blocks: 14, hustler: 22, unhoused: 17, resident: 12, worker: 10, youth: 6 },
  },
  southeast: {
    morning: { worker: 24, resident: 25, elder: 14, shopper: 14, youth: 11, angels: 4, backstreet: 5, unhoused: 3, hustler: 2 },
    midday: { shopper: 20, resident: 23, elder: 14, worker: 14, youth: 12, angels: 6, backstreet: 6, hustler: 4, unhoused: 3 },
    afternoon: { resident: 21, youth: 18, shopper: 16, elder: 11, worker: 10, angels: 8, backstreet: 8, hustler: 5, unhoused: 4 },
    evening: { resident: 22, youth: 14, angels: 11, backstreet: 11, shopper: 11, elder: 9, hustler: 8, unhoused: 5, worker: 6 },
    night: { backstreet: 16, angels: 14, hustler: 16, resident: 16, worker: 12, unhoused: 11, youth: 8 },
  },
};

/** Maps a faction-carrying StreetPersonKind to its canonical FactionId, or null for civilians/police. */
export function factionOfStreetKind(kind: StreetPersonKind): FactionId | null {
  switch (kind) {
    case "blocks":
    case "backstreet":
    case "angels":
    case "blips":
    case "muds":
      return kind;
    default:
      return null;
  }
}

/** True for ordinary unaffiliated civilians who avoid hot/dangerous blocks unless they have a tie. */
export function isOrdinaryCivilianKind(kind: StreetPersonKind): boolean {
  switch (kind) {
    case "resident":
    case "elder":
    case "youth":
    case "worker":
    case "commuter":
    case "shopper":
      return true;
    default:
      return false;
  }
}

/** Finds the TurfBlock containing `(x, z)`, or falls back to the nearest block in `blocks`. */
export function findTurfBlock(
  x: number,
  z: number,
  blocks: readonly TurfBlock[] = DEFAULT_TURF_BLOCKS,
): TurfBlock {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    if (inBounds(b.bounds, x, z)) return b;
  }
  let best = blocks[0]!;
  let bestDist = Infinity;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    const cx = Math.max(b.bounds.x0, Math.min(x, b.bounds.x1));
    const cz = Math.max(b.bounds.z0, Math.min(z, b.bounds.z1));
    const d = Math.hypot(x - cx, z - cz);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

/**
 * Samples a hood- and block-authentic `StreetPersonKind` using live roughness and time of day.
 *
 * - Never produces `"police"` (reserved for Vesper's police roster).
 * - Scales gang/hustler/unhoused up on rough blocks and scales casual strollers (`elder`/`shopper`)
 *   down on hot blocks, especially after dark.
 */
export function pickHoodStreetKind(
  rng: SeededRng,
  hourOfDay: number,
  hood: GeoDistrictId,
  block: TurfBlock,
  dangerScore: number,
): StreetPersonKind {
  const bucket = timeBucketForHour(hourOfDay);
  const base = HOOD_DEMOGRAPHICS[hood][bucket];
  const bias = block.kindBias;

  const entries: [StreetPersonKind, number][] = [];
  let total = 0;

  for (const rawKey of Object.keys(base) as StreetPersonKind[]) {
    if (rawKey === "police" || rawKey === "named") continue;
    let w = base[rawKey] ?? 0;
    if (w <= 0) continue;

    if (bias && bias[rawKey] !== undefined) {
      w *= bias[rawKey]!;
    }

    // Never spawn a gang member on a block controlled strictly by an unrelated/hostile Nawf rival.
    const f = factionOfStreetKind(rawKey);
    if (f && block.hood === "nawf") {
      if (block.controller && block.controller !== f && block.contestedWith !== f) {
        w = 0;
      }
    }

    // Rough / dangerous blocks carry more street-hardened figures and fewer casual shoppers/elders.
    if (dangerScore >= 0.45) {
      const heat = Math.min(1, (dangerScore - 0.40) / 0.45);
      if (rawKey === "hustler" || rawKey === "unhoused" || f !== null) {
        w *= 1 + heat * 0.65;
      } else if (rawKey === "shopper" || rawKey === "elder") {
        w *= Math.max(0.15, 1 - heat * 0.78);
      } else if (rawKey === "resident" || rawKey === "commuter") {
        w *= Math.max(0.35, 1 - heat * 0.45);
      }
    }

    if (w > 0.001) {
      entries.push([rawKey, w]);
      total += w;
    }
  }

  if (total <= 0 || entries.length === 0) return "resident";
  let roll = rng.next() * total;
  for (let i = 0; i < entries.length; i++) {
    roll -= entries[i]![1];
    if (roll <= 0) return entries[i]![0];
  }
  return entries[entries.length - 1]![0];
}
