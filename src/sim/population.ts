import type { ZoneId } from "../core/GameState";
import type { GangWorldView } from "../systems/gang";
import { HOUSEHOLDS, HOUSES } from "../strip/cityMap";
import { doorNodeId, homeNodeId, npcSpotNodeId } from "./derivedNavMap";
import { createReservoirNpcProfiles } from "./schedules";
import type { NavMap, NpcStatusRecord, ScheduleSlot, SimNpcProfile } from "./types";

type GangWorldCharacter = GangWorldView["characters"][number];

const houseLabel = (propertyId: string) =>
  HOUSES.find((h) => h.id === propertyId)?.label ?? propertyId;

/**
 * Resolves an explicit household assignment ONLY from Claude's authoritative `HOUSEHOLDS`
 * table in `src/strip/cityMap.ts`. Never invents household ownership or unmapped properties.
 */
function findExplicitHouseholdProperty(characterId: string): string | null {
  const match = HOUSEHOLDS.find(
    (h) => h.residents.includes(characterId) || h.canonResidents.includes(characterId),
  );
  return match?.propertyId ?? null;
}

/** Deterministic string hash for stable visual accents & walk-speed variance. */
function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const ACCENT_PALETTE = [
  "#f59e0b",
  "#38bdf8",
  "#34d399",
  "#a78bfa",
  "#f472b6",
  "#fb7185",
  "#60a5fa",
  "#4ade80",
  "#fbbf24",
  "#c084fc",
];

/**
 * Resolves a verified occupation anchor in `navMap` ONLY when the character has an
 * authored canonical occupation matching an existing Reservoir door/storefront.
 * Does not invent new locations or services.
 */
function resolveOccupationAnchor(
  actor: GangWorldCharacter,
  nodeIds: ReadonlySet<string>,
): { nodeId: string; destinationId: string; label: string } | null {
  const occ = actor.occupation?.toLowerCase() ?? "";
  if (!occ) return null;

  const candidates: [boolean, string, string, string][] = [
    [occ.includes("market"), doorNodeId("reservoir.lil-jays"), "reservoir.lil-jays", "Lil Jay's Market"],
    [occ.includes("laundry"), doorNodeId("reservoir.laundry"), "reservoir.laundry", "Reservoir Laundry"],
    [occ.includes("pawn"), doorNodeId("reservoir.pawn"), "reservoir.pawn", "Reservoir Pawn & Resale"],
    [occ.includes("warehouse"), doorNodeId("reservoir.warehouse"), "reservoir.warehouse", "Westside Warehouse"],
    [occ.includes("barber"), doorNodeId("res-store-barber"), "res-store-barber", "Reservoir Barber Shop"],
    [occ.includes("beauty"), doorNodeId("res-store-beauty-supply"), "res-store-beauty-supply", "Reservoir Beauty Supply"],
    [occ.includes("mechanic"), doorNodeId("res-store-auto"), "res-store-auto", "No Refund Auto & Tires"],
  ];

  for (const [matches, nodeId, destinationId, label] of candidates) {
    if (matches && nodeIds.has(nodeId)) {
      return { nodeId, destinationId, label };
    }
  }
  return null;
}

/**
 * Builds a minimal, conservative Phase 1 routine from verified map nodes, canonical
 * household membership (only if explicitly mapped), authored occupation, and affiliation.
 * Full Reservoir schedule authoring is explicitly deferred to a later phase.
 */
function buildPhase1CanonicalSchedule(
  actor: GangWorldCharacter,
  homeNode: string,
  homeDest: string,
  homeDestLabel: string,
  nodeIds: ReadonlySet<string>,
): ScheduleSlot[] {
  const workAnchor = resolveOccupationAnchor(actor, nodeIds);
  const lilJays = doorNodeId("reservoir.lil-jays");
  const lotCourt = nodeIds.has("spot:res-court-sideline")
    ? "spot:res-court-sideline"
    : doorNodeId("reservoir.lot-court");
  const stoop = nodeIds.has("spot:res-lil-jays-stoop")
    ? "spot:res-lil-jays-stoop"
    : lilJays;
  const pawn = doorNodeId("reservoir.pawn");
  const laundry = doorNodeId("reservoir.laundry");

  // Business operators / authored occupations: daytime presence at their workplace, rest at anchor.
  if (workAnchor) {
    return [
      {
        id: `${actor.id}-early`,
        startMinute: 0,
        endMinute: 480,
        targetNodeId: homeNode,
        destinationId: homeDest,
        destinationLabel: homeDestLabel,
        activity: "home_rest",
        reason: "Off-hours before opening",
      },
      {
        id: `${actor.id}-work-am`,
        startMinute: 480,
        endMinute: 780,
        targetNodeId: workAnchor.nodeId,
        destinationId: workAnchor.destinationId,
        destinationLabel: workAnchor.label,
        activity: "work_shift",
        reason: actor.occupation ?? "Working shift",
      },
      {
        id: `${actor.id}-midday-errand`,
        startMinute: 780,
        endMinute: 840,
        targetNodeId: workAnchor.destinationId === "reservoir.lil-jays" ? laundry : lilJays,
        destinationId: workAnchor.destinationId === "reservoir.lil-jays" ? "reservoir.laundry" : "reservoir.lil-jays",
        destinationLabel: workAnchor.destinationId === "reservoir.lil-jays" ? "Reservoir Laundry" : "Lil Jay's Market",
        activity: "shop_errand",
        reason: "Midday neighborhood errand",
      },
      {
        id: `${actor.id}-work-pm`,
        startMinute: 840,
        endMinute: 1140,
        targetNodeId: workAnchor.nodeId,
        destinationId: workAnchor.destinationId,
        destinationLabel: workAnchor.label,
        activity: "work_shift",
        reason: actor.occupation ?? "Afternoon shift",
      },
      {
        id: `${actor.id}-night`,
        startMinute: 1140,
        endMinute: 1440,
        targetNodeId: homeNode,
        destinationId: homeDest,
        destinationLabel: homeDestLabel,
        activity: "home_rest",
        reason: "Done for the day",
      },
    ];
  }

  // Blocc Boys / Splash Gang members: rotate between Lil Jay's stoop, Lot Court, Pawn, and base.
  if (actor.affiliation === "blocks") {
    const isSplash = actor.internalSocialGroup === "splash-gang";
    const offset = (hashId(actor.id) % 4) * 20;
    return [
      {
        id: `${actor.id}-late-night`,
        startMinute: 0,
        endMinute: 540 + offset,
        targetNodeId: homeNode,
        destinationId: homeDest,
        destinationLabel: homeDestLabel,
        activity: "home_rest",
        reason: isSplash ? "At the Splash Gang bando" : "Off the block for the night",
      },
      {
        id: `${actor.id}-morning-post`,
        startMinute: 540 + offset,
        endMinute: 810,
        targetNodeId: stoop,
        destinationId: "reservoir.lil-jays",
        destinationLabel: "Outside Lil Jay's Market",
        activity: "post_up",
        reason: isSplash ? "Linked up with Splash Gang on Lil Bit Lane" : "Posted up on Lil Bit Lane",
      },
      {
        id: `${actor.id}-afternoon-rounds`,
        startMinute: 810,
        endMinute: 1050,
        targetNodeId: (hashId(actor.id) & 1) === 0 ? lotCourt : pawn,
        destinationId: (hashId(actor.id) & 1) === 0 ? "reservoir.lot-court" : "reservoir.pawn",
        destinationLabel: (hashId(actor.id) & 1) === 0 ? "Reservoir Lot Court" : "Reservoir Pawn & Resale",
        activity: "stroll",
        reason: "Checking in around the Reservoir",
      },
      {
        id: `${actor.id}-evening-post`,
        startMinute: 1050,
        endMinute: 1320,
        targetNodeId: stoop,
        destinationId: "reservoir.lil-jays",
        destinationLabel: "Outside Lil Jay's Market",
        activity: "post_up",
        reason: "Evening watch on Lil Bit Lane",
      },
      {
        id: `${actor.id}-night-return`,
        startMinute: 1320,
        endMinute: 1440,
        targetNodeId: homeNode,
        destinationId: homeDest,
        destinationLabel: homeDestLabel,
        activity: "home_rest",
        reason: "Heading in for the night",
      },
    ];
  }

  // Unaffiliated Reservoir residents: home/anchor, Lil Jay's errand, Laundry/Lot Court stroll, return.
  const offset = (hashId(actor.id) % 3) * 15;
  return [
    {
      id: `${actor.id}-morning-home`,
      startMinute: 0,
      endMinute: 480 + offset,
      targetNodeId: homeNode,
      destinationId: homeDest,
      destinationLabel: homeDestLabel,
      activity: "home_rest",
      reason: "Starting the morning in the Reservoir",
    },
    {
      id: `${actor.id}-market-errand`,
      startMinute: 480 + offset,
      endMinute: 660,
      targetNodeId: lilJays,
      destinationId: "reservoir.lil-jays",
      destinationLabel: "Lil Jay's Market",
      activity: "shop_errand",
      reason: "Picking up neighborhood essentials at Lil Jay's",
    },
    {
      id: `${actor.id}-afternoon`,
      startMinute: 660,
      endMinute: 960,
      targetNodeId: (hashId(actor.id) & 1) === 0 ? laundry : lotCourt,
      destinationId: (hashId(actor.id) & 1) === 0 ? "reservoir.laundry" : "reservoir.lot-court",
      destinationLabel: (hashId(actor.id) & 1) === 0 ? "Reservoir Laundry" : "Reservoir Lot Court",
      activity: "stroll",
      reason: "Out in the neighborhood",
    },
    {
      id: `${actor.id}-evening-home`,
      startMinute: 960,
      endMinute: 1440,
      targetNodeId: homeNode,
      destinationId: homeDest,
      destinationLabel: homeDestLabel,
      activity: "home_rest",
      reason: "Winding down for the evening",
    },
  ];
}

export interface HydratedPopulation {
  /** Public-eligible canonical NPC profiles for the active hood. */
  profiles: SimNpcProfile[];
  /** All canonical characters in the hood (including unavailable/laying-low/hospitalized/incarcerated/dead). */
  statusRecords: NpcStatusRecord[];
}

/**
 * Deterministically hydrates persistent NPC identities and status records from Codex's
 * authoritative `queryGangWorld` projection.
 * - Uses exact canonical character IDs (zero duplicates, zero anonymous test fixtures).
 * - Preserves distinction between gang affiliation, internal social group (`splash-gang`),
 *   and player's personal Set (`setMemberIds`).
 * - Independent of character model availability (missing models fall back via AvatarAdapter).
 * - Does not invent household assignments, occupations, or backstories.
 */
export function hydratePopulationFromGangWorld(
  world: GangWorldView,
  navMap: NavMap,
  options: {
    hood?: ZoneId;
    setMemberIds?: readonly string[];
  } = {},
): HydratedPopulation {
  const hood = options.hood ?? navMap.hood;
  const setMembers = new Set(options.setMemberIds ?? []);
  const nodeIds = new Set(navMap.nodes.map((n) => n.id));

  // Reuse established hand-authored Reservoir schedules for legacy canonical trio (quanny, mr-lewis, resident-reservoir).
  const legacyBaseline = new Map(
    createReservoirNpcProfiles()
      .filter((p) => p.isCanonical)
      .map((p) => [p.id, p]),
  );

  // Sort deterministically by canonical id to prevent duplicate or order-dependent hydration.
  const hoodChars = world.characters
    .filter((c) => !c.isPlayer && c.home === hood)
    .sort((a, b) => a.id.localeCompare(b.id));

  const seen = new Set<string>();
  const statusRecords: NpcStatusRecord[] = [];
  const profiles: SimNpcProfile[] = [];

/**
 * Reads Codex's authoritative character classification once present on `GangWorldView`.
 * Never infers Hero vs. ordinary status from gang rank, model quality, occupation, or Set membership.
 */
function readAuthoritativeClassification(
  actor: GangWorldCharacter,
): "hero" | "ordinary" | "unclassified" {
  const raw = (actor as { classification?: unknown }).classification;
  if (raw === "hero" || raw === "ordinary") return raw;
  return "unclassified";
}

/**
 * Reads Codex's authoritative symmetric family facts (e.g. Quanny <-> Ty Ty twin-brother),
 * kept strictly separate from directional emotional relationship scores.
 */
function readAuthoritativeFamilyRelations(
  actor: GangWorldCharacter,
): { characterId: string; relation: string }[] {
  const raw = (actor as { familyRelations?: unknown }).familyRelations;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (entry): entry is { characterId: string; relation: string } =>
        !!entry &&
        typeof entry === "object" &&
        typeof (entry as { characterId?: unknown }).characterId === "string" &&
        typeof (entry as { relation?: unknown }).relation === "string",
    )
    .map((entry) => ({ characterId: entry.characterId, relation: entry.relation }));
}

  for (const actor of hoodChars) {
    if (seen.has(actor.id)) continue;
    seen.add(actor.id);

    const displayName = actor.alias ?? actor.name;
    const inPlayerSet = setMembers.has(actor.id);
    const classification = readAuthoritativeClassification(actor);
    const familyRelations = readAuthoritativeFamilyRelations(actor);

    statusRecords.push({
      id: actor.id,
      displayName,
      homeZone: actor.home,
      classification,
      familyRelations,
      affiliation: actor.affiliation,
      internalSocialGroup: actor.internalSocialGroup,
      inPlayerSet,
      occupation: actor.occupation,
      rank: actor.rank,
      worldStatus: actor.status,
      gameplayStatus: actor.gameplayStatus,
      canRunPublicRoutine: actor.canRunPublicRoutine,
      availableDay: actor.availableDay,
      custodyReleaseDay: actor.custodyReleaseDay,
      hospitalReleaseDay: actor.hospitalReleaseDay,
    });

    const explicitHome = findExplicitHouseholdProperty(actor.id);
    const legacy = legacyBaseline.get(actor.id);

    // Determine fallback public anchor when no explicit household exists in cityMap.ts.
    const workAnchor = resolveOccupationAnchor(actor, nodeIds);
    const fallbackNodeId =
      (explicitHome && nodeIds.has(homeNodeId(explicitHome)) ? homeNodeId(explicitHome) : null) ??
      (legacy && nodeIds.has(legacy.homeNodeId) ? legacy.homeNodeId : null) ??
      workAnchor?.nodeId ??
      (actor.affiliation === "blocks" && nodeIds.has("spot:res-lil-jays-stoop")
        ? "spot:res-lil-jays-stoop"
        : null) ??
      (nodeIds.has(doorNodeId("reservoir.lot-court"))
        ? doorNodeId("reservoir.lot-court")
        : navMap.nodes[0]?.id ?? "door:reservoir.lil-jays");

    const homeDestId =
      explicitHome ??
      legacy?.homeDestinationId ??
      workAnchor?.destinationId ??
      (actor.affiliation === "blocks" ? "reservoir.lil-jays" : "reservoir.lot-court");

    const homeDestLabel = explicitHome
      ? houseLabel(explicitHome)
      : workAnchor?.label ??
        (actor.affiliation === "blocks" ? "Outside Lil Jay's Market" : "Reservoir Lot Court");

    const h = hashId(actor.id);
    const spotNode = npcSpotNodeId(actor.id);
    const startNodeId = nodeIds.has(spotNode)
      ? spotNode
      : legacy && nodeIds.has(legacy.startNodeId)
        ? legacy.startNodeId
        : fallbackNodeId;

    // Derive deterministic traits from canonical Character.traits without inventing new stats.
    const caution = Math.max(10, Math.min(95, 100 - actor.traits.risk));
    const sociability = Math.max(20, Math.min(95, Math.round((actor.traits.loyalty + (100 - actor.traits.risk) * 0.4) * 0.7)));
    const punctuality = Math.max(20, Math.min(95, actor.traits.lawful));

    const schedule = legacy
      ? legacy.schedule.map((slot) => ({ ...slot }))
      : buildPhase1CanonicalSchedule(actor, fallbackNodeId, homeDestId, homeDestLabel, nodeIds);

    profiles.push({
      id: actor.id,
      displayName,
      isCanonical: true,
      classification,
      familyRelations,
      affiliation: actor.affiliation,
      internalSocialGroup: actor.internalSocialGroup,
      inPlayerSet,
      occupation: actor.occupation,
      rank: actor.rank,
      hasExplicitHousehold: explicitHome !== null,
      homeZone: actor.home,
      homeNodeId: fallbackNodeId,
      homeDestinationId: homeDestId,
      startNodeId,
      walkSpeed: legacy?.walkSpeed ?? 1.24 + (h % 26) * 0.01,
      runSpeed: legacy?.runSpeed ?? 2.55 + (h % 35) * 0.015,
      traits: legacy?.traits ?? { sociability, caution, punctuality },
      accentColor: legacy?.accentColor ?? ACCENT_PALETTE[h % ACCENT_PALETTE.length]!,
      modelId: actor.id,
      schedule,
    });
  }

  return { profiles, statusRecords };
}
