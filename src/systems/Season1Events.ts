import { record } from "../core/EventLog";
import type { GameEvent, GameState } from "../core/GameState";
import { eventPlace } from "../core/WorldEvents";
import { publishWorldEventToChannels } from "./InformationChannels";
import { politicsOf, setPoliticalStance } from "./FactionDiplomacy";

export const STATION_INCIDENT_LOCATION_ID = "nawf.el-station" as const;

/**
 * Deterministic flexible Week 2 trigger day (Day 8, 9, or 10) derived from the
 * campaign seed. Resolves unavoidably on the first day >= targetDay.
 */
export function stationIncidentTargetDay(s: GameState): number {
  const persisted = politicsOf(s).stationIncident.targetDay;
  if (typeof persisted === "number" && persisted >= 8 && persisted <= 14) {
    return persisted;
  }
  return 9;
}

/**
 * Authoritative Season 1 — Week 2 · The Station Incident.
 *
 * Canon contract (docs/design/SEASON_1.md & docs/CANON_BIBLE.md):
 * - Unavoidable off-screen confrontation between Quanny and Baby Canon at Nawf Ave Station.
 * - Player cannot prevent, witness, or participate.
 * - Neither character is killed or arrested during the incident.
 * - Advances Blocc Boys–Gabriel's Angels hostility into sustained warfare (`active-war`).
 * - Blips and Mudgang are NOT automatically drawn into the conflict.
 * - Resolves strictly once per campaign and persists across saves.
 * - Emits one structured authoritative WorldEvent for BHWE information propagation.
 */
export function advanceSeason1Events(s: GameState): GameEvent | null {
  const politics = politicsOf(s);
  if (politics.stationIncident.resolved) return null;
  if (s.day < stationIncidentTargetDay(s)) return null;

  const quanny = s.characters.quanny;
  const babyCanon = s.characters.babycanon;
  if (!quanny || !babyCanon) return null;

  // Preserve both participants: neither dies nor is arrested during the incident.
  const place = eventPlace(STATION_INCIDENT_LOCATION_ID);
  const event = record(
    s,
    "city",
    "Quanny and Baby Canon had an altercation at Nawf Ave Station. Tensions between the Blocc Boys and Gabriel’s Angels escalate.",
    ["quanny", "babycanon"],
    // Off-screen: player does NOT witness or participate directly.
    ["quanny", "babycanon"],
    {
      importance: "major",
      title: "Altercation at Nawf Ave Station",
      factionId: "blocks",
      presentationKey: "season1:station-incident",
      world: {
        kind: "faction-development",
        ...place,
        subjectId: "quanny",
        actorIds: ["quanny", "babycanon"],
        factionIds: ["blocks", "angels"],
        visibility: "street_public",
        severity: "significant",
        publicIncident: true,
        fatalities: 0,
        arrests: 0,
        escalatesWarBetween: ["blocks", "angels"],
        suppressLocalCommotion: true,
      },
    },
  );

  // Transition Blocc Boys–Angels into sustained warfare without drawing in Blips or Mudgang.
  setPoliticalStance(s, "blocks", "angels", "active-war", {
    sourceEventId: event.id,
  });

  politics.stationIncident = {
    resolved: true,
    resolvedDay: s.day,
    eventId: event.id,
    participants: ["quanny", "babycanon"],
    locationId: STATION_INCIDENT_LOCATION_ID,
  };

  // A ride can cross dawn before booking. Later arrests must not reopen a canceled job.
  const cruise = s.neighbors?.cruise;
  if (cruise?.status === "on" && s.police?.calls.some(c => c.contact?.phase === "transport"))
    cruise.inTransitAtIncident = true;

  // Publish into authoritative 3-channel information system (rumors + activity feed; 0 news items).
  publishWorldEventToChannels(s, event);
  return event;
}
