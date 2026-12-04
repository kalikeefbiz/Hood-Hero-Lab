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

/**
 * Reusable Hero policy: unwavering allegiance to bonded kin (e.g., twin sibling).
 * Always sides with bonded kin in social sessions and nearby disturbances.
 */
export const kinAllegiancePolicy: HeroBehaviorPolicy = {
  id: "kin_allegiance",
  scoreCandidates(candidates, ctx, weights) {
    const kinIds = new Set(
      weights.kinAllegianceIds ?? ctx.profile.familyRelations.map((r) => r.characterId),
    );
    if (kinIds.size === 0) return;

    for (const cand of candidates) {
      if (cand.kind === "visit_person" && cand.targetNpcId && kinIds.has(cand.targetNpcId)) {
        cand.score += 14;
      }
      if (cand.kind === "group_gathering" && cand.groupSessionId) {
        const sess = ctx.activeSessions.find((s) => s.id === cand.groupSessionId);
        if (sess && sess.participants.some((p) => kinIds.has(p.npcId))) {
          cand.score += 10;
        }
      }
    }
  },
  adjustGroupCompatibility(base, ctx, session, weights) {
    const kinIds = weights.kinAllegianceIds ?? ctx.profile.familyRelations.map((r) => r.characterId);
    if (kinIds.length === 0) return base;

    const kinSet = new Set(kinIds);
    const protectedFactions = new Set(weights.protectedFactions ?? []);
    const protectedGroups = new Set(weights.protectedInternalGroups ?? []);

    // Side with bonded kin: if kin has strong grievance against a non-protected participant, refuse session.
    for (const kinId of kinIds) {
      for (const participant of session.participants) {
        if (participant.npcId === ctx.profile.id || kinSet.has(participant.npcId)) continue;
        const pProfile = ctx.allProfiles.get(participant.npcId);
        const isProtected =
          (pProfile?.affiliation && protectedFactions.has(pProfile.affiliation)) ||
          (pProfile?.internalSocialGroup && protectedGroups.has(pProfile.internalSocialGroup));
        if (isProtected) continue;

        const kinRel = ctx.getRelationship(kinId, participant.npcId);
        if (kinRel && kinRel.grievance >= 20) {
          return {
            ...base,
            eligible: false,
            scoreDelta: -90,
            reason: `Siding with bonded kin (${kinId}) against ${participant.npcId}`,
          };
        }
      }
    }

    if (session.participants.some((p) => kinSet.has(p.npcId)) && base.eligible) {
      return {
        ...base,
        scoreDelta: base.scoreDelta + 18,
        hasFamilyMember: true,
        reason: "Standing with bonded kin",
      };
    }
    return base;
  },
  evaluateReaction(ctx, disturbance, weights) {
    const kinIds = new Set(
      weights.kinAllegianceIds ?? ctx.profile.familyRelations.map((r) => r.characterId),
    );
    if (kinIds.size === 0) return null;

    const kinNear = ctx.allNpcs.find(
      (other) =>
        kinIds.has(other.id) &&
        Math.hypot(other.x - disturbance.x, other.z - disturbance.z) <= disturbance.radius + 8,
    );
    if (!kinNear) return null;

    return {
      stance: "protective_watch",
      targetNodeId: kinNear.currentNodeId,
      destinationId: kinNear.atDestinationId ?? kinNear.currentNodeId,
      destinationLabel: `Backing ${kinNear.displayName}`,
      reason: `Siding with and watching over ${kinNear.displayName} during ${disturbance.label}`,
      shouldRun: true,
      remainingSec: Math.min(8, Math.max(3.5, disturbance.remainingSec)),
      demeanorCue: "guarded",
    };
  },
};

/**
 * Reusable Hero policy: never develops personal beef with protected factions or
 * internal social groups, while avoiding members of factions that actively target them.
 */
export const protectedCircleNoBeefPolicy: HeroBehaviorPolicy = {
  id: "protected_circle_no_beef",
  adjustGroupCompatibility(base, ctx, session, weights) {
    const protectedFactions = new Set(weights.protectedFactions ?? []);
    const protectedGroups = new Set(weights.protectedInternalGroups ?? []);
    const targetingFactions = new Set([
      ...(weights.targetedByFactions ?? []),
      ...(ctx.profile.targetedByFactions ?? []),
    ]);

    // Avoid anyone belonging to a faction that actively targets this Hero.
    for (const participant of session.participants) {
      if (participant.npcId === ctx.profile.id) continue;
      const pProfile = ctx.allProfiles.get(participant.npcId);
      if (pProfile?.affiliation && targetingFactions.has(pProfile.affiliation)) {
        return {
          ...base,
          eligible: false,
          scoreDelta: -120,
          reason: `Avoiding hostile targeting faction (${pProfile.affiliation})`,
        };
      }
    }

    if (protectedFactions.size === 0 && protectedGroups.size === 0) {
      return base;
    }

    let hasProtectedMember = false;
    let hasUnprotectedGrievance = false;
    for (const participant of session.participants) {
      if (participant.npcId === ctx.profile.id) continue;
      const pProfile = ctx.allProfiles.get(participant.npcId);
      const isProtected =
        (pProfile?.affiliation && protectedFactions.has(pProfile.affiliation)) ||
        (pProfile?.internalSocialGroup && protectedGroups.has(pProfile.internalSocialGroup));
      if (isProtected) {
        hasProtectedMember = true;
        continue;
      }
      const rel = ctx.getRelationship(ctx.profile.id, participant.npcId);
      if (rel && rel.grievance >= weights.grievanceAvoidThreshold) {
        hasUnprotectedGrievance = true;
      }
    }

    // Never develop personal beef with protected-circle members.
    if (hasProtectedMember && !hasUnprotectedGrievance) {
      return {
        ...base,
        eligible: true,
        maxGrievance: 0,
        scoreDelta: Math.max(base.scoreDelta, 12) + 8,
        reason: "Protected circle loyalty (no personal beef)",
      };
    }

    return base;
  },
};

/**
 * Reusable Hero policy: daily legitimate commute shift to another zone
 * (supports intentionally unwritten employer without inventing canon).
 */
export const commuteWorkDutyPolicy: HeroBehaviorPolicy = {
  id: "commute_work_duty",
  scoreCandidates(candidates, ctx, weights) {
    const commute = weights.commuteWork ?? ctx.profile.commuteWork;
    if (!commute) return;

    const inShift =
      ctx.minuteOfDay >= commute.startMinute && ctx.minuteOfDay < commute.endMinute;
    if (!inShift) return;

    // Suppress discretionary street hangouts while on daily work shift.
    for (const cand of candidates) {
      if (cand.kind === "group_gathering" || cand.kind === "neighborhood_rounds") {
        cand.score -= 26;
      }
    }

    // Use a safe commercial/transit exit anchor (or home departure node) for off-hood shift.
    const transitAnchor =
      ctx.anchors.find((a) => a.contextKind === "commercial_front") ??
      ctx.anchors.find((a) => a.anchor.nodeId === ctx.profile.homeNodeId);
    const targetNodeId = transitAnchor?.anchor.nodeId ?? ctx.profile.homeNodeId;

    candidates.push({
      id: `commute_work:${commute.zone}:${ctx.day}`,
      slotId: ctx.circadianSlot.id,
      kind: "work_duty",
      movementPurpose: "personal_obligation",
      targetNodeId,
      destinationId: `commute.${commute.zone}`,
      destinationLabel: commute.label,
      activity: "work_shift",
      reason: commute.employerUnwritten
        ? `Daily legitimate work shift (${commute.label})`
        : `Daily work shift (${commute.label})`,
      score: 76,
      minCommitMinutes: 45,
      durationMinutes: Math.max(45, commute.endMinute - ctx.minuteOfDay),
      anchorContext: "workplace",
      demeanorCue: "purposeful",
      tags: ["commute_work", "legitimate_job", commute.zone],
    });
  },
};

/**
 * Reusable Hero policy: outside work hours, spends free time hustling, socializing,
 * and gathering street information across commercial and community spots.
 */
export const streetHustleIntelPolicy: HeroBehaviorPolicy = {
  id: "street_hustle_intel",
  scoreCandidates(candidates, ctx, weights) {
    const commute = weights.commuteWork ?? ctx.profile.commuteWork;
    const inShift =
      commute !== undefined &&
      commute !== null &&
      ctx.minuteOfDay >= commute.startMinute &&
      ctx.minuteOfDay < commute.endMinute;
    if (inShift) return;

    for (const cand of candidates) {
      if (cand.kind === "errand_run") cand.score += 10;
      if (cand.kind === "group_gathering") cand.score += 8;
      if (cand.kind === "visit_person") cand.score += 8;
      if (cand.kind === "neighborhood_rounds") cand.score += 10;
      if (cand.anchorContext === "commercial_front" || cand.anchorContext === "community_shared") {
        cand.score += 5;
      }
    }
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
    kinAllegiancePolicy,
    protectedCircleNoBeefPolicy,
    commuteWorkDutyPolicy,
    streetHustleIntelPolicy,
  ];
  return new Map(list.map((p) => [p.id, p]));
}
