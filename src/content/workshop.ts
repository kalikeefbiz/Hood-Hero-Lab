import type { MerchandiseId } from "./street";

/**
 * The workshop: goods the player makes by hand and packs for the street. Everything here is
 * fictional and abstract on purpose (no real product, ingredient or procedure), and every number is
 * provisional balance.
 */
export const PROCESS_STATIONS = {
  table: {
    name: "Mixing table",
    prices: [0, 260, 780],
    rank: 1,
  },
  press: {
    name: "Print press",
    prices: [320, 420, 980],
    rank: 1,
  },
  lab: {
    name: "Lab bench",
    prices: [420, 520, 1_150],
    rank: 2,
  },
  oven: {
    name: "Industrial oven",
    prices: [560, 640, 1_300],
    rank: 2,
  },
} as const;
export type ProcessStation = keyof typeof PROCESS_STATIONS;
export const processStations = Object.keys(PROCESS_STATIONS) as ProcessStation[];
/** Better models of a station, by tier. */
export const TIER_NAMES = ["Used", "Solid", "Top-line"] as const;
/** Production rank needed to run each tier. */
export const TIER_RANKS = [1, 2, 3] as const;

export interface WorkshopRecipe {
  /** What the crate holds before it's worked. */
  raw: string;
  /** What it is between stations. */
  tray: string;
  source: string;
  /** Raw cost per finished unit. */
  unitCost: number;
  /** Production rank needed to order it. */
  rank: number;
  /** A plug who takes the player seriously has to bring this one. */
  plug?: true;
  steps: readonly ProcessStation[];
}
export const RECIPES: Record<MerchandiseId, WorkshopRecipe> = {
  nightgoods: {
    raw: "Raw pink rock",
    tray: "Tray of Pink Magic",
    source: "Comes through your connect",
    unitCost: 8,
    rank: 1,
    steps: ["table"],
  },
  knockoffs: {
    raw: "Blank tees",
    tray: "Printed tees",
    source: "From the cloth wholesaler",
    unitCost: 9,
    rank: 1,
    steps: ["press"],
  },
  spaceglue: {
    raw: "Raw star root",
    tray: "Tray of Space Glue",
    source: "A plug who trusts you brings the plant",
    unitCost: 17,
    rank: 2,
    plug: true,
    steps: ["lab", "oven"],
  },
};

export const WORKSHOP_BALANCE = {
  rent: 120,
  rentPeriodDays: 7,
  rentGraceDays: 3,
  /** Units in one crate, by production rank. */
  batchUnits: [6, 8, 10, 12],
  /** Crates on order, on the mat, in hand and at stations together. */
  maxBatches: 4,
  maxShelfUnits: 60,
  /** Active-play milliseconds. */
  deliveryMs: 40_000,
  bakeMs: 30_000,
  /** How long a finished bake stays perfect, and how long after that until it's ruined. */
  bakeWindowMs: 15_000,
  bakeSpoilMs: 45_000,
  quality: { base: 42, hands: 38, rank: 4, tier: 4 },
  /** At most this share of a crate can be lost to sloppy packing. */
  maxSpill: 1 / 3,
  xp: { batch: 60, quality: 60 },
  /** Heat for packing a crate of something illegal enough to matter. */
  packingHeat: { nightgoods: 0.8, knockoffs: 0.2, spaceglue: 1.4 } as Record<MerchandiseId, number>,
} as const;
