import { SOUTHSIDE_RESIDENTS } from "../content/southsideResidents";
import { COURT, LOT, MEGA_LOT_HOURS, TOWERS, TRIO_SPOT } from "../systems/StoryPlaces";
import { doorNodeId, npcSpotNodeId } from "./derivedNavMap";
import type { NavMap, ScheduleSlot } from "./types";

/**
 * Story-critical people who live outside the live population's hood (G5).
 *
 * The simulation hydrates everyone whose home is the nav map's hood (the Reservoir). The opening
 * also needs the player's Southside circle to be physically there: Mega's request is only heard in
 * person, the neighbors have heard things, and Joker, Dizzy and Baby Canon are found on the East
 * Side. These characters, and nobody else from other districts, join the same simulation on the
 * same city-wide nav graph, with a small routine at places that already exist on the map.
 *
 * Where the story needs Mega and Flacco at a given moment is campaign state (src/systems/StoryPlaces.ts);
 * src/strip/storyPosts.ts sends them there. This is their ordinary day.
 */
interface StorySlot {
  id: string;
  startMinute: number;
  endMinute: number;
  locationId: string;
  label: string;
  /** Their own spot there (cityMap NPC_SPOTS) instead of the door, so people don't stack up. */
  spot?: string;
  activity: ScheduleSlot["activity"];
  reason: string;
}
export interface StoryPlace { locationId: string; label: string; spot?: string }
interface StoryRoutine {
  base: StoryPlace;
  slots: readonly StorySlot[];
}

const LABELS: Record<string, string> = {
  [TOWERS]: "Southside Towers",
  [COURT]: "The Court",
  [LOT]: "The Lot",
  [TRIO_SPOT]: "Courtyard Apartments",
  "south.rowhouses": "No Love Lane",
  "south.food-mart": "Southside Food Mart",
  "south.liquor": "Back Street Liquor",
  "south.auto-repair": "Southside Auto Repair",
};
export const storyPlaceAt = (locationId: string, spot?: string): StoryPlace =>
  ({ locationId, label: LABELS[locationId], ...(spot ? { spot } : {}) });
/** Someone who is in one place all day, on their own spot. */
const postedUp = (id: string, locationId: string, reason: string): StoryRoutine => {
  const place = storyPlaceAt(locationId, id);
  return { base: place, slots: [{ id: `${id}-day`, startMinute: 0, endMinute: 1440, ...place, activity: "post_up", reason }] };
};

export const STORY_CAST: Readonly<Record<string, StoryRoutine>> = Object.freeze({
  mega: {
    base: storyPlaceAt(TOWERS),
    slots: [
      { id: "mega-late", startMinute: 0, endMinute: MEGA_LOT_HOURS.from, ...storyPlaceAt(TOWERS), activity: "post_up", reason: "Out front of the Towers" },
      { id: "mega-lot", startMinute: MEGA_LOT_HOURS.from, endMinute: MEGA_LOT_HOURS.to, ...storyPlaceAt(LOT), activity: "post_up", reason: "Working the Lot" },
      { id: "mega-evening", startMinute: MEGA_LOT_HOURS.to, endMinute: 1440, ...storyPlaceAt(TOWERS), activity: "post_up", reason: "Back at the Towers" },
    ],
  },
  flacco: {
    base: storyPlaceAt(COURT),
    slots: [
      { id: "flacco-court", startMinute: 0, endMinute: 1440, ...storyPlaceAt(COURT), activity: "post_up", reason: "Posted up by the Court" },
    ],
  },
  joker: postedUp("joker", TRIO_SPOT, "Out front of the courtyard apartments"),
  dizzy: postedUp("dizzy", TRIO_SPOT, "Out front of the courtyard apartments"),
  babycanon: postedUp("babycanon", TRIO_SPOT, "Out front of the courtyard apartments"),
  ...Object.fromEntries(SOUTHSIDE_RESIDENTS.map((r) => [r.id, postedUp(r.id, r.place, "Around the neighborhood")])),
});

export const isStoryCast = (id: string) => Object.hasOwn(STORY_CAST, id);

/** The nav node for a story place: the person's own spot when they have one there, otherwise the door. */
export const storyNodeId = (p: { locationId: string; spot?: string }) =>
  p.spot ? npcSpotNodeId(p.spot) : doorNodeId(p.locationId);

export interface StoryPlacement {
  homeNodeId: string;
  homeDestinationId: string;
  homeDestinationLabel: string;
  schedule: ScheduleSlot[];
}

/** A story character's home and routine on this map, or null when the map lacks one of the doors. */
export function storyPlacement(id: string, navMap: NavMap): StoryPlacement | null {
  if (!isStoryCast(id)) return null;
  const { base, slots } = STORY_CAST[id];
  const nodes = new Set(navMap.nodes.map((n) => n.id));
  if (![base, ...slots].every((p) => nodes.has(storyNodeId(p)))) return null;
  return {
    homeNodeId: storyNodeId(base),
    homeDestinationId: base.locationId,
    homeDestinationLabel: base.label,
    schedule: slots.map(({ locationId, label, spot, ...slot }) => ({
      ...slot,
      targetNodeId: storyNodeId({ locationId, spot }),
      destinationId: locationId,
      destinationLabel: label,
    })),
  };
}
