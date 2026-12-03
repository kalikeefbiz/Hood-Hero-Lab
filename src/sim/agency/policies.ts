import type { DisturbanceEvent } from "../types";
import { evaluateDisturbanceReactionShared } from "./ordinaryController";
import type {
  AgencyEvaluationContext,
  AgendaCandidate,
  AutonomousIntentionProposal,
  DisturbanceReactionDecision,
  HeroBehaviorPolicy,
  HeroPolicyWeights,
  PersonalAgenda,
} from "./types";

/**
 * Reusable BHWE Hero Behavior Policies.
 * Domain-agnostic policy modules composed declaratively in `HeroProfileConfig`
 * so new Heroes never require core engine edits or per-character simulation forks.
 */

export const territorialPresencePolicy: HeroBehaviorPolicy = {
  id: "territorial_presence",
  scoreCandidates(candidates: AgendaCandidate[], ctx: AgencyEvaluationContext, weights: HeroPolicyWeights) {
    const heat = ctx.profile.police;
    const overheated = heat >= weights.heatShiftThreshold;
    for (const c of candidates) {
      if (c.kind === "neighborhood_rounds") {
        // Favor active block check-ins across friendly streets when heat is manageable,
        // while leaving stationary post-up windows open to inner-circle visits and gatherings.
        const isActiveCheck = c.tags.includes("circadian_base") && c.activity === "stroll";
        c.score += overheated ? -22 : isActiveCheck ? 18 : 4;
      }
      if (c.kind === "keep_low" && overheated) {
        c.score += 18;
      }
    }
  },
};

export const innerCircleLoyaltyPolicy: HeroBehaviorPolicy = {
  id: "inner_circle_loyalty",
  scoreCandidates(candidates: AgendaCandidate[], ctx: AgencyEvaluationContext, weights: HeroPolicyWeights) {
    for (const c of candidates) {
      if (c.kind === "visit_person" && c.targetNpcId) {
        const rel = ctx.getRelationship(ctx.profile.id, c.targetNpcId);
        const targetProf = ctx.allProfiles.get(c.targetNpcId);
        if (rel && rel.grievance < weights.grievanceAvoidThreshold) {
          const sameInnerGroup =
            ctx.profile.internalSocialGroup !== null &&
            targetProf?.internalSocialGroup === ctx.profile.internalSocialGroup;
          if (rel.trust >= weights.innerCircleTrustThreshold || rel.affection >= 20 || sameInnerGroup) {
            c.score += 12;
          }
        }
      }
    }
  },
};

export const unforgivingGrievancePolicy: HeroBehaviorPolicy = {
  id: "unforgiving_grievance",
  scoreCandidates(candidates: AgendaCandidate[], ctx: AgencyEvaluationContext, weights: HeroPolicyWeights) {
    for (const c of candidates) {
      if (c.kind === "visit_person" && c.targetNpcId) {
        const rel = ctx.getRelationship(ctx.profile.id, c.targetNpcId);
        if (rel && rel.grievance >= weights.grievanceAvoidThreshold) {
          c.score -= 60;
          c.demeanorCue = "guarded";
        }
      }
    }
  },
};

export const businessStewardshipPolicy: HeroBehaviorPolicy = {
  id: "business_stewardship",
  scoreCandidates(candidates: AgendaCandidate[], _ctx: AgencyEvaluationContext, weights: HeroPolicyWeights) {
    for (const c of candidates) {
      if (c.kind === "work_duty") {
        c.score += weights.agendaModifiers.work_duty ?? 18;
        c.demeanorCue = "purposeful";
      }
      if (c.kind === "errand_run") {
        c.score += weights.agendaModifiers.errand_run ?? 6;
      }
      if (c.kind === "group_gathering" && c.anchorContext === "bando_yard") {
        c.score -= 80;
      }
    }
  },
  evaluateReaction(
    ctx: AgencyEvaluationContext,
    disturbance: DisturbanceEvent,
  ): DisturbanceReactionDecision {
    return evaluateDisturbanceReactionShared(ctx, disturbance, "retreat_safe");
  },
};

export const assertiveDisturbancePolicy: HeroBehaviorPolicy = {
  id: "assertive_disturbance",
  evaluateReaction(
    ctx: AgencyEvaluationContext,
    disturbance: DisturbanceEvent,
    weights: HeroPolicyWeights,
  ): DisturbanceReactionDecision {
    const zonePolice =
      ctx.worldContext.territories.find((t) => t.id === ctx.profile.homeZone)?.police ?? 40;
    const combinedHeat = ctx.profile.police * 0.7 + zonePolice * 0.3;
    if (combinedHeat >= weights.heatShiftThreshold) {
      return evaluateDisturbanceReactionShared(ctx, disturbance, "peel_low_profile");
    }
    return evaluateDisturbanceReactionShared(ctx, disturbance, weights.disturbanceStance);
  },
};

/**
 * Emits strictly non-authoritative contextual encounter / social proposals into the
 * diagnostic proposal buffer (Phase 1 read-only; Phase 2 Codex Contract C5 validates & settles).
 */
export const contextualEncounterProposalPolicy: HeroBehaviorPolicy = {
  id: "contextual_encounter_proposal",
  evaluateEncounterProposals(
    ctx: AgencyEvaluationContext,
    chosen: PersonalAgenda,
  ): AutonomousIntentionProposal[] {
    const proposals: AutonomousIntentionProposal[] = [];
    const zone = ctx.territorial.resolveNodeZone(
      ctx.navIndex.nodeById.get(chosen.targetNodeId) ??
        ctx.navIndex.nodeById.get(ctx.npc.currentNodeId) ??
        { id: ctx.npc.currentNodeId, kind: "sidewalk", x: ctx.npc.x, z: ctx.npc.z },
    );

    // 1. Contextual player approach proposal when player is nearby and Hero has notable relationship/tension.
    const playerCtx = ctx.worldContext.playerContext;
    if (playerCtx) {
      const distToPlayer = Math.hypot(playerCtx.x - ctx.npc.x, playerCtx.z - ctx.npc.z);
      if (distToPlayer <= 10) {
        const rel = ctx.getRelationship(ctx.profile.id, "player");
        if (rel && (rel.grievance >= 20 || rel.trust >= 25)) {
          proposals.push({
            id: `prop:${ctx.profile.id}:player:${ctx.day}:${Math.floor(ctx.minuteOfDay)}`,
            kind: "contextual_player_approach",
            actorId: ctx.profile.id,
            controllerKind: "hero",
            targetId: "player",
            locationId: chosen.destinationId,
            zone,
            day: ctx.day,
            minuteOfDay: Number(ctx.minuteOfDay.toFixed(2)),
            motive:
              rel.grievance >= 20
                ? "Unresolved grievance with nearby player"
                : "Established relationship check-in with nearby player",
            contextTags: rel.grievance >= 20 ? ["grievance", "contextual_check"] : ["standing", "check_in"],
          });
        }
      }
    }

    // 2. Meaningful NPC-to-NPC visit proposal for Phase 2 Codex relationship settlement.
    if (chosen.kind === "visit_person" && chosen.targetNpcId) {
      proposals.push({
        id: `prop:${ctx.profile.id}:visit:${chosen.targetNpcId}:${ctx.day}:${Math.floor(ctx.minuteOfDay)}`,
        kind: "npc_social_exchange",
        actorId: ctx.profile.id,
        controllerKind: "hero",
        targetId: chosen.targetNpcId,
        locationId: chosen.destinationId,
        zone,
        day: ctx.day,
        minuteOfDay: Number(ctx.minuteOfDay.toFixed(2)),
        motive: chosen.reason,
        contextTags: ["hero_visit", "social_exchange"],
      });
    }

    return proposals;
  },
};

export function createDefaultHeroPolicyRegistry(): Map<string, HeroBehaviorPolicy> {
  const list: HeroBehaviorPolicy[] = [
    territorialPresencePolicy,
    innerCircleLoyaltyPolicy,
    unforgivingGrievancePolicy,
    businessStewardshipPolicy,
    assertiveDisturbancePolicy,
    contextualEncounterProposalPolicy,
  ];
  return new Map(list.map((p) => [p.id, p]));
}
