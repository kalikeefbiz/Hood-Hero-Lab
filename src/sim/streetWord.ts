// G6 Stage 5 PR 2 ("It travels, and it lasts"):
//
// 1. Person-to-person word of mouth: seeded strictly from real unobstructed witnesses
//    of emergent situations or observed gunfire/police fights. Moves hop-by-hop when
//    people talk in scenes, walk together, wait in queues, or stand near neighbors,
//    mutating slightly over hops (internal/dev-only; never printed raw to players).
// 2. Lasting behavioral aftermath (hours to days on World Clock V3):
//    - Corners empty and detours last hours after fights, crew clashes, or gunfire.
//    - Shop regulars stop coming when trouble hits a doorway or rough crews post up outside.
//    - Two people who fell out remember it for 1-3 days: cautious/losing sides keep their
//      distance, while bold/hot-headed rivals can flare the old beef right back up.
//
// Determinism: Zero Math.random() or Date.now().
// Scope: Strictly behavioral/simulation memory; never settles GameState relationships,
// injuries, deaths, or economy.
import type { FactionId, ZoneId } from "../core/GameState";
import type { GeoDistrictId } from "../strip/cityGeography";
import type { SituationCause, SituationOutcome, SituationRecord } from "./streetSituations";
import type { StreetPersonKind } from "./streetTypes";

const MAX_WORD_PACKETS = 32;
const MAX_CARRIERS_PER_PACKET = 28;
const MAX_BLOCK_AFTERMATH = 24;
const MAX_SHOP_AVOIDANCE = 24;
const MAX_FALLOUT_RECORDS = 28;

export type StreetWordSeverity = "talk" | "scuffle" | "fight" | "shots";

export interface StreetWordCarrier {
  /** Unnamed walker id/look key (`look:<n>`) or named NPC id. */
  holderKey: string;
  isNamed: boolean;
  hops: number;
  heardAtMin: number;
  confidence: number;
  distorted: boolean;
  heardFromKey: string;
}

export interface StreetWordPacket {
  id: string;
  sourceSituationId: string;
  cause: SituationCause | "gunfire" | "police_fight";
  outcome: SituationOutcome | "shots" | "arrest";
  severity: StreetWordSeverity;
  hood: GeoDistrictId;
  zone: ZoneId;
  blockId: string;
  blockLabel: string;
  placeId: string | null;
  x: number;
  z: number;
  originDay: number;
  originMinute: number;
  createdAtMin: number;
  expiresAtMin: number;
  instigatorLook: number | null;
  targetLook: number | null;
  instigatorFaction: FactionId | null;
  targetFaction: FactionId | null;
  actorIds: string[];
  /** Internal/dev summary; mutates subtly after hop 2+. Never printed directly to players. */
  baseAccount: string;
  distortedAccount: string;
  hopCount: number;
  carriers: Record<string, StreetWordCarrier>;
}

export interface BlockAftermathRecord {
  id: string;
  sourceId: string;
  kind: "fight" | "crew_clash" | "shots";
  hood: GeoDistrictId;
  blockId: string;
  blockLabel: string;
  x: number;
  z: number;
  radius: number;
  /** Peak danger heat [0..0.55] added to BlockDangerField while active. */
  peakHeat: number;
  /** Factor [0..0.85] suppressing casual corner/stoop/dice scene sizes while active. */
  cornerSuppression: number;
  startedAtMin: number;
  expiresAtMin: number;
  /** Number of word hops that reinforced awareness of this corner. */
  wordReinforcements: number;
}

export interface ShopAvoidanceRecord {
  id: string;
  sourceId: string;
  placeId: string;
  blockId: string;
  reason: "door_trouble" | "rough_loiterers" | "shots_near_door";
  /** Penalty strength [0..1] for timid/regular customers. */
  severity: number;
  startedAtMin: number;
  expiresAtMin: number;
  /** Named NPC IDs who specifically witnessed/heard about trouble at this door. */
  namedNpcIds: string[];
}

export interface FalloutRecord {
  pairKey: string;
  sourceSituationId: string;
  actorKeyA: string;
  actorKeyB: string;
  winnerKey: string | null;
  loserKey: string | null;
  outcome: SituationOutcome;
  cause: SituationCause;
  blockId: string;
  startedAtMin: number;
  expiresAtMin: number;
}

export interface StreetWordSnapshot {
  packets: StreetWordPacket[];
  blockAftermath: BlockAftermathRecord[];
  shopAvoidance: ShopAvoidanceRecord[];
  fallout: FalloutRecord[];
}

/** Converts `(day, minuteOfDay)` from World Clock V3 to monotonic campaign minutes. */
export function toCampaignMinutes(day: number, minuteOfDay: number): number {
  const safeDay = Math.max(1, Math.floor(day));
  const safeMin = Number.isFinite(minuteOfDay) ? Math.max(0, minuteOfDay) : 0;
  return (safeDay - 1) * 1440 + safeMin;
}

/** Canonical stable person key used for unnamed look memory and named NPCs. */
export function streetPersonMemoryKey(id: string, isNamed: boolean, look?: number): string {
  if (isNamed || !id.startsWith("street:")) return id;
  if (typeof look === "number" && Number.isFinite(look)) {
    return `look:${(look >>> 0) % 10000}`;
  }
  return id;
}

/** Canonical symmetric pair key for fallout memory. */
export function canonicalPairKey(keyA: string, keyB: string): string {
  return keyA < keyB ? `${keyA}|${keyB}` : `${keyB}|${keyA}`;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function severityOfSituation(rec: SituationRecord): StreetWordSeverity {
  if (rec.outcome === "hands") return "fight";
  if (rec.outcome === "shoving") return "scuffle";
  return "talk";
}

function buildDistortedAccount(rec: SituationRecord, severity: StreetWordSeverity): string {
  if (severity === "fight") {
    return `Word going around says a whole crew brawl jumped off on ${rec.blockLabel}`;
  }
  if (severity === "scuffle") {
    return `Word is somebody almost got jumped outside ${rec.blockLabel}`;
  }
  return `People saying there was heavy beef brewing over on ${rec.blockLabel}`;
}

/**
 * Deterministic ledger for Stage 5 PR 2:
 * - Tracks person-to-person word packets seeded ONLY from actual witnesses.
 * - Tracks hours-long corner/block aftermath heat & scene suppression.
 * - Tracks hours/days-long shop avoidance from door trouble or rough loiterers.
 * - Tracks 1-3 day personal fallout memory (avoidance vs re-escalation).
 *
 * Persists cleanly in `SimSnapshotV1` and expires purely on World Clock V3 campaign minutes.
 */
export class StreetWordLedger {
  private readonly packets: StreetWordPacket[] = [];
  private readonly blockAftermath: BlockAftermathRecord[] = [];
  private readonly shopAvoidance: ShopAvoidanceRecord[] = [];
  private readonly fallout: FalloutRecord[] = [];
  private readonly seenSourceIds = new Set<string>();
  /** Ephemeral live door pressure [0..1] from rough crews/hustlers posted right outside a shop. */
  private readonly liveShopPressure = new Map<string, number>();

  /** Optional hook fired whenever a named NPC newly hears a street-word packet. */
  onNamedNpcHeard?: (npcId: string, packet: StreetWordPacket, hops: number) => void;

  /** Prunes expired packets, aftermath, shop avoidance, and fallout against campaign time. */
  pruneExpired(nowMin: number): void {
    for (let i = this.packets.length - 1; i >= 0; i--) {
      if (nowMin >= this.packets[i]!.expiresAtMin) this.packets.splice(i, 1);
    }
    for (let i = this.blockAftermath.length - 1; i >= 0; i--) {
      if (nowMin >= this.blockAftermath[i]!.expiresAtMin) this.blockAftermath.splice(i, 1);
    }
    for (let i = this.shopAvoidance.length - 1; i >= 0; i--) {
      if (nowMin >= this.shopAvoidance[i]!.expiresAtMin) this.shopAvoidance.splice(i, 1);
    }
    for (let i = this.fallout.length - 1; i >= 0; i--) {
      if (nowMin >= this.fallout[i]!.expiresAtMin) this.fallout.splice(i, 1);
    }
  }

  /**
   * Records the lasting aftermath of a finished emergent situation:
   * - Seeds a `StreetWordPacket` strictly for unobstructed LOS witnesses (never non-witnesses).
   * - Creates hours-long `BlockAftermathRecord` for physical fights / crew clashes.
   * - Creates hours-long `ShopAvoidanceRecord` when physical trouble happens outside a shop door.
   * - Creates 1-3 day `FalloutRecord` between instigator & target.
   */
  ingestSituation(
    rec: SituationRecord,
    options?: {
      nearShopPlaceIds?: readonly string[];
      winnerId?: string | null;
      loserId?: string | null;
    },
  ): StreetWordPacket | null {
    if (this.seenSourceIds.has(rec.id)) return null;
    this.seenSourceIds.add(rec.id);

    const day = rec.endedDay ?? rec.startedDay;
    const minuteOfDay = rec.endedMinute ?? rec.startedMinute;
    const nowMin = toCampaignMinutes(day, minuteOfDay);
    const severity = severityOfSituation(rec);

    const instigator = rec.participants.find((p) => p.role === "instigator");
    const target = rec.participants.find((p) => p.role === "target");

    // 1. Personal fallout memory (1-3 campaign days) for physical or walked-off disputes.
    if (
      instigator &&
      target &&
      (rec.outcome === "hands" || rec.outcome === "shoving" || rec.outcome === "walked_off")
    ) {
      const keyA = streetPersonMemoryKey(instigator.id, instigator.isNamed, instigator.look);
      const keyB = streetPersonMemoryKey(target.id, target.isNamed, target.look);
      if (keyA !== keyB) {
        const pairKey = canonicalPairKey(keyA, keyB);
        const durDays = rec.outcome === "hands" ? 3 : rec.outcome === "shoving" ? 2 : 1;
        const winnerPart = options?.winnerId
          ? rec.participants.find((p) => p.id === options.winnerId)
          : undefined;
        const loserPart = options?.loserId
          ? rec.participants.find((p) => p.id === options.loserId)
          : undefined;
        this.upsertFallout({
          pairKey,
          sourceSituationId: rec.id,
          actorKeyA: keyA,
          actorKeyB: keyB,
          winnerKey: winnerPart
            ? streetPersonMemoryKey(winnerPart.id, winnerPart.isNamed, winnerPart.look)
            : null,
          loserKey: loserPart
            ? streetPersonMemoryKey(loserPart.id, loserPart.isNamed, loserPart.look)
            : null,
          outcome: rec.outcome,
          cause: rec.cause,
          blockId: rec.blockId,
          startedAtMin: nowMin,
          expiresAtMin: nowMin + durDays * 1440,
        });
      }
    }

    // 2. Seed word packet ONLY if there was at least one real unobstructed LOS witness.
    const losWitnesses = rec.witnesses.filter((w) => w.hadLineOfSight);
    let packet: StreetWordPacket | null = null;
    if (losWitnesses.length > 0) {
      const ttlHours = severity === "fight" ? 36 : severity === "scuffle" ? 24 : 12;
      const carriers: Record<string, StreetWordCarrier> = {};
      for (const w of losWitnesses) {
        if (Object.keys(carriers).length >= MAX_CARRIERS_PER_PACKET) break;
        // Witnesses hold firsthand word (hop 0); confidence scales with visual clarity.
        const key = streetPersonMemoryKey(w.id, w.isNamed, w.look);
        const conf = w.clarity === "clear" ? 0.96 : w.clarity === "partial" ? 0.78 : 0.62;
        carriers[key] = {
          holderKey: key,
          isNamed: w.isNamed,
          hops: 0,
          heardAtMin: round2(nowMin),
          confidence: conf,
          distorted: false,
          heardFromKey: "witness",
        };
      }

      packet = {
        id: `word:${rec.id}`,
        sourceSituationId: rec.id,
        cause: rec.cause,
        outcome: rec.outcome ?? "talked_down",
        severity,
        hood: rec.hood,
        zone: rec.zone,
        blockId: rec.blockId,
        blockLabel: rec.blockLabel,
        placeId: rec.placeId,
        x: rec.x,
        z: rec.z,
        originDay: day,
        originMinute: round2(minuteOfDay),
        createdAtMin: round2(nowMin),
        expiresAtMin: round2(nowMin + ttlHours * 60),
        instigatorLook: instigator?.look ?? null,
        targetLook: target?.look ?? null,
        instigatorFaction: instigator?.affiliation ?? null,
        targetFaction: target?.affiliation ?? null,
        actorIds: rec.participants.map((p) => p.id),
        baseAccount: `${rec.causeDetail} (${rec.outcome ?? "settled"})`,
        distortedAccount: buildDistortedAccount(rec, severity),
        hopCount: 0,
        carriers,
      };
      this.packets.push(packet);
      if (this.packets.length > MAX_WORD_PACKETS) {
        this.packets.shift();
      }
      // Notify hook for any named witnesses immediately.
      for (const c of Object.values(carriers)) {
        if (c.isNamed) {
          this.onNamedNpcHeard?.(c.holderKey, packet, 0);
        }
      }
    }

    // 3. Hours-long block aftermath when a situation turns physical (hands or crew shoving).
    if (
      rec.outcome === "hands" ||
      (rec.outcome === "shoving" && (rec.cause === "crew_walkup" || rec.cause === "corner_dispute"))
    ) {
      const isCrewClash = rec.cause === "crew_walkup";
      const durationHours = rec.outcome === "hands" ? (isCrewClash ? 10 : 7) : 4.5;
      this.upsertBlockAftermath({
        id: `after:${rec.id}`,
        sourceId: rec.id,
        kind: isCrewClash ? "crew_clash" : "fight",
        hood: rec.hood,
        blockId: rec.blockId,
        blockLabel: rec.blockLabel,
        x: rec.x,
        z: rec.z,
        radius: rec.outcome === "hands" ? 36 : 26,
        peakHeat: rec.outcome === "hands" ? (isCrewClash ? 0.34 : 0.24) : 0.18,
        cornerSuppression: rec.outcome === "hands" ? (isCrewClash ? 0.72 : 0.56) : 0.38,
        startedAtMin: round2(nowMin),
        expiresAtMin: round2(nowMin + durationHours * 60),
        wordReinforcements: 0,
      });
    }

    // 4. Shop regular avoidance when physical trouble erupts right outside a shop/food/service door.
    if ((rec.outcome === "hands" || rec.outcome === "shoving") && options?.nearShopPlaceIds?.length) {
      const namedWitnessIds = losWitnesses.filter((w) => w.isNamed).map((w) => w.id);
      const durationHours = rec.outcome === "hands" ? 16 : 8;
      for (const placeId of options.nearShopPlaceIds) {
        this.upsertShopAvoidance({
          id: `avoid:${rec.id}:${placeId}`,
          sourceId: rec.id,
          placeId,
          blockId: rec.blockId,
          reason: "door_trouble",
          severity: rec.outcome === "hands" ? 0.78 : 0.52,
          startedAtMin: round2(nowMin),
          expiresAtMin: round2(nowMin + durationHours * 60),
          namedNpcIds: namedWitnessIds,
        });
      }
    }

    return packet;
  }

  /**
   * Records observed gunfire / severe street violence (e.g., player or NPC shootout)
   * so corners empty for 12-24 in-game hours and word travels person to person.
   */
  ingestGunfire(params: {
    sourceId: string;
    hood: GeoDistrictId;
    zone: ZoneId;
    blockId: string;
    blockLabel: string;
    x: number;
    z: number;
    day: number;
    minuteOfDay: number;
    witnesses: ReadonlyArray<{ id: string; isNamed: boolean; look?: number }>;
    nearShopPlaceIds?: readonly string[];
  }): StreetWordPacket | null {
    if (this.seenSourceIds.has(params.sourceId)) return null;
    this.seenSourceIds.add(params.sourceId);

    const nowMin = toCampaignMinutes(params.day, params.minuteOfDay);

    // Gunfire empties corners and shifts detours for 14 in-game hours.
    this.upsertBlockAftermath({
      id: `after:${params.sourceId}`,
      sourceId: params.sourceId,
      kind: "shots",
      hood: params.hood,
      blockId: params.blockId,
      blockLabel: params.blockLabel,
      x: params.x,
      z: params.z,
      radius: 48,
      peakHeat: 0.48,
      cornerSuppression: 0.85,
      startedAtMin: round2(nowMin),
      expiresAtMin: round2(nowMin + 14 * 60),
      wordReinforcements: 0,
    });

    if (params.nearShopPlaceIds?.length) {
      const namedWitnessIds = params.witnesses.filter((w) => w.isNamed).map((w) => w.id);
      for (const placeId of params.nearShopPlaceIds) {
        this.upsertShopAvoidance({
          id: `avoid:${params.sourceId}:${placeId}`,
          sourceId: params.sourceId,
          placeId,
          blockId: params.blockId,
          reason: "shots_near_door",
          severity: 0.92,
          startedAtMin: round2(nowMin),
          expiresAtMin: round2(nowMin + 24 * 60),
          namedNpcIds: namedWitnessIds,
        });
      }
    }

    if (params.witnesses.length === 0) return null;

    const carriers: Record<string, StreetWordCarrier> = {};
    for (const w of params.witnesses) {
      if (Object.keys(carriers).length >= MAX_CARRIERS_PER_PACKET) break;
      const key = streetPersonMemoryKey(w.id, w.isNamed, w.look);
      carriers[key] = {
        holderKey: key,
        isNamed: w.isNamed,
        hops: 0,
        heardAtMin: round2(nowMin),
        confidence: 0.96,
        distorted: false,
        heardFromKey: "witness",
      };
    }

    const packet: StreetWordPacket = {
      id: `word:${params.sourceId}`,
      sourceSituationId: params.sourceId,
      cause: "gunfire",
      outcome: "shots",
      severity: "shots",
      hood: params.hood,
      zone: params.zone,
      blockId: params.blockId,
      blockLabel: params.blockLabel,
      placeId: params.nearShopPlaceIds?.[0] ?? null,
      x: params.x,
      z: params.z,
      originDay: params.day,
      originMinute: round2(params.minuteOfDay),
      createdAtMin: round2(nowMin),
      expiresAtMin: round2(nowMin + 48 * 60),
      instigatorLook: null,
      targetLook: null,
      instigatorFaction: null,
      targetFaction: null,
      actorIds: [],
      baseAccount: `Shots fired on ${params.blockLabel}`,
      distortedAccount: `Word is somebody got lit up over on ${params.blockLabel}`,
      hopCount: 0,
      carriers,
    };
    this.packets.push(packet);
    if (this.packets.length > MAX_WORD_PACKETS) {
      this.packets.shift();
    }
    for (const c of Object.values(carriers)) {
      if (c.isNamed) this.onNamedNpcHeard?.(c.holderKey, packet, 0);
    }
    return packet;
  }

  /**
   * Passes recent street word from `speakerKey` to `listenerKey` during real interaction
   * (shared scene, walking pair, shop queue, or close neighbor contact).
   * Returns how many packets hopped across.
   */
  spreadBetween(
    speakerKey: string,
    listenerKey: string,
    listenerIsNamed: boolean,
    nowMin: number,
    maxPacketsPerExchange = 2,
  ): number {
    if (speakerKey === listenerKey || this.packets.length === 0) return 0;
    let transferred = 0;

    for (let i = this.packets.length - 1; i >= 0 && transferred < maxPacketsPerExchange; i--) {
      const pkt = this.packets[i]!;
      if (nowMin >= pkt.expiresAtMin) continue;
      const from = pkt.carriers[speakerKey];
      if (!from || from.hops >= 3 || from.confidence < 0.42) continue;
      if (pkt.carriers[listenerKey]) continue;
      if (Object.keys(pkt.carriers).length >= MAX_CARRIERS_PER_PACKET) continue;

      const nextHops = from.hops + 1;
      const nextConf = round2(from.confidence * (nextHops >= 2 ? 0.80 : 0.88));
      const distorted = from.distorted || nextHops >= 2;
      pkt.carriers[listenerKey] = {
        holderKey: listenerKey,
        isNamed: listenerIsNamed,
        hops: nextHops,
        heardAtMin: round2(nowMin),
        confidence: nextConf,
        distorted,
        heardFromKey: speakerKey,
      };
      pkt.hopCount += 1;
      transferred += 1;

      // As word spreads around the neighborhood, reinforce awareness of that block's aftermath
      // and shop avoidance for named listeners.
      const after = this.blockAftermath.find((a) => a.sourceId === pkt.sourceSituationId);
      if (after && after.wordReinforcements < 6) {
        after.wordReinforcements += 1;
        after.peakHeat = Math.min(0.55, round2(after.peakHeat + 0.015));
      }
      if (listenerIsNamed) {
        for (const av of this.shopAvoidance) {
          if (av.sourceId === pkt.sourceSituationId && !av.namedNpcIds.includes(listenerKey)) {
            av.namedNpcIds.push(listenerKey);
          }
        }
        this.onNamedNpcHeard?.(listenerKey, pkt, nextHops);
      }
    }

    return transferred;
  }

  /** Records live rough-loiterer pressure outside a shop door (and lasting avoidance if persistent). */
  updateLiveShopPressure(
    pressureByPlace: ReadonlyMap<string, number>,
    blockIdByPlace: (placeId: string) => string,
    nowMin: number,
  ): void {
    this.liveShopPressure.clear();
    for (const [placeId, pressure] of pressureByPlace) {
      if (pressure <= 0.05) continue;
      this.liveShopPressure.set(placeId, Math.min(1, pressure));
      // Sustained heavy crew/hustler presence right outside a shop door lingers in regulars' minds for 5 hours.
      if (pressure >= 0.65) {
        this.upsertShopAvoidance({
          id: `loiter:${placeId}`,
          sourceId: `loiter:${placeId}`,
          placeId,
          blockId: blockIdByPlace(placeId),
          reason: "rough_loiterers",
          severity: Math.min(0.75, 0.35 + pressure * 0.4),
          startedAtMin: round2(nowMin),
          expiresAtMin: round2(nowMin + 5 * 60),
          namedNpcIds: [],
        });
      }
    }
  }

  /** Extra decaying block heat [0..0.55] at `(x, z)` from hours-long word-backed aftermath. */
  evaluateAftermathHeatAt(x: number, z: number, nowMin: number): number {
    let heat = 0;
    for (let i = 0; i < this.blockAftermath.length; i++) {
      const a = this.blockAftermath[i]!;
      if (nowMin >= a.expiresAtMin) continue;
      const d = Math.hypot(x - a.x, z - a.z);
      if (d >= a.radius) continue;
      const total = Math.max(1, a.expiresAtMin - a.startedAtMin);
      const timeFade = Math.max(0, 1 - Math.max(0, nowMin - a.startedAtMin) / total);
      const distFade = 1 - d / a.radius;
      const contrib = a.peakHeat * timeFade * (0.45 + 0.55 * distFade);
      if (contrib > heat) heat = contrib;
    }
    return Math.min(0.55, heat);
  }

  /**
   * Corner scene suppression factor [0..0.85] at `(x, z)` so corners visibly empty
   * for hours after fights, crew clashes, or shots.
   */
  cornerSuppressionAt(x: number, z: number, nowMin: number): number {
    let sup = 0;
    for (let i = 0; i < this.blockAftermath.length; i++) {
      const a = this.blockAftermath[i]!;
      if (nowMin >= a.expiresAtMin) continue;
      const d = Math.hypot(x - a.x, z - a.z);
      if (d >= a.radius * 0.85) continue;
      const total = Math.max(1, a.expiresAtMin - a.startedAtMin);
      const timeFade = Math.max(0, 1 - Math.max(0, nowMin - a.startedAtMin) / total);
      const contrib = a.cornerSuppression * timeFade;
      if (contrib > sup) sup = contrib;
    }
    return Math.min(0.85, sup);
  }

  /**
   * Shop deterrence score [0..1] for a given customer at `placeId`:
   * combines live rough loiterers outside the door + hours/days-long memory of door trouble.
   * Bold or affiliated street locals ignore mild pressure; elders, shoppers, and cautious
   * regulars steer to another open shop until the doorway cools down.
   */
  shopAvoidanceFor(
    placeId: string,
    customer: {
      id: string;
      isNamed: boolean;
      kind: StreetPersonKind;
      affiliation: FactionId | null;
      boldness: number;
    },
    nowMin: number,
  ): number {
    const livePressure = this.liveShopPressure.get(placeId) ?? 0;
    let storedSeverity = 0;
    let namedSpecificallyKnows = false;
    for (let i = 0; i < this.shopAvoidance.length; i++) {
      const av = this.shopAvoidance[i]!;
      if (av.placeId !== placeId || nowMin >= av.expiresAtMin) continue;
      const total = Math.max(1, av.expiresAtMin - av.startedAtMin);
      const fade = Math.max(0, 1 - Math.max(0, nowMin - av.startedAtMin) / total);
      const eff = av.severity * (0.35 + 0.65 * fade);
      if (eff > storedSeverity) storedSeverity = eff;
      if (customer.isNamed && av.namedNpcIds.includes(customer.id)) {
        namedSpecificallyKnows = true;
      }
    }

    const raw = Math.max(livePressure * 0.85, storedSeverity);
    if (raw <= 0.05) return 0;

    // Street crews / hustlers shrug off loiterers; shots still make everyone cautious.
    if (customer.kind === "hustler") return raw > 0.85 ? 0.35 : 0;
    if (customer.affiliation !== null) {
      return raw > 0.82 ? 0.45 : raw * 0.2;
    }

    const timidity =
      customer.kind === "elder"
        ? 1.15
        : customer.kind === "shopper"
          ? 1.0
          : Math.max(0.35, 1.05 - customer.boldness * 0.75);
    const knowledgeBoost = namedSpecificallyKnows ? 1.2 : 1.0;
    return Math.min(1, raw * timidity * knowledgeBoost);
  }

  /**
   * Evaluates how `actorKey` reacts to seeing `otherKey` based on 1-3 day fallout memory:
   * - `"avoid"`: cautious person or recent loser keeps their distance and won't join their scene.
   * - `"confront"`: bold/hot-headed rival does not back off — feeds extra tension into `findSituationTrigger`.
   * - `"none"`: no active fallout between them.
   */
  falloutReaction(
    actorKey: string,
    otherKey: string,
    boldness: number,
    affiliation: FactionId | null,
    nowMin: number,
  ): { mode: "none" | "avoid" | "confront"; tensionBonus: number; record?: FalloutRecord } {
    if (actorKey === otherKey || this.fallout.length === 0) {
      return { mode: "none", tensionBonus: 0 };
    }
    const pairKey = canonicalPairKey(actorKey, otherKey);
    const rec = this.fallout.find((f) => f.pairKey === pairKey && nowMin < f.expiresAtMin);
    if (!rec) return { mode: "none", tensionBonus: 0 };

    const isLoser = rec.loserKey === actorKey;
    const staysHeated =
      (boldness >= 0.62 && !isLoser) ||
      (boldness >= 0.72) ||
      (affiliation !== null && boldness >= 0.54);

    if (staysHeated) {
      return {
        mode: "confront",
        tensionBonus: rec.outcome === "hands" ? 0.52 : 0.38,
        record: rec,
      };
    }
    return {
      mode: "avoid",
      tensionBonus: 0.14,
      record: rec,
    };
  }

  /** Extra pair tension for `findSituationTrigger` when two people with active fallout cross paths again. */
  pairFalloutTension(
    keyA: string,
    boldA: number,
    affA: FactionId | null,
    keyB: string,
    boldB: number,
    affB: FactionId | null,
    nowMin: number,
  ): number {
    const rA = this.falloutReaction(keyA, keyB, boldA, affA, nowMin);
    const rB = this.falloutReaction(keyB, keyA, boldB, affB, nowMin);
    if (rA.mode === "confront" || rB.mode === "confront") {
      return Math.max(rA.tensionBonus, rB.tensionBonus);
    }
    return 0;
  }

  /** Whether something with this id has been taken in already. */
  hasSeen(sourceId: string): boolean {
    return this.seenSourceIds.has(sourceId);
  }

  hasCarrier(holderKey: string, nowMin: number): boolean {
    for (let i = 0; i < this.packets.length; i++) {
      const p = this.packets[i]!;
      if (nowMin < p.expiresAtMin && p.carriers[holderKey]) return true;
    }
    return false;
  }

  getPackets(): readonly StreetWordPacket[] {
    return this.packets;
  }

  getBlockAftermath(): readonly BlockAftermathRecord[] {
    return this.blockAftermath;
  }

  getShopAvoidance(): readonly ShopAvoidanceRecord[] {
    return this.shopAvoidance;
  }

  getFalloutRecords(): readonly FalloutRecord[] {
    return this.fallout;
  }

  getLiveShopPressure(placeId: string): number {
    return this.liveShopPressure.get(placeId) ?? 0;
  }

  serialize(): StreetWordSnapshot {
    return {
      packets: this.packets.map((p) => ({
        ...p,
        actorIds: [...p.actorIds],
        carriers: Object.fromEntries(
          Object.entries(p.carriers).map(([k, v]) => [k, { ...v }]),
        ),
      })),
      blockAftermath: this.blockAftermath.map((a) => ({ ...a })),
      shopAvoidance: this.shopAvoidance.map((s) => ({
        ...s,
        namedNpcIds: [...s.namedNpcIds],
      })),
      fallout: this.fallout.map((f) => ({ ...f })),
    };
  }

  restore(snapshot: StreetWordSnapshot | undefined): void {
    if (!snapshot) return;
    this.packets.length = 0;
    this.blockAftermath.length = 0;
    this.shopAvoidance.length = 0;
    this.fallout.length = 0;
    this.seenSourceIds.clear();

    const seenPkt = new Set<string>();
    for (const p of snapshot.packets ?? []) {
      if (seenPkt.has(p.id)) continue;
      seenPkt.add(p.id);
      this.seenSourceIds.add(p.sourceSituationId);
      this.packets.push({
        ...p,
        actorIds: [...(p.actorIds ?? [])],
        carriers: Object.fromEntries(
          Object.entries(p.carriers ?? {}).map(([k, v]) => [k, { ...v }]),
        ),
      });
    }
    if (this.packets.length > MAX_WORD_PACKETS) {
      this.packets.splice(0, this.packets.length - MAX_WORD_PACKETS);
    }

    const seenAfter = new Set<string>();
    for (const a of snapshot.blockAftermath ?? []) {
      this.seenSourceIds.add(a.sourceId);
      if (seenAfter.has(a.id)) continue;
      seenAfter.add(a.id);
      this.blockAftermath.push({ ...a });
    }
    if (this.blockAftermath.length > MAX_BLOCK_AFTERMATH) {
      this.blockAftermath.splice(0, this.blockAftermath.length - MAX_BLOCK_AFTERMATH);
    }

    const seenAvoid = new Set<string>();
    for (const s of snapshot.shopAvoidance ?? []) {
      if (seenAvoid.has(s.id)) continue;
      seenAvoid.add(s.id);
      this.shopAvoidance.push({
        ...s,
        namedNpcIds: [...(s.namedNpcIds ?? [])],
      });
    }
    if (this.shopAvoidance.length > MAX_SHOP_AVOIDANCE) {
      this.shopAvoidance.splice(0, this.shopAvoidance.length - MAX_SHOP_AVOIDANCE);
    }

    const seenFallout = new Set<string>();
    for (const f of snapshot.fallout ?? []) {
      if (seenFallout.has(f.pairKey)) continue;
      seenFallout.add(f.pairKey);
      this.fallout.push({ ...f });
    }
    if (this.fallout.length > MAX_FALLOUT_RECORDS) {
      this.fallout.splice(0, this.fallout.length - MAX_FALLOUT_RECORDS);
    }
  }

  private upsertBlockAftermath(next: BlockAftermathRecord): void {
    const existing = this.blockAftermath.find(
      (a) => a.blockId === next.blockId && Math.hypot(a.x - next.x, a.z - next.z) < 20,
    );
    if (existing) {
      existing.peakHeat = Math.max(existing.peakHeat, next.peakHeat);
      existing.cornerSuppression = Math.max(existing.cornerSuppression, next.cornerSuppression);
      existing.radius = Math.max(existing.radius, next.radius);
      existing.startedAtMin = Math.max(existing.startedAtMin, next.startedAtMin);
      existing.expiresAtMin = Math.max(existing.expiresAtMin, next.expiresAtMin);
      if (next.kind === "shots") existing.kind = "shots";
      return;
    }
    this.blockAftermath.push(next);
    if (this.blockAftermath.length > MAX_BLOCK_AFTERMATH) {
      this.blockAftermath.shift();
    }
  }

  private upsertShopAvoidance(next: ShopAvoidanceRecord): void {
    const existing = this.shopAvoidance.find((s) => s.placeId === next.placeId);
    if (existing) {
      existing.severity = Math.max(existing.severity, next.severity);
      existing.startedAtMin = Math.max(existing.startedAtMin, next.startedAtMin);
      existing.expiresAtMin = Math.max(existing.expiresAtMin, next.expiresAtMin);
      if (next.reason === "shots_near_door" || existing.reason === "rough_loiterers") {
        existing.reason = next.reason;
      }
      for (const nid of next.namedNpcIds) {
        if (!existing.namedNpcIds.includes(nid)) existing.namedNpcIds.push(nid);
      }
      return;
    }
    this.shopAvoidance.push(next);
    if (this.shopAvoidance.length > MAX_SHOP_AVOIDANCE) {
      this.shopAvoidance.shift();
    }
  }

  private upsertFallout(next: FalloutRecord): void {
    const idx = this.fallout.findIndex((f) => f.pairKey === next.pairKey);
    if (idx >= 0) {
      this.fallout[idx] = next;
      return;
    }
    this.fallout.push(next);
    if (this.fallout.length > MAX_FALLOUT_RECORDS) {
      this.fallout.shift();
    }
  }
}
