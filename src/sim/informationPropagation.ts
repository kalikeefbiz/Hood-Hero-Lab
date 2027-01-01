import type { FactionId, ZoneId } from "../core/GameState";
import type { WorldEventDetails } from "../core/WorldEvents";
import type { GangWorldView } from "../systems/gang";
import type { BehavioralProfile } from "./agency/types";
import type { SimRelationshipCache } from "./relationships";
import type { GroupSession, SimNpcState } from "./types";

const MAX_RUMORS = 60;
const MAX_FEED_ITEMS = 60;
const MAX_NEWS_ITEMS = 40;
const MAX_SEEN_EVENTS = 300;

export type EventVisibility =
  | "private"
  | "local_witnesses"
  | "faction_internal"
  | "street_public"
  | "city_public";

export type InformationChannel = "rumor" | "activity_feed" | "news";

/**
 * Authoritative or fixture world event consumed by the BHWE Information
 * Propagation Engine. Gemini never resolves gameplay outcomes from this —
 * it strictly propagates knowledge and eligibility across the 3 channels.
 */
export interface StructuredSimWorldEvent {
  id: string;
  sourceEventId?: string;
  day: number;
  minuteOfDay: number;
  kind: WorldEventDetails["kind"];
  zone?: ZoneId;
  locationId?: string;
  title: string;
  summary: string;
  actorIds?: readonly string[];
  factionIds?: readonly FactionId[];
  visibility: EventVisibility;
  severity?: "minor" | "significant" | "major";
  /** True when the incident occurred in public view (e.g., transit station, street, storefront). */
  publicIncident?: boolean;
  /** Number of authoritative deaths (0 if none). */
  fatalities?: number;
  /** Number of authoritative arrests (0 if none). */
  arrests?: number;
  /** Optional authoritative faction-warfare escalation pair triggered by the event. */
  escalatesWarBetween?: readonly [FactionId, FactionId];
  /** Optional faction experiencing internal tension shift from this event. */
  internalTensionFaction?: FactionId;
  /**
   * When true, seeds a rumor ONLY for `initialHolderIds` and propagates between named NPCs
   * without ever writing to `activityFeed` or `news` (used by G6 Stage 5 street word).
   */
  streetWordOnly?: boolean;
  /** Explicit initial named NPC witnesses for `streetWordOnly` events. */
  initialHolderIds?: readonly string[];
}

export interface RumorHolderRecord {
  npcId: string;
  heardDay: number;
  heardMinute: number;
  hops: number;
  confidence: number;
  heardFromId: string | "witness" | "faction_wire";
}

export interface RumorPacket {
  id: string;
  sourceEventId: string;
  title: string;
  summary: string;
  kind: WorldEventDetails["kind"];
  zone?: ZoneId;
  locationId?: string;
  actorIds: string[];
  factionIds: FactionId[];
  visibility: EventVisibility;
  originDay: number;
  originMinute: number;
  holders: Record<string, RumorHolderRecord>;
  heardByPlayer: boolean;
  playerHeardFromId?: string;
  playerHeardDay?: number;
  playerHeardMinute?: number;
  /** When true, strictly NPC-to-NPC street word; never pushed to player activityFeed or news. */
  streetWordOnly?: boolean;
}

export type ActivityFeedRelevanceReason =
  | "player_hood"
  | "known_character"
  | "player_faction"
  | "faction_escalation"
  | "rumor_reached_player";

export interface ActivityFeedCandidate {
  id: string;
  sourceEventId: string;
  day: number;
  minuteOfDay: number;
  zone?: ZoneId;
  locationId?: string;
  title: string;
  summary: string;
  visibility: EventVisibility;
  relevanceReasons: ActivityFeedRelevanceReason[];
  deliveredViaRumor: boolean;
}

export type NewsCoverageReason =
  | "public_death"
  | "public_arrest"
  | "major_public_incident";

export interface NewsCoverageCandidate {
  id: string;
  sourceEventId: string;
  day: number;
  minuteOfDay: number;
  zone?: ZoneId;
  locationId?: string;
  headline: string;
  summary: string;
  reasons: NewsCoverageReason[];
}

export interface PlayerRelevanceContext {
  playerHood: ZoneId;
  playerFaction?: FactionId | null;
  knownCharacterIds?: readonly string[];
  setMemberIds?: readonly string[];
}

export interface InformationIngestionResult {
  ingested: boolean;
  rumorCreated?: RumorPacket;
  activityFeedCreated?: ActivityFeedCandidate;
  newsCreated?: NewsCoverageCandidate;
}

export interface InformationPropagationSnapshot {
  seenEventIds: string[];
  rumors: RumorPacket[];
  activityFeed: ActivityFeedCandidate[];
  news: NewsCoverageCandidate[];
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function inferVisibilityFromCodexEvent(
  ev: GangWorldView["worldEvents"][number],
): EventVisibility {
  const details = ev.world;
  if (!details) return "private";
  if (details.kind === "death" || details.kind === "arrest" || details.kind === "territory-change") {
    return "city_public";
  }
  if (details.kind === "faction-development") {
    return "street_public";
  }
  if (details.kind === "violence" || details.kind === "disturbance" || details.kind === "crime") {
    return details.locationId ? "street_public" : "local_witnesses";
  }
  return "local_witnesses";
}

/**
 * Event-driven BHWE World Information Propagation Engine.
 *
 * Extends existing `WorldEvent` ingestion to support three distinct channels:
 * 1. Rumors — spreading through NPC relationships, kinship, co-presence, and street intel.
 * 2. Activity feed — significant developments relevant to the player.
 * 3. News — specialized public coverage for public deaths, arrests, and major public incidents.
 *
 * Strictly non-authoritative: never mutates `GameState` or resolves gameplay consequences,
 * and never leaks `"private"` incidents indiscriminately.
 */
export class InformationPropagationEngine {
  private readonly seenEventIds = new Set<string>();
  private readonly seenEventOrder: string[] = [];
  private readonly rumors: RumorPacket[] = [];
  private readonly activityFeed: ActivityFeedCandidate[] = [];
  private readonly news: NewsCoverageCandidate[] = [];

  private rememberEvent(id: string): void {
    if (this.seenEventIds.has(id)) return;
    this.seenEventIds.add(id);
    this.seenEventOrder.push(id);
    if (this.seenEventOrder.length > MAX_SEEN_EVENTS) {
      const oldest = this.seenEventOrder.shift();
      if (oldest) this.seenEventIds.delete(oldest);
    }
  }

  getRumors(): readonly RumorPacket[] {
    return this.rumors;
  }

  getActivityFeed(): readonly ActivityFeedCandidate[] {
    return this.activityFeed;
  }

  getNews(): readonly NewsCoverageCandidate[] {
    return this.news;
  }

  getNpcKnownRumors(npcId: string): RumorPacket[] {
    return this.rumors.filter((r) => Boolean(r.holders[npcId]));
  }

  /** Adds a named NPC as a holder on an existing rumor packet (e.g. when hearing street word on the block). */
  addHolderToRumor(
    sourceEventId: string,
    npcId: string,
    day: number,
    minuteOfDay: number,
    hops: number,
    confidence: number,
    heardFromId = "witness",
  ): boolean {
    const rumor = this.rumors.find((r) => r.sourceEventId === sourceEventId);
    if (!rumor || rumor.holders[npcId]) return false;
    rumor.holders[npcId] = {
      npcId,
      heardDay: day,
      heardMinute: round2(minuteOfDay),
      hops,
      confidence: round2(confidence),
      heardFromId,
    };
    return true;
  }

  /**
   * Adapts and ingests Codex's `GangWorldView.worldEvents` without duplicating
   * already-seen events.
   */
  ingestGangWorldEvents(
    world: Pick<GangWorldView, "worldEvents" | "time">,
    profiles: ReadonlyMap<string, BehavioralProfile>,
    playerCtx: PlayerRelevanceContext,
  ): InformationIngestionResult[] {
    const results: InformationIngestionResult[] = [];
    for (const ev of world.worldEvents) {
      const details = ev.world;
      if (!details) continue;
      const structured: StructuredSimWorldEvent = {
        id: ev.id,
        sourceEventId: details.sourceEventId ?? ev.id,
        day: world.time.day,
        minuteOfDay: world.time.minuteOfDay,
        kind: details.kind,
        zone: details.zone,
        locationId: details.locationId,
        title: ev.title ?? `World ${details.kind}`,
        summary: ev.text ?? ev.title ?? `World ${details.kind}`,
        actorIds: details.actorIds
          ? [...details.actorIds]
          : details.subjectId
            ? [details.subjectId]
            : [...ev.actors],
        factionIds: details.factionIds
          ? [...details.factionIds]
          : [
              ...(details.controller ? [details.controller] : []),
              ...(details.previousController ? [details.previousController] : []),
            ],
        visibility: details.visibility ?? inferVisibilityFromCodexEvent(ev),
        severity:
          details.severity ??
          (details.kind === "death" || details.kind === "territory-change"
            ? "major"
            : details.kind === "arrest" ||
                details.kind === "violence" ||
                details.kind === "faction-development"
              ? "significant"
              : "minor"),
        publicIncident:
          details.publicIncident ??
          (details.kind === "death" ||
            details.kind === "arrest" ||
            details.kind === "territory-change" ||
            Boolean(details.locationId)),
        fatalities: details.fatalities ?? (details.kind === "death" ? 1 : 0),
        arrests: details.arrests ?? (details.kind === "arrest" ? 1 : 0),
        ...(details.escalatesWarBetween
          ? { escalatesWarBetween: details.escalatesWarBetween }
          : {}),
      };
      const res = this.ingestEvent(structured, profiles, playerCtx);
      if (res.ingested) results.push(res);
    }
    return results;
  }

  /**
   * Event-driven ingestion of a single authoritative or fixture world event.
   * Respects privacy boundaries and channel eligibility rules strictly.
   */
  ingestEvent(
    event: StructuredSimWorldEvent,
    profiles: ReadonlyMap<string, BehavioralProfile>,
    playerCtx: PlayerRelevanceContext,
  ): InformationIngestionResult {
    const dedupKey = event.id;
    if (this.seenEventIds.has(dedupKey)) {
      return { ingested: false };
    }
    this.rememberEvent(dedupKey);

    // Strictly respect privacy: private incidents never leak into rumors, feed, or news.
    if (event.visibility === "private") {
      return { ingested: true };
    }

    const sourceEventId = event.sourceEventId ?? event.id;
    const actorIds = [...(event.actorIds ?? [])];
    const factionIds = [...(event.factionIds ?? [])];

    // 1. Seed Rumor channel (for non-private events).
    let rumorCreated: RumorPacket | undefined;
    const existingRumor = this.rumors.find((r) => r.sourceEventId === sourceEventId);
    if (!existingRumor) {
      const holders: Record<string, RumorHolderRecord> = {};

      if (event.streetWordOnly) {
        for (const npcId of event.initialHolderIds ?? []) {
          if (!profiles.has(npcId)) continue;
          holders[npcId] = {
            npcId,
            heardDay: event.day,
            heardMinute: round2(event.minuteOfDay),
            hops: 0,
            confidence: 0.92,
            heardFromId: "witness",
          };
        }
      } else {
        for (const [npcId, profile] of profiles) {
          const isActor = actorIds.includes(npcId);
          const isBondedKin = profile.familyRelations.some((f) => actorIds.includes(f.characterId));
          const sameFaction =
            profile.affiliation !== null && factionIds.includes(profile.affiliation);
          const inZone = event.zone !== undefined && profile.homeZone === event.zone;

          if (isActor) {
            holders[npcId] = {
              npcId,
              heardDay: event.day,
              heardMinute: round2(event.minuteOfDay),
              hops: 0,
              confidence: 1,
              heardFromId: "witness",
            };
          } else if (
            (event.visibility === "faction_internal" || event.visibility === "street_public" || event.visibility === "city_public") &&
            (sameFaction || isBondedKin)
          ) {
            holders[npcId] = {
              npcId,
              heardDay: event.day,
              heardMinute: round2(event.minuteOfDay),
              hops: 1,
              confidence: isBondedKin ? 0.94 : 0.88,
              heardFromId: "faction_wire",
            };
          } else if (
            (event.visibility === "street_public" || event.visibility === "city_public") &&
            inZone &&
            (profile.intelGatheringBias ?? 0) >= 0.65
          ) {
            holders[npcId] = {
              npcId,
              heardDay: event.day,
              heardMinute: round2(event.minuteOfDay),
              hops: 1,
              confidence: 0.84,
              heardFromId: "witness",
            };
          }
        }
      }

      rumorCreated = {
        id: `rumor:${sourceEventId}`,
        sourceEventId,
        title: event.title,
        summary: event.summary,
        kind: event.kind,
        zone: event.zone,
        locationId: event.locationId,
        actorIds,
        factionIds,
        visibility: event.visibility,
        originDay: event.day,
        originMinute: round2(event.minuteOfDay),
        holders,
        heardByPlayer: false,
        ...(event.streetWordOnly ? { streetWordOnly: true } : {}),
      };
      this.rumors.push(rumorCreated);
      if (this.rumors.length > MAX_RUMORS) {
        // Talk about a street argument goes before news that matters to the story.
        const talk = this.rumors.findIndex((r) => r.streetWordOnly);
        this.rumors.splice(Math.max(0, talk), 1);
      }
    }

    // Street-word rumors move strictly between NPCs and never push unseen street chatter to player feed or news.
    if (event.streetWordOnly) {
      return {
        ingested: true,
        rumorCreated,
      };
    }

    // 2. Evaluate Activity Feed eligibility (significant developments relevant to the player).
    let activityFeedCreated: ActivityFeedCandidate | undefined;
    const relevanceReasons: ActivityFeedRelevanceReason[] = [];
    const knownSet = new Set([
      ...(playerCtx.knownCharacterIds ?? []),
      ...(playerCtx.setMemberIds ?? []),
    ]);

    if (event.zone && event.zone === playerCtx.playerHood) {
      relevanceReasons.push("player_hood");
    }
    if (actorIds.some((id) => knownSet.has(id))) {
      relevanceReasons.push("known_character");
    }
    if (playerCtx.playerFaction && factionIds.includes(playerCtx.playerFaction)) {
      relevanceReasons.push("player_faction");
    }
    if (event.escalatesWarBetween || event.kind === "faction-development" || event.kind === "territory-change") {
      relevanceReasons.push("faction_escalation");
    }

    const isSignificant =
      event.severity === "significant" ||
      event.severity === "major" ||
      Boolean(event.escalatesWarBetween) ||
      event.kind === "death" ||
      event.kind === "arrest" ||
      event.kind === "territory-change" ||
      event.kind === "faction-development";

    const canDirectlyFeedPlayer =
      event.visibility !== "faction_internal" ||
      (playerCtx.playerFaction !== null &&
        playerCtx.playerFaction !== undefined &&
        factionIds.includes(playerCtx.playerFaction));

    if (
      isSignificant &&
      relevanceReasons.length > 0 &&
      canDirectlyFeedPlayer &&
      !this.activityFeed.some((f) => f.sourceEventId === sourceEventId)
    ) {
      activityFeedCreated = {
        id: `feed:${sourceEventId}`,
        sourceEventId,
        day: event.day,
        minuteOfDay: round2(event.minuteOfDay),
        zone: event.zone,
        locationId: event.locationId,
        title: event.title,
        summary: event.summary,
        visibility: event.visibility,
        relevanceReasons,
        deliveredViaRumor: false,
      };
      this.activityFeed.push(activityFeedCreated);
      if (this.activityFeed.length > MAX_FEED_ITEMS) {
        this.activityFeed.splice(0, this.activityFeed.length - MAX_FEED_ITEMS);
      }
    }

    // 3. Evaluate specialized News coverage eligibility:
    // ONLY public incidents involving deaths, arrests, or major public incidents (not private or non-fatal/non-arrest street confrontations).
    let newsCreated: NewsCoverageCandidate | undefined;
    const newsReasons: NewsCoverageReason[] = [];
    const hasDeath = event.kind === "death" || (event.fatalities ?? 0) > 0;
    const hasArrest = event.kind === "arrest" || (event.arrests ?? 0) > 0;
    const isPublic =
      event.publicIncident === true ||
      event.visibility === "city_public" ||
      (event.visibility === "street_public" && (hasDeath || hasArrest));

    if (isPublic && hasDeath) {
      newsReasons.push("public_death");
    }
    if (isPublic && hasArrest) {
      newsReasons.push("public_arrest");
    }
    if (
      event.visibility === "city_public" &&
      event.severity === "major" &&
      event.publicIncident === true &&
      !hasDeath &&
      !hasArrest
    ) {
      newsReasons.push("major_public_incident");
    }

    if (
      newsReasons.length > 0 &&
      !this.news.some((n) => n.sourceEventId === sourceEventId)
    ) {
      newsCreated = {
        id: `news:${sourceEventId}`,
        sourceEventId,
        day: event.day,
        minuteOfDay: round2(event.minuteOfDay),
        zone: event.zone,
        locationId: event.locationId,
        headline: event.title,
        summary: event.summary,
        reasons: newsReasons,
      };
      this.news.push(newsCreated);
      if (this.news.length > MAX_NEWS_ITEMS) {
        this.news.splice(0, this.news.length - MAX_NEWS_ITEMS);
      }
    }

    return {
      ingested: true,
      rumorCreated,
      activityFeedCreated,
      newsCreated,
    };
  }

  /**
   * Advances rumor spread by one deterministic hop across active `GroupSession`s,
   * directed NPC relationships (`trust >= 12` or family), and high street-intel
   * gatherers. When a rumor reaches an NPC known to the player, marks `heardByPlayer`
   * and surfaces an Activity Feed update if not already present.
   */
  propagateStep(options: {
    day: number;
    minuteOfDay: number;
    npcs: readonly SimNpcState[];
    profiles: ReadonlyMap<string, BehavioralProfile>;
    sessions: readonly GroupSession[];
    relationships: SimRelationshipCache;
    playerCtx: PlayerRelevanceContext;
  }): { newTransfers: number; playerUpdates: number } {
    let newTransfers = 0;
    let playerUpdates = 0;

    const knownByPlayer = new Set([
      ...(options.playerCtx.knownCharacterIds ?? []),
      ...(options.playerCtx.setMemberIds ?? []),
    ]);

    // Build fast co-presence adjacency from active GroupSessions.
    const coPresent = new Map<string, Set<string>>();
    for (const session of options.sessions) {
      const ids = session.participants.map((p) => p.npcId);
      for (const a of ids) {
        let set = coPresent.get(a);
        if (!set) {
          set = new Set();
          coPresent.set(a, set);
        }
        for (const b of ids) {
          if (a !== b) set.add(b);
        }
      }
    }

    for (const rumor of this.rumors) {
      if (rumor.visibility === "private") continue;
      const currentHolders = Object.keys(rumor.holders);
      if (currentHolders.length === 0) continue;

      const newlyAdded: RumorHolderRecord[] = [];

      for (const [targetId, targetProfile] of options.profiles) {
        if (rumor.holders[targetId]) continue;

        // Enforce faction_internal scope: only spreads to faction members or bonded kin of actors.
        if (rumor.visibility === "faction_internal") {
          const allowed =
            (targetProfile.affiliation !== null &&
              rumor.factionIds.includes(targetProfile.affiliation)) ||
            targetProfile.familyRelations.some((f) => rumor.actorIds.includes(f.characterId));
          if (!allowed) continue;
        }

        let bestSource: { id: string; hops: number; confidence: number } | null = null;
        const intelBoost = targetProfile.intelGatheringBias ?? 0.4;

        for (const holderId of currentHolders) {
          const holderRec = rumor.holders[holderId]!;
          if (holderRec.hops >= 4 || holderRec.confidence < 0.45) continue;

          const rel = options.relationships.getRelationship(holderId, targetId);
          const isFamily = targetProfile.familyRelations.some((f) => f.characterId === holderId);
          const isCoPresent = coPresent.get(holderId)?.has(targetId) ?? false;
          const hasTrust = rel !== null && rel.trust >= 12 && rel.grievance < 20;
          const isIntelPickup = intelBoost >= 0.75 && (isCoPresent || (rel !== null && rel.trust >= 5));

          if (isFamily || isCoPresent || hasTrust || isIntelPickup) {
            const decay = isFamily ? 0.95 : isIntelPickup ? 0.92 : 0.85;
            const nextConf = round2(holderRec.confidence * decay);
            if (!bestSource || nextConf > bestSource.confidence) {
              bestSource = {
                id: holderId,
                hops: holderRec.hops + 1,
                confidence: nextConf,
              };
            }
          }
        }

        if (bestSource) {
          newlyAdded.push({
            npcId: targetId,
            heardDay: options.day,
            heardMinute: round2(options.minuteOfDay),
            hops: bestSource.hops,
            confidence: bestSource.confidence,
            heardFromId: bestSource.id,
          });
        }
      }

      for (const rec of newlyAdded) {
        rumor.holders[rec.npcId] = rec;
        newTransfers += 1;
      }

      // Check if rumor reaches the player through any known contact / Set member.
      // Street-word rumors stay strictly NPC-to-NPC and never push unseen street chatter into activityFeed.
      if (!rumor.heardByPlayer && !rumor.streetWordOnly) {
        const contactHolder = Object.values(rumor.holders).find((h) => {
          if (!knownByPlayer.has(h.npcId)) return false;
          const p = options.profiles.get(h.npcId);
          if (rumor.visibility === "faction_internal") {
            return (
              options.playerCtx.playerFaction !== null &&
              options.playerCtx.playerFaction !== undefined &&
              rumor.factionIds.includes(options.playerCtx.playerFaction)
            );
          }
          return (p?.intelGatheringBias ?? 0.4) >= 0.4 || h.hops <= 2;
        });

        if (contactHolder) {
          rumor.heardByPlayer = true;
          rumor.playerHeardFromId = contactHolder.npcId;
          rumor.playerHeardDay = options.day;
          rumor.playerHeardMinute = round2(options.minuteOfDay);
          playerUpdates += 1;

          const existingFeed = this.activityFeed.find(
            (f) => f.sourceEventId === rumor.sourceEventId,
          );
          if (existingFeed) {
            if (!existingFeed.relevanceReasons.includes("rumor_reached_player")) {
              existingFeed.relevanceReasons.push("rumor_reached_player");
            }
          } else {
            this.activityFeed.push({
              id: `feed:rumor:${rumor.sourceEventId}`,
              sourceEventId: rumor.sourceEventId,
              day: options.day,
              minuteOfDay: round2(options.minuteOfDay),
              zone: rumor.zone,
              locationId: rumor.locationId,
              title: rumor.title,
              summary: rumor.summary,
              visibility: rumor.visibility,
              relevanceReasons: ["rumor_reached_player"],
              deliveredViaRumor: true,
            });
            if (this.activityFeed.length > MAX_FEED_ITEMS) {
              this.activityFeed.splice(0, this.activityFeed.length - MAX_FEED_ITEMS);
            }
          }
        }
      }
    }

    return { newTransfers, playerUpdates };
  }

  serialize(): InformationPropagationSnapshot {
    return {
      seenEventIds: [...this.seenEventOrder],
      rumors: this.rumors.map((r) => ({
        ...r,
        actorIds: [...r.actorIds],
        factionIds: [...r.factionIds],
        holders: Object.fromEntries(
          Object.entries(r.holders).map(([k, v]) => [k, { ...v }]),
        ),
      })),
      activityFeed: this.activityFeed.map((f) => ({
        ...f,
        relevanceReasons: [...f.relevanceReasons],
      })),
      news: this.news.map((n) => ({
        ...n,
        reasons: [...n.reasons],
      })),
    };
  }

  restore(snapshot: InformationPropagationSnapshot | undefined): void {
    if (!snapshot) return;
    this.seenEventIds.clear();
    this.seenEventOrder.length = 0;
    for (const id of snapshot.seenEventIds ?? []) {
      this.rememberEvent(id);
    }
    this.rumors.length = 0;
    for (const r of snapshot.rumors ?? []) {
      this.rumors.push({
        ...r,
        actorIds: [...(r.actorIds ?? [])],
        factionIds: [...(r.factionIds ?? [])],
        holders: Object.fromEntries(
          Object.entries(r.holders ?? {}).map(([k, v]) => [k, { ...v }]),
        ),
      });
    }
    this.activityFeed.length = 0;
    for (const f of snapshot.activityFeed ?? []) {
      this.activityFeed.push({
        ...f,
        relevanceReasons: [...(f.relevanceReasons ?? [])],
      });
    }
    this.news.length = 0;
    for (const n of snapshot.news ?? []) {
      this.news.push({
        ...n,
        reasons: [...(n.reasons ?? [])],
      });
    }
  }
}
