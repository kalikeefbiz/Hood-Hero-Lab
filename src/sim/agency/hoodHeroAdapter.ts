import type { ZoneId } from "../../core/GameState";
import { HOUSEHOLDS, GATHERING_SPOTS } from "../../strip/cityMap";
import type { GangWorldView } from "../../systems/gang";
import type { HangoutAnchor, NavNode, SimNpcProfile } from "../types";
import type {
  AnchorCatalogEntry,
  AnchorContextKind,
  BehavioralProfile,
  DerivedBehavioralPreferences,
  FactionDiplomaticInfo,
  HeroProfileConfig,
  ZoneTerritoryInfo,
} from "./types";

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

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Resolves the canonical `ZoneId` of a `NavNode` in Stixx City without requiring
 * edits to Claude's `src/strip/navMap.ts`.
 */
export function resolveHoodHeroNodeZone(
  node: Pick<NavNode, "id" | "locationId" | "homeId" | "street" | "z">,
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

  if (node.street) {
    if (SOUTHSIDE_STREETS.has(node.street)) return "south";
    if (RESERVOIR_STREETS.has(node.street)) return "reservoir";
  }

  // Kirkwood St runs north-south connecting Reservoir (z <= 112) to Southside (z >= 135).
  if (node.z >= 135) return "south";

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
  const classification =
    rawClass === "hero" || rawClass === "ordinary"
      ? rawClass
      : simProfile.classification ?? "unclassified";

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
      { id: "blocks", allies: ["blips"], rivals: ["angels"] },
      { id: "angels", allies: ["muds"], rivals: ["blocks"] },
      { id: "backstreet", allies: [], rivals: [] },
      { id: "blips", allies: ["blocks"], rivals: ["muds"] },
      { id: "muds", allies: ["angels"], rivals: ["blips"] },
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
 * Declarative Hood Hero `HeroProfileConfig` registry.
 *
 * - `quanny`: Initial full Hero autonomy implementation (Reservoir Blocc Boys / Splash Gang figurehead).
 * - `mr-lewis`: Lightweight reusable `business_stewardship` Hero profile (Lil Jay's Market owner).
 * - Future Heroes (`mega`, `flacco`, `pablo`, `loco`, `justice`, `dizzy`, `babycanon`, `joker`)
 *   can be registered declaratively here without modifying core simulation code.
 */
export function createHoodHeroProfileRegistry(): Map<string, HeroProfileConfig> {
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
  ];

  return new Map(configs.map((c) => [c.characterId, c]));
}
