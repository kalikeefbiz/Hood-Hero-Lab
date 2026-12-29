// Unified deterministic simulation for unnamed street people (G6 Stages 1 & 2).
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
// Unnamed people NEVER enter Codex's `peopleHere` and are NOT persisted in campaign saves.
import { streetHeight } from "../strip/centralMap";
import { DISTRICT_FRAMES, inBounds, type GeoDistrictId } from "../strip/cityGeography";
import { districtAt } from "../strip/districts";
import { edgeBlocked, PASSERSBY_NAV_MAP } from "../strip/navMap";
import { SeededRng } from "./rng";
import {
  buildNavGraphIndex,
  createPersonalRouteModifier,
  findNavPath,
  type NavGraphIndex,
} from "./pathfinding";
import {
  FURNITURE_BODY_RADIUS,
  resolveFullCollision,
  shortestAngleDelta,
  stepPedestrianLocomotion,
  turnAngleToward,
} from "./locomotion";
import {
  DEFAULT_CITY_PLACE_INDEX,
  isPlaceOpen,
  type CityPlace,
  type CityPlaceIndex,
  type CityPlaceRole,
} from "./streetDoors";
import {
  DEFAULT_STREET_OBSTACLE_INDEX,
  touchesStreetObstacle,
  type StreetObstacleIndex,
} from "./streetObstacles";
import type { NavEdge, NavMap, NavNode } from "./types";
import type {
  StreetBody,
  StreetCrowdContext,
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
const MAX_INDOOR_TRACKED = 36;

/** Minimum straight-line trip distance (m) so walkers actually traverse blocks. */
const MIN_TRIP_DIST = 26;
const MAX_TRIP_DIST = 132;

type WalkerPhase = "walking" | "entering_door" | "indoors" | "exiting_door";

export interface IndoorWalkerInfo {
  id: string;
  kind: StreetPersonKind;
  look: number;
  placeId: string;
  placeLabel: string;
  remainingSec: number;
}

interface StreetWalker {
  id: string;
  kind: StreetPersonKind;
  look: number;
  walkSpeed: number;
  runSpeed: number;
  /** Personal lateral sidewalk preference in [-0.9, 0.9]. */
  preferredLaneNorm: number;
  currentLane: number;
  turnRate: number;
  /** 0..1 trait governing rare personal mid-block crossings. */
  boldness: number;
  /** Persistent life anchors for this person while in the active neighborhood (Stage 2). */
  homePlaceId: string | null;
  workPlaceId: string | null;
  phase: WalkerPhase;
  activePlace: CityPlace | null;
  doorPhaseSec: number;
  indoorSec: number;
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
  fleeSec: number;
  unseenSec: number;
  midBlockCooldownSec: number;
  /** Active personal mid-block crossing target (bypasses graph corner when chosen). */
  jaywalkTarget: { x: number; z: number; resumeNodeId: string; resumeIndex: number } | null;
  stallSec: number;
  /** Pre-allocated output snapshot reused every frame. */
  snapshot: StreetPerson;
}

const BODY_CELL = 16;
const bodyCellKey = (cx: number, cz: number) => cx * 4096 + cz;

/** Longest a walk between the doorway and the sidewalk may take: City Hall's steps are 6 m, a shop's sill half a metre. */
const doorTimeLimit = (p: CityPlace, walkSpeed: number) =>
  2.4 + Math.hypot(p.doorX - p.x, p.doorZ - p.z) / (walkSpeed * 0.6);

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
    // Dusk / evening wind-down (Downtown empties faster after office hours).
    const t = (h - 18) / 4;
    const end = hood === "downtown" ? 0.32 : 0.55;
    return 0.92 - t * (0.92 - end);
  }
  // Deep night (22:00..06:00): thin, purposeful night crowd.
  if (hood === "downtown") return 0.18;
  return 0.28;
}

function pickClockKind(rng: SeededRng, hourOfDay: number, hood: GeoDistrictId): StreetPersonKind {
  const h = ((hourOfDay % 24) + 24) % 24;
  const deepNight = h >= 22 || h < 5.5;
  const morningRush = h >= 5.5 && h < 9.5;
  const afternoon = h >= 14.5 && h < 19;

  if (hood === "downtown") {
    const pool: readonly StreetPersonKind[] = deepNight
      ? ["worker", "worker", "commuter", "resident", "resident"]
      : morningRush
        ? ["commuter", "commuter", "worker", "worker", "shopper", "resident"]
        : ["worker", "commuter", "shopper", "shopper", "resident", "resident"];
    return pool[rng.int(0, pool.length - 1)]!;
  }

  if (deepNight) {
    const pool: readonly StreetPersonKind[] = ["worker", "resident", "resident", "commuter", "youth"];
    return pool[rng.int(0, pool.length - 1)]!;
  }
  if (morningRush) {
    const pool: readonly StreetPersonKind[] = ["worker", "worker", "commuter", "resident", "shopper", "elder"];
    return pool[rng.int(0, pool.length - 1)]!;
  }
  if (afternoon) {
    const pool: readonly StreetPersonKind[] = ["resident", "resident", "youth", "youth", "shopper", "worker", "elder"];
    return pool[rng.int(0, pool.length - 1)]!;
  }
  const pool: readonly StreetPersonKind[] = ["resident", "resident", "shopper", "shopper", "worker", "elder", "youth"];
  return pool[rng.int(0, pool.length - 1)]!;
}

function preferredRolesForClock(hourOfDay: number, kind: StreetPersonKind): readonly CityPlaceRole[] {
  const h = ((hourOfDay % 24) + 24) % 24;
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
): string {
  const h = ((hourOfDay % 24) + 24) % 24;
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
  if (kind === "commuter") return "commuting through the neighborhood";
  if (kind === "worker") return h >= 17 ? "heading home from a shift" : "walking to a shift";
  if (kind === "elder") return "taking a neighborhood walk";
  return "passing through the block";
}

/**
 * Deterministic simulation engine for unnamed street pedestrians around the player.
 */
export class StreetCrowdSim {
  readonly navMap: NavMap;
  readonly navIndex: NavGraphIndex;
  readonly obstacleIndex: StreetObstacleIndex;
  readonly placeIndex: CityPlaceIndex;
  private readonly excludeDowntown: boolean;
  private readonly rng: SeededRng;
  private readonly walkers: StreetWalker[] = [];
  private readonly spawnNodes: NavNode[] = [];
  private readonly edgeLookup = new Map<string, NavEdge>();
  /** Sidewalk nodes indexed into 16 m buckets for fast nearby spawn / destination queries. */
  private readonly spawnGrid = new Map<number, NavNode[]>();
  /** Cross-street opposite sidewalk lookup for rare personal mid-block crossings. */
  private readonly ewLinesByZ = new Map<number, NavNode[]>();
  private nextWalkerSeq = 1;
  private spawnCooldownSec = 0;

  // Scratch structures reused across frames (zero GC churn on mobile Safari).
  private readonly bodyGrid = new Map<number, StreetBody[]>();
  private readonly nearbyScratch: StreetBody[] = [];
  private readonly allBodiesScratch: StreetBody[] = [];
  private readonly placeQueryScratch: CityPlace[] = [];
  private readonly snapshotOut: StreetPerson[] = [];

  constructor(options?: {
    navMap?: NavMap;
    seed?: number;
    obstacleIndex?: StreetObstacleIndex;
    placeIndex?: CityPlaceIndex;
    /** Stage 2 populates Downtown by default (pass true only for legacy Stage 1 comparison). */
    excludeDowntown?: boolean;
  }) {
    this.navMap = options?.navMap ?? PASSERSBY_NAV_MAP;
    this.navIndex = buildNavGraphIndex(this.navMap);
    this.obstacleIndex = options?.obstacleIndex ?? DEFAULT_STREET_OBSTACLE_INDEX;
    this.placeIndex = options?.placeIndex ?? DEFAULT_CITY_PLACE_INDEX;
    this.rng = new SeededRng(options?.seed ?? 20261226);

    this.excludeDowntown = options?.excludeDowntown ?? false;
    const downtown = DISTRICT_FRAMES.downtown.bounds;

    // Index edges for O(1) width & kind lookup.
    for (const e of this.navMap.edges) {
      this.edgeLookup.set(`${e.from}|${e.to}`, e);
      if (e.bidirectional !== false) {
        this.edgeLookup.set(`${e.to}|${e.from}`, e);
      }
    }

    // Build sidewalk node list across all built districts (exclude elevated stairs for spawns).
    for (const n of this.navMap.nodes) {
      if (n.kind !== "sidewalk") continue;
      if (n.id.startsWith("sw:nawf-stairs:")) continue;
      if (this.excludeDowntown && inBounds(downtown, n.x, n.z)) continue;
      const adj = this.navIndex.adjacency.get(n.id);
      if (!adj || adj.every((a) => a.edge.kind === "approach")) continue;
      this.spawnNodes.push(n);

      const k = bodyCellKey(Math.floor(n.x / BODY_CELL), Math.floor(n.z / BODY_CELL));
      let bucket = this.spawnGrid.get(k);
      if (!bucket) {
        bucket = [];
        this.spawnGrid.set(k, bucket);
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

  /** Advances the unnamed street crowd by `dt` seconds. */
  step(dt: number, ctx: StreetCrowdContext): readonly StreetPerson[] {
    const rawTarget = Math.max(0, Math.round(ctx.targetCount));
    const playerHood = districtAt(ctx.player.x, ctx.player.z).id;
    const clockScale = clockCrowdScale(ctx.hourOfDay, playerHood);
    // A share of what the phone can draw, so the hour and the hood show on a weak phone too.
    const target = rawTarget === 0 ? 0 : Math.min(rawTarget, Math.max(4, Math.round(rawTarget * clockScale)));
    const opening = dt === 0;
    const danger = ctx.danger ?? null;

    // 1. Rebuild spatial body grid (player + named NPCs/extras + current outdoor walkers).
    this.rebuildBodyGrid(ctx.player, ctx.extraBodies);

    // 2. Despawn / recycle walkers who are far behind off-camera or beyond GONE_DIST.
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i]!;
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
        const d = Math.hypot(w.x - ctx.player.x, w.z - ctx.player.z);
        if (d > farthest && !ctx.seen(w.x, w.z)) {
          farthest = d;
          dropIdx = i;
        }
      }
      if (dropIdx < 0) break;
      this.removeWalkerAt(dropIdx);
    }

    // 3. Spawn new walkers (solo or walking friend pairs) up to targetCount.
    this.spawnCooldownSec = Math.max(0, this.spawnCooldownSec - dt);
    let spawnedThisStep = 0;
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

    // 4. Advance every walker (outdoor locomotion + door entry/indoor dwell/same-door exit).
    if (dt > 0) {
      const clampedDt = Math.min(dt, 0.1);
      for (let i = 0; i < this.walkers.length; i++) {
        const w = this.walkers[i]!;
        const side = ctx.fight?.ids.indexOf(w.id) ?? -1;
        const opponent = side>=0 && ctx.fight ? this.findWalker(ctx.fight.ids[1-side]) : undefined;
        if (opponent && ctx.fight && Math.hypot(w.x-ctx.fight.x,w.z-ctx.fight.z)<1 && Math.hypot(w.x-opponent.x,w.z-opponent.z)<1.8) {
          w.speed=0;
          w.heading=Math.atan2(opponent.x-w.x,opponent.z-w.z);
          w.doing="post_up";
          this.syncSnapshot(w);
          w.snapshot.strike=side;
        } else {
          w.snapshot.strike=undefined;
          this.stepWalker(w, clampedDt, ctx.hourOfDay, danger);
        }
      }
    }

    return this.getStreetPeople();
  }

  private findWalker(id: string): StreetWalker | undefined {
    for (let i = 0; i < this.walkers.length; i++) {
      if (this.walkers[i]!.id === id) return this.walkers[i]!;
    }
    return undefined;
  }

  private removeWalkerAt(index: number): void {
    const w = this.walkers[index]!;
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

  private pickPersonalAnchors(origin: NavNode): {
    homePlaceId: string | null;
    workPlaceId: string | null;
  } {
    const nearby = this.placeIndex.queryRadius(origin.x, origin.z, 140, this.placeQueryScratch);
    const homes: CityPlace[] = [];
    const works: CityPlace[] = [];
    for (let i = 0; i < nearby.length; i++) {
      const p = nearby[i]!;
      if (!this.navIndex.nodeById.has(p.navNodeId)) continue;
      if (p.role === "home" && p.canEnter) homes.push(p);
      else if (p.role === "work" || p.role === "shop" || p.role === "service" || p.role === "food" || p.role === "civic") {
        works.push(p);
      }
    }
    const homePlaceId = homes.length > 0 ? homes[this.rng.int(0, homes.length - 1)]!.id : null;
    const workPlaceId = works.length > 0 ? works[this.rng.int(0, works.length - 1)]!.id : null;
    return { homePlaceId, workPlaceId };
  }

  private pickDestinationFor(
    origin: NavNode,
    hourOfDay: number,
    kind: StreetPersonKind,
    anchors?: { homePlaceId: string | null; workPlaceId: string | null; excludePlaceId?: string | null },
    biasToward?: { x: number; z: number },
  ): { dest: NavNode; destPlace: CityPlace | null; path: string[] } | null {
    const startComp = this.navIndex.componentByNodeId.get(origin.id);
    if (startComp === undefined) return null;

    const downtown = DISTRICT_FRAMES.downtown.bounds;
    const routeGuard = this.excludeDowntown
      ? (n: NavNode) => (inBounds(downtown, n.x, n.z) ? Infinity : 1)
      : undefined;

    // 1. Prefer a real open CityPlace (door/house/shop/workplace/spot) ~72% of the time so
    // people genuinely arrive at and enter real buildings instead of wandering sidewalks forever.
    if (this.rng.next() < 0.72) {
      const preferredRoles = preferredRolesForClock(hourOfDay, kind);
      const places = this.placeIndex.queryRadius(origin.x, origin.z, MAX_TRIP_DIST, this.placeQueryScratch);
      const validPlaces: CityPlace[] = [];
      for (let i = 0; i < places.length; i++) {
        const p = places[i]!;
        if (p.id === anchors?.excludePlaceId) continue;
        if (this.excludeDowntown && p.hood === "downtown") continue;
        if (!isPlaceOpen(p, hourOfDay)) continue;
        const node = this.navIndex.nodeById.get(p.navNodeId);
        if (!node || node.id === origin.id) continue;
        if (this.navIndex.componentByNodeId.get(node.id) !== startComp) continue;
        const d = Math.hypot(node.x - origin.x, node.z - origin.z);
        if (d < MIN_TRIP_DIST || d > MAX_TRIP_DIST) continue;
        validPlaces.push(p);
      }

      // If walker just finished an errand and has a reachable homePlace, strongly favor returning home.
      if (anchors?.homePlaceId && anchors.excludePlaceId && anchors.excludePlaceId !== anchors.homePlaceId) {
        const home = this.placeIndex.byId.get(anchors.homePlaceId);
        if (home) {
          const homeNode = this.navIndex.nodeById.get(home.navNodeId);
          if (homeNode && homeNode.id !== origin.id) {
            const hd = Math.hypot(homeNode.x - origin.x, homeNode.z - origin.z);
            if (hd >= 14 && hd <= MAX_TRIP_DIST + 40 && this.rng.next() < 0.55) {
              const tripSeed = this.rng.int(1, 0x7fffffff);
              const modifier = createPersonalRouteModifier(tripSeed, 0.30);
              const path = findNavPath(this.navIndex, origin.id, homeNode.id, undefined, routeGuard, modifier);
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
        const samples = Math.min(10, validPlaces.length);
        for (let s = 0; s < samples; s++) {
          const cand = validPlaces[this.rng.int(0, validPlaces.length - 1)]!;
          let score = this.rng.range(0, 12);
          if (preferredRoles.includes(cand.role)) score += 10;
          if (cand.id === anchors?.homePlaceId || cand.id === anchors?.workPlaceId) score += 6;
          if (cand.canEnter) score += 3;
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
          const path = findNavPath(this.navIndex, origin.id, destNode.id, undefined, routeGuard, modifier);
          if (path && path.length >= 2) {
            return { dest: destNode, destPlace: bestPlace, path };
          }
        }
      }
    }

    // 2. Through-trip fallback (passing through between streets/districts, or areas without local doors yet).
    const cellSpan = Math.ceil(MAX_TRIP_DIST / BODY_CELL);
    const ocx = Math.floor(origin.x / BODY_CELL);
    const ocz = Math.floor(origin.z / BODY_CELL);
    const pool: NavNode[] = [];
    for (let dx = -cellSpan; dx <= cellSpan; dx++) {
      for (let dz = -cellSpan; dz <= cellSpan; dz++) {
        const list = this.spawnGrid.get(bodyCellKey(ocx + dx, ocz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const n = list[i]!;
          if (n.id === origin.id) continue;
          if (this.navIndex.componentByNodeId.get(n.id) !== startComp) continue;
          const d = Math.hypot(n.x - origin.x, n.z - origin.z);
          if (d >= MIN_TRIP_DIST && d <= MAX_TRIP_DIST) {
            pool.push(n);
          }
        }
      }
    }
    if (pool.length === 0) return null;

    let bestDest: NavNode | null = null;
    let bestScore = -Infinity;
    const samples = Math.min(8, pool.length);
    for (let s = 0; s < samples; s++) {
      const cand = pool[this.rng.int(0, pool.length - 1)]!;
      let score = this.rng.range(0, 14);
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
    const path = findNavPath(this.navIndex, origin.id, bestDest.id, undefined, routeGuard, modifier);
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
        boldness = this.rng.range(0.05, 0.35);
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
        boldness = this.rng.range(0.15, 0.55);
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
  ): number {
    const hood = districtAt(origin.x, origin.z).id;
    const primaryKind = dispute ? "worker" : pickClockKind(this.rng, hourOfDay, hood);
    const anchors = this.pickPersonalAnchors(origin);
    const trip = this.pickDestinationFor(origin, hourOfDay, primaryKind, anchors, player);
    if (!trip) return 0;

    const nextNode = this.navIndex.nodeById.get(trip.path[1]!)!;
    const segDx = nextNode.x - origin.x;
    const segDz = nextNode.z - origin.z;
    const segLen = Math.hypot(segDx, segDz) || 1;
    const rightX = -segDz / segLen;
    const rightZ = segDx / segLen;
    const heading = Math.atan2(segDx, segDz);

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
      const laneOffset = laneNorm * 0.75;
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
      const originPlace = this.placeIndex.byNavNodeId.get(origin.id) ?? null;
      const reason = tripReason(trip.destPlace, originPlace, hourOfDay, kind, asPair);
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
        },
      };

      return {
        id,
        kind,
        look,
        walkSpeed,
        runSpeed: params.runSpeed,
        preferredLaneNorm: laneNorm,
        currentLane: laneOffset,
        turnRate: 0,
        boldness: params.boldness,
        homePlaceId: anchors.homePlaceId,
        workPlaceId: anchors.workPlaceId,
        phase: "walking",
        activePlace: trip.destPlace,
        doorPhaseSec: 0,
        indoorSec: 0,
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
        fleeSec: 0,
        unseenSec: 0,
        midBlockCooldownSec: 6,
        jaywalkTarget: null,
        stallSec: 0,
        snapshot,
      };
    };

    if (asPair) {
      const kindB = dispute ? "worker" : pickClockKind(this.rng, hourOfDay, hood);
      const sharedWalk = this.rng.range(1.14, 1.36);
      const a = makeOne(primaryKind, dispute ? -0.74 : -0.42, sharedWalk, -1);
      const b = makeOne(kindB, dispute ? 0.74 : 0.42, sharedWalk, 1);
      a.partnerId = b.id;
      b.partnerId = a.id;
      a.snapshot.withIds = [b.id];
      b.snapshot.withIds = [a.id];
      this.walkers.push(a, b);
      return 2;
    }

    const laneNorm = this.rng.range(-0.88, 0.88);
    const w = makeOne(primaryKind, laneNorm);
    this.walkers.push(w);
    return 1;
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

  private planFleeRoute(w: StreetWalker, danger: { x: number; z: number }): void {
    const currentId = w.path[Math.min(w.pathIndex, w.path.length - 1)] ?? w.originNodeId;
    const startNode = this.navIndex.nodeById.get(currentId);
    if (!startNode) return;
    const startComp = this.navIndex.componentByNodeId.get(startNode.id);
    if (startComp === undefined) return;

    const awayX = w.x - danger.x;
    const awayZ = w.z - danger.z;
    const awayLen = Math.hypot(awayX, awayZ) || 1;
    const goalX = w.x + (awayX / awayLen) * 58;
    const goalZ = w.z + (awayZ / awayLen) * 58;

    let best: NavNode | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.spawnNodes.length; i++) {
      const n = this.spawnNodes[i]!;
      if (this.navIndex.componentByNodeId.get(n.id) !== startComp) continue;
      if (Math.hypot(n.x - danger.x, n.z - danger.z) < SCARED_RADIUS + 15) continue;
      const d = Math.hypot(n.x - goalX, n.z - goalZ);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    if (!best) return;
    const downtown = DISTRICT_FRAMES.downtown.bounds;
    const routeGuard = this.excludeDowntown
      ? (n: NavNode) => (inBounds(downtown, n.x, n.z) ? Infinity : 1)
      : undefined;
    const path = findNavPath(this.navIndex, startNode.id, best.id, undefined, routeGuard);
    if (path && path.length >= 2) {
      w.path = path;
      w.pathIndex = 1;
      w.jaywalkTarget = null;
      w.activePlace = null;
      w.destinationNodeId = best.id;
      w.destinationLabel = nodeLabel(best, this.placeIndex);
      w.reason = "fleeing street violence";
    }
  }

  private assignNextTrip(w: StreetWalker, hourOfDay: number, fromPlace: CityPlace | null = null): void {
    const curId = fromPlace?.navNodeId ?? w.path[Math.min(w.path.length - 1, w.pathIndex)] ?? w.destinationNodeId;
    const curNode = this.navIndex.nodeById.get(curId);
    if (!curNode) return;
    const trip = this.pickDestinationFor(curNode, hourOfDay, w.kind, {
      homePlaceId: w.homePlaceId,
      workPlaceId: w.workPlaceId,
      excludePlaceId: fromPlace?.id ?? null,
    });
    if (!trip) return;
    w.originNodeId = curNode.id;
    w.originLabel = fromPlace ? fromPlace.label : nodeLabel(curNode, this.placeIndex);
    w.destinationNodeId = trip.dest.id;
    w.destinationLabel = trip.destPlace ? trip.destPlace.label : nodeLabel(trip.dest, this.placeIndex);
    w.activePlace = trip.destPlace;
    w.reason = tripReason(trip.destPlace, fromPlace, hourOfDay, w.kind, Boolean(w.partnerId));
    w.path = trip.path;
    w.pathIndex = 1;
    w.tripSeq++;
    w.jaywalkTarget = null;
    if (w.partnerId) {
      const p = this.findWalker(w.partnerId);
      if (p && p.phase !== "indoors" && Math.hypot(p.x - w.x, p.z - w.z) < 6) {
        p.originNodeId = w.originNodeId;
        p.originLabel = w.originLabel;
        p.destinationNodeId = w.destinationNodeId;
        p.destinationLabel = w.destinationLabel;
        p.activePlace = w.activePlace;
        p.reason = w.reason;
        p.path = [...trip.path];
        p.pathIndex = 1;
        p.pauseSec = w.pauseSec;
        p.jaywalkTarget = null;
      }
    }
  }

  private stepWalker(
    w: StreetWalker,
    dt: number,
    hourOfDay: number,
    danger: { x: number; z: number } | null,
  ): void {
    w.prevX = w.x;
    w.prevZ = w.z;
    w.midBlockCooldownSec = Math.max(0, w.midBlockCooldownSec - dt);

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
    if (danger && Math.hypot(danger.x - w.x, danger.z - w.z) < SCARED_RADIUS) {
      const wasFleeing = w.fleeSec > 0;
      w.fleeSec = FLEE_DURATION_SEC;
      w.pauseSec = 0;
      if (w.phase === "entering_door" || w.phase === "exiting_door") {
        w.phase = "walking";
      }
      if (!wasFleeing) {
        this.planFleeRoute(w, danger);
      }
    }
    w.fleeSec = Math.max(0, w.fleeSec - dt);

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
        // Step inside! Stay tracked in this exact building with the same id & look.
        w.phase = "indoors";
        w.speed = 0;
        w.doing = "wait";
        w.indoorSec =
          place.role === "home" || place.role === "work"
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
        w.phase = "walking";
        w.activePlace = null;
        this.assignNextTrip(w, hourOfDay, exitedPlace);
      }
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

    if (w.pathIndex >= w.path.length) {
      // Arrived at trip destination! If it's a real enterable building door, walk in through the door.
      if (w.fleeSec <= 0 && w.activePlace?.canEnter && !w.partnerId) {
        w.phase = "entering_door";
        w.doorPhaseSec = 0;
        this.syncSnapshot(w);
        return;
      }
      const arrivedPlace = w.activePlace;
      w.pauseSec =
        w.fleeSec > 0
          ? 0
          : arrivedPlace?.role === "hangout" || arrivedPlace?.role === "transit"
            ? this.rng.range(6.0, 14.0)
            : this.rng.range(2.0, 6.0);
      this.assignNextTrip(w, hourOfDay, arrivedPlace);
      w.speed = 0;
      w.doing = "wait";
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
      edge?.kind === "approach" ||
      toNode.kind === "door" ||
      toNode.kind === "porch" ||
      toNode.kind === "spot" ||
      fromNode.kind === "door" ||
      fromNode.kind === "porch" ||
      fromNode.kind === "spot";
    const isCrosswalk =
      edge?.kind === "crosswalk" || fromNode.kind === "crosswalk" || toNode.kind === "crosswalk";
    const fleeing = w.fleeSec > 0;
    const desiredSpeed = fleeing
      ? w.runSpeed
      : isCrosswalk
        ? w.walkSpeed * 1.08
        : w.walkSpeed;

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
        fromX: fromNode.x,
        fromZ: fromNode.z,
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
    w.doing = fleeing ? "flee" : res.speed > 0.12 ? "walk" : "wait";

    if (res.reachedWaypoint) {
      w.pathIndex++;
      if (!fleeing && !isCrosswalk && !isApproach && !w.partnerId && this.rng.next() < 0.015) {
        w.pauseSec = this.rng.range(1.8, 4.5);
      } else if (w.pathIndex < w.path.length) {
        const nextFrom = this.navIndex.nodeById.get(w.path[w.pathIndex - 1]!);
        const nextTo = this.navIndex.nodeById.get(w.path[w.pathIndex]!);
        if (nextFrom && nextTo) {
          this.maybeStartPersonalMidBlockCut(w, nextFrom, nextTo, hourOfDay);
        }
      }
      w.stallSec = 0;
    } else if (moved < 0.015 * dt * 20) {
      w.stallSec += dt;
      if (w.stallSec > 1.8) {
        w.stallSec = 0;
        this.assignNextTrip(w, hourOfDay);
      }
    } else {
      w.stallSec = 0;
    }

    this.syncSnapshot(w);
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
    }
  }
}
