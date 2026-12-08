import { moveTo } from "../board/presence";
import { record } from "../core/EventLog";
import { newCampaign } from "../core/Simulation";
import { worldTime } from "../core/TimeSystem";
import { addGrievance } from "../systems/Danger";
import { connect } from "../systems/Relationships";

export const locationId = "reservoir.lil-jays";
export const targetId = "ty-ty";
export const command = { type: "contact", targetId } as const;

export function interruptionFixture(conflict = true) {
  const initial = newCampaign("Player", 12, { openCity: true });
  initial.quanny.met = true;
  initial.quanny.claim = "unaffiliated";
  const state = moveTo(initial, locationId);
  connect(state, state.playerId, targetId);
  if (conflict) {
    const origin = record(state, "social", "Earlier dispute", [targetId, state.playerId]);
    addGrievance(state, targetId, state.playerId, "Earlier dispute", origin.id, 85, true).intent = "seek";
  }
  const relationship = state.characters[targetId].relationships[state.playerId];
  relationship.trust = 0;
  relationship.grievance = 20;
  const time = worldTime(state);
  const context = { actorId: state.playerId, locationId, peopleHere: [targetId], time };
  const observation = { locationId, nearbyCharacterIds: [targetId], playerPresent: true, zone: "reservoir" as const, time };
  return { state, context, observation };
}
