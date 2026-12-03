import type { DisturbanceEvent, GroupSession } from "../types";
import {
  evaluateDisturbanceReactionShared,
  evaluateGroupCompatibilityShared,
  evaluateRoutineAdjustments,
  generateSharedAgendaCandidates,
  selectAgendaWithHysteresis,
} from "./ordinaryController";
import { createDefaultHeroPolicyRegistry } from "./policies";
import type {
  AgencyDecisionResult,
  AgencyEvaluationContext,
  AgendaCandidate,
  AnchorCatalogEntry,
  AutonomousIntentionProposal,
  DisturbanceReactionDecision,
  HeroBehaviorPolicy,
  HeroProfileConfig,
  NpcBehaviorController,
  SocialCompatibilityScore,
} from "./types";

export const DEFAULT_HERO_PROFILE: HeroProfileConfig = {
  characterId: "__default_hero__",
  weights: {
    agendaModifiers: {},
    anchorContextBias: {},
    grievanceAvoidThreshold: 22,
    innerCircleTrustThreshold: 30,
    disturbanceStance: "retreat_safe",
    heatShiftThreshold: 60,
  },
  policyIds: ["contextual_encounter_proposal"],
  constraints: [],
  longTermMotivations: [],
};

export interface HeroNpcControllerOptions {
  profiles?: ReadonlyMap<string, HeroProfileConfig>;
  policies?: ReadonlyMap<string, HeroBehaviorPolicy>;
}

/**
 * Reusable BHWE Hero NPC Controller.
 *
 * Governs characters authoritatively classified as `"hero"` by Codex without
 * hardcoding character-specific simulation forks in the core engine.
 * Composes:
 * 1. Authoritative narrative obligations (highest discretionary priority).
 * 2. Shared BHWE candidate generation & Territorial Awareness filtering.
 * 3. Declarative Hero constraints (`HeroProfileConfig.constraints`).
 * 4. Composable reusable `HeroBehaviorPolicy` modules + profile weights.
 * 5. Commitment hysteresis & non-authoritative encounter/social proposals.
 */
export class HeroNpcController implements NpcBehaviorController {
  readonly kind = "hero" as const;

  private readonly profiles: Map<string, HeroProfileConfig>;
  private readonly policies: Map<string, HeroBehaviorPolicy>;

  constructor(options: HeroNpcControllerOptions = {}) {
    this.profiles = new Map(options.profiles ?? []);
    this.policies = new Map(options.policies ?? createDefaultHeroPolicyRegistry());
  }

  /** Registers or updates a declarative Hero profile without touching core simulation code. */
  registerHeroProfile(config: HeroProfileConfig): void {
    this.profiles.set(config.characterId, config);
  }

  /** Registers a reusable Hero behavioral policy module. */
  registerPolicy(policy: HeroBehaviorPolicy): void {
    this.policies.set(policy.id, policy);
  }

  getProfileConfig(characterId: string): HeroProfileConfig {
    return this.profiles.get(characterId) ?? DEFAULT_HERO_PROFILE;
  }

  private resolvePolicies(config: HeroProfileConfig): HeroBehaviorPolicy[] {
    const out: HeroBehaviorPolicy[] = [];
    for (const id of config.policyIds) {
      const p = this.policies.get(id);
      if (p) out.push(p);
    }
    return out;
  }

  evaluateAgenda(ctx: AgencyEvaluationContext): AgencyDecisionResult {
    const config = this.getProfileConfig(ctx.profile.id);
    const activePolicies = this.resolvePolicies(config);
    const adjustments = evaluateRoutineAdjustments(ctx);

    // 1. Check authoritative narrative obligations first (prioritized over discretionary activities).
    const obligationCandidates = this.buildNarrativeObligationCandidates(ctx);

    // 2. Generate shared candidate pool using Hero's grievance threshold.
    const sharedCandidates = generateSharedAgendaCandidates(ctx, {
      grievanceAvoidThreshold: config.weights.grievanceAvoidThreshold,
    });

    // 3. Apply declarative Hero constraints (never blocks valid narrative obligations).
    const filteredShared = sharedCandidates.filter((cand) =>
      config.constraints.every((constraint) => constraint.allowCandidate(cand, ctx)),
    );

    const candidates: AgendaCandidate[] = [
      ...obligationCandidates,
      ...(filteredShared.length > 0 ? filteredShared : sharedCandidates),
    ];

    // 4. Apply declarative Hero weights and composed reusable policies.
    for (const cand of candidates) {
      if (cand.kind === "narrative_obligation") continue;
      const agendaMod = config.weights.agendaModifiers[cand.kind];
      if (agendaMod !== undefined) {
        cand.score += agendaMod;
      }
      if (cand.anchorContext) {
        const ctxMod = config.weights.anchorContextBias[cand.anchorContext];
        if (ctxMod !== undefined) {
          cand.score += ctxMod;
        }
      }
    }

    for (const policy of activePolicies) {
      policy.scoreCandidates?.(candidates, ctx, config.weights);
    }

    // 5. Select winning agenda with commitment hysteresis.
    const decision = selectAgendaWithHysteresis(ctx, candidates, "hero", adjustments, []);

    // 6. Collect strictly non-authoritative contextual encounter/social proposals.
    const proposals: AutonomousIntentionProposal[] = [];
    for (const policy of activePolicies) {
      const emitted = policy.evaluateEncounterProposals?.(ctx, decision.agenda);
      if (emitted && emitted.length > 0) {
        proposals.push(...emitted);
      }
    }

    return {
      ...decision,
      proposals,
    };
  }

  evaluateDisturbanceReaction(
    ctx: AgencyEvaluationContext,
    disturbance: DisturbanceEvent,
  ): DisturbanceReactionDecision {
    const config = this.getProfileConfig(ctx.profile.id);
    const activePolicies = this.resolvePolicies(config);
    for (const policy of activePolicies) {
      const custom = policy.evaluateReaction?.(ctx, disturbance, config.weights);
      if (custom) return custom;
    }
    return evaluateDisturbanceReactionShared(ctx, disturbance, config.weights.disturbanceStance);
  }

  evaluateGroupCompatibility(
    ctx: AgencyEvaluationContext,
    session: GroupSession,
    anchorEntry?: AnchorCatalogEntry,
  ): SocialCompatibilityScore {
    const config = this.getProfileConfig(ctx.profile.id);
    const activePolicies = this.resolvePolicies(config);
    let score = evaluateGroupCompatibilityShared(
      ctx,
      session,
      anchorEntry,
      config.weights.grievanceAvoidThreshold,
    );
    for (const policy of activePolicies) {
      if (policy.adjustGroupCompatibility) {
        score = policy.adjustGroupCompatibility(score, ctx, session, config.weights);
      }
    }
    return score;
  }

  private buildNarrativeObligationCandidates(ctx: AgencyEvaluationContext): AgendaCandidate[] {
    const out: AgendaCandidate[] = [];
    for (const ob of ctx.narrativeObligations) {
      if (ob.characterId !== ctx.profile.id) continue;
      if (ob.startMinute !== undefined && ctx.minuteOfDay < ob.startMinute) continue;
      if (ob.endMinute !== undefined && ctx.minuteOfDay >= ob.endMinute) continue;

      const targetNode = ctx.navIndex.nodeById.get(ob.targetNodeId);
      if (!targetNode || ctx.blockedNodes.has(ob.targetNodeId)) continue;

      // Even narrative obligations pass through TerritorialEvaluator with their explicit
      // MovementPurpose & authorizationRef so hostile presence is always validated & purposeful.
      const elig = ctx.territorial.isNodeDestinationEligible(
        ctx.profile,
        targetNode,
        ob.movementPurpose,
        ob.authorizationRef,
        ob.activity,
      );
      if (!elig.allowed) continue;

      out.push({
        id: `narrative:${ob.id}`,
        slotId: ctx.circadianSlot.id,
        kind: "narrative_obligation",
        movementPurpose: ob.movementPurpose,
        targetNodeId: ob.targetNodeId,
        destinationId: ob.destinationId,
        destinationLabel: ob.destinationLabel,
        activity: ob.activity,
        reason: ob.reason,
        score: ob.priorityWeight ?? 140,
        minCommitMinutes: 25,
        durationMinutes: ob.endMinute ? Math.max(20, ob.endMinute - ctx.minuteOfDay) : 60,
        authorizationRef: ob.authorizationRef,
        demeanorCue: "purposeful",
        tags: ["narrative_obligation"],
      });
    }
    return out;
  }
}
