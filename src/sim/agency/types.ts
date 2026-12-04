import type { FactionId, Relationship, ZoneId } from "../../core/GameState";
import type { NavGraphIndex } from "../pathfinding";
import type { SimRelationshipCache } from "../relationships";
import type { SeededRng } from "../rng";
import type {
  ActivityKind,
  CharacterClassification,
  DisturbanceEvent,
  GroupSession,
  HangoutAnchor,
  NavNode,
  SimNpcProfile,
  SimNpcState,
} from "../types";

/** Authoritative controller routing target — strictly derived from Codex classification. */
export type ControllerKind = "ordinary" | "hero";

/**
 * Simulation-side classification type accepting Codex's authoritative classifications
 * including the owner-approved `steward` classification for business operators below
 * Hero relevance (routed through OrdinaryNpcController with occupational stewardship).
 */
export type SimCharacterClassification = CharacterClassification | "steward";

/**
 * Explicit movement purpose taxonomy enforcing Territorial Awareness and
 * Purposeful Hostile-Territory Presence across both controllers.
 */
export type MovementPurpose =
  | "routine_movement"
  | "personal_obligation"
  | "authorized_faction_activity"
  | "autonomous_gameplay_event"
  | "forced_or_emergency";

/** Territorial posture of a zone relative to a specific character's faction & circumstances. */
export type TerritorialPosture =
  | "home_friendly"
  | "allied"
  | "friendly_neutral"
  | "neutral_commercial"
  | "foreign_faction"
  | "contested"
  | "hostile";

/** Social context classification for neighborhood anchors (prevents gang spillover onto civilian porches). */
export type AnchorContextKind =
  | "bando_yard"
  | "private_porch"
  | "community_shared"
  | "commercial_front"
  | "workplace"
  | "home"
  | "landmark";

/** High-level personal agenda categories evaluated by BHWE controllers. */
export type AgendaKind =
  | "narrative_obligation"
  | "work_duty"
  | "solo_downtime"
  | "errand_run"
  | "visit_person"
  | "group_gathering"
  | "neighborhood_rounds"
  | "keep_low";

/** Optional read-only demeanor cue exposed to Claude's presentation layer. */
export type DemeanorCue =
  | "relaxed"
  | "purposeful"
  | "social"
  | "guarded"
  | "tense";

export interface CanonicalFamilyRelation {
  characterId: string;
  relation: string;
}

export interface CanonicalTraitsSnapshot {
  loyalty: number;
  ambition: number;
  risk: number;
  lawful: number;
}

/**
 * Normalized, transient preference axes derived strictly from canonical inputs.
 * Never persisted as a competing permanent personality record.
 */
export interface DerivedBehavioralPreferences {
  routineDiscipline: number;   // 0..1
  streetPresenceDrive: number; // 0..1
  socialPull: number;          // 0..1
  solitudePreference: number;  // 0..1
  riskAppetite: number;        // 0..1
  cautionSensitivity: number;  // 0..1
  errandMotivation: number;    // 0..1
}

export interface CommuteWorkSpec {
  zone: ZoneId;
  startMinute: number;
  endMinute: number;
  label: string;
  /** True when the specific employer is intentionally unwritten in canon. */
  employerUnwritten?: boolean;
}

/**
 * Transient, read-only projection of a canonical character into BHWE agency space.
 * Always rebuilt from authoritative `GangWorldView` on sync/load; never stored as truth.
 */
export interface BehavioralProfile {
  id: string;
  displayName: string;
  isCanonical: boolean;
  classification: SimCharacterClassification;
  affiliation: FactionId | null;
  internalSocialGroup: string | null;
  inPlayerSet: boolean;
  occupation: string | null;
  workplaceNodeId: string | null;
  workplaceDestinationId: string | null;
  workplaceLabel: string | null;
  hasShiftToday: boolean;
  homeZone: ZoneId;
  homeNodeId: string;
  homeDestinationId: string;
  hasExplicitHousehold: boolean;
  provisionalDefaults: boolean;
  traits: CanonicalTraitsSnapshot;
  goals: readonly ("income" | "status" | "stability" | "loyalty")[];
  stress: number;
  police: number;
  familyRelations: readonly CanonicalFamilyRelation[];
  preferences: DerivedBehavioralPreferences;
  /** Factions that actively target this character even if unaffiliated (e.g., via kinship). */
  targetedByFactions?: readonly FactionId[];
  /** Optional daily legitimate off-hood work commute (employer may be intentionally unwritten). */
  commuteWork?: CommuteWorkSpec | null;
  /** 0..1 propensity to pick up and relay street information/rumors. */
  intelGatheringBias?: number;
}

export interface PersonalAgenda {
  id: string;
  slotId: string;
  kind: AgendaKind;
  movementPurpose: MovementPurpose;
  targetNodeId: string;
  destinationId: string;
  destinationLabel: string;
  activity: ActivityKind;
  reason: string;
  targetNpcId?: string | null;
  groupSessionId?: string | null;
  authorizationRef?: string | null;
  utilityScore: number;
  startedDay: number;
  startedMinute: number;
  minCommitMinutes: number;
  plannedEndMinute: number;
}

export type RoutineAdjustmentKind =
  | "late_start"
  | "early_wind_down"
  | "shortened_outing"
  | "extended_rest"
  | "heat_detour";

export interface RoutineAdjustment {
  kind: RoutineAdjustmentKind;
  reason: string;
  expiresDay: number;
  expiresMinute: number;
  minuteOffset?: number;
}

/** Ephemeral daily disposition offset seeded deterministically by (seed, day, npcId). */
export interface DailyDisposition {
  day: number;
  /** [-0.20, +0.20] modulates active rounds/errands vs. downtime. */
  energy: number;
  /** [-0.20, +0.20] modulates solo time vs. visiting/gatherings. */
  sociability: number;
  /** [-0.20, +0.20] modulates caution & heat sensitivity. */
  caution: number;
}

/**
 * Simulation-local, non-authoritative behavioral state per NPC.
 * Optionally persisted in `SimSnapshotV1` for continuity; never mutates `GameState`.
 */
export interface NpcAgencyState {
  activeAgenda: PersonalAgenda | null;
  demeanorCue: DemeanorCue;
  dailyDisposition: DailyDisposition;
  /** Bounded same-day social fatigue [0, 1] enabling natural social/solo cycling. */
  socialFatigue: number;
  /** Ring buffer (max 6) of recent activity/anchor keys for variety and anti-repetition. */
  recentActivityKeys: string[];
  /** Active same-day non-authoritative routine adjustments. */
  adjustments: RoutineAdjustment[];
  /** Last campaign total minute when agenda was evaluated. */
  lastEvaluatedTotalMinute: number;
}

/**
 * Read-only authored commitment / narrative beat supplied by Codex (Phase 2 contract C1)
 * or test harnesses. HeroNpcController prioritizes these above discretionary agendas.
 */
export interface NarrativeObligation {
  id: string;
  characterId: string;
  targetNodeId: string;
  destinationId: string;
  destinationLabel: string;
  activity: ActivityKind;
  movementPurpose: Exclude<MovementPurpose, "routine_movement">;
  reason: string;
  authorizationRef: string;
  startMinute?: number;
  endMinute?: number;
  priorityWeight?: number;
}

export type AutonomousProposalKind =
  | "npc_social_exchange"
  | "contextual_player_approach"
  | "autonomous_errand_intent";

/**
 * Non-authoritative behavioral intention / encounter proposal emitted by Gemini.
 * In Phase 1 this is read-only/diagnostic; Codex validates and settles in Phase 2 (Contract C5).
 */
export interface AutonomousIntentionProposal {
  id: string;
  kind: AutonomousProposalKind;
  actorId: string;
  controllerKind: ControllerKind;
  targetId?: string;
  locationId?: string | null;
  zone: ZoneId;
  day: number;
  minuteOfDay: number;
  motive: string;
  contextTags: readonly string[];
}

export interface FactionDiplomaticInfo {
  id: FactionId;
  allies: readonly FactionId[];
  rivals: readonly FactionId[];
}

export interface ZoneTerritoryInfo {
  id: ZoneId;
  controller: FactionId | null;
  contested: boolean;
  police: number;
}

export interface SimWorldContext {
  hood: ZoneId;
  day: number;
  minuteOfDay: number;
  isDaytime: boolean;
  factions: readonly FactionDiplomaticInfo[];
  territories: readonly ZoneTerritoryInfo[];
  activeWarPairs: readonly (readonly [FactionId, FactionId])[];
  regionalTensionByZone: Readonly<Partial<Record<ZoneId, number>>>;
  playerContext: {
    x: number;
    z: number;
    affiliation?: FactionId | null;
    disturbanceActive?: boolean;
  } | null;
}

export interface AgendaCandidate {
  id: string;
  slotId: string;
  kind: AgendaKind;
  movementPurpose: MovementPurpose;
  targetNodeId: string;
  destinationId: string;
  destinationLabel: string;
  activity: ActivityKind;
  reason: string;
  score: number;
  minCommitMinutes: number;
  durationMinutes: number;
  targetNpcId?: string | null;
  groupSessionId?: string | null;
  anchorContext?: AnchorContextKind;
  authorizationRef?: string | null;
  demeanorCue: DemeanorCue;
  tags: string[];
}

export interface SocialCompatibilityScore {
  eligible: boolean;
  scoreDelta: number;
  maxGrievance: number;
  avgTrust: number;
  hasCloseAssociate: boolean;
  hasFamilyMember: boolean;
  reason: string;
}

export interface DisturbanceReactionDecision {
  stance: "retreat_safe" | "peel_low_profile" | "hold_and_assess" | "protective_watch";
  targetNodeId: string;
  destinationId: string;
  destinationLabel: string;
  reason: string;
  shouldRun: boolean;
  remainingSec: number;
  demeanorCue: DemeanorCue;
}

export interface HeroPolicyWeights {
  agendaModifiers: Partial<Record<AgendaKind, number>>;
  anchorContextBias: Partial<Record<AnchorContextKind, number>>;
  grievanceAvoidThreshold: number;
  innerCircleTrustThreshold: number;
  disturbanceStance: DisturbanceReactionDecision["stance"];
  heatShiftThreshold: number;
  /** Character IDs this Hero always sides with (e.g., twin/kin allegiance). */
  kinAllegianceIds?: readonly string[];
  /** Factions this Hero never develops personal beef with. */
  protectedFactions?: readonly FactionId[];
  /** Internal social groups this Hero never develops personal beef with. */
  protectedInternalGroups?: readonly string[];
  /** Factions that target this Hero even when unaffiliated. */
  targetedByFactions?: readonly FactionId[];
  /** Optional daily legitimate commute work schedule. */
  commuteWork?: CommuteWorkSpec | null;
  /** 0..1 street information gathering propensity. */
  intelGatheringBias?: number;
}

export interface HeroConstraint {
  id: string;
  allowCandidate(candidate: AgendaCandidate, ctx: AgencyEvaluationContext): boolean;
  reason?: string;
}

export interface HeroBehaviorPolicy {
  readonly id: string;
  scoreCandidates?(
    candidates: AgendaCandidate[],
    ctx: AgencyEvaluationContext,
    weights: HeroPolicyWeights,
  ): void;
  evaluateEncounterProposals?(
    ctx: AgencyEvaluationContext,
    chosen: PersonalAgenda,
  ): AutonomousIntentionProposal[];
  evaluateReaction?(
    ctx: AgencyEvaluationContext,
    disturbance: DisturbanceEvent,
    weights: HeroPolicyWeights,
  ): DisturbanceReactionDecision | null;
  adjustGroupCompatibility?(
    base: SocialCompatibilityScore,
    ctx: AgencyEvaluationContext,
    session: GroupSession,
    weights: HeroPolicyWeights,
  ): SocialCompatibilityScore;
}

export type HeroLongTermMotivation =
  | "earning_control"
  | "crew_cohesion"
  | "standing_defense"
  | "business_stewardship"
  | "community_stability"
  | "kin_protection"
  | "street_intelligence";

export interface HeroProfileConfig {
  characterId: string;
  weights: HeroPolicyWeights;
  policyIds: readonly string[];
  constraints: readonly HeroConstraint[];
  longTermMotivations: readonly HeroLongTermMotivation[];
}

export type PoliticalStance =
  | "allied"
  | "friendly_neutrality"
  | "neutral"
  | "tense"
  | "escalating_hostility"
  | "active_warfare";

export type PoliticalDriverKind =
  | "economic_interest"
  | "territorial_dispute"
  | "personal_relationship"
  | "autonomous_event";

export interface PoliticalDriverRecord {
  day: number;
  minuteOfDay: number;
  kind: PoliticalDriverKind;
  deltaHostility: number;
  deltaCooperation: number;
  summary: string;
  sourceEventId?: string;
}

export interface FactionRelationState {
  factionA: FactionId;
  factionB: FactionId;
  stance: PoliticalStance;
  hostility: number;
  cooperation: number;
  economicTies: number;
  personalBond: number;
  /** True only for formal alliances; friendly_neutrality never imposes alliance obligations. */
  hasAllianceObligation: boolean;
  lastUpdatedDay: number;
  recentDrivers: PoliticalDriverRecord[];
}

export type InternalTensionTrajectory =
  | "balanced"
  | "legitimate_shift"
  | "street_pushback"
  | "strained_split";

export interface FactionInternalTensionState {
  factionId: FactionId;
  leaderId: string;
  legitimacyMomentum: number;
  streetPushback: number;
  tensionLevel: number;
  trajectory: InternalTensionTrajectory;
  lastUpdatedDay: number;
  recentDrivers: PoliticalDriverRecord[];
}

export interface FactionPoliticsSnapshot {
  relations: FactionRelationState[];
  internalTensions: FactionInternalTensionState[];
}

export interface TerritorialEligibilityResult {
  allowed: boolean;
  posture: TerritorialPosture;
  reason: string;
}

export type TerritorialActorRef = Pick<
  BehavioralProfile,
  "affiliation" | "homeZone" | "targetedByFactions"
>;

export type TerritorialDecisionActorRef = Pick<
  BehavioralProfile,
  "affiliation" | "homeZone" | "stress" | "police" | "targetedByFactions"
>;

export interface ITerritorialEvaluator {
  resolveNodeZone(node: NavNode): ZoneId;
  evaluatePosture(
    actor: TerritorialActorRef,
    targetZone: ZoneId,
  ): TerritorialPosture;
  canSelectDestination(
    actor: TerritorialDecisionActorRef,
    targetZone: ZoneId,
    purpose: MovementPurpose,
    authorizationRef?: string | null,
    activity?: ActivityKind,
  ): TerritorialEligibilityResult;
  isNodeDestinationEligible(
    actor: TerritorialDecisionActorRef,
    node: NavNode,
    purpose: MovementPurpose,
    authorizationRef?: string | null,
    activity?: ActivityKind,
  ): TerritorialEligibilityResult;
  createRouteCostPredicate(
    actor: TerritorialDecisionActorRef,
    purpose: MovementPurpose,
    authorizationRef?: string | null,
  ): (node: NavNode) => number;
}

export interface AnchorCatalogEntry {
  anchor: HangoutAnchor;
  contextKind: AnchorContextKind;
  zone: ZoneId;
  ownerResidentIds: readonly string[];
}

export interface AgencyEvaluationContext {
  day: number;
  minuteOfDay: number;
  totalMinutes: number;
  profile: BehavioralProfile;
  simProfile: SimNpcProfile;
  npc: SimNpcState;
  agencyState: NpcAgencyState;
  allNpcs: readonly SimNpcState[];
  allProfiles: ReadonlyMap<string, BehavioralProfile>;
  worldContext: SimWorldContext;
  territorial: ITerritorialEvaluator;
  anchors: readonly AnchorCatalogEntry[];
  activeSessions: readonly GroupSession[];
  relationships: SimRelationshipCache;
  navIndex: NavGraphIndex;
  blockedNodes: ReadonlySet<string>;
  narrativeObligations: readonly NarrativeObligation[];
  circadianSlot: {
    id: string;
    startMinute: number;
    endMinute: number;
    targetNodeId: string;
    destinationId: string;
    destinationLabel: string;
    activity: ActivityKind;
    reason: string;
    flexibleHangout?: boolean;
  };
  rng: SeededRng;
  getRelationship(actorId: string, targetId: string): Relationship | null;
  pickSafeNodeAwayFrom(npc: SimNpcState, profile: SimNpcProfile, hx: number, hz: number): NavNode;
}

export interface AgencyDecisionResult {
  controllerKind: ControllerKind;
  agenda: PersonalAgenda;
  movementPurpose: MovementPurpose;
  demeanorCue: DemeanorCue;
  adjustments: RoutineAdjustment[];
  proposals: AutonomousIntentionProposal[];
  switched: boolean;
  topCandidates: readonly { id: string; kind: AgendaKind; score: number; label: string }[];
  logDetail?: string;
}

export interface NpcBehaviorController {
  readonly kind: ControllerKind;
  evaluateAgenda(ctx: AgencyEvaluationContext): AgencyDecisionResult;
  evaluateDisturbanceReaction(
    ctx: AgencyEvaluationContext,
    disturbance: DisturbanceEvent,
  ): DisturbanceReactionDecision;
  evaluateGroupCompatibility(
    ctx: AgencyEvaluationContext,
    session: GroupSession,
    anchorEntry?: AnchorCatalogEntry,
  ): SocialCompatibilityScore;
}
