import { doorNodeId } from "./derivedNavMap";
import type { NavMap, ScheduleSlot } from "./types";

/**
 * Story-critical people who live outside the live population's hood (G5).
 *
 * The simulation hydrates everyone whose home is the nav map's hood (the Reservoir). The opening
 * also needs the player's Southside circle to be physically there: Mega's request is only heard in
 * person. These characters, and nobody else from other districts, join the same simulation on the
 * same city-wide nav graph, with a small routine at doors that already exist on the map.
 *
 * Places come from canon: word of the robbery goes around Southside Towers, and Mega teaches at
 * the Lot (src/content/openingIncident.ts, src/systems/StreetLife.ts).
 */
interface StorySlot {
  id: string;
  startMinute: number;
  endMinute: number;
  locationId: string;
  label: string;
  activity: ScheduleSlot["activity"];
  reason: string;
}
interface StoryRoutine {
  base: { locationId: string; label: string };
  slots: readonly StorySlot[];
}

const TOWERS = { locationId: "south.towers", label: "Southside Towers" };
const COURT = { locationId: "south.court", label: "The Court" };
const LOT = { locationId: "south.the-lot", label: "The Lot" };

export const STORY_CAST: Readonly<Record<string, StoryRoutine>> = Object.freeze({
  mega: {
    base: TOWERS,
    slots: [
      { id: "mega-late", startMinute: 0, endMinute: 780, ...TOWERS, activity: "post_up", reason: "Out front of the Towers" },
      { id: "mega-lot", startMinute: 780, endMinute: 1140, ...LOT, activity: "post_up", reason: "Working the Lot" },
      { id: "mega-evening", startMinute: 1140, endMinute: 1440, ...TOWERS, activity: "post_up", reason: "Back at the Towers" },
    ],
  },
  flacco: {
    base: COURT,
    slots: [
      { id: "flacco-court", startMinute: 0, endMinute: 1440, ...COURT, activity: "post_up", reason: "Posted up by the Court" },
    ],
  },
});

export const isStoryCast = (id: string) => Object.hasOwn(STORY_CAST, id);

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
  if (![base, ...slots].every((p) => nodes.has(doorNodeId(p.locationId)))) return null;
  return {
    homeNodeId: doorNodeId(base.locationId),
    homeDestinationId: base.locationId,
    homeDestinationLabel: base.label,
    schedule: slots.map(({ locationId, label, ...slot }) => ({
      ...slot,
      targetNodeId: doorNodeId(locationId),
      destinationId: locationId,
      destinationLabel: label,
    })),
  };
}
