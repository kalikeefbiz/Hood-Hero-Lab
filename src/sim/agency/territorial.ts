import type { FactionId, ZoneId } from "../../core/GameState";
import type { ActivityKind, NavNode } from "../types";
import type {
  BehavioralProfile,
  FactionDiplomaticInfo,
  ITerritorialEvaluator,
  MovementPurpose,
  TerritorialEligibilityResult,
  TerritorialPosture,
  ZoneTerritoryInfo,
} from "./types";

const IDLE_LOITERING_ACTIVITIES: ReadonlySet<ActivityKind> = new Set([
  "stroll",
  "post_up",
  "home_rest",
]);

export interface TerritorialEvaluatorOptions {
  factions: readonly FactionDiplomaticInfo[];
  territories: readonly ZoneTerritoryInfo[];
  activeWarPairs?: readonly (readonly [FactionId, FactionId])[];
  resolveNodeZone: (node: NavNode) => ZoneId;
}

/**
 * Reusable BHWE Territorial Awareness evaluator.
 *
 * Physical connectivity in `NavMap` does NOT establish behavioral eligibility.
 * Enforces territorial posture on BOTH destination selection and A* route traversal:
 * - Gang-affiliated characters never enter hostile territory for discretionary
 *   `routine_movement` or `personal_obligation`.
 * - Purposeful hostile-territory entry requires an explicit validated authorization
 *   (`authorized_faction_activity` or `autonomous_gameplay_event` with an authorizationRef
 *   and concrete non-loitering activity) or `forced_or_emergency`.
 * - Foreign non-enemy faction territory is blocked for gang-affiliated discretionary
 *   `routine_movement` while allowing explicit obligations or authorized events.
 */
export class TerritorialEvaluator implements ITerritorialEvaluator {
  private readonly factionById: Map<FactionId, FactionDiplomaticInfo>;
  private readonly territoryByZone: Map<ZoneId, ZoneTerritoryInfo>;
  private readonly activeWars: Set<string>;
  private readonly zoneResolver: (node: NavNode) => ZoneId;

  constructor(options: TerritorialEvaluatorOptions) {
    this.factionById = new Map(options.factions.map((f) => [f.id, f]));
    this.territoryByZone = new Map(options.territories.map((t) => [t.id, t]));
    this.activeWars = new Set<string>();
    for (const [a, b] of options.activeWarPairs ?? []) {
      this.activeWars.add(`${a}|${b}`);
      this.activeWars.add(`${b}|${a}`);
    }
    this.zoneResolver = options.resolveNodeZone;
  }

  resolveNodeZone(node: NavNode): ZoneId {
    return this.zoneResolver(node);
  }

  getTerritory(zone: ZoneId): ZoneTerritoryInfo | undefined {
    return this.territoryByZone.get(zone);
  }

  evaluatePosture(
    actor: Pick<BehavioralProfile, "affiliation" | "homeZone">,
    targetZone: ZoneId,
  ): TerritorialPosture {
    const territory = this.territoryByZone.get(targetZone);
    const controller = territory?.controller ?? null;
    const affiliation = actor.affiliation;

    if (!affiliation) {
      if (targetZone === actor.homeZone) return "home_friendly";
      if (territory?.contested) return "contested";
      return controller ? "neutral_commercial" : "neutral_commercial";
    }

    if (controller === affiliation) {
      return territory?.contested ? "contested" : "home_friendly";
    }

    if (controller === null) {
      if (territory?.contested) return "contested";
      return targetZone === actor.homeZone ? "home_friendly" : "neutral_commercial";
    }

    const faction = this.factionById.get(affiliation);
    const controllerFaction = this.factionById.get(controller);

    const isEnemy =
      faction?.rivals.includes(controller) ||
      controllerFaction?.rivals.includes(affiliation) ||
      this.activeWars.has(`${affiliation}|${controller}`);
    if (isEnemy) {
      return "hostile";
    }

    const isAlly =
      faction?.allies.includes(controller) ||
      controllerFaction?.allies.includes(affiliation);
    if (isAlly) {
      return territory?.contested ? "contested" : "allied";
    }

    return "foreign_faction";
  }

  canSelectDestination(
    actor: Pick<BehavioralProfile, "affiliation" | "homeZone" | "stress" | "police">,
    targetZone: ZoneId,
    purpose: MovementPurpose,
    authorizationRef?: string | null,
    activity?: ActivityKind,
  ): TerritorialEligibilityResult {
    const posture = this.evaluatePosture(actor, targetZone);

    if (purpose === "forced_or_emergency") {
      return {
        allowed: true,
        posture,
        reason: "Emergency or forced movement permitted across territory",
      };
    }

    if (posture === "hostile") {
      if (
        purpose === "authorized_faction_activity" ||
        purpose === "autonomous_gameplay_event"
      ) {
        if (!authorizationRef) {
          return {
            allowed: false,
            posture,
            reason: "Hostile-territory entry requires an explicit validated authorization reference",
          };
        }
        if (activity && IDLE_LOITERING_ACTIVITIES.has(activity)) {
          return {
            allowed: false,
            posture,
            reason: "Hostile-territory presence requires an active purposeful activity, not idle loitering",
          };
        }
        return {
          allowed: true,
          posture,
          reason: `Purposeful hostile-territory activity authorized (${authorizationRef})`,
        };
      }
      return {
        allowed: false,
        posture,
        reason: `Blocked ${purpose} into hostile territory (${targetZone})`,
      };
    }

    if (posture === "foreign_faction" && actor.affiliation !== null) {
      if (purpose === "routine_movement") {
        return {
          allowed: false,
          posture,
          reason: `Gang-affiliated character will not casually wander into foreign faction territory (${targetZone})`,
        };
      }
      if (purpose === "personal_obligation" && !authorizationRef) {
        return {
          allowed: true,
          posture,
          reason: `Cautious personal obligation into foreign territory (${targetZone})`,
        };
      }
    }

    return {
      allowed: true,
      posture,
      reason: `Destination permitted (${posture})`,
    };
  }

  isNodeDestinationEligible(
    actor: Pick<BehavioralProfile, "affiliation" | "homeZone" | "stress" | "police">,
    node: NavNode,
    purpose: MovementPurpose,
    authorizationRef?: string | null,
    activity?: ActivityKind,
  ): TerritorialEligibilityResult {
    const zone = this.resolveNodeZone(node);
    return this.canSelectDestination(actor, zone, purpose, authorizationRef, activity);
  }

  /**
   * Produces a per-node traversal cost multiplier for A* pathfinding:
   * - `Infinity` blocks transit through hostile or disallowed foreign zones.
   * - `> 1` adds mild friction through contested or high-heat zones.
   */
  createRouteCostPredicate(
    actor: Pick<BehavioralProfile, "affiliation" | "homeZone" | "stress" | "police">,
    purpose: MovementPurpose,
    authorizationRef?: string | null,
  ): (node: NavNode) => number {
    const cache = new Map<ZoneId, number>();

    const costForZone = (zone: ZoneId): number => {
      const cached = cache.get(zone);
      if (cached !== undefined) return cached;

      const posture = this.evaluatePosture(actor, zone);
      let multiplier = 1;

      if (purpose === "forced_or_emergency") {
        multiplier = posture === "hostile" ? 2.5 : 1;
      } else if (posture === "hostile") {
        const hasAuth =
          (purpose === "authorized_faction_activity" ||
            purpose === "autonomous_gameplay_event") &&
          Boolean(authorizationRef);
        multiplier = hasAuth ? 1.8 : Infinity;
      } else if (posture === "foreign_faction" && actor.affiliation !== null) {
        multiplier = purpose === "routine_movement" ? Infinity : 1.6;
      } else if (posture === "contested") {
        multiplier = 1.45;
      }

      cache.set(zone, multiplier);
      return multiplier;
    };

    return (node: NavNode) => costForZone(this.resolveNodeZone(node));
  }
}
