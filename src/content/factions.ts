import type { Faction, FactionId, ZoneId } from "../core/GameState";

type StartingFactionRelation = {
  factions: readonly [FactionId, FactionId];
  stance: "friendly-neutral" | "hostile" | "active-war";
};

/** Authored opening context. Campaign diplomacy and war outcomes belong to runtime state. */
export const STARTING_FACTION_RELATIONS: readonly StartingFactionRelation[] = [
  { factions: ["blocks", "backstreet"], stance: "friendly-neutral" },
  { factions: ["blocks", "blips"], stance: "friendly-neutral" },
  { factions: ["angels", "muds"], stance: "friendly-neutral" },
  { factions: ["blocks", "angels"], stance: "hostile" },
  { factions: ["blips", "muds"], stance: "active-war" },
];

/** Authored meeting point of the two territories. It does not set campaign control. */
export const TERRITORY_BOUNDARIES = {
  rio: {
    streetName: "Rio Gabriel Blvd",
    factions: ["blocks", "angels"],
  },
} as const satisfies Partial<Record<ZoneId, {
  streetName: string;
  factions: readonly [FactionId, FactionId];
}>>;

function startingEnemies(id: FactionId): FactionId[] {
  return STARTING_FACTION_RELATIONS
    .filter(
      ({ factions, stance }) =>
        stance !== "friendly-neutral" && factions.includes(id),
    )
    .map(({ factions: [first, second] }) => (first === id ? second : first));
}

const influence = (home: string) => ({
  downtown: 8,
  rio: 8,
  south: 8,
  reservoir: 8,
  nawf: 8,
  [home]: 65,
});
export const FACTIONS: Record<FactionId, Faction> = {
  angels: {
    id: "angels",
    name: "Gabriel’s Angels",
    color: "#dbb369",
    home: "rio",
    leaders: ["loco", "pablo"],
    allies: [],
    enemies: startingEnemies("angels"),
    resources: 800,
    instability: 25,
    influence: influence("rio"),
    priority: "stability",
  },
  backstreet: {
    id: "backstreet",
    name: "Back Street",
    color: "#b86d61",
    home: "south",
    leaders: ["justice"],
    allies: [],
    enemies: startingEnemies("backstreet"),
    resources: 650,
    instability: 65,
    influence: influence("south"),
    priority: "stability",
  },
  blocks: {
    id: "blocks",
    name: "Blocc Boys",
    color: "#6caaa6",
    home: "reservoir",
    leaders: [],
    allies: [],
    enemies: startingEnemies("blocks"),
    resources: 950,
    instability: 20,
    influence: influence("reservoir"),
    priority: "commerce",
  },
  blips: {
    id: "blips",
    name: "The Blips",
    color: "#a18acb",
    home: "nawf",
    leaders: [],
    allies: [],
    enemies: startingEnemies("blips"),
    resources: 550,
    instability: 35,
    influence: influence("nawf"),
    priority: "status",
  },
  muds: {
    id: "muds",
    name: "The Muds / Mudgang",
    color: "#ac8765",
    home: "nawf",
    leaders: [],
    allies: [],
    enemies: startingEnemies("muds"),
    resources: 550,
    instability: 35,
    influence: influence("nawf"),
    priority: "status",
  },
};
