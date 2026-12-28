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
  /** Direct navMap node id for Nawf / Downtown NPC doors (`ndoor:` / `nspot:`). */
  nodeId?: string;
  activity: ScheduleSlot["activity"];
  reason: string;
}
export interface StoryPlace { locationId: string; label: string; spot?: string; nodeId?: string }
interface StoryRoutine {
  base: StoryPlace;
  slots: readonly StorySlot[];
}

const LABELS: Record<string, string> = {
  [TOWERS]: "Southside Towers",
  [COURT]: "The Court",
  [LOT]: "The Lot",
  [TRIO_SPOT]: "Courtyard Apartments",
  "south.food-mart": "Southside Food Mart",
  "south.liquor": "Back Street Liquor",
  "south.auto-repair": "Southside Auto Repair",
  "rio.auto": "Rio Gabriel Auto Repair",
  "rio.taqueria": "La Esquina Taqueria",
  "rio.bodega": "Rio Gabriel Bodega",
  "nawf.projects": "Nawf Projects",
  "nawf.bodega": "Nawf Bodega",
  "nawf.court": "The Court (Nawf)",
  "nawf.deli": "River Deli",
};
export const storyPlaceAt = (locationId: string, spot?: string, nodeId?: string): StoryPlace =>
  ({ locationId, label: LABELS[locationId] ?? locationId, ...(spot ? { spot } : {}), ...(nodeId ? { nodeId } : {}) });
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
  // G6 Stage 2: engine-known BYSTANDERS promoted from static statues to live scheduled residents.
  pablo: {
    base: storyPlaceAt("rio.auto"),
    slots: [
      { id: "pablo-sleep", startMinute: 0, endMinute: 450, ...storyPlaceAt(TRIO_SPOT), activity: "home_rest", reason: "Resting at home in Rio Gabriel" },
      { id: "pablo-shop-am", startMinute: 450, endMinute: 750, ...storyPlaceAt("rio.auto"), activity: "work_shift", reason: "Opening Rio Gabriel Auto Repair" },
      { id: "pablo-lunch", startMinute: 750, endMinute: 840, ...storyPlaceAt("rio.taqueria"), activity: "shop_errand", reason: "Grabbing lunch at the taqueria" },
      { id: "pablo-shop-pm", startMinute: 840, endMinute: 1230, ...storyPlaceAt("rio.auto"), activity: "post_up", reason: "Out front of Rio Gabriel Auto Repair" },
      { id: "pablo-night", startMinute: 1230, endMinute: 1440, ...storyPlaceAt(TRIO_SPOT), activity: "home_rest", reason: "Heading home for the night" },
    ],
  },
  "contact-angels": {
    base: storyPlaceAt(TRIO_SPOT),
    slots: [
      { id: "marisol-sleep", startMinute: 0, endMinute: 480, ...storyPlaceAt(TRIO_SPOT), activity: "home_rest", reason: "Resting at Courtyard Apartments" },
      { id: "marisol-am", startMinute: 480, endMinute: 690, ...storyPlaceAt(TRIO_SPOT), activity: "post_up", reason: "Keeping eyes on the courtyard" },
      { id: "marisol-bodega", startMinute: 690, endMinute: 810, ...storyPlaceAt("rio.bodega"), activity: "shop_errand", reason: "Checking in at the bodega" },
      { id: "marisol-pm", startMinute: 810, endMinute: 1170, ...storyPlaceAt(TRIO_SPOT), activity: "post_up", reason: "Out by Courtyard Apartments" },
      { id: "marisol-dinner", startMinute: 1170, endMinute: 1290, ...storyPlaceAt("rio.taqueria"), activity: "shop_errand", reason: "Picking up dinner on Cerveza Blvd" },
      { id: "marisol-night", startMinute: 1290, endMinute: 1440, ...storyPlaceAt(TRIO_SPOT), activity: "home_rest", reason: "In for the night" },
    ],
  },
  "contact-blips": {
    base: storyPlaceAt("nawf.projects", undefined, "ndoor:nawf-2-0-door-0"),
    slots: [
      { id: "zaire-sleep", startMinute: 0, endMinute: 480, ...storyPlaceAt("nawf.projects", undefined, "ndoor:nawf-2-0-door-0"), activity: "home_rest", reason: "Resting inside the Projects" },
      { id: "zaire-am", startMinute: 480, endMinute: 780, ...storyPlaceAt("nawf.projects", undefined, "ndoor:nawf-2-0-door-0"), activity: "post_up", reason: "Posted out front of the Projects" },
      { id: "zaire-bodega", startMinute: 780, endMinute: 900, ...storyPlaceAt("nawf.bodega", undefined, "ndoor:nawf-4-2-door-0"), activity: "shop_errand", reason: "Stopping by Nawf Bodega" },
      { id: "zaire-pm", startMinute: 900, endMinute: 1290, ...storyPlaceAt("nawf.projects", undefined, "ndoor:nawf-2-0-door-0"), activity: "post_up", reason: "Watching the Projects block" },
      { id: "zaire-night", startMinute: 1290, endMinute: 1440, ...storyPlaceAt("nawf.projects", undefined, "ndoor:nawf-2-0-door-0"), activity: "home_rest", reason: "Back inside the Projects" },
    ],
  },
  "contact-muds": {
    base: storyPlaceAt("nawf.court", undefined, "nspot:nawf-5-1-spot-0"),
    slots: [
      { id: "imani-sleep", startMinute: 0, endMinute: 480, ...storyPlaceAt("nawf.court", undefined, "ndoor:nawf-4-1-door-14"), activity: "home_rest", reason: "Resting off Freeman Blvd" },
      { id: "imani-am", startMinute: 480, endMinute: 780, ...storyPlaceAt("nawf.court", undefined, "nspot:nawf-5-1-spot-0"), activity: "post_up", reason: "By the Court gate" },
      { id: "imani-deli", startMinute: 780, endMinute: 900, ...storyPlaceAt("nawf.deli", undefined, "ndoor:nawf-5-5-door-0"), activity: "shop_errand", reason: "Grabbing food at River Deli" },
      { id: "imani-pm", startMinute: 900, endMinute: 1290, ...storyPlaceAt("nawf.court", undefined, "nspot:nawf-5-1-spot-0"), activity: "post_up", reason: "Holding down the Court" },
      { id: "imani-night", startMinute: 1290, endMinute: 1440, ...storyPlaceAt("nawf.court", undefined, "ndoor:nawf-4-1-door-14"), activity: "home_rest", reason: "Heading inside on Freeman Blvd" },
    ],
  },
  ...Object.fromEntries(SOUTHSIDE_RESIDENTS.map((r) => [r.id, postedUp(r.id, r.place, "Around the neighborhood")])),
});

export const isStoryCast = (id: string) => Object.hasOwn(STORY_CAST, id);

/** The nav node for a story place: explicit nodeId, the person's own spot, or the door. */
export const storyNodeId = (p: { locationId: string; spot?: string; nodeId?: string }) =>
  p.nodeId ?? (p.spot ? npcSpotNodeId(p.spot) : doorNodeId(p.locationId));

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
  // Home is where they sleep. Someone whose base is a court or a job doesn't sleep there.
  const bed = slots.find((s) => s.activity === "home_rest");
  return {
    homeNodeId: storyNodeId(bed ?? base),
    homeDestinationId: base.locationId,
    homeDestinationLabel: base.label,
    schedule: slots.map(({ locationId, label, spot, nodeId, ...slot }) => ({
      ...slot,
      targetNodeId: storyNodeId({ locationId, spot, nodeId }),
      destinationId: locationId,
      destinationLabel: label,
    })),
  };
}
