import { PatrolNetwork, observeEvents, observeSituation, streetDispute } from "./police";
import { policeTime, type Police } from "../systems/PoliceState";
import { MINUTES_PER_DAY, WORLD_CLOCK } from "../content/worldClock";
import type { GameState, ZoneId } from "../core/GameState";
import type { GangWorldView } from "../systems/gang";
import { isPointWalkable, NPC_COLLISION_RADIUS, resolveWorldCollision } from "./derivedNavMap";
import { SEAT_HEIGHT, seatsNear } from "../strip/benches";
import { edgeBlocked, RESERVOIR_NAV_MAP } from "../strip/navMap";
import {
  buildNavGraphIndex,
  createPersonalRouteModifier,
  findNavPath,
  findNearestNavNode,
  type NavGraphIndex,
} from "./pathfinding";
import {
  FURNITURE_BODY_RADIUS,
  resolveFullCollision,
  stepPedestrianLocomotion,
} from "./locomotion";
import { DEFAULT_STREET_OBSTACLE_INDEX } from "./streetObstacles";
import { BlockDangerField, selectStreetDisputePair, type BlockDangerReading } from "./blockDanger";
import { HERO_BUSINESSES, SmartPlaceRegistry } from "./citySmartObjects";
import { StreetCrowdSim } from "./streetCrowd";
import type { ActiveSituationView, SituationRecord } from "./streetSituations";
import type {
  StreetAct,
  StreetBody,
  StreetCrowdContext,
  StreetFight,
  StreetPerson,
  StreetPersonActivity,
  StreetPersonKind,
  StreetSeat,
} from "./streetTypes";
import { GroupSessionManager } from "./groupSessions";
import { hydratePopulationFromGangWorld } from "./population";
import { createGangWorldRelationshipAdapter, SimRelationshipCache } from "./relationships";
import { SeededRng } from "./rng";
import { activeSlotForMinute, createReservoirNpcProfiles } from "./schedules";
import { WorldEventTracker } from "./worldEvents";
import {
  InformationPropagationEngine,
  type InformationIngestionResult,
  type PlayerRelevanceContext,
  type StructuredSimWorldEvent,
} from "./informationPropagation";
import {
  StreetWordLedger,
  toCampaignMinutes,
  type StreetWordPacket,
} from "./streetWord";
import {
  ClassificationRouter,
  FactionPoliticsEngine,
  HeroNpcController,
  OrdinaryNpcController,
  TerritorialEvaluator,
  classifyHoodHeroAnchor,
  computeDailyDisposition,
  createHoodHeroProfileRegistry,
  createHoodHeroStartingPolitics,
  extractAuthoritativePoliticsFromGangWorld,
  extractHoodHeroTerritoryData,
  isAnchorContextEligible,
  projectBehavioralProfile,
  resolveHoodHeroNodeZone,
  type AgencyDecisionResult,
  type AgencyEvaluationContext,
  type AnchorCatalogEntry,
  type AutonomousIntentionProposal,
  type BehavioralProfile,
  type ControllerKind,
  type FactionDiplomaticInfo,
  type HeroProfileWeightOverrides,
  type MovementPurpose,
  type NarrativeObligation,
  type NpcAgencyState,
  type PoliticalShiftResult,
  type SimWorldContext,
  type ZoneTerritoryInfo,
} from "./agency";
import {
  BEHAVIOR_PRIORITY,
  SIM_SNAPSHOT_VERSION,
  type AuthoritativeClockInput,
  type ClockMode,
  type ConversationOutcomeInput,
  type DecisionLogEntry,
  type DisturbanceEvent,
  type EngineRelationshipAdapter,
  type GroupSession,
  type HangoutAnchor,
  type NavEdge,
  type NavMap,
  type NpcStatusRecord,
  type PeopleHereEntry,
  type PlayerContextInput,
  type ScheduleSlot,
  type SimClockState,
  type SimGoal,
  type SimInspectorSnapshot,
  type SimNavHealthStats,
  type SimNpcProfile,
  type SimNpcState,
  type SimPerformanceStats,
  type SimSnapshotV1,
  type WorldEventReaction,
} from "./types";

export const ACTIVE_HZ = 20;
export const ACTIVE_DT = 1 / ACTIVE_HZ; // 0.05s
export const OFFVIEW_HZ = 1;
export const OFFVIEW_DT = 1 / OFFVIEW_HZ; // 1.0s

const ARRIVAL_EPSILON = 0.35;
const SOCIAL_RANGE = 2.6;
const MAX_DECISION_LOG = 60;
const TIME_JUMP_THRESHOLD_MIN = 2.0;

const DAYLIGHT_SEC_PER_GAME_MIN =
  WORLD_CLOCK.daylightMs / 1000 / (WORLD_CLOCK.duskMinute - WORLD_CLOCK.dawnMinute);
const NIGHTTIME_SEC_PER_GAME_MIN =
  WORLD_CLOCK.nighttimeMs / 1000 / (MINUTES_PER_DAY - (WORLD_CLOCK.duskMinute - WORLD_CLOCK.dawnMinute));

/**
 * Converts a World Clock V3 `(day, minuteOfDay)` pair into monotonically increasing
 * campaign minutes since Day 1 dawn (`06:00`), matching `TimeSystem.worldTime`.
 */
export function campaignTotalMinutes(day: number, minuteOfDay: number): number {
  const wrapped = ((minuteOfDay % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const offsetFromDawn =
    (((wrapped - WORLD_CLOCK.dawnMinute) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return (day - 1) * MINUTES_PER_DAY + offsetFromDawn;
}

/**
 * Converts an elapsed in-world minute span starting at `startMinuteOfDay` into equivalent
 * real-time seconds under World Clock V3's daylight/nighttime cycle rates.
 */
export function worldMinutesToRealSec(
  startMinuteOfDay: number,
  elapsedWorldMinutes: number,
): number {
  if (elapsedWorldMinutes <= 0) return 0;
  const fullDays = Math.floor(elapsedWorldMinutes / MINUTES_PER_DAY);
  const fullDaySec = (WORLD_CLOCK.daylightMs + WORLD_CLOCK.nighttimeMs) / 1000;
  let remaining = elapsedWorldMinutes - fullDays * MINUTES_PER_DAY;
  let cursor = ((startMinuteOfDay % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  let sec = fullDays * fullDaySec;

  while (remaining > 1e-6) {
    const isDay = cursor >= WORLD_CLOCK.dawnMinute && cursor < WORLD_CLOCK.duskMinute;
    const boundary = isDay
      ? WORLD_CLOCK.duskMinute
      : cursor < WORLD_CLOCK.dawnMinute
        ? WORLD_CLOCK.dawnMinute
        : MINUTES_PER_DAY + WORLD_CLOCK.dawnMinute;
    const span = Math.min(remaining, boundary - cursor);
    sec += span * (isDay ? DAYLIGHT_SEC_PER_GAME_MIN : NIGHTTIME_SEC_PER_GAME_MIN);
    cursor = (cursor + span) % MINUTES_PER_DAY;
    remaining -= span;
  }
  return sec;
}

/**
 * Deterministic per-NPC, per-day schedule variation (in minutes) scaled by `100 - punctuality`.
 * Keeps individual NPCs from departing in lockstep while preserving bit-for-bit determinism.
 */
function dailyScheduleJitterMinutes(
  seed: number,
  day: number,
  npcId: string,
  punctuality: number,
): number {
  const maxJitter = Math.round(((100 - Math.max(0, Math.min(100, punctuality))) / 100) * 10);
  if (maxJitter <= 0) return 0;
  let h = (seed ^ (day * 374761393)) >>> 0;
  for (let i = 0; i < npcId.length; i++) {
    h ^= npcId.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % (maxJitter * 2 + 1)) - maxJitter;
}

export interface LivingBlockSimOptions {
  seed?: number;
  /** "campaign" consumes authoritative World Clock V3; "standalone" runs preview clock. */
  clockMode?: ClockMode;
  engineDay?: number;
  startMinuteOfDay?: number;
  /** How many in-game minutes advance per simulated second in standalone mode (default: 0.5). */
  simMinutesPerSecond?: number;
  navMap?: NavMap;
  profiles?: SimNpcProfile[];
  engineState?: Pick<GameState, "characters" | "day">;
  /** Authoritative detached projection from Codex `queryGangWorld(state)`. */
  gangWorld?: GangWorldView;
  /** Canonical character IDs currently in the player's independent personal Set. */
  setMemberIds?: readonly string[];
  relationshipAdapter?: EngineRelationshipAdapter;
  cameraInArea?: boolean;
  /** Optional configurable per-Hero weight/schedule overrides (keeps Ty Ty shift hours & weights configurable). */
  heroProfileOverrides?: HeroProfileWeightOverrides;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function turnToward(current: number, target: number, maxDelta: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return normalizeAngle(current + Math.sign(diff) * maxDelta);
}

export function formatSimClock(minuteOfDay: number): string {
  const wrapped = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

interface NpcStreetBehavior {
  fightKey: string | null;
  fightRole: "none" | "watch" | "avoid" | "hold_back" | "step_in";
  fightBackSec: number;
  fightLingerSec: number;
  seatPhase: "none" | "to_seat" | "sitting" | "rising" | "leaving_seat";
  seat: StreetSeat | null;
  seatFront: { x: number; z: number } | null;
  seatFrom: { x: number; z: number } | null;
  seatSec: number;
  seatCooldownSec: number;
  carryKind: "eat" | "carry" | null;
  carrySec: number;
  lastErrandNodeId: string | null;
  act: StreetAct | null;
}

interface LiveStreetFight {
  key: string;
  x: number;
  z: number;
  ids: readonly [string, string];
  isPlayerFight: boolean;
  isHands: boolean;
  situationId: string | null;
}

export class LivingBlockSim {
  readonly navMap: NavMap;
  readonly navIndex: NavGraphIndex;
  readonly groupSessions: GroupSessionManager;
  readonly profiles: Map<string, SimNpcProfile>;
  readonly relationships: SimRelationshipCache;
  readonly simMinutesPerSecond: number;
  readonly router: ClassificationRouter;
  readonly ordinaryController: OrdinaryNpcController;
  readonly heroController: HeroNpcController;
  readonly factionPolitics: FactionPoliticsEngine;
  readonly informationPropagation: InformationPropagationEngine;
  readonly streetWord: StreetWordLedger;

  private clockMode: ClockMode;
  private readonly seed: number;
  private rng: SeededRng;
  private clock: SimClockState;
  private npcs: SimNpcState[] = [];
  private statusRecords = new Map<string, NpcStatusRecord>();
  private behavioralProfiles = new Map<string, BehavioralProfile>();
  private agencyStates = new Map<string, NpcAgencyState>();
  private territorial: TerritorialEvaluator;
  private anchorCatalog: AnchorCatalogEntry[];
  private anchorCatalogByNodeId: Map<string, AnchorCatalogEntry>;
  private lastTerritoryData: {
    factions: FactionDiplomaticInfo[];
    territories: ZoneTerritoryInfo[];
    activeWarPairs: readonly (readonly [import("../core/GameState").FactionId, import("../core/GameState").FactionId])[];
  };
  private regionalTensionByZone: Partial<Record<ZoneId, number>> = {};
  private narrativeObligations: NarrativeObligation[] = [];
  private autonomousProposals: AutonomousIntentionProposal[] = [];
  private worldEventTracker = new WorldEventTracker();
  private lastPlayerRelevance: PlayerRelevanceContext;
  private readonly heroProfileOverrides?: HeroProfileWeightOverrides;
  private conversationTargets = new Map<string, { x: number; z: number }>();
  private combatTargets = new Map<
    string,
    { moveTo?: { x: number; z: number }; facePos?: { x: number; z: number }; run?: boolean; pace?: number }
  >();
  private disturbances: DisturbanceEvent[] = [];
  private blockedNodes = new Set<string>();
  private blockedRouteRetries = new Map<string, number>();
  private decisions: DecisionLogEntry[] = [];
  private navMetrics = {
    routesPlanned: 0,
    routesFailed: 0,
    routesCompleted: 0,
    stallRecoveries: 0,
  };
  private readonly edgeLookup = new Map<string, NavEdge>();
  private readonly npcLaneState = new Map<string, { preferred: number; current: number; turnRate: number }>();
  private readonly npcStreetBehavior = new Map<string, NpcStreetBehavior>();
  private activeStreetFight: LiveStreetFight | null = null;
  private activeStreetFightTtl = 0;
  private restoredSituationRecords: SituationRecord[] = [];
  readonly blockDanger: BlockDangerField;
  readonly smartPlaces: SmartPlaceRegistry;
  private streetCrowd: StreetCrowdSim | null = null;
  private readonly streetBodiesScratch: StreetBody[] = [];
  private readonly namedStreetSnapshots = new Map<string, StreetPerson>();
  private readonly streetPeopleOut: StreetPerson[] = [];

  private accumulator = 0;
  private sessionTickAccumSec = 0;
  private agencyTickAccumSec = 0;
  private infoTickAccumSec = 0;
  private agencyCursor = 0;
  private paused = false;
  private speedMultiplier = 1;
  private cameraInArea: boolean;
  private playerContext: PlayerContextInput | null = null;

  private perf: SimPerformanceStats = {
    lastStepMs: 0,
    avgStepMs: 0,
    maxStepMs: 0,
    sampleCount: 0,
    mode: "active-20hz",
  };

  constructor(options: LivingBlockSimOptions = {}) {
    this.navMap = options.navMap ?? RESERVOIR_NAV_MAP;
    this.navIndex = buildNavGraphIndex(this.navMap);
    for (const e of this.navMap.edges) {
      this.edgeLookup.set(`${e.from}|${e.to}`, e);
      if (e.bidirectional !== false) {
        this.edgeLookup.set(`${e.to}|${e.from}`, e);
      }
    }
    this.groupSessions = new GroupSessionManager(this.navMap);
    this.heroProfileOverrides = options.heroProfileOverrides;
    this.ordinaryController = new OrdinaryNpcController();
    this.heroController = new HeroNpcController({
      profiles: createHoodHeroProfileRegistry(this.heroProfileOverrides),
    });
    this.router = new ClassificationRouter(this.ordinaryController, this.heroController);
    this.factionPolitics = new FactionPoliticsEngine(
      createHoodHeroStartingPolitics(options.gangWorld?.time.day ?? options.engineDay ?? 1),
    );
    if (options.gangWorld) {
      this.factionPolitics.syncFromAuthoritative(
        extractAuthoritativePoliticsFromGangWorld(options.gangWorld),
        options.gangWorld.time.day,
      );
    }
    this.blockDanger = new BlockDangerField({
      stanceResolver: (a, b) => this.factionPolitics.getStance(a, b),
      regionalTensionResolver: (zone) => this.regionalTensionByZone[zone] ?? 0,
    });
    this.smartPlaces = new SmartPlaceRegistry({
      ownerAffinityResolver: (actorId, ownerId) => {
        if (actorId.startsWith("street:") || actorId.startsWith("candidate:")) return undefined;
        return this.relationships.getAffinity(actorId, ownerId) / 100;
      },
      ownerWorkingResolver: (ownerId) => {
        const owner = this.npcs.find((n) => n.id === ownerId);
        if (!owner) return true;
        return owner.goal.activity === "work_shift" || !owner.isIndoors;
      },
    });
    this.informationPropagation = new InformationPropagationEngine();
    this.streetWord = new StreetWordLedger();
    this.blockDanger.setAftermathHeatResolver((x, z) =>
      this.streetWord.evaluateAftermathHeatAt(
        x,
        z,
        toCampaignMinutes(this.clock.engineDay, this.clock.minuteOfDay),
      ),
    );
    this.streetWord.onNamedNpcHeard = (npcId, packet, hops) => {
      this.bridgeNamedStreetWord(npcId, packet, hops);
    };
    this.lastPlayerRelevance = {
      playerHood: this.navMap.hood,
      playerFaction: null,
      knownCharacterIds: options.gangWorld
        ? options.gangWorld.characters
            .filter((c) => {
              const rel = c.relationships?.player;
              return Boolean(rel && (rel.trust > 0 || rel.affection > 0 || rel.respect > 0));
            })
            .map((c) => c.id)
        : [],
      setMemberIds: options.setMemberIds ? [...options.setMemberIds] : [],
    };

    const territoryInit = extractHoodHeroTerritoryData(options.gangWorld);
    this.lastTerritoryData = {
      factions: territoryInit.factions,
      territories: territoryInit.territories,
      activeWarPairs: this.factionPolitics.getActiveWarPairs(),
    };
    this.territorial = this.buildTerritorialEvaluator();

    this.anchorCatalog = this.groupSessions.anchors.map((anchor) =>
      classifyHoodHeroAnchor(anchor, this.navIndex.nodeById.get(anchor.nodeId), this.navMap.hood),
    );
    this.anchorCatalogByNodeId = new Map(
      this.anchorCatalog.map((entry) => [entry.anchor.nodeId, entry]),
    );

    this.clockMode = options.clockMode ?? (options.gangWorld ? "campaign" : "standalone");
    this.relationships = new SimRelationshipCache(
      options.relationshipAdapter ??
        (options.gangWorld ? createGangWorldRelationshipAdapter(() => options.gangWorld ?? null) : undefined),
    );
    this.simMinutesPerSecond = options.simMinutesPerSecond ?? 0.5;
    this.cameraInArea = options.cameraInArea ?? true;
    this.perf.mode = this.cameraInArea ? "active-20hz" : "offview-1hz";

    this.seed = options.seed ?? 20261122;
    this.rng = new SeededRng(this.seed);

    const engineDay = options.gangWorld?.time.day ?? options.engineDay ?? options.engineState?.day ?? 1;
    const rawStartMin = options.gangWorld?.time.minuteOfDay ?? options.startMinuteOfDay ?? 485;
    const startMinute = ((rawStartMin % 1440) + 1440) % 1440;
    this.clock = {
      engineDay,
      minuteOfDay: startMinute,
      tickCount: 0,
      dayWrapPending: false,
    };

    if (options.gangWorld && !options.profiles) {
      const hydrated = hydratePopulationFromGangWorld(options.gangWorld, this.navMap, {
        setMemberIds: options.setMemberIds,
      });
      this.profiles = new Map(hydrated.profiles.map((p) => [p.id, p]));
      for (const rec of hydrated.statusRecords) {
        this.statusRecords.set(rec.id, rec);
      }
      this.refreshBehavioralProfiles(options.gangWorld);
      this.npcs = hydrated.profiles
        .filter((p) => this.statusRecords.get(p.id)?.canRunPublicRoutine !== false)
        .map((profile) => this.spawnNpcFromProfile(profile));
      this.consumeWorldEvents(options.gangWorld);
    } else {
      const profileList = options.profiles ?? createReservoirNpcProfiles(options.engineState);
      this.profiles = new Map(profileList.map((p) => [p.id, p]));
      this.refreshBehavioralProfiles();
      this.npcs = profileList.map((profile) => this.spawnNpcFromProfile(profile));
    }
  }

  private refreshBehavioralProfiles(world?: GangWorldView): void {
    const actorById = world ? new Map(world.characters.map((c) => [c.id, c])) : null;
    for (const profile of this.profiles.values()) {
      const actor = actorById?.get(profile.id);
      const workSlot = profile.schedule.find((s) => s.activity === "work_shift");
      const workplace = workSlot
        ? {
            nodeId: workSlot.targetNodeId,
            destinationId: workSlot.destinationId,
            label: workSlot.destinationLabel,
          }
        : null;
      const bp = projectBehavioralProfile(profile, actor, workplace, this.heroProfileOverrides);
      this.behavioralProfiles.set(profile.id, bp);
      this.ensureAgencyState(bp);
    }
  }

  private ensureAgencyState(bp: BehavioralProfile): NpcAgencyState {
    let st = this.agencyStates.get(bp.id);
    if (!st) {
      st = {
        activeAgenda: null,
        demeanorCue: "relaxed",
        dailyDisposition: computeDailyDisposition(
          this.rng.seed,
          this.clock.engineDay,
          bp.id,
          bp.stress,
          bp.police,
        ),
        socialFatigue: 0,
        recentActivityKeys: [],
        adjustments: [],
        lastEvaluatedTotalMinute: -1,
      };
      this.agencyStates.set(bp.id, st);
    } else if (st.dailyDisposition.day !== this.clock.engineDay) {
      st.dailyDisposition = computeDailyDisposition(
        this.rng.seed,
        this.clock.engineDay,
        bp.id,
        bp.stress,
        bp.police,
      );
      st.socialFatigue = Math.max(0, st.socialFatigue * 0.25);
      st.adjustments = [];
    }
    return st;
  }

  private recordRecentActivity(state: NpcAgencyState, key: string): void {
    const idx = state.recentActivityKeys.indexOf(key);
    if (idx !== -1) state.recentActivityKeys.splice(idx, 1);
    state.recentActivityKeys.push(key);
    if (state.recentActivityKeys.length > 6) {
      state.recentActivityKeys.shift();
    }
  }

  private pushProposal(proposal: AutonomousIntentionProposal): void {
    if (this.autonomousProposals.some((p) => p.id === proposal.id)) return;
    this.autonomousProposals.push(proposal);
    if (this.autonomousProposals.length > 40) {
      this.autonomousProposals.splice(0, this.autonomousProposals.length - 40);
    }
  }

  private buildWorldContext(): SimWorldContext {
    const isDaytime =
      this.clock.minuteOfDay >= WORLD_CLOCK.dawnMinute &&
      this.clock.minuteOfDay < WORLD_CLOCK.duskMinute;
    return {
      hood: this.navMap.hood,
      day: this.clock.engineDay,
      minuteOfDay: this.clock.minuteOfDay,
      isDaytime,
      factions: this.lastTerritoryData.factions,
      territories: this.lastTerritoryData.territories,
      activeWarPairs: this.lastTerritoryData.activeWarPairs,
      regionalTensionByZone: this.regionalTensionByZone,
      playerContext: this.playerContext,
    };
  }

  private buildEvaluationContext(
    npc: SimNpcState,
    profile: SimNpcProfile,
    slotOverride?: ScheduleSlot,
  ): AgencyEvaluationContext {
    const bp =
      this.behavioralProfiles.get(npc.id) ?? projectBehavioralProfile(profile);
    const agencyState = this.ensureAgencyState(bp);
    const slot =
      slotOverride ??
      this.effectiveSlotForNpc(profile, this.clock.engineDay, this.clock.minuteOfDay).slot;

    return {
      day: this.clock.engineDay,
      minuteOfDay: this.clock.minuteOfDay,
      totalMinutes: campaignTotalMinutes(this.clock.engineDay, this.clock.minuteOfDay),
      profile: bp,
      simProfile: profile,
      npc,
      agencyState,
      allNpcs: this.npcs,
      allProfiles: this.behavioralProfiles,
      worldContext: this.buildWorldContext(),
      territorial: this.territorial,
      anchors: this.anchorCatalog,
      activeSessions: this.groupSessions.getSessions(),
      relationships: this.relationships,
      navIndex: this.navIndex,
      blockedNodes: this.blockedNodes,
      narrativeObligations: this.narrativeObligations,
      circadianSlot: slot,
      rng: this.rng,
      getRelationship: (a, b) => this.relationships.getRelationship(a, b),
      pickSafeNodeAwayFrom: (n, p, hx, hz) => this.pickSafeNodeAwayFrom(n, p, hx, hz),
    };
  }

  private evaluateControllerForNpc(
    npc: SimNpcState,
    profile: SimNpcProfile,
    slotOverride?: ScheduleSlot,
    forceApply = false,
  ): AgencyDecisionResult | null {
    const ctx = this.buildEvaluationContext(npc, profile, slotOverride);
    const controller = this.router.controllerFor(ctx.profile);
    const result = controller.evaluateAgenda(ctx);

    ctx.agencyState.lastEvaluatedTotalMinute = ctx.totalMinutes;
    ctx.agencyState.adjustments = result.adjustments;
    ctx.agencyState.demeanorCue = result.demeanorCue;

    for (const prop of result.proposals) {
      this.pushProposal(prop);
    }

    if (result.switched || forceApply) {
      ctx.agencyState.activeAgenda = result.agenda;
      if (result.agenda.kind === "visit_person" && result.agenda.targetNpcId) {
        this.recordRecentActivity(ctx.agencyState, `visit:${result.agenda.targetNpcId}`);
      } else if (result.agenda.kind === "errand_run") {
        this.recordRecentActivity(ctx.agencyState, `errand:${result.agenda.targetNodeId}`);
      } else if (result.agenda.kind === "neighborhood_rounds") {
        this.recordRecentActivity(ctx.agencyState, `round:${result.agenda.targetNodeId}`);
      } else if (result.agenda.kind === "group_gathering") {
        this.recordRecentActivity(ctx.agencyState, `anchor:${result.agenda.targetNodeId}`);
      }
    }

    return result;
  }

  private agendaToSimGoal(
    npc: SimNpcState,
    profile: SimNpcProfile,
    result: AgencyDecisionResult,
  ): SimGoal {
    const agenda = result.agenda;
    let groupSessionId: string | null = null;

    const isDeepNight = this.clock.minuteOfDay >= 23 * 60 || this.clock.minuteOfDay < 6 * 60;
    if (agenda.kind === "group_gathering" && !isDeepNight) {
      const anchor = this.groupSessions.getAnchor(agenda.targetNodeId);
      if (anchor) {
        // Keep existing session membership if already at this exact anchor.
        const currentSession = this.groupSessions.getSession(npc.groupSessionId);
        if (currentSession && currentSession.anchorNodeId === anchor.nodeId) {
          groupSessionId = currentSession.id;
        } else {
          this.groupSessions.removeParticipant(
            npc.id,
            (id, ev, detail) => this.logDecision(id, ev, detail),
            "agenda_change",
          );
          const assigned = this.groupSessions.joinOrCreateAtAnchor({
            npc,
            profile,
            anchor,
            rng: this.rng,
            day: this.clock.engineDay,
            minuteOfDay: this.clock.minuteOfDay,
            log: (id, ev, detail) => this.logDecision(id, ev, detail),
          });
          groupSessionId = assigned.session.id;
        }
      }
    } else if (npc.groupSessionId) {
      const prev = this.groupSessions.removeParticipant(
        npc.id,
        (id, ev, detail) => this.logDecision(id, ev, detail),
        `agenda_${agenda.kind}`,
      );
      if (prev) npc.lastHangoutNodeId = prev.anchorNodeId;
      npc.groupSessionId = null;
    }

    const priority =
      agenda.kind === "narrative_obligation"
        ? BEHAVIOR_PRIORITY.narrativeObligation
        : agenda.kind === "work_duty"
          ? BEHAVIOR_PRIORITY.obligation
          : agenda.kind === "solo_downtime" || agenda.kind === "keep_low"
            ? BEHAVIOR_PRIORITY.schedule
            : BEHAVIOR_PRIORITY.agenda;

    return {
      slotId: agenda.slotId,
      targetNodeId: agenda.targetNodeId,
      destinationId: agenda.destinationId,
      destinationLabel: agenda.destinationLabel,
      activity: agenda.activity,
      reason: agenda.reason,
      priority,
      remainingSec: null,
      partnerId: agenda.targetNpcId ?? undefined,
      groupSessionId,
      movementPurpose: agenda.movementPurpose,
      authorizationRef: agenda.authorizationRef ?? null,
    };
  }

  private spawnNpcFromProfile(profile: SimNpcProfile): SimNpcState {
    const slot = activeSlotForMinute(profile.schedule, this.clock.minuteOfDay);
    const startNode =
      this.navIndex.nodeById.get(profile.startNodeId) ??
      this.navIndex.nodeById.get(profile.homeNodeId) ??
      this.navMap.nodes[0]!;

    const npc: SimNpcState = {
      id: profile.id,
      displayName: profile.displayName,
      isCanonical: profile.isCanonical,
      affiliation: profile.affiliation,
      homeZone: profile.homeZone,
      homeNodeId: profile.homeNodeId,
      homeDestinationId: profile.homeDestinationId,
      x: startNode.x,
      z: startNode.z,
      prevX: startNode.x,
      prevZ: startNode.z,
      facing: startNode.facing ?? 0,
      prevFacing: startNode.facing ?? 0,
      speed: 0,
      locomotion: "idle",
      currentNodeId: startNode.id,
      path: [startNode.id],
      pathIndex: 0,
      goal: {
        slotId: slot.id,
        targetNodeId: slot.targetNodeId,
        destinationId: slot.destinationId,
        destinationLabel: slot.destinationLabel,
        activity: slot.activity,
        reason: slot.reason,
        priority: BEHAVIOR_PRIORITY.schedule,
        remainingSec: null,
      },
      interruptedGoal: null,
      socialCooldownSec: 0,
      yieldTimerSec: 0,
      blockedTicks: 0,
      atDestinationId: null,
      inView: this.cameraInArea,
      groupSessionId: null,
      lastHangoutNodeId: null,
    };

    const goal = this.buildGoalForScheduleSlot(npc, profile, slot);
    const bp = this.behavioralProfiles.get(profile.id);
    const costPred = bp
      ? this.territorial.createRouteCostPredicate(
          bp,
          goal.movementPurpose ?? "routine_movement",
          goal.authorizationRef,
        )
      : undefined;
    const path = findNavPath(
      this.navIndex,
      startNode.id,
      goal.targetNodeId,
      this.blockedNodes,
      costPred,
    ) ?? [startNode.id];
    const atDest =
      startNode.id === goal.targetNodeId ? goal.destinationId : startNode.homeId ?? startNode.locationId ?? null;

    npc.goal = goal;
    npc.path = path;
    npc.pathIndex = path.length > 1 ? 1 : 0;
    npc.locomotion = path.length > 1 ? "walk" : "idle";
    npc.atDestinationId = atDest;
    if (path.length <= 1 && npc.groupSessionId) {
      this.groupSessions.markArrived(npc.id, npc.groupSessionId);
    }
    return npc;
  }

  /** Restores simulation state from a versioned snapshot (or falls back safely if null/invalid). */
  static fromSnapshot(
    snapshot: SimSnapshotV1 | null | undefined,
    options: LivingBlockSimOptions = {},
  ): LivingBlockSim {
    if (!snapshot || snapshot.schemaVersion !== SIM_SNAPSHOT_VERSION) {
      return new LivingBlockSim(options);
    }

    const sim = new LivingBlockSim({
      ...options,
      seed: snapshot.seed,
      engineDay: options.engineDay ?? snapshot.clock.engineDay,
      startMinuteOfDay: snapshot.clock.minuteOfDay,
    });

    sim.rng = new SeededRng(snapshot.seed, snapshot.rngState);
    sim.clock = {
      engineDay: options.engineDay ?? snapshot.clock.engineDay,
      minuteOfDay: snapshot.clock.minuteOfDay,
      tickCount: snapshot.clock.tickCount,
      dayWrapPending: snapshot.clock.dayWrapPending,
    };
    sim.npcs = snapshot.npcs.map((n) => ({
      ...n,
      path: [...n.path],
      goal: { ...n.goal },
      interruptedGoal: n.interruptedGoal ? { ...n.interruptedGoal } : null,
    }));
    sim.disturbances = snapshot.disturbances.map((d) => ({ ...d }));
    sim.blockedNodes = new Set(snapshot.blockedNodeIds);
    sim.decisions = snapshot.recentDecisions.map((e) => ({ ...e }));
    const validNodeIds = new Set(sim.navMap.nodes.map((n) => n.id));
    const validNpcIds = new Set(sim.npcs.map((n) => n.id));
    sim.groupSessions.restore(
      snapshot.groupSessions,
      snapshot.nextSessionSeq,
      validNodeIds,
      validNpcIds,
    );

    // Restore optional ephemeral agency states (backward compatible with pre-agency snapshots).
    if (snapshot.agencyStates && typeof snapshot.agencyStates === "object") {
      for (const [id, st] of Object.entries(snapshot.agencyStates)) {
        if (!validNpcIds.has(id) || !st) continue;
        const activeAgenda =
          st.activeAgenda && validNodeIds.has(st.activeAgenda.targetNodeId)
            ? { ...st.activeAgenda }
            : null;
        sim.agencyStates.set(id, {
          activeAgenda,
          demeanorCue: st.demeanorCue ?? "relaxed",
          dailyDisposition: { ...st.dailyDisposition },
          socialFatigue: typeof st.socialFatigue === "number" ? st.socialFatigue : 0,
          recentActivityKeys: Array.isArray(st.recentActivityKeys)
            ? [...st.recentActivityKeys.slice(-6)]
            : [],
          adjustments: Array.isArray(st.adjustments)
            ? st.adjustments.map((a) => ({ ...a }))
            : [],
          lastEvaluatedTotalMinute:
            typeof st.lastEvaluatedTotalMinute === "number" ? st.lastEvaluatedTotalMinute : -1,
        });
      }
    }
    if (snapshot.regionalTensionByZone && typeof snapshot.regionalTensionByZone === "object") {
      sim.regionalTensionByZone = { ...snapshot.regionalTensionByZone };
    }
    if (snapshot.factionPolitics) {
      sim.factionPolitics.restore(snapshot.factionPolitics);
      sim.lastTerritoryData.activeWarPairs = sim.factionPolitics.getActiveWarPairs();
      sim.territorial = sim.buildTerritorialEvaluator();
    }
    if (snapshot.informationPropagation) {
      sim.informationPropagation.restore(snapshot.informationPropagation);
    }
    if (Array.isArray(snapshot.situationRecords) && snapshot.situationRecords.length > 0) {
      const seenIds = new Set<string>();
      sim.restoredSituationRecords = [];
      for (const r of snapshot.situationRecords) {
        if (!r || typeof r.id !== "string" || seenIds.has(r.id)) continue;
        seenIds.add(r.id);
        sim.restoredSituationRecords.push({
          ...r,
          presentIds: Array.isArray(r.presentIds) ? [...r.presentIds] : [],
          participants: Array.isArray(r.participants) ? r.participants.map((p) => ({ ...p })) : [],
          witnesses: Array.isArray(r.witnesses) ? r.witnesses.map((w) => ({ ...w })) : [],
        });
      }
      if (sim.restoredSituationRecords.length > 32) {
        sim.restoredSituationRecords.splice(0, sim.restoredSituationRecords.length - 32);
      }
    }
    if (snapshot.streetWord) {
      sim.streetWord.restore(snapshot.streetWord);
      sim.streetWord.pruneExpired(
        toCampaignMinutes(sim.clock.engineDay, sim.clock.minuteOfDay),
      );
    }
    return sim;
  }

  private buildTerritorialEvaluator(): TerritorialEvaluator {
    return new TerritorialEvaluator({
      factions: this.lastTerritoryData.factions,
      territories: this.lastTerritoryData.territories,
      activeWarPairs: this.factionPolitics.getActiveWarPairs(),
      politicalStanceResolver: (a, b) => this.factionPolitics.getStance(a, b),
      resolveNodeZone: (node) => resolveHoodHeroNodeZone(node, this.navMap.hood),
    });
  }

  serialize(): SimSnapshotV1 {
    const serializedAgency: Record<string, NpcAgencyState> = {};
    for (const npc of this.npcs) {
      const st = this.agencyStates.get(npc.id);
      if (!st) continue;
      serializedAgency[npc.id] = {
        activeAgenda: st.activeAgenda ? { ...st.activeAgenda } : null,
        demeanorCue: st.demeanorCue,
        dailyDisposition: { ...st.dailyDisposition },
        socialFatigue: Number(st.socialFatigue.toFixed(4)),
        recentActivityKeys: [...st.recentActivityKeys],
        adjustments: st.adjustments.map((a) => ({ ...a })),
        lastEvaluatedTotalMinute: st.lastEvaluatedTotalMinute,
      };
    }

    return {
      schemaVersion: SIM_SNAPSHOT_VERSION,
      hood: this.navMap.hood,
      seed: this.rng.seed,
      rngState: this.rng.getState(),
      clock: { ...this.clock },
      npcs: this.npcs.map((n) => ({
        ...n,
        path: [...n.path],
        goal: { ...n.goal },
        interruptedGoal: n.interruptedGoal ? { ...n.interruptedGoal } : null,
      })),
      disturbances: this.disturbances.map((d) => ({ ...d })),
      blockedNodeIds: Array.from(this.blockedNodes).sort(),
      recentDecisions: this.decisions.map((e) => ({ ...e })),
      groupSessions: this.groupSessions.serialize(),
      nextSessionSeq: this.groupSessions.getNextSessionSeq(),
      agencyStates: serializedAgency,
      regionalTensionByZone: { ...this.regionalTensionByZone },
      factionPolitics: this.factionPolitics.serialize(),
      informationPropagation: this.informationPropagation.serialize(),
      situationRecords: this.getSituationRecords().map((r) => ({
        ...r,
        presentIds: [...r.presentIds],
        participants: r.participants.map((p) => ({ ...p })),
        witnesses: r.witnesses.map((w) => ({ ...w })),
      })),
      streetWord: this.streetWord.serialize(),
    };
  }

  /** Engine-authoritative day sync (standalone preview compatibility). */
  syncEngineDay(engineDay: number): void {
    if (engineDay !== this.clock.engineDay) {
      this.clock.engineDay = engineDay;
      this.clock.dayWrapPending = false;
      this.streetWord.pruneExpired(
        toCampaignMinutes(this.clock.engineDay, this.clock.minuteOfDay),
      );
    }
  }

  getClockMode(): ClockMode {
    return this.clockMode;
  }

  /**
   * Synchronizes the simulation against Codex's authoritative detached `GangWorldView`:
   * - Applies World Clock V3 (`day`, `minuteOfDay`) and handles dawn/time-jump resampling without respawning.
   * - Updates canonical population identities, gang/group/Set distinctions, territorial diplomacy,
   *   and availability statuses (`active`, `temporarily-unavailable`, `laying-low`, `hospitalized`, `incarcerated`, `dead`).
   * - Refreshes the read-only relationship cache and behavioral projections (never settles changes).
   * - Consumes deduplicated structured world events.
   */
  syncCampaignState(
    world: GangWorldView,
    options: { setMemberIds?: readonly string[] } = {},
  ): void {
    this.clockMode = "campaign";

    this.lastPlayerRelevance = {
      playerHood: this.navMap.hood,
      playerFaction: null,
      knownCharacterIds: world.characters
        .filter((c) => {
          const rel = c.relationships?.player;
          return Boolean(rel && (rel.trust > 0 || rel.affection > 0 || rel.respect > 0));
        })
        .map((c) => c.id),
      setMemberIds: options.setMemberIds ? [...options.setMemberIds] : this.lastPlayerRelevance.setMemberIds,
    };

    // Refresh territorial & political state directly from Codex's authoritative GangWorldView
    // so FactionPoliticsEngine never diverges into a competing source of truth.
    const territoryData = extractHoodHeroTerritoryData(world);
    this.factionPolitics.syncFromAuthoritative(
      extractAuthoritativePoliticsFromGangWorld(world),
      world.time.day,
    );
    this.factionPolitics.evaluateDailyDrift(world.time.day);
    this.lastTerritoryData = {
      factions: territoryData.factions,
      territories: territoryData.territories,
      activeWarPairs: this.factionPolitics.getActiveWarPairs(),
    };
    this.territorial = this.buildTerritorialEvaluator();

    this.relationships.syncFromGangWorld(world);
    this.applyAuthoritativeClock(world.time);

    const hydrated = hydratePopulationFromGangWorld(world, this.navMap, {
      setMemberIds: options.setMemberIds,
    });

    // Replace status records for the active hood (preserving canonical identities & histories).
    this.statusRecords.clear();
    for (const rec of hydrated.statusRecords) {
      this.statusRecords.set(rec.id, rec);
    }

    // Update profile metadata without discarding existing NPC positions or routines.
    const existingById = new Map(this.npcs.map((n) => [n.id, n]));
    const nextNpcs: SimNpcState[] = [];
    const seen = new Set<string>();

    for (const profile of hydrated.profiles) {
      if (seen.has(profile.id)) continue;
      seen.add(profile.id);

      const prevProfile = this.profiles.get(profile.id);
      this.profiles.set(profile.id, {
        ...profile,
        // Preserve custom clip-matched speeds if the host configured them on the profile.
        walkSpeed: prevProfile?.walkSpeed ?? profile.walkSpeed,
        runSpeed: prevProfile?.runSpeed ?? profile.runSpeed,
      });

      const status = this.statusRecords.get(profile.id);
      if (status && !status.canRunPublicRoutine) {
        if (existingById.has(profile.id)) {
          this.conversationTargets.delete(profile.id);
          this.combatTargets.delete(profile.id);
          this.groupSessions.removeParticipant(
            profile.id,
            (id, ev, detail) => this.logDecision(id, ev, detail),
            status.worldStatus,
          );
          const agency = this.agencyStates.get(profile.id);
          if (agency) agency.activeAgenda = null;
          this.logDecision(
            profile.id,
            "status_suspended",
            `Suspended public routine (${status.worldStatus})`,
          );
        }
        continue;
      }

      const existing = existingById.get(profile.id);
      if (existing) {
        existing.displayName = profile.displayName;
        existing.affiliation = profile.affiliation;
        existing.homeZone = profile.homeZone;
        existing.homeNodeId = profile.homeNodeId;
        existing.homeDestinationId = profile.homeDestinationId;
        nextNpcs.push(existing);
      } else {
        const spawned = this.spawnNpcFromProfile(this.profiles.get(profile.id)!);
        nextNpcs.push(spawned);
        this.logDecision(
          profile.id,
          "status_admitted",
          `Entered public simulation (${status?.worldStatus ?? "active"})`,
        );
      }
    }

    this.npcs = nextNpcs;
    this.refreshBehavioralProfiles(world);
    this.consumeWorldEvents(world);
  }

  /**
   * Returns the active schedule slot for an NPC at `(day, minuteOfDay)`, applying
   * deterministic per-NPC daily variation in campaign mode so NPCs do not depart in lockstep.
   */
  private effectiveSlotForNpc(
    profile: SimNpcProfile,
    day: number,
    minuteOfDay: number,
  ): { slot: SimNpcProfile["schedule"][number]; slotIndex: number; jitter: number; effectiveMinute: number } {
    const jitter =
      this.clockMode === "campaign"
        ? dailyScheduleJitterMinutes(this.rng.seed, day, profile.id, profile.traits.punctuality)
        : 0;
    const effectiveMinute = ((minuteOfDay - jitter) % MINUTES_PER_DAY + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const slot = activeSlotForMinute(profile.schedule, effectiveMinute);
    const slotIndex = Math.max(0, profile.schedule.findIndex((s) => s.id === slot.id));
    return { slot, slotIndex, jitter, effectiveMinute };
  }

  /**
   * Builds a `SimGoal` for a schedule slot:
   * - In `"campaign"` mode, routes through the authoritative `ClassificationRouter`
   *   (`HeroNpcController` vs `OrdinaryNpcController`) while honoring GroupSession
   *   distribution and Territorial Awareness.
   * - In `"standalone"` mode, preserves the lightweight preview schedule + GroupSession behavior.
   */
  private buildGoalForScheduleSlot(
    npc: SimNpcState,
    profile: SimNpcProfile,
    slot: ScheduleSlot,
  ): SimGoal {
    if (this.clockMode === "campaign") {
      // For flexible hangout slots during initial spawn or slot transitions, evaluate agency
      // cleanly; if the NPC picks `group_gathering` or `slot.flexibleHangout` selects a session,
      // GroupSessionManager handles capacity & compatibility.
      const decision = this.evaluateControllerForNpc(npc, profile, slot, true);
      if (decision) {
        return this.agendaToSimGoal(npc, profile, decision);
      }
    }

    if (slot.flexibleHangout && this.groupSessions.anchors.length > 0) {
      const assigned = this.groupSessions.assignOrJoinSession({
        npc,
        profile,
        navIndex: this.navIndex,
        blockedNodes: this.blockedNodes,
        relationships: this.relationships,
        rng: this.rng,
        day: this.clock.engineDay,
        minuteOfDay: this.clock.minuteOfDay,
        canUseAnchor: (n, anchor) => this.canNpcUseHangoutAnchor(n, anchor),
        evaluateCompatibility: (n, session, anchor) =>
          this.evaluateNpcSessionCompatibility(n, session, anchor),
        log: (id, ev, detail) => this.logDecision(id, ev, detail),
      });
      if (assigned) {
        return {
          slotId: slot.id,
          targetNodeId: assigned.anchor.nodeId,
          destinationId: assigned.anchor.destinationId,
          destinationLabel: assigned.anchor.label,
          activity: slot.activity,
          reason:
            assigned.participant.style === "passing_through"
              ? `Passing through ${assigned.anchor.label}`
              : assigned.participant.style === "visiting"
                ? `Stopping by ${assigned.anchor.label}`
                : `Posted up at ${assigned.anchor.label}`,
          priority: BEHAVIOR_PRIORITY.schedule,
          remainingSec: null,
          groupSessionId: assigned.session.id,
          movementPurpose: "routine_movement",
        };
      }
    }

    // Leaving any prior GroupSession when transitioning to a non-hangout routine.
    if (npc.groupSessionId) {
      const prev = this.groupSessions.removeParticipant(
        npc.id,
        (id, ev, detail) => this.logDecision(id, ev, detail),
        "schedule_change",
      );
      if (prev) npc.lastHangoutNodeId = prev.anchorNodeId;
      npc.groupSessionId = null;
    }

    return {
      slotId: slot.id,
      targetNodeId: slot.targetNodeId,
      destinationId: slot.destinationId,
      destinationLabel: slot.destinationLabel,
      activity: slot.activity,
      reason: slot.reason,
      priority: BEHAVIOR_PRIORITY.schedule,
      remainingSec: null,
      groupSessionId: null,
      movementPurpose:
        slot.activity === "work_shift" || slot.activity === "home_rest"
          ? "personal_obligation"
          : "routine_movement",
    };
  }

  private canNpcUseHangoutAnchor(npc: SimNpcState, anchor: HangoutAnchor): boolean {
    const profile = this.profiles.get(npc.id);
    if (!profile) return false;
    const bp = this.behavioralProfiles.get(npc.id) ?? projectBehavioralProfile(profile);
    const entry = this.anchorCatalogByNodeId.get(anchor.nodeId);
    const node = this.navIndex.nodeById.get(anchor.nodeId);
    if (!node) return false;
    if (!this.territorial.isNodeDestinationEligible(bp, node, "routine_movement").allowed) {
      return false;
    }
    if (!entry) return true;
    const ctx = this.buildEvaluationContext(npc, profile);
    return isAnchorContextEligible(bp, entry, ctx);
  }

  private evaluateNpcSessionCompatibility(
    npc: SimNpcState,
    session: GroupSession,
    anchor: HangoutAnchor,
  ): { eligible: boolean; scoreDelta: number; reason?: string } {
    const profile = this.profiles.get(npc.id);
    if (!profile) return { eligible: true, scoreDelta: 0 };
    const ctx = this.buildEvaluationContext(npc, profile);
    const controller = this.router.controllerFor(ctx.profile);
    const entry = this.anchorCatalogByNodeId.get(anchor.nodeId);
    return controller.evaluateGroupCompatibility(ctx, session, entry);
  }

  /**
   * Applies authoritative World Clock V3 (`day`, `minuteOfDay`) in campaign mode.
   * For ordinary foreground ticks, updates the clock smoothly.
   * For time jumps (work shifts, overnight skips, dawn transitions), processes elapsed
   * scheduled activities and route progression so NPCs who completed journeys are already
   * settled at their destination and mid-journey NPCs resume along their route.
   */
  applyAuthoritativeClock(clock: AuthoritativeClockInput): void {
    const prevDay = this.clock.engineDay;
    const prevMin = this.clock.minuteOfDay;
    const nextMin = ((clock.minuteOfDay % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;

    const prevTotal = campaignTotalMinutes(prevDay, prevMin);
    const nextTotal = campaignTotalMinutes(clock.day, nextMin);
    const elapsedWorldMinutes = nextTotal - prevTotal;
    const dayChanged = clock.day !== prevDay;

    this.clock.engineDay = clock.day;
    this.clock.minuteOfDay = nextMin;
    this.clock.dayWrapPending = false;

    if (dayChanged || elapsedWorldMinutes > TIME_JUMP_THRESHOLD_MIN) {
      this.advanceAcrossTimeSkip(
        prevDay,
        prevMin,
        clock.day,
        nextMin,
        Math.max(0, elapsedWorldMinutes),
        dayChanged ? "dawn_transition" : "time_jump",
      );
    }
  }

  /**
   * Processes elapsed scheduled routines and physical route progress across an authoritative
   * time jump (e.g. 4-hour work shift, overnight skip, dawn transition) without triggering
   * synchronized mass rerouting or duplicating gameplay settlement.
   */
  private advanceAcrossTimeSkip(
    prevDay: number,
    prevMin: number,
    nextDay: number,
    nextMin: number,
    elapsedWorldMinutes: number,
    reason: "dawn_transition" | "time_jump",
  ): void {
    const elapsedRealSec = worldMinutesToRealSec(prevMin, elapsedWorldMinutes);

    // 1. Decay time-bounded disturbances and regional tension across the skipped interval.
    for (let i = this.disturbances.length - 1; i >= 0; i--) {
      this.disturbances[i]!.remainingSec -= elapsedRealSec;
      if (this.disturbances[i]!.remainingSec <= 0) {
        const ended = this.disturbances.splice(i, 1)[0]!;
        this.logDecision("world", "disturbance_cleared", ended.label);
      }
    }
    this.decayRegionalTension(elapsedWorldMinutes);

    const settledDuringSkip: SimNpcState[] = [];

    // 2. Progress each NPC through elapsed activities, interrupts, and journeys.
    for (const npc of this.npcs) {
      const profile = this.profiles.get(npc.id);
      if (!profile) continue;

      npc.socialCooldownSec = Math.max(0, npc.socialCooldownSec - elapsedRealSec);
      npc.yieldTimerSec = Math.max(0, npc.yieldTimerSec - elapsedRealSec);

      const agency = this.agencyStates.get(npc.id);
      if (agency) {
        if (nextDay !== prevDay) {
          const bp = this.behavioralProfiles.get(npc.id);
          agency.dailyDisposition = computeDailyDisposition(
            this.rng.seed,
            nextDay,
            npc.id,
            bp?.stress ?? profile.stress ?? 10,
            bp?.police ?? profile.police ?? 0,
          );
          agency.socialFatigue = Math.max(0, agency.socialFatigue * 0.25);
          agency.adjustments = [];
        } else {
          const fatigueDecay = Math.min(1, elapsedWorldMinutes / 180) * 0.4;
          agency.socialFatigue = Math.max(0, agency.socialFatigue - fatigueDecay);
        }
      }

      const { slot: currentSlot, slotIndex, effectiveMinute } = this.effectiveSlotForNpc(
        profile,
        nextDay,
        nextMin,
      );

      // 2a. Preserve active player conversation or combat interrupt; update its resume target cleanly.
      if (npc.goal.activity === "player_talk" || npc.goal.activity === "combat_engage") {
        npc.interruptedGoal = {
          slotId: currentSlot.id,
          targetNodeId: currentSlot.targetNodeId,
          destinationId: currentSlot.destinationId,
          destinationLabel: currentSlot.destinationLabel,
          activity: currentSlot.activity,
          reason: currentSlot.reason,
          priority: BEHAVIOR_PRIORITY.schedule,
          remainingSec: null,
        };
        npc.prevX = npc.x;
        npc.prevZ = npc.z;
        npc.prevFacing = npc.facing;
        continue;
      }

      // 2b. Decay timed interrupts (disturbance, social chat, yield, recovery).
      if (npc.goal.priority > BEHAVIOR_PRIORITY.schedule && npc.goal.remainingSec !== null) {
        npc.goal.remainingSec -= elapsedRealSec;
        if (npc.goal.remainingSec > 0) {
          npc.prevX = npc.x;
          npc.prevZ = npc.z;
          npc.prevFacing = npc.facing;
          continue;
        }
        // Interrupt finished during the skipped time; clear and continue routine progression.
        npc.interruptedGoal = null;
      }

      // 2c. Same schedule slot & within the same day: advance along existing path if still walking.
      if (
        currentSlot.id === npc.goal.slotId &&
        prevDay === nextDay &&
        elapsedWorldMinutes < 720
      ) {
        if (npc.pathIndex < npc.path.length) {
          const settled = this.advanceNpcAlongPath(npc, profile, profile.walkSpeed * elapsedRealSec);
          if (settled) settledDuringSkip.push(npc);
        } else {
          npc.prevX = npc.x;
          npc.prevZ = npc.z;
          npc.prevFacing = npc.facing;
        }
        continue;
      }

      const freshGoal = this.buildGoalForScheduleSlot(npc, profile, currentSlot);

      // Held at one place by the same authored obligation before and after the skip: they never left,
      // whatever their ordinary schedule says about the slot in between.
      if (
        freshGoal.priority === BEHAVIOR_PRIORITY.narrativeObligation &&
        npc.goal.priority === BEHAVIOR_PRIORITY.narrativeObligation &&
        freshGoal.authorizationRef === npc.goal.authorizationRef &&
        freshGoal.targetNodeId === npc.goal.targetNodeId &&
        npc.pathIndex >= npc.path.length
      ) {
        npc.goal = freshGoal;
        npc.prevX = npc.x;
        npc.prevZ = npc.z;
        npc.prevFacing = npc.facing;
        continue;
      }

      // 2d. Schedule slot changed or day wrapped: determine elapsed time inside the current slot
      //     and where the NPC departed from when this slot began.
      const minutesIntoCurrentSlot =
        ((effectiveMinute - currentSlot.startMinute) % MINUTES_PER_DAY + MINUTES_PER_DAY) %
        MINUTES_PER_DAY;
      const effectiveIntoSlot = Math.min(elapsedWorldMinutes, minutesIntoCurrentSlot);
      const minutesBeforeCurrentSlot = Math.max(0, elapsedWorldMinutes - effectiveIntoSlot);

      const prevSlot =
        profile.schedule[
          (slotIndex - 1 + profile.schedule.length) % profile.schedule.length
        ]!;

      let originNodeId: string;
      let travelRealSec: number;

      if (minutesBeforeCurrentSlot >= 20 || elapsedWorldMinutes >= 60) {
        // Sufficient time elapsed before the current slot began for the NPC to have completed
        // their prior routine and departed from the prior slot's anchor when this slot started.
        originNodeId = this.navIndex.nodeById.has(prevSlot.targetNodeId)
          ? prevSlot.targetNodeId
          : profile.homeNodeId;
        travelRealSec = worldMinutesToRealSec(currentSlot.startMinute, effectiveIntoSlot);
      } else {
        // Short skip across a single slot boundary: depart from current physical position.
        const nearest =
          findNearestNavNode(this.navMap, npc.x, npc.z, this.blockedNodes) ??
          this.navIndex.nodeById.get(npc.currentNodeId);
        originNodeId = nearest?.id ?? npc.currentNodeId;
        travelRealSec = elapsedRealSec;
      }

      const bp = this.behavioralProfiles.get(npc.id);
      const routePred = bp
        ? this.territorial.createRouteCostPredicate(
            bp,
            freshGoal.movementPurpose ?? "routine_movement",
            freshGoal.authorizationRef,
          )
        : undefined;
      const route = findNavPath(
        this.navIndex,
        originNodeId,
        freshGoal.targetNodeId,
        this.blockedNodes,
        routePred,
      );

      if (!route) {
        // Destination blocked or territorially disallowed: assign normal recovery routing from current position.
        this.assignGoalWithRouting(npc, profile, freshGoal, reason);
        npc.prevX = npc.x;
        npc.prevZ = npc.z;
        npc.prevFacing = npc.facing;
        continue;
      }

      npc.goal = freshGoal;
      npc.interruptedGoal = null;
      npc.blockedTicks = 0;
      npc.path = route;

      // Place at origin node if the NPC transitioned from a completed prior slot.
      const originNode = this.navIndex.nodeById.get(originNodeId);
      if (originNode && originNodeId !== npc.currentNodeId) {
        const resolved = resolveWorldCollision(
          originNode.x,
          originNode.z,
          this.navMap,
          NPC_COLLISION_RADIUS,
        );
        npc.x = resolved.x;
        npc.z = resolved.z;
        npc.currentNodeId = originNode.id;
      }

      npc.pathIndex = route.length > 1 ? 1 : route.length;
      const settled = this.advanceNpcAlongPath(npc, profile, profile.walkSpeed * travelRealSec);
      if (settled) settledDuringSkip.push(npc);
    }

    // 3. Final pass: settle co-located NPCs into deterministic non-overlapping slots
    //    with synced prev poses so the first rendered frame after a time skip has zero snaps.
    for (const npc of settledDuringSkip) {
      if (npc.groupSessionId) {
        this.groupSessions.markArrived(npc.id, npc.groupSessionId);
      }
      const targetNode = this.navIndex.nodeById.get(npc.goal.targetNodeId);
      if (!targetNode) continue;
      const slotPos = this.settleSlot(npc, targetNode);
      npc.x = slotPos.x;
      npc.z = slotPos.z;
      npc.prevX = slotPos.x;
      npc.prevZ = slotPos.z;
      if (targetNode.facing !== undefined) {
        npc.facing = targetNode.facing;
        npc.prevFacing = targetNode.facing;
      }
    }

    this.logDecision(
      "system",
      reason,
      `Progressed elapsed routines (${elapsedWorldMinutes.toFixed(1)}m) to D${this.clock.engineDay} ${formatSimClock(this.clock.minuteOfDay)}`,
    );
  }

  private decayRegionalTension(elapsedWorldMinutes: number): void {
    if (elapsedWorldMinutes <= 0) return;
    const decay = (elapsedWorldMinutes / 60) * 0.12;
    for (const zone of Object.keys(this.regionalTensionByZone) as ZoneId[]) {
      const cur = this.regionalTensionByZone[zone] ?? 0;
      const next = Math.max(0, Number((cur - decay).toFixed(3)));
      if (next <= 0.001) {
        delete this.regionalTensionByZone[zone];
      } else {
        this.regionalTensionByZone[zone] = next;
      }
    }
  }

  /**
   * Advances an NPC deterministically along `npc.path` by `distanceBudget` metres during
   * a time skip. Returns `true` if the NPC reached their destination, `false` if mid-journey.
   */
  private advanceNpcAlongPath(
    npc: SimNpcState,
    profile: SimNpcProfile,
    distanceBudget: number,
  ): boolean {
    let remaining = Math.max(0, distanceBudget);

    while (remaining > 1e-4 && npc.pathIndex < npc.path.length) {
      const wp = this.navIndex.nodeById.get(npc.path[npc.pathIndex]!);
      if (!wp) {
        npc.pathIndex++;
        continue;
      }
      const dx = wp.x - npc.x;
      const dz = wp.z - npc.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= ARRIVAL_EPSILON || dist <= remaining) {
        const resolved = resolveWorldCollision(wp.x, wp.z, this.navMap, NPC_COLLISION_RADIUS);
        npc.x = resolved.x;
        npc.z = resolved.z;
        npc.currentNodeId = wp.id;
        npc.pathIndex++;
        remaining = Math.max(0, remaining - dist);
        if (dist > 1e-4) {
          npc.facing = Math.atan2(dx, dz);
        }
      } else {
        const stepX = npc.x + (dx / dist) * remaining;
        const stepZ = npc.z + (dz / dist) * remaining;
        const resolved = resolveWorldCollision(stepX, stepZ, this.navMap, NPC_COLLISION_RADIUS);
        npc.x = resolved.x;
        npc.z = resolved.z;
        npc.facing = Math.atan2(dx, dz);
        remaining = 0;
      }
    }

    if (npc.pathIndex >= npc.path.length) {
      const destNode = this.navIndex.nodeById.get(npc.goal.targetNodeId);
      npc.currentNodeId = destNode?.id ?? npc.currentNodeId;
      npc.atDestinationId = destNode?.homeId ?? destNode?.locationId ?? npc.goal.destinationId;
      npc.speed = 0;
      npc.locomotion =
        npc.goal.activity === "work_shift" ||
        npc.goal.activity === "shop_errand" ||
        npc.goal.activity === "visit_neighbor"
          ? "interact"
          : "idle";
      if (destNode?.facing !== undefined) {
        npc.facing = destNode.facing;
      }
      npc.prevX = npc.x;
      npc.prevZ = npc.z;
      npc.prevFacing = npc.facing;
      return true;
    }

    // Mid-journey: keep path active from current interpolated position so NPC walks smoothly onward.
    npc.atDestinationId = null;
    npc.speed = profile.walkSpeed;
    npc.locomotion = "walk";
    npc.prevX = npc.x;
    npc.prevZ = npc.z;
    npc.prevFacing = npc.facing;
    return false;
  }

  private consumeWorldEvents(world: Pick<GangWorldView, "worldEvents" | "eventCursor" | "time">): void {
    const consumed = this.worldEventTracker.consume(world, this.navMap, this.navMap.hood);
    for (const d of consumed.disturbances) {
      this.triggerDisturbance(d);
    }
    for (const reaction of consumed.reactions) {
      const zone = reaction.zone ?? this.navMap.hood;
      const bump =
        reaction.kind === "violence" || reaction.kind === "death"
          ? 0.45
          : reaction.kind === "crime" || reaction.kind === "arrest" || reaction.kind === "territory-change"
            ? 0.3
            : reaction.kind === "disturbance"
              ? 0.22
              : 0.08;
      const prev = this.regionalTensionByZone[zone] ?? 0;
      this.regionalTensionByZone[zone] = Number(Math.min(1, prev + bump).toFixed(3));
    }

    if (world.worldEvents.length > 0) {
      this.informationPropagation.ingestGangWorldEvents(
        world,
        this.behavioralProfiles,
        this.lastPlayerRelevance,
      );
    }
  }

  /**
   * Pauses a moving or stationary NPC for a player conversation, turning them toward the player
   * and preserving their interrupted routine for clean resumption.
   */
  beginPlayerConversation(npcId: string, playerPos: { x: number; z: number }): boolean {
    const npc = this.npcs.find((n) => n.id === npcId);
    if (!npc) return false;
    if (npc.goal.priority > BEHAVIOR_PRIORITY.playerConversation) return false;

    this.conversationTargets.set(npcId, { x: playerPos.x, z: playerPos.z });
    const dx = playerPos.x - npc.x;
    const dz = playerPos.z - npc.z;
    if (Math.hypot(dx, dz) > 1e-4) {
      npc.facing = Math.atan2(dx, dz);
    }

    if (npc.goal.activity === "player_talk") {
      return true;
    }

    const talkGoal: SimGoal = {
      slotId: `player_talk:${npc.id}:${this.clock.tickCount}`,
      targetNodeId: npc.currentNodeId,
      destinationId: npc.atDestinationId ?? npc.currentNodeId,
      destinationLabel: "Talking with player",
      activity: "player_talk",
      reason: "Paused to talk with the player",
      priority: BEHAVIOR_PRIORITY.playerConversation,
      remainingSec: null,
    };
    this.interruptNpc(npc, talkGoal);
    npc.speed = 0;
    npc.locomotion = "interact";
    this.logDecision(npc.id, "player_conversation_started", "Paused routine to talk with player");
    return true;
  }

  /**
   * Ends an active player conversation, consumes any authoritative host outcome metadata,
   * and resumes or replans the NPC's interrupted routine.
   */
  endPlayerConversation(npcId: string, outcome?: ConversationOutcomeInput): void {
    this.conversationTargets.delete(npcId);
    const npc = this.npcs.find((n) => n.id === npcId);
    if (!npc) return;

    if (outcome?.relationshipChanged) {
      this.relationships.invalidate();
    }
    if (outcome?.summary) {
      this.logDecision(npc.id, "player_conversation_outcome", outcome.summary);
    }

    if (npc.goal.activity === "player_talk") {
      const profile = this.profiles.get(npc.id);
      if (profile) {
        this.resumeOrReplan(npc, profile);
      }
    }
  }

  /**
   * Places an NPC under active combat hold (priority above disturbances and recovery)
   * so tactical combat movement and facing are driven cleanly until the encounter closes.
   */
  enterCombat(
    npcId: string,
    opts: { moveTo?: { x: number; z: number }; facePos?: { x: number; z: number }; run?: boolean } = {},
  ): boolean {
    const npc = this.npcs.find((n) => n.id === npcId);
    if (!npc) return false;
    this.conversationTargets.delete(npcId);
    this.combatTargets.set(npcId, { ...opts });
    if (opts.facePos) {
      const dx = opts.facePos.x - npc.x;
      const dz = opts.facePos.z - npc.z;
      if (Math.hypot(dx, dz) > 1e-4) npc.facing = Math.atan2(dx, dz);
    }
    if (npc.goal.activity === "combat_engage") return true;

    const combatGoal: SimGoal = {
      slotId: `combat:${npc.id}:${this.clock.tickCount}`,
      targetNodeId: npc.currentNodeId,
      destinationId: npc.atDestinationId ?? npc.currentNodeId,
      destinationLabel: "In combat",
      activity: "combat_engage",
      reason: "Engaged in an authorized combat encounter",
      priority: BEHAVIOR_PRIORITY.combat,
      remainingSec: null,
    };
    this.interruptNpc(npc, combatGoal);
    npc.speed = 0;
    npc.locomotion = "idle";
    this.logDecision(npc.id, "combat_started", "Entered active combat hold");
    return true;
  }

  /** Updates tactical destination and facing for an NPC already in combat hold. */
  updateCombatTactics(
    npcId: string,
    opts: { moveTo?: { x: number; z: number }; facePos?: { x: number; z: number }; run?: boolean; /** Share of their own speed they can manage: less when they are hurt. */ pace?: number },
  ): void {
    const npc = this.npcs.find((n) => n.id === npcId);
    if (!npc || npc.goal.activity !== "combat_engage") return;
    this.combatTargets.set(npcId, { ...opts });
  }

  /** Releases an NPC from active combat hold and resumes or replans their routine. */
  leaveCombat(npcId: string): void {
    this.combatTargets.delete(npcId);
    const npc = this.npcs.find((n) => n.id === npcId);
    if (!npc) return;
    if (npc.goal.activity === "combat_engage") {
      const profile = this.profiles.get(npc.id);
      if (profile) {
        this.resumeOrReplan(npc, profile);
      }
      this.logDecision(npc.id, "combat_ended", "Released from combat hold");
    }
  }

  /** Releases every NPC currently held in combat (e.g. on encounter close or reload). */
  leaveAllCombat(): void {
    for (const id of [...this.combatTargets.keys()]) {
      this.leaveCombat(id);
    }
    for (const npc of this.npcs) {
      if (npc.goal.activity === "combat_engage") {
        this.leaveCombat(npc.id);
      }
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  isPaused(): boolean {
    return this.paused;
  }

  setSpeedMultiplier(multiplier: number): void {
    // Independent time-speed levers apply only to standalone developer previews.
    if (this.clockMode === "campaign") {
      this.speedMultiplier = 1;
      return;
    }
    this.speedMultiplier = Math.max(0.25, Math.min(120, multiplier));
  }

  getSpeedMultiplier(): number {
    return this.speedMultiplier;
  }

  /**
   * Switches between high-frequency active view (20 Hz) and low-frequency off-view
   * background simulation (1 Hz). Never resets NPC positions or routines.
   */
  setCameraInArea(inArea: boolean): void {
    if (this.cameraInArea === inArea) return;
    this.cameraInArea = inArea;
    this.accumulator = 0;
    this.perf.mode = inArea ? "active-20hz" : "offview-1hz";
    for (const npc of this.npcs) {
      npc.inView = inArea;
      // Sync previous pose on view return to prevent interpolation snap artifacts.
      if (inArea) {
        npc.prevX = npc.x;
        npc.prevZ = npc.z;
        npc.prevFacing = npc.facing;
      }
    }
    this.logDecision(
      "system",
      inArea ? "camera_returned" : "camera_left",
      inArea
        ? "Returned to Lil Bit Lane (resumed 20 Hz active sim)"
        : "Left Lil Bit Lane (switched to 1 Hz persistent off-view sim)",
    );
  }

  isCameraInArea(): boolean {
    return this.cameraInArea;
  }

  setPlayerContext(ctx: PlayerContextInput | null): void {
    this.playerContext = ctx;
  }

  blockNode(nodeId: string, blocked: boolean): void {
    if (blocked) {
      this.blockedNodes.add(nodeId);
    } else {
      this.blockedNodes.delete(nodeId);
      this.blockedRouteRetries.clear();
      for (const npc of this.npcs) {
        if (npc.goal.activity === "recover_route" && npc.goal.remainingSec !== null) {
          npc.goal.remainingSec = Math.min(npc.goal.remainingSec, 1.0);
        }
      }
    }
  }

  getBlockedNodes(): string[] {
    return Array.from(this.blockedNodes).sort();
  }

  triggerDisturbance(event: Omit<DisturbanceEvent, "id"> & { id?: string }): DisturbanceEvent {
    const id = event.id ?? `dist-${this.clock.tickCount}-${this.disturbances.length + 1}`;
    const created: DisturbanceEvent = {
      id,
      kind: event.kind,
      x: event.x,
      z: event.z,
      radius: event.radius,
      remainingSec: event.remainingSec,
      label: event.label,
    };
    this.disturbances.push(created);
    this.blockDanger.recordIncident(
      created.x,
      created.z,
      created.kind === "commotion" ? "high" : "medium",
      created.label,
    );
    this.logDecision("world", "disturbance_started", `${created.label} (${created.kind})`);
    return created;
  }

  /**
   * Campaign-mode update entry point: consumes the authoritative World Clock V3 snapshot
   * (`worldTime(state)`) for schedules and advances physical movement using real frame delta.
   */
  updateWithClock(realDeltaSec: number, clock: AuthoritativeClockInput): number {
    this.clockMode = "campaign";
    this.speedMultiplier = 1;
    this.applyAuthoritativeClock(clock);
    return this.update(realDeltaSec);
  }

  /**
   * Advances the simulation from a real frame delta (seconds) using a fixed-step
   * accumulator (20 Hz active, 1 Hz off-view). Returns interpolation alpha in [0, 1].
   */
  update(realDeltaSec: number): number {
    if (this.paused) return this.getInterpolationAlpha();
    const clampedReal = Math.max(0, Math.min(0.25, realDeltaSec));
    const simDelta = clampedReal * (this.clockMode === "campaign" ? 1 : this.speedMultiplier);
    const stepDt = this.cameraInArea ? ACTIVE_DT : OFFVIEW_DT;

    this.accumulator += simDelta;
    // Cap catch-up steps per render frame to protect mobile frame budget.
    const maxSteps = this.cameraInArea ? 12 : 4;
    let steps = 0;
    while (this.accumulator >= stepDt && steps < maxSteps) {
      this.stepFixed(stepDt);
      this.accumulator -= stepDt;
      steps++;
    }
    if (steps === maxSteps && this.accumulator > stepDt) {
      this.accumulator = this.accumulator % stepDt;
    }
    return this.getInterpolationAlpha();
  }

  getInterpolationAlpha(): number {
    const stepDt = this.cameraInArea ? ACTIVE_DT : OFFVIEW_DT;
    return Math.max(0, Math.min(1, this.accumulator / stepDt));
  }

  /** Executes exactly one deterministic fixed simulation step of `dt` seconds. */
  stepFixed(dt: number): void {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;

    // 1. Advance time-of-day ONLY in standalone preview mode.
    //    In campaign mode, World Clock V3 (`worldTime(state)`) is the sole clock authority.
    this.clock.tickCount += 1;
    if (this.clockMode === "standalone") {
      const nextMin = this.clock.minuteOfDay + dt * this.simMinutesPerSecond;
      if (nextMin >= 1440) {
        this.clock.minuteOfDay = nextMin % 1440;
        this.clock.dayWrapPending = true;
      } else {
        this.clock.minuteOfDay = nextMin;
      }
    } else {
      this.clock.dayWrapPending = false;
    }

    // 2. Decay disturbances, live street fight focus, & local block danger spikes.
    this.blockDanger.advanceClock(dt);
    if (this.activeStreetFightTtl > 0) {
      this.activeStreetFightTtl = Math.max(0, this.activeStreetFightTtl - dt);
      if (this.activeStreetFightTtl <= 0) {
        this.activeStreetFight = null;
      }
    }
    for (let i = this.disturbances.length - 1; i >= 0; i--) {
      this.disturbances[i]!.remainingSec -= dt;
      if (this.disturbances[i]!.remainingSec <= 0) {
        const ended = this.disturbances.splice(i, 1)[0]!;
        this.logDecision("world", "disturbance_cleared", ended.label);
      }
    }

    // 3. Snapshot previous poses & decay per-NPC cooldowns.
    for (const npc of this.npcs) {
      npc.prevX = npc.x;
      npc.prevZ = npc.z;
      npc.prevFacing = npc.facing;
      npc.inView = this.cameraInArea;
      if (npc.socialCooldownSec > 0) {
        npc.socialCooldownSec = Math.max(0, npc.socialCooldownSec - dt);
      }
      if (npc.yieldTimerSec > 0) {
        npc.yieldTimerSec = Math.max(0, npc.yieldTimerSec - dt);
      }
    }

    // 4. Evaluate disturbances, schedules, and goal completions.
    for (const npc of this.npcs) {
      this.evaluateNpcIntent(npc, dt);
    }

    // 4b. Coarse-cadence GroupSession lifecycle evaluation (every 2s, never per-frame).
    this.sessionTickAccumSec += dt;
    if (this.sessionTickAccumSec >= 2.0) {
      this.sessionTickAccumSec = 0;
      this.tickGroupSessions();
    }

    // 4c. Staggered coarse-cadence agency evaluation in campaign mode (at most 3 NPCs/sec,
    //     never running expensive agenda scoring on every 20 Hz movement tick).
    this.agencyTickAccumSec += dt;
    if (this.agencyTickAccumSec >= 1.0) {
      const elapsedSec = this.agencyTickAccumSec;
      this.agencyTickAccumSec = 0;
      this.decayRegionalTension(elapsedSec / 60);
      if (this.clockMode === "campaign" && this.npcs.length > 0) {
        this.tickAgencyRoundRobin(elapsedSec);
      }
    }

    // 4d. Coarse-cadence rumor propagation (once per 30 sim seconds, zero 20 Hz overhead).
    this.infoTickAccumSec += dt;
    if (this.infoTickAccumSec >= 30.0) {
      this.infoTickAccumSec = 0;
      if (this.informationPropagation.getRumors().length > 0 && this.npcs.length > 0) {
        this.propagateInformationNow();
      }
    }

    // 5. Active-view pairwise interactions (brief social chats; passing is handled by lateral steering).
    if (this.cameraInArea) {
      this.evaluatePairwiseInteractions();
    }

    // 6. Populate shared body list once per tick and advance locomotion with full steering & collision.
    this.streetBodiesScratch.length = 0;
    if (this.playerContext) {
      this.streetBodiesScratch.push({
        id: "__player__",
        x: this.playerContext.x,
        z: this.playerContext.z,
        vx: 0,
        vz: 0,
        radius: 0.35,
      });
    }
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i]!;
      if (n.isIndoors) continue;
      this.streetBodiesScratch.push({
        id: n.id,
        x: n.x,
        z: n.z,
        vx: Math.sin(n.facing) * n.speed,
        vz: Math.cos(n.facing) * n.speed,
        radius: 0.34,
        heading: n.facing,
      });
    }
    if (this.streetCrowd) {
      const unnamed = this.streetCrowd.getStreetPeople();
      for (let i = 0; i < unnamed.length; i++) {
        const u = unnamed[i]!;
        this.streetBodiesScratch.push({
          id: u.id,
          x: u.x,
          z: u.z,
          vx: Math.sin(u.heading) * u.speed,
          vz: Math.cos(u.heading) * u.speed,
          radius: 0.32,
        });
      }
    }

    for (const npc of this.npcs) {
      this.stepNpcMovement(npc, dt);
    }

    if (typeof performance !== "undefined") {
      const elapsed = performance.now() - t0;
      this.perf.lastStepMs = elapsed;
      this.perf.sampleCount += 1;
      this.perf.maxStepMs = Math.max(this.perf.maxStepMs, elapsed);
      const alpha = Math.min(1, 1 / Math.min(this.perf.sampleCount, 60));
      this.perf.avgStepMs = this.perf.avgStepMs * (1 - alpha) + elapsed * alpha;
    }
  }

  private tickAgencyRoundRobin(elapsedSec: number): void {
    // Update social fatigue gently across all NPCs in O(N) arithmetic.
    for (const npc of this.npcs) {
      const st = this.agencyStates.get(npc.id);
      if (!st) continue;
      const inSocial =
        npc.groupSessionId !== null && npc.groupSessionId !== undefined
          ? true
          : npc.goal.activity === "social_chat" || npc.goal.activity === "visit_neighbor";
      if (inSocial) {
        st.socialFatigue = Number(Math.min(1, st.socialFatigue + elapsedSec * 0.0045).toFixed(4));
      } else if (npc.goal.activity === "home_rest") {
        st.socialFatigue = Number(Math.max(0, st.socialFatigue - elapsedSec * 0.012).toFixed(4));
      } else {
        st.socialFatigue = Number(Math.max(0, st.socialFatigue - elapsedSec * 0.002).toFixed(4));
      }
    }

    // Evaluate at most 3 NPCs per 1-second coarse slice to protect mobile CPU budget.
    const batchSize = Math.min(3, this.npcs.length);
    for (let k = 0; k < batchSize; k++) {
      const idx = this.agencyCursor % this.npcs.length;
      this.agencyCursor = (this.agencyCursor + 1) % this.npcs.length;
      const npc = this.npcs[idx]!;
      if (npc.goal.priority > BEHAVIOR_PRIORITY.narrativeObligation) continue;
      if (npc.goal.activity === "player_talk" || npc.goal.activity === "react_disturbance") continue;

      const profile = this.profiles.get(npc.id);
      if (!profile) continue;

      const decision = this.evaluateControllerForNpc(npc, profile);
      if (decision && decision.switched) {
        const nextGoal = this.agendaToSimGoal(npc, profile, decision);
        this.assignGoalWithRouting(npc, profile, nextGoal, "agency_decision");
        if (decision.logDetail) {
          this.logDecision(npc.id, "agency_decision", decision.logDetail);
        }
      }
    }
  }

  private tickGroupSessions(): void {
    const actions = this.groupSessions.evaluateLifecycle({
      npcs: this.npcs,
      profiles: this.profiles,
      navIndex: this.navIndex,
      blockedNodes: this.blockedNodes,
      relationships: this.relationships,
      rng: this.rng,
      day: this.clock.engineDay,
      minuteOfDay: this.clock.minuteOfDay,
      remainingSlotMinutes: (_npc, profile) => {
        const { slot, effectiveMinute } = this.effectiveSlotForNpc(
          profile,
          this.clock.engineDay,
          this.clock.minuteOfDay,
        );
        return Math.max(0, slot.endMinute - effectiveMinute);
      },
      isInFlexibleHangoutSlot: (npc, profile) => {
        const agency = this.agencyStates.get(npc.id);
        if (agency?.activeAgenda?.kind === "group_gathering") {
          return true;
        }
        const { slot } = this.effectiveSlotForNpc(
          profile,
          this.clock.engineDay,
          this.clock.minuteOfDay,
        );
        return Boolean(slot.flexibleHangout);
      },
      canUseAnchor: (n, anchor) => this.canNpcUseHangoutAnchor(n, anchor),
      evaluateCompatibility: (n, session, anchor) =>
        this.evaluateNpcSessionCompatibility(n, session, anchor),
      log: (id, ev, detail) => this.logDecision(id, ev, detail),
    });

    for (const action of actions) {
      const npc = this.npcs.find((n) => n.id === action.npcId);
      const profile = npc ? this.profiles.get(npc.id) : undefined;
      if (!npc || !profile) continue;
      if (npc.goal.priority > BEHAVIOR_PRIORITY.obligation) continue;

      const { slot } = this.effectiveSlotForNpc(
        profile,
        this.clock.engineDay,
        this.clock.minuteOfDay,
      );

      if (action.kind === "personal_break") {
        // Depart independently to own bando/home for a personal breather without leaving the schedule slot.
        const agency = this.agencyStates.get(npc.id);
        if (agency) {
          agency.socialFatigue = Math.min(1, agency.socialFatigue + 0.25);
          agency.activeAgenda = null;
        }
        const breakGoal: SimGoal = {
          slotId: slot.id,
          targetNodeId: profile.homeNodeId,
          destinationId: profile.homeDestinationId,
          destinationLabel:
            this.groupSessions.getAnchor(profile.homeNodeId)?.label ?? profile.homeDestinationId,
          activity: "home_rest",
          reason: action.reason,
          priority: BEHAVIOR_PRIORITY.schedule,
          remainingSec: null,
          groupSessionId: null,
          movementPurpose: "personal_obligation",
        };
        this.assignGoalWithRouting(npc, profile, breakGoal, "group_depart");
      } else if (action.targetSession && action.targetAnchor) {
        const moveGoal: SimGoal = {
          slotId: slot.id,
          targetNodeId: action.targetAnchor.nodeId,
          destinationId: action.targetAnchor.destinationId,
          destinationLabel: action.targetAnchor.label,
          activity: slot.activity,
          reason: action.reason,
          priority: BEHAVIOR_PRIORITY.agenda,
          remainingSec: null,
          groupSessionId: action.targetSession.id,
          movementPurpose: "routine_movement",
        };
        this.assignGoalWithRouting(npc, profile, moveGoal, action.kind);
      }
    }
  }

  private evaluateNpcIntent(npc: SimNpcState, dt: number): void {
    const profile = this.profiles.get(npc.id);
    if (!profile) return;

    // 4a. Check environmental disturbances (highest behavioral priority).
    const activeDist = this.findRelevantDisturbance(npc);
    if (activeDist && npc.goal.priority < BEHAVIOR_PRIORITY.disturbance) {
      const distGoal = this.buildDisturbanceGoal(npc, profile, activeDist);
      this.interruptNpc(npc, distGoal);
      this.logDecision(
        npc.id,
        "interrupt_disturbance",
        `Reacted to ${activeDist.label} (${distGoal.reason})`,
      );
      return;
    }

    // 4b. Tick timed goals (social chat, yield wait, disturbance reaction, recovery).
    if (npc.goal.remainingSec !== null) {
      const isTraveling = npc.pathIndex < npc.path.length;
      if (
        !isTraveling ||
        npc.goal.activity === "social_chat" ||
        npc.goal.activity === "react_disturbance" ||
        npc.goal.activity === "yield_wait"
      ) {
        npc.goal.remainingSec -= dt;
      }

      const disturbanceStillNear =
        npc.goal.activity === "react_disturbance" && this.findRelevantDisturbance(npc) !== null;

      if (npc.goal.remainingSec <= 0 && !disturbanceStillNear) {
        this.resumeOrReplan(npc, profile);
        return;
      }
    }

    // 4c. Schedule evaluation (when at schedule/agenda/obligation priority, not mid-interrupt).
    if (npc.goal.priority <= BEHAVIOR_PRIORITY.obligation) {
      const { slot } = this.effectiveSlotForNpc(
        profile,
        this.clock.engineDay,
        this.clock.minuteOfDay,
      );
      if (slot.id !== npc.goal.slotId) {
        const nextGoal = this.buildGoalForScheduleSlot(npc, profile, slot);
        this.assignGoalWithRouting(npc, profile, nextGoal, "schedule_change");
      }
    }
  }

  private findRelevantDisturbance(npc: SimNpcState): DisturbanceEvent | null {
    for (const d of this.disturbances) {
      const dist = Math.hypot(npc.x - d.x, npc.z - d.z);
      if (dist <= d.radius + 5.0) return d;
    }
    if (this.playerContext?.disturbanceActive) {
      const dist = Math.hypot(npc.x - this.playerContext.x, npc.z - this.playerContext.z);
      if (dist <= 9.0) {
        return {
          id: "player-disturbance",
          kind: "commotion",
          x: this.playerContext.x,
          z: this.playerContext.z,
          radius: 7.0,
          remainingSec: 2.0,
          label: "Street commotion near player",
        };
      }
    }
    return null;
  }

  private buildDisturbanceGoal(
    npc: SimNpcState,
    profile: SimNpcProfile,
    dist: DisturbanceEvent,
  ): SimGoal {
    const ctx = this.buildEvaluationContext(npc, profile);
    const controller = this.router.controllerFor(ctx.profile);
    const reaction = controller.evaluateDisturbanceReaction(ctx, dist);
    ctx.agencyState.demeanorCue = reaction.demeanorCue;

    return {
      slotId: `dist:${dist.id}`,
      targetNodeId: reaction.targetNodeId,
      destinationId: reaction.destinationId,
      destinationLabel: reaction.destinationLabel,
      activity: "react_disturbance",
      reason: reaction.reason,
      priority: BEHAVIOR_PRIORITY.disturbance,
      remainingSec: reaction.remainingSec,
      movementPurpose: "forced_or_emergency",
    };
  }

  private pickSafeNodeAwayFrom(
    npc: SimNpcState,
    profile: SimNpcProfile,
    dx: number,
    dz: number,
  ) {
    const home = this.navIndex.nodeById.get(profile.homeNodeId);
    if (
      home &&
      !this.blockedNodes.has(home.id) &&
      Math.hypot(home.x - dx, home.z - dz) > 10 &&
      findNavPath(this.navIndex, npc.currentNodeId, home.id, this.blockedNodes)
    ) {
      return home;
    }

    let best = this.navIndex.nodeById.get(npc.currentNodeId) ?? this.navMap.nodes[0]!;
    let bestScore = -Infinity;
    for (const node of this.navMap.nodes) {
      if (this.blockedNodes.has(node.id)) continue;
      if (resolveHoodHeroNodeZone(node, this.navMap.hood) !== this.navMap.hood) continue;
      const distFromHazard = Math.hypot(node.x - dx, node.z - dz);
      const distFromNpc = Math.hypot(node.x - npc.x, node.z - npc.z);
      if (distFromNpc > 28) continue;
      const score = distFromHazard - distFromNpc * 0.35;
      if (score > bestScore) {
        bestScore = score;
        best = node;
      }
    }
    return best;
  }

  private interruptNpc(npc: SimNpcState, interruptGoal: SimGoal): void {
    // Preserve the underlying routine/agenda/obligation goal if not already interrupted.
    if (
      !npc.interruptedGoal &&
      npc.goal.priority <= BEHAVIOR_PRIORITY.narrativeObligation &&
      npc.goal.priority < interruptGoal.priority
    ) {
      npc.interruptedGoal = { ...npc.goal };
    }
    const profile = this.profiles.get(npc.id)!;
    this.assignGoalWithRouting(npc, profile, interruptGoal, "interrupt");
  }

  private resumeOrReplan(npc: SimNpcState, profile: SimNpcProfile): void {
    const { slot: currentSlot } = this.effectiveSlotForNpc(
      profile,
      this.clock.engineDay,
      this.clock.minuteOfDay,
    );
    const saved = npc.interruptedGoal;
    npc.interruptedGoal = null;

    // Resume interrupted goal if its schedule window is still active; otherwise re-plan.
    if (saved && saved.slotId === currentSlot.id) {
      this.assignGoalWithRouting(npc, profile, saved, "resume_goal");
      this.logDecision(
        npc.id,
        "resume_activity",
        `Resumed ${saved.activity} -> ${saved.destinationLabel}`,
      );
      return;
    }

    const freshGoal = this.buildGoalForScheduleSlot(npc, profile, currentSlot);
    this.assignGoalWithRouting(npc, profile, freshGoal, "replan_schedule");
    this.logDecision(
      npc.id,
      "replan_activity",
      `Switched to ${freshGoal.activity} -> ${freshGoal.destinationLabel}`,
    );
  }

  private assignGoalWithRouting(
    npc: SimNpcState,
    profile: SimNpcProfile,
    goal: SimGoal,
    trigger: string,
  ): void {
    const startNode =
      findNearestNavNode(this.navMap, npc.x, npc.z, this.blockedNodes) ??
      this.navIndex.nodeById.get(npc.currentNodeId);
    const startId = startNode?.id ?? npc.currentNodeId;
    npc.currentNodeId = startId;

    // Stage 4 + Stage 5 PR 2: if a named NPC has poor affinity with a Hero shop owner OR
    // heard/saw trouble or rough loiterers at a shop door, take casual shop errands elsewhere.
    if (
      goal.activity === "shop_errand" &&
      goal.priority < BEHAVIOR_PRIORITY.narrativeObligation
    ) {
      const hero = HERO_BUSINESSES[goal.targetNodeId];
      const badAffinity =
        hero !== undefined &&
        hero.ownerId !== npc.id &&
        this.relationships.getAffinity(npc.id, hero.ownerId) < -25;
      const nowMin = toCampaignMinutes(this.clock.engineDay, this.clock.minuteOfDay);
      const profileForShop = this.profiles.get(npc.id);
      const bpForShop = this.behavioralProfiles.get(npc.id);
      const doorAvoid =
        hero?.ownerId !== npc.id
          ? this.streetWord.shopAvoidanceFor(
              goal.targetNodeId,
              {
                id: npc.id,
                isNamed: true,
                kind: "named",
                affiliation: profileForShop?.affiliation ?? null,
                boldness: bpForShop ? Math.min(1, bpForShop.traits.risk / 100) : 0.45,
              },
              nowMin,
            )
          : 0;
      if (badAffinity || doorAvoid >= 0.52) {
        const alts: [string, string, string][] = [
          ["door:res-store-liquor-deli", "res-store-liquor-deli", "Reservoir Liquor & Deli"],
          ["door:reservoir.lil-jays", "reservoir.lil-jays", "Lil Jay's Market"],
          ["door:reservoir.laundry", "reservoir.laundry", "Reservoir Laundry"],
        ];
        for (const [altNodeId, altDestId, altLabel] of alts) {
          if (altNodeId === goal.targetNodeId || !this.navIndex.nodeById.has(altNodeId)) continue;
          const altHero = HERO_BUSINESSES[altNodeId];
          if (altHero && this.relationships.getAffinity(npc.id, altHero.ownerId) < -25) continue;
          const altAvoid = this.streetWord.shopAvoidanceFor(
            altNodeId,
            {
              id: npc.id,
              isNamed: true,
              kind: "named",
              affiliation: profileForShop?.affiliation ?? null,
              boldness: bpForShop ? Math.min(1, bpForShop.traits.risk / 100) : 0.45,
            },
            nowMin,
          );
          if (altAvoid >= 0.52) continue;
          goal = {
            ...goal,
            targetNodeId: altNodeId,
            destinationId: altDestId,
            destinationLabel: altLabel,
            reason: badAffinity
              ? `Taking business to ${altLabel} instead`
              : `Steering clear of trouble outside ${goal.destinationLabel}`,
          };
          break;
        }
      }
    }

    const bp = this.behavioralProfiles.get(npc.id);
    const purpose: MovementPurpose =
      goal.movementPurpose ??
      (goal.priority >= BEHAVIOR_PRIORITY.disturbance
        ? "forced_or_emergency"
        : goal.activity === "work_shift" || goal.activity === "home_rest"
          ? "personal_obligation"
          : "routine_movement");
    const baseRoutePred = bp
      ? this.territorial.createRouteCostPredicate(bp, purpose, goal.authorizationRef)
      : undefined;
    const hourOfDay = this.clock.minuteOfDay / 60;
    const startNodeObj = this.navIndex.nodeById.get(startId);
    const targetNodeObj = this.navIndex.nodeById.get(goal.targetNodeId);
    const homeNodeObj = this.navIndex.nodeById.get(npc.homeNodeId);
    const startBlockId = startNodeObj ? this.blockDanger.getBlockAt(startNodeObj.x, startNodeObj.z).id : null;
    const targetBlockId = targetNodeObj ? this.blockDanger.getBlockAt(targetNodeObj.x, targetNodeObj.z).id : null;
    const homeBlockId = homeNodeObj ? this.blockDanger.getBlockAt(homeNodeObj.x, homeNodeObj.z).id : null;
    const blockCostCache = new Map<string, number>();
    const routePred = (node: NavMap["nodes"][number]): number => {
      const baseCost = baseRoutePred ? baseRoutePred(node) : 1;
      if (!Number.isFinite(baseCost) || purpose === "forced_or_emergency") return baseCost;
      const b = this.blockDanger.getBlockAt(node.x, node.z);
      if (b.id === startBlockId || b.id === targetBlockId || b.id === homeBlockId) return baseCost;
      let extra = blockCostCache.get(b.id);
      if (extra === undefined) {
        const safety = this.blockDanger.evaluatePersonSafety(
          {
            kind: npc.affiliation ?? "resident",
            affiliation: npc.affiliation,
            homeBlockId,
            workBlockId: null,
            visitTieBlockId: targetBlockId,
          },
          node.x,
          node.z,
          hourOfDay,
        );
        // Never turn a legally obligated destination unreachable solely from soft civilian caution.
        extra =
          purpose === "personal_obligation" && !Number.isFinite(safety.routeCostMultiplier)
            ? 8.0
            : safety.routeCostMultiplier;
        blockCostCache.set(b.id, extra);
      }
      return baseCost * extra;
    };

    this.navMetrics.routesPlanned += 1;
    let tripSeed = (this.seed ^ (this.clock.engineDay * 2654435761) ^ (this.navMetrics.routesPlanned * 2246822519)) >>> 0;
    for (let i = 0; i < npc.id.length; i++) {
      tripSeed = Math.imul(tripSeed ^ npc.id.charCodeAt(i), 16777619) >>> 0;
    }
    const routeDiversity = createPersonalRouteModifier(tripSeed, 0.24);
    const path = findNavPath(
      this.navIndex,
      startId,
      goal.targetNodeId,
      this.blockedNodes,
      routePred,
      routeDiversity,
    );
    if (path) {
      this.blockedRouteRetries.delete(npc.id);
      npc.goal = { ...goal, movementPurpose: purpose };
      npc.path = path;
      npc.pathIndex = path.length > 1 ? 1 : path.length;
      npc.blockedTicks = 0;
      if (trigger === "schedule_change") {
        this.logDecision(
          npc.id,
          "schedule_transition",
          `${goal.activity}: ${goal.reason} (${goal.destinationLabel})`,
        );
      }
      return;
    }

    // Recovery: target became unreachable or territorially disallowed. Pick a reachable fallback
    // with bounded backoff so persistent blockages never cause repeated A* or log storms.
    this.navMetrics.routesFailed += 1;
    const retries = this.blockedRouteRetries.get(npc.id) ?? 0;
    this.blockedRouteRetries.set(npc.id, Math.min(retries + 1, 4));
    const backoffSec = 6.0 * Math.min(4, 2 ** retries);

    if (retries === 0) {
      this.logDecision(
        npc.id,
        "route_unreachable",
        `Cannot reach ${goal.targetNodeId}; initiating recovery route`,
      );
    }
    const fallbackResult = this.pickReachableFallback(npc, profile, goal.targetNodeId);
    const fallback = fallbackResult?.node ?? null;
    const recoveryPath = fallbackResult?.path ?? [startId];
    npc.goal = {
      slotId: `recover:${goal.slotId}`,
      targetNodeId: fallback?.id ?? startId,
      destinationId: fallback?.homeId ?? fallback?.locationId ?? startId,
      destinationLabel: fallback ? `Fallback (${fallback.street ?? fallback.id})` : "Holding position",
      activity: "recover_route",
      reason: `Rerouting after ${goal.destinationLabel} became unreachable`,
      priority: BEHAVIOR_PRIORITY.recovery,
      remainingSec: backoffSec,
      movementPurpose: "forced_or_emergency",
    };
    npc.path = recoveryPath;
    npc.pathIndex = recoveryPath.length > 1 ? 1 : recoveryPath.length;
    npc.blockedTicks = 0;
  }

  private pickReachableFallback(
    npc: SimNpcState,
    profile: SimNpcProfile,
    blockedTargetId: string,
  ): { node: import("./types").NavNode; path: string[] } | null {
    // Fast O(degree) boxed-in check: if every neighbor of currentNodeId is blocked, no path can leave.
    const adj = this.navIndex.adjacency.get(npc.currentNodeId);
    if (!adj || adj.every(({ to }) => this.blockedNodes.has(to))) {
      return null;
    }

    const startComp = this.navIndex.componentByNodeId.get(npc.currentNodeId);
    const curNode = this.navIndex.nodeById.get(npc.currentNodeId);
    const curZone = curNode ? resolveHoodHeroNodeZone(curNode, this.navMap.hood) : this.navMap.hood;
    const bp = this.behavioralProfiles.get(npc.id);

    const tryCandidate = (node: import("./types").NavNode | undefined) => {
      if (!node || node.id === blockedTargetId || this.blockedNodes.has(node.id)) return null;
      if (this.navIndex.componentByNodeId.get(node.id) !== startComp) return null;
      if (bp && !this.territorial.isNodeDestinationEligible(bp, node, "forced_or_emergency").allowed) {
        return null;
      }
      const path = findNavPath(this.navIndex, npc.currentNodeId, node.id, this.blockedNodes);
      return path ? { node, path } : null;
    };

    // Prefer home node first when reachable.
    const homeHit = tryCandidate(this.navIndex.nodeById.get(profile.homeNodeId));
    if (homeHit) return homeHit;

    // Otherwise check a bounded shortlist of the nearest unblocked sidewalk/door nodes in
    // the NPC's current district or home district (avoids O(V) full-graph A* loops).
    const shortlist = this.navMap.nodes
      .filter((n) => {
        if (n.id === blockedTargetId || n.id === npc.currentNodeId || this.blockedNodes.has(n.id)) {
          return false;
        }
        if (n.kind !== "sidewalk" && n.kind !== "door") return false;
        if (this.navIndex.componentByNodeId.get(n.id) !== startComp) return false;
        const zone = resolveHoodHeroNodeZone(n, this.navMap.hood);
        return zone === curZone || zone === this.navMap.hood;
      })
      .map((n) => ({ n, d: Math.hypot(n.x - npc.x, n.z - npc.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 12);

    for (const { n } of shortlist) {
      const hit = tryCandidate(n);
      if (hit) return hit;
    }
    return null;
  }

  private evaluatePairwiseInteractions(): void {
    for (let i = 0; i < this.npcs.length; i++) {
      const a = this.npcs[i]!;
      if (a.isIndoors) continue;
      for (let j = i + 1; j < this.npcs.length; j++) {
        const b = this.npcs[j]!;
        if (b.isIndoors) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);

        // Passing / stepping aside on sidewalks is handled continuously by lateral steering
        // in stepNpcMovement (locomotion.ts) rather than freezing one walker for 1.4 s.

        // Brief social interaction when two nearby NPCs have capacity, low fatigue, & compatible ties.
        if (
          dist <= SOCIAL_RANGE &&
          a.socialCooldownSec <= 0 &&
          b.socialCooldownSec <= 0 &&
          a.goal.priority <= BEHAVIOR_PRIORITY.agenda &&
          b.goal.priority <= BEHAVIOR_PRIORITY.agenda
        ) {
          const profA = this.profiles.get(a.id)!;
          const profB = this.profiles.get(b.id)!;
          const agA = this.agencyStates.get(a.id);
          const agB = this.agencyStates.get(b.id);
          if ((agA?.socialFatigue ?? 0) > 0.78 || (agB?.socialFatigue ?? 0) > 0.78) continue;

          const relAB = this.relationships.getRelationship(a.id, b.id);
          const relBA = this.relationships.getRelationship(b.id, a.id);
          if ((relAB?.grievance ?? 0) >= 20 || (relBA?.grievance ?? 0) >= 20) continue;

          const affinity = this.relationships.getAffinity(a.id, b.id);
          if (affinity < -10) continue;

          const baseChance = ((profA.traits.sociability + profB.traits.sociability) / 200) * 0.22;
          const affinityBonus = Math.max(0, affinity / 250);
          if (this.rng.next() < baseChance + affinityBonus) {
            const chatSec = this.rng.range(4.0, 7.5);
            const faceAtoB = Math.atan2(dx, dz);
            const faceBtoA = Math.atan2(-dx, -dz);

            a.facing = faceAtoB;
            b.facing = faceBtoA;
            a.socialCooldownSec = 35;
            b.socialCooldownSec = 35;

            this.interruptNpc(a, {
              slotId: `social:${b.id}:${this.clock.tickCount}`,
              targetNodeId: a.currentNodeId,
              destinationId: a.atDestinationId ?? a.currentNodeId,
              destinationLabel: `Talking with ${b.displayName}`,
              activity: "social_chat",
              reason: `Stopped to check in with ${b.displayName}`,
              priority: BEHAVIOR_PRIORITY.social,
              remainingSec: chatSec,
              partnerId: b.id,
            });
            this.interruptNpc(b, {
              slotId: `social:${a.id}:${this.clock.tickCount}`,
              targetNodeId: b.currentNodeId,
              destinationId: b.atDestinationId ?? b.currentNodeId,
              destinationLabel: `Talking with ${a.displayName}`,
              activity: "social_chat",
              reason: `Stopped to check in with ${a.displayName}`,
              priority: BEHAVIOR_PRIORITY.social,
              remainingSec: chatSec,
              partnerId: a.id,
            });

            this.logDecision(
              a.id,
              "social_encounter",
              `Brief sidewalk chat with ${b.displayName} (${chatSec.toFixed(1)}s)`,
            );

            // Propose non-authoritative diagnostic micro-delta in standalone preview only.
            // In campaign mode, Codex's Relationships.ts / NPCDecisionAI is sole settlement owner.
            if (this.clockMode === "standalone" && a.isCanonical && b.isCanonical) {
              this.relationships.proposeDelta({
                actorId: a.id,
                targetId: b.id,
                trust: 1,
                reason: "Brief neighborhood greeting on Lil Bit Lane",
              });
            }
          }
        }
      }
    }
  }

  private stepNpcMovement(npc: SimNpcState, dt: number): void {
    const profile = this.profiles.get(npc.id);
    if (!profile) return;

    if (
      npc.isIndoors &&
      (npc.goal.activity === "combat_engage" ||
        npc.goal.activity === "player_talk" ||
        npc.goal.activity === "social_chat")
    ) {
      const exitNode = this.navIndex.nodeById.get(npc.indoorNodeId ?? npc.currentNodeId);
      npc.isIndoors = false;
      npc.indoorNodeId = null;
      if (exitNode?.facing !== undefined) {
        npc.facing = exitNode.facing;
      }
    }

    // Active combat hold: move tactically with full world + furniture collision and face opponent or escape path.
    if (npc.goal.activity === "combat_engage") {
      const tactics = this.combatTargets.get(npc.id);
      const moveTo = tactics?.moveTo;
      if (moveTo) {
        const mdx = moveTo.x - npc.x;
        const mdz = moveTo.z - npc.z;
        const dist = Math.hypot(mdx, mdz);
        if (dist > 0.35) {
          const desiredSpeed = (tactics.run ? profile.runSpeed : profile.walkSpeed) * (tactics.pace ?? 1);
          const step = Math.min(dist, desiredSpeed * dt);
          const nx = npc.x + (mdx / dist) * step;
          const nz = npc.z + (mdz / dist) * step;
          const resolved = resolveFullCollision(
            npc.x,
            npc.z,
            nx,
            nz,
            this.navMap,
            NPC_COLLISION_RADIUS,
            FURNITURE_BODY_RADIUS,
            DEFAULT_STREET_OBSTACLE_INDEX,
          );
          const moved = Math.hypot(resolved.x - npc.x, resolved.z - npc.z);
          npc.x = resolved.x;
          npc.z = resolved.z;
          npc.speed = dt > 0 ? Math.min(desiredSpeed, moved / dt) : 0;
          npc.locomotion = npc.speed < 0.15 ? "idle" : tactics.run && npc.speed > profile.walkSpeed * 1.15 ? "run" : "walk";
          if (!tactics.facePos && moved > 1e-4) {
            npc.facing = turnToward(npc.facing, Math.atan2(mdx, mdz), 8.0 * dt);
          }
        } else {
          npc.speed = 0;
          npc.locomotion = "idle";
        }
      } else {
        npc.speed = 0;
        npc.locomotion = "idle";
      }
      if (tactics?.facePos) {
        const fdx = tactics.facePos.x - npc.x;
        const fdz = tactics.facePos.z - npc.z;
        if (Math.hypot(fdx, fdz) > 1e-4) {
          npc.facing = turnToward(npc.facing, Math.atan2(fdx, fdz), 9.0 * dt);
        }
      }
      return;
    }

    // Stationary player conversation pause: hold position and smoothly face the player.
    if (npc.goal.activity === "player_talk") {
      this.clearNamedStreetAction(npc.id);
      npc.speed = 0;
      npc.locomotion = "interact";
      const targetPos = this.conversationTargets.get(npc.id) ?? this.playerContext;
      if (targetPos) {
        const dx = targetPos.x - npc.x;
        const dz = targetPos.z - npc.z;
        if (Math.hypot(dx, dz) > 1e-4) {
          npc.facing = turnToward(npc.facing, Math.atan2(dx, dz), 7.5 * dt);
        }
      }
      return;
    }

    const beh = this.getOrCreateNpcStreetBehavior(npc.id);
    if (beh.seatCooldownSec > 0) beh.seatCooldownSec = Math.max(0, beh.seatCooldownSec - dt);
    if (beh.carrySec > 0) {
      beh.carrySec = Math.max(0, beh.carrySec - dt);
      if (beh.carrySec <= 0) beh.carryKind = null;
    }
    beh.act = null;

    // Stage 5: Named NPCs react to live street fights (player's fistfights, police disputes,
    // and emergent situations) instead of walking straight through them.
    if (!npc.isIndoors && this.stepNamedFightReaction(npc, profile, beh, dt)) {
      return;
    }

    // Stage 5: Active bench-sitting cycle for named NPCs (to_seat -> sitting -> rising -> leaving_seat).
    if (!npc.isIndoors && beh.seatPhase !== "none") {
      if (this.stepNamedBenchSeat(npc, profile, beh, dt)) {
        return;
      }
    }

    // Stationary social / yield / watching states.
    if (npc.goal.activity === "social_chat") {
      npc.speed = 0;
      npc.locomotion = "interact";
      beh.act = { kind: "talk", speaks: Math.floor(this.clock.tickCount / 40) % 2 === 0 };
      if (npc.goal.partnerId) {
        const partner = this.npcs.find((p) => p.id === npc.goal.partnerId);
        if (partner) {
          const desired = Math.atan2(partner.x - npc.x, partner.z - npc.z);
          npc.facing = turnToward(npc.facing, desired, 6.0 * dt);
        }
      }
      return;
    }

    if (npc.goal.activity === "yield_wait") {
      npc.speed = 0;
      npc.locomotion = "wait";
      return;
    }

    // Check if the destination or next waypoint on our active path became blocked dynamically.
    if (
      npc.goal.activity !== "recover_route" &&
      (this.blockedNodes.has(npc.goal.targetNodeId) ||
        (npc.pathIndex < npc.path.length && this.blockedNodes.has(npc.path[npc.pathIndex]!)))
    ) {
      this.assignGoalWithRouting(npc, profile, npc.goal, "dynamic_block");
    }

    // Disturbance reaction or walking along a path always brings an NPC outside.
    if (
      npc.isIndoors &&
      (npc.goal.activity === "react_disturbance" || npc.pathIndex < npc.path.length)
    ) {
      const exitNode = this.navIndex.nodeById.get(npc.indoorNodeId ?? npc.currentNodeId);
      npc.isIndoors = false;
      npc.indoorNodeId = null;
      if (exitNode?.facing !== undefined) {
        npc.facing = exitNode.facing;
      }
      // Emerging from a food/market/shop door: carry groceries or eat food like everyone else.
      if (exitNode) {
        this.maybeGrantNamedFoodOrBag(npc, beh, exitNode.id);
      }
    }

    // If at destination, settle into idle / interact / wait pose — or step indoors through the door.
    if (npc.pathIndex >= npc.path.length) {
      npc.speed = 0;
      const targetNode = this.navIndex.nodeById.get(npc.goal.targetNodeId);
      if (targetNode) {
        npc.currentNodeId = targetNode.id;
        npc.atDestinationId = targetNode.homeId ?? targetNode.locationId ?? npc.goal.destinationId;

        const wantIndoors = this.shouldNpcBeIndoors(npc, profile, targetNode);
        if (wantIndoors) {
          if (!npc.isIndoors) {
            // Turn toward the door before stepping inside (reverse of outward facing).
            const intoDoor = (targetNode.facing ?? npc.facing) + Math.PI;
            npc.facing = turnToward(npc.facing, intoDoor, 7.5 * dt);
            const angleDiff = Math.abs(normalizeAngle(intoDoor - npc.facing));
            if (angleDiff <= 0.35 || dt >= 0.4) {
              npc.isIndoors = true;
              npc.indoorNodeId = targetNode.id;
            }
          }
          npc.locomotion = "idle";
          return;
        }
        if (npc.isIndoors) {
          npc.isIndoors = false;
          npc.indoorNodeId = null;
          if (targetNode.facing !== undefined) {
            npc.facing = targetNode.facing;
          }
          this.maybeGrantNamedFoodOrBag(npc, beh, targetNode.id);
        }

        // Stage 5: Named NPCs use nearby free benches when settled on casual downtime/post-up slots.
        if (this.maybeStartNamedBenchSeat(npc, profile, beh)) {
          return;
        }

        // People sharing a destination stand side by side, not on one point: step to this
        // NPC's own slot along the doorway (walking, collision-checked, never teleporting).
        const slot = this.settleSlot(npc, targetNode);
        const sdx = slot.x - npc.x, sdz = slot.z - npc.z, sd = Math.hypot(sdx, sdz);
        if (sd > 0.05) {
          const step = Math.min(sd, profile.walkSpeed * dt);
          const r = resolveFullCollision(
            npc.x,
            npc.z,
            npc.x + (sdx / sd) * step,
            npc.z + (sdz / sd) * step,
            this.navMap,
            NPC_COLLISION_RADIUS,
            FURNITURE_BODY_RADIUS,
            DEFAULT_STREET_OBSTACLE_INDEX,
          );
          const moved = Math.hypot(r.x - npc.x, r.z - npc.z);
          npc.x = r.x;
          npc.z = r.z;
          if (moved > 1e-3) {
            npc.facing = turnToward(npc.facing, Math.atan2(sdx, sdz), 8.0 * dt);
            npc.speed = dt > 0 ? Math.min(profile.walkSpeed, moved / dt) : 0;
            npc.locomotion = "walk";
            return;
          }
          // Blocked from reaching the exact lateral slot; settle cleanly where collision stopped.
        }
        if (targetNode.facing !== undefined && npc.goal.activity !== "react_disturbance") {
          npc.facing = turnToward(npc.facing, targetNode.facing, 4.5 * dt);
        }
      }
      if (npc.goal.activity === "react_disturbance") {
        const dist = this.findRelevantDisturbance(npc);
        if (dist) {
          npc.facing = turnToward(npc.facing, Math.atan2(dist.x - npc.x, dist.z - npc.z), 6.0 * dt);
        }
        npc.locomotion = "wait";
      } else if (
        npc.goal.activity === "work_shift" ||
        npc.goal.activity === "shop_errand" ||
        npc.goal.activity === "visit_neighbor"
      ) {
        npc.locomotion = "interact";
        if (npc.goal.activity === "shop_errand" && targetNode) {
          this.maybeGrantNamedFoodOrBag(npc, beh, targetNode.id);
        }
      } else {
        npc.locomotion = "idle";
      }
      return;
    }

    // While strolling past a free bench on a casual trip, named NPCs may stop to sit for a spell.
    if (
      npc.goal.activity === "stroll" &&
      npc.goal.priority < BEHAVIOR_PRIORITY.narrativeObligation &&
      this.maybeStartNamedBenchSeat(npc, profile, beh)
    ) {
      return;
    }

    // Move along path corridors using shared human steering (full sidewalk width, smooth passing,
    // overtaking, and zero-collision avoidance around walls, fences, poles, trees, hydrants & bins).
    const running =
      npc.goal.activity === "react_disturbance" && profile.traits.caution >= 60;
    const moveSpeed = running ? profile.runSpeed : profile.walkSpeed;
    const startX = npc.x;
    const startZ = npc.z;
    const startPathIndex = npc.pathIndex;
    npc.atDestinationId = null;

    let lane = this.npcLaneState.get(npc.id);
    if (!lane) {
      let h = (this.seed ^ 0x9e3779b9) >>> 0;
      for (let i = 0; i < npc.id.length; i++) {
        h = Math.imul(h ^ npc.id.charCodeAt(i), 16777619) >>> 0;
      }
      const preferred = ((h % 1000) / 999) * 1.7 - 0.85;
      lane = { preferred, current: 0, turnRate: 0 };
      this.npcLaneState.set(npc.id, lane);
    }

    // Sub-step large off-view ticks (1 Hz -> dt = 1.0 s) into <= 0.1 s steps so short doorway
    // approaches and corner turns are traversed accurately without overshooting into walls.
    const subSteps = dt > 0.11 ? Math.ceil(dt / 0.1) : 1;
    const subDt = dt / subSteps;
    let lastSpeed = moveSpeed;

    for (let s = 0; s < subSteps && npc.pathIndex < npc.path.length; s++) {
      const wpId = npc.path[npc.pathIndex]!;
      const wp = this.navIndex.nodeById.get(wpId);
      if (!wp) {
        npc.pathIndex++;
        continue;
      }
      const prevId = npc.pathIndex > 0 ? npc.path[npc.pathIndex - 1]! : npc.currentNodeId;
      const prevNode = this.navIndex.nodeById.get(prevId);
      const nextNode =
        npc.pathIndex + 1 < npc.path.length
          ? this.navIndex.nodeById.get(npc.path[npc.pathIndex + 1]!)
          : undefined;
      const edge = this.edgeLookup.get(`${prevId}|${wpId}`);
      const isApproach =
        edge?.kind === "approach" ||
        wp.kind === "door" ||
        wp.kind === "porch" ||
        wp.kind === "portal" ||
        wp.kind === "spot" ||
        prevNode?.kind === "door" ||
        prevNode?.kind === "porch" ||
        prevNode?.kind === "portal";
      const isCrosswalk =
        edge?.kind === "crosswalk" || wp.kind === "crosswalk" || prevNode?.kind === "crosswalk";

      const res = stepPedestrianLocomotion(
        {
          id: npc.id,
          x: npc.x,
          z: npc.z,
          heading: npc.facing,
          speed: npc.speed > 0.05 ? npc.speed : moveSpeed,
          desiredSpeed: moveSpeed,
          preferredLaneNorm: isApproach ? 0 : lane.preferred,
          currentLane: lane.current,
          turnRate: lane.turnRate,
          fleeing: running,
        },
        {
          fromX: prevNode ? prevNode.x : npc.x,
          fromZ: prevNode ? prevNode.z : npc.z,
          toX: wp.x,
          toZ: wp.z,
          nextX: nextNode?.x,
          nextZ: nextNode?.z,
          width: edge?.width ?? 2.4,
          isCrosswalk,
          isApproach,
        },
        this.streetBodiesScratch,
        this.navMap,
        subDt,
        DEFAULT_STREET_OBSTACLE_INDEX,
        NPC_COLLISION_RADIUS,
      );

      npc.x = res.x;
      npc.z = res.z;
      npc.facing = res.heading;
      lane.current = res.currentLane;
      lane.turnRate = res.turnRate;
      lastSpeed = res.speed;
      if (res.reachedWaypoint) {
        npc.currentNodeId = wp.id;
        npc.pathIndex++;
      }
    }

    // Detect physical movement stalls (e.g. obstacle corner pin) and recover cleanly.
    const movedDist = Math.hypot(npc.x - startX, npc.z - startZ);
    if (
      npc.pathIndex === startPathIndex &&
      movedDist < Math.min(0.02, moveSpeed * dt * 0.1)
    ) {
      npc.blockedTicks += 1;
      if (npc.blockedTicks >= 8) {
        npc.blockedTicks = 0;
        this.navMetrics.stallRecoveries += 1;
        const nearest = findNearestNavNode(this.navMap, npc.x, npc.z, this.blockedNodes);
        if (nearest) {
          const distToNearest = Math.hypot(nearest.x - npc.x, nearest.z - npc.z);
          if (distToNearest > 1e-3 && distToNearest <= 2.5) {
            const nudge = Math.min(0.10, distToNearest);
            const safe = resolveFullCollision(
              npc.x,
              npc.z,
              npc.x + ((nearest.x - npc.x) / distToNearest) * nudge,
              npc.z + ((nearest.z - npc.z) / distToNearest) * nudge,
              this.navMap,
              NPC_COLLISION_RADIUS,
              FURNITURE_BODY_RADIUS,
              DEFAULT_STREET_OBSTACLE_INDEX,
            );
            npc.x = safe.x;
            npc.z = safe.z;
          }
          npc.currentNodeId = nearest.id;
        }
        this.logDecision(
          npc.id,
          "route_stall_recovered",
          `Recovered from movement stall near ${npc.currentNodeId}; replanning to ${npc.goal.destinationLabel}`,
        );
        this.assignGoalWithRouting(npc, profile, npc.goal, "stall_recovery");
        return;
      }
    } else {
      npc.blockedTicks = 0;
    }

    npc.speed = lastSpeed;
    npc.locomotion = lastSpeed < 0.12 ? "idle" : running ? "run" : "walk";

    if (npc.pathIndex >= npc.path.length) {
      this.navMetrics.routesCompleted += 1;
      const destNode = this.navIndex.nodeById.get(npc.goal.targetNodeId);
      npc.atDestinationId =
        destNode?.homeId ?? destNode?.locationId ?? npc.goal.destinationId;
      if (npc.groupSessionId) {
        this.groupSessions.markArrived(npc.id, npc.groupSessionId);
      }
      this.logDecision(
        npc.id,
        "arrived",
        `Arrived at ${npc.goal.destinationLabel} (${npc.goal.activity})`,
      );
    }
  }

  /**
   * Where an NPC stands at a shared destination: deterministic, collision-checked
   * cluster arrangement so small groups (3–6) form a natural loose arc rather than
   * stacking on top of each other in one line.
   */
  private settleSlot(npc: SimNpcState, node: { id: string; x: number; z: number; facing?: number }) {
    const here = this.npcs
      .filter((n) => n.goal.targetNodeId === node.id && n.pathIndex >= n.path.length)
      .map((n) => n.id)
      .sort();
    const rank = Math.max(0, here.indexOf(npc.id));
    // [lateral offset along facing perpendicular, forward offset along facing]
    const clusterOffsets: readonly [number, number][] = [
      [0, 0],
      [0.95, 0.15],
      [-0.95, 0.15],
      [1.75, 0.55],
      [-1.75, 0.55],
      [0.45, 0.95],
      [-0.45, 0.95],
      [2.5, 0.25],
      [-2.5, 0.25],
    ];
    const [lat, fwd] = clusterOffsets[rank % clusterOffsets.length]!;
    const f = node.facing ?? 0;
    const rx = node.x + Math.cos(f) * lat + Math.sin(f) * fwd;
    const rz = node.z - Math.sin(f) * lat + Math.cos(f) * fwd;
    const r = resolveWorldCollision(rx, rz, this.navMap, NPC_COLLISION_RADIUS);
    if (isPointWalkable(r.x, r.z, this.navMap, NPC_COLLISION_RADIUS)) {
      return { x: r.x, z: r.z };
    }
    return { x: node.x, z: node.z };
  }

  private logDecision(npcId: string, event: string, detail: string): void {
    this.decisions.push({
      day: this.clock.engineDay,
      minuteOfDay: Number(this.clock.minuteOfDay.toFixed(2)),
      npcId,
      event,
      detail,
    });
    if (this.decisions.length > MAX_DECISION_LOG) {
      this.decisions.splice(0, this.decisions.length - MAX_DECISION_LOG);
    }
  }

  // --- Read-only integration queries ---

  getClock(): Readonly<SimClockState> {
    return this.clock;
  }

  getNpcs(): readonly SimNpcState[] {
    return this.npcs;
  }

  getNpc(id: string): SimNpcState | undefined {
    return this.npcs.find((n) => n.id === id);
  }

  getGroupSessions(): readonly GroupSession[] {
    return this.groupSessions.getSessions();
  }

  getHangoutAnchors(): readonly HangoutAnchor[] {
    return this.groupSessions.anchors;
  }

  getStatusRecords(): readonly NpcStatusRecord[] {
    return Array.from(this.statusRecords.values());
  }

  getStatusRecord(id: string): NpcStatusRecord | undefined {
    return this.statusRecords.get(id);
  }

  getEventCursor(): string | null {
    return this.worldEventTracker.getCursor();
  }

  getWorldEventReactions(): readonly WorldEventReaction[] {
    return this.worldEventTracker.getReactions();
  }

  getPerformanceStats(): Readonly<SimPerformanceStats> {
    return this.perf;
  }

  getNavHealthStats(): SimNavHealthStats {
    const districtCounts: Partial<Record<ZoneId, number>> = {};
    let activeRecovering = 0;
    for (const npc of this.npcs) {
      if (npc.goal.activity === "recover_route") activeRecovering += 1;
      const curNode = this.navIndex.nodeById.get(npc.currentNodeId);
      const zone = resolveHoodHeroNodeZone(
        {
          id: npc.currentNodeId,
          locationId: curNode?.locationId,
          homeId: curNode?.homeId,
          street: curNode?.street,
          x: npc.x,
          z: npc.z,
        },
        this.navMap.hood,
      );
      districtCounts[zone] = (districtCounts[zone] ?? 0) + 1;
    }
    return {
      routesPlanned: this.navMetrics.routesPlanned,
      routesFailed: this.navMetrics.routesFailed,
      routesCompleted: this.navMetrics.routesCompleted,
      stallRecoveries: this.navMetrics.stallRecoveries,
      activeRecovering,
      districtCounts,
    };
  }

  /** Authoritative controller routing kind ("hero" | "ordinary") for a given character ID. */
  getControllerKind(npcId: string): ControllerKind {
    const bp = this.behavioralProfiles.get(npcId);
    if (bp) return this.router.controllerKindFor(bp);
    const rec = this.statusRecords.get(npcId);
    return rec?.classification === "hero" ? "hero" : "ordinary";
  }

  getBehavioralProfile(npcId: string): Readonly<BehavioralProfile> | undefined {
    return this.behavioralProfiles.get(npcId);
  }

  getAgencyState(npcId: string): Readonly<NpcAgencyState> | undefined {
    return this.agencyStates.get(npcId);
  }

  getTerritorialEvaluator(): TerritorialEvaluator {
    return this.territorial;
  }

  getRegionalTension(zone: ZoneId = this.navMap.hood): number {
    return this.regionalTensionByZone[zone] ?? 0;
  }

  getFactionPolitics(): FactionPoliticsEngine {
    return this.factionPolitics;
  }

  getInformationPropagation(): InformationPropagationEngine {
    return this.informationPropagation;
  }

  /**
   * Event-driven ingestion of an authoritative or fixture world event into the
   * 3-channel Information Propagation Engine and Faction Politics Engine.
   * Never resolves gameplay outcomes or mutates Codex `GameState`.
   */
  ingestStructuredWorldEvent(
    event: StructuredSimWorldEvent,
    playerCtxOverride?: Partial<PlayerRelevanceContext>,
  ): {
    info: InformationIngestionResult;
    politicalShift: PoliticalShiftResult | null;
  } {
    const playerCtx: PlayerRelevanceContext = {
      ...this.lastPlayerRelevance,
      ...playerCtxOverride,
    };
    const info = this.informationPropagation.ingestEvent(
      event,
      this.behavioralProfiles,
      playerCtx,
    );

    let politicalShift: PoliticalShiftResult | null = null;
    if (info.ingested && event.escalatesWarBetween) {
      const [fa, fb] = event.escalatesWarBetween;
      politicalShift = this.factionPolitics.applyDriver(fa, fb, {
        kind: "autonomous_event",
        deltaHostility: 30,
        deltaCooperation: -20,
        forceStance: "active_warfare",
        summary: event.title,
        day: event.day,
        minuteOfDay: event.minuteOfDay,
        sourceEventId: event.sourceEventId ?? event.id,
      });
      this.lastTerritoryData.activeWarPairs = this.factionPolitics.getActiveWarPairs();
      this.territorial = this.buildTerritorialEvaluator();
    }

    if (info.ingested && event.zone) {
      const bump =
        event.kind === "violence" || event.kind === "death"
          ? 0.45
          : event.kind === "arrest" || event.kind === "territory-change"
            ? 0.3
            : 0.18;
      const prev = this.regionalTensionByZone[event.zone] ?? 0;
      this.regionalTensionByZone[event.zone] = Number(Math.min(1, prev + bump).toFixed(3));
    }

    return { info, politicalShift };
  }

  /**
   * Runs one deterministic rumor-propagation hop across active GroupSessions,
   * NPC relationships, kinship bonds, and street-intel gatherers.
   */
  propagateInformationNow(
    playerCtxOverride?: Partial<PlayerRelevanceContext>,
  ): { newTransfers: number; playerUpdates: number } {
    const playerCtx: PlayerRelevanceContext = {
      ...this.lastPlayerRelevance,
      ...playerCtxOverride,
    };
    return this.informationPropagation.propagateStep({
      day: this.clock.engineDay,
      minuteOfDay: this.clock.minuteOfDay,
      npcs: this.npcs,
      profiles: this.behavioralProfiles,
      sessions: this.groupSessions.getSessions(),
      relationships: this.relationships,
      playerCtx,
    });
  }

  getAutonomousProposals(): readonly AutonomousIntentionProposal[] {
    return this.autonomousProposals;
  }

  drainAutonomousProposals(): AutonomousIntentionProposal[] {
    return this.autonomousProposals.splice(0, this.autonomousProposals.length);
  }

  /**
   * Sets read-only authored narrative obligations supplied by Codex (Phase 2 Contract C1)
   * or validation harnesses. HeroNpcController prioritizes these over discretionary activities.
   */
  setNarrativeObligations(obligations: readonly NarrativeObligation[]): void {
    this.narrativeObligations = obligations.map((o) => ({ ...o }));
  }

  getNarrativeObligations(): readonly NarrativeObligation[] {
    return this.narrativeObligations;
  }

  /**
   * Deterministically runs an immediate agency evaluation for a single public NPC
   * and applies any resulting agenda switch (useful for event-driven triggers & tests).
   */
  evaluateNpcAgencyNow(npcId: string, forceApply = false): AgencyDecisionResult | null {
    const npc = this.npcs.find((n) => n.id === npcId);
    const profile = npc ? this.profiles.get(npc.id) : undefined;
    if (!npc || !profile) return null;
    if (npc.goal.priority > BEHAVIOR_PRIORITY.narrativeObligation) return null;

    const decision = this.evaluateControllerForNpc(npc, profile, undefined, forceApply);
    if (decision && (decision.switched || forceApply)) {
      const nextGoal = this.agendaToSimGoal(npc, profile, decision);
      this.assignGoalWithRouting(npc, profile, nextGoal, "agency_decision");
      if (decision.logDetail) {
        this.logDecision(npc.id, "agency_decision", decision.logDetail);
      }
    }
    return decision;
  }

  /**
   * Verified `peopleHere` gameplay contract for Codex.
   * Matches canonical `locationId` (e.g. "reservoir.lil-jays") or `homeId` (e.g. "res-home-02").
   * Excludes public-ineligible NPCs (laying-low, hospitalized, incarcerated, dead).
   */
  peopleHere(destinationId: string): PeopleHereEntry[] {
    const out: PeopleHereEntry[] = [];
    for (const npc of this.npcs) {
      const rec = this.statusRecords.get(npc.id);
      if (rec && !rec.canRunPublicRoutine) continue;
      const node = this.navIndex.nodeById.get(npc.currentNodeId);
      const matches =
        npc.atDestinationId === destinationId ||
        (npc.atDestinationId !== null &&
          (node?.locationId === destinationId || node?.homeId === destinationId));
      if (!matches) continue;
      out.push(this.toPeopleHereEntry(npc));
    }
    return out;
  }

  /**
   * Decides whether a settled named NPC should step indoors through their door/porch (G6 Stage 2):
   * - At night (22:30–06:30), most residents and off-duty story cast sleep indoors (~14% night owls stay out).
   * - Narrative obligations (e.g. Mega at Southside Towers for The Chains), combat, conversations,
   *   active group hangouts, and Mr. Lewis's counter spot stay outdoors/visible.
   * - Daytime shop errands step inside the building door while active. People at WORK stay out front:
   *   most shops have no interior the player can enter, so an owner who went in could never be met.
   */
  private shouldNpcBeIndoors(
    npc: SimNpcState,
    profile: SimNpcProfile,
    targetNode: { id: string; kind: NavMap["nodes"][number]["kind"] },
  ): boolean {
    // The live game holds the story cast to their whole routine this way (strip/storyPosts.ts), bed included.
    if (npc.goal.priority >= BEHAVIOR_PRIORITY.narrativeObligation && npc.goal.activity !== "home_rest") return false;
    if (npc.groupSessionId) return false;
    // Mr. Lewis already walks physically through Lil Jay's open door to his authored counter spot.
    if (npc.id === "mr-lewis" && targetNode.id === "spot:mr-lewis") return false;

    const minute = this.clock.minuteOfDay;
    const isDeepNight = minute >= 1350 || minute < 390; // 22:30 .. 06:30
    const isLateNight = minute >= 1380 || minute < 360; // 23:00 .. 06:00
    const isDusk = minute >= 1080 && minute < 1290;     // 18:00 .. 21:30

    let h = (this.seed ^ (this.clock.engineDay * 2654435761)) >>> 0;
    for (let i = 0; i < npc.id.length; i++) {
      h = Math.imul(h ^ npc.id.charCodeAt(i), 16777619) >>> 0;
    }
    const roll = (h % 1000) / 1000;
    // Street-active / low-caution characters have a small chance of staying out late.
    const nightOwlChance = profile.traits.caution < 45 ? 0.16 : 0.06;
    const isNightOwl = roll < nightOwlChance;

    // 1. Resting at home (porch or residential/upstairs shop door).
    if (npc.goal.activity === "home_rest") {
      if (targetNode.kind !== "porch" && targetNode.kind !== "door") return false;
      if (isDeepNight) return !isNightOwl;
      // At dusk, ~45% sit out on the stoop/porch; otherwise rest indoors.
      if (isDusk) return roll >= 0.45;
      return true;
    }

    // 2. Late-night sleep for off-obligation story cast & residents who only have an all-day base post.
    if (isLateNight && npc.goal.activity === "post_up" && !isNightOwl) {
      if (targetNode.kind === "porch" || targetNode.kind === "door" || targetNode.kind === "spot") {
        // Keep outdoor corner/court posts only for night owls; residents & off-duty cast turn in.
        // A spot has no door to leave by, so nobody goes while the player is there to watch them vanish.
        const at = this.playerContext;
        if (!npc.isIndoors && targetNode.kind === "spot" && at && Math.hypot(npc.x - at.x, npc.z - at.z) < 70) return false;
        return true;
      }
    }

    // 3. Daytime shop errands step through the door.
    if (npc.goal.activity === "shop_errand" && targetNode.kind === "door") return true;

    return false;
  }

  /** Returns all public-eligible outdoor NPCs within `radius` metres of world coordinate (x, z). */
  peopleNear(x: number, z: number, radius: number): PeopleHereEntry[] {
    const rSq = radius * radius;
    const out: PeopleHereEntry[] = [];
    for (const npc of this.npcs) {
      if (npc.isIndoors) continue;
      const rec = this.statusRecords.get(npc.id);
      if (rec && !rec.canRunPublicRoutine) continue;
      const dx = npc.x - x;
      const dz = npc.z - z;
      if (dx * dx + dz * dz <= rSq) {
        out.push(this.toPeopleHereEntry(npc));
      }
    }
    return out;
  }

  private toPeopleHereEntry(npc: SimNpcState): PeopleHereEntry {
    const profile = this.profiles.get(npc.id);
    const rec = this.statusRecords.get(npc.id);
    const agency = this.agencyStates.get(npc.id);
    return {
      characterId: npc.id,
      displayName: npc.displayName,
      isCanonical: npc.isCanonical,
      classification: rec?.classification ?? profile?.classification,
      controllerKind: this.getControllerKind(npc.id),
      agendaKind: agency?.activeAgenda?.kind,
      movementPurpose: npc.goal.movementPurpose ?? agency?.activeAgenda?.movementPurpose,
      demeanorCue: agency?.demeanorCue,
      affiliation: npc.affiliation,
      internalSocialGroup: rec?.internalSocialGroup ?? profile?.internalSocialGroup,
      inPlayerSet: rec?.inPlayerSet ?? profile?.inPlayerSet,
      worldStatus: rec?.worldStatus,
      destinationId: npc.atDestinationId,
      activity: npc.goal.activity,
      reason: npc.goal.reason,
      locomotion: npc.locomotion,
      x: npc.x,
      z: npc.z,
      facing: npc.facing,
      inView: npc.inView,
    };
  }

  getInspectorSnapshot(): SimInspectorSnapshot {
    const agencyStates: Record<string, NpcAgencyState> = {};
    const controllerKinds: Record<string, ControllerKind> = {};
    for (const npc of this.npcs) {
      controllerKinds[npc.id] = this.getControllerKind(npc.id);
      const st = this.agencyStates.get(npc.id);
      if (st) {
        agencyStates[npc.id] = {
          activeAgenda: st.activeAgenda ? { ...st.activeAgenda } : null,
          demeanorCue: st.demeanorCue,
          dailyDisposition: { ...st.dailyDisposition },
          socialFatigue: st.socialFatigue,
          recentActivityKeys: [...st.recentActivityKeys],
          adjustments: st.adjustments.map((a) => ({ ...a })),
          lastEvaluatedTotalMinute: st.lastEvaluatedTotalMinute,
        };
      }
    }

    return {
      clockMode: this.clockMode,
      clock: { ...this.clock },
      paused: this.paused,
      speedMultiplier: this.speedMultiplier,
      cameraInArea: this.cameraInArea,
      perf: { ...this.perf },
      navHealth: this.getNavHealthStats(),
      npcs: this.npcs.map((n) => ({
        ...n,
        path: [...n.path],
        goal: { ...n.goal },
        interruptedGoal: n.interruptedGoal ? { ...n.interruptedGoal } : null,
      })),
      statusRecords: this.getStatusRecords().map((r) => ({ ...r })),
      groupSessions: this.groupSessions.serialize(),
      disturbances: this.disturbances.map((d) => ({ ...d })),
      worldEventReactions: this.worldEventTracker.getReactions().map((r) => ({ ...r })),
      blockedNodeIds: this.getBlockedNodes(),
      recentDecisions: this.decisions.slice(-20),
      agencyStates,
      controllerKinds,
      autonomousProposals: this.autonomousProposals.map((p) => ({
        ...p,
        contextTags: [...p.contextTags],
      })),
      regionalTensionByZone: { ...this.regionalTensionByZone },
      factionPolitics: this.factionPolitics.serialize(),
      informationPropagation: this.informationPropagation.serialize(),
      activeSituation: this.getActiveSituation(),
      situationRecords: [...this.getSituationRecords()],
      streetWord: {
        packets: this.streetWord.getPackets().length,
        hops: this.streetWord.getPackets().reduce((sum, p) => sum + p.hopCount, 0),
        hotBlocks: this.streetWord.getBlockAftermath().length,
        avoidedShops: this.streetWord.getShopAvoidance().length,
        falloutPairs: this.streetWord.getFalloutRecords().length,
      },
    };
  }

  /** Reads live local block roughness, turf, and dynamic danger for ?dev inspector or tests. */
  getBlockDangerAt(x: number, z: number, hourOfDay?: number): BlockDangerReading {
    return this.blockDanger.evaluateAt(x, z, hourOfDay ?? this.clock.minuteOfDay / 60);
  }

  /** Returns the currently active emergent street situation, if any. */
  getActiveSituation(): ActiveSituationView | null {
    return this.streetCrowd ? this.streetCrowd.getActiveSituation() : null;
  }

  /** Returns ground-truth witness & presence records for finished street situations (for Astra's detectives). */
  getSituationRecords(): readonly SituationRecord[] {
    return this.streetCrowd ? this.streetCrowd.getSituationRecords() : this.restoredSituationRecords;
  }

  /** Returns the shared Stage 5 PR 2 street-word & aftermath ledger. */
  getStreetWordLedger(): StreetWordLedger {
    return this.streetWord;
  }

  /**
   * Bridges a street-word packet heard by a named NPC into `InformationPropagationEngine`
   * strictly in `streetWordOnly` mode so it spreads between named NPCs via GroupSessions,
   * family ties, and trust WITHOUT pushing unseen street situations into activityFeed or news.
   */
  private bridgeNamedStreetWord(npcId: string, packet: StreetWordPacket, hops: number): void {
    if (!this.behavioralProfiles.has(npcId)) return;
    const added = this.informationPropagation.addHolderToRumor(
      packet.sourceSituationId,
      npcId,
      this.clock.engineDay,
      this.clock.minuteOfDay,
      hops,
      hops === 0 ? 0.92 : Math.max(0.5, 0.85 - hops * 0.1),
      hops === 0 ? "witness" : "street_word",
    );
    if (added) return;
    const factions: import("../core/GameState").FactionId[] = [];
    if (packet.instigatorFaction) factions.push(packet.instigatorFaction);
    if (packet.targetFaction && packet.targetFaction !== packet.instigatorFaction) {
      factions.push(packet.targetFaction);
    }
    const structured: StructuredSimWorldEvent = {
      id: `sw:${packet.sourceSituationId}`,
      sourceEventId: packet.sourceSituationId,
      day: packet.originDay,
      minuteOfDay: packet.originMinute,
      kind: packet.severity === "shots" || packet.severity === "fight" ? "violence" : "disturbance",
      zone: packet.zone,
      locationId: packet.placeId ?? undefined,
      title: `Street word on ${packet.blockLabel}`,
      summary: hops >= 2 ? packet.distortedAccount : packet.baseAccount,
      actorIds: packet.actorIds,
      factionIds: factions,
      visibility: "local_witnesses",
      severity: packet.severity === "shots" ? "significant" : "minor",
      streetWordOnly: true,
      initialHolderIds: [npcId],
    };
    this.informationPropagation.ingestEvent(structured, this.behavioralProfiles, this.lastPlayerRelevance);
  }

  /**
   * Sets or clears a live street fight focus so named NPCs react (watch, back away, hold back,
   * or steer clear) instead of walking straight through it. Refreshed automatically by
   * `stepStreetCrowd` from the player's fight, police disputes, and emergent situations.
   */
  setActiveStreetFight(
    fight: StreetFight | null,
    options?: { isPlayerFight?: boolean; isHands?: boolean; situationId?: string | null; ttlSec?: number },
  ): void {
    if (!fight) {
      this.activeStreetFight = null;
      this.activeStreetFightTtl = 0;
      return;
    }
    const key = `${fight.ids[0]}|${fight.ids[1]}`;
    this.activeStreetFight = {
      key,
      x: fight.x,
      z: fight.z,
      ids: fight.ids,
      isPlayerFight: options?.isPlayerFight ?? false,
      isHands: options?.isHands ?? true,
      situationId: options?.situationId ?? null,
    };
    this.activeStreetFightTtl = options?.ttlSec ?? 0.65;
  }

  /** Returns observable street activity (`doing`) and body gesture (`act`) for a named NPC. */
  getNpcStreetState(npcId: string): { doing: StreetPersonActivity; act?: StreetAct; look: number } | null {
    const npc = this.npcs.find((n) => n.id === npcId);
    if (!npc || npc.isIndoors) return null;
    const beh = this.npcStreetBehavior.get(npcId);
    let look = 0x811c9dc5;
    for (let k = 0; k < npc.id.length; k++) {
      look = Math.imul(look ^ npc.id.charCodeAt(k), 16777619) >>> 0;
    }
    const doing = mapNpcActivityToStreetDoing(npc, beh);
    return {
      doing,
      ...(beh?.act ? { act: beh.act } : {}),
      look,
    };
  }

  private getOrCreateNpcStreetBehavior(npcId: string): NpcStreetBehavior {
    let beh = this.npcStreetBehavior.get(npcId);
    if (!beh) {
      beh = {
        fightKey: null,
        fightRole: "none",
        fightBackSec: 0,
        fightLingerSec: 0,
        seatPhase: "none",
        seat: null,
        seatFront: null,
        seatFrom: null,
        seatSec: 0,
        seatCooldownSec: 6,
        carryKind: null,
        carrySec: 0,
        lastErrandNodeId: null,
        act: null,
      };
      this.npcStreetBehavior.set(npcId, beh);
    }
    return beh;
  }

  private clearNamedStreetAction(npcId: string): void {
    const beh = this.npcStreetBehavior.get(npcId);
    if (!beh) return;
    beh.seatPhase = "none";
    beh.seat = null;
    beh.seatFront = null;
    beh.seatFrom = null;
    beh.seatSec = 0;
    beh.fightKey = null;
    beh.fightRole = "none";
    beh.fightBackSec = 0;
    beh.fightLingerSec = 0;
    beh.act = null;
  }

  private isNamedBenchTaken(x: number, z: number, selfId: string): boolean {
    if (this.streetCrowd?.isSeatTakenByCrowd(x, z)) return true;
    for (const [id, b] of this.npcStreetBehavior) {
      if (id === selfId || b.seatPhase === "none" || !b.seatFront) continue;
      if (Math.hypot(b.seatFront.x - x, b.seatFront.z - z) < 0.35) return true;
    }
    return false;
  }

  private namedWalksStraight(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
    let { x, z } = a;
    for (let i = 0; i < 60; i++) {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < 0.1) return true;
      const step = Math.min(d, 0.15);
      const to = resolveFullCollision(
        x,
        z,
        x + ((b.x - x) / d) * step,
        z + ((b.z - z) / d) * step,
        this.navMap,
        NPC_COLLISION_RADIUS,
        FURNITURE_BODY_RADIUS,
        DEFAULT_STREET_OBSTACLE_INDEX,
      );
      if (Math.hypot(to.x - x, to.z - z) < step * 0.4) return false;
      x = to.x;
      z = to.z;
    }
    return false;
  }

  private maybeGrantNamedFoodOrBag(
    npc: SimNpcState,
    beh: NpcStreetBehavior,
    nodeId: string,
  ): void {
    if (beh.lastErrandNodeId === nodeId && beh.carrySec > 0) return;
    const offer = this.smartPlaces.getOfferByNavNode(nodeId);
    const lower = `${nodeId} ${offer?.place.label ?? ""}`.toLowerCase();
    let kind: "eat" | "carry" | null = offer?.postExitCarry ?? null;
    if (!kind) {
      if (
        lower.includes("taqueria") ||
        lower.includes("deli") ||
        lower.includes("food") ||
        lower.includes("fish") ||
        lower.includes("cafe")
      ) {
        kind = "eat";
      } else if (
        lower.includes("lil-jays") ||
        lower.includes("market") ||
        lower.includes("bodega") ||
        lower.includes("laundry") ||
        lower.includes("beauty") ||
        lower.includes("pawn") ||
        lower.includes("liquor")
      ) {
        kind = "carry";
      }
    }
    if (!kind) return;
    beh.lastErrandNodeId = nodeId;
    beh.carryKind = kind;
    beh.carrySec = this.rng.range(22, 36);
  }

  private maybeStartNamedBenchSeat(
    npc: SimNpcState,
    profile: SimNpcProfile,
    beh: NpcStreetBehavior,
  ): boolean {
    if (beh.seatPhase !== "none" || beh.seatCooldownSec > 0) return false;
    if (this.activeStreetFight && Math.hypot(npc.x - this.activeStreetFight.x, npc.z - this.activeStreetFight.z) < 18) {
      return false;
    }
    if (npc.goal.priority >= BEHAVIOR_PRIORITY.narrativeObligation) return false;
    if (
      npc.goal.activity === "work_shift" ||
      npc.goal.activity === "combat_engage" ||
      npc.goal.activity === "player_talk" ||
      npc.goal.activity === "react_disturbance" ||
      npc.goal.activity === "recover_route"
    ) {
      return false;
    }
    const nearby = seatsNear(npc.x, npc.z, 4.8);
    if (nearby.length === 0) {
      beh.seatCooldownSec = 4.0;
      return false;
    }
    beh.seatCooldownSec = 18;
    // Higher chance for residents/elders/post-food breaks; keeps benches lived-in without emptying posts.
    const baseChance = beh.carryKind === "eat" ? 0.55 : profile.affiliation ? 0.22 : 0.35;
    if (this.rng.next() >= baseChance) return false;

    for (const s of nearby) {
      if (this.isNamedBenchTaken(s.front.x, s.front.z, npc.id)) continue;
      if (!this.namedWalksStraight(npc, s.front) || !this.namedWalksStraight(s.front, npc)) continue;
      beh.seatPhase = "to_seat";
      beh.seat = { x: s.x, z: s.z, facing: s.facing, height: SEAT_HEIGHT, foot: 0 };
      beh.seatFront = { x: s.front.x, z: s.front.z };
      beh.seatFrom = { x: npc.x, z: npc.z };
      beh.seatSec = this.rng.range(24, 52);
      // Midday / evening bench break: occasionally bring a snack along so named NPCs eat on benches too.
      const hour = this.clock.minuteOfDay / 60;
      if (!beh.carryKind && hour >= 11 && hour < 21 && this.rng.next() < 0.32) {
        beh.carryKind = "eat";
        beh.carrySec = beh.seatSec;
      }
      return true;
    }
    return false;
  }

  private stepNamedBenchSeat(
    npc: SimNpcState,
    profile: SimNpcProfile,
    beh: NpcStreetBehavior,
    dt: number,
  ): boolean {
    // Immediately abandon sitting if an emergency, combat, or narrative obligation kicks in.
    if (
      npc.goal.activity === "react_disturbance" ||
      npc.goal.activity === "combat_engage" ||
      npc.goal.activity === "work_shift" ||
      npc.goal.priority >= BEHAVIOR_PRIORITY.narrativeObligation
    ) {
      beh.seatPhase = "none";
      beh.seat = null;
      beh.seatFront = null;
      beh.seatFrom = null;
      return false;
    }

    if (beh.seatPhase === "to_seat" && beh.seatFront && beh.seat) {
      const dx = beh.seatFront.x - npc.x;
      const dz = beh.seatFront.z - npc.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.08) {
        const pace = profile.walkSpeed * 0.72;
        const step = Math.min(d, pace * dt);
        const to = resolveFullCollision(
          npc.x,
          npc.z,
          npc.x + (dx / d) * step,
          npc.z + (dz / d) * step,
          this.navMap,
          NPC_COLLISION_RADIUS,
          FURNITURE_BODY_RADIUS,
          DEFAULT_STREET_OBSTACLE_INDEX,
        );
        const moved = Math.hypot(to.x - npc.x, to.z - npc.z);
        if (moved < step * 0.15) {
          beh.seatPhase = "none";
          beh.seat = null;
          return false;
        }
        npc.x = to.x;
        npc.z = to.z;
        npc.speed = dt > 0 ? Math.min(pace, moved / dt) : 0;
        npc.facing = turnToward(npc.facing, Math.atan2(dx, dz), 4.5 * dt);
        npc.locomotion = "walk";
        return true;
      }
      beh.seatPhase = "sitting";
    }

    if (beh.seatPhase === "sitting" && beh.seat) {
      beh.seatSec -= dt;
      npc.speed = 0;
      npc.facing = turnToward(npc.facing, beh.seat.facing, 4.5 * dt);
      npc.locomotion = "idle";
      beh.act = { kind: "sit", seat: beh.seat };
      if (beh.seatSec <= 0) {
        beh.seatPhase = "rising";
        beh.seatSec = 1.6;
      }
      return true;
    }

    if (beh.seatPhase === "rising") {
      beh.seatSec -= dt;
      npc.speed = 0;
      npc.locomotion = "wait";
      beh.act = null;
      if (beh.seatSec <= 0) {
        beh.seatPhase = "leaving_seat";
        beh.seatSec = 10;
      }
      return true;
    }

    if (beh.seatPhase === "leaving_seat" && beh.seatFrom) {
      beh.seatSec -= dt;
      const dx = beh.seatFrom.x - npc.x;
      const dz = beh.seatFrom.z - npc.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.12 && beh.seatSec > 0) {
        const pace = profile.walkSpeed * 0.72;
        const step = Math.min(d, pace * dt);
        const to = resolveFullCollision(
          npc.x,
          npc.z,
          npc.x + (dx / d) * step,
          npc.z + (dz / d) * step,
          this.navMap,
          NPC_COLLISION_RADIUS,
          FURNITURE_BODY_RADIUS,
          DEFAULT_STREET_OBSTACLE_INDEX,
        );
        const moved = Math.hypot(to.x - npc.x, to.z - npc.z);
        if (moved >= step * 0.15) {
          npc.x = to.x;
          npc.z = to.z;
          npc.speed = dt > 0 ? Math.min(pace, moved / dt) : 0;
          npc.facing = turnToward(npc.facing, Math.atan2(dx, dz), 4.5 * dt);
          npc.locomotion = "walk";
          return true;
        }
      }
      beh.seatPhase = "none";
      beh.seat = null;
      beh.seatFront = null;
      beh.seatFrom = null;
      beh.seatCooldownSec = 45;
      return false;
    }

    beh.seatPhase = "none";
    return false;
  }

  private stepNamedFightReaction(
    npc: SimNpcState,
    profile: SimNpcProfile,
    beh: NpcStreetBehavior,
    dt: number,
  ): boolean {
    const fight = this.activeStreetFight;
    if (!fight || fight.ids[0] === npc.id || fight.ids[1] === npc.id) {
      if (beh.fightKey) {
        beh.fightKey = null;
        if (beh.fightRole === "watch" || beh.fightRole === "hold_back" || beh.fightRole === "step_in") {
          beh.fightLingerSec = this.rng.range(1.2, 2.6);
        }
        beh.fightRole = "none";
      }
      if (beh.fightLingerSec > 0) {
        beh.fightLingerSec = Math.max(0, beh.fightLingerSec - dt);
        npc.speed = 0;
        npc.locomotion = "wait";
        beh.act = { kind: "watch" };
        return true;
      }
      return false;
    }

    const fd = Math.hypot(npc.x - fight.x, npc.z - fight.z);
    if (fd > 16.5) {
      if (beh.fightKey === fight.key) {
        beh.fightKey = null;
        beh.fightRole = "none";
      }
      return false;
    }

    // Abort bench sitting cleanly if a fight breaks out nearby.
    if (beh.seatPhase !== "none") {
      beh.seatPhase = "none";
      beh.seat = null;
      beh.seatFront = null;
      beh.seatFrom = null;
    }

    if (beh.fightKey !== fight.key) {
      beh.fightKey = fight.key;
      const bp = this.behavioralProfiles.get(npc.id);
      const isSteward = bp?.classification === "steward" || profile.classification === "steward";
      const lawful = profile.canonicalTraits?.lawful ?? 50;
      const cautious = isSteward || profile.traits.caution >= 62 || lawful >= 72;
      const canStepIn =
        !fight.isPlayerFight &&
        fight.situationId !== null &&
        fd < 8.5 &&
        npc.goal.priority < BEHAVIOR_PRIORITY.narrativeObligation &&
        npc.goal.activity !== "work_shift";

      if (cautious && !canStepIn) {
        beh.fightRole = "avoid";
        beh.fightBackSec = fd < 8.0 ? this.rng.range(0.8, 1.5) : 0;
      } else if (canStepIn && (profile.traits.sociability >= 68 || (profile.traits.caution >= 45 && lawful >= 52))) {
        beh.fightRole = "hold_back";
      } else if (cautious) {
        beh.fightRole = "avoid";
        beh.fightBackSec = fd < 8.0 ? this.rng.range(0.8, 1.5) : 0;
      } else {
        beh.fightRole = "watch";
      }
    }

    // Report named NPC observation/intervention back to the active emergent situation (for Astra's detectives).
    if (fight.situationId && this.streetCrowd) {
      const response =
        beh.fightRole === "hold_back"
          ? "held_back"
          : beh.fightRole === "step_in"
            ? "stepped_in"
            : beh.fightRole === "avoid"
              ? "left"
              : "watched";
      this.streetCrowd.recordExternalWitness(
        {
          id: npc.id,
          isNamed: true,
          kind: npc.affiliation ?? "named",
          affiliation: npc.affiliation,
          x: npc.x,
          z: npc.z,
          heading: npc.facing,
          response,
        },
        0, // The crowd already counts how long they have been looking.
        this.clock.minuteOfDay / 60,
      );
    }

    const toFight = Math.atan2(fight.x - npc.x, fight.z - npc.z);

    // 1. Peacemaker named NPC stepping up to hold someone back in an emergent non-player situation.
    if (beh.fightRole === "hold_back") {
      const idealDist = 2.45;
      npc.facing = turnToward(npc.facing, toFight, 4.5 * dt);
      if (Math.abs(fd - idealDist) > 0.35) {
        const sign = fd > idealDist ? 1 : -1;
        const step = Math.min(Math.abs(fd - idealDist), profile.walkSpeed * 0.72 * dt);
        const dirX = ((fight.x - npc.x) / (fd || 1)) * sign;
        const dirZ = ((fight.z - npc.z) / (fd || 1)) * sign;
        const to = resolveFullCollision(
          npc.x,
          npc.z,
          npc.x + dirX * step,
          npc.z + dirZ * step,
          this.navMap,
          NPC_COLLISION_RADIUS,
          FURNITURE_BODY_RADIUS,
          DEFAULT_STREET_OBSTACLE_INDEX,
        );
        const moved = Math.hypot(to.x - npc.x, to.z - npc.z);
        npc.x = to.x;
        npc.z = to.z;
        npc.speed = dt > 0 ? Math.min(profile.walkSpeed * 0.72, moved / dt) : 0;
        npc.locomotion = npc.speed > 0.15 ? "walk" : "interact";
      } else {
        npc.speed = 0;
        npc.locomotion = "interact";
      }
      beh.act = fight.isHands ? { kind: "backoff" } : { kind: "talk", speaks: true };
      return true;
    }

    // 2. Watching named NPC: keep safe 4.2..9.8 m ring, back away if too close, never walk through!
    if (beh.fightRole === "watch") {
      npc.facing = turnToward(npc.facing, toFight, 4.5 * dt);
      if (fd < 4.2) {
        const awayX = (npc.x - fight.x) / (fd || 1);
        const awayZ = (npc.z - fight.z) / (fd || 1);
        const step = Math.min(4.4 - fd, profile.walkSpeed * 0.72 * dt);
        const to = resolveFullCollision(
          npc.x,
          npc.z,
          npc.x + awayX * step,
          npc.z + awayZ * step,
          this.navMap,
          NPC_COLLISION_RADIUS,
          FURNITURE_BODY_RADIUS,
          DEFAULT_STREET_OBSTACLE_INDEX,
        );
        const moved = Math.hypot(to.x - npc.x, to.z - npc.z);
        npc.x = to.x;
        npc.z = to.z;
        npc.speed = dt > 0 ? Math.min(profile.walkSpeed * 0.72, moved / dt) : 0;
        npc.locomotion = "wait";
        beh.act = { kind: "backoff" };
        return true;
      }
      if (fd <= 10.2) {
        npc.speed = 0;
        npc.locomotion = "wait";
        beh.act = { kind: "watch" };
        return true;
      }
      // Walking toward the fight from 10.2..16.5 m: pause at the edge instead of marching into it.
      if (npc.pathIndex < npc.path.length) {
        const nextWp = this.navIndex.nodeById.get(npc.path[npc.pathIndex]!);
        if (nextWp && Math.hypot(nextWp.x - fight.x, nextWp.z - fight.z) < fd - 0.5) {
          npc.speed = 0;
          npc.locomotion = "wait";
          beh.act = { kind: "watch" };
          return true;
        }
      }
      return false;
    }

    // 3. Cautious / steward named NPC: back away briefly if close, then step clear to >= 11 m.
    if (beh.fightRole === "avoid") {
      if (beh.fightBackSec > 0) {
        beh.fightBackSec = Math.max(0, beh.fightBackSec - dt);
        npc.facing = turnToward(npc.facing, toFight, 4.5 * dt);
        const awayX = (npc.x - fight.x) / (fd || 1);
        const awayZ = (npc.z - fight.z) / (fd || 1);
        const step = profile.walkSpeed * 0.65 * dt;
        const to = resolveFullCollision(
          npc.x,
          npc.z,
          npc.x + awayX * step,
          npc.z + awayZ * step,
          this.navMap,
          NPC_COLLISION_RADIUS,
          FURNITURE_BODY_RADIUS,
          DEFAULT_STREET_OBSTACLE_INDEX,
        );
        const moved = Math.hypot(to.x - npc.x, to.z - npc.z);
        npc.x = to.x;
        npc.z = to.z;
        npc.speed = dt > 0 ? Math.min(profile.walkSpeed * 0.65, moved / dt) : 0;
        npc.locomotion = "wait";
        beh.act = { kind: "backoff" };
        return true;
      }
      if (fd < 11.2) {
        const awayX = (npc.x - fight.x) / (fd || 1);
        const awayZ = (npc.z - fight.z) / (fd || 1);
        const pace = profile.walkSpeed * 1.15;
        const step = Math.min(11.4 - fd, pace * dt);
        const to = resolveFullCollision(
          npc.x,
          npc.z,
          npc.x + awayX * step,
          npc.z + awayZ * step,
          this.navMap,
          NPC_COLLISION_RADIUS,
          FURNITURE_BODY_RADIUS,
          DEFAULT_STREET_OBSTACLE_INDEX,
        );
        const moved = Math.hypot(to.x - npc.x, to.z - npc.z);
        if (moved > 1e-3) {
          npc.x = to.x;
          npc.z = to.z;
          npc.speed = dt > 0 ? Math.min(pace, moved / dt) : 0;
          npc.facing = turnToward(npc.facing, Math.atan2(awayX, awayZ), 4.5 * dt);
          npc.locomotion = "walk";
          return true;
        }
        // Cornered against a wall: keep hands up and stay out of the fight.
        npc.speed = 0;
        npc.facing = turnToward(npc.facing, toFight, 4.5 * dt);
        npc.locomotion = "wait";
        beh.act = { kind: "backoff" };
        return true;
      }
      // Safe distance >= 11.2 m: if normal path heads back into the fight, hold clear until it ends.
      if (npc.pathIndex < npc.path.length) {
        const nextWp = this.navIndex.nodeById.get(npc.path[npc.pathIndex]!);
        if (nextWp && Math.hypot(nextWp.x - fight.x, nextWp.z - fight.z) < 10.5) {
          npc.speed = 0;
          npc.facing = turnToward(npc.facing, toFight, 4.5 * dt);
          npc.locomotion = "wait";
          beh.act = { kind: "watch" };
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Lazily initialized unified simulation for unnamed street pedestrians (G6 Stages 1–5).
   * Shares live `blockDanger` (faction diplomacy, regional tension, local incidents) with
   * named NPCs. Unnamed people never enter `peopleHere`, `peopleNear`, or saved checkpoints.
   */
  getStreetCrowd(): StreetCrowdSim {
    if (!this.streetCrowd) {
      this.streetCrowd = new StreetCrowdSim({
        seed: (this.seed ^ 0x517cc1b7) >>> 0,
        dangerField: this.blockDanger,
        smartRegistry: this.smartPlaces,
        wordLedger: this.streetWord,
      });
      // Restoring history must never file a new incident. Queue only newly
      // completed scenes until stepPatrol has the current campaign checkpoint.
      this.streetCrowd.onSituationResolved = scene => {
        this.pendingScenes.push(scene);
        if (this.pendingScenes.length > 32) this.pendingScenes.shift();
      };
      if (this.restoredSituationRecords.length > 0) {
        this.streetCrowd.restoreSituationRecords(this.restoredSituationRecords);
      }
    }
    return this.streetCrowd;
  }

  private pendingScenes: SituationRecord[] = [];
  private patrol?: PatrolNetwork;
  private police?: Police;
  private proofStarted = false;
  /** Guns out in a street encounter: officers hold back until it is over. */
  gunsOut = false;
  stepPatrol(state: GameState, player: {x:number; z:number}, proof: boolean) {
    const network = this.patrol ??= new PatrolNetwork(this.navMap, this.navIndex);
    const p = this.police = network.restore(state);
    const now = policeTime(state);
    if (!this.pendingScenes.length && p.at >= now && p.lastEvent === (state.events.at(-1)?.id ?? null)) return p;
    const crowd = this.getStreetCrowd();
    const walkers = crowd.getStreetPeople();
    network.gunsOut = this.gunsOut;
    const people = [...walkers, ...this.npcs.filter(n=>!n.isIndoors).map(n=>({id:n.id,x:n.x,z:n.z,heading:n.facing}))];
    const bodies = [...people,{...player,id:state.playerId}];
    network.advance(p, now, bodies, [...bodies, ...p.officers.filter(o=>o.duty!=="off" && o.duty!=="injured")]);
    for (const scene of this.pendingScenes) observeSituation(p, scene);
    this.pendingScenes.length = 0;
    observeEvents(state,p,this.navIndex,player,people,this.gunsOut);
    const demonstrate = proof && !this.proofStarted && now>=4 && p.calls.length===0;
    if (demonstrate || now>=p.nextFight) {
      // Two strangers with a reason (rivals, one corner, a rough block late), never friends out together. The distances and
      // `doing` are what streetDispute accepts.
      // One fight at a time on a block: not while the crowd has its own going (Stage 5).
      const cause = demonstrate || crowd.getActiveSituation() ? null : selectStreetDisputePair(walkers.filter(w=>w.doing==="walk"), this.blockDanger, this.clock.minuteOfDay/60, player,
        { minPairDist: 0.55, maxPairDist: 1.45, losCheck: (ax,az,bx,bz)=>!edgeBlocked(ax,az,bx,bz,0.04) });
      const pair = demonstrate ? crowd.stageDispute(player, 6) : cause ? [cause.a,cause.b] : [];
      streetDispute(state,p,pair,people,player,demonstrate);
      if (p.fight) this.proofStarted=true;
    }
    return p;
  }

  /**
   * Advances unnamed street people around the player in the same physical world as named NPCs.
   * Returns the unnamed `StreetPerson[]` list so Claude's `crowd.ts` can render them directly.
   */
  stepStreetCrowd(dt: number, ctx: StreetCrowdContext): readonly StreetPerson[] {
    const crowd = this.getStreetCrowd();
    const extras: StreetBody[] = [];
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i]!;
      if (n.isIndoors) continue;
      extras.push({
        id: n.id,
        kind: n.affiliation ?? "named",
        x: n.x,
        z: n.z,
        vx: Math.sin(n.facing) * n.speed,
        vz: Math.cos(n.facing) * n.speed,
        radius: 0.34,
      });
    }
    if (ctx.extraBodies) {
      for (let i = 0; i < ctx.extraBodies.length; i++) {
        extras.push(ctx.extraBodies[i]!);
      }
    }
    const result = crowd.step(dt, {
      ...ctx,
      day: ctx.day ?? this.clock.engineDay,
      minuteOfDay: ctx.minuteOfDay ?? this.clock.minuteOfDay,
      extraBodies: extras,
      fight: ctx.fight ?? this.police?.fight,
    });

    // Feed live player fistfights, police disputes, and emergent situations into named NPCs
    // so named characters react instead of walking straight through a fight.
    if (ctx.fight) {
      this.setActiveStreetFight(ctx.fight, { isPlayerFight: true, isHands: true, situationId: null });
    } else if (this.police?.fight) {
      this.setActiveStreetFight(this.police.fight, { isPlayerFight: false, isHands: true, situationId: null });
    } else {
      const activeSit = crowd.getActiveSituation();
      if (activeSit && (activeSit.phase === "escalating" || (activeSit.phase === "climax" && activeSit.outcome !== "talked_down"))) {
        this.setActiveStreetFight(
          { ids: [activeSit.instigatorId, activeSit.targetId], x: activeSit.x, z: activeSit.z },
          { isPlayerFight: false, isHands: activeSit.isHands, situationId: activeSit.id },
        );
      }
    }

    return result;
  }

  /** Returns active unnamed street people only (never includes canonical named NPCs). */
  getUnnamedStreetPeople(): readonly StreetPerson[] {
    return this.streetCrowd ? this.streetCrowd.getStreetPeople() : [];
  }

  /**
   * Unified per-frame `StreetPerson` view combining outdoor named NPCs (interpolated by `alpha`)
   * and active unnamed street walkers. Zero steady-state allocations.
   */
  getStreetPeople(alpha = 1): readonly StreetPerson[] {
    const t = Math.max(0, Math.min(1, alpha));
    this.streetPeopleOut.length = 0;

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i]!;
      if (npc.isIndoors) continue;
      let snap = this.namedStreetSnapshots.get(npc.id);
      if (!snap) {
        let lookHash = 0x811c9dc5;
        for (let k = 0; k < npc.id.length; k++) {
          lookHash = Math.imul(lookHash ^ npc.id.charCodeAt(k), 16777619) >>> 0;
        }
        const kind: StreetPersonKind = npc.affiliation ?? "named";
        snap = {
          id: npc.id,
          characterId: npc.id,
          kind,
          look: lookHash,
          x: npc.x,
          z: npc.z,
          heading: npc.facing,
          speed: npc.speed,
          doing: "wait",
          provenance: {
            originLabel: npc.homeDestinationId,
            destinationLabel: npc.goal.destinationLabel,
            reason: npc.goal.reason,
            originNodeId: npc.homeNodeId,
            destinationNodeId: npc.goal.targetNodeId,
          },
        };
        this.namedStreetSnapshots.set(npc.id, snap);
      }

      const beh = this.npcStreetBehavior.get(npc.id);
      const x = npc.prevX + (npc.x - npc.prevX) * t;
      const z = npc.prevZ + (npc.z - npc.prevZ) * t;
      let diff = npc.facing - npc.prevFacing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      snap.x = x;
      snap.z = z;
      snap.heading = npc.prevFacing + diff * t;
      snap.speed = npc.speed;
      snap.kind = npc.affiliation ?? "named";
      snap.doing = mapNpcActivityToStreetDoing(npc, beh);
      snap.act = beh?.act ?? undefined;
      snap.withIds = npc.goal.partnerId ? [npc.goal.partnerId] : undefined;
      if (snap.provenance) {
        snap.provenance.destinationLabel = npc.goal.destinationLabel;
        snap.provenance.reason = npc.goal.reason;
        snap.provenance.destinationNodeId = npc.goal.targetNodeId;
      }
      this.streetPeopleOut.push(snap);
    }

    if (this.streetCrowd) {
      const unnamed = this.streetCrowd.getStreetPeople();
      for (let i = 0; i < unnamed.length; i++) {
        this.streetPeopleOut.push(unnamed[i]!);
      }
    }

    for(const o of this.police?.officers ?? []) {
      if(o.duty==="off" || o.duty==="injured")continue;
      this.streetPeopleOut.push({id:o.id, kind:"police", look:o.experience, x:o.x, z:o.z, heading:o.heading, speed:o.speed,
        doing:o.speed>2.2?"run":o.speed>.1?"walk":"wait", police:{role:o.role,duty:o.duty,equipment:o.equipment,destination:o.destination}});
    }
    return this.streetPeopleOut;
  }
}

function mapNpcActivityToStreetDoing(
  npc: SimNpcState,
  beh?: NpcStreetBehavior,
): StreetPersonActivity {
  if (beh?.seatPhase === "sitting") return "sit";
  if (beh?.carryKind && beh.carrySec > 0 && npc.locomotion !== "run") {
    return beh.carryKind;
  }
  if (beh?.act?.kind === "watch" || beh?.act?.kind === "backoff") return "wait";
  if (beh?.act?.kind === "talk") return "talk";
  if (npc.locomotion === "run") {
    return npc.goal.activity === "react_disturbance" ? "flee" : "run";
  }
  if (npc.locomotion === "walk" || npc.locomotion === "turn") return "walk";
  switch (npc.goal.activity) {
    case "social_chat":
    case "player_talk":
      return "talk";
    case "work_shift":
      return "work";
    case "shop_errand":
      return "browse";
    case "post_up":
      return "post_up";
    case "react_disturbance":
      return "flee";
    default:
      return "wait";
  }
}

