// Smart-object place advertisements, capacity/queue tracking, Hero NPC business affinity,
// and Nawf Ave Station transit metadata for G6 Stage 4 ("They use the city").
//
// Design: Every place in `CityPlaceIndex` (plus walkable benches from `NORTH_BENCHES`)
// automatically advertises what needs it satisfies, its open hours, capacity, service
// duration, observable `doing` activity, and post-exit carry/eat behavior. New places
// added to cityMap / northDoors / southDoors work automatically without new NPC code.
//
// Determinism: Zero Math.random() or Date.now().
import { WALLS } from "../strip/cityMap";
import type { GeoDistrictId } from "../strip/cityGeography";
import { NORTH_BENCHES } from "../strip/northDoors";
import { localWalls } from "../strip/wallIndex";
import {
  DEFAULT_CITY_PLACE_INDEX,
  isPlaceOpen,
  type CityPlace,
  type CityPlaceIndex,
} from "./streetDoors";
import {
  DEFAULT_STREET_OBSTACLE_INDEX,
  touchesStreetObstacle,
  type StreetObstacleIndex,
} from "./streetObstacles";
import type { StreetPersonActivity, StreetPersonKind } from "./streetTypes";

export type CityNeed =
  | "groceries"
  | "food"
  | "shop"
  | "laundry"
  | "haircut"
  | "beauty"
  | "auto_repair"
  | "pawn"
  | "work"
  | "church"
  | "court"
  | "park"
  | "sit"
  | "hangout"
  | "nightlife"
  | "train"
  | "bus"
  | "home";

export const NAWF_STATION_FOOT_NODE = "ndoor:nawf-1-3-door-0";
export const NAWF_STATION_PLATFORM_NODE = "nspot:nawf-1-3-spot-0";
export const NAWF_STATION_PLATFORM_PLACE_ID = "nspot:nawf-1-3-spot-0";
export const NAWF_STATION_COORDS = { x: 89.3, z: -308.98 } as const;
export const NAWF_STATION_FOOT_COORDS = { x: 66.5, z: -308.98 } as const;

export interface HeroBusinessMeta {
  placeId: string;
  ownerId: string;
  label: string;
  needs: readonly CityNeed[];
  capacity: number;
  openHour: number;
  closeHour: number;
  serviceMinSec: number;
  serviceMaxSec: number;
  postExitCarry?: "carry" | "eat";
}

/**
 * Canonical Hero NPC businesses in The Reservoir (docs/handoff/gemini-living-stixx.md Stage 4).
 * Shop owners stay visible at work (`shouldNpcBeIndoors` never hides `work_shift`);
 * customers enter, browse, or wait their turn outside when busy.
 */
export const HERO_BUSINESSES: Readonly<Record<string, HeroBusinessMeta>> = {
  "door:reservoir.lil-jays": {
    placeId: "door:reservoir.lil-jays",
    ownerId: "mr-lewis",
    label: "Lil Jay's Market",
    needs: ["groceries", "food", "shop"],
    capacity: 5,
    openHour: 7,
    closeHour: 22,
    serviceMinSec: 16,
    serviceMaxSec: 34,
    postExitCarry: "carry",
  },
  "door:res-store-barber": {
    placeId: "door:res-store-barber",
    ownerId: "unc-ray",
    label: "Reservoir Barber Shop",
    needs: ["haircut", "hangout"],
    capacity: 4,
    openHour: 8,
    closeHour: 20,
    serviceMinSec: 32,
    serviceMaxSec: 65,
  },
  "door:res-store-beauty-supply": {
    placeId: "door:res-store-beauty-supply",
    ownerId: "ms-tonya",
    label: "Reservoir Beauty Supply",
    needs: ["beauty", "shop"],
    capacity: 4,
    openHour: 8,
    closeHour: 20,
    serviceMinSec: 22,
    serviceMaxSec: 46,
    postExitCarry: "carry",
  },
  "door:res-store-auto": {
    placeId: "door:res-store-auto",
    ownerId: "reggie-auto",
    label: "No Refund Auto & Tires",
    needs: ["auto_repair", "work"],
    capacity: 3,
    openHour: 7,
    closeHour: 19,
    serviceMinSec: 28,
    serviceMaxSec: 55,
  },
  "door:reservoir.pawn": {
    placeId: "door:reservoir.pawn",
    ownerId: "nell-price",
    label: "Reservoir Pawn & Resale",
    needs: ["pawn", "shop"],
    capacity: 3,
    openHour: 9,
    closeHour: 19,
    serviceMinSec: 18,
    serviceMaxSec: 38,
    postExitCarry: "carry",
  },
};

export interface SmartObjectOffer {
  place: CityPlace;
  needs: readonly CityNeed[];
  capacity: number;
  serviceMinSec: number;
  serviceMaxSec: number;
  /** Observable activity when using this place outdoors (or waiting outside). */
  outdoorActivity: StreetPersonActivity;
  /** Brief visible carry/eat behavior right after exiting a food/grocery/laundry/shop door. */
  postExitCarry?: "carry" | "eat";
  /** Hero NPC owner id, if this is a canonical owner-operated business. */
  ownerId?: string;
  isHeroBusiness: boolean;
  /** True for Nawf Ave Station elevated platform (`y = 6.84 m`). */
  isTrainPlatform: boolean;
  /** Optional seated bench pose (strictly outside WALLS with >= 0.24 m clearance). */
  benchSeat?: { x: number; z: number; facing: number };
}

export interface PlaceVisitStats {
  placeId: string;
  label: string;
  occupants: number;
  waiting: number;
  visitsToday: number;
}

export type OwnerAffinityResolver = (actorId: string, ownerId: string) => number | undefined;
export type OwnerWorkingResolver = (ownerId: string) => boolean;

/** Derives smart-object metadata automatically from any `CityPlace` (so new places need no NPC code). */
export function classifySmartOffer(place: CityPlace): SmartObjectOffer {
  const hero = HERO_BUSINESSES[place.id];
  if (hero) {
    return {
      place: {
        ...place,
        openHour: hero.openHour,
        closeHour: hero.closeHour,
      },
      needs: hero.needs,
      capacity: hero.capacity,
      serviceMinSec: hero.serviceMinSec,
      serviceMaxSec: hero.serviceMaxSec,
      outdoorActivity: "browse",
      postExitCarry: hero.postExitCarry,
      ownerId: hero.ownerId,
      isHeroBusiness: true,
      isTrainPlatform: false,
    };
  }

  const lower = `${place.id} ${place.label}`.toLowerCase();

  if (place.id.startsWith("station:")) {
    return {
      place,
      needs: ["train"],
      capacity: 40,
      serviceMinSec: 1,
      serviceMaxSec: 2,
      outdoorActivity: "wait",
      isHeroBusiness: false,
      isTrainPlatform: false,
    };
  }

  if (place.id === NAWF_STATION_PLATFORM_PLACE_ID || lower.includes("station platform")) {
    return {
      place,
      needs: ["train"],
      capacity: 10,
      serviceMinSec: 3,
      serviceMaxSec: 6,
      outdoorActivity: "board",
      isHeroBusiness: false,
      isTrainPlatform: true,
    };
  }

  if (lower.includes("bus shelter")) {
    return {
      place,
      needs: ["bus", "sit"],
      capacity: 4,
      serviceMinSec: 12,
      serviceMaxSec: 26,
      outdoorActivity: "wait",
      isHeroBusiness: false,
      isTrainPlatform: false,
    };
  }

  if (lower.includes("laundry")) {
    return {
      place,
      needs: ["laundry", "shop"],
      capacity: 4,
      serviceMinSec: 35,
      serviceMaxSec: 70,
      outdoorActivity: "wait",
      postExitCarry: "carry",
      isHeroBusiness: false,
      isTrainPlatform: false,
    };
  }

  if (lower.includes("barber")) {
    return {
      place,
      needs: ["haircut", "hangout"],
      capacity: 4,
      serviceMinSec: 30,
      serviceMaxSec: 60,
      outdoorActivity: "wait",
      isHeroBusiness: false,
      isTrainPlatform: false,
    };
  }

  if (lower.includes("beauty")) {
    return {
      place,
      needs: ["beauty", "shop"],
      capacity: 4,
      serviceMinSec: 20,
      serviceMaxSec: 42,
      outdoorActivity: "browse",
      postExitCarry: "carry",
      isHeroBusiness: false,
      isTrainPlatform: false,
    };
  }

  if (lower.includes("auto") || lower.includes("garage") || lower.includes("tires")) {
    return {
      place,
      needs: ["auto_repair", "work"],
      capacity: 3,
      serviceMinSec: 25,
      serviceMaxSec: 50,
      outdoorActivity: "wait",
      isHeroBusiness: false,
      isTrainPlatform: false,
    };
  }

  if (lower.includes("church") || lower.includes("mission")) {
    return {
      place,
      needs: ["church", "sit"],
      capacity: 8,
      serviceMinSec: 36,
      serviceMaxSec: 72,
      outdoorActivity: "wait",
      isHeroBusiness: false,
      isTrainPlatform: false,
    };
  }

  if (lower.includes("bench")) {
    return {
      place,
      needs: ["sit", "park"],
      capacity: 2,
      serviceMinSec: 16,
      serviceMaxSec: 34,
      outdoorActivity: "sit",
      isHeroBusiness: false,
      isTrainPlatform: false,
      benchSeat: { x: place.x, z: place.z, facing: place.facing },
    };
  }

  if (lower.includes("court") || lower.includes("pitch")) {
    return {
      place,
      needs: ["court", "hangout"],
      capacity: 8,
      serviceMinSec: 20,
      serviceMaxSec: 48,
      outdoorActivity: "post_up",
      isHeroBusiness: false,
      isTrainPlatform: false,
    };
  }

  if (lower.includes("park") || lower.includes("garden") || lower.includes("plaza") || lower.includes("playground") || lower.includes("fountain")) {
    return {
      place,
      needs: ["park", "sit", "hangout"],
      capacity: 6,
      serviceMinSec: 16,
      serviceMaxSec: 38,
      outdoorActivity: "sit",
      isHeroBusiness: false,
      isTrainPlatform: false,
    };
  }

  if (lower.includes("stall") || lower.includes("market aisle")) {
    return {
      place,
      needs: ["groceries", "food", "shop"],
      capacity: 3,
      serviceMinSec: 10,
      serviceMaxSec: 20,
      outdoorActivity: "browse",
      postExitCarry: "carry",
      isHeroBusiness: false,
      isTrainPlatform: false,
    };
  }

  switch (place.role) {
    case "food":
      return {
        place,
        needs: lower.includes("taqueria") || lower.includes("deli") ? ["food", "groceries"] : ["groceries", "food"],
        capacity: 5,
        serviceMinSec: 14,
        serviceMaxSec: 32,
        outdoorActivity: "eat",
        postExitCarry: lower.includes("taqueria") || lower.includes("deli") ? "eat" : "carry",
        isHeroBusiness: false,
        isTrainPlatform: false,
      };
    case "shop":
      return {
        place,
        needs: ["shop", "groceries"],
        capacity: 4,
        serviceMinSec: 14,
        serviceMaxSec: 30,
        outdoorActivity: "browse",
        postExitCarry: "carry",
        isHeroBusiness: false,
        isTrainPlatform: false,
      };
    case "service":
      return {
        place,
        needs: ["shop", "haircut"],
        capacity: 4,
        serviceMinSec: 24,
        serviceMaxSec: 48,
        outdoorActivity: "wait",
        isHeroBusiness: false,
        isTrainPlatform: false,
      };
    case "work":
      return {
        place,
        needs: ["work"],
        capacity: 6,
        serviceMinSec: 45,
        serviceMaxSec: 95,
        outdoorActivity: "work",
        isHeroBusiness: false,
        isTrainPlatform: false,
      };
    case "civic":
      return {
        place,
        needs: ["church", "work", "sit"],
        capacity: 6,
        serviceMinSec: 24,
        serviceMaxSec: 52,
        outdoorActivity: "wait",
        isHeroBusiness: false,
        isTrainPlatform: false,
      };
    case "nightlife":
      return {
        place,
        needs: ["nightlife", "hangout"],
        capacity: 6,
        serviceMinSec: 28,
        serviceMaxSec: 60,
        outdoorActivity: "post_up",
        isHeroBusiness: false,
        isTrainPlatform: false,
      };
    case "transit":
      return {
        place,
        needs: ["train", "bus"],
        capacity: 8,
        serviceMinSec: 6,
        serviceMaxSec: 14,
        outdoorActivity: "wait",
        isHeroBusiness: false,
        isTrainPlatform: false,
      };
    case "home":
      return {
        place,
        needs: ["home"],
        capacity: 4,
        serviceMinSec: 45,
        serviceMaxSec: 95,
        outdoorActivity: "wait",
        isHeroBusiness: false,
        isTrainPlatform: false,
      };
    default:
      return {
        place,
        needs: ["hangout"],
        capacity: 5,
        serviceMinSec: 12,
        serviceMaxSec: 28,
        outdoorActivity: "post_up",
        isHeroBusiness: false,
        isTrainPlatform: false,
      };
  }
}

/** Deterministic personal preference needs by demographic kind and hour of day. */
export function desiredNeedsFor(
  kind: StreetPersonKind,
  hourOfDay: number,
  hood: GeoDistrictId,
): readonly CityNeed[] {
  const h = ((hourOfDay % 24) + 24) % 24;
  const morning = h >= 5.5 && h < 10;
  const midday = h >= 10 && h < 14.5;
  const afternoon = h >= 14.5 && h < 18.5;
  const evening = h >= 18.5 && h < 22;

  if (kind === "hustler") {
    return evening || h >= 22 || h < 5.5 ? ["hangout", "nightlife", "shop"] : ["hangout", "food", "shop"];
  }
  if (kind === "unhoused") {
    return morning || midday ? ["food", "church", "park", "sit"] : ["sit", "park", "hangout"];
  }
  if (kind === "blocks" || kind === "backstreet" || kind === "angels" || kind === "blips" || kind === "muds") {
    if (morning) return ["food", "groceries", "haircut", "hangout"];
    if (midday) return ["food", "haircut", "court", "hangout", "auto_repair"];
    if (afternoon) return ["court", "hangout", "food", "haircut", "shop"];
    if (evening) return ["hangout", "food", "nightlife", "home"];
    return ["hangout", "home", "nightlife"];
  }
  if (kind === "commuter") {
    if (hood === "nawf") {
      if (morning) return ["train", "food", "work"];
      if (midday) return ["food", "train", "shop", "sit"];
      if (afternoon) return ["home", "groceries", "food", "train"];
      if (evening) return ["home", "food", "train"];
      return ["home", "train"];
    }
    if (morning) return ["work", "bus", "food"];
    if (midday) return ["food", "sit", "shop", "work"];
    if (afternoon) return ["bus", "home", "food", "shop"];
    return ["home", "bus", "food"];
  }
  if (kind === "worker") {
    if (morning) return hood === "nawf" ? ["train", "work", "food"] : ["work", "food", "auto_repair"];
    if (midday) return ["food", "work", "sit", "auto_repair"];
    if (afternoon) return ["groceries", "food", "auto_repair", "home", "haircut"];
    if (evening) return ["home", "food", "groceries", "laundry"];
    return ["work", "home"];
  }
  if (kind === "shopper") {
    if (morning) return ["groceries", "food", "beauty", "laundry"];
    if (midday) return ["groceries", "shop", "beauty", "haircut", "food", "pawn"];
    if (afternoon) return ["groceries", "beauty", "shop", "laundry", "food"];
    return ["groceries", "food", "home"];
  }
  if (kind === "elder") {
    if (morning) return ["church", "groceries", "sit", "park", "food"];
    if (midday) return ["groceries", "laundry", "sit", "park", "beauty", "haircut"];
    if (afternoon) return ["sit", "park", "groceries", "home"];
    return ["home", "sit"];
  }
  if (kind === "youth") {
    if (morning) return ["food", "groceries", "bus"];
    if (midday) return ["food", "court", "haircut", "shop"];
    if (afternoon) return ["court", "park", "food", "hangout", "haircut"];
    if (evening) return ["hangout", "food", "court", "home"];
    return ["home", "hangout"];
  }
  // Ordinary resident
  if (morning) return hood === "nawf" ? ["train", "food", "groceries", "work"] : ["groceries", "food", "laundry", "work", "church"];
  if (midday) return ["groceries", "laundry", "haircut", "beauty", "food", "auto_repair", "pawn"];
  if (afternoon) return ["groceries", "food", "park", "sit", "beauty", "haircut", "home"];
  if (evening) return ["home", "food", "groceries", "sit", "hangout"];
  return ["home", "food", "nightlife"];
}

/** Deterministic familiarity [-0.3..1.0] for an unnamed local customer with a Hero business owner. */
export function unnamedOwnerAffinity(look: number, ownerId: string): number {
  let h = look >>> 0;
  for (let i = 0; i < ownerId.length; i++) {
    h = Math.imul(h ^ ownerId.charCodeAt(i), 16777619) >>> 0;
  }
  // Most neighborhood locals get along well with Hero owners; ~12% have lukewarm/negative rapport.
  const u = (h % 1000) / 1000;
  return u * 1.3 - 0.3;
}

const BENCH_SEAT_OFFSET = 0.85;

function isSafeSeatPoint(x: number, z: number, obstacleIndex: StreetObstacleIndex): boolean {
  const walls = localWalls(WALLS, x, z, 0.5);
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i]!;
    if (x > w.x0 - 0.24 && x < w.x1 + 0.24 && z > w.z0 - 0.24 && z < w.z1 + 0.24) return false;
  }
  return !touchesStreetObstacle(x, z, 0.26, obstacleIndex);
}

/**
 * Shared smart-object registry tracking live occupancy, queues, visit counts, and
 * Hero business affinity across the city.
 */
export class SmartPlaceRegistry {
  readonly placeIndex: CityPlaceIndex;
  readonly offers: readonly SmartObjectOffer[];
  readonly byPlaceId = new Map<string, SmartObjectOffer>();
  readonly byNavNodeId = new Map<string, SmartObjectOffer>();
  readonly heroOffers: readonly SmartObjectOffer[];
  readonly benchSeats: readonly { id: string; hood: GeoDistrictId; x: number; z: number; facing: number }[];

  private readonly occupants = new Map<string, Set<string>>();
  private readonly queues = new Map<string, string[]>();
  private readonly visitsByPlace = new Map<string, number>();
  private ownerAffinityResolver?: OwnerAffinityResolver;
  private ownerWorkingResolver?: OwnerWorkingResolver;

  constructor(options?: {
    placeIndex?: CityPlaceIndex;
    obstacleIndex?: StreetObstacleIndex;
    ownerAffinityResolver?: OwnerAffinityResolver;
    ownerWorkingResolver?: OwnerWorkingResolver;
  }) {
    this.placeIndex = options?.placeIndex ?? DEFAULT_CITY_PLACE_INDEX;
    const obstacleIndex = options?.obstacleIndex ?? DEFAULT_STREET_OBSTACLE_INDEX;
    this.ownerAffinityResolver = options?.ownerAffinityResolver;
    this.ownerWorkingResolver = options?.ownerWorkingResolver;

    const offers: SmartObjectOffer[] = [];
    const heroOffers: SmartObjectOffer[] = [];

    for (const place of this.placeIndex.places) {
      const offer = classifySmartOffer(place);
      offers.push(offer);
      this.byPlaceId.set(place.id, offer);
      this.byNavNodeId.set(place.navNodeId, offer);
      if (offer.isHeroBusiness) heroOffers.push(offer);
    }

    // Collect walkable bench seats from NORTH_BENCHES (offset 0.85 m in front of bench WALLS box).
    const seats: { id: string; hood: GeoDistrictId; x: number; z: number; facing: number }[] = [];
    for (const b of NORTH_BENCHES) {
      const sx = b.x + Math.sin(b.facing) * BENCH_SEAT_OFFSET;
      const sz = b.z + Math.cos(b.facing) * BENCH_SEAT_OFFSET;
      if (!isSafeSeatPoint(sx, sz, obstacleIndex)) continue;
      seats.push({ id: b.id, hood: b.hood, x: sx, z: sz, facing: b.facing });
    }

    this.offers = offers;
    this.heroOffers = heroOffers;
    this.benchSeats = seats;
  }

  setResolvers(
    ownerAffinityResolver?: OwnerAffinityResolver,
    ownerWorkingResolver?: OwnerWorkingResolver,
  ): void {
    this.ownerAffinityResolver = ownerAffinityResolver;
    this.ownerWorkingResolver = ownerWorkingResolver;
  }

  getOffer(placeId: string): SmartObjectOffer | undefined {
    return this.byPlaceId.get(placeId);
  }

  getOfferByNavNode(navNodeId: string): SmartObjectOffer | undefined {
    return this.byNavNodeId.get(navNodeId);
  }

  /** Finds a nearby walkable bench seat within `radius` m of `(x, z)` (if any). */
  findNearbyBench(x: number, z: number, radius = 14): { id: string; x: number; z: number; facing: number } | null {
    let best: { id: string; x: number; z: number; facing: number } | null = null;
    let bestDist = radius;
    for (let i = 0; i < this.benchSeats.length; i++) {
      const s = this.benchSeats[i]!;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  /** Live number of people currently inside / using `placeId`. */
  getOccupancy(placeId: string): number {
    return this.occupants.get(placeId)?.size ?? 0;
  }

  /** Live number of people waiting their turn outside `placeId`. */
  getQueueLength(placeId: string): number {
    return this.queues.get(placeId)?.length ?? 0;
  }

  /** True when `placeId` is currently at or above its advertised capacity. */
  isAtCapacity(placeId: string): boolean {
    const offer = this.byPlaceId.get(placeId);
    if (!offer) return false;
    return this.getOccupancy(placeId) >= offer.capacity;
  }

  /**
   * Attempts to enter / claim a service slot at `placeId`.
   * Returns `true` if a slot was claimed; `false` if full (caller should wait their turn).
   */
  tryEnter(placeId: string, actorId: string): boolean {
    const offer = this.byPlaceId.get(placeId);
    if (!offer) return true;
    let set = this.occupants.get(placeId);
    if (!set) {
      set = new Set<string>();
      this.occupants.set(placeId, set);
    }
    if (set.has(actorId)) return true;
    if (set.size >= offer.capacity) return false;

    // If a queue exists, let the head of the queue go first (or join if nobody is waiting).
    const q = this.queues.get(placeId);
    if (q && q.length > 0 && q[0] !== actorId) {
      if (!q.includes(actorId)) q.push(actorId);
      return false;
    }
    if (q && q[0] === actorId) q.shift();

    set.add(actorId);
    this.visitsByPlace.set(placeId, (this.visitsByPlace.get(placeId) ?? 0) + 1);
    return true;
  }

  /** Adds `actorId` to the wait queue outside `placeId` and returns their 0-based queue index. */
  joinQueue(placeId: string, actorId: string): number {
    let q = this.queues.get(placeId);
    if (!q) {
      q = [];
      this.queues.set(placeId, q);
    }
    const idx = q.indexOf(actorId);
    if (idx >= 0) return idx;
    q.push(actorId);
    return q.length - 1;
  }

  /** Releases `actorId` from both occupancy and queue for `placeId` (or all places if omitted). */
  leave(actorId: string, placeId?: string): void {
    if (placeId) {
      this.occupants.get(placeId)?.delete(actorId);
      const q = this.queues.get(placeId);
      if (q) {
        const idx = q.indexOf(actorId);
        if (idx >= 0) q.splice(idx, 1);
      }
      return;
    }
    for (const set of this.occupants.values()) set.delete(actorId);
    for (const q of this.queues.values()) {
      const idx = q.indexOf(actorId);
      if (idx >= 0) q.splice(idx, 1);
    }
  }

  /** Evaluates affinity [-1..1] for `actorId`/`look` toward a Hero business owner (0 for non-Hero). */
  evaluateOwnerAffinity(
    offer: SmartObjectOffer,
    actorId: string,
    look?: number,
  ): number {
    if (!offer.ownerId) return 0;
    const named = this.ownerAffinityResolver?.(actorId, offer.ownerId);
    if (named !== undefined) return named;
    return unnamedOwnerAffinity(look ?? 1, offer.ownerId);
  }

  /** True if a Hero business's owner is working (or no live owner tracker is attached). */
  isOwnerOnDuty(offer: SmartObjectOffer, hourOfDay: number): boolean {
    if (!isPlaceOpen(offer.place, hourOfDay)) return false;
    if (!offer.ownerId || !this.ownerWorkingResolver) return true;
    return this.ownerWorkingResolver(offer.ownerId);
  }

  /**
   * Computes a smart-object attraction score for a candidate place given a person's needs,
   * distance, live capacity/queue, and relationship with any Hero NPC owner.
   */
  scoreOffer(
    offer: SmartObjectOffer,
    params: {
      actorId: string;
      look?: number;
      desiredNeeds: readonly CityNeed[];
      hourOfDay: number;
      distance: number;
      isHome?: boolean;
      isWork?: boolean;
    },
  ): number {
    if (!isPlaceOpen(offer.place, params.hourOfDay)) return -Infinity;

    let score = 0;

    // 1. Need match (primary needs score highest).
    for (let i = 0; i < params.desiredNeeds.length; i++) {
      const need = params.desiredNeeds[i]!;
      if (offer.needs.includes(need)) {
        score += Math.max(5, 16 - i * 2.5);
        break;
      }
    }

    // 2. Hero business pull: depends on living nearby + getting along with the owner + open shift.
    if (offer.isHeroBusiness) {
      const affinity = this.evaluateOwnerAffinity(offer, params.actorId, params.look);
      if (affinity < -0.18) {
        // People who don't get along with the owner avoid their shop.
        return -Infinity;
      }
      const onDuty = this.isOwnerOnDuty(offer, params.hourOfDay);
      score += (onDuty ? 9.5 : 3.0) + affinity * 8.0;
    }

    // 3. Home / work anchors.
    if (params.isHome || params.isWork) score += 6;

    // 4. Crowd & capacity feedback: busy shops look busy, overflowing queues gently spill to alternatives.
    const occ = this.getOccupancy(offer.place.id);
    const qLen = this.getQueueLength(offer.place.id);
    if (occ > 0 && occ < offer.capacity) {
      score += 2.2; // social proof: a lively shop attracts neighbors
    } else if (occ >= offer.capacity) {
      if (qLen >= 3) score -= 14;
      else score -= 3.5; // willing to wait their turn if it's a favorite spot
    }

    // 5. Distance preference (closer neighborhood errands feel natural).
    score -= params.distance * 0.045;

    return score;
  }

  /** Diagnostic / inspector summary of visits & live occupancy at Hero businesses and station. */
  getStats(placeId: string): PlaceVisitStats | null {
    const offer = this.byPlaceId.get(placeId);
    if (!offer) return null;
    return {
      placeId,
      label: offer.place.label,
      occupants: this.getOccupancy(placeId),
      waiting: this.getQueueLength(placeId),
      visitsToday: this.visitsByPlace.get(placeId) ?? 0,
    };
  }

  getHeroBusinessStats(): PlaceVisitStats[] {
    return this.heroOffers.map((o) => ({
      placeId: o.place.id,
      label: o.place.label,
      occupants: this.getOccupancy(o.place.id),
      waiting: this.getQueueLength(o.place.id),
      visitsToday: this.visitsByPlace.get(o.place.id) ?? 0,
    }));
  }
}

export const DEFAULT_SMART_PLACE_REGISTRY = new SmartPlaceRegistry();
