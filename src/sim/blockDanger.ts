// Local, moving block-level danger & territorial safety evaluator for G6 Stage 3
// ("You can tell which hood you are in from the people").
//
// Key design principles (docs/handoff/gemini-living-stixx.md & gemini-police-and-crowd.md):
// 1. Danger is LOCAL and MOVES: belongs to blocks, hours of day, live faction diplomacy,
//    and decaying recent local incidents (gunfire, fights, assaults) — never static across
//    a whole hood all day.
// 2. Police presence does NOT alter underlying roughness or turf readings (officers clear
//    corners behaviorally in StreetCrowdSim, without mutating turf truth).
// 3. Ordinary unaffiliated people avoid dangerous blocks (taking longer calm routes or
//    hurrying past) UNLESS they live there, work there, or have a family/friend tie there.
// 4. Gang members read live faction politics (FactionPoliticsEngine) at the block level,
//    including contested Nawf blocks, and behave quietly in Downtown.
import type { FactionId, ZoneId } from "../core/GameState";
import { districtAt } from "../strip/districts";
import type { GeoDistrictId } from "../strip/cityGeography";
import type { PoliticalStance } from "./agency/types";
import {
  DEFAULT_ROUGH_ANCHORS,
  DEFAULT_TURF_BLOCKS,
  factionOfStreetKind,
  findTurfBlock,
  isOrdinaryCivilianKind,
  type RoughAnchor,
  type TurfBlock,
} from "./hoodProfiles";
import type { StreetPerson, StreetPersonKind } from "./streetTypes";

/** Danger score [0..1] above which an unaffiliated person with no tie avoids a block. */
export const DANGER_AVOID_THRESHOLD = 0.56;

/** How long (in simulated seconds) a local gunfire/violence spike keeps a block hot before fully fading. */
export const INCIDENT_DECAY_SEC = 180; // 3 real minutes = ~6 in-game hours on World Clock V3

export type FactionStanceResolver = (a: FactionId, b: FactionId) => PoliticalStance | undefined;

export interface LocalDangerIncident {
  id: string;
  x: number;
  z: number;
  radius: number;
  /** Peak danger boost [0..0.65]. */
  peakHeat: number;
  /** Simulation timestamp (seconds) when the incident happened. */
  atSec: number;
  /** Full fade window in simulated seconds. */
  decaySec: number;
  reason: string;
}

export interface BlockDangerReading {
  block: TurfBlock;
  hood: GeoDistrictId;
  controller: FactionId | null;
  contestedWith: FactionId | null;
  /** Baseline + time-of-day + physical anchor roughness [0..1]. */
  roughness: number;
  /** Extra heat from live diplomatic warfare / regional tension [0..1]. */
  diplomaticHeat: number;
  /** Extra heat from recent local gunfire / fights / disturbances [0..1]. */
  localHeat: number;
  /** Combined effective danger score [0..1]. */
  danger: number;
  /** True when ordinary unaffiliated civilians without a local tie treat this block as dangerous. */
  isDangerous: boolean;
  /** Plain-language summary for ?dev inspector only (never shown directly to players). */
  reason: string;
}

export interface PersonSafetyContext {
  kind: StreetPersonKind;
  affiliation: FactionId | null;
  homeBlockId: string | null;
  workBlockId: string | null;
  visitTieBlockId: string | null;
  /** Optional 0..1 boldness trait (higher = tolerates slightly more friction before detouring). */
  boldness?: number;
}

export interface PersonBlockSafety {
  reading: BlockDangerReading;
  /** True if the person has a personal tie (lives, works, or visits family/friend) on this block. */
  hasTie: boolean;
  /** True if this block is eligible for casual errands, strolling, or hangouts. */
  allowedForCasual: boolean;
  /** True if a gang member or hustler may post up / claim a corner here. */
  canPostUp: boolean;
  /** A* traversal cost multiplier (`Infinity` blocks casual transit). */
  routeCostMultiplier: number;
  /** Walking speed multiplier (> 1 means hurrying through uncomfortable ground). */
  speedMultiplier: number;
  /** True when the person should hurry past and skip lingering/pausing. */
  hurry: boolean;
  /** Short provenance tag when danger influences behavior. */
  reason: string;
}

/**
 * Canon starting faction stances (docs/handoff/gemini-living-stixx.md) used as fallback
 * whenever `BlockDangerField` runs standalone without a live `FactionPoliticsEngine`.
 */
export function defaultCanonicalStance(a: FactionId, b: FactionId): PoliticalStance {
  if (a === b) return "allied";
  const pair = a < b ? `${a}|${b}` : `${b}|${a}`;
  switch (pair) {
    case "blips|muds":
      return "active_warfare";
    case "angels|blocks":
      return "escalating_hostility";
    case "backstreet|blocks":
    case "blips|blocks":
    case "angels|muds":
      return "friendly_neutrality";
    default:
      return "neutral";
  }
}

/** Maps a 7-district `GeoDistrictId` to the 5-zone engine `ZoneId` for regional tension lookup. */
export function geoDistrictToZoneId(hood: GeoDistrictId): ZoneId {
  if (hood === "southwest" || hood === "southeast") return "south";
  return hood;
}

/** Smooth night roughness factor [0..1]: 0 in daytime (07:00..17:30), ramps across dusk, peaks 22:00..04:30. */
export function nightRoughnessFactor(hourOfDay: number): number {
  const h = ((hourOfDay % 24) + 24) % 24;
  if (h >= 7.5 && h < 17.5) return 0;
  if (h >= 17.5 && h < 22) return (h - 17.5) / 4.5;
  if (h >= 22 || h < 4.5) return 1;
  // 04:30..07:30 dawn fade
  return Math.max(0, 1 - (h - 4.5) / 3);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export interface BlockDangerFieldOptions {
  turfBlocks?: readonly TurfBlock[];
  roughAnchors?: readonly RoughAnchor[];
  stanceResolver?: FactionStanceResolver;
  regionalTensionResolver?: (zone: ZoneId) => number;
}

/**
 * Dynamic, deterministic spatial danger & territory field shared between `LivingBlockSim`
 * and `StreetCrowdSim`.
 */
export class BlockDangerField {
  private turfBlocks: readonly TurfBlock[];
  private readonly roughAnchors: readonly RoughAnchor[];
  private stanceResolver: FactionStanceResolver;
  private regionalTensionResolver: (zone: ZoneId) => number;
  private aftermathHeatResolver?: (x: number, z: number) => number;
  private readonly incidents: LocalDangerIncident[] = [];
  private nowSec = 0;
  private nextIncidentSeq = 1;

  constructor(options?: BlockDangerFieldOptions) {
    this.turfBlocks = options?.turfBlocks ?? DEFAULT_TURF_BLOCKS;
    this.roughAnchors = options?.roughAnchors ?? DEFAULT_ROUGH_ANCHORS;
    this.stanceResolver = options?.stanceResolver ?? defaultCanonicalStance;
    this.regionalTensionResolver = options?.regionalTensionResolver ?? (() => 0);
  }

  /** Connects hours-long word-backed corner aftermath heat (Stage 5 PR 2) without duplicating danger logic. */
  setAftermathHeatResolver(resolver: ((x: number, z: number) => number) | undefined): void {
    this.aftermathHeatResolver = resolver;
  }

  /** Swaps the block-level turf table at runtime (e.g. when Keith/Vesper updates Nawf territories). */
  setTurfBlocks(blocks: readonly TurfBlock[]): void {
    this.turfBlocks = blocks;
  }

  getTurfBlocks(): readonly TurfBlock[] {
    return this.turfBlocks;
  }

  getRoughAnchors(): readonly RoughAnchor[] {
    return this.roughAnchors;
  }

  /** Connects live `FactionPoliticsEngine` + `regionalTensionByZone` resolvers from `LivingBlockSim`. */
  setResolvers(
    stanceResolver: FactionStanceResolver,
    regionalTensionResolver?: (zone: ZoneId) => number,
  ): void {
    this.stanceResolver = stanceResolver;
    if (regionalTensionResolver) {
      this.regionalTensionResolver = regionalTensionResolver;
    }
  }

  /** Resolves live diplomatic stance between two factions. */
  getStance(a: FactionId, b: FactionId): PoliticalStance {
    if (a === b) return "allied";
    return this.stanceResolver(a, b) ?? defaultCanonicalStance(a, b);
  }

  /** Advances the internal decay clock and prunes expired local incidents. */
  advanceClock(dtSec: number): void {
    if (dtSec <= 0) return;
    this.nowSec += dtSec;
    for (let i = this.incidents.length - 1; i >= 0; i--) {
      const inc = this.incidents[i]!;
      if (this.nowSec - inc.atSec >= inc.decaySec) {
        this.incidents.splice(i, 1);
      }
    }
  }

  getClockSec(): number {
    return this.nowSec;
  }

  /**
   * Stamps a local decaying danger spike at `(x, z)` (e.g., gunfire, street fight, disturbance).
   * Deduplicates nearby spikes within 14 m so repeated frames of the same fight refresh rather than stack.
   */
  recordIncident(
    x: number,
    z: number,
    severity: "low" | "medium" | "high",
    reason: string,
    options?: { radius?: number; decaySec?: number },
  ): LocalDangerIncident {
    const peakHeat = severity === "high" ? 0.58 : severity === "medium" ? 0.40 : 0.24;
    const radius = options?.radius ?? (severity === "high" ? 46 : severity === "medium" ? 36 : 26);
    const decaySec = options?.decaySec ?? INCIDENT_DECAY_SEC;

    for (let i = 0; i < this.incidents.length; i++) {
      const cur = this.incidents[i]!;
      if (Math.hypot(cur.x - x, cur.z - z) < 14) {
        cur.x = (cur.x + x) * 0.5;
        cur.z = (cur.z + z) * 0.5;
        cur.peakHeat = Math.max(cur.peakHeat, peakHeat);
        cur.radius = Math.max(cur.radius, radius);
        cur.atSec = this.nowSec;
        cur.decaySec = Math.max(cur.decaySec, decaySec);
        cur.reason = reason;
        return cur;
      }
    }

    const inc: LocalDangerIncident = {
      id: `inc:${this.nextIncidentSeq++}`,
      x,
      z,
      radius,
      peakHeat,
      atSec: this.nowSec,
      decaySec,
      reason,
    };
    this.incidents.push(inc);
    if (this.incidents.length > 24) {
      this.incidents.shift();
    }
    return inc;
  }

  getActiveIncidents(): readonly LocalDangerIncident[] {
    return this.incidents;
  }

  /** Finds the swappable TurfBlock covering `(x, z)`. */
  getBlockAt(x: number, z: number): TurfBlock {
    return findTurfBlock(x, z, this.turfBlocks);
  }

  /**
   * Evaluates local roughness and effective danger at `(x, z)` for `hourOfDay`.
   * Purely a function of block data, physical rough anchors, hour, live diplomacy,
   * regional tension, and decaying local incidents — independent of police positions.
   */
  evaluateAt(x: number, z: number, hourOfDay: number): BlockDangerReading {
    const block = this.getBlockAt(x, z);
    const hood = block.hood ?? districtAt(x, z).id;
    const night = nightRoughnessFactor(hourOfDay);

    // 1. Block baseline + time-of-day ramp.
    let roughness = block.baseRoughness + block.nightRoughnessBoost * night;

    // 2. Physical rough-anchor boost (bandos, boarded houses, liquor corners, burn barrel, link-up spots).
    let anchorBoost = 0;
    let anchorLabel = "";
    for (let i = 0; i < this.roughAnchors.length; i++) {
      const a = this.roughAnchors[i]!;
      const d = Math.hypot(x - a.x, z - a.z);
      if (d >= a.radius) continue;
      const falloff = 1 - d / a.radius;
      const contrib = a.roughBoost * (0.45 + 0.55 * falloff) * (0.75 + 0.45 * night);
      if (contrib > anchorBoost) {
        anchorBoost = contrib;
        anchorLabel = a.label;
      }
    }
    roughness = clamp01(roughness + anchorBoost);

    // 3. Live diplomatic heat: contested blocks flare when their factions are in active war / escalating hostility.
    let diplomaticHeat = 0;
    let diplomaticReason = "";
    if (block.controller && block.contestedWith) {
      const stance = this.getStance(block.controller, block.contestedWith);
      if (stance === "active_warfare") {
        diplomaticHeat = block.vibe === "frontline" ? 0.28 : 0.16;
        diplomaticReason = `${block.controller}/${block.contestedWith} active war`;
      } else if (stance === "escalating_hostility") {
        diplomaticHeat = block.vibe === "frontline" ? 0.18 : 0.10;
        diplomaticReason = `${block.controller}/${block.contestedWith} escalating`;
      } else if (stance === "tense") {
        diplomaticHeat = 0.08;
        diplomaticReason = `${block.controller}/${block.contestedWith} tense`;
      }
    }

    // 4. Regional tension from recent world events in this zone.
    const regional = clamp01(this.regionalTensionResolver(geoDistrictToZoneId(hood))) * 0.22;

    // 5. Decaying local incident heat (recent gunfire, fights, disturbances on this block).
    let localHeat = 0;
    let incidentReason = "";
    for (let i = 0; i < this.incidents.length; i++) {
      const inc = this.incidents[i]!;
      const age = this.nowSec - inc.atSec;
      if (age < 0 || age >= inc.decaySec) continue;
      const d = Math.hypot(x - inc.x, z - inc.z);
      if (d >= inc.radius) continue;
      const spatial = 1 - d / inc.radius;
      const temporal = 1 - age / inc.decaySec;
      const h = inc.peakHeat * spatial * temporal;
      if (h > localHeat) {
        localHeat = h;
        incidentReason = inc.reason;
      }
    }
    if (this.aftermathHeatResolver) {
      const afterHeat = this.aftermathHeatResolver(x, z);
      if (afterHeat > localHeat) {
        localHeat = afterHeat;
        if (!incidentReason) incidentReason = "recent trouble on the block";
      }
    }

    const danger = clamp01(roughness * 0.78 + diplomaticHeat + regional + localHeat);
    const isDangerous = danger >= DANGER_AVOID_THRESHOLD;

    const parts: string[] = [block.label];
    if (incidentReason) parts.push(incidentReason);
    else if (diplomaticReason) parts.push(diplomaticReason);
    else if (anchorLabel && anchorBoost >= 0.08) parts.push(`near ${anchorLabel}`);
    else if (night >= 0.65 && block.nightRoughnessBoost >= 0.24) parts.push("rough after dark");

    return {
      block,
      hood,
      controller: block.controller,
      contestedWith: block.contestedWith ?? null,
      roughness,
      diplomaticHeat,
      localHeat,
      danger,
      isDangerous,
      reason: parts.join(" · "),
    };
  }

  /**
   * Evaluates how a specific person (ordinary civilian, gang member, hustler, unhoused)
   * reads and responds to `(x, z)` at `hourOfDay`.
   */
  evaluatePersonSafety(
    person: PersonSafetyContext,
    x: number,
    z: number,
    hourOfDay: number,
  ): PersonBlockSafety {
    const reading = this.evaluateAt(x, z, hourOfDay);
    const block = reading.block;
    const hasTie =
      person.homeBlockId === block.id ||
      person.workBlockId === block.id ||
      person.visitTieBlockId === block.id;

    // 1. Gang-affiliated person: read block controller & contested faction through live politics.
    if (person.affiliation) {
      const aff = person.affiliation;
      const ctrl = block.controller;
      const contested = block.contestedWith ?? null;

      // Downtown has no gang control & heavy civic/police presence: gang members keep a low profile.
      if (block.hood === "downtown" || ctrl === null) {
        return {
          reading,
          hasTie,
          allowedForCasual: true,
          canPostUp: false,
          routeCostMultiplier: 1.0,
          speedMultiplier: 1.0,
          hurry: false,
          reason: "keeping low profile downtown",
        };
      }

      // Contested frontline block involving this gang: tense, allowed for own crew, never casual stroll for outsiders.
      if (ctrl === aff || contested === aff) {
        const rival = ctrl === aff ? contested : ctrl;
        const atWarHere = rival !== null && (this.getStance(aff, rival) === "active_warfare" || this.getStance(aff, rival) === "escalating_hostility");
        return {
          reading,
          hasTie: true,
          allowedForCasual: true,
          canPostUp: !atWarHere || block.vibe === "linkup" || block.vibe === "frontline",
          routeCostMultiplier: atWarHere ? 1.25 : 1.0,
          speedMultiplier: 1.0,
          hurry: false,
          reason: atWarHere ? "watching the contested line" : "on home turf",
        };
      }

      // Another faction's block: consult live faction politics.
      const stance = this.getStance(aff, ctrl);
      if (stance === "active_warfare" || stance === "escalating_hostility") {
        return {
          reading,
          hasTie,
          allowedForCasual: false,
          canPostUp: false,
          routeCostMultiplier: Infinity,
          speedMultiplier: 1.28,
          hurry: true,
          reason: `avoiding hostile ${ctrl} turf`,
        };
      }
      if (stance === "tense") {
        return {
          reading,
          hasTie,
          allowedForCasual: hasTie,
          canPostUp: false,
          routeCostMultiplier: hasTie ? 1.5 : 8.5,
          speedMultiplier: 1.18,
          hurry: true,
          reason: `steering clear of tense ${ctrl} block`,
        };
      }
      if (stance === "friendly_neutrality" || stance === "allied") {
        return {
          reading,
          hasTie,
          allowedForCasual: true,
          canPostUp: stance === "allied",
          routeCostMultiplier: 1.12,
          speedMultiplier: 1.0,
          hurry: false,
          reason: stance === "allied" ? "on allied block" : "passing through friendly-neutral block",
        };
      }
      // "neutral" foreign turf: passable with caution, never post up.
      return {
        reading,
        hasTie,
        allowedForCasual: hasTie,
        canPostUp: false,
        routeCostMultiplier: hasTie ? 1.2 : 3.2,
        speedMultiplier: 1.06,
        hurry: false,
        reason: `passing cautiously through ${ctrl} block`,
      };
    }

    // 2. Street-hardened roles: hustlers actively work rough corners (not Downtown civic core);
    //    unhoused neighbors know worn blocks & shelter near bandos/parks, still avoid active shooting heat.
    if (person.kind === "hustler") {
      const tooHotFromShots = reading.localHeat >= 0.35;
      return {
        reading,
        hasTie,
        allowedForCasual: block.hood !== "downtown" && !tooHotFromShots,
        canPostUp: block.hood !== "downtown" && reading.roughness >= 0.30 && !tooHotFromShots,
        routeCostMultiplier: tooHotFromShots ? 6.0 : 1.0,
        speedMultiplier: tooHotFromShots ? 1.22 : 1.0,
        hurry: tooHotFromShots,
        reason: tooHotFromShots ? "clearing out after recent heat" : "working the block",
      };
    }

    if (person.kind === "unhoused") {
      const activeViolence = reading.localHeat >= 0.30;
      return {
        reading,
        hasTie: true,
        allowedForCasual: !activeViolence,
        canPostUp: !activeViolence,
        routeCostMultiplier: activeViolence ? 8.0 : 1.0,
        speedMultiplier: activeViolence ? 1.16 : 1.0,
        hurry: activeViolence,
        reason: activeViolence ? "moving away from trouble" : "staying on familiar ground",
      };
    }

    // 3. Ordinary unaffiliated civilian (`resident`, `elder`, `youth`, `worker`, `commuter`, `shopper`).
    // Residents/workers/visitors with a real tie know their block and act like it (unless live gunfire is right there).
    if (hasTie && reading.localHeat < 0.32) {
      return {
        reading,
        hasTie: true,
        allowedForCasual: true,
        canPostUp: false,
        routeCostMultiplier: 1.0,
        speedMultiplier: reading.isDangerous ? 1.06 : 1.0,
        hurry: false,
        reason: person.homeBlockId === block.id
          ? "lives on this block"
          : person.workBlockId === block.id
            ? "works on this block"
            : "visiting family on this block",
      };
    }

    // No tie: ordinary people read local danger and avoid hot blocks!
    const night = nightRoughnessFactor(hourOfDay);
    const cautionShift =
      person.kind === "elder" || person.kind === "shopper"
        ? -0.06
        : 0;
    const effectiveThreshold = Math.min(
      DANGER_AVOID_THRESHOLD,
      DANGER_AVOID_THRESHOLD + cautionShift + ((person.boldness ?? 0.5) - 0.5) * 0.04,
    );

    if (reading.danger >= effectiveThreshold || reading.localHeat >= 0.25) {
      const excess = Math.max(0, reading.danger - effectiveThreshold) + reading.localHeat;
      const hardBlock =
        (person.kind === "elder" || person.kind === "shopper") && (night >= 0.5 || reading.localHeat >= 0.25);
      return {
        reading,
        hasTie: false,
        allowedForCasual: false,
        canPostUp: false,
        routeCostMultiplier: hardBlock ? Infinity : 5.5 + excess * 18,
        speedMultiplier: 1.18 + Math.min(0.14, excess * 0.35),
        hurry: true,
        reason: reading.localHeat >= 0.25
          ? "detouring around recent trouble"
          : night >= 0.5
            ? `avoiding ${block.label} after dark`
            : `taking the calmer way around ${block.label}`,
      };
    }

    return {
      reading,
      hasTie: false,
      allowedForCasual: true,
      canPostUp: false,
      routeCostMultiplier: reading.danger >= 0.42 ? 1.35 : 1.0,
      speedMultiplier: 1.0,
      hurry: false,
      reason: "ordinary street passage",
    };
  }
}

export interface DisputePairCandidate {
  a: StreetPerson;
  b: StreetPerson;
  score: number;
  reason: string;
}

/**
 * Selects a reasoned pair of unnamed street walkers for a street dispute (ready for
 * `docs/handoff/gemini-police-and-crowd.md` once PR #283 merges and Vesper approves the hookup
 * in `src/sim/police.ts`).
 *
 * Hard rules:
 * - NEVER picks friends walking together (`withIds` mutual check), nor two members of one crew.
 * - NEVER picks `elder`, `youth`, `police`, or `named` characters.
 * - Prefers: (1) rival gang members on the same block, (2) two hustlers on the same rough corner,
 *   (3) rough-block / late-night friction between adult strangers.
 * - Returns `null` on quiet daytime blocks when no real tension exists (unless `allowFallback`
 *   is true for the open-city proof fixture).
 */
export function selectStreetDisputePair(
  walkers: readonly StreetPerson[],
  dangerField: BlockDangerField,
  hourOfDay: number,
  player: { x: number; z: number },
  options?: {
    maxPlayerDist?: number;
    minPairDist?: number;
    maxPairDist?: number;
    losCheck?: (ax: number, az: number, bx: number, bz: number) => boolean;
    /** When true (proof fixture), allows any non-friend adult pair even on a quiet daytime block. */
    allowProofFallback?: boolean;
  },
): DisputePairCandidate | null {
  const maxPlayerDist = options?.maxPlayerDist ?? 25;
  const minPairDist = options?.minPairDist ?? 0.45;
  const maxPairDist = options?.maxPairDist ?? 2.2;
  const night = nightRoughnessFactor(hourOfDay);

  const eligible = walkers.filter((w) => {
    if (w.characterId) return false;
    if (w.kind === "elder" || w.kind === "youth" || w.kind === "police" || w.kind === "named") return false;
    if (w.doing === "flee") return false;
    return Math.hypot(w.x - player.x, w.z - player.z) < maxPlayerDist;
  });

  let best: DisputePairCandidate | null = null;

  for (let i = 0; i < eligible.length; i++) {
    const a = eligible[i]!;
    for (let j = i + 1; j < eligible.length; j++) {
      const b = eligible[j]!;
      // NEVER let walking friends fight each other.
      if (a.withIds?.includes(b.id) || b.withIds?.includes(a.id)) continue;

      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d <= minPairDist || d >= maxPairDist) continue;
      if (options?.losCheck && !options.losCheck(a.x, a.z, b.x, b.z)) continue;

      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const reading = dangerField.evaluateAt(mx, mz, hourOfDay);
      const fa = factionOfStreetKind(a.kind);
      const fb = factionOfStreetKind(b.kind);

      // One crew doesn't fight itself.
      if (fa && fa === fb) continue;

      let score = 0;
      let reason = "";

      if (fa && fb && fa !== fb) {
        const stance = dangerField.getStance(fa, fb);
        if (stance === "active_warfare") {
          score = 100 + reading.danger * 25;
          reason = `rival war clash (${fa} vs ${fb}) on ${reading.block.label}`;
        } else if (stance === "escalating_hostility") {
          score = 84 + reading.danger * 20;
          reason = `rival crew clash (${fa} vs ${fb}) on ${reading.block.label}`;
        } else if (stance === "tense") {
          score = 55 + reading.danger * 20;
          reason = `tense crew confrontation (${fa} vs ${fb}) on ${reading.block.label}`;
        }
      } else if (a.kind === "hustler" && b.kind === "hustler") {
        score = 68 + reading.roughness * 25 + night * 12;
        reason = `two hustlers fighting over a corner on ${reading.block.label}`;
      } else if ((a.kind === "hustler" && fb) || (b.kind === "hustler" && fa)) {
        score = 50 + reading.danger * 25 + night * 14;
        reason = `corner dispute on ${reading.block.label}`;
      } else if (reading.danger >= 0.46 || (night >= 0.5 && reading.roughness >= 0.32)) {
        // Rough block or late-night friction between adult strangers (never quiet daytime civic blocks).
        const civilPenalty = isOrdinaryCivilianKind(a.kind) && isOrdinaryCivilianKind(b.kind) ? -14 : 0;
        const candidateScore = 24 + reading.danger * 32 + night * 16 + civilPenalty;
        if (candidateScore >= 26) {
          score = candidateScore;
          reason = night >= 0.5
            ? `late-night street argument on ${reading.block.label}`
            : `rough-block altercation on ${reading.block.label}`;
        }
      } else if (options?.allowProofFallback) {
        score = 10;
        reason = `street altercation on ${reading.block.label}`;
      }

      if (score <= 0) continue;
      // Slight preference for pairs closer to the player so the scene is visible.
      const playerDist = Math.hypot(mx - player.x, mz - player.z);
      score += Math.max(0, 8 - playerDist * 0.3);

      if (!best || score > best.score) {
        best = { a, b, score, reason };
      }
    }
  }

  return best;
}
