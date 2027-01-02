// Unified deterministic simulation for unnamed street people (G6 Stages 1–3).
//
// Stage 1: Real origin->destination A* trips, corridor-diverse routing, full sidewalk width,
// smooth passing & overtaking (with eased turnRate — zero shivering), side-by-side walking
// friend pairs, rare personal mid-block cuts, and zero-collision avoidance of walls, fences,
// poles, trees, palms, hydrants, and bins (including while fleeing).
//
// Stage 2: Every person belongs somewhere (home door, workplace/errand place, real reason),
// follows World Clock V3 rhythms (morning rush, midday errands, dusk porches, thin 3 AM night),
// steps indoors through real doors and re-emerges from the same door with the same identity,
// and populates all seven built districts (Reservoir, Southside, Rio Gabriel, The Nawf,
// Downtown, South-West, South-East) including elevated stairs/stoops via streetHeight().
//
// Stage 3: Distinct hood & micro-street demographics, swappable block-level gang turf and
// dynamic moving danger (BlockDangerField), unaffiliated civilian rough-block avoidance
// (unless living, working, or visiting family there), live faction diplomacy for unnamed gang
// members, grounded unhoused/hustler routines, plus PR #283 seams (fight watching/avoidance
// and patrol corner-clearing; never spawns unnamed "police").
//
// Unnamed people NEVER enter Codex's `peopleHere` and are NOT persisted in campaign saves.
import type { FactionId } from "../core/GameState";
import { streetHeight } from "../strip/centralMap";
import { DISTRICT_FRAMES, inBounds, type GeoDistrictId } from "../strip/cityGeography";
import { districtAt } from "../strip/districts";
import { seatsNear } from "../strip/benches";
import { STATIONS, stationOf, type Station } from "../strip/stations";
import { edgeBlocked, PASSERSBY_NAV_MAP } from "../strip/navMap";
import {
  BlockDangerField,
  geoDistrictToZoneId,
  type PersonSafetyContext,
} from "./blockDanger";
import {
  factionOfStreetKind,
  isOrdinaryCivilianKind,
  pickHoodStreetKind,
  type TurfBlock,
} from "./hoodProfiles";
import { SeededRng } from "./rng";
import {
  buildNavGraphIndex,
  createPersonalRouteModifier,
  findNavPath,
  type NavGraphIndex,
} from "./pathfinding";
import {
  FURNITURE_BODY_RADIUS,
  MIN_PERSON_SEPARATION,
  resolveCrowdBodySeparation,
  resolveFullCollision,
  shortestAngleDelta,
  stepPedestrianLocomotion,
  turnAngleToward,
  type SeparableBody,
} from "./locomotion";
import {
  findLocalEscapeRoute,
  isSegmentClearOfWorld,
  segmentCrossesCityRoad,
  type EscapePoint,
} from "./localEscape";
import {
  DEFAULT_CITY_PLACE_INDEX,
  isPlaceOpen,
  type CityPlace,
  type CityPlaceIndex,
  type CityPlaceRole,
} from "./streetDoors";
import {
  desiredNeedsFor,
  NAWF_STATION_COORDS,
  NAWF_STATION_PLATFORM_NODE,
  NAWF_STATION_PLATFORM_PLACE_ID,
  SmartPlaceRegistry,
} from "./citySmartObjects";
import { PickupGame, type Move } from "./pickupGame";
import { buildStreetScenes, sceneGoing, sceneSize, type StreetScene } from "./streetScenes";
import {
  chooseSituationOutcome,
  createActiveSituation,
  findSituationTrigger,
  isPointOnCityRoad,
  nextSituationCooldownSec,
  recordSituationObservations,
  snapshotSituationRecord,
  stepSituationFistChoreography,
  toActiveSituationView,
  type ActiveSituationState,
  type ActiveSituationView,
  type SituationCandidateActor,
  type SituationObserverInput,
  type SituationRecord,
  type WitnessResponse,
} from "./streetSituations";
import {
  StreetWordLedger,
  streetPersonMemoryKey,
  toCampaignMinutes,
} from "./streetWord";
import {
  DEFAULT_STREET_OBSTACLE_INDEX,
  touchesStreetObstacle,
  type StreetObstacleIndex,
} from "./streetObstacles";
import type { NavEdge, NavMap, NavNode } from "./types";
import type { HeldPerson,
  StreetAct,
  StreetBall,
  StreetBody,
  StreetCrowdContext,
  StreetFight,
  StreetPerson,
  StreetPersonActivity,
  StreetPersonKind,
} from "./streetTypes";

const NEAREST_OFF_CAM = 24;
const FARTHEST_SPAWN = 64;
const NEAREST_ON_CAM = 46;
const LEFT_BEHIND = 28;
const UNSEEN_DESPAWN_SEC = 5;
const GONE_DIST = 74;
/** Off camera and at least this far (m): a person can go without the player catching it by turning round. */
const UNWATCHED_DIST = 12;
const SCARED_RADIUS = 26;
const FLEE_DURATION_SEC = 6.0;
const FIGHT_REACT_RADIUS = 16;
const FIGHT_WATCH_MIN_DIST = 4.4;
const FIGHT_WATCH_MAX_DIST = 9.5;
const PATROL_CLEAR_RADIUS = 18;
/** How long a crew member or hustler holds a corner. */
const POST_UP_MIN_SEC = 25;
const POST_UP_MAX_SEC = 70;
/** Share of crew members and hustlers, on ground they can hold, who are already posted up when the player comes by. */
const POSTED_SHARE = 0.4;
const MAX_INDOOR_TRACKED = 36;
const TRAIN_ARRIVAL_RADIUS = 78;
/** Somebody who took a train, until they get off it: seconds to get going, metres a second after that, and how long they are remembered. */
const RIDE_START_SEC = 14, RIDE_SPEED = 13, RIDE_KEPT_SEC = 240, MAX_RIDERS = 40;
interface Rider { kind: StreetPersonKind; look: number; from: string; to: string; sec: number }
/** Nearer than this, with the platform on camera, the player would see someone appear or vanish. */
const STATION_WATCH_DIST = 28;
/** A rider who can't leave unseen for this long gives up on the train and walks back down. */
const TRAIN_PATIENCE_SEC = 40;
/** Elbow room between two people standing at the same stop, in metres. */
const STAND_GAP = 0.85;
/** How far someone walks from a park's or a plaza's stopping place to a free bench seat, and how long they stay on it. */
const SEAT_REACH = 7.5;
const SEAT_SEC = [32, 75] as const;
/** Someone passing a free bench this close may sit down for a while: the chance, once a trip. */
const REST_REACH = 4;
const REST_CHANCE: Partial<Record<StreetPersonKind, number>> = { elder: 0.4, unhoused: 0.4, resident: 0.18, shopper: 0.18, youth: 0.12, worker: 0.1, commuter: 0.05 };

/** Share of the people out who can be staying put in a scene (streetScenes.ts), and how often scenes are looked over. */
const SCENE_SHARE = 0.38;
const SCENE_EVERY_SEC = 0.4;
const SCENE_RANGE = 58;
const SCENE_STAY_SEC = [50, 130] as const;
/** Someone passing a scene with room in it may stop there: how near, and the chance, once a scene. */
const JOIN_REACH = 5;
const JOIN_CHANCE = 0.3;

/** Minimum straight-line trip distance (m) so walkers actually traverse blocks. */
const MIN_TRIP_DIST = 26;
const MAX_TRIP_DIST = 132;

type WalkerPhase =
  | "walking"
  | "entering_door"
  | "indoors"
  | "exiting_door"
  | "queueing"
  | "using_spot"
  | "boarding_train"
  | "scene";
type FightReaction = "none" | "watch" | "avoid";

export interface IndoorWalkerInfo {
  id: string;
  kind: StreetPersonKind;
  look: number;
  placeId: string;
  placeLabel: string;
  remainingSec: number;
}

export interface TrainCommuterStats {
  arrived: number;
  departed: number;
}

/** A scene near the player, and who has which post. */
interface LiveScene {
  scene: StreetScene;
  /** Which posts can be stood on, and whether they can be walked to: somebody at one that can't only comes and goes out of sight. */
  usable: ("walk" | "fixed" | null)[];
  people: (StreetWalker | null)[];
  want: number;
  game: PickupGame | null;
  moves: Map<string, Move>;
}

interface StreetWalker {
  id: string;
  /** Staying put in a scene: on the way there, there, or going back to `sceneFrom`. */
  scene: LiveScene | null;
  sceneStep: "coming" | "there" | "leaving";
  sceneSec: number;
  sceneFrom: { x: number; z: number };
  /** Getting up off a step, a stool or a wall before they walk. */
  sceneRise: number;
  /** Points still to pass on the way out. */
  sceneWay: { x: number; z: number }[];
  /** They stopped on the way somewhere: the trip goes on afterwards. */
  sceneOnWay: boolean;
  /** The last scene they thought about stopping at. */
  sceneSeen: string | null;
  sceneLookSec: number;
  act: StreetAct;
  /** Backing away from a fight before turning to go, seconds left. */
  backSec: number;
  kind: StreetPersonKind;
  affiliation: FactionId | null;
  look: number;
  walkSpeed: number;
  runSpeed: number;
  /** Personal lateral sidewalk preference in [-0.9, 0.9]. */
  preferredLaneNorm: number;
  currentLane: number;
  turnRate: number;
  /** 0..1 trait governing rare personal mid-block crossings and fight watching. */
  boldness: number;
  /** Persistent life anchors & local ties for this person while in the active neighborhood (Stages 2–4). */
  homePlaceId: string | null;
  workPlaceId: string | null;
  homeBlockId: string | null;
  workBlockId: string | null;
  visitTieBlockId: string | null;
  currentBlockId: string;
  hasLocalTie: boolean;
  hurryingThroughDanger: boolean;
  dangerSpeedMult: number;
  safetyCheckCooldownSec: number;
  phase: WalkerPhase;
  activePlace: CityPlace | null;
  doorPhaseSec: number;
  indoorSec: number;
  /** Stage 4 smart-object usage, shop queue, post-exit carry/eat, and Nawf Ave Station train boarding. */
  useActivity: StreetPersonActivity;
  useSec: number;
  queueSec: number;
  queueRetrySec: number;
  carryActivity: "carry" | "eat" | null;
  carrySec: number;
  pendingDepart: boolean;
  /** Where they stand at a busy stop, beside whoever is already there. */
  stand: { x: number; z: number } | null;
  /** On a bench: going to the seat and in it, standing up, or walking back to where they came from (`seatFrom`). */
  seat: "taken" | "rising" | "leaving" | null;
  seatFrom: { x: number; z: number } | null;
  /** Sat down on the way somewhere: the trip goes on afterwards. */
  resting: boolean;
  /** The trip they last thought about sitting down on, and seconds until they look for a bench again. */
  restTrip: number;
  restLookSec: number;
  /** The way to face once there. */
  faceTo: number | null;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  heading: number;
  speed: number;
  doing: StreetPersonActivity;
  path: string[];
  pathIndex: number;
  originNodeId: string;
  destinationNodeId: string;
  originLabel: string;
  destinationLabel: string;
  reason: string;
  tripSeq: number;
  partnerId?: string;
  companionSide?: number;
  pauseSec: number;
  postUpSec: number;
  patrolClearSec: number;
  fightWatchSec: number;
  fightReaction: FightReaction;
  activeFightKey: string | null;
  fleeSec: number;
  unseenSec: number;
  midBlockCooldownSec: number;
  /** Active personal mid-block crossing target (bypasses graph corner when chosen). */
  jaywalkTarget: { x: number; z: number; resumeNodeId: string; resumeIndex: number } | null;
  /** Ordered off-graph waypoints leading out of a fenced lot/court/yard/park onto `path[0]`. */
  escapeWay: EscapePoint[];
  /** Segment start point for the active `escapeWay[0]` leg. */
  escapeFrom: EscapePoint;
  stallSec: number;
  /** Seconds spent pushing against a wall or fence on the current leg. */
  wallPushSec: number;
  /** Most recent waypoint node that proved blocked (temporarily avoided on immediate replan). */
  blockedNodeId: string | null;
  blockedNodeSec: number;
  /** Pre-allocated output snapshot reused every frame. */
  snapshot: StreetPerson;
}

const WATCHING: StreetAct = { kind: "watch" };
/** As long as crowd.ts takes to get somebody up and a step away. */
const RISE_SEC = 2.3;
const DUCKING: StreetAct = { kind: "duck" };

const BODY_CELL = 16;
const bodyCellKey = (cx: number, cz: number) => cx * 4096 + cz;

/** Longest a walk between the doorway and the sidewalk may take: City Hall's steps are 6 m, a shop's sill half a metre. */
const doorTimeLimit = (p: CityPlace, walkSpeed: number) =>
  2.4 + Math.hypot(p.doorX - p.x, p.doorZ - p.z) / (walkSpeed * 0.6);

const holdsCorner = (kind: StreetPersonKind) => kind === "hustler" || kind === "youth" || factionOfStreetKind(kind) !== null;

function isPoliceBody(b: StreetBody): boolean {
  if (b.kind === "police") return true;
  if (!b.id) return false;
  // Vesper's roster ids (PoliceState): "officer-<unit>".
  return b.id.startsWith("officer-");
}

function nodeLabel(n: NavNode, placeIndex?: CityPlaceIndex): string {
  const place = placeIndex?.byNavNodeId.get(n.id);
  if (place) return place.label;
  if (n.street) return n.street;
  if (n.locationId) return n.locationId;
  return "sidewalk";
}

/** Clock-driven activity factor [0.18..1.0] so streets swell by day and thin out at 3 AM. */
export function clockCrowdScale(hourOfDay: number, hood: GeoDistrictId): number {
  const h = ((hourOfDay % 24) + 24) % 24;
  if (h >= 9 && h < 18) return 1.0;
  if (h >= 6 && h < 9) {
    // Morning rush ramp: 0.65 at 06:00 (when a new game starts) -> 1.0 by 09:00.
    return 0.65 + ((h - 6) / 3) * 0.35;
  }
  if (h >= 18 && h < 22) {
    // Dusk / evening wind-down (Downtown empties faster after office hours; Rio stays lively on porches/plaza).
    const t = (h - 18) / 4;
    const end = hood === "downtown" ? 0.30 : hood === "rio" ? 0.64 : hood === "nawf" ? 0.48 : 0.54;
    return 0.92 - t * (0.92 - end);
  }
  // Deep night (22:00..06:00): thin, purposeful night crowd.
  if (hood === "downtown") return 0.18;
  if (hood === "nawf") return 0.25;
  return 0.28;
}

function preferredRolesForClock(hourOfDay: number, kind: StreetPersonKind): readonly CityPlaceRole[] {
  const h = ((hourOfDay % 24) + 24) % 24;
  if (kind === "hustler") {
    return h >= 20 || h < 5 ? ["hangout", "nightlife", "shop"] : ["hangout", "shop", "food"];
  }
  if (kind === "unhoused") {
    return h >= 21 || h < 6 ? ["hangout", "transit"] : ["hangout", "food", "civic", "transit"];
  }
  if (factionOfStreetKind(kind) !== null) {
    if (h >= 22 || h < 5.5) return ["hangout", "home", "nightlife", "food"];
    if (h >= 14 && h < 22) return ["hangout", "food", "shop", "home"];
    return ["food", "hangout", "shop", "home"];
  }
  if (h >= 22 || h < 5.5) {
    if (kind === "worker") return ["work", "home", "transit"];
    return ["home", "home", "nightlife", "transit", "food"];
  }
  if (h >= 5.5 && h < 9.5) {
    if (kind === "worker" || kind === "commuter") return ["work", "transit", "food", "civic"];
    return ["food", "shop", "work", "service", "home"];
  }
  if (h >= 9.5 && h < 14.5) {
    if (kind === "shopper") return ["shop", "food", "service"];
    if (kind === "worker") return ["work", "food", "civic", "service"];
    if (kind === "elder") return ["food", "service", "civic", "hangout", "home"];
    return ["shop", "food", "service", "work", "civic"];
  }
  if (h >= 14.5 && h < 18.5) {
    if (kind === "youth") return ["hangout", "food", "shop", "home"];
    if (kind === "worker" || kind === "commuter") return ["home", "food", "shop", "transit"];
    return ["home", "shop", "service", "food", "hangout"];
  }
  // Evening 18:30..22:00
  if (kind === "youth") return ["hangout", "food", "home", "nightlife"];
  return ["home", "home", "food", "hangout", "nightlife", "shop"];
}

function tripReason(
  dest: CityPlace | null,
  fromPlace: CityPlace | null,
  hourOfDay: number,
  kind: StreetPersonKind,
  asPair: boolean,
  destBlockLabel?: string,
  tieKind?: "home" | "work" | "visit" | null,
): string {
  const h = ((hourOfDay % 24) + 24) % 24;
  if (kind === "unhoused") {
    if (dest?.role === "food" || dest?.role === "civic") return `stopping by ${dest.label} for a warm meal`;
    if (dest?.role === "hangout") return `resting near ${dest.label}`;
    return h >= 20 || h < 6
      ? `finding a quiet spot out of the night air${destBlockLabel ? ` near ${destBlockLabel}` : ""}`
      : `walking along ${destBlockLabel ?? "the block"} looking for a quiet spot`;
  }
  if (kind === "hustler") {
    if (dest) return `working the corner near ${dest.label}`;
    return `moving between corners on ${destBlockLabel ?? "the block"}`;
  }
  const gang = factionOfStreetKind(kind);
  if (gang) {
    if (asPair) return `walking the block with a crew mate`;
    if (dest?.role === "hangout") return `linking up at ${dest.label}`;
    if (dest?.role === "home") return `heading back to ${dest.label}`;
    if (dest?.role === "food" || dest?.role === "shop") return `grabbing something at ${dest.label}`;
    return `checking on ${destBlockLabel ?? "the block"}`;
  }
  if (tieKind === "visit") {
    return dest ? `visiting family near ${dest.label}` : `visiting family on ${destBlockLabel ?? "the block"}`;
  }
  if (asPair) {
    if (dest) return `heading to ${dest.label} with a friend`;
    return "walking the block with a friend";
  }
  if (dest) {
    switch (dest.role) {
      case "home":
        if (fromPlace && fromPlace.role !== "home") return `walking home from ${fromPlace.label}`;
        if (h >= 21 || h < 5) return "heading home for the night";
        return "heading back home";
      case "work":
        return h >= 21 || h < 5 ? `walking to a late shift at ${dest.label}` : `heading to work at ${dest.label}`;
      case "food":
        if (h >= 6 && h < 10) return `grabbing breakfast at ${dest.label}`;
        if (h >= 11 && h < 15) return `picking up lunch at ${dest.label}`;
        return `stopping by ${dest.label}`;
      case "shop":
        return `running an errand at ${dest.label}`;
      case "service":
        return `handling an errand at ${dest.label}`;
      case "civic":
        return `visiting ${dest.label}`;
      case "nightlife":
        return `heading out to ${dest.label}`;
      case "transit":
        return h < 12 ? `catching the train at ${dest.label}` : `heading to ${dest.label}`;
      case "hangout":
        return `hanging out at ${dest.label}`;
    }
  }
  if (tieKind === "home") return `heading home on ${destBlockLabel ?? "the block"}`;
  if (tieKind === "work") return `walking to work on ${destBlockLabel ?? "the block"}`;
  if (kind === "commuter") return "commuting through the neighborhood";
  if (kind === "worker") return h >= 17 ? "heading home from a shift" : "walking to a shift";
  if (kind === "elder") return "taking a neighborhood walk";
  return "passing through the block";
}

/**
 * Deterministic simulation engine for unnamed street pedestrians around the player.
 */
let DEFAULT_SCENES: readonly StreetScene[] | null = null;

export class StreetCrowdSim {
  readonly navMap: NavMap;
  readonly navIndex: NavGraphIndex;
  readonly obstacleIndex: StreetObstacleIndex;
  readonly placeIndex: CityPlaceIndex;
  readonly smartRegistry: SmartPlaceRegistry;
  readonly dangerField: BlockDangerField;
  private readonly ownsDangerField: boolean;
  private readonly excludeDowntown: boolean;
  private readonly rng: SeededRng;
  private readonly walkers: StreetWalker[] = [];
  private readonly spawnNodes: NavNode[] = [];
  private readonly edgeLookup = new Map<string, NavEdge>();
  /** Sidewalk nodes indexed into 16 m buckets for fast nearby spawn / destination queries. */
  private readonly spawnGrid = new Map<number, NavNode[]>();
  /** All connected NavNodes (sidewalk, portal/gate, spot, door, porch, crosswalk) indexed into 16 m buckets. */
  private readonly allNodeGrid = new Map<number, NavNode[]>();
  /** Cross-street opposite sidewalk lookup for rare personal mid-block crossings. */
  private readonly ewLinesByZ = new Map<number, NavNode[]>();
  private nextWalkerSeq = 1;
  private spawnCooldownSec = 0;
  private trainArrivalCooldownSec = 2.0;
  private stationWatched = false;
  /** On the trains now. Somebody who boards at one stop walks out of another. */
  private readonly riders: Rider[] = [];
  /** People still to come out of the station the last train stopped at. */
  private trainLoad = 0;
  private readonly trainStats: TrainCommuterStats = { arrived: 0, departed: 0 };

  // Scratch structures reused across frames (zero GC churn on mobile Safari).
  private readonly bodyGrid = new Map<number, StreetBody[]>();
  private readonly nearbyScratch: StreetBody[] = [];
  private readonly allBodiesScratch: StreetBody[] = [];
  /** Where the last fight the police had a call about was. */
  private lastFight: { x: number; z: number; wayX: number; wayZ: number } | null = null;
  private readonly policeScratch: StreetBody[] = [];
  private readonly placeQueryScratch: CityPlace[] = [];
  private readonly nodeQueryScratch: NavNode[] = [];
  private readonly sepBodiesScratch: SeparableBody[] = [];
  private readonly sepWalkersScratch: (StreetWalker | null)[] = [];
  private readonly snapshotOut: StreetPerson[] = [];
  private readonly scenes: readonly StreetScene[];
  private readonly live = new Map<string, LiveScene>();
  private sceneCooldownSec = 0;
  private sceneHour = -1;
  private sceneDay = 0;
  private speakClock = 0;
  private readonly balls: StreetBall[] = [];

  // Stage 5: Emergent street situations (real causes -> build -> turn -> settle + ground-truth witnesses).
  private readonly enableSituations: boolean;
  private readonly sitRng: SeededRng;
  readonly wordLedger: StreetWordLedger;
  private nowCampaignMin = 0;
  private wordSpreadSec = 1.0;
  private gunfireWordCooldownSec = 0;
  private nextGunfireWordSeq = 1;
  private activeSituation: ActiveSituationState | null = null;
  private readonly situationRecords: SituationRecord[] = [];
  private readonly recentSceneSituations = new Map<string, number>();
  private situationCooldownSec = 8.0;
  /** How long the block has been ready for a situation without one starting. */
  private quietSec = 0;
  private situationPollSec = 1.0;
  private nextSituationSeq = 1;
  /** Optional listener notified whenever a situation resolves (used by LivingBlockSim / Stage 5 PR 2). */
  onSituationResolved?: (record: SituationRecord) => void;
  /** Optional extra pair-tension lookup (defaults to Stage 5 PR 2 fallout memory). */
  extraPairTension?: (a: SituationCandidateActor, b: SituationCandidateActor) => number;

  constructor(options?: {
    navMap?: NavMap;
    seed?: number;
    obstacleIndex?: StreetObstacleIndex;
    placeIndex?: CityPlaceIndex;
    smartRegistry?: SmartPlaceRegistry;
    dangerField?: BlockDangerField;
    wordLedger?: StreetWordLedger;
    turfBlocks?: readonly TurfBlock[];
    /** Stage 2 populates Downtown by default (pass true only for legacy Stage 1 comparison). */
    excludeDowntown?: boolean;
    /** Where people stay put (streetScenes.ts). Pass [] for a street where everybody is on their way somewhere. */
    scenes?: readonly StreetScene[];
    /** Stage 5 emergent situations (default true). */
    enableSituations?: boolean;
  }) {
    this.navMap = options?.navMap ?? PASSERSBY_NAV_MAP;
    this.navIndex = buildNavGraphIndex(this.navMap);
    this.obstacleIndex = options?.obstacleIndex ?? DEFAULT_STREET_OBSTACLE_INDEX;
    this.placeIndex = options?.placeIndex ?? DEFAULT_CITY_PLACE_INDEX;
    this.smartRegistry =
      options?.smartRegistry ??
      new SmartPlaceRegistry({ placeIndex: this.placeIndex, obstacleIndex: this.obstacleIndex });
    this.wordLedger = options?.wordLedger ?? new StreetWordLedger();
    if (options?.dangerField) {
      this.dangerField = options.dangerField;
      this.ownsDangerField = false;
    } else {
      this.dangerField = new BlockDangerField({ turfBlocks: options?.turfBlocks });
      this.ownsDangerField = true;
    }
    if (this.ownsDangerField) {
      this.dangerField.setAftermathHeatResolver((x, z) =>
        this.wordLedger.evaluateAftermathHeatAt(x, z, this.nowCampaignMin),
      );
    }
    this.rng = new SeededRng(options?.seed ?? 20261226);
    this.sitRng = new SeededRng(((options?.seed ?? 20261226) ^ 0x517a7e05) >>> 0);

    this.excludeDowntown = options?.excludeDowntown ?? false;
    this.enableSituations = options?.enableSituations ?? true;
    this.situationCooldownSec = this.sitRng.range(6.5, 13.5);
    this.extraPairTension = (a, b) =>
      this.wordLedger.pairFalloutTension(
        streetPersonMemoryKey(a.id, a.isNamed, a.look),
        a.boldness,
        a.affiliation,
        streetPersonMemoryKey(b.id, b.isNamed, b.look),
        b.boldness,
        b.affiliation,
        this.nowCampaignMin,
      );
    this.scenes = options?.scenes ?? (this.placeIndex === DEFAULT_CITY_PLACE_INDEX ? (DEFAULT_SCENES ??= buildStreetScenes(this.placeIndex)) : []);
    const downtown = DISTRICT_FRAMES.downtown.bounds;

    // Index edges for O(1) width & kind lookup.
    for (const e of this.navMap.edges) {
      this.edgeLookup.set(`${e.from}|${e.to}`, e);
      if (e.bidirectional !== false) {
        this.edgeLookup.set(`${e.to}|${e.from}`, e);
      }
    }

    // Index connected NavNodes for fast local escape & sidewalk spawn queries.
    for (const n of this.navMap.nodes) {
      const adj = this.navIndex.adjacency.get(n.id);
      if (!adj || adj.length === 0) continue;
      if (this.excludeDowntown && inBounds(downtown, n.x, n.z)) continue;
      const cellKey = bodyCellKey(Math.floor(n.x / BODY_CELL), Math.floor(n.z / BODY_CELL));
      if (!n.id.startsWith("in:") && !n.id.startsWith("sw:nawf-stairs:")) {
        let allBucket = this.allNodeGrid.get(cellKey);
        if (!allBucket) {
          allBucket = [];
          this.allNodeGrid.set(cellKey, allBucket);
        }
        allBucket.push(n);
      }

      if (n.kind !== "sidewalk") continue;
      if (n.id.startsWith("sw:nawf-stairs:")) continue;
      if (adj.every((a) => a.edge.kind === "approach")) continue;
      this.spawnNodes.push(n);

      let bucket = this.spawnGrid.get(cellKey);
      if (!bucket) {
        bucket = [];
        this.spawnGrid.set(cellKey, bucket);
      }
      bucket.push(n);

      const zr = Math.round(n.z * 10) / 10;
      let row = this.ewLinesByZ.get(zr);
      if (!row) {
        row = [];
        this.ewLinesByZ.set(zr, row);
      }
      row.push(n);
    }
    for (const row of this.ewLinesByZ.values()) {
      row.sort((a, b) => a.x - b.x);
    }
  }

  /** Diagnostic counts of riders arriving from or departing to the off-map Nawf Ave Station train. */
  getTrainStats(): Readonly<TrainCommuterStats> {
    return this.trainStats;
  }

  /** Number of currently visible outdoor street walkers. */
  get count(): number {
    let n = 0;
    for (let i = 0; i < this.walkers.length; i++) {
      if (this.walkers[i]!.phase !== "indoors") n++;
    }
    return n;
  }

  /** Number of tracked people currently inside nearby buildings (waiting to re-emerge). */
  getIndoorCount(): number {
    let n = 0;
    for (let i = 0; i < this.walkers.length; i++) {
      if (this.walkers[i]!.phase === "indoors") n++;
    }
    return n;
  }

  /** Read-only diagnostic view of people currently indoors in the active neighborhood. */
  getIndoorWalkers(): IndoorWalkerInfo[] {
    const out: IndoorWalkerInfo[] = [];
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i]!;
      if (w.phase !== "indoors" || !w.activePlace) continue;
      out.push({
        id: w.id,
        kind: w.kind,
        look: w.look,
        placeId: w.activePlace.id,
        placeLabel: w.activePlace.label,
        remainingSec: w.indoorSec,
      });
    }
    return out;
  }

  /** Returns the live zero-allocation list of outdoor unnamed StreetPerson snapshots. */
  getStreetPeople(): readonly StreetPerson[] {
    this.snapshotOut.length = 0;
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i]!;
      if (w.phase === "indoors") continue;
      this.snapshotOut.push(w.snapshot);
    }
    return this.snapshotOut;
  }

  /** The balls in play near the player. */
  getBalls(): readonly StreetBall[] {
    return this.balls;
  }

  /** Scenes near the player with how many are in each (inspector and tests). */
  getScenes(): { id: string; kind: string; label: string; people: string[] }[] {
    return [...this.live.values()].map((l) => ({
      id: l.scene.id,
      kind: l.scene.kind,
      label: l.scene.label,
      people: l.people.flatMap((w) => (w ? [w.id] : [])),
    }));
  }

  /** Read-only live view of the currently active street situation, if any. */
  getActiveSituation(): ActiveSituationView | null {
    return this.activeSituation ? toActiveSituationView(this.activeSituation) : null;
  }

  /** Returns the fighting pair when an active situation is in a live `hands` climax (for police/named NPCs). */
  getActiveHandsFight(): StreetFight | null {
    const sit = this.activeSituation;
    if (!sit || sit.phase !== "climax" || sit.outcome !== "hands") return null;
    return { ids: [sit.instigatorId, sit.targetId], x: sit.x, z: sit.z };
  }

  /** Read-only ground-truth witness & presence records for finished situations (for Astra's CCJ-02D). */
  getSituationRecords(): readonly SituationRecord[] {
    return this.situationRecords;
  }

  /** Restores persisted situation records on load without duplicating existing IDs. */
  restoreSituationRecords(records: readonly SituationRecord[] | undefined): void {
    if (!records || records.length === 0) return;
    const seen = new Set(this.situationRecords.map((r) => r.id));
    for (const r of records) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      this.situationRecords.push({
        ...r,
        presentIds: [...r.presentIds],
        participants: r.participants.map((p) => ({ ...p })),
        witnesses: r.witnesses.map((w) => ({ ...w })),
      });
    }
    if (this.situationRecords.length > 32) {
      this.situationRecords.splice(0, this.situationRecords.length - 32);
    }
    // Only the last 32 are kept, so count on from the highest number, not from how many there are.
    for (const r of this.situationRecords) this.nextSituationSeq = Math.max(this.nextSituationSeq, (Number(r.id.split(":").at(-1)) || 0) + 1);
  }

  /** True if `id` is currently a principal, peacemaker, or backer in the active situation. */
  isInActiveSituation(id: string): boolean {
    const sit = this.activeSituation;
    if (!sit) return false;
    return (
      sit.instigatorId === id ||
      sit.targetId === id ||
      sit.peacemakerIds.includes(id) ||
      sit.backerIds.includes(id)
    );
  }

  /** True if any unnamed walker is currently sitting at or walking to bench front `(x, z)`. */
  isSeatTakenByCrowd(x: number, z: number): boolean {
    for (let i = 0; i < this.walkers.length; i++) {
      const o = this.walkers[i]!;
      if (o.phase === "indoors") continue;
      if (o.stand && Math.hypot(o.stand.x - x, o.stand.z - z) < 0.35) return true;
    }
    return false;
  }

  /** Registers an external (e.g. named NPC) witness or peacemaker observation on the active situation. */
  recordExternalWitness(obs: SituationObserverInput, dtSec: number, hourOfDay: number): void {
    const sit = this.activeSituation;
    if (!sit) return;
    recordSituationObservations(sit, [obs], dtSec, hourOfDay);
    if (obs.response === "held_back" && !sit.peacemakerIds.includes(obs.id) && sit.peacemakerIds.length < 2) {
      sit.peacemakerIds.push(obs.id);
      sit.participantsById.set(obs.id, {
        id: obs.id,
        isNamed: obs.isNamed,
        kind: obs.kind,
        affiliation: obs.affiliation,
        role: "peacemaker",
      });
      sit.tension = Math.max(0.1, sit.tension - 0.16);
    } else if (obs.response === "stepped_in" && !sit.backerIds.includes(obs.id) && sit.backerIds.length < 2) {
      sit.backerIds.push(obs.id);
      sit.participantsById.set(obs.id, {
        id: obs.id,
        isNamed: obs.isNamed,
        kind: obs.kind,
        affiliation: obs.affiliation,
        role: "backer",
      });
      sit.tension = Math.min(0.95, sit.tension + 0.12);
    }
  }

  /** Advances the unnamed street crowd by `dt` seconds. */
  step(dt: number, ctx: StreetCrowdContext): readonly StreetPerson[] {
    const rawTarget = Math.max(0, Math.round(ctx.targetCount));
    const playerHood = districtAt(ctx.player.x, ctx.player.z).id;
    const clockScale = clockCrowdScale(ctx.hourOfDay, playerHood);
    // A share of what the phone can draw, so the hour and the hood show on a weak phone too.
    const target = rawTarget === 0 ? 0 : Math.min(rawTarget, Math.max(4, Math.round(rawTarget * clockScale)));
    const opening = dt === 0;
    const danger = ctx.danger ?? null;
    const fight = ctx.fight ?? null;
    const curDay = ctx.day ?? Math.max(1, this.sceneDay + 1);
    const curMin = ctx.minuteOfDay ?? ctx.hourOfDay * 60;
    this.nowCampaignMin = toCampaignMinutes(curDay, curMin);

    if (dt > 0 && this.ownsDangerField) {
      this.dangerField.advanceClock(Math.min(dt, 0.1));
    }
    if (dt > 0 && this.gunfireWordCooldownSec > 0) {
      this.gunfireWordCooldownSec = Math.max(0, this.gunfireWordCooldownSec - Math.min(dt, 0.1));
    }

    // Stamp live local incident heat so gunfire or street fights make the exact block hot for hours.
    if (danger) {
      this.dangerField.recordIncident(danger.x, danger.z, "high", "recent gunfire / combat");
      if (this.gunfireWordCooldownSec <= 0) {
        this.gunfireWordCooldownSec = 30;
        this.recordObservedGunfire(danger.x, danger.z, curDay, curMin, ctx.hourOfDay, ctx.extraBodies);
      }
    }
    if (fight) {
      this.dangerField.recordIncident(fight.x, fight.z, "medium", "recent street fight");
    }

    // Collect live police patrol positions from extraBodies (zero allocations).
    this.policeScratch.length = 0;
    if (ctx.extraBodies) {
      for (let i = 0; i < ctx.extraBodies.length; i++) {
        const b = ctx.extraBodies[i]!;
        if (isPoliceBody(b)) this.policeScratch.push(b);
      }
    }

    // 1. Rebuild spatial body grid (player + named NPCs/extras + current outdoor walkers).
    this.rebuildBodyGrid(ctx.player, ctx.extraBodies);

    // 2. Despawn / recycle walkers who departed by train, are far behind off-camera, or beyond GONE_DIST.
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i]!;
      if (w.pendingDepart) {
        this.removeWalkerAt(i);
        continue;
      }
      if (w.id === this.kept || this.held.has(w.id) || this.isInActiveSituation(w.id) || (fight && (fight.ids[0] === w.id || fight.ids[1] === w.id))) continue;
      const d = Math.hypot(w.x - ctx.player.x, w.z - ctx.player.z);
      if (w.phase === "indoors") {
        // Keep tracked indoor people while player is within the neighborhood so they emerge from the same door!
        if (d >= GONE_DIST) this.removeWalkerAt(i);
        continue;
      }
      w.unseenSec = ctx.seen(w.x, w.z) ? 0 : w.unseenSec + dt;
      if (d < LEFT_BEHIND || (d < GONE_DIST && w.unseenSec < UNSEEN_DESPAWN_SEC)) {
        continue;
      }
      if (w.partnerId && d < GONE_DIST) {
        const partner = this.findWalker(w.partnerId);
        if (partner && partner.phase !== "indoors" && ctx.seen(partner.x, partner.z)) continue;
      }
      this.removeWalkerAt(i);
    }

    // Cap indoor tracked cache if it exceeds MAX_INDOOR_TRACKED (drop farthest indoor first).
    while (this.getIndoorCount() > MAX_INDOOR_TRACKED) {
      let dropIdx = -1;
      let farthest = -1;
      for (let i = 0; i < this.walkers.length; i++) {
        const w = this.walkers[i]!;
        if (w.phase !== "indoors") continue;
        const d = Math.hypot(w.x - ctx.player.x, w.z - ctx.player.z);
        if (d > farthest) {
          farthest = d;
          dropIdx = i;
        }
      }
      if (dropIdx < 0) break;
      this.removeWalkerAt(dropIdx);
    }

    // If target dropped below outdoor active count, let people go farthest first, and only where
    // the player can't watch them vanish. Anyone in view stays until they walk out of it or into a door.
    while (this.count > target) {
      let dropIdx = -1;
      let farthest = UNWATCHED_DIST;
      for (let i = 0; i < this.walkers.length; i++) {
        const w = this.walkers[i]!;
        if (w.phase === "indoors") continue;
        if (w.id === this.kept || this.held.has(w.id) || this.isInActiveSituation(w.id) || (fight && (fight.ids[0] === w.id || fight.ids[1] === w.id))) continue;
        const d = Math.hypot(w.x - ctx.player.x, w.z - ctx.player.z);
        if (d > farthest && !ctx.seen(w.x, w.z)) {
          farthest = d;
          dropIdx = i;
        }
      }
      if (dropIdx < 0) break;
      this.removeWalkerAt(dropIdx);
    }

    // 3. Train arrivals at the nearest stop: up on the Nawf's platform, or out of a station's doors.
    this.trainArrivalCooldownSec = Math.max(0, this.trainArrivalCooldownSec - dt);
    let spawnedThisStep = 0;
    this.stationWatched =
      Math.hypot(ctx.player.x - NAWF_STATION_COORDS.x, ctx.player.z - NAWF_STATION_COORDS.z) < STATION_WATCH_DIST &&
      ctx.seen(NAWF_STATION_COORDS.x, NAWF_STATION_COORDS.z);
    for (let i = this.riders.length - 1; i >= 0; i--) if ((this.riders[i]!.sec -= dt) < -RIDE_KEPT_SEC) this.riders.splice(i, 1);
    let station: Station | null = null, stationDist = TRAIN_ARRIVAL_RADIUS;
    for (const s of STATIONS) {
      const d = Math.hypot(ctx.player.x - s.x, ctx.player.z - s.z);
      if (d < stationDist && !(this.excludeDowntown && s.hood === "downtown")) { stationDist = d; station = s; }
    }
    // The train on the El only comes by (src/strip/elTrain.ts) and its doors stay shut, so nobody steps out of it, or into it, while the player is watching. Anybody
    // can walk out of a door; a few come off each train, and they may put the street a little over its number.
    if (
      station &&
      this.count < target + (station.house && !opening ? 3 : 0) &&
      (opening ? !station.house : this.trainArrivalCooldownSec <= 0 && (station.house !== null || !this.stationWatched))
    ) {
      const arrived = this.spawnTrainArrival(ctx.hourOfDay, station);
      if (arrived > 0) {
        spawnedThisStep += arrived;
        const h = ((ctx.hourOfDay % 24) + 24) % 24;
        const rush = (h >= 6.5 && h < 10) || (h >= 15.5 && h < 19.5);
        const night = h >= 22 || h < 5.5;
        if (this.trainLoad <= 0) this.trainLoad = night ? 1 : this.rng.int(1, rush ? 4 : 3);
        this.trainLoad--;
        this.trainArrivalCooldownSec = !station.house
          ? rush ? this.rng.range(5.5, 10.5) : night ? this.rng.range(22, 38) : this.rng.range(9.5, 16.5)
          : this.trainLoad > 0 ? this.rng.range(1.1, 2.4) : rush ? this.rng.range(20, 34) : night ? this.rng.range(70, 120) : this.rng.range(30, 50);
      }
    }

    // 3a. People staying put: stoops, corners, courts, stalls.
    if (this.fillScenes(dt, ctx, target, opening) > 0) this.rebuildBodyGrid(ctx.player, ctx.extraBodies);

    // 3b. Spawn new street walkers (solo or walking friend pairs) up to targetCount.
    this.spawnCooldownSec = Math.max(0, this.spawnCooldownSec - dt);
    const maxSpawnsPerFrame = opening ? target : 2;
    while (
      this.count < target &&
      spawnedThisStep < maxSpawnsPerFrame &&
      (opening || this.spawnCooldownSec <= 0)
    ) {
      const origin = this.pickEntranceNode(ctx.player, ctx.seen, opening);
      if (!origin) break;
      const makePair =
        this.count + 2 <= target &&
        this.rng.next() < (ctx.hourOfDay >= 22 || ctx.hourOfDay < 6 ? 0.10 : 0.24);
      const created = this.spawnWalkerOrPair(origin, ctx.player, ctx.hourOfDay, makePair);
      if (created === 0) break;
      spawnedThisStep += created;
      this.spawnCooldownSec = 0.22;
      if (!opening) break;
    }

    if (spawnedThisStep > 0) {
      this.rebuildBodyGrid(ctx.player, ctx.extraBodies);
    }

    // 3c. Stage 5 emergent street situations: start from real causes, advance, and record witnesses.
    if (dt > 0 && this.enableSituations) {
      const sitDt = Math.min(dt, 0.1);
      for (const [sid, rem] of this.recentSceneSituations) {
        if (rem - sitDt <= 0) this.recentSceneSituations.delete(sid);
        else this.recentSceneSituations.set(sid, rem - sitDt);
      }
      if (this.activeSituation) {
        if (danger && Math.hypot(danger.x - this.activeSituation.x, danger.z - this.activeSituation.z) < SCARED_RADIUS) {
          // Gunfire breaks up any street argument immediately.
          this.resolveActiveSituation(ctx, true);
        } else {
          this.stepActiveSituation(sitDt, ctx);
        }
      } else if (!danger && !fight) {
        this.situationCooldownSec = Math.max(0, this.situationCooldownSec - sitDt);
        this.situationPollSec -= sitDt;
        this.quietSec = this.situationCooldownSec > 0 ? 0 : this.quietSec + sitDt;
        if (this.situationCooldownSec <= 0 && this.situationPollSec <= 0) {
          this.situationPollSec = 1.5;
          this.tryStartSituation(ctx);
        }
      }
    }

    // 3d. Stage 5 PR 2: person-to-person word spread, shop door pressure, and fallout avoidance (~1 Hz).
    if (dt > 0) {
      this.wordSpreadSec -= Math.min(dt, 0.1);
      if (this.wordSpreadSec <= 0) {
        this.wordSpreadSec = 1.0;
        this.stepWordAndAftermath(ctx);
      }
    }

    const effectiveFight: StreetFight | null = fight ?? this.getSituationFightFocus();

    // 4. Advance every walker (outdoor locomotion + door entry/indoor dwell/same-door exit + city use + train).
    if (dt > 0) {
      const clampedDt = Math.min(dt, 0.1);
      const sit = this.activeSituation;
      for (let i = 0; i < this.walkers.length; i++) {
        const w = this.walkers[i]!;
        const held = this.held.get(w.id);
        if (held) {
          this.stepHeld(w, held);
          continue;
        }
        if (sit && this.isInActiveSituation(w.id) && w.phase !== "indoors") {
          this.stepSituationParticipant(w, clampedDt, sit, ctx.hourOfDay);
          continue;
        }
        const side = fight ? fight.ids.indexOf(w.id) : -1;
        const opponent = side >= 0 && fight ? this.findWalker(fight.ids[1 - side]!) : undefined;
        if (
          opponent &&
          fight &&
          w.phase !== "indoors" &&
          Math.hypot(w.x - fight.x, w.z - fight.z) < 2.4 &&
          Math.hypot(w.x - opponent.x, w.z - opponent.z) < 2.6
        ) {
          // The way they were going, to send them off two ways when it is over.
          if (w.snapshot.strike === undefined && (!this.lastFight || Math.hypot(this.lastFight.x - fight.x, this.lastFight.z - fight.z) > 0.01))
            this.lastFight = { x: fight.x, z: fight.z, wayX: Math.sin(w.heading), wayZ: Math.cos(w.heading) };
          // Whoever they were out with, they aren't now.
          w.partnerId = undefined;
          w.speed = 0;
          w.heading = Math.atan2(opponent.x - w.x, opponent.z - w.z);
          w.doing = "post_up";
          w.reason = "fighting on the sidewalk";
          this.syncSnapshot(w);
          w.snapshot.strike = side;
        } else {
          // Done with each other: two ways off, not through one another.
          if (w.snapshot.strike !== undefined && !fight && this.lastFight) {
            const { x, z, wayX, wayZ } = this.lastFight, back = w.snapshot.strike ? 1 : -1;
            this.planAwayRoute(w, { x: w.x + wayX * back, z: w.z + wayZ * back }, 30, Math.hypot(w.x - x, w.z - z) + 6, "walking off from a fight");
          }
          w.snapshot.strike = undefined;
          this.stepWalker(w, clampedDt, ctx.hourOfDay, danger, effectiveFight);
        }
      }
      this.stepGames(clampedDt);
      // Clean up any riders who just finished boarding the off-map train on this tick.
      for (let i = this.walkers.length - 1; i >= 0; i--) {
        if (this.walkers[i]!.pendingDepart) this.removeWalkerAt(i);
      }
    }

    // 5. Enforce hard person-vs-person separation so nobody stands inside another person, even in corners.
    this.separateCrowdBodies(ctx.player, ctx.extraBodies, dt > 0 ? Math.min(dt, 0.1) : 0);

    return this.getStreetPeople();
  }

  /** Enforces minimum physical separation across all outdoor walkers, player, and extra bodies. */
  private separateCrowdBodies(
    player: { x: number; z: number },
    extraBodies: readonly StreetBody[] | undefined,
    dt: number,
  ): void {
    let count = 0;
    const pushBody = (id: string, x: number, z: number, fixed: boolean, walker: StreetWalker | null) => {
      let slot = this.sepBodiesScratch[count];
      if (!slot) {
        slot = { id, x, z, fixed };
        this.sepBodiesScratch.push(slot);
      } else {
        slot.id = id;
        slot.x = x;
        slot.z = z;
        slot.fixed = fixed;
        slot.onRoad = undefined;
        slot.moved = false;
      }
      this.sepWalkersScratch[count] = walker;
      count++;
    };

    pushBody("__player__", player.x, player.z, true, null);

    if (extraBodies) {
      for (let i = 0; i < extraBodies.length; i++) {
        const eb = extraBodies[i]!;
        pushBody(eb.id ?? `extra:${i}`, eb.x, eb.z, true, null);
      }
    }

    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i]!;
      if (w.phase === "indoors") continue;
      const fixed =
        this.held.has(w.id) ||
        w.phase === "entering_door" ||
        w.phase === "exiting_door" ||
        Boolean(w.scene?.scene.staff) ||
        (w.phase === "scene" && w.sceneStep === "there" && Boolean(w.act.seat)) ||
        (w.phase === "using_spot" && w.seat === "taken");
      pushBody(w.id, w.x, w.z, fixed, w);
    }

    this.sepBodiesScratch.length = count;
    this.sepWalkersScratch.length = count;

    resolveCrowdBodySeparation(
      this.sepBodiesScratch,
      this.navMap,
      dt,
      this.obstacleIndex,
      MIN_PERSON_SEPARATION,
      0.38,
    );

    for (let i = 0; i < count; i++) {
      const b = this.sepBodiesScratch[i]!;
      const w = this.sepWalkersScratch[i];
      if (!w || !b.moved) continue;
      w.x = b.x;
      w.z = b.z;
      this.syncSnapshot(w);
    }
  }

  /** People the host has hold of: whoever the player is talking to or fighting. */
  private readonly held = new Map<string, HeldPerson & { fromX: number; fromZ: number }>();

  /** Somebody the player isn't done with: they stay in the city, on foot, however far off they get. */
  private kept: string | null = null;
  keep(id: string | null): void { this.kept = id; }

  /** Whether the host has hold of this person now. */
  isHeld(id: string): boolean { return this.held.has(id); }

  /** Whether the player can stop this person: out on the street, and not on their way through a door or onto a train. */
  canHold(id: string): boolean {
    const w = this.findWalker(id);
    if (!w) return false;
    // Never let a player encounter grab a principal in the middle of throwing shoves/hands.
    const sit = this.activeSituation;
    if (
      sit &&
      sit.phase === "climax" &&
      (sit.outcome === "shoving" || sit.outcome === "hands") &&
      (sit.instigatorId === id || sit.targetId === id)
    ) {
      return false;
    }
    return (w.phase === "walking" || (w.phase === "scene" && w.sceneStep === "there") || (w.phase === "using_spot" && w.useActivity !== "board" && w.seat !== "rising" && w.seat !== "leaving"))
      // Running only gets you away from somebody who isn't after you: whoever the player isn't done with can be caught.
      && (w.fleeSec <= 0 || id === this.kept) && !w.scene?.game;
  }

  /**
   * Somebody of this kind comes round the corner: onto the sidewalk near the player, out of sight, with nothing between
   * them. A quiet block at six in the morning may have nobody from the crew on it. Null when there is no such spot.
   */
  summon(kind: StreetPersonKind, player: { x: number; z: number }, seen: (x: number, z: number) => boolean, hourOfDay: number): StreetPerson | null {
    const spots = this.spawnNodes
      .filter((n) => {
        const d = Math.hypot(n.x - player.x, n.z - player.z);
        return d > 9 && d < 26 && !seen(n.x, n.z) && !edgeBlocked(n.x, n.z, player.x, player.z, 0.3);
      })
      .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
    for (const n of spots) if (this.spawnWalkerOrPair(n, player, hourOfDay, false, false, kind) > 0) return this.walkers[this.walkers.length - 1]!.snapshot;
    return null;
  }

  /** Take somebody over, or say where they are now. False when they can't be stopped, or have gone. */
  hold(id: string, at: HeldPerson): boolean {
    const now = this.held.get(id);
    if (now) {
      Object.assign(now, at);
      return true;
    }
    if (!this.canHold(id)) return false;
    this.detachFromSituation(id);
    const w = this.findWalker(id)!;
    w.fleeSec = 0;
    this.held.set(id, { ...at, fromX: w.x, fromZ: w.z });
    return true;
  }

  /** Back to what they were doing, or away from `from` when they have had enough of it: at a run when they are scared. */
  letGo(id: string, from: { x: number; z: number } | null = null, run = false): void {
    const held = this.held.get(id);
    if (!held) return;
    this.held.delete(id);
    const w = this.findWalker(id);
    if (!w) return;
    w.snapshot.act = undefined;
    const moved = Math.hypot(w.x - held.fromX, w.z - held.fromZ) > 0.4;
    if (!from && !moved) return;
    // Off their spot: they give it up and walk.
    if (w.phase !== "walking") {
      if (w.activePlace) this.smartRegistry.leave(w.id, w.activePlace.id);
      this.leaveScene(w);
      w.phase = "walking";
      w.resting = false;
      w.seat = null;
    }
    w.stand = null;
    w.pauseSec = 0;
    w.postUpSec = 0;
    w.useSec = 0;
    w.jaywalkTarget = null;
    w.escapeWay = [];
    w.escapeFrom = { x: w.x, z: w.z };
    w.stallSec = 0;
    w.wallPushSec = 0;
    w.blockedNodeId = null;
    w.blockedNodeSec = 0;
    w.doing = "walk";
    if (from && run) { w.fleeSec = FLEE_DURATION_SEC; this.planFleeRoute(w, from); return; }
    this.planAwayRoute(w, from ?? { x: held.fromX, z: held.fromZ }, from ? 40 : 24, from ? 12 : 0, from ? "walking off from an argument" : "heading on");
  }

  /** Somebody who was shot and got away can't move like they did. */
  slow(id: string, pace: number): void {
    const w = this.findWalker(id);
    if (!w) return;
    w.runSpeed *= pace;
    w.walkSpeed *= 0.5 + pace / 2;
  }

  /** Off the street for good: on the ground, or gone in an ambulance. */
  remove(id: string): void {
    this.held.delete(id);
    if (this.kept === id) this.kept = null;
    const i = this.walkers.findIndex((w) => w.id === id);
    if (i >= 0) this.removeWalkerAt(i);
  }

  private stepHeld(w: StreetWalker, at: HeldPerson): void {
    w.prevX = w.x;
    w.prevZ = w.z;
    w.x = at.x;
    w.z = at.z;
    w.heading = at.heading;
    w.speed = at.speed;
    w.snapshot.strike = undefined;
    if (at.act) {
      w.doing = at.speed > 0.1 ? "walk" : "talk";
      w.snapshot.act = at.act;
    }
    this.syncSnapshot(w);
  }

  private findWalker(id: string): StreetWalker | undefined {
    for (let i = 0; i < this.walkers.length; i++) {
      if (this.walkers[i]!.id === id) return this.walkers[i]!;
    }
    return undefined;
  }

  private removeWalkerAt(index: number): void {
    const w = this.walkers[index]!;
    this.detachFromSituation(w.id);
    this.leaveScene(w);
    this.smartRegistry.leave(w.id);
    if (w.partnerId) {
      const partner = this.findWalker(w.partnerId);
      if (partner) {
        partner.partnerId = undefined;
        partner.companionSide = undefined;
        partner.snapshot.withIds = undefined;
      }
    }
    this.walkers.splice(index, 1);
  }

  private rebuildBodyGrid(
    player: { x: number; z: number },
    extraBodies?: readonly StreetBody[],
  ): void {
    this.bodyGrid.clear();
    this.allBodiesScratch.length = 0;

    const addBody = (b: StreetBody) => {
      this.allBodiesScratch.push(b);
      const k = bodyCellKey(Math.floor(b.x / BODY_CELL), Math.floor(b.z / BODY_CELL));
      let cell = this.bodyGrid.get(k);
      if (!cell) {
        cell = [];
        this.bodyGrid.set(k, cell);
      }
      cell.push(b);
    };

    addBody({ id: "__player__", x: player.x, z: player.z, vx: 0, vz: 0, radius: 0.35 });
    if (extraBodies) {
      for (let i = 0; i < extraBodies.length; i++) {
        addBody(extraBodies[i]!);
      }
    }
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i]!;
      if (w.phase === "indoors") continue;
      addBody({
        id: w.id,
        x: w.x,
        z: w.z,
        vx: Math.sin(w.heading) * w.speed,
        vz: Math.cos(w.heading) * w.speed,
        radius: 0.32,
      });
    }
  }

  private queryNearbyBodies(x: number, z: number): readonly StreetBody[] {
    this.nearbyScratch.length = 0;
    const cx = Math.floor(x / BODY_CELL);
    const cz = Math.floor(z / BODY_CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.bodyGrid.get(bodyCellKey(cx + dx, cz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          this.nearbyScratch.push(list[i]!);
        }
      }
    }
    return this.nearbyScratch;
  }

  private isClearOfBodies(x: number, z: number, minDist: number): boolean {
    const near = this.queryNearbyBodies(x, z);
    const minSq = minDist * minDist;
    for (let i = 0; i < near.length; i++) {
      const o = near[i]!;
      const dx = o.x - x;
      const dz = o.z - z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    return true;
  }

  private pickEntranceNode(
    player: { x: number; z: number },
    seen: (x: number, z: number) => boolean,
    opening: boolean,
  ): NavNode | null {
    const minDist = opening ? 8 : NEAREST_OFF_CAM;
    const cellSpan = Math.ceil(FARTHEST_SPAWN / BODY_CELL);
    const pcx = Math.floor(player.x / BODY_CELL);
    const pcz = Math.floor(player.z / BODY_CELL);
    const candidates: NavNode[] = [];
    for (let dx = -cellSpan; dx <= cellSpan; dx++) {
      for (let dz = -cellSpan; dz <= cellSpan; dz++) {
        const list = this.spawnGrid.get(bodyCellKey(pcx + dx, pcz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const n = list[i]!;
          const d = Math.hypot(n.x - player.x, n.z - player.z);
          if (d >= minDist && d <= FARTHEST_SPAWN) {
            candidates.push(n);
          }
        }
      }
    }
    if (candidates.length === 0) return null;

    // Most people enter far ahead on camera so visible streets stay lively (Claude #268),
    // with ~20% arriving from behind/sides off camera for natural two-way flow.
    const order = this.rng.next() < 0.8 ? ([true, false] as const) : ([false, true] as const);
    for (const wantSeen of order) {
      for (let tries = 0; tries < 14; tries++) {
        const n = candidates[this.rng.int(0, candidates.length - 1)]!;
        const on = seen(n.x, n.z);
        if (on !== wantSeen) continue;
        if (on && !opening && Math.hypot(n.x - player.x, n.z - player.z) < NEAREST_ON_CAM) {
          continue;
        }
        if (!this.isClearOfBodies(n.x, n.z, 2.6)) continue;
        return n;
      }
    }
    return null;
  }

  private pickPersonalAnchors(
    origin: NavNode,
    kind: StreetPersonKind,
    hourOfDay: number,
  ): {
    homePlaceId: string | null;
    workPlaceId: string | null;
    homeBlockId: string | null;
    workBlockId: string | null;
    visitTieBlockId: string | null;
  } {
    const originReading = this.dangerField.evaluateAt(origin.x, origin.z, hourOfDay);
    const originBlock = originReading.block;
    const affiliation = factionOfStreetKind(kind);

    if (kind === "unhoused") {
      return {
        homePlaceId: null,
        workPlaceId: null,
        homeBlockId: null,
        workBlockId: null,
        visitTieBlockId: originBlock.id,
      };
    }

    const nearby = this.placeIndex.queryRadius(origin.x, origin.z, 140, this.placeQueryScratch);
    const allHomes: CityPlace[] = [];
    const blockHomes: CityPlace[] = [];
    const turfHomes: CityPlace[] = [];
    const allWorks: CityPlace[] = [];
    const blockWorks: CityPlace[] = [];

    for (let i = 0; i < nearby.length; i++) {
      const p = nearby[i]!;
      if (!this.navIndex.nodeById.has(p.navNodeId)) continue;
      const pBlock = this.dangerField.getBlockAt(p.x, p.z);
      if (p.role === "home" && p.canEnter) {
        allHomes.push(p);
        if (pBlock.id === originBlock.id) blockHomes.push(p);
        if (affiliation && (pBlock.controller === affiliation || pBlock.contestedWith === affiliation)) {
          turfHomes.push(p);
        }
      } else if (
        p.role === "work" ||
        p.role === "shop" ||
        p.role === "service" ||
        p.role === "food" ||
        p.role === "civic"
      ) {
        allWorks.push(p);
        if (pBlock.id === originBlock.id) blockWorks.push(p);
      }
    }

    let homePlace: CityPlace | null = null;
    let workPlace: CityPlace | null = null;
    let visitTieBlockId: string | null = null;

    if (affiliation) {
      const homePool = turfHomes.length > 0 ? turfHomes : allHomes;
      homePlace = homePool.length > 0 ? homePool[this.rng.int(0, homePool.length - 1)]! : null;
      workPlace = allWorks.length > 0 ? allWorks[this.rng.int(0, allWorks.length - 1)]! : null;
    } else if (kind === "hustler") {
      homePlace = allHomes.length > 0 ? allHomes[this.rng.int(0, allHomes.length - 1)]! : null;
      visitTieBlockId = originBlock.id;
    } else if (originReading.isDangerous) {
      // Ordinary unaffiliated person on a dangerous block: MUST have a genuine reason
      // (lives on this block, works on this block, or visiting family/friends on this block).
      const tieRoll = this.rng.next();
      if (blockHomes.length > 0 && tieRoll < 0.55) {
        homePlace = blockHomes[this.rng.int(0, blockHomes.length - 1)]!;
      } else if (blockWorks.length > 0 && tieRoll < 0.85) {
        workPlace = blockWorks[this.rng.int(0, blockWorks.length - 1)]!;
        homePlace = allHomes.length > 0 ? allHomes[this.rng.int(0, allHomes.length - 1)]! : null;
      } else {
        visitTieBlockId = originBlock.id;
        homePlace = allHomes.length > 0 ? allHomes[this.rng.int(0, allHomes.length - 1)]! : null;
        workPlace = allWorks.length > 0 ? allWorks[this.rng.int(0, allWorks.length - 1)]! : null;
      }
    } else {
      // Calm origin block: prefer calm home/work anchors, and give ~18% of residents/youth a family tie nearby.
      const calmHomes = allHomes.filter((p) => !this.dangerField.evaluateAt(p.x, p.z, hourOfDay).isDangerous);
      const calmWorks = allWorks.filter((p) => !this.dangerField.evaluateAt(p.x, p.z, hourOfDay).isDangerous);
      const homePool = calmHomes.length > 0 ? calmHomes : allHomes;
      const workPool = calmWorks.length > 0 ? calmWorks : allWorks;
      homePlace = homePool.length > 0 ? homePool[this.rng.int(0, homePool.length - 1)]! : null;
      workPlace = workPool.length > 0 ? workPool[this.rng.int(0, workPool.length - 1)]! : null;
      if ((kind === "resident" || kind === "youth") && this.rng.next() < 0.18 && allHomes.length > 0) {
        const kin = allHomes[this.rng.int(0, allHomes.length - 1)]!;
        visitTieBlockId = this.dangerField.getBlockAt(kin.x, kin.z).id;
      }
    }

    const homeBlockId = homePlace
      ? this.dangerField.getBlockAt(homePlace.x, homePlace.z).id
      : originReading.isDangerous && isOrdinaryCivilianKind(kind) && !workPlace && !visitTieBlockId
        ? originBlock.id
        : null;
    const workBlockId = workPlace ? this.dangerField.getBlockAt(workPlace.x, workPlace.z).id : null;

    return {
      homePlaceId: homePlace?.id ?? null,
      workPlaceId: workPlace?.id ?? null,
      homeBlockId,
      workBlockId,
      visitTieBlockId,
    };
  }

  private buildSafetyRoutePredicate(
    origin: NavNode,
    safetyCtx: PersonSafetyContext,
    hourOfDay: number,
  ): (n: NavNode) => number {
    const downtown = DISTRICT_FRAMES.downtown.bounds;
    const originBlockId = this.dangerField.getBlockAt(origin.x, origin.z).id;
    const costByBlock = new Map<string, number>();

    return (n: NavNode) => {
      if (this.excludeDowntown && inBounds(downtown, n.x, n.z)) return Infinity;
      const b = this.dangerField.getBlockAt(n.x, n.z);
      // Always allow stepping OUT of the block the walker currently stands in.
      if (b.id === originBlockId) return 1;
      const cached = costByBlock.get(b.id);
      if (cached !== undefined) return cached;
      const safety = this.dangerField.evaluatePersonSafety(safetyCtx, n.x, n.z, hourOfDay);
      costByBlock.set(b.id, safety.routeCostMultiplier);
      return safety.routeCostMultiplier;
    };
  }

  private pickDestinationFor(
    origin: NavNode,
    hourOfDay: number,
    safetyCtx: PersonSafetyContext,
    anchors?: {
      homePlaceId: string | null;
      workPlaceId: string | null;
      excludePlaceId?: string | null;
      actorId?: string;
      actorLook?: number;
      preferShop?: boolean;
    },
    biasToward?: { x: number; z: number },
  ): { dest: NavNode; destPlace: CityPlace | null; path: string[] } | null {
    const startComp = this.navIndex.componentByNodeId.get(origin.id);
    if (startComp === undefined) return null;

    const kind = safetyCtx.kind;
    const routeGuard = this.buildSafetyRoutePredicate(origin, safetyCtx, hourOfDay);
    const downtown = DISTRICT_FRAMES.downtown.bounds;
    const relaxedGuard = this.excludeDowntown
      ? (n: NavNode) => (inBounds(downtown, n.x, n.z) ? Infinity : 1)
      : undefined;

    // 1. Prefer a real open smart-object CityPlace so people actively shop, buy food,
    // do laundry, get haircuts, sit in parks, and ride the train.
    // With scenes active, walking people are more often on real errands so shops keep their customers.
    const hNow = ((hourOfDay % 24) + 24) % 24;
    const smartTripChance =
      anchors?.preferShop ? 0.96 : this.scenes.length && hNow >= 7 && hNow < 22 ? 0.90 : 0.78;
    if (this.rng.next() < smartTripChance) {
      const originHood = districtAt(origin.x, origin.z).id;
      const desiredNeeds = desiredNeedsFor(kind, hourOfDay, originHood);
      const preferredRoles = preferredRolesForClock(hourOfDay, kind);
      const places = this.placeIndex.queryRadius(origin.x, origin.z, MAX_TRIP_DIST, this.placeQueryScratch);
      const validPlaces: CityPlace[] = [];
      let sawStationPlatform = false;
      for (let i = 0; i < places.length; i++) {
        const p = places[i]!;
        if (p.id === anchors?.excludePlaceId) continue;
        if (this.excludeDowntown && p.hood === "downtown") continue;
        const offer = this.smartRegistry.getOffer(p.id);
        const openCheckPlace = offer ? offer.place : p;
        if (!isPlaceOpen(openCheckPlace, hourOfDay)) continue;
        const node = this.navIndex.nodeById.get(p.navNodeId);
        if (!node || node.id === origin.id) continue;
        if (this.navIndex.componentByNodeId.get(node.id) !== startComp) continue;
        const d = Math.hypot(node.x - origin.x, node.z - origin.z);
        if (d < MIN_TRIP_DIST || d > MAX_TRIP_DIST) continue;
        const safety = this.dangerField.evaluatePersonSafety(safetyCtx, p.x, p.z, hourOfDay);
        if (!safety.allowedForCasual) continue;
        if (p.id === NAWF_STATION_PLATFORM_PLACE_ID) sawStationPlatform = true;
        validPlaces.push(p);
      }

      // In The Nawf near Nawf Ave Station, ensure commuters/workers/residents consider catching the train
      // even if they spawned slightly closer (< MIN_TRIP_DIST) or slightly further (up to 145 m) from the platform.
      if (
        !sawStationPlatform &&
        originHood === "nawf" &&
        origin.id !== NAWF_STATION_PLATFORM_NODE &&
        anchors?.excludePlaceId !== NAWF_STATION_PLATFORM_PLACE_ID &&
        (kind === "commuter" || kind === "worker" || kind === "resident" || kind === "shopper")
      ) {
        const platPlace = this.placeIndex.byId.get(NAWF_STATION_PLATFORM_PLACE_ID);
        const platNode = platPlace ? this.navIndex.nodeById.get(platPlace.navNodeId) : undefined;
        if (
          platPlace &&
          platNode &&
          this.navIndex.componentByNodeId.get(platNode.id) === startComp
        ) {
          const pd = Math.hypot(platNode.x - origin.x, platNode.z - origin.z);
          if (pd >= 12 && pd <= 145) validPlaces.push(platPlace);
        }
      }

      // If walker just finished an errand and has a reachable homePlace, strongly favor returning home.
      if (!anchors?.preferShop && anchors?.homePlaceId && anchors.excludePlaceId && anchors.excludePlaceId !== anchors.homePlaceId) {
        const home = this.placeIndex.byId.get(anchors.homePlaceId);
        if (home) {
          const homeNode = this.navIndex.nodeById.get(home.navNodeId);
          if (homeNode && homeNode.id !== origin.id) {
            const hd = Math.hypot(homeNode.x - origin.x, homeNode.z - origin.z);
            if (hd >= 14 && hd <= MAX_TRIP_DIST + 40 && this.rng.next() < 0.55) {
              const tripSeed = this.rng.int(1, 0x7fffffff);
              const modifier = createPersonalRouteModifier(tripSeed, 0.30);
              const path =
                findNavPath(this.navIndex, origin.id, homeNode.id, undefined, routeGuard, modifier) ??
                findNavPath(this.navIndex, origin.id, homeNode.id, undefined, relaxedGuard, modifier);
              if (path && path.length >= 2) {
                return { dest: homeNode, destPlace: home, path };
              }
            }
          }
        }
      }

      if (validPlaces.length > 0) {
        let bestPlace: CityPlace | null = null;
        let bestScore = -Infinity;
        const actorLook = anchors?.actorLook ?? this.rng.int(1, 0x7fffffff);
        const actorId = anchors?.actorId ?? `candidate:${actorLook}`;
        const samples = Math.min(20, validPlaces.length);
        for (let s = 0; s < samples; s++) {
          const cand =
            s === 0 &&
            originHood === "nawf" &&
            validPlaces[validPlaces.length - 1]?.id === NAWF_STATION_PLATFORM_PLACE_ID &&
            (kind === "commuter" || kind === "worker")
              ? validPlaces[validPlaces.length - 1]!
              : validPlaces[this.rng.int(0, validPlaces.length - 1)]!;
          const offer = this.smartRegistry.getOffer(cand.id);
          const dist = Math.hypot(cand.x - origin.x, cand.z - origin.z);
          const reading = this.dangerField.evaluateAt(cand.x, cand.z, hourOfDay);
          let score = this.rng.range(0, 10);

          const isShopLike = cand.role === "shop" || cand.role === "food" || cand.role === "service";
          if (isShopLike) {
            const shopAvoid = this.wordLedger.shopAvoidanceFor(
              cand.id,
              {
                id: actorId,
                isNamed: false,
                kind,
                affiliation: safetyCtx.affiliation,
                boldness: safetyCtx.boldness ?? 0.5,
              },
              this.nowCampaignMin,
            );
            // Regulars stay away from a shop with heavy trouble or rough loiterers at the door.
            if (shopAvoid >= 0.68) continue;
            if (shopAvoid > 0.08) score -= shopAvoid * 28;
          }

          if (offer) {
            const smartScore = this.smartRegistry.scoreOffer(offer, {
              actorId,
              look: actorLook,
              desiredNeeds,
              hourOfDay,
              distance: dist,
              isHome: cand.id === anchors?.homePlaceId,
              isWork: cand.id === anchors?.workPlaceId,
            });
            if (!Number.isFinite(smartScore)) continue;
            score += smartScore;
            if (offer.isTrainPlatform && (kind === "commuter" || kind === "worker")) {
              const h = ((hourOfDay % 24) + 24) % 24;
              score += h >= 5.5 && h < 19 ? 11 : 4;
            }
          } else {
            if (preferredRoles.includes(cand.role)) score += 10;
            if (cand.id === anchors?.homePlaceId || cand.id === anchors?.workPlaceId) score += 6;
          }

          // Now and then the train: more often to and from work, hardly ever late at night.
          if (cand.role === "transit" && cand.canEnter) {
            const h = ((hourOfDay % 24) + 24) % 24;
            score += (kind === "commuter" || kind === "worker" ? 14 : 8) + (h >= 6 && h < 20 ? 5 : -2);
          }
          if (cand.canEnter && kind !== "hustler" && kind !== "unhoused") score += 2.5;
          // Restore shop visits lost when streetScenes.ts started keeping ~38% of people put:
          // people on foot (especially finishing a scene) run real shop/food/service errands.
          if (this.scenes.length && kind !== "hustler" && kind !== "unhoused" && isShopLike) {
            score += 8.5;
            if (kind === "shopper" || kind === "elder") score += 3.5;
            if (anchors?.preferShop) score += 10.0;
          }
          if (kind === "hustler") {
            score += reading.roughness * 14;
            if (cand.role === "hangout") score += 6;
          } else if (kind === "unhoused") {
            if (cand.role === "hangout" || cand.role === "food" || cand.role === "civic") score += 8;
          } else if (safetyCtx.affiliation) {
            if (reading.controller === safetyCtx.affiliation) {
              score +=
                reading.block.vibe === "linkup" ||
                reading.block.vibe === "frontline" ||
                reading.block.vibe === "projects" ||
                reading.block.vibe === "plaza"
                  ? 10
                  : 2;
            }
            if (cand.role === "hangout" && reading.hood !== "downtown") score += 6;
          } else {
            score -= reading.danger * 6;
          }
          if (biasToward) {
            const vx = cand.x - origin.x;
            const vz = cand.z - origin.z;
            const px = biasToward.x - origin.x;
            const pz = biasToward.z - origin.z;
            const vLen = Math.hypot(vx, vz) || 1;
            const pLen = Math.hypot(px, pz) || 1;
            score += ((vx * px + vz * pz) / (vLen * pLen)) * 7;
          }
          if (score > bestScore) {
            bestScore = score;
            bestPlace = cand;
          }
        }
        if (bestPlace) {
          const destNode = this.navIndex.nodeById.get(bestPlace.navNodeId)!;
          const tripSeed = this.rng.int(1, 0x7fffffff);
          const modifier = createPersonalRouteModifier(tripSeed, 0.30);
          const path =
            findNavPath(this.navIndex, origin.id, destNode.id, undefined, routeGuard, modifier) ??
            findNavPath(this.navIndex, origin.id, destNode.id, undefined, relaxedGuard, modifier);
          if (path && path.length >= 2) {
            return { dest: destNode, destPlace: bestPlace, path };
          }
        }
      }
    }

    // 2. Through-trip fallback (passing through between streets/districts, or areas without open doors).
    const cellSpan = Math.ceil(MAX_TRIP_DIST / BODY_CELL);
    const ocx = Math.floor(origin.x / BODY_CELL);
    const ocz = Math.floor(origin.z / BODY_CELL);
    const safePool: NavNode[] = [];
    const fallbackPool: NavNode[] = [];
    for (let dx = -cellSpan; dx <= cellSpan; dx++) {
      for (let dz = -cellSpan; dz <= cellSpan; dz++) {
        const list = this.spawnGrid.get(bodyCellKey(ocx + dx, ocz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const n = list[i]!;
          if (n.id === origin.id) continue;
          if (this.navIndex.componentByNodeId.get(n.id) !== startComp) continue;
          const d = Math.hypot(n.x - origin.x, n.z - origin.z);
          if (d < MIN_TRIP_DIST || d > MAX_TRIP_DIST) continue;
          const safety = this.dangerField.evaluatePersonSafety(safetyCtx, n.x, n.z, hourOfDay);
          if (safety.allowedForCasual) safePool.push(n);
          else fallbackPool.push(n);
        }
      }
    }
    const pool = safePool.length > 0 ? safePool : fallbackPool;
    if (pool.length === 0) return null;

    let bestDest: NavNode | null = null;
    let bestScore = -Infinity;
    const samples = Math.min(10, pool.length);
    for (let s = 0; s < samples; s++) {
      const cand = pool[this.rng.int(0, pool.length - 1)]!;
      const reading = this.dangerField.evaluateAt(cand.x, cand.z, hourOfDay);
      let score = this.rng.range(0, 14);
      if (kind === "hustler") {
        score += reading.roughness * 14;
      } else if (kind === "unhoused") {
        score += reading.roughness * 6 - reading.localHeat * 18;
      } else if (isOrdinaryCivilianKind(kind)) {
        score -= reading.danger * 10;
      }
      if (biasToward) {
        const vx = cand.x - origin.x;
        const vz = cand.z - origin.z;
        const px = biasToward.x - origin.x;
        const pz = biasToward.z - origin.z;
        const vLen = Math.hypot(vx, vz) || 1;
        const pLen = Math.hypot(px, pz) || 1;
        score += ((vx * px + vz * pz) / (vLen * pLen)) * 7;
      }
      if (score > bestScore) {
        bestScore = score;
        bestDest = cand;
      }
    }
    if (!bestDest) return null;

    const tripSeed = this.rng.int(1, 0x7fffffff);
    const modifier = createPersonalRouteModifier(tripSeed, 0.30);
    const path =
      findNavPath(this.navIndex, origin.id, bestDest.id, undefined, routeGuard, modifier) ??
      findNavPath(this.navIndex, origin.id, bestDest.id, undefined, relaxedGuard, modifier);
    if (!path || path.length < 2) return null;
    return { dest: bestDest, destPlace: null, path };
  }

  private createWalkerParams(kind: StreetPersonKind): {
    walkSpeed: number;
    runSpeed: number;
    boldness: number;
    preferredLaneNorm: number;
  } {
    let baseWalk: number;
    let boldness: number;
    switch (kind) {
      case "elder":
        baseWalk = this.rng.range(0.96, 1.14);
        boldness = this.rng.range(0.05, 0.32);
        break;
      case "youth":
        baseWalk = this.rng.range(1.36, 1.58);
        boldness = this.rng.range(0.45, 0.96);
        break;
      case "worker":
      case "commuter":
        baseWalk = this.rng.range(1.28, 1.50);
        boldness = this.rng.range(0.25, 0.72);
        break;
      case "police":
        baseWalk = this.rng.range(1.22, 1.38);
        boldness = this.rng.range(0.05, 0.20);
        break;
      case "shopper":
        baseWalk = this.rng.range(1.12, 1.32);
        boldness = this.rng.range(0.15, 0.52);
        break;
      case "hustler":
        baseWalk = this.rng.range(1.18, 1.42);
        boldness = this.rng.range(0.62, 0.95);
        break;
      case "unhoused":
        baseWalk = this.rng.range(0.88, 1.12);
        boldness = this.rng.range(0.35, 0.75);
        break;
      case "blocks":
      case "backstreet":
      case "angels":
      case "blips":
      case "muds":
        baseWalk = this.rng.range(1.20, 1.46);
        boldness = this.rng.range(0.55, 0.95);
        break;
      default:
        baseWalk = this.rng.range(1.18, 1.44);
        boldness = this.rng.range(0.20, 0.86);
        break;
    }
    const preferredLaneNorm = this.rng.range(-0.88, 0.88);
    return {
      walkSpeed: baseWalk,
      runSpeed: Math.max(2.7, baseWalk * 2.15),
      boldness,
      preferredLaneNorm,
    };
  }

  /** Picks a socially compatible companion kind so rivals never spawn as walking friends. */
  private pickCompanionKind(
    primaryKind: StreetPersonKind,
    hourOfDay: number,
    hood: GeoDistrictId,
    block: TurfBlock,
    dangerScore: number,
  ): StreetPersonKind {
    const primaryGang = factionOfStreetKind(primaryKind);
    if (primaryGang) {
      return this.rng.next() < 0.72 ? primaryKind : "youth";
    }
    if (primaryKind === "hustler" || primaryKind === "unhoused") {
      return primaryKind;
    }
    for (let tries = 0; tries < 6; tries++) {
      const cand = pickHoodStreetKind(this.rng, hourOfDay, hood, block, dangerScore);
      if (cand === "hustler" || cand === "unhoused") continue;
      if (factionOfStreetKind(cand) !== null) continue;
      return cand;
    }
    return primaryKind;
  }

  /** Open-city fixture. Start two ordinary adult walkers at a real sidewalk entrance. */
  stageDispute(player: {x:number;z:number}, hour: number): readonly StreetPerson[] {
    const candidates = this.navMap.nodes.filter(n=>n.kind==="sidewalk" && Math.abs(n.z-2.05)<0.2 && n.x < -6 && n.x > -20)
      .sort((a,b)=>Math.abs(a.x+11)-Math.abs(b.x+11));
    for (const n of candidates) {
      if(this.spawnWalkerOrPair(n,player,hour,true,true)===2)
        return this.walkers.slice(-2).map(w=>w.snapshot);
    }
    return [];
  }

  private spawnWalkerOrPair(
    origin: NavNode,
    player: { x: number; z: number },
    hourOfDay: number,
    asPair: boolean,
    dispute = false,
    kind?: StreetPersonKind,
  ): number {
    const hood = districtAt(origin.x, origin.z).id;
    const originReading = this.dangerField.evaluateAt(origin.x, origin.z, hourOfDay);
    const primaryKind = dispute
      ? "worker"
      : kind ?? pickHoodStreetKind(this.rng, hourOfDay, hood, originReading.block, originReading.danger);
    const effectivePair =
      asPair && primaryKind !== "unhoused" && (primaryKind !== "hustler" || this.rng.next() < 0.25);
    const anchors = this.pickPersonalAnchors(origin, primaryKind, hourOfDay);
    const primaryAff = factionOfStreetKind(primaryKind);
    const primarySafetyCtx: PersonSafetyContext = {
      kind: primaryKind,
      affiliation: primaryAff,
      homeBlockId: anchors.homeBlockId,
      workBlockId: anchors.workBlockId,
      visitTieBlockId: anchors.visitTieBlockId,
      boldness: 0.5,
    };
    const trip = this.pickDestinationFor(origin, hourOfDay, primarySafetyCtx, anchors, player);
    if (!trip) return 0;

    const nextNode = this.navIndex.nodeById.get(trip.path[1]!)!;
    const segDx = nextNode.x - origin.x;
    const segDz = nextNode.z - origin.z;
    const segLen = Math.hypot(segDx, segDz) || 1;
    const rightX = -segDz / segLen;
    const rightZ = segDx / segLen;
    const heading = Math.atan2(segDx, segDz);
    const destBlock = this.dangerField.getBlockAt(trip.dest.x, trip.dest.z);

    const firstEdge = this.edgeLookup.get(`${origin.id}|${nextNode.id}`);
    const spawnHalf = Math.min(0.75, Math.max(0.18, (firstEdge?.width ?? 2.2) * 0.5 - 0.36));

    const makeOne = (
      kind: StreetPersonKind,
      laneNorm: number,
      sharedWalk?: number,
      companionSide?: number,
    ): StreetWalker => {
      const id = `street:${this.nextWalkerSeq++}`;
      const look = this.rng.int(1, 0x7fffffff);
      const params = this.createWalkerParams(kind);
      const walkSpeed = sharedWalk ?? params.walkSpeed;
      const laneOffset = laneNorm * spawnHalf;
      const resolved = resolveFullCollision(
        origin.x,
        origin.z,
        origin.x + rightX * laneOffset,
        origin.z + rightZ * laneOffset,
        this.navMap,
        0.38,
        FURNITURE_BODY_RADIUS,
        this.obstacleIndex,
      );
      const affiliation = factionOfStreetKind(kind);
      const originPlace = this.placeIndex.byNavNodeId.get(origin.id) ?? null;
      const curBlock = this.dangerField.getBlockAt(resolved.x, resolved.z);
      const safety = this.dangerField.evaluatePersonSafety(
        {
          kind,
          affiliation,
          homeBlockId: anchors.homeBlockId,
          workBlockId: anchors.workBlockId,
          visitTieBlockId: anchors.visitTieBlockId,
          boldness: params.boldness,
        },
        resolved.x,
        resolved.z,
        hourOfDay,
      );
      const tieKind: "home" | "work" | "visit" | null =
        anchors.homeBlockId === curBlock.id
          ? "home"
          : anchors.workBlockId === curBlock.id
            ? "work"
            : anchors.visitTieBlockId === curBlock.id
              ? "visit"
              : null;
      const reason = tripReason(
        trip.destPlace,
        originPlace,
        hourOfDay,
        kind,
        effectivePair,
        destBlock.label,
        tieKind,
      );
      const originLabel = nodeLabel(origin, this.placeIndex);
      const destinationLabel = trip.destPlace ? trip.destPlace.label : nodeLabel(trip.dest, this.placeIndex);
      const y = streetHeight(resolved.x, resolved.z);

      const snapshot: StreetPerson = {
        id,
        kind,
        look,
        x: resolved.x,
        z: resolved.z,
        ...(y > 0.001 ? { y } : {}),
        heading,
        speed: walkSpeed,
        doing: "walk",
        provenance: {
          originLabel,
          destinationLabel,
          reason,
          originNodeId: origin.id,
          destinationNodeId: trip.dest.id,
          hasLocalTie: safety.hasTie,
          blockId: curBlock.id,
        },
      };

      return {
        id,
        scene: null,
        sceneStep: "there",
        sceneSec: 0,
        sceneFrom: { x: resolved.x, z: resolved.z },
        sceneWay: [],
        sceneRise: 0,
        sceneOnWay: false,
        sceneSeen: null,
        sceneLookSec: 0.5,
        act: { kind: "talk" },
        backSec: 0,
        kind,
        affiliation,
        look,
        walkSpeed,
        runSpeed: params.runSpeed,
        preferredLaneNorm: laneNorm,
        currentLane: laneOffset,
        turnRate: 0,
        boldness: params.boldness,
        homePlaceId: anchors.homePlaceId,
        workPlaceId: anchors.workPlaceId,
        homeBlockId: anchors.homeBlockId,
        workBlockId: anchors.workBlockId,
        visitTieBlockId: anchors.visitTieBlockId,
        currentBlockId: curBlock.id,
        hasLocalTie: safety.hasTie,
        hurryingThroughDanger: safety.hurry,
        dangerSpeedMult: safety.speedMultiplier,
        safetyCheckCooldownSec: this.rng.range(0.2, 0.6),
        phase: "walking",
        activePlace: trip.destPlace,
        doorPhaseSec: 0,
        indoorSec: 0,
        useActivity: "wait",
        useSec: 0,
        queueSec: 0,
        queueRetrySec: 0,
        carryActivity: null,
        carrySec: 0,
        pendingDepart: false,
        stand: null,
        seat: null,
        seatFrom: null,
        resting: false,
        restTrip: 0,
        restLookSec: 0,
        faceTo: null,
        x: resolved.x,
        z: resolved.z,
        prevX: resolved.x,
        prevZ: resolved.z,
        heading,
        speed: walkSpeed,
        doing: "walk",
        path: [...trip.path],
        pathIndex: 1,
        originNodeId: origin.id,
        destinationNodeId: trip.dest.id,
        originLabel,
        destinationLabel,
        reason,
        tripSeq: 1,
        companionSide,
        pauseSec: 0,
        postUpSec: 0,
        patrolClearSec: 0,
        fightWatchSec: 0,
        fightReaction: "none",
        activeFightKey: null,
        fleeSec: 0,
        unseenSec: 0,
        midBlockCooldownSec: 6,
        jaywalkTarget: null,
        escapeWay: [],
        escapeFrom: { x: resolved.x, z: resolved.z },
        stallSec: 0,
        wallPushSec: 0,
        blockedNodeId: null,
        blockedNodeSec: 0,
        snapshot,
      };
    };

    if (effectivePair) {
      const kindB = dispute ? "worker" : this.pickCompanionKind(
        primaryKind,
        hourOfDay,
        hood,
        originReading.block,
        originReading.danger,
      );
      const sharedWalk = this.rng.range(1.14, 1.36);
      const a = makeOne(primaryKind, dispute ? -0.74 : -0.42, sharedWalk, -1);
      const b = makeOne(kindB, dispute ? 0.74 : 0.42, sharedWalk, 1);
      a.partnerId = b.id;
      b.partnerId = a.id;
      a.snapshot.withIds = [b.id];
      b.snapshot.withIds = [a.id];
      if (!dispute) this.maybeStartPosted(origin, hourOfDay, a, b);
      this.walkers.push(a, b);
      return 2;
    }

    // Spread solo walkers across distinct left/right sidewalk lanes and avoid spawning
    // directly in-line behind another same-direction walker.
    const firstStepNode = this.navIndex.nodeById.get(trip.path[1]!);
    const travelHeading = firstStepNode
      ? Math.atan2(firstStepNode.x - origin.x, firstStepNode.z - origin.z)
      : 0;
    const rawSign = this.rng.next() < 0.5 ? -1 : 1;
    let laneNorm = rawSign * this.rng.range(0.24, 0.94);
    if (firstStepNode) {
      const segDx = firstStepNode.x - origin.x;
      const segDz = firstStepNode.z - origin.z;
      const segLen = Math.hypot(segDx, segDz) || 1;
      const dirX = segDx / segLen;
      const dirZ = segDz / segLen;
      const rightX = -dirZ;
      const rightZ = dirX;
      for (let i = 0; i < this.walkers.length; i++) {
        const other = this.walkers[i]!;
        if (other.phase === "indoors") continue;
        const dx = other.x - origin.x;
        const dz = other.z - origin.z;
        if (dx * dx + dz * dz > 36) continue;
        if (Math.cos(other.heading - travelHeading) < 0.85) continue;
        const otherLat = dx * rightX + dz * rightZ;
        laneNorm = otherLat >= 0 ? -this.rng.range(0.45, 0.94) : this.rng.range(0.45, 0.94);
        break;
      }
    }
    const w = makeOne(primaryKind, laneNorm);
    if (!kind) this.maybeStartPosted(origin, hourOfDay, w);
    this.walkers.push(w);
    return 1;
  }

  /**
   * Somebody off the train at a stop: out of the station's doors, or stepping onto Nawf Ave's platform (`y = 6.84 m`)
   * and down its stairs (`sw:nawf-stairs:*`), on their way home or to a shop.
   */
  private spawnTrainArrival(hourOfDay: number, station: Station): number {
    const platNode = this.navIndex.nodeById.get(station.placeId);
    if (!platNode) return 0;
    const house = this.placeIndex.byId.get(station.placeId), door = station.house && house ? { x: house.doorX, z: house.doorZ } : null;
    if (station.house && !door) return 0;
    if (!this.isClearOfBodies(door?.x ?? platNode.x, door?.z ?? platNode.z, door ? 0.8 : 1.4)) return 0;

    const h = ((hourOfDay % 24) + 24) % 24;
    const pool: readonly StreetPersonKind[] =
      h >= 22 || h < 5.5
        ? ["worker", "commuter", "resident"]
        : ["commuter", "commuter", "worker", "resident", "shopper"];
    // Whoever got on for this stop, or somebody from another hood.
    const on = this.riders.findIndex((r) => r.to === station.id && r.sec <= 0), rider = on >= 0 ? this.riders.splice(on, 1)[0]! : null;
    const others = STATIONS.filter((s) => s !== station), from = others.find((s) => s.id === rider?.from) ?? others[this.rng.int(0, others.length - 1)]!;
    const kind = rider?.kind ?? pool[this.rng.int(0, pool.length - 1)]!;
    const look = rider?.look ?? this.rng.int(1, 0x7fffffff);
    const id = `street:${this.nextWalkerSeq++}`;
    const anchors = this.pickPersonalAnchors(platNode, kind, hourOfDay);
    const params = this.createWalkerParams(kind);
    const safetyCtx: PersonSafetyContext = {
      kind,
      affiliation: null,
      homeBlockId: anchors.homeBlockId,
      workBlockId: anchors.workBlockId,
      visitTieBlockId: anchors.visitTieBlockId,
      boldness: params.boldness,
    };
    const trip = this.pickDestinationFor(platNode, hourOfDay, safetyCtx, {
      homePlaceId: anchors.homePlaceId,
      workPlaceId: anchors.workPlaceId,
      excludePlaceId: station.placeId,
      actorId: id,
      actorLook: look,
    });
    if (!trip || trip.path.length < 2) return 0;

    const nextNode = this.navIndex.nodeById.get(trip.path[1]!)!;
    const heading = station.house ? station.house.facing : Math.atan2(nextNode.x - platNode.x, nextNode.z - platNode.z);
    const at = door ?? platNode, doing = door ? ("walk" as const) : ("board" as const), originLabel = `the train from ${from.name}`;
    const destLabel = trip.destPlace ? trip.destPlace.label : nodeLabel(trip.dest, this.placeIndex);
    const curBlock = this.dangerField.getBlockAt(platNode.x, platNode.z);
    const reason =
      trip.destPlace?.role === "home"
        ? `home to ${destLabel} off the train from ${from.name}`
        : `off the train from ${from.name}, headed to ${destLabel}`;
    const y = streetHeight(platNode.x, platNode.z);

    const snapshot: StreetPerson = {
      id,
      kind,
      look,
      x: at.x,
      z: at.z,
      ...(y > 0.001 ? { y } : {}),
      heading,
      speed: 0,
      doing,
      provenance: {
        originLabel,
        destinationLabel: destLabel,
        reason,
        originNodeId: platNode.id,
        destinationNodeId: trip.dest.id,
        hasLocalTie: true,
        blockId: curBlock.id,
      },
    };

    const w: StreetWalker = {
      id,
      scene: null,
      sceneStep: "there",
      sceneSec: 0,
      sceneFrom: { x: 0, z: 0 },
      sceneWay: [],
      sceneRise: 0,
      sceneOnWay: false,
      sceneSeen: null,
      sceneLookSec: 0.5,
      act: { kind: "talk" },
      backSec: 0,
      kind,
      affiliation: null,
      look,
      walkSpeed: params.walkSpeed,
      runSpeed: params.runSpeed,
      preferredLaneNorm: this.rng.range(-0.45, 0.45),
      currentLane: 0,
      turnRate: 0,
      boldness: params.boldness,
      homePlaceId: anchors.homePlaceId,
      workPlaceId: anchors.workPlaceId,
      homeBlockId: anchors.homeBlockId,
      workBlockId: anchors.workBlockId,
      visitTieBlockId: anchors.visitTieBlockId ?? curBlock.id,
      currentBlockId: curBlock.id,
      hasLocalTie: true,
      hurryingThroughDanger: false,
      dangerSpeedMult: 1,
      safetyCheckCooldownSec: 0.4,
      phase: door ? "exiting_door" : "using_spot",
      activePlace: door ? house! : trip.destPlace,
      doorPhaseSec: 0,
      indoorSec: 0,
      useActivity: "board",
      useSec: this.rng.range(1.2, 2.2),
      queueSec: 0,
      queueRetrySec: 0,
      carryActivity: null,
      carrySec: 0,
      pendingDepart: false,
      stand: null,
      seat: null,
      seatFrom: null,
      resting: false,
      restTrip: 0,
      restLookSec: 0,
        faceTo: null,
      x: at.x,
      z: at.z,
      prevX: at.x,
      prevZ: at.z,
      heading,
      speed: 0,
      doing,
      path: [...trip.path],
      pathIndex: 1,
      originNodeId: platNode.id,
      destinationNodeId: trip.dest.id,
      originLabel,
      destinationLabel: destLabel,
      reason,
      tripSeq: 1,
      pauseSec: 0,
      postUpSec: 0,
      patrolClearSec: 0,
      fightWatchSec: 0,
      fightReaction: "none",
      activeFightKey: null,
      fleeSec: 0,
      unseenSec: 0,
      midBlockCooldownSec: 12,
      jaywalkTarget: null,
      escapeWay: [],
      escapeFrom: { x: at.x, z: at.z },
      stallSec: 0,
      wallPushSec: 0,
      blockedNodeId: null,
      blockedNodeSec: 0,
      snapshot,
    };

    this.walkers.push(w);
    this.trainStats.arrived++;
    return 1;
  }

  /** Someone already standing on their corner. Alone they face the sidewalk; two of them half face each other. */
  private maybeStartPosted(origin: NavNode, hourOfDay: number, w: StreetWalker, mate?: StreetWalker): void {
    if (origin.kind !== "sidewalk" || (w.kind !== "hustler" && w.affiliation === null)) return;
    if (this.rng.next() >= POSTED_SHARE) return;
    if (!this.dangerField.evaluatePersonSafety(this.walkerSafetyContext(w), w.x, w.z, hourOfDay).canPostUp) return;
    if (this.nearestPolice(w.x, w.z, PATROL_CLEAR_RADIUS)) return;
    const holdSec = this.rng.range(POST_UP_MIN_SEC, POST_UP_MAX_SEC);
    const ahead = 0.5;
    const faceX = mate ? (w.x + mate.x) / 2 + Math.sin(w.heading) * ahead : origin.x;
    const faceZ = mate ? (w.z + mate.z) / 2 + Math.cos(w.heading) * ahead : origin.z;
    for (const p of mate ? [w, mate] : [w]) {
      p.postUpSec = holdSec;
      p.speed = 0;
      p.doing = "post_up";
      if (Math.hypot(faceX - p.x, faceZ - p.z) > 0.2) p.heading = Math.atan2(faceX - p.x, faceZ - p.z);
      this.syncSnapshot(p);
    }
  }

  private maybeStartPersonalMidBlockCut(
    w: StreetWalker,
    fromNode: NavNode,
    toNode: NavNode,
    hourOfDay: number,
  ): void {
    if (w.jaywalkTarget || w.fleeSec > 0 || w.partnerId || w.midBlockCooldownSec > 0) return;
    if (fromNode.kind !== "sidewalk" || toNode.kind !== "sidewalk") return;
    if (Math.abs(toNode.z - fromNode.z) > 0.25) return;

    const lateNight = hourOfDay >= 21 || hourOfDay < 5;
    const minBold = lateNight ? 0.68 : 0.84;
    if (w.boldness < minBold) return;

    const fromAdj = this.navIndex.adjacency.get(fromNode.id);
    if (fromAdj?.some((a) => a.edge.kind === "crosswalk")) return;
    const toAdj = this.navIndex.adjacency.get(toNode.id);
    if (toAdj?.some((a) => a.edge.kind === "crosswalk")) return;

    const moveDirX = Math.sign(toNode.x - fromNode.x);
    let graphDist = 0;
    let prev = toNode;
    for (let idx = w.pathIndex + 1; idx < Math.min(w.path.length, w.pathIndex + 16); idx++) {
      const n = this.navIndex.nodeById.get(w.path[idx]!);
      if (!n) break;
      graphDist += Math.hypot(n.x - prev.x, n.z - prev.z);
      prev = n;
      const dz = Math.abs(n.z - w.z);
      const dx = n.x - w.x;
      if (
        n.kind === "sidewalk" &&
        dz >= 10.5 &&
        dz <= 14.0 &&
        Math.abs(dx) <= 32 &&
        (Math.abs(dx) < 12 || Math.sign(dx) === moveDirX) &&
        graphDist > 18
      ) {
        w.midBlockCooldownSec = 28;
        if (this.rng.next() > (lateNight ? 0.035 : 0.018)) return;

        const jitter = this.rng.range(-2.5, 2.5);
        const crossX = w.x + moveDirX * this.rng.range(1.0, 4.0) + jitter;
        if (edgeBlocked(crossX, w.z, crossX, n.z, 0.5)) return;
        if (touchesStreetObstacle(crossX, n.z, 0.38, this.obstacleIndex)) return;
        if (touchesStreetObstacle(crossX, w.z, 0.38, this.obstacleIndex)) return;

        w.jaywalkTarget = {
          x: crossX,
          z: n.z,
          resumeNodeId: n.id,
          resumeIndex: idx,
        };
        return;
      }
    }
  }

  private queryNearbyConnectedNodes(x: number, z: number, radius = 42): readonly NavNode[] {
    this.nodeQueryScratch.length = 0;
    const span = Math.ceil(radius / BODY_CELL);
    const cx = Math.floor(x / BODY_CELL);
    const cz = Math.floor(z / BODY_CELL);
    const rSq = radius * radius;
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const list = this.allNodeGrid.get(bodyCellKey(cx + dx, cz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const n = list[i]!;
          const nx = n.x - x;
          const nz = n.z - z;
          if (nx * nx + nz * nz <= rSq) {
            this.nodeQueryScratch.push(n);
          }
        }
      }
    }
    return this.nodeQueryScratch;
  }

  private planAwayRoute(
    w: StreetWalker,
    threat: { x: number; z: number },
    distanceAway: number,
    minClearance: number,
    reason: string,
    avoidNodeIds?: ReadonlySet<string>,
  ): void {
    const awayX = w.x - threat.x;
    const awayZ = w.z - threat.z;
    const awayLen = Math.hypot(awayX, awayZ) || 1;
    const goalX = w.x + (awayX / awayLen) * distanceAway;
    const goalZ = w.z + (awayZ / awayLen) * distanceAway;

    const downtown = DISTRICT_FRAMES.downtown.bounds;
    const excludeNode = this.excludeDowntown
      ? (n: NavNode) => inBounds(downtown, n.x, n.z)
      : undefined;

    const escape = findLocalEscapeRoute(w.x, w.z, {
      navMap: this.navMap,
      navIndex: this.navIndex,
      obstacleIndex: this.obstacleIndex,
      candidates: this.queryNearbyConnectedNodes(w.x, w.z, 42),
      avoidNodeIds,
      excludeNode,
      avoidRoadCrossing: true,
      preferToward: { x: goalX, z: goalZ },
      wallMargin: 0.35,
    });
    if (!escape) return;

    const startNode = escape.node;
    const startComp = this.navIndex.componentByNodeId.get(startNode.id);
    if (startComp === undefined) return;

    let best: NavNode | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.spawnNodes.length; i++) {
      const n = this.spawnNodes[i]!;
      if (n.id === startNode.id) continue;
      if (this.navIndex.componentByNodeId.get(n.id) !== startComp) continue;
      if (Math.hypot(n.x - threat.x, n.z - threat.z) < minClearance) continue;
      const d = Math.hypot(n.x - goalX, n.z - goalZ);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    if (!best) {
      // Fallback: pick any node in the same component farthest from threat if minClearance excluded all.
      let maxThreatDist = -1;
      for (let i = 0; i < this.spawnNodes.length; i++) {
        const n = this.spawnNodes[i]!;
        if (n.id === startNode.id) continue;
        if (this.navIndex.componentByNodeId.get(n.id) !== startComp) continue;
        const td = Math.hypot(n.x - threat.x, n.z - threat.z);
        if (td > maxThreatDist) {
          maxThreatDist = td;
          best = n;
        }
      }
    }
    if (!best) return;

    const routeGuard = this.excludeDowntown
      ? (n: NavNode) => (inBounds(downtown, n.x, n.z) ? Infinity : 1)
      : undefined;
    const path = findNavPath(this.navIndex, startNode.id, best.id, undefined, routeGuard);
    if (path && path.length >= 2) {
      w.path = path;
      w.escapeFrom = { x: w.x, z: w.z };
      const nextNode = this.navIndex.nodeById.get(path[1]!);
      if (escape.waypoints.length > 0) {
        w.escapeWay = escape.waypoints;
        w.pathIndex = 1;
      } else if (
        nextNode &&
        (!isSegmentClearOfWorld(w.x, w.z, nextNode.x, nextNode.z, this.navMap, 0.35) ||
          segmentCrossesCityRoad(w.x, w.z, nextNode.x, nextNode.z, 0.05))
      ) {
        w.escapeWay = [{ x: startNode.x, z: startNode.z }];
        w.pathIndex = 1;
      } else {
        w.escapeWay = [];
        w.pathIndex = 1;
      }
      w.jaywalkTarget = null;
      w.activePlace = null;
      w.stallSec = 0;
      w.wallPushSec = 0;
      w.sceneLookSec = Math.max(w.sceneLookSec, 10);
      w.restLookSec = Math.max(w.restLookSec, 10);
      w.originNodeId = startNode.id;
      w.originLabel = nodeLabel(startNode, this.placeIndex);
      w.destinationNodeId = best.id;
      w.destinationLabel = nodeLabel(best, this.placeIndex);
      w.reason = reason;
    }
  }

  private planFleeRoute(
    w: StreetWalker,
    danger: { x: number; z: number },
    avoidNodeIds?: ReadonlySet<string>,
  ): void {
    this.planAwayRoute(w, danger, 58, SCARED_RADIUS + 15, "fleeing street violence", avoidNodeIds);
  }

  private walkerSafetyContext(w: StreetWalker): PersonSafetyContext {
    return {
      kind: w.kind,
      affiliation: w.affiliation,
      homeBlockId: w.homeBlockId,
      workBlockId: w.workBlockId,
      visitTieBlockId: w.visitTieBlockId,
      boldness: w.boldness,
    };
  }

  /** Picks a free place to stand at `place`: on it, or in a row beside whoever is there. `beside` keeps a doorway clear. */
  private takeStand(w: StreetWalker, place: CityPlace, beside = false): void {
    w.stand = null;
    w.seat = null;
    const alongX = Math.cos(place.facing);
    const alongZ = -Math.sin(place.facing);
    const taken = (x: number, z: number) =>
      this.walkers.some((o) => {
        if (o === w || o.phase === "indoors") return false;
        const at = o.stand ?? (o.speed < 0.15 ? o : null);
        return at !== null && Math.hypot(at.x - x, at.z - z) < STAND_GAP - 0.05;
      });
    const start = this.rng.next() < 0.5 ? 1 : -1;
    for (let i = beside ? 1 : 0; i < 11; i++) {
      const offset = Math.ceil(i / 2) * STAND_GAP * (i % 2 ? start : -start);
      const x = place.x + alongX * offset;
      const z = place.z + alongZ * offset;
      if (taken(x, z)) continue;
      const free = resolveFullCollision(place.x, place.z, x, z, this.navMap, 0.38, FURNITURE_BODY_RADIUS, this.obstacleIndex);
      if (Math.hypot(free.x - x, free.z - z) > 0.12 || edgeBlocked(place.x, place.z, x, z, 0.3)) continue;
      w.stand = { x: free.x, z: free.z };
      return;
    }
  }

  /** Steps over to the place they picked. Returns true while still walking there. */
  /** The nearest free bench seat they can walk straight to from `from`, which is also where they go back to. */
  private takeSeat(w: StreetWalker, from: { x: number; z: number }, reach = SEAT_REACH): boolean {
    for (const seat of seatsNear(from.x, from.z, reach)) {
      const { x, z } = seat.front;
      if (this.walkers.some((o) => o !== w && o.stand && Math.hypot(o.stand.x - x, o.stand.z - z) < 0.3)) continue;
      if (!this.walksStraight(from, seat.front) || !this.walksStraight(seat.front, from)) continue;
      w.stand = { x, z };
      w.faceTo = seat.facing;
      w.seat = "taken";
      w.seatFrom = { x: from.x, z: from.z };
      w.useSec = this.rng.range(SEAT_SEC[0], SEAT_SEC[1]);
      return true;
    }
    return false;
  }
  /** Someone walking past a free bench may sit down on it for a while; their trip goes on afterwards. */
  private restOnBench(w: StreetWalker): boolean {
    if (!seatsNear(w.x, w.z, REST_REACH).length) return false;
    w.restTrip = w.tripSeq;
    if (this.rng.next() >= (REST_CHANCE[w.kind] ?? 0) || !this.takeSeat(w, w, REST_REACH)) return false;
    w.phase = "using_spot";
    w.useActivity = "sit";
    w.resting = true;
    w.reason = "resting on a bench";
    return true;
  }
  /** Whether stepToStand's steps get from `a` to `b` round whatever is between them. */
  private walksStraight(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
    let { x, z } = a;
    for (let i = 0; i < 80; i++) {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < 0.08) return true;
      const step = Math.min(d, 0.15);
      const to = resolveFullCollision(x, z, x + ((b.x - x) / d) * step, z + ((b.z - z) / d) * step, this.navMap, 0.38, FURNITURE_BODY_RADIUS, this.obstacleIndex);
      if (Math.hypot(to.x - x, to.z - z) < step * 0.4) return false;
      x = to.x;
      z = to.z;
    }
    return false;
  }
  private stepToStand(w: StreetWalker, dt: number): boolean {
    if (!w.stand) return false;
    const dx = w.stand.x - w.x;
    const dz = w.stand.z - w.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.08) return false;
    const pace = w.scene?.scene.via && w.sceneStep === "leaving" ? w.walkSpeed * (w.fleeSec > 0 ? 2 : 1) : w.walkSpeed * 0.7;
    const step = Math.min(dist, pace * dt);
    const to = resolveFullCollision(w.x, w.z, w.x + (dx / dist) * step, w.z + (dz / dist) * step, this.navMap, 0.38, FURNITURE_BODY_RADIUS, this.obstacleIndex);
    if (Math.hypot(to.x - w.x, to.z - w.z) < step * 0.2) {
      w.stand = null;
      return false;
    }
    w.x = to.x;
    w.z = to.z;
    w.speed = pace;
    w.heading = turnAngleToward(w.heading, Math.atan2(dx, dz), 6.5 * dt);
    w.doing = "walk";
    return true;
  }

  private assignNextTrip(
    w: StreetWalker,
    hourOfDay: number,
    fromPlace: CityPlace | null = null,
    preferShop = false,
  ): void {
    const curId = fromPlace?.navNodeId ?? w.path[Math.min(w.path.length - 1, w.pathIndex)] ?? w.destinationNodeId;
    let curNode = this.navIndex.nodeById.get(curId);
    let escapeWay: EscapePoint[] = [];
    // If the walker is physically separated from curNode by a fence/wall or far off-graph,
    // route from their real position through the real opening instead of assuming they stand on curNode.
    if (
      !curNode ||
      (!fromPlace && Math.hypot(curNode.x - w.x, curNode.z - w.z) > 3.5) ||
      !isSegmentClearOfWorld(w.x, w.z, curNode.x, curNode.z, this.navMap, 0.35)
    ) {
      const downtown = DISTRICT_FRAMES.downtown.bounds;
      const escape = findLocalEscapeRoute(w.x, w.z, {
        navMap: this.navMap,
        navIndex: this.navIndex,
        obstacleIndex: this.obstacleIndex,
        candidates: this.queryNearbyConnectedNodes(w.x, w.z, 42),
        avoidNodeIds: w.blockedNodeId ? new Set([w.blockedNodeId]) : undefined,
        excludeNode: this.excludeDowntown ? (n) => inBounds(downtown, n.x, n.z) : undefined,
        avoidRoadCrossing: true,
        wallMargin: 0.35,
      });
      if (escape) {
        curNode = escape.node;
        escapeWay = escape.waypoints;
      }
    }
    if (!curNode) return;
    const trip = this.pickDestinationFor(curNode, hourOfDay, this.walkerSafetyContext(w), {
      homePlaceId: w.homePlaceId,
      workPlaceId: w.workPlaceId,
      excludePlaceId: fromPlace?.id ?? null,
      actorId: w.id,
      actorLook: w.look,
      preferShop,
    });
    if (!trip) return;
    const destBlock = this.dangerField.getBlockAt(trip.dest.x, trip.dest.z);
    const tieKind: "home" | "work" | "visit" | null =
      w.homeBlockId === destBlock.id
        ? "home"
        : w.workBlockId === destBlock.id
          ? "work"
          : w.visitTieBlockId === destBlock.id
            ? "visit"
            : null;
    w.originNodeId = curNode.id;
    w.originLabel = fromPlace ? fromPlace.label : nodeLabel(curNode, this.placeIndex);
    w.destinationNodeId = trip.dest.id;
    w.destinationLabel = trip.destPlace ? trip.destPlace.label : nodeLabel(trip.dest, this.placeIndex);
    w.activePlace = trip.destPlace;
    w.reason = tripReason(
      trip.destPlace,
      fromPlace,
      hourOfDay,
      w.kind,
      Boolean(w.partnerId),
      destBlock.label,
      tieKind,
    );
    w.path = trip.path;
    w.pathIndex = 1;
    w.escapeWay = escapeWay;
    w.escapeFrom = { x: w.x, z: w.z };
    w.stallSec = 0;
    w.wallPushSec = 0;
    w.tripSeq++;
    w.jaywalkTarget = null;
    if (w.partnerId) {
      const p = this.findWalker(w.partnerId);
      if (p && p.phase !== "indoors" && Math.hypot(p.x - w.x, p.z - w.z) < 6) {
        // Two people out together leave a spot together: with the new trip still "using" the old one, the second would
        // set off from a place they have never been to, straight across the road.
        if (p.phase === "using_spot" || p.phase === "boarding_train") {
          this.smartRegistry.leave(p.id);
          p.phase = "walking";
          p.useSec = 0;
          p.resting = false;
        }
        p.originNodeId = w.originNodeId;
        p.originLabel = w.originLabel;
        p.destinationNodeId = w.destinationNodeId;
        p.destinationLabel = w.destinationLabel;
        p.activePlace = w.activePlace;
        p.reason = w.reason;
        p.path = [...trip.path];
        p.pathIndex = 1;
        p.escapeWay = escapeWay.map((pt) => ({ ...pt }));
        p.escapeFrom = { x: p.x, z: p.z };
        p.stallSec = 0;
        p.wallPushSec = 0;
        p.pauseSec = w.pauseSec;
        p.postUpSec = w.postUpSec;
        p.stand = null;
        p.seat = null;
        if (w.postUpSec > 0 && fromPlace) this.takeStand(p, fromPlace);
        p.jaywalkTarget = null;
      }
    }
  }

  /**
   * Recovers a walker who has been pushing against a fence/wall or stalled on a blocked leg:
   * remembers the failed target node briefly, finds an unobstructed path out of their current
   * physical position (including through gates/openings), and continues or replans cleanly.
   */
  private rerouteFromBlocked(
    w: StreetWalker,
    hourOfDay: number,
    danger: { x: number; z: number } | null,
  ): void {
    const failedNodeId =
      w.escapeWay.length === 0 ? (w.path[Math.min(w.pathIndex, w.path.length - 1)] ?? null) : null;
    if (failedNodeId) {
      w.blockedNodeId = failedNodeId;
      w.blockedNodeSec = 6.0;
    }
    w.stallSec = 0;
    w.wallPushSec = 0;
    w.jaywalkTarget = null;
    w.escapeWay = [];
    w.escapeFrom = { x: w.x, z: w.z };

    const avoid = w.blockedNodeId ? new Set([w.blockedNodeId]) : undefined;
    if (w.fleeSec > 0 && danger) {
      this.planFleeRoute(w, danger, avoid);
      return;
    }

    const downtown = DISTRICT_FRAMES.downtown.bounds;
    const excludeNode = this.excludeDowntown
      ? (n: NavNode) => inBounds(downtown, n.x, n.z)
      : undefined;
    const escape = findLocalEscapeRoute(w.x, w.z, {
      navMap: this.navMap,
      navIndex: this.navIndex,
      obstacleIndex: this.obstacleIndex,
      candidates: this.queryNearbyConnectedNodes(w.x, w.z, 42),
      avoidNodeIds: avoid,
      excludeNode,
      avoidRoadCrossing: true,
      wallMargin: 0.35,
    });
    if (!escape) {
      this.assignNextTrip(w, hourOfDay);
      return;
    }

    // Try to keep walking toward the current destination (or leader's destination if paired)
    // via the new unobstructed entry node so pairs stay together and shop trips complete.
    const routeGuard = this.excludeDowntown
      ? (n: NavNode) => (inBounds(downtown, n.x, n.z) ? Infinity : 1)
      : undefined;
    const mate = w.partnerId ? this.findWalker(w.partnerId) : undefined;
    const targetDestId =
      mate && mate.phase === "walking" && mate.destinationNodeId
        ? mate.destinationNodeId
        : w.destinationNodeId;
    if (
      targetDestId &&
      targetDestId !== escape.node.id &&
      targetDestId !== failedNodeId
    ) {
      const resumed = findNavPath(this.navIndex, escape.node.id, targetDestId, avoid, routeGuard);
      if (resumed && resumed.length >= 2) {
        w.path = resumed;
        w.pathIndex = 1;
        w.destinationNodeId = targetDestId;
        if (mate && mate.phase === "walking") {
          w.destinationLabel = mate.destinationLabel;
          w.activePlace = mate.activePlace;
        }
        w.escapeFrom = { x: w.x, z: w.z };
        const nextNode = this.navIndex.nodeById.get(resumed[1]!);
        w.escapeWay =
          escape.waypoints.length > 0
            ? escape.waypoints
            : nextNode &&
                (!isSegmentClearOfWorld(w.x, w.z, nextNode.x, nextNode.z, this.navMap, 0.35) ||
                  segmentCrossesCityRoad(w.x, w.z, nextNode.x, nextNode.z, 0.05))
              ? [{ x: escape.node.x, z: escape.node.z }]
              : [];
        w.originNodeId = escape.node.id;
        return;
      }
    }

    // Otherwise pick a brand-new reachable destination starting from `escape.node`.
    const trip = this.pickDestinationFor(escape.node, hourOfDay, this.walkerSafetyContext(w), {
      homePlaceId: w.homePlaceId,
      workPlaceId: w.workPlaceId,
      actorId: w.id,
      actorLook: w.look,
    });
    if (trip && trip.path.length >= 2) {
      w.originNodeId = escape.node.id;
      w.originLabel = nodeLabel(escape.node, this.placeIndex);
      w.destinationNodeId = trip.dest.id;
      w.destinationLabel = trip.destPlace ? trip.destPlace.label : nodeLabel(trip.dest, this.placeIndex);
      w.activePlace = trip.destPlace;
      w.path = trip.path;
      w.pathIndex = 1;
      w.escapeFrom = { x: w.x, z: w.z };
      const nextNode = this.navIndex.nodeById.get(trip.path[1]!);
      w.escapeWay =
        escape.waypoints.length > 0
          ? escape.waypoints
          : nextNode &&
              (!isSegmentClearOfWorld(w.x, w.z, nextNode.x, nextNode.z, this.navMap, 0.35) ||
                segmentCrossesCityRoad(w.x, w.z, nextNode.x, nextNode.z, 0.05))
            ? [{ x: escape.node.x, z: escape.node.z }]
            : [];
      w.tripSeq++;
      // Keep paired walkers together when the reroute changes destination.
      if (mate && mate.phase === "walking" && Math.hypot(mate.x - w.x, mate.z - w.z) < 6) {
        mate.originNodeId = w.originNodeId;
        mate.originLabel = w.originLabel;
        mate.destinationNodeId = w.destinationNodeId;
        mate.destinationLabel = w.destinationLabel;
        mate.activePlace = w.activePlace;
        mate.path = [...trip.path];
        mate.pathIndex = 1;
        mate.escapeFrom = { x: mate.x, z: mate.z };
        mate.escapeWay = w.escapeWay.map((pt) => ({ ...pt }));
        mate.stallSec = 0;
        mate.wallPushSec = 0;
        mate.jaywalkTarget = null;
      }
      return;
    }

    // Last resort: plan away from the blocked point.
    this.planAwayRoute(w, { x: w.x, z: w.z }, 32, 8, "finding another way around", avoid);
  }

  private nearestPolice(x: number, z: number, radius: number): StreetBody | null {
    let best: StreetBody | null = null;
    let bestDist = radius;
    for (let i = 0; i < this.policeScratch.length; i++) {
      const o = this.policeScratch[i]!;
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = o;
      }
    }
    return best;
  }

  private stepWalker(
    w: StreetWalker,
    dt: number,
    hourOfDay: number,
    danger: { x: number; z: number } | null,
    fight: StreetFight | null,
  ): void {
    w.prevX = w.x;
    w.prevZ = w.z;
    w.snapshot.act = undefined;
    w.midBlockCooldownSec = Math.max(0, w.midBlockCooldownSec - dt);
    w.patrolClearSec = Math.max(0, w.patrolClearSec - dt);

    // Phase: indoors — stay inside the exact building until dwell completes, then emerge from the same door.
    if (w.phase === "indoors") {
      w.indoorSec -= dt;
      if (w.indoorSec <= 0 && w.activePlace) {
        const place = w.activePlace;
        w.phase = "exiting_door";
        w.doorPhaseSec = 0;
        w.x = place.doorX;
        w.z = place.doorZ;
        w.prevX = place.doorX;
        w.prevZ = place.doorZ;
        w.heading = place.facing;
        w.turnRate = 0;
        w.speed = w.walkSpeed * 0.7;
        w.doing = "walk";
        this.syncSnapshot(w);
      }
      return;
    }

    // React to active gunfire / combat nearby.
    if (danger && w.scene?.scene.staff && Math.hypot(danger.x - w.x, danger.z - w.z) < SCARED_RADIUS) {
      // Down behind the counter.
      w.snapshot.act = DUCKING;
      w.doing = "wait";
      this.syncSnapshot(w);
      return;
    }
    if (danger && Math.hypot(danger.x - w.x, danger.z - w.z) < SCARED_RADIUS && w.scene?.scene.via && w.sceneStep !== "leaving") {
      w.sceneSec = 0;
      w.fleeSec = FLEE_DURATION_SEC;
    } else if (danger && Math.hypot(danger.x - w.x, danger.z - w.z) < SCARED_RADIUS && !w.scene?.scene.via) {
      const wasFleeing = w.fleeSec > 0;
      w.fleeSec = FLEE_DURATION_SEC;
      w.pauseSec = 0;
      w.postUpSec = 0;
      w.useSec = 0;
      w.queueSec = 0;
      w.carrySec = 0;
      w.fightReaction = "none";
      if (w.phase !== "walking") {
        if (w.activePlace) this.smartRegistry.leave(w.id, w.activePlace.id);
        this.leaveScene(w);
        w.phase = "walking";
        w.resting = false;
      }
      if (!wasFleeing) {
        this.planFleeRoute(w, danger);
      }
    }
    w.fleeSec = Math.max(0, w.fleeSec - dt);

    if (w.phase === "scene") {
      this.stepInScene(w, dt, hourOfDay, fight);
      return;
    }

    // Phase: boarding_train — board the off-map train at Nawf Ave Station platform (y = 6.84 m) and depart.
    if (w.phase === "boarding_train") {
      w.useSec -= dt;
      if (this.stepToStand(w, dt)) {
        this.syncSnapshot(w);
        return;
      }
      w.speed = 0;
      w.heading = turnAngleToward(w.heading, 0, 5.5 * dt);
      w.doing = "board";
      w.reason = "boarding the train at Nawf Ave Station";
      if (w.useSec <= 0 && this.stationWatched) {
        w.doing = "wait";
        w.reason = "waiting for the train at Nawf Ave Station";
        if (w.useSec < -TRAIN_PATIENCE_SEC) {
          const station = w.activePlace;
          if (station) this.smartRegistry.leave(w.id, station.id);
          w.phase = "walking";
          w.activePlace = null;
          this.assignNextTrip(w, hourOfDay, station);
        }
      } else if (w.useSec <= 0) {
        if (w.activePlace) this.smartRegistry.leave(w.id, w.activePlace.id);
        this.takeTrain(w, STATIONS[0]!);
      }
      this.syncSnapshot(w);
      return;
    }

    // Phase: queueing — waiting their turn outside a busy Hero shop, barbershop, or laundry.
    if (w.phase === "queueing" && w.activePlace) {
      const place = w.activePlace;
      w.queueSec -= dt;
      w.queueRetrySec -= dt;
      if (w.queueSec > 0 && this.stepToStand(w, dt)) {
        this.syncSnapshot(w);
        return;
      }
      w.speed = Math.max(0, w.speed - dt * 5);
      w.heading = turnAngleToward(w.heading, place.facing + Math.PI, 5.0 * dt);
      w.doing = "wait";
      w.reason = `waiting their turn outside ${place.label}`;
      if (w.queueRetrySec <= 0) {
        w.queueRetrySec = 0.5;
        if (this.smartRegistry.tryEnter(place.id, w.id)) {
          w.phase = "entering_door";
          w.doorPhaseSec = 0;
          this.syncSnapshot(w);
          return;
        }
      }
      if (w.queueSec <= 0) {
        this.smartRegistry.leave(w.id, place.id);
        w.phase = "walking";
        const skipped = place;
        w.activePlace = null;
        this.assignNextTrip(w, hourOfDay, skipped);
      }
      this.syncSnapshot(w);
      return;
    }

    // Phase: using_spot — browsing a stall, sitting at a park/bench, eating, playing court, or stepping off the train.
    if (w.phase === "using_spot") {
      w.useSec -= dt;
      if (w.useSec > 0 && this.stepToStand(w, dt)) {
        this.syncSnapshot(w);
        return;
      }
      w.speed = Math.max(0, w.speed - dt * 5);
      if (w.faceTo !== null) w.heading = turnAngleToward(w.heading, w.faceTo, 5.5 * dt);
      // Nobody sits on thin air: without a bench they stand around.
      w.doing = w.useActivity === "sit" && !(w.seat === "taken" && w.stand) ? "wait" : w.useActivity;
      if (w.useSec <= 0 && w.seat === "taken" && w.stand) {
        // Up on their feet first, then back the way they came.
        w.seat = "rising";
        w.doing = "wait";
        w.useSec = 1.6;
      } else if (w.useSec <= 0 && w.seat === "rising") {
        w.seat = "leaving";
        w.stand = w.seatFrom;
        w.faceTo = null;
        w.useSec = 14;
      } else if (w.seat === "leaving") {
        w.useSec = 0; // stepToStand has nowhere left to go: they are back
      }
      if (w.useSec <= 0) {
        w.seat = null;
        const finishedPlace = w.activePlace;
        const wasTrainArrival = w.useActivity === "board" && w.pathIndex < w.path.length;
        w.phase = "walking";
        if (w.resting) {
          w.resting = false;
          w.doing = "walk";
        } else if (wasTrainArrival) {
          // Commuter finished stepping off the train: now walk down the station stairs into The Nawf!
          w.doing = "walk";
        } else {
          if (finishedPlace) {
            const offer = this.smartRegistry.getOffer(finishedPlace.id);
            this.smartRegistry.leave(w.id, finishedPlace.id);
            if (offer?.postExitCarry) {
              w.carryActivity = offer.postExitCarry;
              w.carrySec = this.rng.range(14, 26);
            }
          }
          w.activePlace = null;
          this.assignNextTrip(w, hourOfDay, finishedPlace);
        }
      }
      this.syncSnapshot(w);
      return;
    }

    // Phase: entering_door — turn to facing + PI and step cleanly up to the doorway threshold, then go indoors.
    if (w.phase === "entering_door" && w.activePlace) {
      const place = w.activePlace;
      w.doorPhaseSec += dt;
      const intoHeading = place.facing + Math.PI;
      const dx = place.doorX - w.x;
      const dz = place.doorZ - w.z;
      const dist = Math.hypot(dx, dz);
      const targetHeading = dist > 0.12 ? Math.atan2(dx, dz) : intoHeading;
      w.heading = turnAngleToward(w.heading, targetHeading, 6.5 * dt);
      if (dist > 0.12) {
        const step = Math.min(dist, w.walkSpeed * 0.78 * dt);
        w.x += (dx / dist) * step;
        w.z += (dz / dist) * step;
        w.speed = dt > 0 ? step / dt : 0;
        w.doing = "walk";
      } else {
        w.speed = 0;
        w.doing = "wait";
      }
      const aligned = Math.abs(shortestAngleDelta(w.heading, intoHeading)) < 0.45;
      if ((dist <= 0.16 && aligned) || w.doorPhaseSec >= doorTimeLimit(place, w.walkSpeed)) {
        const offer = this.smartRegistry.getOffer(place.id);
        const station = stationOf(place.id);
        w.phase = "indoors";
        if (station) {
          this.smartRegistry.leave(w.id, place.id);
          this.takeTrain(w, station);
          return;
        }
        w.speed = 0;
        w.doing = "wait";
        w.indoorSec = offer
          ? this.rng.range(offer.serviceMinSec, offer.serviceMaxSec)
          : place.role === "home" || place.role === "work"
            ? this.rng.range(45, 95)
            : this.rng.range(18, 42);
        return;
      }
      this.syncSnapshot(w);
      return;
    }

    // Phase: exiting_door — emerge from (doorX, doorZ) out to (place.x, place.z) facing outward, then start next trip.
    if (w.phase === "exiting_door" && w.activePlace) {
      const place = w.activePlace;
      w.doorPhaseSec += dt;
      const dx = place.x - w.x;
      const dz = place.z - w.z;
      const dist = Math.hypot(dx, dz);
      const targetHeading = dist > 0.12 ? Math.atan2(dx, dz) : place.facing;
      w.heading = turnAngleToward(w.heading, targetHeading, 6.5 * dt);
      if (dist > 0.14) {
        const step = Math.min(dist, w.walkSpeed * 0.8 * dt);
        w.x += (dx / dist) * step;
        w.z += (dz / dist) * step;
        w.speed = dt > 0 ? step / dt : 0;
        w.doing = "walk";
      }
      if (dist <= 0.18 || w.doorPhaseSec >= doorTimeLimit(place, w.walkSpeed)) {
        const exitedPlace = place;
        const offer = this.smartRegistry.getOffer(exitedPlace.id);
        this.smartRegistry.leave(w.id, exitedPlace.id);
        if (offer?.postExitCarry) {
          w.carryActivity = offer.postExitCarry;
          w.carrySec = this.rng.range(16, 28);
        }
        w.phase = "walking";
        w.activePlace = null;
        this.assignNextTrip(w, hourOfDay, exitedPlace);
      }
      this.syncSnapshot(w);
      return;
    }

    // Periodic local block safety check (~5 Hz, zero allocations) so boundary crossings update promptly.
    w.safetyCheckCooldownSec -= dt;
    if (w.safetyCheckCooldownSec <= 0) {
      w.safetyCheckCooldownSec = 0.2;
      const safety = this.dangerField.evaluatePersonSafety(this.walkerSafetyContext(w), w.x, w.z, hourOfDay);
      w.currentBlockId = safety.reading.block.id;
      w.hasLocalTie = safety.hasTie;
      w.hurryingThroughDanger = safety.hurry;
      w.dangerSpeedMult = safety.speedMultiplier;
      if (safety.hurry && w.fleeSec <= 0 && w.fightReaction === "none") {
        w.pauseSec = 0;
        w.postUpSec = 0;
        if (isOrdinaryCivilianKind(w.kind) && !safety.hasTie) {
          w.reason = safety.reason;
        }
      }
    }

    // React to a live street fight nearby (PR #283 / docs/handoff/gemini-police-and-crowd.md #2).
    if (fight && w.fleeSec <= 0) {
      const fd = Math.hypot(w.x - fight.x, w.z - fight.z);
      const fightKey = `${fight.ids[0]}|${fight.ids[1]}`;
      if (fd < FIGHT_REACT_RADIUS) {
        if (w.activeFightKey !== fightKey) {
          w.activeFightKey = fightKey;
          const mate = w.partnerId ? this.findWalker(w.partnerId) : undefined;
          let willWatch: boolean;
          if (mate && mate.activeFightKey === fightKey && mate.fightReaction !== "none") {
            willWatch = mate.fightReaction === "watch";
          } else {
            const selfCanWatch =
              w.kind !== "elder" &&
              w.kind !== "shopper" &&
              (w.affiliation !== null || w.kind === "hustler" || w.kind === "youth" || w.boldness >= 0.62);
            const mateCanWatch =
              !mate ||
              (mate.kind !== "elder" &&
                mate.kind !== "shopper" &&
                (mate.affiliation !== null || mate.kind === "hustler" || mate.kind === "youth" || mate.boldness >= 0.62));
            willWatch = selfCanWatch && mateCanWatch;
          }
          w.fightReaction = willWatch ? "watch" : "avoid";
          w.pauseSec = 0;
          w.postUpSec = 0;
          if (!willWatch) {
            const closeToDoor =
              w.activePlace?.canEnter &&
              fd > 5.0 &&
              Math.hypot(w.x - w.activePlace.x, w.z - w.activePlace.z) < 10.0;
            if (!closeToDoor) {
              // A step or two backwards with their eyes on it, then they turn and go.
              if (fd < 9 && !w.partnerId) w.backSec = this.rng.range(0.9, 1.7);
              this.planAwayRoute(w, fight, 36, FIGHT_REACT_RADIUS + 8, "steering clear of a street fight");
              if (mate && mate.activeFightKey !== fightKey) {
                mate.activeFightKey = fightKey;
                mate.fightReaction = "avoid";
                mate.pauseSec = 0;
                mate.postUpSec = 0;
                this.planAwayRoute(mate, fight, 36, FIGHT_REACT_RADIUS + 8, "steering clear of a street fight");
              }
            }
          } else {
            w.reason = "watching a street fight";
            if (mate && mate.activeFightKey !== fightKey) {
              mate.activeFightKey = fightKey;
              mate.fightReaction = "watch";
              mate.pauseSec = 0;
              mate.postUpSec = 0;
              mate.reason = "watching a street fight";
            }
          }
        }
        if (w.fightReaction === "watch") {
          const toFightHeading = Math.atan2(fight.x - w.x, fight.z - w.z);
          w.heading = turnAngleToward(w.heading, toFightHeading, 5.5 * dt);
          if (fd < FIGHT_WATCH_MIN_DIST) {
            // Gently step back out of the fighters' swing radius using full wall/furniture collision (staying off roads).
            const awayX = (w.x - fight.x) / (fd || 1);
            const awayZ = (w.z - fight.z) / (fd || 1);
            const step = Math.min(FIGHT_WATCH_MIN_DIST - fd, w.walkSpeed * 0.75 * dt);
            const resolved = this.resolveOffRoadStep(w.x, w.z, w.x + awayX * step, w.z + awayZ * step);
            w.x = resolved.x;
            w.z = resolved.z;
            w.speed = dt > 0 ? Math.hypot(w.x - w.prevX, w.z - w.prevZ) / dt : 0;
            w.doing = "wait";
            w.act.kind = "backoff";
            w.snapshot.act = w.act;
            this.syncSnapshot(w);
            return;
          } else if (fd <= FIGHT_WATCH_MAX_DIST) {
            w.speed = Math.max(0, w.speed - dt * 5);
            w.doing = "wait";
            w.act.kind = "watch";
            w.snapshot.act = w.act;
            this.syncSnapshot(w);
            return;
          }
        }
        if (w.backSec > 0) {
          w.backSec -= dt;
          this.backAway(w, fight, w.walkSpeed * 0.62, dt);
          w.act.kind = "backoff";
          w.snapshot.act = w.act;
          this.syncSnapshot(w);
          return;
        }
      }
    } else if (w.activeFightKey) {
      // Fight ended: watchers linger briefly to see it settle, then walk on normally.
      w.activeFightKey = null;
      if (w.fightReaction === "watch") {
        w.fightWatchSec = this.rng.range(1.2, 3.4);
      }
      w.fightReaction = "none";
    }

    if (w.fightWatchSec > 0 && w.fleeSec <= 0) {
      w.fightWatchSec = Math.max(0, w.fightWatchSec - dt);
      w.speed = Math.max(0, w.speed - dt * 4);
      w.doing = "wait";
      if (w.fightWatchSec <= 0) {
        this.assignNextTrip(w, hourOfDay);
      }
      this.syncSnapshot(w);
      return;
    }

    // Patrol corner-clearing (docs/handoff/gemini-police-and-crowd.md #3):
    // Hustlers and posted gang lookouts on rough corners calmly drift off when an officer passes.
    if (this.policeScratch.length > 0 && w.fleeSec <= 0 && w.patrolClearSec <= 0) {
      const isCornerWorker = w.kind === "hustler" || (w.affiliation !== null && w.postUpSec > 0);
      if (isCornerWorker) {
        const officer = this.nearestPolice(w.x, w.z, PATROL_CLEAR_RADIUS);
        if (officer) {
          w.postUpSec = 0;
          w.pauseSec = 0;
          w.patrolClearSec = this.rng.range(18, 28);
          this.planAwayRoute(
            w,
            officer,
            38,
            PATROL_CLEAR_RADIUS + 10,
            "drifting off the corner as police pass",
          );
        }
      }
    }

    // Active corner post-up for gang members on home turf & hustlers on rough blocks.
    if (w.postUpSec > 0 && w.fleeSec <= 0) {
      w.postUpSec = Math.max(0, w.postUpSec - dt);
      if (this.stepToStand(w, dt)) {
        this.syncSnapshot(w);
        return;
      }
      w.speed = Math.max(0, w.speed - dt * 4);
      w.doing = w.speed > 0.15 ? "walk" : "post_up";
      this.syncSnapshot(w);
      return;
    }

    // Brief natural pause at a corner or outdoor hangout spot (not a collision freeze).
    if (w.pauseSec > 0 && w.fleeSec <= 0) {
      w.pauseSec = Math.max(0, w.pauseSec - dt);
      w.speed = Math.max(0, w.speed - dt * 4);
      w.doing = w.speed > 0.15 ? "walk" : "wait";
      this.syncSnapshot(w);
      return;
    }

    w.stand = null;
    const nearby = this.queryNearbyBodies(w.x, w.z);

    // Handle active personal mid-block cut across an empty street.
    if (w.jaywalkTarget) {
      const jt = w.jaywalkTarget;
      const res = stepPedestrianLocomotion(
        {
          id: w.id,
          x: w.x,
          z: w.z,
          heading: w.heading,
          speed: w.speed,
          desiredSpeed: w.walkSpeed * 1.18,
          preferredLaneNorm: 0,
          currentLane: 0,
          turnRate: w.turnRate,
          fleeing: false,
        },
        {
          fromX: w.x,
          fromZ: w.z,
          toX: jt.x,
          toZ: jt.z,
          width: 2.0,
          isCrosswalk: true,
        },
        nearby,
        this.navMap,
        dt,
        this.obstacleIndex,
        0.36,
      );
      w.x = res.x;
      w.z = res.z;
      w.heading = res.heading;
      w.turnRate = res.turnRate;
      w.speed = res.speed;
      w.doing = "walk";
      if (Math.hypot(jt.x - w.x, jt.z - w.z) < 0.9 || res.collidedWorld) {
        w.pathIndex = Math.min(w.path.length, jt.resumeIndex + 1);
        w.jaywalkTarget = null;
      }
      this.syncSnapshot(w);
      return;
    }

    if (w.blockedNodeSec > 0) {
      w.blockedNodeSec = Math.max(0, w.blockedNodeSec - dt);
      if (w.blockedNodeSec <= 0) w.blockedNodeId = null;
    }

    // Handle active off-graph escape waypoints (walking out of a fenced lot, court, yard, or park).
    if (w.escapeWay.length > 0) {
      const wp = w.escapeWay[0]!;
      const nextWp =
        w.escapeWay[1] ??
        (w.pathIndex < w.path.length ? this.navIndex.nodeById.get(w.path[w.pathIndex]!) : undefined);
      const fleeing = w.fleeSec > 0;
      const avoidingFight = w.fightReaction === "avoid" && Boolean(fight);
      const speedBoost = avoidingFight ? 1.26 : w.hurryingThroughDanger ? w.dangerSpeedMult : 1.0;
      const desiredSpeed = fleeing ? w.runSpeed : w.walkSpeed * speedBoost;
      const prevDist = Math.hypot(wp.x - w.x, wp.z - w.z);
      const res = stepPedestrianLocomotion(
        {
          id: w.id,
          x: w.x,
          z: w.z,
          heading: w.heading,
          speed: w.speed,
          desiredSpeed,
          preferredLaneNorm: 0,
          currentLane: 0,
          turnRate: w.turnRate,
          fleeing,
        },
        {
          fromX: w.escapeFrom.x,
          fromZ: w.escapeFrom.z,
          toX: wp.x,
          toZ: wp.z,
          nextX: nextWp?.x,
          nextZ: nextWp?.z,
          width: 1.5,
          isCrosswalk: false,
          isApproach: true,
        },
        nearby,
        this.navMap,
        dt,
        this.obstacleIndex,
        0.38,
      );
      const moved = Math.hypot(res.x - w.x, res.z - w.z);
      w.x = res.x;
      w.z = res.z;
      w.heading = res.heading;
      w.turnRate = res.turnRate;
      w.speed = res.speed;
      w.currentLane = res.currentLane;
      if (w.carrySec > 0) {
        w.carrySec = Math.max(0, w.carrySec - dt);
        if (w.carrySec <= 0) w.carryActivity = null;
      }
      w.doing = fleeing
        ? "flee"
        : res.speed > 0.12
          ? w.carrySec > 0 && w.carryActivity
            ? w.carryActivity
            : "walk"
          : "wait";

      const newDist = Math.hypot(wp.x - w.x, wp.z - w.z);
      if (res.reachedWaypoint || newDist <= 0.42) {
        w.escapeWay.shift();
        w.escapeFrom = { x: w.x, z: w.z };
        w.stallSec = 0;
        w.wallPushSec = 0;
      } else {
        const progress = prevDist - newDist;
        const impeded = progress < 0.45 * dt || moved < 0.55 * dt;
        if (res.collidedWorld && impeded) w.wallPushSec += dt;
        else w.wallPushSec = Math.max(0, w.wallPushSec - dt * 1.5);
        if (progress < 0.15 * dt || moved < 0.22 * dt) w.stallSec += dt;
        else w.stallSec = Math.max(0, w.stallSec - dt * 2.0);
        if (w.wallPushSec >= 0.95 || w.stallSec >= 1.4) {
          this.rerouteFromBlocked(w, hourOfDay, danger);
        }
      }
      this.syncSnapshot(w);
      return;
    }

    if (w.pathIndex >= w.path.length) {
      const arrivedPlace = w.activePlace;
      const offer = arrivedPlace ? this.smartRegistry.getOffer(arrivedPlace.id) : undefined;

      // 1. Nawf Ave Station departure: rider climbed the stairs to the platform -> board off-map train & depart.
      if (w.fleeSec <= 0 && offer?.isTrainPlatform && w.id !== this.kept) {
        this.smartRegistry.tryEnter(arrivedPlace!.id, w.id);
        w.phase = "boarding_train";
        this.takeStand(w, arrivedPlace!);
        w.useActivity = "board";
        w.useSec = this.rng.range(offer.serviceMinSec, offer.serviceMaxSec);
        w.speed = 0;
        w.doing = "board";
        w.reason = "boarding the train at Nawf Ave Station";
        this.syncSnapshot(w);
        return;
      }

      // 2. Enterable building door: check live capacity via SmartPlaceRegistry; if full, wait their turn outside!
      if (
        w.fleeSec <= 0 &&
        arrivedPlace?.canEnter &&
        !w.partnerId &&
        w.id !== this.kept &&
        w.kind !== "hustler" &&
        w.kind !== "unhoused"
      ) {
        if (this.smartRegistry.tryEnter(arrivedPlace.id, w.id)) {
          w.phase = "entering_door";
          w.doorPhaseSec = 0;
        } else {
          this.smartRegistry.joinQueue(arrivedPlace.id, w.id);
          w.phase = "queueing";
          this.takeStand(w, arrivedPlace, true);
          w.queueSec = this.rng.range(10, 20);
          w.queueRetrySec = 0.5;
          w.speed = 0;
          w.doing = "wait";
          w.reason = `waiting their turn outside ${arrivedPlace.label}`;
        }
        this.syncSnapshot(w);
        return;
      }

      const safety = this.dangerField.evaluatePersonSafety(this.walkerSafetyContext(w), w.x, w.z, hourOfDay);
      const policeNear = this.nearestPolice(w.x, w.z, PATROL_CLEAR_RADIUS) !== null;

      if (w.fleeSec <= 0 && safety.canPostUp && w.patrolClearSec <= 0 && !policeNear && (w.kind === "hustler" || w.affiliation !== null)) {
        w.postUpSec = this.rng.range(POST_UP_MIN_SEC, POST_UP_MAX_SEC);
        if (arrivedPlace) this.takeStand(w, arrivedPlace);
        w.speed = 0;
        w.doing = "post_up";
        this.assignNextTrip(w, hourOfDay, arrivedPlace);
        this.syncSnapshot(w);
        return;
      }

      // 3. Outdoor smart-object use (browsing market stalls, sitting at parks/benches, eating, waiting at bus shelters).
      if (w.fleeSec <= 0 && !safety.hurry && arrivedPlace && offer && !arrivedPlace.canEnter) {
        if (this.smartRegistry.tryEnter(arrivedPlace.id, w.id)) {
          w.faceTo = arrivedPlace.facing || null;
          w.seat = null;
          w.resting = false;
          w.phase = "using_spot";
          // Only a crew, a hustler or a kid holds a corner; anybody else out there is just standing around.
          w.useActivity = offer.outdoorActivity === "post_up" && !holdsCorner(w.kind) ? "wait" : offer.outdoorActivity;
          w.useSec = this.rng.range(
            Math.min(offer.serviceMinSec, 10),
            Math.min(offer.serviceMaxSec, 24),
          );
          if (offer.outdoorActivity !== "sit" || !this.takeSeat(w, arrivedPlace)) this.takeStand(w, arrivedPlace);
          w.speed = 0;
          w.doing = w.useActivity === "sit" ? "wait" : w.useActivity;
          if (w.useActivity === "sit") w.reason = `sitting at ${arrivedPlace.label}`;
          else if (w.useActivity === "browse") w.reason = `browsing ${arrivedPlace.label}`;
          else if (w.useActivity === "eat") w.reason = `eating at ${arrivedPlace.label}`;
          const mate = w.partnerId ? this.findWalker(w.partnerId) : undefined;
          if (mate && mate.phase === "walking" && mate.fleeSec <= 0 && Math.hypot(mate.x - w.x, mate.z - w.z) < 6) {
            this.smartRegistry.tryEnter(arrivedPlace.id, mate.id);
            mate.phase = "using_spot";
            mate.activePlace = arrivedPlace;
            mate.useActivity = w.useActivity === "post_up" && !holdsCorner(mate.kind) ? "wait" : w.useActivity;
            mate.useSec = w.useSec;
            mate.reason = w.reason;
            mate.faceTo = w.faceTo;
            mate.seat = null;
            if (w.useActivity !== "sit" || !this.takeSeat(mate, arrivedPlace)) this.takeStand(mate, arrivedPlace);
            mate.useSec = w.useSec;
            this.syncSnapshot(mate);
          }
          this.syncSnapshot(w);
          return;
        }
      }

      const hasRealOutdoorStop =
        arrivedPlace !== null &&
        (arrivedPlace.role === "hangout" ||
          arrivedPlace.role === "transit" ||
          w.kind === "unhoused");
      if (w.fleeSec <= 0 && !safety.hurry && hasRealOutdoorStop) {
        w.pauseSec = this.rng.range(5.5, 13.0);
        this.assignNextTrip(w, hourOfDay, arrivedPlace);
        w.speed = 0;
        w.doing = "wait";
        this.syncSnapshot(w);
        return;
      }

      // Through-trip or non-pausing arrival: keep moving straight into the next leg instead of
      // standing dead on an empty sidewalk with no reason.
      w.pauseSec = 0;
      this.assignNextTrip(w, hourOfDay, arrivedPlace);
      this.syncSnapshot(w);
      return;
    }

    const fromId = w.path[Math.max(0, w.pathIndex - 1)]!;
    const toId = w.path[w.pathIndex]!;
    const fromNode = this.navIndex.nodeById.get(fromId);
    const toNode = this.navIndex.nodeById.get(toId);
    if (!fromNode || !toNode) {
      w.pathIndex++;
      this.syncSnapshot(w);
      return;
    }

    const nextNode =
      w.pathIndex + 1 < w.path.length
        ? this.navIndex.nodeById.get(w.path[w.pathIndex + 1]!)
        : undefined;
    const edge = this.edgeLookup.get(`${fromId}|${toId}`);
    const isApproach =
      w.pathIndex === 0 ||
      edge?.kind === "approach" ||
      toNode.kind === "door" ||
      toNode.kind === "porch" ||
      toNode.kind === "portal" ||
      toNode.kind === "spot" ||
      fromNode.kind === "door" ||
      fromNode.kind === "porch" ||
      fromNode.kind === "portal" ||
      fromNode.kind === "spot";
    const isCrosswalk =
      edge?.kind === "crosswalk" || fromNode.kind === "crosswalk" || toNode.kind === "crosswalk";
    const fleeing = w.fleeSec > 0;
    const avoidingFight = w.fightReaction === "avoid" && Boolean(fight);
    if (!fleeing && !avoidingFight && !fight && !isCrosswalk && !w.partnerId && !w.hurryingThroughDanger && w.restTrip !== w.tripSeq) {
      w.restLookSec -= dt;
      if (w.restLookSec <= 0) {
        w.restLookSec = 0.8;
        if (this.restOnBench(w)) {
          this.syncSnapshot(w);
          return;
        }
      }
    }
    const onShopErrand =
      w.activePlace !== null &&
      (w.activePlace.role === "shop" || w.activePlace.role === "food" || w.activePlace.role === "service");
    if (!fleeing && !avoidingFight && !fight && !isCrosswalk && !w.partnerId && !w.hurryingThroughDanger && !onShopErrand && this.scenes.length) {
      w.sceneLookSec -= dt;
      if (w.sceneLookSec <= 0) {
        w.sceneLookSec = 0.7;
        if (this.joinScene(w)) {
          this.syncSnapshot(w);
          return;
        }
      }
    }
    const speedBoost = avoidingFight ? 1.26 : w.hurryingThroughDanger ? w.dangerSpeedMult : 1.0;
    const desiredSpeed = fleeing
      ? w.runSpeed
      : isCrosswalk
        ? w.walkSpeed * 1.08 * speedBoost
        : w.walkSpeed * speedBoost;

    const segFromX = w.pathIndex === 0 ? w.x : fromNode.x;
    const segFromZ = w.pathIndex === 0 ? w.z : fromNode.z;
    const prevTargetDist = Math.hypot(toNode.x - w.x, toNode.z - w.z);

    const res = stepPedestrianLocomotion(
      {
        id: w.id,
        x: w.x,
        z: w.z,
        heading: w.heading,
        speed: w.speed,
        desiredSpeed,
        preferredLaneNorm: isApproach ? 0 : w.preferredLaneNorm,
        currentLane: w.currentLane,
        partnerId: fleeing ? undefined : w.partnerId,
        companionSide: w.companionSide,
        turnRate: w.turnRate,
        fleeing,
      },
      {
        fromX: segFromX,
        fromZ: segFromZ,
        toX: toNode.x,
        toZ: toNode.z,
        nextX: nextNode?.x,
        nextZ: nextNode?.z,
        width: edge?.width ?? 2.4,
        isCrosswalk,
        isApproach,
      },
      nearby,
      this.navMap,
      dt,
      this.obstacleIndex,
      0.38,
    );

    const moved = Math.hypot(res.x - w.x, res.z - w.z);
    w.x = res.x;
    w.z = res.z;
    w.heading = res.heading;
    w.turnRate = res.turnRate;
    w.speed = res.speed;
    w.currentLane = res.currentLane;
    if (w.carrySec > 0) {
      w.carrySec = Math.max(0, w.carrySec - dt);
      if (w.carrySec <= 0) w.carryActivity = null;
    }
    w.doing = fleeing
      ? "flee"
      : res.speed > 0.12
        ? w.carrySec > 0 && w.carryActivity
          ? w.carryActivity
          : "walk"
        : "wait";

    const newTargetDist = Math.hypot(toNode.x - w.x, toNode.z - w.z);
    if (res.reachedWaypoint) {
      w.pathIndex++;
      w.stallSec = 0;
      w.wallPushSec = 0;
    } else {
      const progress = prevTargetDist - newTargetDist;
      const impeded = progress < 0.45 * dt || moved < 0.55 * dt;
      if (res.collidedWorld && impeded) w.wallPushSec += dt;
      else w.wallPushSec = Math.max(0, w.wallPushSec - dt * 1.5);
      const touchingBarrier = res.collidedWorld || res.collidedFurniture;
      if (touchingBarrier ? progress < 0.15 * dt || moved < 0.25 * dt : moved < 0.22 * dt) {
        w.stallSec += dt;
      } else {
        w.stallSec = Math.max(0, w.stallSec - dt * 2.0);
      }
      const stallLimit = touchingBarrier ? 1.4 : w.partnerId ? 2.6 : 1.9;
      if (w.wallPushSec >= 0.95 || w.stallSec >= stallLimit) {
        this.rerouteFromBlocked(w, hourOfDay, danger);
      }
    }

    this.syncSnapshot(w);
  }

  // ------------------------------------------------------------------ people staying put (streetScenes.ts)

  /** Keeps the scenes near the player going: decides which are on, how many are in them, and brings people in out of sight. */
  private fillScenes(dt: number, ctx: StreetCrowdContext, target: number, opening: boolean): number {
    this.speakClock += dt;
    if (!this.scenes.length) return 0;
    if (this.sceneHour > ctx.hourOfDay + 6) this.sceneDay++;
    this.sceneHour = ctx.hourOfDay;
    this.sceneCooldownSec -= dt;
    if (!opening && this.sceneCooldownSec > 0) return 0;
    this.sceneCooldownSec = SCENE_EVERY_SEC;
    const { player } = ctx;
    const near: { live: LiveScene; d: number }[] = [];
    for (const scene of this.scenes) {
      const d = Math.hypot(scene.x - player.x, scene.z - player.z);
      let live = this.live.get(scene.id);
      if (d > SCENE_RANGE + (live ? 14 : 0)) {
        if (live && live.people.every((w) => !w)) this.live.delete(scene.id);
        continue;
      }
      if (!live) {
        live = {
          scene, usable: scene.posts.map((p) => this.postUsable(scene, p)), people: scene.posts.map(() => null), want: 0,
          game: scene.court && (scene.kind === "ball" || scene.kind === "kick")
            ? new PickupGame(scene.id, scene.kind, scene.court, new SeededRng((this.rng.seed ^ Math.round(scene.x * 131 + scene.z * 17)) >>> 0))
            : null,
          moves: new Map(),
        };
        this.live.set(scene.id, live);
      }
      live.want = sceneGoing(scene, ctx.hourOfDay, this.sceneDay) ? sceneSize(scene, ctx.hourOfDay, this.sceneDay) : 0;
      if (
        live.want > 0 &&
        (scene.kind === "hang" || scene.kind === "dice" || scene.kind === "stoop" || scene.kind === "barrel")
      ) {
        const sup = this.wordLedger.cornerSuppressionAt(scene.x, scene.z, this.nowCampaignMin);
        if (sup >= 0.68) live.want = 0;
        else if (sup > 0.12) live.want = Math.max(0, Math.round(live.want * (1 - sup)));
      }
      near.push({ live, d });
    }
    for (const { live } of near) {
      // Those who can't be seen to walk off go when nobody is looking.
      let extra = live.people.filter(Boolean).length - live.want;
      live.people.forEach((w, i) => {
        if (extra <= 0 || !w || live.usable[i] !== "fixed" || ctx.seen(w.x, w.z) || Math.hypot(w.x - player.x, w.z - player.z) < UNWATCHED_DIST) return;
        this.removeWalkerAt(this.walkers.indexOf(w));
        extra--;
      });
    }
    near.sort((a, b) => a.d - b.d);
    let room = Math.max(3, Math.round(target * SCENE_SHARE)) - this.walkers.filter((w) => w.scene).length;
    let made = 0;
    for (const { live } of near) {
      if (room <= 0) break;
      const { scene } = live;
      let here = live.people.filter(Boolean).length;
      if (here >= live.want) continue;
      // A group is there or it isn't: one man alone on a corner is not a conversation.
      if (here === 0 && Math.min(live.want, scene.size[0]) > room) continue;
      const reading = this.dangerField.evaluateAt(scene.x, scene.z, ctx.hourOfDay);
      if (scene.who.includes("hustler") && this.nearestPolice(scene.x, scene.z, PATROL_CLEAR_RADIUS)) continue;
      const node = this.navIndex.nodeById.get(scene.place.navNodeId);
      if (!node) continue;
      for (let i = 0; i < scene.posts.length && here < live.want && room > 0; i++) {
        const post = scene.posts[i]!;
        if (live.people[i] || !live.usable[i]) continue;
        const d = Math.hypot(post.x - player.x, post.z - player.z);
        const on = ctx.seen(post.x, post.z);
        if (!opening && (on ? d < NEAREST_ON_CAM : d < UNWATCHED_DIST)) continue;
        if (d < 1.5 || !this.isClearOfBodies(post.x, post.z, 0.55)) continue;
        // Nobody new beyond the number the phone can draw: somebody just walking, out of sight, makes room.
        if (this.count >= target && !this.makeRoom(ctx)) return made;
        const kind = this.sceneKind(live, ctx.hourOfDay, reading.block, reading.danger);
        if (!kind || this.spawnWalkerOrPair(node, player, ctx.hourOfDay, false, false, kind) !== 1) break;
        const w = this.walkers[this.walkers.length - 1]!;
        this.enterScene(w, live, i, "there");
        w.sceneFrom = { x: scene.place.x, z: scene.place.z };
        w.sceneOnWay = false;
        w.x = w.prevX = post.x; w.z = w.prevZ = post.z;
        w.heading = post.facing;
        w.speed = 0;
        this.syncSnapshot(w);
        this.rebuildBodyGrid(ctx.player, ctx.extraBodies);
        here++; room--; made++;
      }
    }
    return made;
  }

  /** Lets go of the farthest person on their way somewhere whom the player can't see. */
  private makeRoom(ctx: StreetCrowdContext): boolean {
    let drop = -1, far = UNWATCHED_DIST;
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i]!;
      if (w.phase === "indoors" || w.scene || w.partnerId || w.id === this.kept || this.held.has(w.id)) continue;
      if (ctx.fight?.ids.includes(w.id)) continue;
      const d = Math.hypot(w.x - ctx.player.x, w.z - ctx.player.z);
      if (d > far && !ctx.seen(w.x, w.z)) { far = d; drop = i; }
    }
    if (drop < 0) return false;
    this.removeWalkerAt(drop);
    return true;
  }

  private postUsable(scene: StreetScene, post: StreetScene["posts"][number]): "walk" | "fixed" | null {
    if (scene.staff) return "fixed";
    const free = resolveFullCollision(post.x, post.z, post.x, post.z, this.navMap, 0.38, FURNITURE_BODY_RADIUS, this.obstacleIndex);
    if (Math.hypot(free.x - post.x, free.z - post.z) > 0.1) return null;
    const way = [scene.place, ...(scene.via ?? []), post];
    if (way.every((p, i) => !i || (this.walksStraight(way[i - 1]!, p) && this.walksStraight(p, way[i - 1]!)))) return "walk";
    return scene.kind === "chess" || scene.kind === "ball" ? "fixed" : null;
  }

  /** Somebody who belongs in this scene at this hour. Crews don't mix. */
  private sceneKind(live: LiveScene, hourOfDay: number, block: TurfBlock, danger: number): StreetPersonKind | null {
    const { scene } = live;
    const crew = live.people.map((w) => w?.affiliation).find(Boolean);
    const ok = (k: StreetPersonKind) => scene.who.includes(k) && (!crew || factionOfStreetKind(k) === null || factionOfStreetKind(k) === crew);
    for (let i = 0; i < 14; i++) {
      const k = pickHoodStreetKind(this.rng, hourOfDay, scene.hood, block, danger);
      if (ok(k)) return k;
    }
    return scene.who.find((k) => factionOfStreetKind(k) === null) ?? null;
  }

  private enterScene(w: StreetWalker, live: LiveScene, i: number, step: "coming" | "there"): void {
    const post = live.scene.posts[i]!;
    live.people[i] = w;
    w.scene = live;
    w.sceneStep = step;
    w.phase = "scene";
    w.sceneSec = live.usable[i] === "fixed" ? Infinity : this.rng.range(SCENE_STAY_SEC[0], SCENE_STAY_SEC[1]);
    w.act = { kind: this.rng.pick(post.acts), ...(post.seat ? { seat: post.seat } : {}) };
    w.stand = { x: post.x, z: post.z };
    w.reason = live.scene.reason;
    w.postUpSec = 0;
    w.pauseSec = 0;
    this.nameCompany(live);
  }
  /** Who is there with whom. */
  private nameCompany(live: LiveScene): void {
    const ids = live.people.flatMap((w) => (w ? [w.id] : []));
    for (const w of live.people) if (w) w.snapshot.withIds = ids.length > 1 ? ids.filter((id) => id !== w.id) : undefined;
  }
  private leaveScene(w: StreetWalker): void {
    const live = w.scene;
    if (!live) return;
    const i = live.people.indexOf(w);
    if (i >= 0) live.people[i] = null;
    w.scene = null;
    w.snapshot.withIds = undefined;
    this.nameCompany(live);
  }

  /** Somebody walking by who fits stops for a while. */
  private joinScene(w: StreetWalker): boolean {
    for (const live of this.live.values()) {
      const { scene } = live;
      if (w.sceneSeen === scene.id || live.people.filter(Boolean).length >= live.want) continue;
      if (Math.hypot(scene.x - w.x, scene.z - w.z) > JOIN_REACH + (scene.court ? 6 : 0) || !scene.who.includes(w.kind)) continue;
      w.sceneSeen = scene.id;
      const crew = live.people.map((o) => o?.affiliation).find(Boolean);
      if ((crew && w.affiliation && crew !== w.affiliation) || this.rng.next() >= JOIN_CHANCE) continue;
      if (this.wordLedger.getFalloutRecords().length > 0) {
        const wKey = streetPersonMemoryKey(w.id, false, w.look);
        let avoidsSomeoneHere = false;
        for (const o of live.people) {
          if (!o) continue;
          const oKey = streetPersonMemoryKey(o.id, false, o.look);
          if (this.wordLedger.falloutReaction(wKey, oKey, w.boldness, w.affiliation, this.nowCampaignMin).mode === "avoid") {
            avoidsSomeoneHere = true;
            break;
          }
        }
        if (avoidsSomeoneHere) continue;
      }
      for (let i = 0; i < scene.posts.length; i++) {
        const post = scene.posts[i]!;
        if (live.people[i] || live.usable[i] !== "walk" || !this.isClearOfBodies(post.x, post.z, 0.5)) continue;
        if (!this.walksStraight(w, post) || !this.walksStraight(post, w)) continue;
        w.sceneFrom = { x: w.x, z: w.z };
        w.sceneOnWay = true;
        this.enterScene(w, live, i, "coming");
        return true;
      }
    }
    return false;
  }

  /** Resolves wall/fence/furniture collision while refusing to step off a sidewalk curb onto a roadbed. */
  private resolveOffRoadStep(fromX: number, fromZ: number, toX: number, toZ: number): { x: number; z: number } {
    const startOnRoad = isPointOnCityRoad(fromX, fromZ, 0.1);
    const full = resolveFullCollision(
      fromX,
      fromZ,
      toX,
      toZ,
      this.navMap,
      0.38,
      FURNITURE_BODY_RADIUS,
      this.obstacleIndex,
    );
    if (startOnRoad || !isPointOnCityRoad(full.x, full.z, 0.18)) {
      return full;
    }
    // Slide along the sidewalk axis instead of stepping into traffic.
    const tryX = resolveFullCollision(
      fromX,
      fromZ,
      toX,
      fromZ,
      this.navMap,
      0.38,
      FURNITURE_BODY_RADIUS,
      this.obstacleIndex,
    );
    if (!isPointOnCityRoad(tryX.x, tryX.z, 0.18) && Math.hypot(tryX.x - fromX, tryX.z - fromZ) > 1e-4) {
      return tryX;
    }
    const tryZ = resolveFullCollision(
      fromX,
      fromZ,
      fromX,
      toZ,
      this.navMap,
      0.38,
      FURNITURE_BODY_RADIUS,
      this.obstacleIndex,
    );
    if (!isPointOnCityRoad(tryZ.x, tryZ.z, 0.18) && Math.hypot(tryZ.x - fromX, tryZ.z - fromZ) > 1e-4) {
      return tryZ;
    }
    return { x: fromX, z: fromZ };
  }

  /** Backwards from something, facing it. */
  private backAway(w: StreetWalker, from: { x: number; z: number }, speed: number, dt: number): void {
    const d = Math.hypot(w.x - from.x, w.z - from.z) || 1;
    w.heading = turnAngleToward(w.heading, Math.atan2(from.x - w.x, from.z - w.z), 4.5 * dt);
    const to = this.resolveOffRoadStep(
      w.x,
      w.z,
      w.x + ((w.x - from.x) / d) * speed * dt,
      w.z + ((w.z - from.z) / d) * speed * dt,
    );
    w.x = to.x;
    w.z = to.z;
    w.speed = dt > 0 ? Math.hypot(w.x - w.prevX, w.z - w.prevZ) / dt : 0;
    w.doing = "wait";
  }

  private stepInScene(w: StreetWalker, dt: number, hourOfDay: number, fight: StreetFight | null): void {
    const live = w.scene;
    if (!live) { w.phase = "walking"; this.assignNextTrip(w, hourOfDay); this.syncSnapshot(w); return; }
    const { scene } = live;
    const mine = live.people.indexOf(w);
    const post = scene.posts[mine]!;
    w.snapshot.act = undefined;
    if (w.sceneStep === "leaving") {
      if (w.sceneRise > 0) { w.sceneRise -= dt; this.syncSnapshot(w); return; }
      if (this.stepToStand(w, dt)) { this.syncSnapshot(w); return; }
      if (w.sceneWay.length) { w.stand = w.sceneWay.shift()!; this.syncSnapshot(w); return; }
      this.leaveScene(w);
      w.phase = "walking";
      w.stand = null;
      w.doing = "walk";
      if (!w.sceneOnWay) {
        const h = ((hourOfDay % 24) + 24) % 24;
        const preferShop =
          h >= 7 &&
          h < 21 &&
          w.kind !== "hustler" &&
          w.kind !== "unhoused" &&
          (scene.kind === "wall" || scene.kind === "hang" || scene.kind === "break") &&
          this.rng.next() < 0.65;
        this.assignNextTrip(w, hourOfDay, scene.place, preferShop);
      }
      this.syncSnapshot(w);
      return;
    }
    if (w.sceneStep === "coming") {
      if (this.stepToStand(w, dt)) { this.syncSnapshot(w); return; }
      w.sceneStep = "there";
    }
    // Over: they had enough, it is no longer going on, or the police are coming and they would rather not be here.
    w.sceneSec -= dt;
    if (live.want === 0) w.sceneSec = Math.min(w.sceneSec, 4 + mine * 5);
    if (live.usable[mine] === "fixed" && w.fleeSec <= 0) w.sceneSec = Infinity;
    const wary = scene.kind === "dice" || (scene.kind === "hang" && (w.kind === "hustler" || w.affiliation !== null));
    if (wary && this.policeScratch.length && this.nearestPolice(w.x, w.z, PATROL_CLEAR_RADIUS)) w.sceneSec = Math.min(w.sceneSec, 0.6 + mine * 0.7);
    if (w.sceneSec <= 0) {
      w.sceneStep = "leaving";
      w.sceneRise = w.act.seat ? RISE_SEC : 0;
      w.sceneWay = [...(w.sceneOnWay ? [] : [...(scene.via ?? [])].reverse()), { ...w.sceneFrom }];
      w.stand = w.sceneWay.shift()!;
      w.speed = 0;
      w.doing = "wait";
      this.syncSnapshot(w);
      return;
    }
    if (live.game) {
      const m = live.moves.get(w.id);
      if (m) {
        const dx = m.x - w.x, dz = m.z - w.z, d = Math.hypot(dx, dz), want = d < 0.12 ? 0 : Math.min(m.speed, d * 2.2 + 0.3);
        w.speed += Math.max(-7 * dt, Math.min(4.5 * dt, want - w.speed));
        if (d > 0.05 && w.speed > 0.02) {
          let sx = dx / d, sz = dz / d;
          // Room for the others.
          for (const o of live.people) {
            if (!o || o === w) continue;
            const ox = w.x - o.x, oz = w.z - o.z, e = Math.hypot(ox, oz);
            if (e < 1 && e > 0.01) { sx += (ox / e) * (1 - e) * 1.6; sz += (oz / e) * (1 - e) * 1.6; }
          }
          const l = Math.hypot(sx, sz) || 1, step = Math.min(d, w.speed * dt);
          const to = resolveFullCollision(w.x, w.z, w.x + (sx / l) * step, w.z + (sz / l) * step, this.navMap, 0.38, FURNITURE_BODY_RADIUS, this.obstacleIndex);
          w.speed = Math.min(w.speed, Math.hypot(to.x - w.x, to.z - w.z) / dt + 0.05);
          w.x = to.x; w.z = to.z;
        }
        const face = w.speed > 0.5 && d > 0.4 ? Math.atan2(dx, dz) : Math.atan2(m.faceX - w.x, m.faceZ - w.z);
        w.heading = turnAngleToward(w.heading, face, 7 * dt);
      }
      w.doing = w.speed > 0.15 ? "walk" : "wait";
      w.snapshot.act = w.act;
      this.syncSnapshot(w);
      return;
    }
    w.speed = Math.max(0, w.speed - dt * 5);
    const watching = fight && !w.act.seat && Math.hypot(w.x - fight.x, w.z - fight.z) < FIGHT_REACT_RADIUS;
    w.heading = turnAngleToward(w.heading, watching ? Math.atan2(fight.x - w.x, fight.z - w.z) : post.facing, 4 * dt);
    const kind = w.act.kind;
    w.doing = kind === "sit" || kind === "chess" ? "sit" : kind === "talk" ? "talk" : kind === "sweep" || kind === "vend" ? "work" : holdsCorner(w.kind) ? "post_up" : "wait";
    if (watching) {
      w.doing = "wait";
      w.reason = "watching a street fight";
      w.snapshot.act = WATCHING;
    } else {
      if (w.reason === "watching a street fight") w.reason = scene.reason;
      w.snapshot.act = w.act;
      // One of them speaks at a time, a few seconds each.
      const here = live.people.filter((o) => o && o.sceneStep === "there" && (o.act.kind === "talk" || o.act.kind === "sit"));
      const beat = this.speakClock / 4.3 + scene.x * 0.37, turn = here.length > 1 ? Math.floor(beat + 0.35 * Math.sin(beat * 1.9)) % here.length : -1;
      w.act.speaks = turn >= 0 && here[(turn + here.length) % here.length] === w;
    }
    this.syncSnapshot(w);
  }

  /** Off the street at this stop, and due out of another. */
  private takeTrain(w: StreetWalker, from: Station): void {
    this.trainStats.departed++;
    w.pendingDepart = true;
    const to = this.rng.pick(STATIONS.filter((s) => s !== from));
    if (this.riders.length >= MAX_RIDERS) this.riders.shift();
    this.riders.push({ kind: w.kind, look: w.look, from: from.id, to: to.id, sec: RIDE_START_SEC + Math.hypot(to.x - from.x, to.z - from.z) / RIDE_SPEED });
  }

  private stepGames(dt: number): void {
    this.balls.length = 0;
    for (const live of this.live.values()) {
      if (!live.game) continue;
      const players = live.people.filter(
        (w): w is StreetWalker =>
          w !== null &&
          w.phase === "scene" &&
          w.sceneStep === "there" &&
          !this.isInActiveSituation(w.id),
      );
      if (!players.length) continue;
      live.game.step(dt, players, live.moves);
      this.balls.push(live.game.ball);
    }
  }

  // ------------------------------------------------------------------ Stage 5: Emergent street situations

  /** Exposes an active escalating/climax situation as a StreetFight focus so nearby bystanders watch or steer clear. */
  private getSituationFightFocus(): StreetFight | null {
    const sit = this.activeSituation;
    if (!sit) return null;
    if (sit.phase === "climax" && (sit.outcome === "shoving" || sit.outcome === "hands")) {
      return { ids: [sit.instigatorId, sit.targetId], x: sit.x, z: sit.z };
    }
    return null;
  }

  private isWalkerEligibleForSituation(w: StreetWalker): boolean {
    if (w.phase === "indoors" || w.phase === "entering_door" || w.phase === "exiting_door" || w.phase === "boarding_train" || w.phase === "queueing") {
      return false;
    }
    if (w.partnerId) return false;
    if (w.fleeSec > 0 || w.pendingDepart || w.id === this.kept || this.held.has(w.id)) return false;
    if (w.phase === "walking" && w.activePlace?.canEnter) {
      return false;
    }
    if (isPointOnCityRoad(w.x, w.z, 0.2)) return false;
    if (w.scene?.scene.staff) return false;
    if (w.phase === "scene" && w.sceneStep !== "there") return false;
    if (w.phase === "using_spot" && (w.useActivity === "board" || w.seat !== null)) return false;
    // Skip fixed-post chess/fenced spots that can't walk off cleanly.
    if (w.scene) {
      const idx = w.scene.people.indexOf(w);
      if (idx >= 0 && w.scene.usable[idx] !== "walk") return false;
    }
    return true;
  }

  private tryStartSituation(ctx: StreetCrowdContext): void {
    const actors: SituationCandidateActor[] = [];
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i]!;
      if (!this.isWalkerEligibleForSituation(w)) continue;
      actors.push({
        id: w.id,
        isNamed: false,
        kind: w.kind,
        affiliation: w.affiliation,
        look: w.look,
        boldness: w.boldness,
        x: w.x,
        z: w.z,
        heading: w.heading,
        sceneId: w.scene?.scene.id ?? null,
        sceneKind: w.scene?.scene.kind ?? null,
        sceneLabel: w.scene?.scene.label ?? null,
        placeId: w.scene?.scene.place.id ?? w.activePlace?.id ?? null,
        withIds: w.snapshot.withIds,
        eligible: true,
      });
    }

    if (actors.length < 2) return;

    const cand = findSituationTrigger(actors, this.dangerField, ctx.hourOfDay, ctx.player, {
      hasPoliceNear: (x, z, r) => this.nearestPolice(x, z, r) !== null,
      extraPairTension: this.extraPairTension,
      recentSceneCooldown: (sid) => this.recentSceneSituations.has(sid),
      quiet: Math.min(1, Math.max(0, (this.quietSec - 15) / 45)),
    });
    if (!cand) return;

    const a = this.findWalker(cand.instigator.id);
    const b = this.findWalker(cand.target.id);
    if (!a || !b) return;

    const day = ctx.day ?? Math.max(1, this.sceneDay + 1);
    const minuteOfDay = ctx.minuteOfDay ?? ctx.hourOfDay * 60;
    const sitId = `sit:${day}:${this.nextSituationSeq++}`;
    const sit = createActiveSituation(sitId, cand, this.dangerField, day, minuteOfDay, this.sitRng);

    // Ensure the anchor point itself is strictly walkable, off any roadbed, and clear of walls/furniture.
    const safeCenter = this.resolveOffRoadStep(a.x, a.z, sit.x, sit.z);
    if (isPointOnCityRoad(safeCenter.x, safeCenter.z, 0.2)) {
      sit.x = a.x;
      sit.z = a.z;
    } else {
      sit.x = safeCenter.x;
      sit.z = safeCenter.z;
    }

    // Prepare principals cleanly (rise smoothly if seated on a stoop; never teleport).
    for (const p of [a, b]) {
      p.pauseSec = 0;
      p.postUpSec = 0;
      p.useSec = 0;
      p.jaywalkTarget = null;
      p.fightWatchSec = 0;
      p.sceneRise = p.phase === "scene" && p.act.seat ? RISE_SEC * 0.75 : 0;
      p.reason = sit.causeDetail;
    }

    this.activeSituation = sit;
    if (sit.sceneId) {
      this.recentSceneSituations.set(sit.sceneId, 95);
    }
  }

  private stepActiveSituation(dt: number, ctx: StreetCrowdContext): void {
    const sit = this.activeSituation;
    if (!sit) return;

    const a = this.findWalker(sit.instigatorId);
    const b = this.findWalker(sit.targetId);
    const playerDist = Math.hypot(sit.x - ctx.player.x, sit.z - ctx.player.z);

    // Walk-away or missing principal safety: wind down cleanly so nobody gets stuck.
    if (!a || !b || a.phase === "indoors" || b.phase === "indoors" || playerDist > 64) {
      this.resolveActiveSituation(ctx, true);
      return;
    }

    sit.ageSec += dt;
    sit.phaseSec += dt;

    const policeNear = this.nearestPolice(sit.x, sit.z, 17) !== null;
    if (policeNear && !sit.policeCooled) {
      sit.policeCooled = true;
      sit.tension = Math.max(0.1, sit.tension - 0.35);
      // If police arrive mid-hands, wrap up quickly.
      if (sit.phase === "climax" && sit.outcome === "hands") {
        sit.phaseDuration = Math.min(sit.phaseDuration, sit.phaseSec + 2.4);
      }
    }

    // Poll responders & true witnesses at ~2 Hz (framerate-independent, avoids per-frame LOS raycasts).
    sit.witnessPollSec -= dt;
    if (sit.witnessPollSec <= 0) {
      const pollDt = 0.5;
      sit.witnessPollSec = pollDt;
      if (sit.phase === "escalating" || (sit.phase === "climax" && sit.outcome === "shoving")) {
        this.recruitSituationResponders(sit, a, b);
      }
      const observers: SituationObserverInput[] = [];
      for (let i = 0; i < this.walkers.length; i++) {
        const w = this.walkers[i]!;
        if (w.phase === "indoors") continue;
        if (Math.hypot(w.x - sit.x, w.z - sit.z) > 24) continue;
        let response: WitnessResponse = "ignored";
        if (sit.peacemakerIds.includes(w.id)) response = "held_back";
        else if (sit.backerIds.includes(w.id)) response = "stepped_in";
        else if (w.fightReaction === "watch" || w.snapshot.act?.kind === "watch") response = "watched";
        else if (w.fightReaction === "avoid" || w.fleeSec > 0) response = "left";
        observers.push({
          id: w.id,
          isNamed: false,
          kind: w.kind,
          affiliation: w.affiliation,
          x: w.x,
          z: w.z,
          heading: w.heading,
          look: w.look,
          response,
        });
      }
      if (ctx.extraBodies) {
        for (let i = 0; i < ctx.extraBodies.length; i++) {
          const eb = ctx.extraBodies[i]!;
          if (!eb.id || eb.id === "__player__" || isPoliceBody(eb)) continue;
          if (Math.hypot(eb.x - sit.x, eb.z - sit.z) > 24) continue;
          const kind: StreetPersonKind = eb.kind ?? "named";
          observers.push({
            id: eb.id,
            isNamed: true,
            kind,
            affiliation: factionOfStreetKind(kind),
            x: eb.x,
            z: eb.z,
            heading: eb.heading,
          });
        }
      }
      recordSituationObservations(sit, observers, pollDt, ctx.hourOfDay);
    }

    // Advance fist/shove choreography during physical climaxes.
    if (sit.phase === "climax" && (sit.outcome === "shoving" || sit.outcome === "hands")) {
      stepSituationFistChoreography(sit, dt, this.sitRng);
    }

    // Phase transitions: brewing -> escalating -> climax -> settling -> resolved.
    if (sit.phaseSec >= sit.phaseDuration) {
      if (sit.phase === "brewing") {
        if (policeNear) {
          sit.phase = "climax";
          sit.outcome = "talked_down";
          sit.phaseSec = 0;
          sit.phaseDuration = this.sitRng.range(2.5, 4.0);
        } else {
          sit.phase = "escalating";
          sit.phaseSec = 0;
          sit.phaseDuration = this.sitRng.range(4.2, 7.0);
        }
      } else if (sit.phase === "escalating") {
        const reading = this.dangerField.evaluateAt(sit.x, sit.z, ctx.hourOfDay);
        const stance =
          a.affiliation && b.affiliation && a.affiliation !== b.affiliation
            ? this.dangerField.getStance(a.affiliation, b.affiliation)
            : null;
        sit.outcome = chooseSituationOutcome(
          sit,
          {
            roughness: reading.roughness,
            hourOfDay: ctx.hourOfDay,
            instigatorBoldness: a.boldness,
            targetBoldness: b.boldness,
            factionStance: stance,
            policeNearby: policeNear,
          },
          this.sitRng,
        );
        sit.phase = "climax";
        sit.phaseSec = 0;
        if (sit.outcome === "talked_down") {
          sit.phaseDuration = this.sitRng.range(3.4, 5.2);
        } else if (sit.outcome === "walked_off") {
          sit.phaseDuration = this.sitRng.range(2.6, 3.8);
          // Less bold principal backs down and walks off.
          const aWalks = a.boldness + this.sitRng.range(-0.15, 0.15) < b.boldness;
          sit.loserId = aWalks ? a.id : b.id;
          sit.winnerId = aWalks ? b.id : a.id;
        } else if (sit.outcome === "shoving") {
          sit.phaseDuration = this.sitRng.range(5.2, 7.6);
          const aBacksOff = this.sitRng.next() < 0.5;
          sit.loserId = aBacksOff ? a.id : b.id;
          sit.winnerId = aBacksOff ? b.id : a.id;
        } else {
          // Full hands
          sit.phaseDuration = this.sitRng.range(8.5, 13.5);
          const aScore = a.boldness + (a.affiliation ? 0.12 : 0) + this.sitRng.range(-0.25, 0.25);
          const bScore = b.boldness + (b.affiliation ? 0.12 : 0) + this.sitRng.range(-0.25, 0.25);
          sit.winnerId = aScore >= bScore ? a.id : b.id;
          sit.loserId = aScore >= bScore ? b.id : a.id;
          this.dangerField.recordIncident(sit.x, sit.z, "low", `street fight on ${sit.blockLabel}`);
        }
      } else if (sit.phase === "climax") {
        sit.phase = "settling";
        sit.phaseSec = 0;
        sit.phaseDuration = this.sitRng.range(1.8, 2.8);
      } else if (sit.phase === "settling") {
        this.resolveActiveSituation(ctx, false);
      }
    }
  }

  private recruitSituationResponders(
    sit: ActiveSituationState,
    a: StreetWalker,
    b: StreetWalker,
  ): void {
    if (sit.peacemakerIds.length >= 2 && sit.backerIds.length >= 2) return;

    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i]!;
      if (this.isInActiveSituation(w.id)) continue;
      if (!this.isWalkerEligibleForSituation(w)) continue;
      const d = Math.hypot(w.x - sit.x, w.z - sit.z);
      if (d > 11.0) continue;
      if (edgeBlocked(w.x, w.z, sit.x, sit.z, 0.04)) continue;

      const sameCompany =
        (sit.sceneId !== null && w.scene?.scene.id === sit.sceneId) ||
        w.snapshot.withIds?.includes(a.id) ||
        w.snapshot.withIds?.includes(b.id);
      const sameCrewA = a.affiliation !== null && w.affiliation === a.affiliation;
      const sameCrewB = b.affiliation !== null && w.affiliation === b.affiliation;

      // Calm friend, crewmate, or nearby elder/neighbor steps in to hold someone back.
      if (
        sit.peacemakerIds.length < 2 &&
        (sameCompany ||
          ((sameCrewA || sameCrewB) && w.boldness < 0.58) ||
          ((w.kind === "elder" || w.kind === "resident" || w.kind === "worker") && d < 7.5 && w.boldness < 0.52))
      ) {
        if (sameCompany || this.sitRng.next() < 0.45) {
          sit.peacemakerIds.push(w.id);
          sit.participantsById.set(w.id, {
            id: w.id,
            isNamed: false,
            kind: w.kind,
            affiliation: w.affiliation,
            role: "peacemaker",
            look: w.look,
          });
          sit.tension = Math.max(0.1, sit.tension - 0.16);
          w.sceneRise = w.phase === "scene" && w.act.seat ? RISE_SEC * 0.75 : 0;
          w.reason = "stepping in to hold someone back";
          continue;
        }
      }

      // Bold crewmate or friend steps in to back their side.
      if (
        sit.backerIds.length < 2 &&
        w.kind !== "elder" &&
        w.kind !== "shopper" &&
        ((sameCrewA || sameCrewB) || (sameCompany && w.boldness >= 0.62)) &&
        w.boldness >= 0.58
      ) {
        sit.backerIds.push(w.id);
        sit.participantsById.set(w.id, {
          id: w.id,
          isNamed: false,
          kind: w.kind,
          affiliation: w.affiliation,
          role: "backer",
          look: w.look,
        });
        sit.tension = Math.min(0.95, sit.tension + 0.12);
        w.sceneRise = w.phase === "scene" && w.act.seat ? RISE_SEC * 0.75 : 0;
        w.reason = "backing up their side";
      }
    }
  }

  private stepSituationParticipant(
    w: StreetWalker,
    dt: number,
    sit: ActiveSituationState,
    _hourOfDay: number,
  ): void {
    w.prevX = w.x;
    w.prevZ = w.z;
    w.snapshot.act = undefined;
    w.snapshot.strike = undefined;

    // Wait cleanly while getting up from a stoop/seat before stepping forward.
    if (w.sceneRise > 0) {
      w.sceneRise = Math.max(0, w.sceneRise - dt);
      w.speed = Math.max(0, w.speed - dt * 5);
      w.doing = "wait";
      w.act = { kind: "talk", speaks: false };
      w.snapshot.act = w.act;
      this.syncSnapshot(w);
      return;
    }

    const ax = Math.sin(sit.axisAngle);
    const az = Math.cos(sit.axisAngle);
    const px = -az;
    const pz = ax;

    const isInstigator = w.id === sit.instigatorId;
    const isTarget = w.id === sit.targetId;
    const peaceIdx = sit.peacemakerIds.indexOf(w.id);
    const backIdx = sit.backerIds.indexOf(w.id);

    let goalX = w.x;
    let goalZ = w.z;
    let faceX = sit.x;
    let faceZ = sit.z;

    if (isInstigator || isTarget) {
      const sideSign = isInstigator ? -1 : 1;
      const spacing =
        sit.phase === "brewing"
          ? 0.88
          : sit.phase === "climax" && (sit.outcome === "shoving" || sit.outcome === "hands")
            ? 0.62
            : 0.74;
      goalX = sit.x + ax * sideSign * spacing;
      goalZ = sit.z + az * sideSign * spacing;
      const other = this.findWalker(isInstigator ? sit.targetId : sit.instigatorId);
      if (other) {
        faceX = other.x;
        faceZ = other.z;
      }

      // If walking off during climax/settling, back up facing the other person first.
      if (
        (sit.outcome === "walked_off" || (sit.phase === "settling" && sit.loserId === w.id)) &&
        sit.loserId === w.id
      ) {
        this.backAway(w, { x: faceX, z: faceZ }, w.walkSpeed * 0.58, dt);
        w.doing = "wait";
        w.act = { kind: "backoff" };
        w.snapshot.act = w.act;
        this.syncSnapshot(w);
        return;
      }
    } else if (peaceIdx >= 0) {
      const sideSign = peaceIdx % 2 === 0 ? 1 : -1;
      const targetPrincipal = this.findWalker(peaceIdx % 2 === 0 ? sit.instigatorId : sit.targetId);
      goalX = sit.x + px * sideSign * 1.15 - ax * (peaceIdx % 2 === 0 ? 0.35 : -0.35);
      goalZ = sit.z + pz * sideSign * 1.15 - az * (peaceIdx % 2 === 0 ? 0.35 : -0.35);
      if (targetPrincipal) {
        faceX = targetPrincipal.x;
        faceZ = targetPrincipal.z;
      }
    } else if (backIdx >= 0) {
      const a = this.findWalker(sit.instigatorId);
      const backsA = a && a.affiliation !== null && w.affiliation === a.affiliation;
      const sideSign = backsA ? -1 : 1;
      const latSign = backIdx % 2 === 0 ? 1 : -1;
      goalX = sit.x + ax * sideSign * 2.0 + px * latSign * 0.95;
      goalZ = sit.z + az * sideSign * 2.0 + pz * latSign * 0.95;
      faceX = sit.x - ax * sideSign * 0.8;
      faceZ = sit.z - az * sideSign * 0.8;
    }

    // Room for whoever is already standing there.
    for (let i = 0; i < this.walkers.length; i++) {
      const o = this.walkers[i]!;
      if (o === w || o.phase === "indoors") continue;
      const ox = goalX - o.x, oz = goalZ - o.z, near = Math.hypot(ox, oz);
      if (near >= 0.8 || near < 1e-3) continue;
      goalX += (ox / near) * (0.8 - near);
      goalZ += (oz / near) * (0.8 - near);
    }

    // Move smoothly toward the stance spot using full collision (never clip walls/furniture/poles or step off curb).
    const dx = goalX - w.x;
    const dz = goalZ - w.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.14) {
      const pace = w.walkSpeed * 0.78;
      const step = Math.min(dist, pace * dt);
      const to = this.resolveOffRoadStep(
        w.x,
        w.z,
        w.x + (dx / dist) * step,
        w.z + (dz / dist) * step,
      );
      const moved = Math.hypot(to.x - w.x, to.z - w.z);
      w.x = to.x;
      w.z = to.z;
      w.speed = dt > 0 ? Math.min(pace, moved / dt) : 0;
    } else {
      w.speed = Math.max(0, w.speed - dt * 5);
    }

    const desiredFace = Math.atan2(faceX - w.x, faceZ - w.z);
    w.heading = turnAngleToward(w.heading, desiredFace, 4.5 * dt);

    // Choose observable doing + StreetAct for Claude's renderer.
    // Preserve Stage 3 invariant: only crews, hustlers, and youth use `doing: "post_up"`.
    const standDoing =
      w.affiliation !== null || w.kind === "hustler" || w.kind === "youth" ? "post_up" : "wait";
    if (isInstigator || isTarget) {
      if (sit.phase === "climax" && (sit.outcome === "shoving" || sit.outcome === "hands")) {
        const move = isInstigator ? sit.fistMoveA : sit.fistMoveB;
        const at = isInstigator ? sit.fistAtA : sit.fistAtB;
        const side = isInstigator ? sit.fistSide : (sit.fistSide === 1 ? -1 : 1);
        w.doing = standDoing;
        w.act = { kind: "fists", fist: { move, at, side } };
        w.snapshot.act = w.act;
        if (sit.outcome === "hands") {
          w.snapshot.strike = isInstigator ? 0 : 1;
        }
      } else if (sit.phase === "escalating" && sit.tension >= 0.62 && sit.phaseSec > sit.phaseDuration * 0.55) {
        w.doing = standDoing;
        w.act = { kind: "fists", fist: { move: "guard", at: 0, side: isInstigator ? 1 : -1 } };
        w.snapshot.act = w.act;
      } else {
        const turnA = Math.floor(sit.ageSec / 1.9) % 2 === 0;
        const speaks = sit.phase === "settling" ? false : isInstigator ? turnA : !turnA;
        w.doing = w.speed > 0.15 ? "walk" : "talk";
        w.act = { kind: "talk", speaks };
        w.snapshot.act = w.act;
      }
    } else if (peaceIdx >= 0) {
      const palmsOut = sit.phase === "climax" && (sit.outcome === "shoving" || sit.outcome === "hands");
      w.doing = w.speed > 0.15 ? "walk" : "talk";
      w.act = palmsOut ? { kind: "backoff" } : { kind: "talk", speaks: true };
      w.snapshot.act = w.act;
    } else {
      // Backer
      const readyHands = sit.phase === "climax" && (sit.outcome === "shoving" || sit.outcome === "hands");
      w.doing = w.speed > 0.15 ? "walk" : standDoing;
      w.act = readyHands
        ? { kind: "fists", fist: { move: "guard", at: 0, side: 1 } }
        : { kind: "talk", speaks: Math.floor(sit.ageSec / 2.4) % 2 === 0 };
      w.snapshot.act = w.act;
    }

    this.syncSnapshot(w);
  }

  private resolveActiveSituation(ctx: Pick<StreetCrowdContext, "day" | "minuteOfDay" | "hourOfDay">, aborted: boolean, gone = ""): void {
    const sit = this.activeSituation;
    if (!sit) return;
    this.activeSituation = null;

    if (!sit.outcome) {
      sit.outcome = aborted ? "walked_off" : "talked_down";
    }
    sit.phase = "resolved";

    const day = ctx.day ?? Math.max(1, this.sceneDay + 1);
    const minuteOfDay = ctx.minuteOfDay ?? ctx.hourOfDay * 60;
    const record = snapshotSituationRecord(sit, day, minuteOfDay);
    this.situationRecords.push(record);
    if (this.situationRecords.length > 32) {
      this.situationRecords.shift();
    }

    const reading = this.dangerField.evaluateAt(sit.x, sit.z, ctx.hourOfDay);
    this.situationCooldownSec = nextSituationCooldownSec(
      sit.hood,
      reading.roughness,
      ctx.hourOfDay,
      this.sitRng,
    );

    // Release every participant cleanly into normal walking or away routes so nobody ever gets stuck.
    const allIds = [sit.instigatorId, sit.targetId, ...sit.peacemakerIds, ...sit.backerIds];
    const physicalOrSplit = sit.outcome === "hands" || sit.outcome === "shoving" || sit.outcome === "walked_off";
    for (const id of allIds) {
      const w = this.findWalker(id);
      if (!w || id === gone || w.phase === "indoors" || this.held.has(id)) continue;
      w.snapshot.strike = undefined;
      w.snapshot.act = undefined;
      const post = w.scene ? w.scene.scene.posts[w.scene.people.indexOf(w)] : undefined;
      const canStepBackToPost = Boolean(post && this.walksStraight(w, post));
      const shouldLeaveSpot =
        aborted ||
        w.id === sit.loserId ||
        (physicalOrSplit && (w.id === sit.instigatorId || w.id === sit.targetId)) ||
        w.phase !== "scene" ||
        !canStepBackToPost;

      if (shouldLeaveSpot) {
        if (w.activePlace) this.smartRegistry.leave(w.id, w.activePlace.id);
        this.leaveScene(w);
        w.phase = "walking";
        w.resting = false;
        w.seat = null;
        w.stand = null;
        w.doing = "walk";
        const reason =
          sit.outcome === "hands"
            ? "clearing off after a street fight"
            : sit.outcome === "shoving"
              ? "walking off heated"
              : "walking off from an argument";
        this.planAwayRoute(w, { x: sit.x, z: sit.z }, 34, 14, reason);
      } else if (w.scene && post) {
        // Talked down in a scene with clear line back to their post: step cleanly back.
        w.stand = { x: post.x, z: post.z };
        w.sceneStep = "coming";
        w.act = { kind: this.sitRng.pick(post.acts), ...(post.seat ? { seat: post.seat } : {}) };
        w.reason = w.scene.scene.reason;
      }
      this.syncSnapshot(w);
    }

    const nearShopPlaceIds = this.findNearShopPlaceIds(sit.x, sit.z, 16);
    this.wordLedger.ingestSituation(record, {
      nearShopPlaceIds,
      winnerId: sit.winnerId,
      loserId: sit.loserId,
    });
    this.onSituationResolved?.(record);
  }

  private findNearShopPlaceIds(x: number, z: number, radius: number): string[] {
    const out: string[] = [];
    const nearby = this.placeIndex.queryRadius(x, z, radius, this.placeQueryScratch);
    for (let i = 0; i < nearby.length; i++) {
      const p = nearby[i]!;
      if (p.role === "shop" || p.role === "food" || p.role === "service") {
        out.push(p.id);
      }
    }
    return out;
  }

  private recordObservedGunfire(
    x: number,
    z: number,
    day: number,
    minuteOfDay: number,
    hourOfDay: number,
    extraBodies?: readonly StreetBody[],
  ): void {
    const reading = this.dangerField.evaluateAt(x, z, hourOfDay);
    const witnesses: Array<{ id: string; isNamed: boolean; look?: number }> = [];
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i]!;
      if (w.phase === "indoors") continue;
      if (Math.hypot(w.x - x, w.z - z) > 26) continue;
      if (edgeBlocked(w.x, w.z, x, z, 0.04)) continue;
      witnesses.push({ id: w.id, isNamed: false, look: w.look });
    }
    if (extraBodies) {
      for (let i = 0; i < extraBodies.length; i++) {
        const eb = extraBodies[i]!;
        if (!eb.id || eb.id === "__player__" || isPoliceBody(eb)) continue;
        if (Math.hypot(eb.x - x, eb.z - z) > 26) continue;
        if (edgeBlocked(eb.x, eb.z, x, z, 0.04)) continue;
        witnesses.push({ id: eb.id, isNamed: true });
      }
    }
    const nearShopPlaceIds = this.findNearShopPlaceIds(x, z, 20);
    while (this.wordLedger.hasSeen(`shots:${day}:${this.nextGunfireWordSeq}`)) this.nextGunfireWordSeq++;
    this.wordLedger.ingestGunfire({
      sourceId: `shots:${day}:${this.nextGunfireWordSeq++}`,
      hood: reading.hood,
      zone: geoDistrictToZoneId(reading.hood),
      blockId: reading.block.id,
      blockLabel: reading.block.label,
      x,
      z,
      day,
      minuteOfDay,
      witnesses,
      nearShopPlaceIds,
    });
  }

  /**
   * 1 Hz Stage 5 PR 2 pass:
   * - Prunes expired word/aftermath/avoidance/fallout records against campaign minutes.
   * - Samples live rough loiterers posted outside shop doors.
   * - Spreads street word person-to-person across scenes, walking pairs, queues, and named neighbors.
   * - Steers cautious people with active fallout away when they cross paths with the other side.
   */
  private stepWordAndAftermath(ctx: StreetCrowdContext): void {
    const nowMin = this.nowCampaignMin;
    this.wordLedger.pruneExpired(nowMin);

    // 1. Sample live rough crew / hustler pressure outside open shop doors.
    // Hustlers and outside/contested-turf crews deter doorway regulars strongly; home-turf locals
    // only deter regulars when a crowd (3+) posts up right outside a small doorway.
    const pressureByPlace = new Map<string, number>();
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i]!;
      if (w.phase === "indoors") continue;
      if (w.kind !== "hustler" && w.affiliation === null) continue;
      if (w.scene?.scene.staff) continue;
      // Only standing/posted/hanging loiterers deter doorway regulars, not someone walking quickly past.
      if (w.speed > 0.35 && w.phase !== "scene") continue;
      const block = this.dangerField.getBlockAt(w.x, w.z);
      const isHomeTurfLocal =
        w.kind !== "hustler" &&
        w.affiliation !== null &&
        block.controller === w.affiliation &&
        !block.contestedWith;
      const add = w.kind === "hustler" ? 0.36 : isHomeTurfLocal ? 0.16 : 0.34;
      const nearby = this.placeIndex.queryRadius(w.x, w.z, 9.5, this.placeQueryScratch);
      for (let j = 0; j < nearby.length; j++) {
        const p = nearby[j]!;
        if (p.role !== "shop" && p.role !== "food" && p.role !== "service") continue;
        pressureByPlace.set(p.id, Math.min(1, (pressureByPlace.get(p.id) ?? 0) + add));
      }
    }
    this.wordLedger.updateLiveShopPressure(
      pressureByPlace,
      (placeId) => {
        const p = this.placeIndex.byId.get(placeId);
        return p ? this.dangerField.getBlockAt(p.x, p.z).id : "unknown";
      },
      nowMin,
    );

    // 2. Person-to-person word spread (only when packets exist).
    if (this.wordLedger.getPackets().length > 0) {
      // 2a. Within active scenes (talking on stoops, hangouts, walls, barrels, chess).
      for (const live of this.live.values()) {
        let speakerKey: string | null = null;
        for (let i = 0; i < live.people.length; i++) {
          const w = live.people[i];
          if (!w || w.phase === "indoors") continue;
          const key = streetPersonMemoryKey(w.id, false, w.look);
          if (this.wordLedger.hasCarrier(key, nowMin)) {
            speakerKey = key;
            break;
          }
        }
        if (!speakerKey) continue;
        for (let i = 0; i < live.people.length; i++) {
          const w = live.people[i];
          if (!w || w.phase === "indoors") continue;
          const key = streetPersonMemoryKey(w.id, false, w.look);
          if (key !== speakerKey) {
            this.wordLedger.spreadBetween(speakerKey, key, false, nowMin, 1);
          }
        }
      }

      // 2b. Walking friend pairs, shop queues, and nearby unnamed/named neighbors.
      const queuedByPlace = new Map<string, StreetWalker[]>();
      const carriersOut: Array<{ w: StreetWalker; key: string }> = [];
      for (let i = 0; i < this.walkers.length; i++) {
        const w = this.walkers[i]!;
        if (w.phase === "indoors") continue;
        const key = streetPersonMemoryKey(w.id, false, w.look);
        if (w.phase === "queueing" && w.activePlace) {
          let list = queuedByPlace.get(w.activePlace.id);
          if (!list) {
            list = [];
            queuedByPlace.set(w.activePlace.id, list);
          }
          list.push(w);
        }
        if (this.wordLedger.hasCarrier(key, nowMin)) {
          carriersOut.push({ w, key });
          if (w.partnerId) {
            const mate = this.findWalker(w.partnerId);
            if (mate && mate.phase !== "indoors") {
              this.wordLedger.spreadBetween(
                key,
                streetPersonMemoryKey(mate.id, false, mate.look),
                false,
                nowMin,
                1,
              );
            }
          }
        }
      }

      for (const q of queuedByPlace.values()) {
        if (q.length < 2) continue;
        for (let i = 0; i < q.length; i++) {
          const kA = streetPersonMemoryKey(q[i]!.id, false, q[i]!.look);
          if (!this.wordLedger.hasCarrier(kA, nowMin)) continue;
          for (let j = 0; j < q.length; j++) {
            if (i === j) continue;
            this.wordLedger.spreadBetween(
              kA,
              streetPersonMemoryKey(q[j]!.id, false, q[j]!.look),
              false,
              nowMin,
              1,
            );
          }
        }
      }

      // Spread from carriers to nearby unnamed walkers (< 3.5 m) and named NPCs (< 5.5 m).
      for (let i = 0; i < carriersOut.length; i++) {
        const { w, key } = carriersOut[i]!;
        for (let j = 0; j < this.walkers.length; j++) {
          const o = this.walkers[j]!;
          if (o === w || o.phase === "indoors") continue;
          const dx = o.x - w.x;
          const dz = o.z - w.z;
          if (dx * dx + dz * dz > 12.25) continue;
          this.wordLedger.spreadBetween(key, streetPersonMemoryKey(o.id, false, o.look), false, nowMin, 1);
        }
        if (ctx.extraBodies) {
          for (let j = 0; j < ctx.extraBodies.length; j++) {
            const eb = ctx.extraBodies[j]!;
            if (!eb.id || eb.id === "__player__" || isPoliceBody(eb)) continue;
            const dx = eb.x - w.x;
            const dz = eb.z - w.z;
            if (dx * dx + dz * dz > 30.25) continue;
            this.wordLedger.spreadBetween(key, eb.id, true, nowMin, 2);
          }
        }
      }
    }

    // 3. Cautious fallout avoidance: someone walking past a person they fell out with steers clear.
    if (this.wordLedger.getFalloutRecords().length > 0 && !this.activeSituation) {
      for (let i = 0; i < this.walkers.length; i++) {
        const a = this.walkers[i]!;
        if (
          a.phase !== "walking" ||
          a.partnerId ||
          a.fleeSec > 0 ||
          a.activeFightKey ||
          a.id === this.kept ||
          this.held.has(a.id)
        ) {
          continue;
        }
        const keyA = streetPersonMemoryKey(a.id, false, a.look);
        for (let j = 0; j < this.walkers.length; j++) {
          if (i === j) continue;
          const b = this.walkers[j]!;
          if (b.phase === "indoors") continue;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          if (dx * dx + dz * dz > 72.25) continue; // > 8.5 m
          const keyB = streetPersonMemoryKey(b.id, false, b.look);
          const rx = this.wordLedger.falloutReaction(keyA, keyB, a.boldness, a.affiliation, nowMin);
          if (rx.mode === "avoid" && a.reason !== "keeping their distance after falling out") {
            this.planAwayRoute(a, { x: b.x, z: b.z }, 28, 12, "keeping their distance after falling out");
            break;
          }
        }
      }
    }
  }

  private detachFromSituation(id: string): void {
    const sit = this.activeSituation;
    if (!sit) return;
    if (sit.instigatorId === id || sit.targetId === id) {
      // One of the two left, or the player took them over: it ends here, and everybody else is let go the usual way.
      const min = this.nowCampaignMin;
      this.resolveActiveSituation({ day: Math.floor(min / 1440) + 1, minuteOfDay: min % 1440, hourOfDay: (min % 1440) / 60 }, true, id);
      return;
    }
    const pi = sit.peacemakerIds.indexOf(id);
    if (pi >= 0) sit.peacemakerIds.splice(pi, 1);
    const bi = sit.backerIds.indexOf(id);
    if (bi >= 0) sit.backerIds.splice(bi, 1);
  }

  private syncSnapshot(w: StreetWalker): void {
    const s = w.snapshot;
    s.x = w.x;
    s.z = w.z;
    const y = streetHeight(w.x, w.z);
    s.y = y > 0.001 ? y : undefined;
    s.heading = w.heading;
    s.speed = w.speed;
    s.doing = w.doing;
    if (s.provenance) {
      s.provenance.originLabel = w.originLabel;
      s.provenance.destinationLabel = w.destinationLabel;
      s.provenance.reason = w.reason;
      s.provenance.originNodeId = w.originNodeId;
      s.provenance.destinationNodeId = w.destinationNodeId;
      s.provenance.hasLocalTie = w.hasLocalTie;
      s.provenance.blockId = w.currentBlockId;
    }
  }
}
