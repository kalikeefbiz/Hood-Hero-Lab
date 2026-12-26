// Unified deterministic simulation for unnamed street people (G6 Stage 1).
//
// Replaces crowd.ts's random corner-flipping walk with real origin->destination trips,
// corridor-diverse A* routing, full sidewalk width usage, smooth passing & overtaking,
// side-by-side walking friend pairs, rare personal mid-block cuts, and zero-collision
// avoidance of walls, fences, poles, trees, palms, hydrants, and bins (including while fleeing).
//
// Unnamed people NEVER enter Codex's `peopleHere` and are NOT persisted in campaign saves.
import { DISTRICT_FRAMES, inBounds } from "../strip/cityGeography";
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
  stepPedestrianLocomotion,
} from "./locomotion";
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

/** Minimum straight-line trip distance (m) so walkers actually traverse blocks. */
const MIN_TRIP_DIST = 34;
const MAX_TRIP_DIST = 128;

const STAGE1_KINDS: readonly StreetPersonKind[] = [
  "resident",
  "resident",
  "resident",
  "shopper",
  "worker",
  "youth",
  "elder",
];

const REASON_BY_KIND: Record<string, readonly string[]> = {
  resident: ["walking home", "heading up the block", "running a neighborhood errand"],
  shopper: ["heading to the corner store", "walking back with groceries", "checking shops on the strip"],
  worker: ["walking to a shift", "heading home from work", "grabbing lunch down the block"],
  youth: ["meeting friends down the street", "cutting through the neighborhood", "heading to the court"],
  elder: ["taking an afternoon walk", "heading to a neighbor's porch", "walking to the market"],
};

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

function nodeLabel(n: NavNode): string {
  if (n.street) return n.street;
  if (n.locationId) return n.locationId;
  return "sidewalk";
}

/**
 * Deterministic simulation engine for unnamed street pedestrians around the player.
 */
export class StreetCrowdSim {
  readonly navMap: NavMap;
  readonly navIndex: NavGraphIndex;
  readonly obstacleIndex: StreetObstacleIndex;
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
  private readonly snapshotOut: StreetPerson[] = [];

  constructor(options?: {
    navMap?: NavMap;
    seed?: number;
    obstacleIndex?: StreetObstacleIndex;
    /** Stage 1 excludes Downtown (reserved until Stage 2 populates it). */
    excludeDowntown?: boolean;
  }) {
    this.navMap = options?.navMap ?? PASSERSBY_NAV_MAP;
    this.navIndex = buildNavGraphIndex(this.navMap);
    this.obstacleIndex = options?.obstacleIndex ?? DEFAULT_STREET_OBSTACLE_INDEX;
    this.rng = new SeededRng(options?.seed ?? 20261226);

    const excludeDowntown = options?.excludeDowntown ?? true;
    const downtown = DISTRICT_FRAMES.downtown.bounds;

    // Index edges for O(1) width & kind lookup.
    for (const e of this.navMap.edges) {
      this.edgeLookup.set(`${e.from}|${e.to}`, e);
      if (e.bidirectional !== false) {
        this.edgeLookup.set(`${e.to}|${e.from}`, e);
      }
    }

    // Build sidewalk node list (no doors/porches/approaches; exclude Downtown in Stage 1).
    for (const n of this.navMap.nodes) {
      if (n.kind !== "sidewalk") continue;
      if (excludeDowntown && inBounds(downtown, n.x, n.z)) continue;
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

      // Group sidewalk nodes by rounded Z so we can detect opposite sidewalks across a 9.4 m road.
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

  get count(): number {
    return this.walkers.length;
  }

  /** Returns the live zero-allocation list of unnamed StreetPerson snapshots. */
  getStreetPeople(): readonly StreetPerson[] {
    this.snapshotOut.length = 0;
    for (let i = 0; i < this.walkers.length; i++) {
      this.snapshotOut.push(this.walkers[i]!.snapshot);
    }
    return this.snapshotOut;
  }

  /** Advances the unnamed street crowd by `dt` seconds. */
  step(dt: number, ctx: StreetCrowdContext): readonly StreetPerson[] {
    const target = Math.max(0, Math.round(ctx.targetCount));
    const opening = dt === 0;
    const danger = ctx.danger ?? null;

    // 1. Rebuild spatial body grid (player + named NPCs/extras + current walkers).
    this.rebuildBodyGrid(ctx.player, ctx.extraBodies);

    // 2. Despawn / recycle walkers who are far behind off-camera or beyond GONE_DIST.
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i]!;
      const d = Math.hypot(w.x - ctx.player.x, w.z - ctx.player.z);
      w.unseenSec = ctx.seen(w.x, w.z) ? 0 : w.unseenSec + dt;
      if (d < LEFT_BEHIND || (d < GONE_DIST && w.unseenSec < UNSEEN_DESPAWN_SEC)) {
        continue;
      }
      // Keep walking pairs together when checking recycle: wait until partner is also eligible or far.
      if (w.partnerId && d < GONE_DIST) {
        const partner = this.findWalker(w.partnerId);
        if (partner && ctx.seen(partner.x, partner.z)) continue;
      }
      this.removeWalkerAt(i);
    }

    // If target dropped below active count, let people go farthest first, and only where the player can't watch them
    // vanish. Anyone in view stays until they walk out of it, so the count can run over for a while.
    while (this.walkers.length > target) {
      let dropIdx = -1;
      let farthest = UNWATCHED_DIST;
      for (let i = 0; i < this.walkers.length; i++) {
        const w = this.walkers[i]!;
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
      this.walkers.length < target &&
      spawnedThisStep < maxSpawnsPerFrame &&
      (opening || this.spawnCooldownSec <= 0)
    ) {
      const origin = this.pickEntranceNode(ctx.player, ctx.seen, opening);
      if (!origin) break;
      const makePair =
        this.walkers.length + 2 <= target && this.rng.next() < 0.24;
      const created = this.spawnWalkerOrPair(origin, ctx.player, makePair);
      if (created === 0) break;
      spawnedThisStep += created;
      this.spawnCooldownSec = 0.22;
      if (!opening) break;
    }

    if (spawnedThisStep > 0) {
      this.rebuildBodyGrid(ctx.player, ctx.extraBodies);
    }

    // 4. Advance every walker with unified human locomotion & collision avoidance.
    if (dt > 0) {
      const clampedDt = Math.min(dt, 0.1);
      for (let i = 0; i < this.walkers.length; i++) {
        this.stepWalker(this.walkers[i]!, clampedDt, ctx.hourOfDay, danger);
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
    // Collect candidate nodes from nearby 16 m grid cells within FARTHEST_SPAWN.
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

    // Mostly far ahead on camera (80%), where an empty street shows, and the rest from beside and behind, so
    // streets receive natural two-way traffic instead of funneling only from ahead of the camera.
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

  private pickDestinationFor(
    origin: NavNode,
    biasToward?: { x: number; z: number },
  ): { dest: NavNode; path: string[] } | null {
    const startComp = this.navIndex.componentByNodeId.get(origin.id);
    if (startComp === undefined) return null;

    const searchRadius = MAX_TRIP_DIST;
    const cellSpan = Math.ceil(searchRadius / BODY_CELL);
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

    // Sample up to 6 candidates; when spawning near the player, favor trips crossing through
    // the player's general neighborhood so streets don't empty outward.
    let bestDest: NavNode | null = null;
    let bestScore = -Infinity;
    const samples = Math.min(8, pool.length);
    for (let s = 0; s < samples; s++) {
      const cand = pool[this.rng.int(0, pool.length - 1)]!;
      let score = this.rng.range(0, 14);
      if (biasToward) {
        // Gently prefer destinations on the far side of the player from origin (passing through)
        // without funneling every walker through a single pinch corridor.
        const vx = cand.x - origin.x;
        const vz = cand.z - origin.z;
        const px = biasToward.x - origin.x;
        const pz = biasToward.z - origin.z;
        const vLen = Math.hypot(vx, vz) || 1;
        const pLen = Math.hypot(px, pz) || 1;
        const align = (vx * px + vz * pz) / (vLen * pLen);
        score += align * 7;
      }
      if (score > bestScore) {
        bestScore = score;
        bestDest = cand;
      }
    }
    if (!bestDest) return null;

    const tripSeed = this.rng.int(1, 0x7fffffff);
    const modifier = createPersonalRouteModifier(tripSeed, 0.30);
    const downtown = DISTRICT_FRAMES.downtown.bounds;
    const path = findNavPath(
      this.navIndex,
      origin.id,
      bestDest.id,
      undefined,
      (n) => (inBounds(downtown, n.x, n.z) ? Infinity : 1),
      modifier,
    );
    if (!path || path.length < 2) return null;
    return { dest: bestDest, path };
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
        baseWalk = this.rng.range(1.26, 1.48);
        boldness = this.rng.range(0.25, 0.72);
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
    // Stratify lateral sidewalk preference across the full width [-0.88, +0.88].
    const preferredLaneNorm = this.rng.range(-0.88, 0.88);
    return {
      walkSpeed: baseWalk,
      runSpeed: Math.max(2.7, baseWalk * 2.15),
      boldness,
      preferredLaneNorm,
    };
  }

  private spawnWalkerOrPair(
    origin: NavNode,
    player: { x: number; z: number },
    asPair: boolean,
  ): number {
    const trip = this.pickDestinationFor(origin, player);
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
      const reasons = REASON_BY_KIND[kind] ?? REASON_BY_KIND.resident!;
      const reason = asPair
        ? "walking with a friend"
        : reasons[this.rng.int(0, reasons.length - 1)]!;
      const originLabel = nodeLabel(origin);
      const destinationLabel = nodeLabel(trip.dest);

      const snapshot: StreetPerson = {
        id,
        kind,
        look,
        x: resolved.x,
        z: resolved.z,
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
      const kindA = STAGE1_KINDS[this.rng.int(0, STAGE1_KINDS.length - 1)]!;
      const kindB = STAGE1_KINDS[this.rng.int(0, STAGE1_KINDS.length - 1)]!;
      const sharedWalk = this.rng.range(1.14, 1.36);
      const a = makeOne(kindA, -0.42, sharedWalk, -1);
      const b = makeOne(kindB, 0.42, sharedWalk, 1);
      a.partnerId = b.id;
      b.partnerId = a.id;
      a.snapshot.withIds = [b.id];
      b.snapshot.withIds = [a.id];
      this.walkers.push(a, b);
      return 2;
    }

    const kind = STAGE1_KINDS[this.rng.int(0, STAGE1_KINDS.length - 1)]!;
    const laneNorm = this.rng.range(-0.88, 0.88);
    const w = makeOne(kind, laneNorm);
    this.walkers.push(w);
    return 1;
  }

  /**
   * Rare, personal mid-block crossing check: only for bold/hurried individuals (or late at night)
   * when cutting straight across an empty stretch saves a meaningful corner detour (> 24 m)
   * to the opposite sidewalk already on their planned trip. Never uses fixed global hotspots.
   */
  private maybeStartPersonalMidBlockCut(
    w: StreetWalker,
    fromNode: NavNode,
    toNode: NavNode,
    hourOfDay: number,
  ): void {
    if (w.jaywalkTarget || w.fleeSec > 0 || w.partnerId || w.midBlockCooldownSec > 0) return;
    if (fromNode.kind !== "sidewalk" || toNode.kind !== "sidewalk") return;
    // Only on horizontal (east-west) sidewalk stretches.
    if (Math.abs(toNode.z - fromNode.z) > 0.25) return;

    const lateNight = hourOfDay >= 21 || hourOfDay < 5;
    const minBold = lateNight ? 0.68 : 0.84;
    if (w.boldness < minBold) return;

    // Must not be near an intersection crosswalk (either current or next node).
    const fromAdj = this.navIndex.adjacency.get(fromNode.id);
    if (fromAdj?.some((a) => a.edge.kind === "crosswalk")) return;
    const toAdj = this.navIndex.adjacency.get(toNode.id);
    if (toAdj?.some((a) => a.edge.kind === "crosswalk")) return;

    // Look ahead on the planned path for a sidewalk node on the opposite side of this same road
    // (10.5..14.0 m across Z). A bold individual may occasionally cut straight across here
    // instead of walking all the way to the corner first — always at a personal spot along
    // their own stretch, never a shared crowd hotspot.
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
        // Very rare personal choice (~1.8% daytime, ~3.5% late night for bold individuals).
        if (this.rng.next() > (lateNight ? 0.035 : 0.018)) return;

        // Personal crossing X along their own stretch (away from corners).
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
    // Find nearest node to current position, then pick a sidewalk node 45-75 m away from danger.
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
    const path = findNavPath(
      this.navIndex,
      startNode.id,
      best.id,
      undefined,
      (n) => (inBounds(downtown, n.x, n.z) ? Infinity : 1),
    );
    if (path && path.length >= 2) {
      w.path = path;
      w.pathIndex = 1;
      w.jaywalkTarget = null;
      w.destinationNodeId = best.id;
      w.destinationLabel = nodeLabel(best);
      w.reason = "fleeing street violence";
    }
  }

  private assignNextTrip(w: StreetWalker): void {
    const curId = w.path[Math.min(w.path.length - 1, w.pathIndex)] ?? w.destinationNodeId;
    const curNode = this.navIndex.nodeById.get(curId);
    if (!curNode) return;
    const trip = this.pickDestinationFor(curNode);
    if (!trip) return;
    w.originNodeId = curNode.id;
    w.originLabel = nodeLabel(curNode);
    w.destinationNodeId = trip.dest.id;
    w.destinationLabel = nodeLabel(trip.dest);
    w.path = trip.path;
    w.pathIndex = 1;
    w.tripSeq++;
    w.jaywalkTarget = null;
    // Sync companion onto the same next leg if still walking together.
    if (w.partnerId) {
      const p = this.findWalker(w.partnerId);
      if (p && Math.hypot(p.x - w.x, p.z - w.z) < 6) {
        p.originNodeId = w.originNodeId;
        p.originLabel = w.originLabel;
        p.destinationNodeId = w.destinationNodeId;
        p.destinationLabel = w.destinationLabel;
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

    // React to active gunfire / combat nearby.
    if (danger && Math.hypot(danger.x - w.x, danger.z - w.z) < SCARED_RADIUS) {
      const wasFleeing = w.fleeSec > 0;
      w.fleeSec = FLEE_DURATION_SEC;
      w.pauseSec = 0;
      if (!wasFleeing) {
        this.planFleeRoute(w, danger);
      }
    }
    w.fleeSec = Math.max(0, w.fleeSec - dt);

    // Brief natural pause at a corner or destination (not a collision freeze).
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
      // Arrived at trip destination: pause briefly, then pick a fresh real destination.
      w.pauseSec = w.fleeSec > 0 ? 0 : this.rng.range(2.0, 6.5);
      this.assignNextTrip(w);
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
        preferredLaneNorm: w.preferredLaneNorm,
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
      // Small chance of a brief natural glance/pause at a non-crosswalk node.
      if (!fleeing && !isCrosswalk && !w.partnerId && this.rng.next() < 0.015) {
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
        this.assignNextTrip(w);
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
