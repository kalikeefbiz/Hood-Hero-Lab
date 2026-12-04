import { player, type FactionId, type GameEvent, type GameState, type ID, type ZoneId } from "../core/GameState";
import type { InformationPropagationSnapshot } from "../sim/informationPropagation";

export type ChannelVisibility =
  | "private"
  | "local_witnesses"
  | "faction_internal"
  | "street_public"
  | "city_public";

export interface AuthoritativeRumorEntry {
  id: ID;
  sourceEventId: ID;
  day: number;
  zone?: ZoneId;
  locationId?: ID;
  title: string;
  text: string;
  visibility: ChannelVisibility;
  knownByPlayer: boolean;
  heardFromId?: ID;
  heardDay?: number;
}

export interface AuthoritativeActivityEntry {
  id: ID;
  sourceEventId: ID;
  day: number;
  zone?: ZoneId;
  locationId?: ID;
  title: string;
  text: string;
  relevanceReasons: string[];
  deliveredViaRumor: boolean;
  acknowledged: boolean;
}

export interface AuthoritativeNewsEntry {
  id: ID;
  sourceEventId: ID;
  day: number;
  zone?: ZoneId;
  locationId?: ID;
  headline: string;
  summary: string;
  reasons: ("public_death" | "public_arrest" | "major_public_incident")[];
}

export interface PersistedInformationState {
  rumors: AuthoritativeRumorEntry[];
  activityFeed: AuthoritativeActivityEntry[];
  news: AuthoritativeNewsEntry[];
  publishedEventIds: ID[];
}

const MAX_CHANNEL_ITEMS = 60;
const MAX_PUBLISHED_IDS = 300;

export function newInformationState(): PersistedInformationState {
  return {
    rumors: [],
    activityFeed: [],
    news: [],
    publishedEventIds: [],
  };
}

export function informationOf(s: GameState): PersistedInformationState {
  if (!s.channels) {
    s.channels = newInformationState();
  }
  return s.channels;
}

function rememberPublished(channels: PersistedInformationState, key: ID): void {
  if (channels.publishedEventIds.includes(key)) return;
  channels.publishedEventIds.push(key);
  if (channels.publishedEventIds.length > MAX_PUBLISHED_IDS) {
    channels.publishedEventIds.splice(
      0,
      channels.publishedEventIds.length - MAX_PUBLISHED_IDS,
    );
  }
}

function trimChannel<T>(arr: T[]): void {
  if (arr.length > MAX_CHANNEL_ITEMS) {
    arr.splice(0, arr.length - MAX_CHANNEL_ITEMS);
  }
}

/**
 * Publishes a single authoritative `GameEvent` into the three player-facing
 * information channels (Street Rumors, Activity Feed, Stixx City News) while
 * strictly enforcing visibility, player relevance, and deduplication.
 */
export function publishWorldEventToChannels(
  s: GameState,
  event: GameEvent,
): {
  rumorAdded: boolean;
  activityAdded: boolean;
  newsAdded: boolean;
} {
  const channels = informationOf(s);
  const details = event.world;
  if (!details) {
    return { rumorAdded: false, activityAdded: false, newsAdded: false };
  }

  const sourceEventId = details.sourceEventId ?? event.id;
  if (channels.publishedEventIds.includes(sourceEventId)) {
    return { rumorAdded: false, activityAdded: false, newsAdded: false };
  }

  const visibility: ChannelVisibility =
    details.visibility ??
    (details.kind === "death" ||
    details.kind === "arrest" ||
    details.kind === "territory-change"
      ? "city_public"
      : details.kind === "faction-development"
        ? "street_public"
        : details.locationId
          ? "street_public"
          : "private");

  rememberPublished(channels, sourceEventId);

  // Private incidents NEVER leak into rumors, activity feed, or news.
  if (visibility === "private") {
    return { rumorAdded: false, activityAdded: false, newsAdded: false };
  }

  const p = player(s);
  const actors = details.actorIds ?? event.actors;
  const factions: readonly FactionId[] = details.factionIds ?? [
    ...(event.factionId ? [event.factionId] : []),
    ...(details.controller ? [details.controller] : []),
  ];

  const title = event.title ?? `City ${details.kind}`;
  const text = event.text;

  let rumorAdded = false;
  let activityAdded = false;
  let newsAdded = false;

  // 1. Street Rumor channel (seeded; knownByPlayer starts false unless player directly observed it).
  if (!channels.rumors.some((r) => r.sourceEventId === sourceEventId)) {
    const playerObserved = event.observedBy.includes(s.playerId);
    channels.rumors.push({
      id: `rumor:${sourceEventId}`,
      sourceEventId,
      day: event.day,
      ...(details.zone ? { zone: details.zone } : {}),
      ...(details.locationId ? { locationId: details.locationId } : {}),
      title,
      text,
      visibility,
      knownByPlayer: playerObserved,
      ...(playerObserved ? { heardDay: event.day } : {}),
    });
    trimChannel(channels.rumors);
    rumorAdded = true;
  }

  // 2. Activity Feed channel (significant developments relevant to the player).
  const relevanceReasons: string[] = [];
  if (details.zone && details.zone === p.home) {
    relevanceReasons.push("player_hood");
  }
  if (
    actors.some(
      (id) => p.known.includes(id) || p.connections.includes(id) || s.crew.members.includes(id),
    )
  ) {
    relevanceReasons.push("known_character");
  }
  if (p.affiliation && factions.includes(p.affiliation)) {
    relevanceReasons.push("player_faction");
  }
  if (
    details.escalatesWarBetween ||
    details.kind === "faction-development" ||
    details.kind === "territory-change"
  ) {
    relevanceReasons.push("faction_escalation");
  }

  const isSignificant =
    details.severity === "significant" ||
    details.severity === "major" ||
    Boolean(details.escalatesWarBetween) ||
    details.kind === "death" ||
    details.kind === "arrest" ||
    details.kind === "faction-development" ||
    details.kind === "territory-change";

  const allowedForPlayerFeed =
    visibility !== "faction_internal" ||
    (p.affiliation !== null && factions.includes(p.affiliation));

  if (
    isSignificant &&
    relevanceReasons.length > 0 &&
    allowedForPlayerFeed &&
    !channels.activityFeed.some((f) => f.sourceEventId === sourceEventId)
  ) {
    channels.activityFeed.push({
      id: `feed:${sourceEventId}`,
      sourceEventId,
      day: event.day,
      ...(details.zone ? { zone: details.zone } : {}),
      ...(details.locationId ? { locationId: details.locationId } : {}),
      title,
      text,
      relevanceReasons,
      deliveredViaRumor: false,
      acknowledged: false,
    });
    trimChannel(channels.activityFeed);
    activityAdded = true;
  }

  // 3. Stixx City News channel (strictly public deaths, public arrests, or major city-public incidents).
  const newsReasons: ("public_death" | "public_arrest" | "major_public_incident")[] = [];
  const hasDeath = details.kind === "death" || (details.fatalities ?? 0) > 0;
  const hasArrest = details.kind === "arrest" || (details.arrests ?? 0) > 0;
  const isPublic =
    details.publicIncident === true ||
    visibility === "city_public" ||
    (visibility === "street_public" && (hasDeath || hasArrest));

  if (isPublic && hasDeath) newsReasons.push("public_death");
  if (isPublic && hasArrest) newsReasons.push("public_arrest");
  if (
    visibility === "city_public" &&
    details.severity === "major" &&
    details.publicIncident === true &&
    !hasDeath &&
    !hasArrest
  ) {
    newsReasons.push("major_public_incident");
  }

  if (
    newsReasons.length > 0 &&
    !channels.news.some((n) => n.sourceEventId === sourceEventId)
  ) {
    channels.news.push({
      id: `news:${sourceEventId}`,
      sourceEventId,
      day: event.day,
      ...(details.zone ? { zone: details.zone } : {}),
      ...(details.locationId ? { locationId: details.locationId } : {}),
      headline: title,
      summary: text,
      reasons: newsReasons,
    });
    trimChannel(channels.news);
    newsAdded = true;
  }

  return { rumorAdded, activityAdded, newsAdded };
}

/**
 * Synchronizes simulation-side `InformationPropagationEngine` rumor delivery
 * into authoritative `GameState.channels` without bypassing privacy rules or
 * creating duplicate entries.
 */
export function syncSimInformationToCampaign(
  s: GameState,
  simInfo: InformationPropagationSnapshot,
): { rumorsLearnedByPlayer: number; feedUpdates: number } {
  const channels = informationOf(s);
  const p = player(s);
  let rumorsLearnedByPlayer = 0;
  let feedUpdates = 0;

  for (const simRumor of simInfo.rumors) {
    if (simRumor.visibility === "private") continue;
    if (
      simRumor.visibility === "faction_internal" &&
      (!p.affiliation || !simRumor.factionIds.includes(p.affiliation))
    ) {
      continue;
    }

    let entry = channels.rumors.find(
      (r) => r.sourceEventId === simRumor.sourceEventId,
    );
    if (!entry) {
      entry = {
        id: `rumor:${simRumor.sourceEventId}`,
        sourceEventId: simRumor.sourceEventId,
        day: simRumor.originDay,
        ...(simRumor.zone ? { zone: simRumor.zone } : {}),
        ...(simRumor.locationId ? { locationId: simRumor.locationId } : {}),
        title: simRumor.title,
        text: simRumor.summary,
        visibility: simRumor.visibility,
        knownByPlayer: false,
      };
      channels.rumors.push(entry);
      trimChannel(channels.rumors);
    }

    if (simRumor.heardByPlayer && !entry.knownByPlayer) {
      entry.knownByPlayer = true;
      if (simRumor.playerHeardFromId) entry.heardFromId = simRumor.playerHeardFromId;
      entry.heardDay = simRumor.playerHeardDay ?? s.day;
      rumorsLearnedByPlayer += 1;

      const existingFeed = channels.activityFeed.find(
        (f) => f.sourceEventId === simRumor.sourceEventId,
      );
      if (existingFeed) {
        if (!existingFeed.relevanceReasons.includes("rumor_reached_player")) {
          existingFeed.relevanceReasons.push("rumor_reached_player");
        }
      } else {
        channels.activityFeed.push({
          id: `feed:${simRumor.sourceEventId}`,
          sourceEventId: simRumor.sourceEventId,
          day: simRumor.playerHeardDay ?? s.day,
          ...(simRumor.zone ? { zone: simRumor.zone } : {}),
          ...(simRumor.locationId ? { locationId: simRumor.locationId } : {}),
          title: simRumor.title,
          text: simRumor.summary,
          relevanceReasons: ["rumor_reached_player"],
          deliveredViaRumor: true,
          acknowledged: false,
        });
        trimChannel(channels.activityFeed);
        feedUpdates += 1;
      }
    }
  }

  return { rumorsLearnedByPlayer, feedUpdates };
}

/**
 * Marks Activity Feed entries as read once the player has seen them. Returns a new state (the
 * input is untouched); unknown ids are ignored, and nothing changes when every entry is already
 * read, so callers can compare by reference.
 */
export function acknowledgeActivityFeed(s: GameState, ids: readonly ID[]): GameState {
  const feed = s.channels?.activityFeed ?? [];
  const wanted = new Set(ids);
  if (!feed.some((f) => wanted.has(f.id) && !f.acknowledged)) return s;
  const next = structuredClone(s);
  for (const f of informationOf(next).activityFeed) if (wanted.has(f.id)) f.acknowledged = true;
  return next;
}
