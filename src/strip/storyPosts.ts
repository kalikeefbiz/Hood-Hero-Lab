// Keeps authored meeting places staffed while Heroes run on Gemini's autonomy.
//
// Some people have gameplay that only works where they stand: Quanny's introduction and business
// outside Lil Jay's, Mr. Lewis's delivery work in his market. Codex registers those pairs in
// CHARACTER_LOCATION_INTERACTIONS, and Gemini's authored schedules already say when each person
// is there. With Hero autonomy (PR #111) those schedule slots became one option among many, so a
// new player could arrive at Lil Jay's on day 1 and find nobody to meet.
//
// This turns each authored slot at a registered place into a narrative obligation, the
// simulation's own public input for "be here then" (HeroNpcController ranks obligations first).
// It invents no new times or places and makes no decision of its own: the windows are the
// authored schedule's, the places are Codex's. Outside those windows the simulation decides.
// One exception: whoever keeps a walk-in shop (interiors/registry.ts) stays behind its counter all day,
// errands included, or you would walk in and find nobody to pay.
// When gameplay supplies obligations itself (the Phase 2 obligation contract), this goes away.
//
// The story cast from other districts (src/sim/storyCast.ts) keep their whole authored routine this
// way. When the story needs Mega or Flacco somewhere (src/systems/StoryPlaces.ts), that comes first, so
// the objective always leads to them.
import { CHARACTER_LOCATION_INTERACTIONS } from "../content/characterInteractions";
import type { GameState } from "../core/GameState";
import type { NarrativeObligation } from "../sim/agency/types";
import { STORY_CAST, storyNodeId, storyPlaceAt } from "../sim/storyCast";
import type { SimNpcProfile } from "../sim/types";
import { storyPlace } from "../systems/StoryPlaces";
import { interiorOf } from "./interiors/registry";

function storyCastObligations(state: GameState | undefined, profiles: ReadonlyMap<string, SimNpcProfile>): NarrativeObligation[] {
  const out: NarrativeObligation[] = [];
  for (const [characterId, routine] of Object.entries(STORY_CAST)) {
    const profile = profiles.get(characterId);
    // Someone hydrated without the authored routine (a test map) isn't held to it.
    if (!profile || profile.homeDestinationId !== routine.base.locationId) continue;
    const at = state && !routine.base.spot ? storyPlace(state, characterId) : null;
    const place = at === null ? null : storyPlaceAt(at);
    const slots = place
      ? [{ ...profile.schedule[0], id: `${characterId}-story:${place.locationId}`, targetNodeId: storyNodeId(place), destinationId: place.locationId,
          destinationLabel: place.label, reason: "Where the story has them", startMinute: 0, endMinute: 1440 }]
      : profile.schedule;
    for (const slot of slots) out.push({
      id: `story-cast:${slot.id}`,
      characterId,
      targetNodeId: slot.targetNodeId,
      destinationId: slot.destinationId,
      destinationLabel: slot.destinationLabel,
      activity: slot.activity,
      movementPurpose: "personal_obligation",
      reason: slot.reason,
      authorizationRef: `story-cast:${characterId}`,
      startMinute: slot.startMinute,
      endMinute: slot.endMinute,
    });
  }
  return out;
}

export function storyPostObligations(profiles: ReadonlyMap<string, SimNpcProfile>, state?: GameState): NarrativeObligation[] {
  const out: NarrativeObligation[] = storyCastObligations(state, profiles);
  const done = new Set<string>();
  for (const { characterId, locationId } of CHARACTER_LOCATION_INTERACTIONS) {
    const key = `${characterId}|${locationId}`;
    if (done.has(key)) continue;
    done.add(key);
    const profile = profiles.get(characterId);
    if (!profile) continue;
    // A shop you can walk into has its keeper behind the counter for as long as it's open.
    const shop = interiorOf(locationId);
    const slots = shop?.staff.characterId === characterId
      ? profile.schedule.filter((s) => s.destinationId === locationId).slice(0, 1)
        .map((s) => ({ ...s, id: `${s.id}:counter`, targetNodeId: `spot:${characterId}`, startMinute: shop.staff.from, endMinute: shop.staff.to }))
      : profile.schedule;
    for (const slot of slots) {
      if (slot.destinationId !== locationId) continue;
      out.push({
        id: `story-post:${characterId}:${slot.id}`,
        characterId,
        targetNodeId: slot.targetNodeId,
        destinationId: slot.destinationId,
        destinationLabel: slot.destinationLabel,
        activity: slot.activity,
        movementPurpose: "personal_obligation",
        reason: slot.reason,
        authorizationRef: `location-interaction:${locationId}`,
        startMinute: slot.startMinute,
        endMinute: slot.endMinute,
      });
    }
  }
  return out;
}
