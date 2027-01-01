import type { CharacterClassification as GameplayCharacterClassification } from "../content/characterInteractions";
import type { FactionId, Relationship, Status, ZoneId } from "../core/GameState";
import type { WorldTime } from "../core/TimeSystem";
import type { WorldEventDetails } from "../core/WorldEvents";
import type { WorldCharacterStatus } from "../systems/CharacterAvailability";
import type { Rect, Segment } from "../strip/cityMap";

/**
 * Navigation node kinds shared between the derived test graph and Claude's
 * `src/strip/navMap.ts`.
 */
export type NavNodeKind =
  | "sidewalk"
  | "crosswalk"
  | "door"
  | "porch"
  | "portal"
  | "spot";

export interface NavNode {
  id: string;
  kind: NavNodeKind;
  x: number;
  z: number;
  street?: string;
  /** Canonical game locationId (e.g. "reservoir.lil-jays", "reservoir.homes") when applicable. */
  locationId?: string | null;
  /** Canonical home property id (e.g. "res-home-01") when applicable. */
  homeId?: string | null;
  /** Door / anchor facing in radians about +Y (0 = +Z south, Math.PI = -Z north). */
  facing?: number;
  /** Interaction / arrival radius in metres. */
  radius?: number;
  /** Hangout spots: how many people fit before it reads as a crowd (src/strip/cityMap.ts GATHERING_SPOTS). */
  capacity?: number;
}

export type NavEdgeKind = "sidewalk" | "crosswalk" | "approach" | "portal";

export interface NavEdge {
  from: string;
  to: string;
  kind: NavEdgeKind;
  /** Traversal cost in metres (or weighted cost). */
  cost: number;
  /** Clear walkable corridor width in metres. */
  width: number;
  bidirectional?: boolean;
}

export interface NavMap {
  version: 1;
  hood: ZoneId;
  source: "derived-from-cityMap" | "authored-navMap";
  nodes: NavNode[];
  edges: NavEdge[];
  obstacles: Rect[];
  fences: Segment[];
  bounds: { x0: number; x1: number; z0: number; z1: number };
  /** Explicitly documented gaps where verified geometry/crossings do not yet exist. */
  missingConnections: string[];
}

export type ClockMode = "campaign" | "standalone";

export type AuthoritativeClockInput = Pick<WorldTime, "day" | "minuteOfDay"> & {
  isDaytime?: boolean;
};

export type LocomotionState =
  | "idle"
  | "walk"
  | "run"
  | "turn"
  | "wait"
  | "interact";

export type ActivityKind =
  | "home_rest"
  | "shop_errand"
  | "work_shift"
  | "post_up"
  | "visit_neighbor"
  | "stroll"
  | "social_chat"
  | "player_talk"
  | "yield_wait"
  | "react_disturbance"
  | "recover_route"
  | "combat_engage";

export const BEHAVIOR_PRIORITY = {
  idle: 0,
  schedule: 20,
  agenda: 24,
  obligation: 32,
  social: 45,
  narrativeObligation: 52,
  yield: 60,
  playerConversation: 75,
  disturbance: 80,
  recovery: 90,
  combat: 95,
} as const;

export interface ScheduleSlot {
  id: string;
  /** Start minute of day [0, 1440). */
  startMinute: number;
  /** End minute of day (0, 1440]. */
  endMinute: number;
  /** Target nav node id (derived from cityMap locationId or homeId). */
  targetNodeId: string;
  /** Canonical locationId or homeId for gameplay presence reporting. */
  destinationId: string;
  destinationLabel: string;
  activity: ActivityKind;
  reason: string;
  /** Preferred movement speed in m/s (walking ~1.25–1.55 m/s). */
  speed?: number;
  /**
   * When true, the simulation's GroupSession system dynamically selects and rotates
   * among verified neighborhood hangout anchors rather than forcing every member to
   * a single static node.
   */
  flexibleHangout?: boolean;
}

export interface SimGoal {
  slotId: string;
  targetNodeId: string;
  destinationId: string;
  destinationLabel: string;
  activity: ActivityKind;
  reason: string;
  priority: number;
  /** Remaining activity duration in sim seconds once arrived, or null if bound to schedule window. */
  remainingSec: number | null;
  /** Partner NPC id for social interactions. */
  partnerId?: string;
  /** Active GroupSession id when participating in a group gathering. */
  groupSessionId?: string | null;
  /** Explicit movement purpose for territorial route & destination enforcement. */
  movementPurpose?: import("./agency/types").MovementPurpose;
  /** Validated authorization reference when executing purposeful hostile-territory activity. */
  authorizationRef?: string | null;
}

export interface DecisionLogEntry {
  day: number;
  minuteOfDay: number;
  npcId: string;
  event: string;
  detail: string;
}

export type CharacterClassification = GameplayCharacterClassification | "unclassified";

export interface SimNpcProfile {
  id: string;
  displayName: string;
  /** True when backed by an engine Character record; false for clearly labeled test residents. */
  isCanonical: boolean;
  /** Authoritative gameplay classification from Codex when provided; never inferred by sim. */
  classification?: CharacterClassification;
  /** Faction from canonical GameState ("angels" | "backstreet" | "blocks" | "blips" | "muds" | null). */
  affiliation: FactionId | null;
  /** Internal social group within a faction (e.g. "splash-gang" within "blocks"), never a 6th faction. */
  internalSocialGroup?: "splash-gang" | null;
  /** True only when the character is in the player's independent personal Set (never inferred from gang/group). */
  inPlayerSet?: boolean;
  /** Canonical occupation text from engine content when authored (never invented). */
  occupation?: string | null;
  /** Canonical gang rank when established by engine authority. */
  rank?: string | null;
  /** True when bound to an explicit HOUSEHOLDS property in cityMap.ts; false when no household is assigned yet. */
  hasExplicitHousehold?: boolean;
  homeZone: ZoneId;
  homeNodeId: string;
  homeDestinationId: string;
  startNodeId: string;
  walkSpeed: number;
  runSpeed: number;
  /** Behavioral traits in [0, 100], sourced from engine Character when canonical. */
  traits: {
    sociability: number;
    caution: number;
    punctuality: number;
  };
  /** Read-only canonical traits projected from GangWorldView without inventing stats. */
  canonicalTraits?: {
    loyalty: number;
    ambition: number;
    risk: number;
    lawful: number;
  };
  /** Read-only canonical goals projected from GangWorldView. */
  canonicalGoals?: ("income" | "status" | "stability" | "loyalty")[];
  /** Read-only canonical stress [0, 100] from GangWorldView. */
  stress?: number;
  /** Read-only canonical personal police scrutiny [0, 100] from GangWorldView. */
  police?: number;
  /** Read-only canonical family facts (score-independent) from GangWorldView. */
  familyRelations?: { characterId: string; relation: string }[];
  /** True when canonical campaign employment reports an eligible shift today. */
  hasShiftToday?: boolean;
  /** Visual accent color for preview/debug only (not authoritative art). */
  accentColor: string;
  /** Optional model id matching public/assets/models/characters/<id>.glb. */
  modelId?: string;
  schedule: ScheduleSlot[];
}

/**
 * Persistent canonical status record retained even when an NPC is excluded from
 * active public routines (laying-low, hospitalized, incarcerated, dead).
 */
export interface NpcStatusRecord {
  id: string;
  displayName: string;
  homeZone: ZoneId;
  /** Authoritative gameplay classification from Codex when provided; never inferred by sim. */
  classification: CharacterClassification;
  affiliation: FactionId | null;
  internalSocialGroup: "splash-gang" | null;
  inPlayerSet: boolean;
  occupation: string | null;
  rank: string | null;
  worldStatus: WorldCharacterStatus;
  gameplayStatus: Status;
  canRunPublicRoutine: boolean;
  availableDay: number;
  custodyReleaseDay: number | null;
  hospitalReleaseDay: number | null;
}

export interface SimNpcState {
  id: string;
  displayName: string;
  isCanonical: boolean;
  affiliation: FactionId | null;
  homeZone: ZoneId;
  homeNodeId: string;
  homeDestinationId: string;

  /** Current world coordinates (metres, Three.js XZ plane). */
  x: number;
  z: number;
  /** Previous fixed-tick coordinates for render-rate interpolation. */
  prevX: number;
  prevZ: number;
  /** Current facing in radians about +Y (0 = +Z). */
  facing: number;
  prevFacing: number;
  speed: number;
  locomotion: LocomotionState;

  /** Current navigation node id (nearest or last reached). */
  currentNodeId: string;
  /** Active path of node ids (index `pathIndex` is next waypoint). */
  path: string[];
  pathIndex: number;

  /** Current goal & interrupted goal stack (max depth 1 for clean resume). */
  goal: SimGoal;
  interruptedGoal: SimGoal | null;

  /** Cooldowns in sim seconds so NPCs don't re-trigger the same interaction immediately. */
  socialCooldownSec: number;
  yieldTimerSec: number;
  blockedTicks: number;
  /** Current canonical place/home id if standing at a destination anchor, else null. */
  atDestinationId: string | null;
  /** True while NPC is inside the active high-frequency camera area. */
  inView: boolean;
  /** Active GroupSession id if participating in a group hangout, else null/undefined. */
  groupSessionId?: string | null;
  /** Last hangout anchor node id departed, used to prevent oscillation back to the same spot. */
  lastHangoutNodeId?: string | null;
  /** True while this NPC has stepped indoors through a home, shop, or workplace door (G6 Stage 2). */
  isIndoors?: boolean;
  /** Door/porch node id the NPC entered when `isIndoors` is true, else null. */
  indoorNodeId?: string | null;
}

export type HangoutAnchorKind =
  | "bando"
  | "gathering"
  | "storefront"
  | "corner"
  | "landmark";

export interface HangoutAnchor {
  nodeId: string;
  destinationId: string;
  label: string;
  street?: string;
  kind: HangoutAnchorKind;
  /** Soft target group size for ordinary hangouts (e.g. 3–5). Not a universal hard cap. */
  preferredCapacity: number;
  /** Upper comfortable occupancy before new arrivals strongly select alternative anchors. */
  maxCapacity: number;
  /** Affinity tags used for neighborhood-appropriate hangout selection. */
  tags: string[];
}

export type GroupSessionState = "forming" | "active" | "splitting" | "dissolving";

export type ParticipationStyle = "posted" | "visiting" | "passing_through";

export interface GroupSessionParticipant {
  npcId: string;
  joinedDay: number;
  joinedMinute: number;
  /** Individual stay duration in in-game minutes before independent departure or reassignment. */
  plannedStayMinutes: number;
  /** True once the NPC has physically reached the session anchor. */
  arrived: boolean;
  style: ParticipationStyle;
}

export interface GroupSession {
  id: string;
  anchorNodeId: string;
  destinationId: string;
  destinationLabel: string;
  affiliation: FactionId | null;
  internalSocialGroup: "splash-gang" | null;
  state: GroupSessionState;
  createdDay: number;
  createdMinute: number;
  /** Soft target size for this session instance (organically varied around anchor capacity). */
  targetSize: number;
  /** Maximum ordinary occupancy for this session instance. */
  maxSize: number;
  participants: GroupSessionParticipant[];
}

export interface DisturbanceEvent {
  id: string;
  kind: "argument" | "siren" | "commotion" | "blocked_path";
  x: number;
  z: number;
  radius: number;
  remainingSec: number;
  label: string;
}

export interface WorldEventReaction {
  eventId: string;
  sourceEventId?: string;
  kind: WorldEventDetails["kind"];
  scope: "located" | "regional";
  zone?: ZoneId;
  locationId?: string;
  appliedDay: number;
  appliedMinute: number;
  disturbanceId?: string;
}

export interface ConversationOutcomeInput {
  npcId: string;
  ended: boolean;
  relationshipChanged?: boolean;
  statusChanged?: boolean;
  summary?: string;
}

export interface PlayerContextInput {
  x: number;
  z: number;
  affiliation?: FactionId | null;
  disturbanceActive?: boolean;
}

/**
 * Read/write adapter so the engine (`src/systems/Relationships.ts`) stays the single
 * source of truth for relationships. The sim caches affinity scores and never settles
 * relationship changes in campaign mode.
 */
export interface RelationshipDelta {
  actorId: string;
  targetId: string;
  trust?: number;
  respect?: number;
  affection?: number;
  grievance?: number;
  reason: string;
}

export interface EngineRelationshipAdapter {
  getRelationship(actorId: string, targetId: string): Relationship | null;
  onRelationshipDelta?(delta: RelationshipDelta): void;
}

/**
 * Verified gameplay presence contract returned by `peopleHere` / `peopleNear`.
 * Read-only output for Codex's gameplay interaction layer.
 */
export interface PeopleHereEntry {
  characterId: string;
  displayName: string;
  isCanonical: boolean;
  classification?: CharacterClassification;
  /** Governing BHWE controller ("hero" | "ordinary") strictly from authoritative classification. */
  controllerKind?: import("./agency/types").ControllerKind;
  /** Current personal agenda category when agency evaluation is active. */
  agendaKind?: import("./agency/types").AgendaKind;
  /** Explicit movement purpose for territorial compliance. */
  movementPurpose?: import("./agency/types").MovementPurpose;
  /** Optional read-only behavioral demeanor cue for Claude's presentation layer. */
  demeanorCue?: import("./agency/types").DemeanorCue;
  affiliation: FactionId | null;
  internalSocialGroup?: "splash-gang" | null;
  inPlayerSet?: boolean;
  worldStatus?: WorldCharacterStatus;
  destinationId: string | null;
  activity: ActivityKind;
  reason: string;
  locomotion: LocomotionState;
  x: number;
  z: number;
  facing: number;
  inView: boolean;
}

export interface SimClockState {
  /** Authoritative day number from engine GameState.day (sim never owns campaign day count). */
  engineDay: number;
  /** Time of day within the current day [0, 1440). */
  minuteOfDay: number;
  /** Total fixed sim ticks processed. */
  tickCount: number;
  /** True if minuteOfDay wrapped past midnight while waiting for engine day sync (standalone mode only). */
  dayWrapPending: boolean;
}

export interface SimPerformanceStats {
  lastStepMs: number;
  avgStepMs: number;
  maxStepMs: number;
  sampleCount: number;
  mode: "active-20hz" | "offview-1hz";
}

export const SIM_SNAPSHOT_VERSION = 1 as const;

export interface SimSnapshotV1 {
  schemaVersion: typeof SIM_SNAPSHOT_VERSION;
  hood: ZoneId;
  seed: number;
  rngState: number;
  clock: SimClockState;
  npcs: SimNpcState[];
  disturbances: DisturbanceEvent[];
  blockedNodeIds: string[];
  recentDecisions: DecisionLogEntry[];
  /** Active GroupSessions persisted across save/load (optional for backward compatibility). */
  groupSessions?: GroupSession[];
  /** Monotonic counter for deterministic GroupSession IDs. */
  nextSessionSeq?: number;
  /** Ephemeral per-NPC agency states persisted across save/load (optional for backward compatibility). */
  agencyStates?: Record<string, import("./agency/types").NpcAgencyState>;
  /** Decaying regional tension per zone from structured WorldEvents (optional). */
  regionalTensionByZone?: Partial<Record<ZoneId, number>>;
  /** Dynamic faction politics & internal faction tensions (optional for backward compatibility). */
  factionPolitics?: import("./agency/types").FactionPoliticsSnapshot;
  /** Event-driven 3-channel information propagation state (optional for backward compatibility). */
  informationPropagation?: import("./informationPropagation").InformationPropagationSnapshot;
  /** Durable ground-truth records of recent emergent street situations (for detectives & word-of-mouth). */
  situationRecords?: import("./streetSituations").SituationRecord[];
  /** Durable Stage 5 PR 2 word-of-mouth packets, block aftermath, shop avoidance, and fallout memory. */
  streetWord?: import("./streetWord").StreetWordSnapshot;
}

export interface SimNavHealthStats {
  routesPlanned: number;
  routesFailed: number;
  routesCompleted: number;
  stallRecoveries: number;
  activeRecovering: number;
  districtCounts: Partial<Record<ZoneId, number>>;
}

export interface SimInspectorSnapshot {
  clockMode: ClockMode;
  clock: SimClockState;
  paused: boolean;
  speedMultiplier: number;
  cameraInArea: boolean;
  perf: SimPerformanceStats;
  navHealth?: SimNavHealthStats;
  npcs: SimNpcState[];
  statusRecords: NpcStatusRecord[];
  groupSessions: GroupSession[];
  disturbances: DisturbanceEvent[];
  worldEventReactions: WorldEventReaction[];
  blockedNodeIds: string[];
  recentDecisions: DecisionLogEntry[];
  agencyStates?: Record<string, import("./agency/types").NpcAgencyState>;
  controllerKinds?: Record<string, import("./agency/types").ControllerKind>;
  autonomousProposals?: import("./agency/types").AutonomousIntentionProposal[];
  regionalTensionByZone?: Partial<Record<ZoneId, number>>;
  factionPolitics?: import("./agency/types").FactionPoliticsSnapshot;
  informationPropagation?: import("./informationPropagation").InformationPropagationSnapshot;
  activeSituation?: import("./streetSituations").ActiveSituationView | null;
  situationRecords?: import("./streetSituations").SituationRecord[];
  streetWord?: {
    packets: number;
    hops: number;
    hotBlocks: number;
    avoidedShops: number;
    falloutPairs: number;
  };
}
