import { locationById } from "../board/locations";
import type { FactionId, GameState, ID, ZoneId } from "./GameState";

export interface WorldEventDetails {
  kind:
    | "crime"
    | "disturbance"
    | "violence"
    | "injury"
    | "death"
    | "arrest"
    | "release"
    | "faction-development"
    | "territory-change";
  zone?: ZoneId;
  locationId?: ID;
  subjectId?: ID;
  /** Transient street participants cannot be campaign character references. */
  streetEncounter?: { opponent: string; action: "fight" | "shot" };
  sourceEventId?: ID;
  transition?:
    | "hospital-admission"
    | "hospital-discharge"
    | "custody-start"
    | "custody-end";
  previousController?: FactionId | null;
  controller?: FactionId | null;
  /** Optional participating character IDs beyond subjectId (e.g., Quanny & Baby Canon). */
  actorIds?: readonly ID[];
  /** Optional involved faction IDs for political/information propagation. */
  factionIds?: readonly FactionId[];
  /** Disclosure scope controlling 3-channel information propagation. */
  visibility?:
    | "private"
    | "local_witnesses"
    | "faction_internal"
    | "street_public"
    | "city_public";
  severity?: "minor" | "significant" | "major";
  publicIncident?: boolean;
  fatalities?: number;
  arrests?: number;
  /** Optional faction pair transitioned into active warfare by this authoritative event. */
  escalatesWarBetween?: readonly [FactionId, FactionId];
  /** Suppresses generic local commotion presentation for off-screen narrative events. */
  suppressLocalCommotion?: boolean;
}

export function eventPlace(
  locationId?: string,
): Pick<WorldEventDetails, "zone" | "locationId"> {
  const location =
    locationId === undefined ? undefined : locationById(locationId);
  return location ? { locationId: location.id, zone: location.zone } : {};
}

export function eventCause(s: GameState, sourceEventId: string) {
  const source = s.events.find((event) => event.id === sourceEventId);
  if (!source) return {};
  const { zone, locationId } = source.world ?? {};
  return {
    sourceEventId,
    ...(zone ? { zone } : {}),
    ...(locationId ? { locationId } : {}),
  };
}
