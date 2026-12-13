import type { FactionId, ZoneId } from "../../core/GameState";
import { DISTRICT_FRAMES, inBounds } from "../../strip/cityGeography";
import { HOUSEHOLDS, GATHERING_SPOTS } from "../../strip/cityMap";
import type { GangWorldView } from "../../systems/gang";
import type { HangoutAnchor, NavNode, SimNpcProfile } from "../types";
import {
  factionPairKey,
  orderedFactionPair,
  type InitialFactionRelationInput,
  type InitialInternalTensionInput,
} from "./factionPolitics";
import type {
  AnchorCatalogEntry,
  AnchorContextKind,
  BehavioralProfile,
  CommuteWorkSpec,
  DerivedBehavioralPreferences,
  FactionDiplomaticInfo,
  HeroPolicyWeights,
  HeroProfileConfig,
  PoliticalStance,
  SimCharacterClassification,
  ZoneTerritoryInfo,
} from "./types";

/**
 * Configurable per-Hero weight/schedule overrides (e.g. tuning Ty Ty's work hours
 * or behavioral weights without treating runtime defaults as fixed canon).
 */
export type HeroProfileWeightOverrides = Partial<
  Record<string, Partial<HeroPolicyWeights>>
>;

/**
 * Configurable runtime default for Ty Ty's daily Downtown shift.
 * Per canon (docs/CANON_BIBLE.md & docs/GEMINI_SEASON_1_AUDIT.md), Ty Ty's
 * specific employer and exact shift hours remain intentionally unwritten;
 * hosts or future Codex schedule inputs may override this via `heroProfileOverrides`.
 */
export const DEFAULT_TY_TY_WORK_SCHEDULE: CommuteWorkSpec = {
  zone: "downtown",
  startMinute: 510, // 08:30 (configurable default, not fixed canon)
  endMinute: 990, // 16:30 (configurable default, not fixed canon)
  label: "Downtown Legitimate Shift",
  employerUnwritten: true,
};

type GangWorldCharacter = GangWorldView["characters"][number];

const SOUTHSIDE_STREETS = new Set([
  "Mercy St",
  "No Love Lane",
  "Back Street Blvd",
  "Hard Times Rd",
  "Last Chance Ave",
]);

const RESERVOIR_STREETS = new Set([
  "Lil Bit Lane",
  "Blocc Boy Blvd",
  "Dirty Money Dr",
  "No Refund Road",
  "Big Mouth Blvd",
]);

const RIO_STREETS = new Set([
  "Cerveza Blvd",
  "Mercado St",
  "Santa Rosa St",
  "Lorena Rd",
  "Guapa Rd",
  "Rio Gabriel Blvd",
  "Mission St",
  "El Camino Ave",
]);

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Resolves the canonical `ZoneId` of a `NavNode` in Stixx City using the
 * authoritative `DISTRICT_FRAMES` from `src/strip/cityGeography.ts` (never
 * duplicated coordinate offsets) with ID/street fallbacks for synthetic test nodes.
 */
export function resolveHoodHeroNodeZone(
  node: Pick<NavNode, "id" | "locationId" | "homeId" | "street" | "z"> & { x?: number },
  defaultHood: ZoneId = "reservoir",
): ZoneId {
  const loc = node.locationId ?? "";
  if (loc.startsWith("reservoir.")) return "reservoir";
  if (loc.startsWith("south.")) return "south";
  if (loc.startsWith("rio.")) return "rio";
  if (loc.startsWith("nawf.")) return "nawf";
  if (loc.startsWith("downtown.")) return "downtown";

  const home = node.homeId ?? "";
  if (home.startsWith("res-")) return "reservoir";
  if (home.startsWith("south-")) return "south";
  if (home.startsWith("rio-")) return "rio";
  if (home.startsWith("nawf-")) return "nawf";

  if (node.id.includes(":south.") || node.id.includes(":south-")) return "south";
  if (node.id.includes(":rio.") || node.id.includes(":rio-")) return "rio";
  if (node.id.includes(":nawf.") || node.id.includes(":nawf-")) return "nawf";
  if (node.id.includes(":downtown.")) return "downtown";
  if (node.id.includes(":res-") || node.id.includes(":reservoir.")) return "reservoir";

  // Authoritative spatial lookup against cityGeography.json footprints.
  // Mirrors src/strip/districts.ts order so every sidewalk, crosswalk, storefront,
  // and Downtown temporary connector resolves to its true district.
  if (typeof node.x === "number" && Number.isFinite(node.x) && Number.isFinite(node.z)) {
    const F = DISTRICT_FRAMES;
    if (inBounds(F.south.bounds, node.x, node.z)) return "south";
    if (node.x >= F.rio.bounds.x0 && node.z >= F.rio.bounds.z0 && node.z < F.rio.bounds.z1) {
      return "rio";
    }
    if (
      node.x >= F.downtown.bounds.x0 &&
      node.x < F.downtown.bounds.x1 &&
      node.z >= F.downtown.bounds.z0 &&
      node.z < F.downtown.bounds.z1
    ) {
      return "downtown";
    }
    if (inBounds(F.nawf.bounds, node.x, node.z)) return "nawf";
    if (inBounds(F.reservoir.bounds, node.x, node.z)) return "reservoir";
  }

  if (node.street) {
    if (SOUTHSIDE_STREETS.has(node.street)) return "south";
    if (RIO_STREETS.has(node.street)) return "rio";
    if (RESERVOIR_STREETS.has(node.street)) return "reservoir";
  }

  // Fallback for synthetic coordinate-less test nodes on Kirkwood St.
  if (node.z >= DISTRICT_FRAMES.south.bounds.z0) return "south";

  return defaultHood;
}

/**
 * Classifies a Hood Hero hangout anchor into an explicit `AnchorContextKind` and resolves
 * resident owners from `cityMap.ts` `HOUSEHOLDS`, fixing the private-porch tag leak so
 * gang gatherings never spill onto unaffiliated homeowners' porches.
 */
export function classifyHoodHeroAnchor(
  anchor: HangoutAnchor,
  node: NavNode | undefined,
  defaultHood: ZoneId = "reservoir",
): AnchorCatalogEntry {
  const zone = node ? resolveHoodHeroNodeZone(node, defaultHood) : defaultHood;
  const gatheringSpot = GATHERING_SPOTS.find((g) => `spot:${g.id}` === anchor.nodeId);
  const propertyId = node?.homeId ?? gatheringSpot?.propertyId ?? null;
  const household = propertyId
    ? HOUSEHOLDS.find((h) => h.propertyId === propertyId)
    : undefined;
  const ownerResidentIds = household
    ? [...household.residents, ...household.canonResidents]
    : [];

  let contextKind: AnchorContextKind;
  if (
    anchor.kind === "bando" ||
    household?.kind === "bando" ||
    anchor.nodeId.includes("yard-splash") ||
    anchor.nodeId.includes("yard-bb")
  ) {
    contextKind = "bando_yard";
  } else if (
    household?.kind === "owner-occupied" ||
    household?.kind === "family" ||
    anchor.nodeId.includes("porch-") ||
    anchor.nodeId.includes("stoop-duplex")
  ) {
    contextKind = "private_porch";
  } else if (
    anchor.nodeId.includes("court") ||
    anchor.nodeId.includes("laundry-bench") ||
    anchor.destinationId === "reservoir.lot-court"
  ) {
    contextKind = "community_shared";
  } else if (anchor.kind === "landmark") {
    contextKind = "landmark";
  } else if (anchor.kind === "storefront" || anchor.nodeId.startsWith("door:")) {
    contextKind = "commercial_front";
  } else {
    contextKind = "commercial_front";
  }

  return {
    anchor,
    contextKind,
    zone,
    ownerResidentIds,
  };
}

/**
 * Derives normalized BHWE preference axes strictly from canonical character traits,
 * goals, stress, police heat, occupation, and affiliations.
 * Zero invented permanent personality stats.
 */
export function derivePreferencesFromCanonical(
  traits: { loyalty: number; ambition: number; risk: number; lawful: number },
  goals: readonly ("income" | "status" | "stability" | "loyalty")[],
  stress: number,
  police: number,
  occupation: string | null,
  affiliation: string | null,
  internalSocialGroup: string | null,
): DerivedBehavioralPreferences {
  const loyalty = clamp01(traits.loyalty / 100);
  const ambition = clamp01(traits.ambition / 100);
  const risk = clamp01(traits.risk / 100);
  const lawful = clamp01(traits.lawful / 100);
  const stressNorm = clamp01(stress / 100);
  const policeNorm = clamp01(police / 100);

  const hasIncome = goals.includes("income") ? 1 : 0;
  const hasStatus = goals.includes("status") ? 1 : 0;
  const hasStability = goals.includes("stability") ? 1 : 0;
  const hasLoyalty = goals.includes("loyalty") ? 1 : 0;

  const routineDiscipline = clamp01(
    lawful * 0.55 + hasStability * 0.2 + (occupation ? 0.25 : 0) - risk * 0.15,
  );
  const streetPresenceDrive = clamp01(
    ambition * 0.35 +
      risk * 0.28 +
      (1 - lawful) * 0.22 +
      hasStatus * 0.18 +
      (affiliation ? 0.14 : -0.18) +
      (internalSocialGroup ? 0.06 : 0),
  );
  const socialPull = clamp01(
    loyalty * 0.42 +
      hasLoyalty * 0.18 +
      hasStatus * 0.1 +
      (affiliation ? 0.08 : 0.04) -
      stressNorm * 0.22,
  );
  const solitudePreference = clamp01(
    (1 - socialPull) * 0.48 +
      stressNorm * 0.34 +
      (1 - ambition) * 0.18 +
      (hasStability ? 0.08 : 0),
  );
  const riskAppetite = clamp01(risk * 0.72 + ambition * 0.18 + (1 - lawful) * 0.1);
  const cautionSensitivity = clamp01(
    (1 - risk) * 0.52 + lawful * 0.24 + policeNorm * 0.24,
  );
  const errandMotivation = clamp01(
    0.32 + hasIncome * 0.22 + hasStability * 0.16 + lawful * 0.18 + (occupation ? 0.08 : 0),
  );

  return {
    routineDiscipline: Number(routineDiscipline.toFixed(3)),
    streetPresenceDrive: Number(streetPresenceDrive.toFixed(3)),
    socialPull: Number(socialPull.toFixed(3)),
    solitudePreference: Number(solitudePreference.toFixed(3)),
    riskAppetite: Number(riskAppetite.toFixed(3)),
    cautionSensitivity: Number(cautionSensitivity.toFixed(3)),
    errandMotivation: Number(errandMotivation.toFixed(3)),
  };
}

/**
 * Projects a canonical `GangWorldView` character + hydrated `SimNpcProfile` into a
 * transient read-only `BehavioralProfile` (zero duplicate authoritative character records).
 */
export function projectBehavioralProfile(
  simProfile: SimNpcProfile,
  actor?: GangWorldCharacter,
  workplace?: { nodeId: string; destinationId: string; label: string } | null,
  heroProfileOverrides?: HeroProfileWeightOverrides,
): BehavioralProfile {
  const traits = actor?.traits ?? simProfile.canonicalTraits ?? {
    loyalty: simProfile.traits.sociability,
    ambition: 50,
    risk: Math.max(0, Math.min(100, 100 - simProfile.traits.caution)),
    lawful: simProfile.traits.punctuality,
  };
  const goals = actor?.goals ?? simProfile.canonicalGoals ?? ["income"];
  const stress = actor?.stress ?? simProfile.stress ?? 10;
  const police = actor?.police ?? simProfile.police ?? 0;
  const occupation = actor?.occupation ?? simProfile.occupation ?? null;
  const affiliation = actor?.affiliation ?? simProfile.affiliation ?? null;
  const internalSocialGroup =
    actor?.internalSocialGroup ?? simProfile.internalSocialGroup ?? null;
  const familyRelations = actor?.familyRelations ?? simProfile.familyRelations ?? [];

  const rawClass = (actor as { classification?: unknown } | undefined)?.classification;
  const classification: SimCharacterClassification =
    rawClass === "hero" || rawClass === "ordinary" || rawClass === "steward"
      ? rawClass
      : (simProfile.classification as SimCharacterClassification | undefined) ?? "unclassified";

  const heroRegistry = createHoodHeroProfileRegistry(heroProfileOverrides);
  const heroCfg = classification === "hero" ? heroRegistry.get(simProfile.id) : undefined;
  const targetedByFactions: readonly FactionId[] = heroCfg?.weights.targetedByFactions
    ? [...heroCfg.weights.targetedByFactions]
    : [];
  const commuteWork = heroCfg?.weights.commuteWork ? { ...heroCfg.weights.commuteWork } : null;
  const intelGatheringBias =
    heroCfg?.weights.intelGatheringBias ??
    (affiliation !== null ? 0.55 : occupation ? 0.35 : 0.45);

  return {
    id: simProfile.id,
    displayName: simProfile.displayName,
    isCanonical: simProfile.isCanonical,
    classification,
    affiliation,
    internalSocialGroup,
    inPlayerSet: simProfile.inPlayerSet ?? false,
    occupation,
    workplaceNodeId: workplace?.nodeId ?? null,
    workplaceDestinationId: workplace?.destinationId ?? null,
    workplaceLabel: workplace?.label ?? null,
    hasShiftToday: actor?.employment?.canWorkToday ?? simProfile.hasShiftToday ?? false,
    homeZone: simProfile.homeZone,
    homeNodeId: simProfile.homeNodeId,
    homeDestinationId: simProfile.homeDestinationId,
    hasExplicitHousehold: simProfile.hasExplicitHousehold ?? false,
    provisionalDefaults: actor?.provisionalGameplayDefaults ?? false,
    traits: { ...traits },
    goals: [...goals],
    stress,
    police,
    familyRelations: familyRelations.map((r) => ({ ...r })),
    preferences: derivePreferencesFromCanonical(
      traits,
      goals,
      stress,
      police,
      occupation,
      affiliation,
      internalSocialGroup,
    ),
    targetedByFactions,
    commuteWork,
    intelGatheringBias,
  };
}

/**
 * Owner-approved starting Stixx City faction political relationships and
 * emergent intra-faction tension seeds.
 *
 * - Blocc Boys / Back Street: Friendly neutrality (shared markets & commercial relationships).
 * - Blocc Boys / Blips: Friendly neutrality (no mandatory alliance obligation).
 * - Gabriel's Angels / Mudgang: Friendly neutrality (no mandatory alliance obligation).
 * - Blocc Boys / Gabriel's Angels: Escalating hostility.
 * - Blips / Mudgang: Active warfare.
 * - Back Street internal tension: Justice (legitimate business) vs. younger members
 *   questioning his direction (balanced starting pull; outcome never predetermined).
 */
export function createHoodHeroStartingPolitics(day = 1): {
  initialRelations: InitialFactionRelationInput[];
  initialInternalTensions: InitialInternalTensionInput[];
  day: number;
} {
  return {
    day,
    initialRelations: [
      {
        factionA: "blocks",
        factionB: "backstreet",
        stance: "friendly_neutrality",
        hostility: 8,
        cooperation: 62,
        economicTies: 68,
        personalBond: 18,
        hasAllianceObligation: false,
      },
      {
        factionA: "blocks",
        factionB: "blips",
        stance: "friendly_neutrality",
        hostility: 10,
        cooperation: 58,
        economicTies: 50,
        personalBond: 15,
        hasAllianceObligation: false,
      },
      {
        factionA: "angels",
        factionB: "muds",
        stance: "friendly_neutrality",
        hostility: 12,
        cooperation: 56,
        economicTies: 48,
        personalBond: 12,
        hasAllianceObligation: false,
      },
      {
        factionA: "blocks",
        factionB: "angels",
        stance: "escalating_hostility",
        hostility: 68,
        cooperation: 5,
        economicTies: 6,
        personalBond: -48,
        hasAllianceObligation: false,
      },
      {
        factionA: "blips",
        factionB: "muds",
        stance: "active_warfare",
        hostility: 92,
        cooperation: 0,
        economicTies: 0,
        personalBond: -75,
        hasAllianceObligation: false,
      },
    ],
    initialInternalTensions: [
      {
        factionId: "backstreet",
        leaderId: "justice",
        legitimacyMomentum: 54,
        streetPushback: 48,
      },
    ],
  };
}

/**
 * Extracts read-only diplomatic & territorial tables from Codex's `GangWorldView`
 * (with safe Reservoir defaults for standalone preview mode).
 */
export function extractHoodHeroTerritoryData(world?: GangWorldView): {
  factions: FactionDiplomaticInfo[];
  territories: ZoneTerritoryInfo[];
} {
  if (world) {
    return {
      factions: world.factions.map((f) => ({
        id: f.id,
        allies: [...f.allies],
        rivals: [...f.rivals],
      })),
      territories: world.territory.map((t) => ({
        id: t.id,
        controller: t.controller,
        contested: t.contested,
        police: t.police,
      })),
    };
  }

  // Fallback for standalone preview when no GangWorldView is attached.
  return {
    factions: [
      { id: "blocks", allies: [], rivals: ["angels"] },
      { id: "angels", allies: [], rivals: ["blocks"] },
      { id: "backstreet", allies: [], rivals: [] },
      { id: "blips", allies: [], rivals: ["muds"] },
      { id: "muds", allies: [], rivals: ["blips"] },
    ],
    territories: [
      { id: "reservoir", controller: "blocks", contested: false, police: 50 },
      { id: "south", controller: "backstreet", contested: false, police: 55 },
      { id: "rio", controller: "angels", contested: false, police: 45 },
      { id: "nawf", controller: null, contested: true, police: 60 },
      { id: "downtown", controller: null, contested: false, police: 90 },
    ],
  };
}

/**
 * Extracts authoritative faction diplomacy from Codex's `GangWorldView`
 * (`startingPolitics`, live `factions[].allies/rivals`, and `warfare.activeWars`)
 * so `FactionPoliticsEngine` synchronizes directly with Codex as the single source of truth.
 */
export function extractAuthoritativePoliticsFromGangWorld(world: GangWorldView): {
  factionA: FactionId;
  factionB: FactionId;
  authoritativeStance: PoliticalStance;
  hasAllianceObligation: boolean;
  authoritativeOverride: boolean;
}[] {
  const byPair = new Map<
    string,
    {
      factionA: FactionId;
      factionB: FactionId;
      authoritativeStance: PoliticalStance;
      hasAllianceObligation: boolean;
      authoritativeOverride: boolean;
    }
  >();

  const setPair = (
    a: FactionId,
    b: FactionId,
    stance: PoliticalStance,
    hasAllianceObligation: boolean,
    authoritativeOverride: boolean,
  ) => {
    if (a === b) return;
    const [fa, fb] = orderedFactionPair(a, b);
    byPair.set(factionPairKey(fa, fb), {
      factionA: fa,
      factionB: fb,
      authoritativeStance: stance,
      hasAllianceObligation,
      authoritativeOverride,
    });
  };

  // 0. Live persisted authoritative stances from Codex (`world.politics`).
  const persistedPolitics = (
    world as {
      politics?: readonly {
        factions: readonly [FactionId, FactionId];
        stance: "allied" | "friendly-neutral" | "neutral" | "tense" | "hostile" | "active-war";
        hasAllianceObligation: boolean;
      }[];
    }
  ).politics;
  if (Array.isArray(persistedPolitics) && persistedPolitics.length > 0) {
    for (const rel of persistedPolitics) {
      const [a, b] = rel.factions;
      const mapped: PoliticalStance =
        rel.stance === "active-war"
          ? "active_warfare"
          : rel.stance === "hostile"
            ? "escalating_hostility"
            : rel.stance === "friendly-neutral"
              ? "friendly_neutrality"
              : rel.stance;
      setPair(a, b, mapped, rel.hasAllianceObligation, true);
    }
  }

  // 1. Authored opening stances from Codex (`world.startingPolitics`).
  const starting = (
    world as {
      startingPolitics?: readonly {
        factions: readonly [FactionId, FactionId];
        stance: "friendly-neutral" | "hostile" | "active-war";
      }[];
    }
  ).startingPolitics;
  const startingStanceByPair = new Map<string, "friendly-neutral" | "hostile" | "active-war">();
  for (const rel of starting ?? []) {
    const [a, b] = rel.factions;
    const key = factionPairKey(a, b);
    startingStanceByPair.set(key, rel.stance);
    if (!byPair.has(key)) {
      const mapped: PoliticalStance =
        rel.stance === "active-war"
          ? "active_warfare"
          : rel.stance === "hostile"
            ? "escalating_hostility"
            : "friendly_neutrality";
      setPair(a, b, mapped, false, false);
    }
  }

  // 2. Live committed diplomacy from `world.factions` (allies & rivals).
  const factionById = new Map(world.factions.map((f) => [f.id, f]));
  const ids = Array.from(factionById.keys());
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const a = ids[i]!;
      const b = ids[j]!;
      const fa = factionById.get(a)!;
      const fb = factionById.get(b)!;
      const key = factionPairKey(a, b);

      const isAlly = fa.allies.includes(b) || fb.allies.includes(a);
      const isRival = fa.rivals.includes(b) || fb.rivals.includes(a);
      const startStance = startingStanceByPair.get(key);

      if (isAlly) {
        setPair(a, b, "allied", true, true);
      } else if (isRival) {
        const stance: PoliticalStance =
          startStance === "active-war" ? "active_warfare" : "escalating_hostility";
        setPair(a, b, stance, false, true);
      } else if (startStance === "hostile" || startStance === "active-war") {
        // Codex cleared a previously hostile/war rivalry in live GameState -> defer to Codex!
        setPair(a, b, "neutral", false, true);
      }
    }
  }

  // 3. Authoritative persisted active wars (once populated by Codex).
  const activeWars = (
    world as { warfare?: { activeWars?: readonly (readonly [FactionId, FactionId])[] | null } }
  ).warfare?.activeWars;
  if (Array.isArray(activeWars)) {
    for (const [a, b] of activeWars) {
      setPair(a, b, "active_warfare", false, true);
    }
  }

  return Array.from(byPair.values());
}

/**
 * Declarative Hood Hero `HeroProfileConfig` registry.
 *
 * - `quanny`: Initial full Hero autonomy implementation (Reservoir Blocc Boys / Splash Gang figurehead).
 * - `ty-ty`: Unaffiliated Hero NPC & Quanny's twin brother (kin allegiance, no beef with Blocc Boys /
 *   Splash Gang, targeted by Gabriel's Angels, configurable daily Downtown legitimate shift with
 *   unwritten employer, free-time hustling / socializing / street intel).
 * - `mookie`: Promoted Blocc Boys / Splash Gang Hero (supplier role remains deferred).
 * - `mr-lewis`: Business stewardship profile (operates cleanly whether classified Hero or Steward).
 * - `justice`: Back Street Hero pursuing legitimate business amidst emergent internal tension.
 * - Accepts optional `overrides` so work hours and behavioral weights remain configurable rather
 *   than treated as fixed canon.
 */
export function createHoodHeroProfileRegistry(
  overrides?: HeroProfileWeightOverrides,
): Map<string, HeroProfileConfig> {
  const configs: HeroProfileConfig[] = [
    {
      characterId: "quanny",
      weights: {
        agendaModifiers: {
          neighborhood_rounds: 14,
          group_gathering: 8,
          visit_person: 6,
          errand_run: -6,
        },
        anchorContextBias: {
          bando_yard: 4,
          commercial_front: 6,
          community_shared: 5,
          private_porch: -60,
        },
        grievanceAvoidThreshold: 15, // Unforgiving per RESERVOIR_CANON.md §C
        innerCircleTrustThreshold: 25,
        disturbanceStance: "hold_and_assess",
        heatShiftThreshold: 68,
        intelGatheringBias: 0.72,
      },
      policyIds: [
        "territorial_presence",
        "inner_circle_loyalty",
        "unforgiving_grievance",
        "assertive_disturbance",
        "contextual_encounter_proposal",
      ],
      constraints: [
        {
          id: "quanny_no_civilian_porch",
          reason: "Quanny does not loiter on unaffiliated residents' private porches",
          allowCandidate: (cand) => cand.anchorContext !== "private_porch",
        },
      ],
      longTermMotivations: ["earning_control", "crew_cohesion", "standing_defense"],
    },
    {
      characterId: "ty-ty",
      weights: {
        agendaModifiers: {
          work_duty: 16,
          errand_run: 10,
          group_gathering: 8,
          visit_person: 10,
          neighborhood_rounds: 8,
        },
        anchorContextBias: {
          commercial_front: 8,
          community_shared: 8,
          bando_yard: 2,
          private_porch: -45,
        },
        grievanceAvoidThreshold: 25,
        innerCircleTrustThreshold: 20,
        disturbanceStance: "peel_low_profile",
        heatShiftThreshold: 62,
        kinAllegianceIds: ["quanny"],
        protectedFactions: ["blocks"],
        protectedInternalGroups: ["splash-gang"],
        targetedByFactions: ["angels"],
        commuteWork: { ...DEFAULT_TY_TY_WORK_SCHEDULE },
        intelGatheringBias: 0.88,
      },
      policyIds: [
        "kin_allegiance",
        "protected_circle_no_beef",
        "commute_work_duty",
        "street_hustle_intel",
        "contextual_encounter_proposal",
      ],
      constraints: [
        {
          id: "tyty_no_civilian_porch",
          reason: "Ty Ty does not loiter on unaffiliated residents' private porches",
          allowCandidate: (cand) => cand.anchorContext !== "private_porch",
        },
      ],
      longTermMotivations: ["kin_protection", "street_intelligence", "earning_control"],
    },
    {
      characterId: "mookie",
      weights: {
        agendaModifiers: {
          neighborhood_rounds: 10,
          group_gathering: 10,
          visit_person: 6,
          errand_run: 4,
        },
        anchorContextBias: {
          bando_yard: 6,
          commercial_front: 5,
          community_shared: 4,
          private_porch: -55,
        },
        grievanceAvoidThreshold: 18,
        innerCircleTrustThreshold: 24,
        disturbanceStance: "hold_and_assess",
        heatShiftThreshold: 64,
        intelGatheringBias: 0.68,
      },
      policyIds: [
        "territorial_presence",
        "inner_circle_loyalty",
        "assertive_disturbance",
        "contextual_encounter_proposal",
      ],
      constraints: [
        {
          id: "mookie_no_civilian_porch",
          reason: "Mookie does not loiter on unaffiliated residents' private porches",
          allowCandidate: (cand) => cand.anchorContext !== "private_porch",
        },
      ],
      longTermMotivations: ["earning_control", "crew_cohesion"],
    },
    {
      characterId: "mr-lewis",
      weights: {
        agendaModifiers: {
          work_duty: 22,
          errand_run: 8,
          solo_downtime: 10,
          neighborhood_rounds: -18,
          group_gathering: -12,
        },
        anchorContextBias: {
          bando_yard: -90,
          workplace: 16,
          home: 12,
          private_porch: 4,
        },
        grievanceAvoidThreshold: 20,
        innerCircleTrustThreshold: 30,
        disturbanceStance: "retreat_safe",
        heatShiftThreshold: 45,
        intelGatheringBias: 0.4,
      },
      policyIds: ["business_stewardship", "contextual_encounter_proposal"],
      constraints: [
        {
          id: "lewis_no_bando_hangouts",
          reason: "Mr. Lewis keeps out of gang bandos and street operations",
          allowCandidate: (cand) => cand.anchorContext !== "bando_yard",
        },
      ],
      longTermMotivations: ["business_stewardship", "community_stability"],
    },
    {
      characterId: "justice",
      weights: {
        agendaModifiers: {
          work_duty: 18,
          errand_run: 8,
          visit_person: 6,
          neighborhood_rounds: 4,
          group_gathering: 2,
        },
        anchorContextBias: {
          commercial_front: 12,
          workplace: 12,
          community_shared: 6,
          bando_yard: -18,
          private_porch: -50,
        },
        grievanceAvoidThreshold: 20,
        innerCircleTrustThreshold: 25,
        disturbanceStance: "hold_and_assess",
        heatShiftThreshold: 55,
        intelGatheringBias: 0.65,
      },
      policyIds: [
        "business_stewardship",
        "inner_circle_loyalty",
        "contextual_encounter_proposal",
      ],
      constraints: [
        {
          id: "justice_no_civilian_porch",
          reason: "Justice conducts business at commercial and community anchors",
          allowCandidate: (cand) => cand.anchorContext !== "private_porch",
        },
      ],
      longTermMotivations: ["business_stewardship", "crew_cohesion", "community_stability"],
    },
  ];

  const merged = configs.map((cfg) => {
    const ov = overrides?.[cfg.characterId];
    if (!ov) return cfg;
    return {
      ...cfg,
      weights: {
        ...cfg.weights,
        ...ov,
        agendaModifiers: {
          ...cfg.weights.agendaModifiers,
          ...(ov.agendaModifiers ?? {}),
        },
        anchorContextBias: {
          ...cfg.weights.anchorContextBias,
          ...(ov.anchorContextBias ?? {}),
        },
      },
    };
  });

  return new Map(merged.map((c) => [c.characterId, c]));
}
