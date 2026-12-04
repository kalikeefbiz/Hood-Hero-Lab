import type { Relationship } from "../../core/GameState";
import type { DisturbanceEvent, GroupSession, NavNode, SimNpcState } from "../types";
import type {
  AgencyDecisionResult,
  AgencyEvaluationContext,
  AgendaCandidate,
  AnchorCatalogEntry,
  BehavioralProfile,
  DailyDisposition,
  DemeanorCue,
  DisturbanceReactionDecision,
  NpcBehaviorController,
  PersonalAgenda,
  RoutineAdjustment,
  SocialCompatibilityScore,
} from "./types";

const SWITCH_HYSTERESIS_MARGIN = 22;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hashUnit(seed: number, day: number, id: string, salt: number): number {
  let h = (seed ^ Math.imul(day + 17, 374761393) ^ Math.imul(salt, 668265263)) >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Deterministic daily disposition offset in [-0.20, +0.20].
 * Seeded per (seed, day, npcId) and modulated by authoritative stress/police
 * so no two characters (including twins) share identical daily moods.
 */
export function computeDailyDisposition(
  seed: number,
  day: number,
  npcId: string,
  stress: number,
  police: number,
): DailyDisposition {
  const energyRoll = (hashUnit(seed, day, npcId, 11) - 0.5) * 0.34;
  const socialRoll = (hashUnit(seed, day, npcId, 23) - 0.5) * 0.34;
  const cautionRoll = (hashUnit(seed, day, npcId, 37) - 0.5) * 0.28;
  const stressPenalty = (clamp(stress, 0, 100) / 100) * 0.16;
  const heatBoost = (clamp(police, 0, 100) / 100) * 0.16;

  return {
    day,
    energy: Number(clamp(energyRoll - stressPenalty, -0.22, 0.22).toFixed(3)),
    sociability: Number(clamp(socialRoll - stressPenalty * 0.7, -0.22, 0.22).toFixed(3)),
    caution: Number(clamp(cautionRoll + heatBoost, -0.22, 0.22).toFixed(3)),
  };
}

/**
 * Computes active non-authoritative same-day routine adjustments from
 * authoritative stress, police heat, regional tension, and routine discipline.
 */
export function evaluateRoutineAdjustments(ctx: AgencyEvaluationContext): RoutineAdjustment[] {
  const { profile, worldContext, day, minuteOfDay } = ctx;
  const zoneTension = worldContext.regionalTensionByZone[profile.homeZone] ?? 0;
  const zonePolice =
    worldContext.territories.find((t) => t.id === profile.homeZone)?.police ?? 40;
  const adjustments: RoutineAdjustment[] = [];

  if (profile.stress >= 45) {
    adjustments.push({
      kind: "extended_rest",
      reason: "High personal stress — prioritizing quiet decompression",
      expiresDay: day,
      expiresMinute: Math.min(1440, minuteOfDay + 180),
    });
  }

  const combinedHeat = profile.police * 0.65 + zonePolice * 0.25 + zoneTension * 45;
  if (combinedHeat >= 48 && (profile.affiliation !== null || profile.traits.lawful < 50)) {
    adjustments.push({
      kind: "heat_detour",
      reason: "Elevated local heat — avoiding exposed corners",
      expiresDay: day,
      expiresMinute: Math.min(1440, minuteOfDay + 150),
    });
  }

  if (zoneTension >= 0.35 && profile.preferences.cautionSensitivity >= 0.55) {
    adjustments.push({
      kind: "early_wind_down",
      reason: "Neighborhood tension — shortening discretionary outings",
      expiresDay: day,
      expiresMinute: Math.min(1440, minuteOfDay + 180),
    });
  }

  if (profile.preferences.routineDiscipline < 0.35 && ctx.agencyState.dailyDisposition.energy < -0.05) {
    adjustments.push({
      kind: "late_start",
      reason: "Low routine discipline & sluggish morning",
      expiresDay: day,
      expiresMinute: Math.min(720, minuteOfDay + 90),
      minuteOffset: 25,
    });
  }

  return adjustments;
}

/**
 * Evaluates whether a character is socially & contextually eligible for a specific
 * anchor (prevents gang spillover onto unaffiliated private porches and keeps civilians
 * out of gang bandos).
 */
export function isAnchorContextEligible(
  profile: BehavioralProfile,
  entry: AnchorCatalogEntry,
  ctx: AgencyEvaluationContext,
): boolean {
  const { contextKind, ownerResidentIds } = entry;
  if (ownerResidentIds.includes(profile.id)) return true;

  if (contextKind === "bando_yard") {
    // Only gang-affiliated members gather in bando yards; if the yard's residents belong to a
    // distinct internal social group, non-members need strong positive trust to drop in.
    if (!profile.affiliation) return false;
    const residentGroups = new Set(
      ownerResidentIds
        .map((rid) => ctx.allProfiles.get(rid)?.internalSocialGroup ?? null)
        .filter((g): g is NonNullable<typeof g> => g !== null),
    );
    if (
      residentGroups.size > 0 &&
      (!profile.internalSocialGroup || !residentGroups.has(profile.internalSocialGroup))
    ) {
      return ownerResidentIds.some((rid) => {
        const rel = ctx.getRelationship(profile.id, rid);
        return rel !== null && rel.trust >= 25 && rel.grievance < 15;
      });
    }
    return true;
  }

  if (contextKind === "private_porch") {
    // Private porches are strictly for residents or personally known low-grievance neighbors.
    if (profile.affiliation !== null && ownerResidentIds.length > 0) {
      // Affiliated gang members don't crowd a civilian homeowner's private porch unless close acquaintances.
      return ownerResidentIds.some((rid) => {
        const rel = ctx.getRelationship(profile.id, rid);
        return rel !== null && rel.trust >= 25 && rel.affection >= 10 && rel.grievance < 10;
      });
    }
    if (ownerResidentIds.length === 0) {
      return profile.affiliation === null;
    }
    return ownerResidentIds.some((rid) => {
      const rel = ctx.getRelationship(profile.id, rid);
      return rel !== null && (rel.trust >= 14 || rel.affection >= 10) && rel.grievance < 15;
    });
  }

  return true;
}

/**
 * Shared multi-dimensional relationship compatibility evaluator for GroupSessions.
 * Uses raw directed `trust`, `respect`, `affection`, `grievance` and structural
 * `familyRelations` (without injecting an automatic emotional bonus for family ties).
 */
export function evaluateGroupCompatibilityShared(
  ctx: AgencyEvaluationContext,
  session: GroupSession,
  anchorEntry?: AnchorCatalogEntry,
  grievanceAvoidThreshold = 25,
): SocialCompatibilityScore {
  const { profile } = ctx;

  if (anchorEntry && !isAnchorContextEligible(profile, anchorEntry, ctx)) {
    return {
      eligible: false,
      scoreDelta: -100,
      maxGrievance: 0,
      avgTrust: 0,
      hasCloseAssociate: false,
      hasFamilyMember: false,
      reason: `Anchor context (${anchorEntry.contextKind}) is not appropriate for ${profile.displayName}`,
    };
  }

  const others = session.participants.filter((p) => p.npcId !== profile.id);
  if (others.length === 0) {
    return {
      eligible: true,
      scoreDelta: 0,
      maxGrievance: 0,
      avgTrust: 0,
      hasCloseAssociate: false,
      hasFamilyMember: false,
      reason: "Open gathering anchor",
    };
  }

  const familySet = new Set(profile.familyRelations.map((f) => f.characterId));
  let maxGrievance = 0;
  let trustSum = 0;
  let scoreDelta = 0;
  let hasCloseAssociate = false;
  let hasFamilyMember = false;

  for (const part of others) {
    const rel: Relationship | null = ctx.getRelationship(profile.id, part.npcId);
    const reverseRel: Relationship | null = ctx.getRelationship(part.npcId, profile.id);
    const grievance = Math.max(rel?.grievance ?? 0, (reverseRel?.grievance ?? 0) * 0.7);
    const trust = rel?.trust ?? 0;
    const respect = rel?.respect ?? 0;
    const affection = rel?.affection ?? 0;

    if (grievance > maxGrievance) maxGrievance = grievance;
    trustSum += trust;

    if (familySet.has(part.npcId)) {
      hasFamilyMember = true;
      // Family identity is tracked structurally; NO automatic emotional score bonus is added.
    }

    if (grievance >= grievanceAvoidThreshold) {
      return {
        eligible: false,
        scoreDelta: -80 - grievance,
        maxGrievance,
        avgTrust: trustSum / others.length,
        hasCloseAssociate,
        hasFamilyMember,
        reason: `Avoiding gathering due to grievance (${Math.round(grievance)}) with ${part.npcId}`,
      };
    }

    if (trust < -12) {
      scoreDelta -= 18;
    } else {
      const pairPull =
        trust * 0.22 + respect * 0.14 + affection * 0.34 - grievance * 0.75;
      scoreDelta += clamp(pairPull, -18, 22);
    }

    if (affection >= 20 || (trust >= 30 && grievance < 10)) {
      hasCloseAssociate = true;
    }

    const otherProf = ctx.allProfiles.get(part.npcId);
    if (
      profile.internalSocialGroup &&
      otherProf?.internalSocialGroup === profile.internalSocialGroup &&
      grievance < 15
    ) {
      scoreDelta += 7;
    }
  }

  const avgTrust = trustSum / others.length;
  const normalizedDelta = clamp(scoreDelta / Math.sqrt(others.length), -30, 28);

  return {
    eligible: true,
    scoreDelta: normalizedDelta,
    maxGrievance,
    avgTrust,
    hasCloseAssociate,
    hasFamilyMember,
    reason: hasCloseAssociate
      ? "Strong personal ties at gathering"
      : avgTrust >= 15
        ? "Comfortable acquaintances present"
        : "Neutral neighborhood company",
  };
}

function isNodeReachableQuick(
  ctx: AgencyEvaluationContext,
  targetNodeId: string,
  purpose: AgendaCandidate["movementPurpose"],
  authorizationRef?: string | null,
): boolean {
  const targetNode = ctx.navIndex.nodeById.get(targetNodeId);
  if (!targetNode || ctx.blockedNodes.has(targetNodeId)) return false;

  const elig = ctx.territorial.isNodeDestinationEligible(
    ctx.profile,
    targetNode,
    purpose,
    authorizationRef,
  );
  if (!elig.allowed) return false;

  if (ctx.npc.currentNodeId === targetNodeId) return true;
  // O(1) connected-component check when no dynamic blocks exist.
  if (ctx.blockedNodes.size === 0 && ctx.navIndex.componentByNodeId) {
    const startComp = ctx.navIndex.componentByNodeId.get(ctx.npc.currentNodeId);
    const endComp = ctx.navIndex.componentByNodeId.get(targetNodeId);
    if (startComp !== undefined && endComp !== undefined) {
      return startComp === endComp;
    }
  }
  return true;
}

/**
 * Generates the shared bounded candidate pool (~6–10 options) evaluated by both
 * `OrdinaryNpcController` and `HeroNpcController` (which then applies Hero policies
 * and constraints on top without duplicating candidate generation).
 */
export function generateSharedAgendaCandidates(
  ctx: AgencyEvaluationContext,
  options: { grievanceAvoidThreshold?: number } = {},
): AgendaCandidate[] {
  const {
    profile,
    npc,
    agencyState,
    worldContext,
    circadianSlot,
    anchors,
    activeSessions,
    allNpcs,
    allProfiles,
  } = ctx;
  const prefs = profile.preferences;
  const disp = agencyState.dailyDisposition;
  const zoneTension = worldContext.regionalTensionByZone[profile.homeZone] ?? 0;
  const zonePolice =
    worldContext.territories.find((t) => t.id === profile.homeZone)?.police ?? 40;
  const recentSet = new Set(agencyState.recentActivityKeys);
  const grievanceThreshold = options.grievanceAvoidThreshold ?? 25;

  const candidates: AgendaCandidate[] = [];
  const isNightRestWindow =
    circadianSlot.activity === "home_rest" &&
    (ctx.minuteOfDay < 450 || ctx.minuteOfDay >= 1260);
  const isWorkWindow =
    circadianSlot.activity === "work_shift" ||
    (profile.hasShiftToday && ctx.minuteOfDay >= 480 && ctx.minuteOfDay < 1080);

  // 1. Baseline circadian slot candidate (preserves work shifts, overnight rest, and natural daily rhythm).
  if (isNodeReachableQuick(ctx, circadianSlot.targetNodeId, isWorkWindow || isNightRestWindow ? "personal_obligation" : "routine_movement")) {
    const baseScore = isNightRestWindow
      ? 92 + prefs.routineDiscipline * 12
      : isWorkWindow
        ? 76 + prefs.routineDiscipline * 20 - (profile.stress >= 75 ? 14 : 0)
        : circadianSlot.activity === "home_rest"
          ? 48 + prefs.solitudePreference * 18 + (profile.stress / 100) * 20
          : circadianSlot.flexibleHangout
            ? 24 // Flexible hangout windows intentionally defer to dynamic candidates below
            : 46 + prefs.routineDiscipline * 16;

    candidates.push({
      id: `slot:${circadianSlot.id}`,
      slotId: circadianSlot.id,
      kind: isWorkWindow
        ? "work_duty"
        : circadianSlot.activity === "home_rest"
          ? "solo_downtime"
          : circadianSlot.activity === "shop_errand"
            ? "errand_run"
            : circadianSlot.activity === "visit_neighbor"
              ? "visit_person"
              : profile.affiliation
                ? "neighborhood_rounds"
                : "solo_downtime",
      movementPurpose: isWorkWindow || isNightRestWindow ? "personal_obligation" : "routine_movement",
      targetNodeId: circadianSlot.targetNodeId,
      destinationId: circadianSlot.destinationId,
      destinationLabel: circadianSlot.destinationLabel,
      activity: circadianSlot.activity,
      reason: circadianSlot.reason,
      score: baseScore,
      minCommitMinutes: isWorkWindow || isNightRestWindow ? 35 : 22,
      durationMinutes: Math.max(25, circadianSlot.endMinute - ctx.minuteOfDay),
      demeanorCue: isWorkWindow ? "purposeful" : "relaxed",
      tags: ["circadian_base"],
    });
  }

  // 2. Solo downtime / decompression (home or quiet local porch/bench).
  //    Ensures individuals can deliberately choose solitude instead of gathering with a faction.
  if (isNodeReachableQuick(ctx, profile.homeNodeId, "personal_obligation")) {
    const soloScore =
      (isNightRestWindow ? 95 : 26) +
      prefs.solitudePreference * 26 +
      agencyState.socialFatigue * 30 +
      (profile.stress / 100) * 26 -
      disp.energy * 22 -
      disp.sociability * 18 -
      (isWorkWindow ? 38 : 0);

    candidates.push({
      id: `solo:${profile.homeNodeId}`,
      slotId: circadianSlot.id,
      kind: "solo_downtime",
      movementPurpose: "personal_obligation",
      targetNodeId: profile.homeNodeId,
      destinationId: profile.homeDestinationId,
      destinationLabel:
        anchors.find((a) => a.anchor.nodeId === profile.homeNodeId)?.anchor.label ??
        profile.homeDestinationId,
      activity: "home_rest",
      reason:
        profile.stress >= 45
          ? "Taking quiet time alone to decompress"
          : agencyState.socialFatigue >= 0.45
            ? "Stepping back for some solo time"
            : "Handling personal time at home",
      score: soloScore,
      minCommitMinutes: 25,
      durationMinutes: 45,
      anchorContext: "home",
      demeanorCue: "relaxed",
      tags: ["solo", "home"],
    });
  }

  // During deep overnight rest window, skip discretionary daytime social/errand generation
  // so the neighborhood settles authentically at night.
  if (isNightRestWindow) {
    return candidates;
  }

  // 3. Keep-low behavioral adjustment when police heat or regional tension is elevated.
  const heatPressure = profile.police * 0.7 + zonePolice * 0.25 + zoneTension * 48;
  if (heatPressure >= 38 && isNodeReachableQuick(ctx, profile.homeNodeId, "personal_obligation")) {
    const keepLowScore =
      18 +
      (heatPressure - 35) * 0.75 +
      prefs.cautionSensitivity * 22 +
      disp.caution * 25 -
      prefs.riskAppetite * 14 -
      (isWorkWindow ? 28 : 0);

    candidates.push({
      id: `keep_low:${profile.homeNodeId}`,
      slotId: circadianSlot.id,
      kind: "keep_low",
      movementPurpose: "personal_obligation",
      targetNodeId: profile.homeNodeId,
      destinationId: profile.homeDestinationId,
      destinationLabel:
        anchors.find((a) => a.anchor.nodeId === profile.homeNodeId)?.anchor.label ??
        profile.homeDestinationId,
      activity: "home_rest",
      reason: "Keeping a low profile while heat is up on the block",
      score: keepLowScore,
      minCommitMinutes: 30,
      durationMinutes: 60,
      anchorContext: "home",
      demeanorCue: "guarded",
      tags: ["heat_avoidance", "solo"],
    });
  }

  // 4. Visit a specific acquaintance, close associate, or family contact (`visit_person`).
  let bestPeer: {
    target: SimNpcState;
    targetProfile: BehavioralProfile;
    score: number;
    reason: string;
    isFamily: boolean;
  } | null = null;
  const familySet = new Set(profile.familyRelations.map((f) => f.characterId));

  for (const other of allNpcs) {
    if (other.id === profile.id) continue;
    if (!other.atDestinationId) continue; // Prefer visiting someone currently settled at a spot
    const otherProfile = allProfiles.get(other.id);
    if (!otherProfile) continue;

    const rel = ctx.getRelationship(profile.id, other.id);
    if (!rel) continue;
    if (rel.grievance >= grievanceThreshold || rel.trust < 8) continue;

    // Avoid visiting across disallowed territory.
    if (!isNodeReachableQuick(ctx, other.currentNodeId, "routine_movement")) continue;

    const isFamily = familySet.has(other.id);
    const sameGroup =
      profile.internalSocialGroup !== null &&
      otherProfile.internalSocialGroup === profile.internalSocialGroup;

    // Score purely on directed relationship + shared context; NO unapproved emotional bonus for family.
    let visitScore =
      12 +
      rel.trust * 0.26 +
      rel.affection * 0.36 +
      rel.respect * 0.12 -
      rel.grievance * 0.9 +
      (sameGroup ? 7 : 0) +
      prefs.socialPull * 14 +
      disp.sociability * 18 -
      agencyState.socialFatigue * 26 -
      (isWorkWindow ? 32 : 0);

    if (recentSet.has(`visit:${other.id}`)) {
      visitScore -= 22;
    }

    const dist = Math.hypot(other.x - npc.x, other.z - npc.z);
    visitScore -= Math.min(8, dist * 0.045);

    if (!bestPeer || visitScore > bestPeer.score) {
      bestPeer = {
        target: other,
        targetProfile: otherProfile,
        score: visitScore,
        isFamily,
        reason:
          rel.affection >= 20
            ? `Checking in with close associate ${other.displayName}`
            : isFamily
              ? `Stopping by to check on ${other.displayName}`
              : `Visiting ${other.displayName} in the neighborhood`,
      };
    }
  }

  if (bestPeer && bestPeer.score > 20) {
    const targetNode = ctx.navIndex.nodeById.get(bestPeer.target.currentNodeId);
    candidates.push({
      id: `visit:${bestPeer.target.id}`,
      slotId: circadianSlot.id,
      kind: "visit_person",
      movementPurpose: "routine_movement",
      targetNodeId: bestPeer.target.currentNodeId,
      destinationId:
        bestPeer.target.atDestinationId ??
        targetNode?.homeId ??
        targetNode?.locationId ??
        bestPeer.target.currentNodeId,
      destinationLabel: bestPeer.target.goal.destinationLabel,
      activity: "visit_neighbor",
      reason: bestPeer.reason,
      score: bestPeer.score,
      minCommitMinutes: 20,
      durationMinutes: 35,
      targetNpcId: bestPeer.target.id,
      demeanorCue: "social",
      tags: bestPeer.isFamily ? ["social", "family_contact"] : ["social", "acquaintance"],
    });
  }

  // 5. Relationship-aware GroupSession gathering (`group_gathering`) — available to BOTH
  //    affiliated and unaffiliated residents at context-appropriate anchors!
  const sessionByAnchor = new Map(
    activeSessions
      .filter((s) => s.state !== "dissolving")
      .map((s) => [s.anchorNodeId, s]),
  );

  let bestJoinCandidate: AgendaCandidate | null = null;
  let bestHostCandidate: AgendaCandidate | null = null;

  for (const entry of anchors) {
    const { anchor, contextKind } = entry;
    if (!isAnchorContextEligible(profile, entry, ctx)) continue;
    if (!isNodeReachableQuick(ctx, anchor.nodeId, "routine_movement")) continue;

    const existing = sessionByAnchor.get(anchor.nodeId);
    const occ = existing ? existing.participants.length : 0;
    const isAlreadyIn = existing?.participants.some((p) => p.npcId === profile.id) ?? false;

    if (!isAlreadyIn && (occ >= anchor.maxCapacity || (existing && occ >= existing.maxSize))) {
      continue;
    }

    const dist = Math.hypot(
      (ctx.navIndex.nodeById.get(anchor.nodeId)?.x ?? npc.x) - npc.x,
      (ctx.navIndex.nodeById.get(anchor.nodeId)?.z ?? npc.z) - npc.z,
    );
    const distPenalty = Math.min(8, dist * 0.045);
    const recentPenalty =
      npc.lastHangoutNodeId === anchor.nodeId
        ? 30
        : recentSet.has(`anchor:${anchor.nodeId}`)
          ? 14
          : 0;

    if (existing) {
      const compat = evaluateGroupCompatibilityShared(ctx, existing, entry, grievanceThreshold);
      if (!compat.eligible) continue;

      const capPenalty = occ >= existing.targetSize && !isAlreadyIn ? 22 : 0;
      const joinScore =
        24 +
        (circadianSlot.flexibleHangout ? 18 : 0) +
        prefs.socialPull * 20 +
        compat.scoreDelta +
        disp.sociability * 20 -
        agencyState.socialFatigue * 26 -
        capPenalty -
        distPenalty -
        recentPenalty -
        (isWorkWindow ? 36 : 0) +
        (anchor.tags.includes("corner-stoop") && occ >= 2 ? -10 : 0);

      if (!bestJoinCandidate || joinScore > bestJoinCandidate.score) {
        bestJoinCandidate = {
          id: `group_join:${anchor.nodeId}`,
          slotId: circadianSlot.id,
          kind: "group_gathering",
          movementPurpose: "routine_movement",
          targetNodeId: anchor.nodeId,
          destinationId: anchor.destinationId,
          destinationLabel: anchor.label,
          activity: profile.affiliation ? "post_up" : "visit_neighbor",
          reason: compat.hasCloseAssociate
            ? `Linking up with close company at ${anchor.label}`
            : `Joining acquaintances at ${anchor.label}`,
          score: joinScore,
          minCommitMinutes: 22,
          durationMinutes: 48,
          groupSessionId: existing.id,
          anchorContext: contextKind,
          demeanorCue: "social",
          tags: ["group_session", "join", contextKind],
        };
      }
    } else {
      // Hosting / forming a new small gathering at an open context-eligible anchor.
      const contextFit =
        contextKind === "bando_yard" && entry.ownerResidentIds.includes(profile.id)
          ? 8
          : contextKind === "private_porch" && entry.ownerResidentIds.includes(profile.id)
            ? 10
            : contextKind === "community_shared"
              ? 6
              : contextKind === "commercial_front"
                ? 4
                : 0;

      const hostScore =
        20 +
        (circadianSlot.flexibleHangout ? 18 : 0) +
        contextFit +
        prefs.socialPull * 14 +
        prefs.streetPresenceDrive * 10 +
        disp.sociability * 14 -
        agencyState.socialFatigue * 22 -
        distPenalty -
        recentPenalty -
        (isWorkWindow ? 36 : 0) +
        (ctx.rng.next() - 0.5) * 8;

      if (!bestHostCandidate || hostScore > bestHostCandidate.score) {
        bestHostCandidate = {
          id: `group_host:${anchor.nodeId}`,
          slotId: circadianSlot.id,
          kind: "group_gathering",
          movementPurpose: "routine_movement",
          targetNodeId: anchor.nodeId,
          destinationId: anchor.destinationId,
          destinationLabel: anchor.label,
          activity: profile.affiliation ? "post_up" : "stroll",
          reason:
            contextKind === "private_porch"
              ? `Sitting out on ${anchor.label}`
              : `Hanging out around ${anchor.label}`,
          score: hostScore,
          minCommitMinutes: 22,
          durationMinutes: 45,
          groupSessionId: null,
          anchorContext: contextKind,
          demeanorCue: profile.affiliation ? "purposeful" : "relaxed",
          tags: ["group_session", "host", contextKind],
        };
      }
    }
  }

  if (bestJoinCandidate) candidates.push(bestJoinCandidate);
  if (bestHostCandidate) candidates.push(bestHostCandidate);

  // 6. Verified neighborhood errand (`errand_run`) — commercial fronts / shops.
  let bestErrand: AgendaCandidate | null = null;
  for (const entry of anchors) {
    if (entry.contextKind !== "commercial_front" && entry.contextKind !== "workplace") continue;
    if (entry.anchor.nodeId === profile.workplaceNodeId) continue;
    if (entry.anchor.nodeId.startsWith("spot:")) continue; // Errands go to store doors, not gang stoops
    if (!isNodeReachableQuick(ctx, entry.anchor.nodeId, "routine_movement")) continue;

    const recentPenalty = recentSet.has(`errand:${entry.anchor.nodeId}`) ? 24 : 0;
    const dist = Math.hypot(
      (ctx.navIndex.nodeById.get(entry.anchor.nodeId)?.x ?? npc.x) - npc.x,
      (ctx.navIndex.nodeById.get(entry.anchor.nodeId)?.z ?? npc.z) - npc.z,
    );
    const errandScore =
      22 +
      prefs.errandMotivation * 22 +
      disp.energy * 16 -
      recentPenalty -
      Math.min(7, dist * 0.04) -
      (isWorkWindow ? 30 : 0) +
      (ctx.rng.next() - 0.5) * 6;

    if (!bestErrand || errandScore > bestErrand.score) {
      bestErrand = {
        id: `errand:${entry.anchor.nodeId}`,
        slotId: circadianSlot.id,
        kind: "errand_run",
        movementPurpose: "routine_movement",
        targetNodeId: entry.anchor.nodeId,
        destinationId: entry.anchor.destinationId,
        destinationLabel: entry.anchor.label,
        activity: "shop_errand",
        reason: `Running a personal errand at ${entry.anchor.label}`,
        score: errandScore,
        minCommitMinutes: 18,
        durationMinutes: 30,
        anchorContext: entry.contextKind,
        demeanorCue: "purposeful",
        tags: ["errand", "commercial"],
      };
    }
  }
  if (bestErrand) candidates.push(bestErrand);

  // 7. Neighborhood rounds / active street presence (`neighborhood_rounds`).
  if (prefs.streetPresenceDrive >= 0.42 && !isWorkWindow) {
    let bestRound: AgendaCandidate | null = null;
    for (const entry of anchors) {
      if (entry.contextKind === "private_porch") continue;
      if (!isAnchorContextEligible(profile, entry, ctx)) continue;
      if (!isNodeReachableQuick(ctx, entry.anchor.nodeId, "routine_movement")) continue;

      const recentPenalty = recentSet.has(`round:${entry.anchor.nodeId}`) ? 22 : 0;
      const roundScore =
        20 +
        prefs.streetPresenceDrive * 28 +
        disp.energy * 18 -
        recentPenalty -
        (heatPressure >= 55 ? 18 : 0) +
        (ctx.rng.next() - 0.5) * 8;

      if (!bestRound || roundScore > bestRound.score) {
        bestRound = {
          id: `rounds:${entry.anchor.nodeId}`,
          slotId: circadianSlot.id,
          kind: "neighborhood_rounds",
          movementPurpose: "routine_movement",
          targetNodeId: entry.anchor.nodeId,
          destinationId: entry.anchor.destinationId,
          destinationLabel: entry.anchor.label,
          activity: "stroll",
          reason: `Making rounds past ${entry.anchor.label}`,
          score: roundScore,
          minCommitMinutes: 18,
          durationMinutes: 35,
          anchorContext: entry.contextKind,
          demeanorCue: "purposeful",
          tags: ["rounds", entry.contextKind],
        };
      }
    }
    if (bestRound) candidates.push(bestRound);
  }

  return candidates;
}

/**
 * Selects the winning candidate with commitment hysteresis so NPCs never thrash
 * between destinations across coarse evaluation ticks.
 */
export function selectAgendaWithHysteresis(
  ctx: AgencyEvaluationContext,
  candidates: AgendaCandidate[],
  controllerKind: "ordinary" | "hero",
  adjustments: RoutineAdjustment[],
  proposals: AgencyDecisionResult["proposals"] = [],
): AgencyDecisionResult {
  candidates.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const best = candidates[0]!;
  const current = ctx.agencyState.activeAgenda;

  const topCandidates = candidates.slice(0, 3).map((c) => ({
    id: c.id,
    kind: c.kind,
    score: Number(c.score.toFixed(1)),
    label: c.destinationLabel,
  }));

  if (current) {
    const elapsed = ctx.totalMinutes - (
      (current.startedDay - 1) * 1440 + current.startedMinute
    );
    const sameId = current.id === best.id;
    const sameSlot = current.slotId === best.slotId;
    const withinCommit =
      sameSlot &&
      elapsed >= 0 &&
      elapsed < current.minCommitMinutes &&
      ctx.minuteOfDay < current.plannedEndMinute;
    const isHardOverride =
      best.kind === "narrative_obligation" ||
      (best.kind === "work_duty" && current.kind !== "work_duty") ||
      (best.kind === "keep_low" && best.score >= current.utilityScore + 18) ||
      (best.kind === "solo_downtime" && best.score >= 88 && current.kind !== "solo_downtime");

    if (
      !isHardOverride &&
      ((sameId && sameSlot) || (withinCommit && best.score < current.utilityScore + SWITCH_HYSTERESIS_MARGIN))
    ) {
      return {
        controllerKind,
        agenda: current,
        movementPurpose: current.movementPurpose,
        demeanorCue: ctx.agencyState.demeanorCue,
        adjustments,
        proposals: [...proposals],
        switched: false,
        topCandidates,
      };
    }
  }

  const nextAgenda: PersonalAgenda = {
    id: best.id,
    slotId: best.slotId,
    kind: best.kind,
    movementPurpose: best.movementPurpose,
    targetNodeId: best.targetNodeId,
    destinationId: best.destinationId,
    destinationLabel: best.destinationLabel,
    activity: best.activity,
    reason: best.reason,
    targetNpcId: best.targetNpcId ?? null,
    groupSessionId: best.groupSessionId ?? null,
    authorizationRef: best.authorizationRef ?? null,
    utilityScore: Number(best.score.toFixed(2)),
    startedDay: ctx.day,
    startedMinute: Number(ctx.minuteOfDay.toFixed(2)),
    minCommitMinutes: best.minCommitMinutes,
    plannedEndMinute: Math.min(1440, ctx.minuteOfDay + best.durationMinutes),
  };

  return {
    controllerKind,
    agenda: nextAgenda,
    movementPurpose: best.movementPurpose,
    demeanorCue: best.demeanorCue,
    adjustments,
    proposals: [...proposals],
    switched: true,
    topCandidates,
    logDetail: `${best.kind}: ${best.reason} (${best.destinationLabel}, score ${best.score.toFixed(1)})`,
  };
}

/**
 * Shared contextual disturbance reaction evaluator.
 * Distinguishes retreat-to-safety, low-profile peel-away, protective watch, and hold-and-assess
 * based on canonical risk, lawful, police heat, and close-associate proximity.
 */
export function evaluateDisturbanceReactionShared(
  ctx: AgencyEvaluationContext,
  disturbance: DisturbanceEvent,
  preferredStance?: DisturbanceReactionDecision["stance"],
): DisturbanceReactionDecision {
  const { profile, npc, simProfile } = ctx;
  const prefs = profile.preferences;

  let stance: DisturbanceReactionDecision["stance"];
  if (preferredStance) {
    stance = preferredStance;
  } else if (profile.police >= 55 && profile.affiliation !== null) {
    stance = "peel_low_profile";
  } else if (prefs.riskAppetite >= 0.58 && prefs.cautionSensitivity < 0.55) {
    stance = "hold_and_assess";
  } else if (prefs.socialPull >= 0.65 && profile.traits.loyalty >= 80 && prefs.riskAppetite >= 0.28) {
    // Check if a close associate (affection >= 25 or high trust) is near the disturbance.
    const closeNear = ctx.allNpcs.find((other) => {
      if (other.id === profile.id) return false;
      const rel = ctx.getRelationship(profile.id, other.id);
      if (!rel || (rel.affection < 25 && rel.trust < 40)) return false;
      return Math.hypot(other.x - disturbance.x, other.z - disturbance.z) <= disturbance.radius + 6;
    });
    stance = closeNear ? "protective_watch" : "retreat_safe";
  } else {
    stance = "retreat_safe";
  }

  if (stance === "retreat_safe" || stance === "peel_low_profile") {
    const safeNode: NavNode = ctx.pickSafeNodeAwayFrom(npc, simProfile, disturbance.x, disturbance.z);
    return {
      stance,
      targetNodeId: safeNode.id,
      destinationId: safeNode.homeId ?? safeNode.locationId ?? safeNode.id,
      destinationLabel:
        stance === "peel_low_profile"
          ? `Slipping away from ${disturbance.label}`
          : `Stepping clear of ${disturbance.label}`,
      reason:
        stance === "peel_low_profile"
          ? `Peeling off quietly to avoid attention from ${disturbance.label}`
          : `Moving to safety away from ${disturbance.label}`,
      shouldRun: stance === "retreat_safe" && prefs.cautionSensitivity >= 0.65,
      remainingSec: clamp(disturbance.remainingSec, 3.5, 8.0),
      demeanorCue: stance === "peel_low_profile" ? "guarded" : "tense",
    };
  }

  const cue: DemeanorCue = stance === "protective_watch" ? "guarded" : "tense";
  return {
    stance,
    targetNodeId: npc.currentNodeId,
    destinationId: npc.atDestinationId ?? npc.currentNodeId,
    destinationLabel:
      stance === "protective_watch"
        ? `Watching out during ${disturbance.label}`
        : `Sizing up ${disturbance.label}`,
    reason:
      stance === "protective_watch"
        ? `Keeping an eye on close company during ${disturbance.label}`
        : `Holding ground and sizing up ${disturbance.label}`,
    shouldRun: false,
    remainingSec: clamp(disturbance.remainingSec, 3.0, 7.0),
    demeanorCue: cue,
  };
}

/**
 * Reusable BHWE Ordinary NPC Controller.
 * Governs all persistent non-Hero characters (including `"steward"` business operators
 * via built-in occupational stewardship rules — no third controller required) with
 * lightweight personal agenda evaluation, relationship/family awareness, territorial
 * compliance, routine adjustments, and contextual reactions.
 * Contains zero hardcoded character IDs.
 */
export class OrdinaryNpcController implements NpcBehaviorController {
  readonly kind = "ordinary" as const;

  evaluateAgenda(ctx: AgencyEvaluationContext): AgencyDecisionResult {
    const adjustments = evaluateRoutineAdjustments(ctx);
    let candidates = generateSharedAgendaCandidates(ctx, { grievanceAvoidThreshold: 25 });

    if (ctx.profile.classification === "steward") {
      // Occupational stewardship policy for business operators below Hero relevance.
      candidates = candidates.filter((cand) => cand.anchorContext !== "bando_yard");
      for (const cand of candidates) {
        if (cand.kind === "work_duty") cand.score += 18;
        if (cand.kind === "errand_run") cand.score += 6;
        if (cand.kind === "solo_downtime") cand.score += 6;
        if (cand.kind === "group_gathering") cand.score -= 14;
        if (cand.kind === "neighborhood_rounds") cand.score -= 14;
        if (cand.anchorContext === "workplace") cand.score += 14;
        if (cand.anchorContext === "commercial_front") cand.score += 4;
      }
    }

    return selectAgendaWithHysteresis(ctx, candidates, "ordinary", adjustments, []);
  }

  evaluateDisturbanceReaction(
    ctx: AgencyEvaluationContext,
    disturbance: DisturbanceEvent,
  ): DisturbanceReactionDecision {
    if (ctx.profile.classification === "steward") {
      return evaluateDisturbanceReactionShared(ctx, disturbance, "retreat_safe");
    }
    return evaluateDisturbanceReactionShared(ctx, disturbance);
  }

  evaluateGroupCompatibility(
    ctx: AgencyEvaluationContext,
    session: GroupSession,
    anchorEntry?: AnchorCatalogEntry,
  ): SocialCompatibilityScore {
    const base = evaluateGroupCompatibilityShared(ctx, session, anchorEntry, 25);
    if (ctx.profile.classification === "steward" && anchorEntry?.contextKind === "bando_yard") {
      return {
        ...base,
        eligible: false,
        scoreDelta: -100,
        reason: "Business steward avoids gang bando hangouts",
      };
    }
    return base;
  }
}
