import { expect, it } from "vitest";
import { moveTo } from "../board/presence";
import { executeLocationAction, queryLocation } from "../city/LocationInteractions";
import { executeStreetConversationAction, queryStreetConversation } from "../city/StreetInteractions";
import { newCampaign } from "../core/Simulation";
import { advanceDay, worldTime } from "../core/TimeSystem";
import { dismissEncounter } from "../systems/Encounters";

const lot = "south.the-lot";
const market = "reservoir.lil-jays";
const responses = (state: ReturnType<typeof newCampaign>, locationId: string, peopleHere: string[], encounterId: string) =>
  queryLocation(state, { actorId: state.playerId, locationId, peopleHere }).actions
    .filter(({ command }) => command.targetId === encounterId)
    .map(({ command }) => command.responseId);

it("offers Mega’s opening choices at the player’s verified meeting and accepts the street response", () => {
  const fresh = newCampaign("P", 2026);
  const state = moveTo(fresh, lot);
  const opening = state.encounters.find(e => e.definitionId === "mega-chains-request")!;
  expect(responses(state, lot, ["mega"], opening.id)).toEqual(["promise", "clarify", "decline", "delay"]);
  expect(responses(state, lot, [], opening.id)).toEqual([]);
  expect(responses(fresh, lot, ["mega"], opening.id)).toEqual([]);
  const observation = {
    time: worldTime(state), zone: "south" as const, locationId: lot,
    playerPresent: true, nearbyCharacterIds: ["mega"],
  };
  const option = queryStreetConversation(state, observation, "mega").actions.find(
    ({ command }) => command.type === "location" && command.command.responseId === "promise",
  )!;
  expect(option.error).toBeNull();
  const result = executeStreetConversationAction(state, observation, option.command);
  expect(result.error).toBeNull();
  expect(result.state.streetLife?.decision).toBe("promise");
});

it("offers the Chains reaction only while its notice is eligible", () => {
  let state = newCampaign("P", 2026);
  for (let day = 1; day < 7; day++) state = advanceDay(state);
  state = moveTo(state, lot);
  const reaction = state.encounters.find(e => e.definitionId === "chains-reaction" && e.status === "active")!;
  expect(responses(state, lot, ["mega"], reaction.id)).toEqual(["acknowledge"]);
  expect(responses(state, lot, [], reaction.id)).toEqual([]);
  const acknowledged = structuredClone(state);
  acknowledged.acknowledgedEvents.push(reaction.sourceEventId!);
  expect(responses(acknowledged, lot, ["mega"], reaction.id)).toEqual([]);
});

it("keeps a life talk gated by its authored eligibility and verified presence", () => {
  const fresh = newCampaign("P", 2026, { openCity: true });
  const atMarket = moveTo(fresh, market);
  const state = atMarket.encounters.reduce((s, e) => dismissEncounter(s, e.id), atMarket);
  const id = "life-lewis-neighbors:test";
  state.encounters.push({
    id, definitionId: "life-lewis-neighbors", participants: ["mr-lewis"], createdDay: state.day,
    status: "active", selectedResponses: [], followUpPending: false, deferred: false,
  });
  expect(responses(state, market, ["mr-lewis"], id)).toEqual(["hear"]);
  expect(responses(state, market, [], id)).toEqual([]);
  const elsewhere = moveTo(state, lot);
  expect(responses(elsewhere, lot, ["mr-lewis"], id)).toEqual([]);
});
