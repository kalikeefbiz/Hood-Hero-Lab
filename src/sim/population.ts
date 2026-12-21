import type { ZoneId } from "../core/GameState";
import type { GangWorldView } from "../systems/gang";
import { HOUSEHOLDS, HOUSES } from "../strip/cityMap";
import { doorNodeId, homeNodeId, npcSpotNodeId } from "./derivedNavMap";
import { createReservoirNpcProfiles } from "./schedules";
import { isStoryCast, storyPlacement } from "./storyCast";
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

  // Blocc Boys / Splash Gang members: staggered personal routines + flexible neighborhood hangouts
  // managed by GroupSessionManager so the faction distributes organically across Reservoir anchors
  // instead of converging on a single stoop.
  if (actor.affiliation === "blocks") {
    const isSplash = actor.internalSocialGroup === "splash-gang";
    const h = hashId(actor.id);
    const wakeMin = 465 + (h % 10) * 15; // staggered 07:45 .. 10:00
    const middayBreakStart = 720 + ((h >>> 4) % 6) * 18; // staggered 12:00 .. 13:30
    const middayBreakEnd = middayBreakStart + 45 + ((h >>> 7) % 3) * 15; // 45..75m personal routine
    const lateBreakStart = 1005 + ((h >>> 9) % 5) * 20; // staggered 16:45 .. 18:05
    const lateBreakEnd = lateBreakStart + 45 + ((h >>> 12) % 2) * 15; // 45..60m personal break
    const nightReturn = 1275 + ((h >>> 14) % 8) * 15; // staggered 21:15 .. 23:00

    const liquorDeli = nodeIds.has(doorNodeId("res-store-liquor-deli"))
      ? doorNodeId("res-store-liquor-deli")
      : lilJays;
    const barber = nodeIds.has(doorNodeId("res-store-barber"))
      ? doorNodeId("res-store-barber")
      : pawn;

    // Personal midday errand/break destination (varied per individual, not one shared magnet).
    const errandPool: { nodeId: string; destId: string; label: string; activity: "shop_errand" | "home_rest" | "stroll"; reason: string }[] = [
      { nodeId: homeNode, destId: homeDest, label: homeDestLabel, activity: "home_rest", reason: "Stopping back by the crib" },
      { nodeId: liquorDeli, destId: "res-store-liquor-deli", label: "Reservoir Liquor & Deli", activity: "shop_errand", reason: "Grabbing food and drinks on Blocc Boy Blvd" },
      { nodeId: lilJays, destId: "reservoir.lil-jays", label: "Lil Jay's Market", activity: "shop_errand", reason: "Quick corner-store run at Lil Jay's" },
      { nodeId: barber, destId: "res-store-barber", label: "Reservoir Barber Shop", activity: "shop_errand", reason: "Checking in at the barber shop" },
      { nodeId: pawn, destId: "reservoir.pawn", label: "Reservoir Pawn & Resale", activity: "shop_errand", reason: "Checking the pawn shop on Blocc Boy Blvd" },
      { nodeId: laundry, destId: "reservoir.laundry", label: "Reservoir Laundry", activity: "stroll", reason: "Running a quick errand up Dirty Money Dr" },
    ];
    const middayErrand = errandPool[h % errandPool.length]!;
    const lateErrand = errandPool[(h + 3) % errandPool.length]!;

    // Varied fallback hangout anchor if GroupSession selection ever falls back.
    const fallbackHangouts: { nodeId: string; destId: string; label: string }[] = [
      { nodeId: homeNode, destId: homeDest, label: homeDestLabel },
      { nodeId: lotCourt, destId: "reservoir.lot-court", label: "Lot Court sideline" },
      { nodeId: liquorDeli, destId: "res-store-liquor-deli", label: "Reservoir Liquor & Deli" },
      { nodeId: stoop, destId: "reservoir.lil-jays", label: "Outside Lil Jay's" },
    ];
    const amFallback = fallbackHangouts[h % fallbackHangouts.length]!;
    const pmFallback = fallbackHangouts[(h + 1) % fallbackHangouts.length]!;
    const eveFallback = fallbackHangouts[(h + 2) % fallbackHangouts.length]!;

    return [
      {
        id: `${actor.id}-late-night`,
        startMinute: 0,
        endMinute: wakeMin,
        targetNodeId: homeNode,
        destinationId: homeDest,
        destinationLabel: homeDestLabel,
        activity: "home_rest",
        reason: isSplash ? "At the Splash Gang bando" : "Off the block for the night",
      },
      {
        id: `${actor.id}-morning-hangout`,
        startMinute: wakeMin,
        endMinute: middayBreakStart,
        targetNodeId: amFallback.nodeId,
        destinationId: amFallback.destId,
        destinationLabel: amFallback.label,
        activity: "post_up",
        reason: isSplash ? "Hanging out in the Reservoir with Splash Gang" : "Posted up in the Reservoir",
        flexibleHangout: true,
      },
      {
        id: `${actor.id}-midday-routine`,
        startMinute: middayBreakStart,
        endMinute: middayBreakEnd,
        targetNodeId: middayErrand.nodeId,
        destinationId: middayErrand.destId,
        destinationLabel: middayErrand.label,
        activity: middayErrand.activity,
        reason: middayErrand.reason,
      },
      {
        id: `${actor.id}-afternoon-hangout`,
        startMinute: middayBreakEnd,
        endMinute: lateBreakStart,
        targetNodeId: pmFallback.nodeId,
        destinationId: pmFallback.destId,
        destinationLabel: pmFallback.label,
        activity: "post_up",
        reason: "Out around the Reservoir",
        flexibleHangout: true,
      },
      {
        id: `${actor.id}-late-routine`,
        startMinute: lateBreakStart,
        endMinute: lateBreakEnd,
        targetNodeId: lateErrand.nodeId,
        destinationId: lateErrand.destId,
        destinationLabel: lateErrand.label,
        activity: lateErrand.activity,
        reason: lateErrand.reason,
      },
      {
        id: `${actor.id}-evening-hangout`,
        startMinute: lateBreakEnd,
        endMinute: nightReturn,
        targetNodeId: eveFallback.nodeId,
        destinationId: eveFallback.destId,
        destinationLabel: eveFallback.label,
        activity: "post_up",
        reason: "Evening hangout in the Reservoir",
        flexibleHangout: true,
      },
      {
        id: `${actor.id}-night-return`,
        startMinute: nightReturn,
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
  // Story-critical people from other districts join them (storyCast.ts), when the map has their places.
  const hoodChars = world.characters
    .filter((c) => !c.isPlayer && (c.home === hood || (isStoryCast(c.id) && storyPlacement(c.id, navMap) !== null)))
    .sort((a, b) => a.id.localeCompare(b.id));

  const seen = new Set<string>();
  const statusRecords: NpcStatusRecord[] = [];
  const profiles: SimNpcProfile[] = [];

/**
 * Reads Codex's authoritative character classification once present on `GangWorldView`.
 * Never infers character class from gang rank, model quality, occupation, or Set membership.
 */
function readAuthoritativeClassification(
  actor: GangWorldCharacter,
): "hero" | "steward" | "ordinary" | "unclassified" {
  const raw = (actor as { classification?: unknown }).classification;
  if (raw === "hero" || raw === "steward" || raw === "ordinary") return raw;
  return "unclassified";
}

  for (const actor of hoodChars) {
    if (seen.has(actor.id)) continue;
    seen.add(actor.id);

    const displayName = actor.alias ?? actor.name;
    const inPlayerSet = setMembers.has(actor.id);
    const classification = readAuthoritativeClassification(actor);

    statusRecords.push({
      id: actor.id,
      displayName,
      homeZone: actor.home,
      classification,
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
    const story = actor.home === hood ? null : storyPlacement(actor.id, navMap);

    // Determine fallback public anchor when no explicit household exists in cityMap.ts.
    const workAnchor = resolveOccupationAnchor(actor, nodeIds);
    const fallbackNodeId =
      story?.homeNodeId ??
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
      story?.homeDestinationId ??
      explicitHome ??
      legacy?.homeDestinationId ??
      workAnchor?.destinationId ??
      (actor.affiliation === "blocks" ? "reservoir.lil-jays" : "reservoir.lot-court");

    const homeDestLabel = story
      ? story.homeDestinationLabel
      : explicitHome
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

    const schedule = story
      ? story.schedule
      : legacy
      ? legacy.schedule.map((slot) => ({ ...slot }))
      : buildPhase1CanonicalSchedule(actor, fallbackNodeId, homeDestId, homeDestLabel, nodeIds);

    profiles.push({
      id: actor.id,
      displayName,
      isCanonical: true,
      classification,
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
      canonicalTraits: { ...actor.traits },
      canonicalGoals: [...actor.goals],
      stress: actor.stress,
      police: actor.police,
      familyRelations: (actor.familyRelations ?? []).map((r) => ({ ...r })),
      hasShiftToday: actor.employment?.canWorkToday ?? false,
      accentColor: legacy?.accentColor ?? ACCENT_PALETTE[h % ACCENT_PALETTE.length]!,
      modelId: actor.id,
      schedule,
    });
  }

  return { profiles, statusRecords };
}
