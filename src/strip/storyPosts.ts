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
// When gameplay supplies obligations itself (the Phase 2 obligation contract), this goes away.
import { CHARACTER_LOCATION_INTERACTIONS } from "../content/characterInteractions";
import type { NarrativeObligation } from "../sim/agency/types";
import type { SimNpcProfile } from "../sim/types";

export function storyPostObligations(profiles: ReadonlyMap<string, SimNpcProfile>): NarrativeObligation[] {
  const out: NarrativeObligation[] = [];
  const done = new Set<string>();
  for (const { characterId, locationId } of CHARACTER_LOCATION_INTERACTIONS) {
    const key = `${characterId}|${locationId}`;
    if (done.has(key)) continue;
    done.add(key);
    const profile = profiles.get(characterId);
    if (!profile) continue;
    for (const slot of profile.schedule) {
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
