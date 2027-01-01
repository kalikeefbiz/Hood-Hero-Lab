// Emergent street situations for G6 Stage 5 ("things happen without the player").
//
// Situations start from real causes already in the city: who is there, whose block it is,
// personal history between people, faction diplomacy, the hour, live scenes (dice games,
// corners, stoops, ball courts, shopfronts), and what just happened. Each situation builds,
// turns one of several ways (talked_down, walked_off, shoving, hands), and ends cleanly.
//
// Witness contract (for Astra's CCJ-02D detectives): every situation records who was physically
// present (`presentIds`) separately from who actually had line of sight (`witnesses`), with
// distance, observation time, clarity ("clear" | "partial" | "glimpse"), and what they could
// make out. Never mutates GameState or settles gameplay consequences.
//
// Determinism: Zero Math.random() or Date.now().
import type { FactionId, ZoneId } from "../core/GameState";
import type { GeoDistrictId } from "../strip/cityGeography";
import { EAST_AVENUES } from "../strip/eastsideMap";
import { edgeBlocked } from "../strip/navMap";
import {
  BlockDangerField,
  geoDistrictToZoneId,
  nightRoughnessFactor,
} from "./blockDanger";
import { factionOfStreetKind } from "./hoodProfiles";
import type { SeededRng } from "./rng";
import type { SceneKind } from "./streetScenes";
import type { FistMove, StreetAct, StreetPersonKind } from "./streetTypes";

const CITY_ROAD_WIDTH = 9.4;
const CITY_ROAD_RECTS: readonly { x0: number; x1: number; z0: number; z1: number }[] = [
  ...[-348.7, -304.7, -256.7, -214.7, -166.7].map((z) => ({ x0: -82, x1: 310, z0: z, z1: z + CITY_ROAD_WIDTH })),
  ...[-92, -40.6, 3.3, 48, 92].map((z) => ({ x0: -82, x1: 306, z0: z, z1: z + CITY_ROAD_WIDTH })),
  ...[150, 198, 246, 294, 342].map((z) => ({ x0: -78, x1: 306, z0: z, z1: z + CITY_ROAD_WIDTH })),
  { x0: -63.8, x1: -54.4, z0: -32, z1: 352 },
  { x0: -44.7, x1: -35.3, z0: -378, z1: -118 },
  { x0: 6.6, x1: 14.0, z0: -118, z1: 352 },
  { x0: 5.6, x1: 15.0, z0: -378, z1: -118 },
  ...[55.3, 101.3, 147.3].map((x) => ({ x0: x, x1: x + CITY_ROAD_WIDTH, z0: -378, z1: 112 })),
  ...[199.3, 255.3].map((x) => ({ x0: x, x1: x + CITY_ROAD_WIDTH, z0: -378, z1: -118 })),
  ...EAST_AVENUES.map((a) => ({ x0: a.x0, x1: a.x1, z0: -116, z1: 352 })),
];

/** True when `(x, z)` sits inside a vehicle roadbed (used to keep arguments and backing-away on the sidewalk). */
export function isPointOnCityRoad(x: number, z: number, pad = 0.15): boolean {
  for (let i = 0; i < CITY_ROAD_RECTS.length; i++) {
    const r = CITY_ROAD_RECTS[i]!;
    if (x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad) return true;
  }
  return false;
}

export type SituationCause =
  | "dice_argument"
  | "old_beef"
  | "crew_walkup"
  | "corner_dispute"
  | "court_dispute"
  | "storefront_tension"
  | "street_words";

export type SituationPhase =
  | "brewing"
  | "escalating"
  | "climax"
  | "settling"
  | "resolved";

export type SituationOutcome =
  | "talked_down"
  | "walked_off"
  | "shoving"
  | "hands";

export type SituationRole = "instigator" | "target" | "peacemaker" | "backer";

export type WitnessClarity = "clear" | "partial" | "glimpse";

export type WitnessResponse =
  | "watched"
  | "stepped_in"
  | "held_back"
  | "left"
  | "ignored";

export interface SituationParticipant {
  id: string;
  isNamed: boolean;
  kind: StreetPersonKind;
  affiliation: FactionId | null;
  role: SituationRole;
  look?: number;
}

export interface SituationWitness {
  id: string;
  /** Who an unnamed person is from one day to the next: their id changes, their look does not. */
  look?: number;
  isNamed: boolean;
  kind: StreetPersonKind;
  affiliation: FactionId | null;
  /** Closest distance (m) while observing with clear line of sight. */
  minDist: number;
  /** True when unobstructed line of sight was verified via `edgeBlocked`. */
  hadLineOfSight: boolean;
  /** What they could make out based on distance, lighting, and watch duration. */
  clarity: WitnessClarity;
  /** Whether they saw the situation begin/escalate clearly enough to tell who started it. */
  sawInitiator: boolean;
  /** Whether they witnessed the turn/outcome (e.g., shoving or hands). */
  sawOutcome: boolean;
  /** Total seconds observed with clear line of sight. */
  observedSec: number;
  /** Observable behavioral response. */
  response: WitnessResponse;
}

/**
 * Durable, read-only ground-truth record of an emergent street situation.
 * Kept for Astra's CCJ-02D detective investigations and G6 Stage 5 word-of-mouth.
 * Never printed directly to players (AGENTS.md §5).
 */
export interface SituationRecord {
  id: string;
  cause: SituationCause;
  causeDetail: string;
  sceneId: string | null;
  sceneKind: SceneKind | null;
  placeId: string | null;
  hood: GeoDistrictId;
  zone: ZoneId;
  blockId: string;
  blockLabel: string;
  x: number;
  z: number;
  startedDay: number;
  startedMinute: number;
  endedDay: number | null;
  endedMinute: number | null;
  phase: SituationPhase;
  outcome: SituationOutcome | null;
  /** Everyone physically within the local area during the situation (whether or not they saw it). */
  presentIds: string[];
  participants: SituationParticipant[];
  /** Only people who actually had line-of-sight and could make out what happened. */
  witnesses: SituationWitness[];
}

/** Lightweight read-only live view of an active situation (for LivingBlockSim, inspector & tests). */
export interface ActiveSituationView {
  id: string;
  cause: SituationCause;
  causeDetail: string;
  phase: SituationPhase;
  outcome: SituationOutcome | null;
  x: number;
  z: number;
  hood: GeoDistrictId;
  blockId: string;
  blockLabel: string;
  sceneId: string | null;
  placeId: string | null;
  instigatorId: string;
  targetId: string;
  peacemakerIds: readonly string[];
  backerIds: readonly string[];
  /** True while actively trading blows (hands) or chest-to-chest shoving. */
  isPhysical: boolean;
  /** True specifically during a fistfight (`hands` climax). */
  isHands: boolean;
  ageSec: number;
}

export interface SituationCandidateActor {
  id: string;
  isNamed: boolean;
  kind: StreetPersonKind;
  affiliation: FactionId | null;
  look: number;
  boldness: number;
  x: number;
  z: number;
  heading: number;
  sceneId: string | null;
  sceneKind: SceneKind | null;
  sceneLabel: string | null;
  placeId: string | null;
  withIds?: readonly string[];
  eligible: boolean;
}

export interface SituationObserverInput {
  id: string;
  isNamed: boolean;
  kind: StreetPersonKind;
  affiliation: FactionId | null;
  x: number;
  z: number;
  heading?: number;
  look?: number;
  response?: WitnessResponse;
}

export interface SituationTriggerCandidate {
  cause: SituationCause;
  causeDetail: string;
  instigator: SituationCandidateActor;
  target: SituationCandidateActor;
  sceneId: string | null;
  sceneKind: SceneKind | null;
  placeId: string | null;
  score: number;
  /** Base escalation bias in [-0.35, +0.45] driven by the specific cause. */
  heatBias: number;
}

export interface ActiveSituationState {
  id: string;
  cause: SituationCause;
  causeDetail: string;
  sceneId: string | null;
  sceneKind: SceneKind | null;
  placeId: string | null;
  hood: GeoDistrictId;
  zone: ZoneId;
  blockId: string;
  blockLabel: string;
  x: number;
  z: number;
  /** Axis angle (radians, +Y) from instigator toward target. */
  axisAngle: number;
  startedDay: number;
  startedMinute: number;
  phase: SituationPhase;
  outcome: SituationOutcome | null;
  phaseSec: number;
  phaseDuration: number;
  ageSec: number;
  /** Running escalation tension [0..1], modified live by peacemakers, backers, and police. */
  tension: number;
  instigatorId: string;
  targetId: string;
  peacemakerIds: string[];
  backerIds: string[];
  /** Winner id when outcome is "hands" or "walked_off". */
  winnerId: string | null;
  loserId: string | null;
  /** Fist choreography state for smooth 60 fps moves during shoving / hands. */
  fistBeatSec: number;
  fistCycleSec: number;
  fistAttacker: 0 | 1;
  fistSide: 1 | -1;
  fistMoveA: FistMove;
  fistMoveB: FistMove;
  fistAtA: number;
  fistAtB: number;
  /** Ground-truth presence & witness tracking (for Astra's detectives). */
  presentSet: Set<string>;
  participantsById: Map<string, SituationParticipant>;
  witnessesById: Map<string, SituationWitness>;
  witnessPollSec: number;
  policeCooled: boolean;
}

/**
 * Deterministic symmetric personal history in [-1, 1] between two unnamed street people
 * derived from their `look` seeds.
 * - ~8% of pairs carry old beef (`< -0.55`)
 * - ~14% are cool/acquaintances (`> 0.35`)
 * - Most pairs are neutral strangers
 */
export function pairHistoryScore(lookA: number, lookB: number): number {
  const lo = Math.min(lookA >>> 0, lookB >>> 0);
  const hi = Math.max(lookA >>> 0, lookB >>> 0);
  let h = (0x811c9dc5 ^ lo) >>> 0;
  h = Math.imul(h, 16777619) >>> 0;
  h = (h ^ hi) >>> 0;
  h = Math.imul(h, 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  const u = ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  // Bell-like skew: most near 0, distinct tails for old beef and warm familiarity.
  if (u < 0.085) return -0.56 - ((0.085 - u) / 0.085) * 0.44;
  if (u > 0.86) return 0.36 + ((u - 0.86) / 0.14) * 0.64;
  return ((u - 0.085) / 0.775) * 0.62 - 0.31;
}

/**
 * Searches active actors near the player for the highest-scoring real cause to start a
 * street situation. Returns `null` when no genuine cause is present.
 *
 * Hard rules:
 * - Never picks ineligible actors (held, kept, fleeing, indoors, staff, police, or elders as principals).
 * - Never starts right in front of an officer (`policeNear`).
 * - Never forces two friends (`withIds`) to fight unless they are in a dice/court dispute with real tension.
 */
export function findSituationTrigger(
  actors: readonly SituationCandidateActor[],
  dangerField: BlockDangerField,
  hourOfDay: number,
  player: { x: number; z: number },
  options?: {
    minPlayerDist?: number;
    maxPlayerDist?: number;
    hasPoliceNear?: (x: number, z: number, radius: number) => boolean;
    extraPairTension?: (a: SituationCandidateActor, b: SituationCandidateActor) => number;
    recentSceneCooldown?: (sceneId: string) => boolean;
    /** 0 to 1: how long the block has been quiet. A thin crowd rarely puts two people face to face, so words start from farther. */
    quiet?: number;
  },
): SituationTriggerCandidate | null {
  const quiet = options?.quiet ?? 0;
  const minPlayerDist = options?.minPlayerDist ?? 4.0;
  const maxPlayerDist = options?.maxPlayerDist ?? 42.0;
  const night = nightRoughnessFactor(hourOfDay);

  const pool = actors.filter((a) => {
    if (!a.eligible) return false;
    if (a.kind === "elder" || a.kind === "police") return false;
    const d = Math.hypot(a.x - player.x, a.z - player.z);
    return d >= minPlayerDist && d <= maxPlayerDist;
  });

  if (pool.length < 2) return null;

  const readings = pool.map((a) => dangerField.evaluateAt(a.x, a.z, hourOfDay));
  let best: SituationTriggerCandidate | null = null;

  for (let i = 0; i < pool.length; i++) {
    const a = pool[i]!;
    const reading = readings[i]!;
    const fa = a.affiliation ?? factionOfStreetKind(a.kind);
    for (let j = i + 1; j < pool.length; j++) {
      const b = pool[j]!;
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < 0.2025 || distSq > 110) continue;

      const sameScene = a.sceneId !== null && a.sceneId === b.sceneId;
      // Outside a shared scene, actors must be within direct conversational/walk-up range.
      if (!sameScene && distSq > (6.5 + quiet * 3.9) ** 2) continue;
      if (sameScene && a.sceneId && options?.recentSceneCooldown?.(a.sceneId)) continue;

      const dist = Math.sqrt(distSq);
      const fb = b.affiliation ?? factionOfStreetKind(b.kind);
      const areFriends = Boolean(a.withIds?.includes(b.id) || b.withIds?.includes(a.id));
      const history = pairHistoryScore(a.look, b.look);
      const dynamicTension = options?.extraPairTension?.(a, b) ?? 0;

      let cause: SituationCause | null = null;
      let causeDetail = "";
      let score = 0;
      let heatBias = 0;
      let instigator = a;
      let target = b;

      // 1. Rival crews crossing paths or walking up on a scene
      if (fa && fb && fa !== fb) {
        const stance = dangerField.getStance(fa, fb);
        if (stance === "active_warfare" || stance === "escalating_hostility" || stance === "tense") {
          const isWalkup = a.sceneId !== null || b.sceneId !== null;
          cause = "crew_walkup";
          const spot = a.sceneLabel ?? b.sceneLabel ?? reading.block.label;
          causeDetail = isWalkup
            ? `${fa} and ${fb} squaring up outside ${spot}`
            : `rival crew clash (${fa} vs ${fb}) on ${reading.block.label}`;
          score =
            (stance === "active_warfare" ? 96 : stance === "escalating_hostility" ? 80 : 58) +
            reading.danger * 22 +
            night * 10;
          heatBias = stance === "active_warfare" ? 0.36 : stance === "escalating_hostility" ? 0.24 : 0.10;
          // Whoever is walking up (not in the scene) is the instigator if one is in a scene.
          if (a.sceneId && !b.sceneId) {
            instigator = b;
            target = a;
          }
        }
      }

      // 2. Dice game argument (same dice scene, tempers flare over a roll/debt)
      if (!cause && sameScene && a.sceneKind === "dice") {
        cause = "dice_argument";
        causeDetail = `argument over a dice roll near ${a.sceneLabel ?? reading.block.label}`;
        score = 68 + reading.roughness * 26 + night * 14 + Math.max(0, -history) * 18;
        heatBias = 0.14 + reading.roughness * 0.18;
      }

      // 3. Crew / hustler walking up on a hangout, stoop, barrel, or court scene
      if (
        !cause &&
        !sameScene &&
        (a.sceneId !== null) !== (b.sceneId !== null) &&
        dist <= 6.2
      ) {
        const inScene = a.sceneId ? a : b;
        const walker = a.sceneId ? b : a;
        const walkerStreet = walker.affiliation !== null || walker.kind === "hustler";
        const hostStreet = inScene.affiliation !== null || inScene.kind === "hustler";
        const roughEnough = reading.roughness >= 0.24 || night >= 0.35;
        if (
          inScene.sceneKind &&
          (inScene.sceneKind === "hang" ||
            inScene.sceneKind === "stoop" ||
            inScene.sceneKind === "barrel" ||
            inScene.sceneKind === "wall") &&
          ((walkerStreet && (hostStreet || roughEnough)) || history < -0.50 || dynamicTension > 0.25)
        ) {
          cause = walkerStreet && inScene.sceneKind !== "wall" ? "crew_walkup" : "storefront_tension";
          causeDetail =
            cause === "crew_walkup"
              ? `heated walk-up at ${inScene.sceneLabel ?? reading.block.label}`
              : `words outside ${inScene.sceneLabel ?? reading.block.label}`;
          score = 52 + reading.danger * 24 + night * 10 + Math.max(0, -history) * 20 + dynamicTension * 30;
          heatBias = reading.hood === "downtown" ? -0.22 : 0.08 + reading.roughness * 0.14;
          instigator = walker;
          target = inScene;
        }
      }

      // 4. Two hustlers or street workers clashing over a rough corner
      if (
        !cause &&
        !areFriends &&
        dist <= 4.6 &&
        ((a.kind === "hustler" && b.kind === "hustler") ||
          (a.kind === "hustler" && fb !== null) ||
          (b.kind === "hustler" && fa !== null))
      ) {
        cause = "corner_dispute";
        causeDetail = `corner dispute on ${reading.block.label}`;
        score = 62 + reading.roughness * 24 + night * 12 + dynamicTension * 28;
        heatBias = 0.16 + reading.roughness * 0.16;
      }

      // 5. Pickup ball / kick game foul dispute
      if (!cause && sameScene && (a.sceneKind === "ball" || a.sceneKind === "kick") && dist <= 5.5) {
        cause = "court_dispute";
        causeDetail = `heated call during a game at ${a.sceneLabel ?? reading.block.label}`;
        score = 44 + reading.roughness * 20 + Math.max(0, -history) * 16;
        heatBias = -0.04 + reading.roughness * 0.12;
      }

      // 6. Old personal beef / fallout meeting on a corner, stoop, or sidewalk
      if (!cause && !areFriends && dist <= 4.4 + quiet * 5 && (history < -0.55 || dynamicTension >= 0.35)) {
        if (fa && fa === fb && dynamicTension < 0.35) continue; // same crew rarely beefs randomly
        cause = "old_beef";
        causeDetail = `old beef flaring up on ${reading.block.label}`;
        score = 54 + Math.max(0, -history) * 26 + dynamicTension * 36 + reading.danger * 16;
        heatBias = reading.hood === "downtown" ? -0.18 : 0.10 + reading.roughness * 0.14;
      }

      // 7. Storefront / hang / stoop / break tension (allows lively scenes in every hood, including calm daytime ones)
      if (
        !cause &&
        sameScene &&
        dist <= 3.8 &&
        a.sceneKind &&
        (a.sceneKind === "hang" ||
          a.sceneKind === "wall" ||
          a.sceneKind === "stoop" ||
          a.sceneKind === "barrel" ||
          a.sceneKind === "break")
      ) {
        // Only flare in a shared scene if there's real friction (history, rough corner, evening, or bold personalities)
        const boldPair = (a.boldness + b.boldness) * 0.5;
        if (history < -0.15 || reading.roughness >= 0.22 || boldPair >= 0.52 - quiet * 0.14 || night >= 0.3) {
          cause = a.sceneKind === "wall" || a.sceneKind === "break" ? "storefront_tension" : "street_words";
          causeDetail = `heated argument outside ${a.sceneLabel ?? reading.block.label}`;
          score = 32 + reading.roughness * 22 + night * 10 + boldPair * 14 + Math.max(0, -history) * 20;
          heatBias = reading.hood === "downtown" ? -0.28 : -0.06 + reading.roughness * 0.14;
        }
      }

      // 8. Sidewalk words on busy/tense blocks (including Downtown daytime verbal disputes so every hood is alive)
      if (!cause && !areFriends && dist <= 3.2 + quiet * 7 && !(fa && fa === fb)) {
        const boldPair = (a.boldness + b.boldness) * 0.5;
        if (reading.danger >= 0.42 || night >= 0.45 || boldPair >= 0.62 - quiet * 0.16) {
          cause = "street_words";
          causeDetail =
            reading.hood === "downtown"
              ? `heated words on ${reading.block.label}`
              : `sidewalk confrontation on ${reading.block.label}`;
          score = 24 + reading.danger * 22 + night * 10 + boldPair * 12;
          heatBias = reading.hood === "downtown" ? -0.34 : (night < 0.25 ? -0.20 : -0.08 + reading.roughness * 0.14);
        }
      }

      if (!cause || score <= 0) continue;

      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      // Prefer situations closer to the player's viewing zone (10–26 m sweet spot).
      const playerDist = Math.hypot(mx - player.x, mz - player.z);
      const viewBonus = playerDist >= 7 && playerDist <= 28 ? 10 : Math.max(0, 6 - Math.abs(playerDist - 18) * 0.2);
      const finalScore = score + viewBonus + dynamicTension * 20;

      // Skip expensive spatial/LOS queries unless this candidate beats the current best.
      if (best && finalScore <= best.score) continue;
      if (options?.hasPoliceNear?.(mx, mz, 15)) continue;
      if (edgeBlocked(a.x, a.z, b.x, b.z, 0.04)) continue;
      // From far apart they both walk up, so not with a road between them.
      if (dist > 6.5 && [0.25, 0.5, 0.75].some((t) => isPointOnCityRoad(a.x + dx * -t, a.z + dz * -t, 0.2))) continue;

      // Bolder person is slightly more likely to be the instigator unless walk-up already chose.
      if (instigator === a && target === b && b.boldness > a.boldness + 0.12) {
        instigator = b;
        target = a;
      }

      best = {
        cause,
        causeDetail,
        instigator,
        target,
        sceneId: sameScene ? a.sceneId : (a.sceneId ?? b.sceneId),
        sceneKind: sameScene ? a.sceneKind : (a.sceneKind ?? b.sceneKind),
        placeId: a.placeId ?? b.placeId,
        score: finalScore,
        heatBias,
      };
    }
  }

  return best;
}

/**
 * Resolves which way an escalating situation turns, based on real local factors:
 * block roughness, hour, faction stance, principal boldness, peacemakers, backers, and police.
 */
export function chooseSituationOutcome(
  sit: ActiveSituationState,
  params: {
    roughness: number;
    hourOfDay: number;
    instigatorBoldness: number;
    targetBoldness: number;
    factionStance: string | null;
    policeNearby: boolean;
  },
  rng: SeededRng,
): SituationOutcome {
  // Police presence cools things down dramatically.
  if (params.policeNearby) {
    return rng.next() < 0.62 ? "walked_off" : "talked_down";
  }

  const night = nightRoughnessFactor(params.hourOfDay);
  const avgBold = (params.instigatorBoldness + params.targetBoldness) * 0.5;
  const peacemakerPull = sit.peacemakerIds.length * 0.24;
  const backerPush = sit.backerIds.length * 0.16;

  // Compute effective heat score in [0..1]
  let heat =
    0.26 +
    sit.tension * 0.34 +
    params.roughness * 0.28 +
    night * 0.14 +
    (avgBold - 0.5) * 0.28 +
    backerPush -
    peacemakerPull;

  if (params.factionStance === "active_warfare") heat += 0.28;
  else if (params.factionStance === "escalating_hostility") heat += 0.18;
  else if (params.factionStance === "tense") heat += 0.08;

  // Downtown civic core rarely breaks into full fistfights during business hours.
  if (sit.hood === "downtown" && night < 0.5) {
    heat -= 0.30;
  }

  const clamped = Math.max(0.05, Math.min(0.95, heat));

  // Weighted probabilities across all four outcomes so two runs don't play out the same way.
  const wTalked = Math.max(0.08, (1 - clamped) * 0.72 + peacemakerPull * 0.9);
  const wWalked = Math.max(0.10, (1 - Math.abs(clamped - 0.42)) * 0.52 + peacemakerPull * 0.3);
  const wShoving = Math.max(0.06, clamped * 0.50);
  const wHands =
    sit.hood === "downtown" && night < 0.35
      ? Math.max(0.03, clamped * 0.18)
      : Math.max(0.06, Math.pow(clamped, 1.35) * 0.72);

  const total = wTalked + wWalked + wShoving + wHands;
  let roll = rng.next() * total;
  if ((roll -= wTalked) <= 0) return "talked_down";
  if ((roll -= wWalked) <= 0) return "walked_off";
  if ((roll -= wShoving) <= 0) return "shoving";
  return "hands";
}

/** Computes witness clarity from distance, line-of-sight, hour of day, and watch duration. */
export function evaluateWitnessClarity(
  minDist: number,
  observedSec: number,
  hourOfDay: number,
): WitnessClarity {
  const night = nightRoughnessFactor(hourOfDay);
  const clearDist = night >= 0.5 ? 9.5 : 14.5;
  const partialDist = night >= 0.5 ? 16.5 : 21.5;
  if (minDist <= clearDist && observedSec >= 1.2) return "clear";
  if (minDist <= partialDist && observedSec >= 0.4) return "partial";
  return "glimpse";
}

/**
 * Updates true presence & witness tracking for an active situation (for Astra's CCJ-02D).
 * Strictly separates `presentSet` (physically nearby) from `witnessesById` (unobstructed LOS).
 */
export function recordSituationObservations(
  sit: ActiveSituationState,
  observers: readonly SituationObserverInput[],
  dtSec: number,
  hourOfDay: number,
): void {
  const night = nightRoughnessFactor(hourOfDay);
  const maxSight = night >= 0.5 ? 18 : 23;

  for (let i = 0; i < observers.length; i++) {
    const obs = observers[i]!;
    const d = Math.hypot(obs.x - sit.x, obs.z - sit.z);
    if (d > maxSight) continue;

    sit.presentSet.add(obs.id);

    // Principals are recorded in `participantsById`, not as third-party witnesses.
    if (obs.id === sit.instigatorId || obs.id === sit.targetId) continue;

    // Facing check (within ~115° cone, or within 4 m where commotion draws eyes).
    const facingOk =
      d < 4.0 ||
      obs.heading === undefined ||
      Math.sin(obs.heading) * (sit.x - obs.x) + Math.cos(obs.heading) * (sit.z - obs.z) > -d * 0.25;
    if (!facingOk) continue;

    const hasLos = !edgeBlocked(obs.x, obs.z, sit.x, sit.z, 0.04);
    if (!hasLos) continue;

    let w = sit.witnessesById.get(obs.id);
    if (!w) {
      w = {
        id: obs.id,
        ...(obs.look !== undefined ? { look: obs.look } : {}),
        isNamed: obs.isNamed,
        kind: obs.kind,
        affiliation: obs.affiliation,
        minDist: d,
        hadLineOfSight: true,
        clarity: "glimpse",
        sawInitiator: false,
        sawOutcome: false,
        observedSec: 0,
        response: obs.response ?? "ignored",
      };
      sit.witnessesById.set(obs.id, w);
    }

    w.minDist = Math.min(w.minDist, d);
    w.observedSec += dtSec;
    w.clarity = evaluateWitnessClarity(w.minDist, w.observedSec, hourOfDay);
    if (
      (sit.phase === "brewing" || sit.phase === "escalating") &&
      w.minDist <= (night >= 0.5 ? 10 : 15)
    ) {
      w.sawInitiator = true;
    }
    if (sit.phase === "climax" || sit.phase === "settling") {
      w.sawOutcome = true;
    }
    if (obs.response && obs.response !== "ignored") {
      // Preserve stronger responses ("stepped_in" / "held_back") over passive ones.
      if (
        w.response === "ignored" ||
        w.response === "watched" ||
        obs.response === "stepped_in" ||
        obs.response === "held_back"
      ) {
        w.response = obs.response;
      }
    }
  }
}

/**
 * Advances fist / shove choreography smoothly for `shoving` and `hands` climaxes.
 * Produces `StreetAct` objects compatible with Claude's `streetGesture.ts` (`fists`).
 */
export function stepSituationFistChoreography(
  sit: ActiveSituationState,
  dt: number,
  rng: SeededRng,
): { actA: StreetAct; actB: StreetAct } {
  sit.fistBeatSec += dt;

  if (sit.outcome === "shoving") {
    const cycle = Math.max(0.8, sit.fistCycleSec);
    if (sit.fistBeatSec >= cycle) {
      sit.fistBeatSec = 0;
      sit.fistCycleSec = rng.range(1.1, 1.7);
      sit.fistAttacker = sit.fistAttacker === 0 ? 1 : 0;
      sit.fistSide = sit.fistSide === 1 ? -1 : 1;
    }
    const progress = Math.min(1, sit.fistBeatSec / 0.72);
    const activeShove = sit.fistBeatSec < 0.72;
    if (sit.fistAttacker === 0) {
      sit.fistMoveA = activeShove ? "shove" : "guard";
      sit.fistAtA = activeShove ? progress : 0;
      sit.fistMoveB = activeShove && progress > 0.42 ? "hit" : "guard";
      sit.fistAtB = activeShove && progress > 0.42 ? Math.min(1, (progress - 0.42) / 0.58) : 0;
    } else {
      sit.fistMoveB = activeShove ? "shove" : "guard";
      sit.fistAtB = activeShove ? progress : 0;
      sit.fistMoveA = activeShove && progress > 0.42 ? "hit" : "guard";
      sit.fistAtA = activeShove && progress > 0.42 ? Math.min(1, (progress - 0.42) / 0.58) : 0;
    }
  } else {
    // Full hands exchange: guard -> swing -> slip/hit, finishing with loser in "done".
    const finishing = sit.phase === "settling" || sit.phaseSec >= sit.phaseDuration - 1.8;
    if (finishing && sit.loserId) {
      const aLost = sit.loserId === sit.instigatorId;
      sit.fistMoveA = aLost ? "done" : "guard";
      sit.fistAtA = 0.5;
      sit.fistMoveB = aLost ? "guard" : "done";
      sit.fistAtB = 0.5;
    } else {
      const cycle = Math.max(0.65, sit.fistCycleSec);
      if (sit.fistBeatSec >= cycle) {
        sit.fistBeatSec = 0;
        sit.fistCycleSec = rng.range(0.85, 1.35);
        // Slightly favor the eventual winner throwing more cleanly.
        const winIsA = sit.winnerId === sit.instigatorId;
        sit.fistAttacker = rng.next() < (winIsA ? 0.58 : 0.42) ? 0 : 1;
        sit.fistSide = rng.next() < 0.5 ? 1 : -1;
      }
      const swingDur = 0.62;
      const inSwing = sit.fistBeatSec < swingDur;
      const p = Math.min(1, sit.fistBeatSec / swingDur);
      // Defender either slips or takes a hit once the punch crosses 0.46.
      const defendMove: FistMove = (Math.floor(sit.ageSec * 1.7) % 3 === 0) ? "slip" : "hit";
      if (sit.fistAttacker === 0) {
        sit.fistMoveA = inSwing ? "swing" : "guard";
        sit.fistAtA = inSwing ? p : 0;
        sit.fistMoveB = inSwing && p > 0.44 ? defendMove : "guard";
        sit.fistAtB = inSwing && p > 0.44 ? Math.min(1, (p - 0.44) / 0.56) : 0;
      } else {
        sit.fistMoveB = inSwing ? "swing" : "guard";
        sit.fistAtB = inSwing ? p : 0;
        sit.fistMoveA = inSwing && p > 0.44 ? defendMove : "guard";
        sit.fistAtA = inSwing && p > 0.44 ? Math.min(1, (p - 0.44) / 0.56) : 0;
      }
    }
  }

  return {
    actA: { kind: "fists", fist: { move: sit.fistMoveA, at: sit.fistAtA, side: sit.fistSide } },
    actB: { kind: "fists", fist: { move: sit.fistMoveB, at: sit.fistAtB, side: (sit.fistSide === 1 ? -1 : 1) } },
  };
}

/** Converts live situation state into a clean, serializable SituationRecord. */
export function snapshotSituationRecord(
  sit: ActiveSituationState,
  endedDay: number | null,
  endedMinute: number | null,
): SituationRecord {
  return {
    id: sit.id,
    cause: sit.cause,
    causeDetail: sit.causeDetail,
    sceneId: sit.sceneId,
    sceneKind: sit.sceneKind,
    placeId: sit.placeId,
    hood: sit.hood,
    zone: sit.zone,
    blockId: sit.blockId,
    blockLabel: sit.blockLabel,
    x: Number(sit.x.toFixed(2)),
    z: Number(sit.z.toFixed(2)),
    startedDay: sit.startedDay,
    startedMinute: Number(sit.startedMinute.toFixed(2)),
    endedDay,
    endedMinute: endedMinute !== null ? Number(endedMinute.toFixed(2)) : null,
    phase: sit.phase,
    outcome: sit.outcome,
    presentIds: [...sit.presentSet],
    participants: [...sit.participantsById.values()].map((p) => ({ ...p })),
    witnesses: [...sit.witnessesById.values()].map((w) => ({
      ...w,
      minDist: Number(w.minDist.toFixed(2)),
      observedSec: Number(w.observedSec.toFixed(2)),
    })),
  };
}

/** Lightweight view for LivingBlockSim, inspector, and tests. */
export function toActiveSituationView(sit: ActiveSituationState): ActiveSituationView {
  return {
    id: sit.id,
    cause: sit.cause,
    causeDetail: sit.causeDetail,
    phase: sit.phase,
    outcome: sit.outcome,
    x: sit.x,
    z: sit.z,
    hood: sit.hood,
    blockId: sit.blockId,
    blockLabel: sit.blockLabel,
    sceneId: sit.sceneId,
    placeId: sit.placeId,
    instigatorId: sit.instigatorId,
    targetId: sit.targetId,
    peacemakerIds: [...sit.peacemakerIds],
    backerIds: [...sit.backerIds],
    isPhysical:
      sit.phase === "climax" && (sit.outcome === "shoving" || sit.outcome === "hands"),
    isHands: sit.phase === "climax" && sit.outcome === "hands",
    ageSec: sit.ageSec,
  };
}

/** Cooldown (real seconds) before the next emergent situation can form on a given hood/block. */
export function nextSituationCooldownSec(
  hood: GeoDistrictId,
  roughness: number,
  hourOfDay: number,
  rng: SeededRng,
): number {
  const night = nightRoughnessFactor(hourOfDay);
  if (hood === "downtown") {
    return rng.range(72, 118);
  }
  if (roughness < 0.38 && night < 0.25) {
    return rng.range(64, 108);
  }
  const baseMin = Math.max(30, 52 - roughness * 20 - night * 8);
  const baseMax = Math.max(48, 86 - roughness * 24 - night * 10);
  return rng.range(baseMin, baseMax);
}

/** Builds a fresh active situation from a verified trigger candidate. */
export function createActiveSituation(
  id: string,
  cand: SituationTriggerCandidate,
  dangerField: BlockDangerField,
  day: number,
  minuteOfDay: number,
  rng: SeededRng,
): ActiveSituationState {
  const mx = (cand.instigator.x + cand.target.x) * 0.5;
  const mz = (cand.instigator.z + cand.target.z) * 0.5;
  const reading = dangerField.evaluateAt(mx, mz, minuteOfDay / 60);
  const axisAngle = Math.atan2(
    cand.target.x - cand.instigator.x,
    cand.target.z - cand.instigator.z,
  );
  const participantsById = new Map<string, SituationParticipant>();
  participantsById.set(cand.instigator.id, {
    id: cand.instigator.id,
    isNamed: cand.instigator.isNamed,
    kind: cand.instigator.kind,
    affiliation: cand.instigator.affiliation,
    role: "instigator",
    look: cand.instigator.look,
  });
  participantsById.set(cand.target.id, {
    id: cand.target.id,
    isNamed: cand.target.isNamed,
    kind: cand.target.kind,
    affiliation: cand.target.affiliation,
    role: "target",
    look: cand.target.look,
  });

  const presentSet = new Set<string>([cand.instigator.id, cand.target.id]);

  return {
    id,
    cause: cand.cause,
    causeDetail: cand.causeDetail,
    sceneId: cand.sceneId,
    sceneKind: cand.sceneKind,
    placeId: cand.placeId,
    hood: reading.hood,
    zone: geoDistrictToZoneId(reading.hood),
    blockId: reading.block.id,
    blockLabel: reading.block.label,
    x: mx,
    z: mz,
    axisAngle,
    startedDay: day,
    startedMinute: minuteOfDay,
    phase: "brewing",
    outcome: null,
    phaseSec: 0,
    phaseDuration: rng.range(4.2, 6.8),
    ageSec: 0,
    tension: Math.max(0.15, Math.min(0.95, 0.42 + cand.heatBias + reading.roughness * 0.25)),
    instigatorId: cand.instigator.id,
    targetId: cand.target.id,
    peacemakerIds: [],
    backerIds: [],
    winnerId: null,
    loserId: null,
    fistBeatSec: 0,
    fistCycleSec: 0.9,
    fistAttacker: 0,
    fistSide: 1,
    fistMoveA: "guard",
    fistMoveB: "guard",
    fistAtA: 0,
    fistAtB: 0,
    presentSet,
    participantsById,
    witnessesById: new Map(),
    witnessPollSec: 0,
    policeCooled: false,
  };
}
