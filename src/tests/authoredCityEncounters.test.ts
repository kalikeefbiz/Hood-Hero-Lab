import { expect, it } from "vitest";
import { moveTo } from "../board/presence";
import { executeLocationAction, queryLocation } from "../city/LocationInteractions";
import { executeStreetConversationAction, queryStreetConversation } from "../city/StreetInteractions";
import { newCampaign } from "../core/Simulation";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { advanceDay, worldTime } from "../core/TimeSystem";
import { dismissEncounter } from "../systems/Encounters";
import { knowsTrioSpot } from "../systems/Chains";
import { SOUTHSIDE_RESIDENTS } from "../content/southsideResidents";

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

const begin = (choice: "promise" | "delay" | "decline") => {
  const state = moveTo(newCampaign("P", 2026), lot);
  const id = state.encounters.find((entry) => entry.definitionId === "mega-chains-request")!.id;
  const context = { actorId: state.playerId, locationId: lot, peopleHere: ["mega"] };
  const opening = executeLocationAction(state, context, { type: "respondEncounter", targetId: id, responseId: choice });
  expect(opening.error).toBeNull();
  expect(opening.state.streetLife?.decision).toBe(choice);
  return { state: deserialize(serialize(opening.state)), id, context, resume: { type: "openEncounter", targetId: id } as const };
};
const talkTo = (state: ReturnType<typeof newCampaign>, locationId: string, id: string, zone: "south" | "rio" = "south") =>
  queryStreetConversation(state, { time: worldTime(state), zone, locationId, playerPresent: true, nearbyCharacterIds: [id] }, id);

it("lets Mega's request be picked up again after a delay, and keeps the price out of it", () => {
  const { state, context, resume } = begin("delay");
  expect(executeLocationAction(state, { ...context, peopleHere: [] }, resume).state).toBe(state);
  const busy = structuredClone(state);
  busy.characters.mega.availableDay = busy.day + 1;
  expect(executeLocationAction(busy, context, resume).state).toBe(busy);
  const opened = executeLocationAction(state, context, resume);
  expect(opened.error).toBeNull();
  const offered = queryLocation(opened.state, context).actions.flatMap(({ command }) => command.responseId ?? []);
  expect(offered.sort()).toEqual(["clarify", "decline", "delay", "promise"]);
});

it("ends the conversation with Mega once you've given your word: no talk, no AP, no buyback through him", () => {
  const { state, context, resume } = begin("promise");
  expect(state.commitments.map((entry) => [entry.status, entry.dueDay])).toEqual([["pending", 7]]);
  expect(executeLocationAction(state, context, resume).state).toBe(state);
  const view = talkTo(state, lot, "mega");
  expect(view.present).toBe(true);
  expect(view.actions).toEqual([]);
  expect(view.error).toContain("Hit me when you hear something");
});

it("settles with Joker face to face from Day 2, and the chain reaches Mega from the player's hands", () => {
  const yard = "rio.courtyard";
  let state = moveTo(begin("promise").state, yard);
  const context = { actorId: state.playerId, locationId: yard, peopleHere: ["joker", "dizzy", "babycanon"] };
  const deal = state.encounters.find((e) => e.definitionId === "joker-chains-deal")!;
  const open = { type: "openEncounter", targetId: deal.id } as const;
  const offers = () => responses(state, yard, ["joker"], deal.id);
  expect(responses(state, yard, ["dizzy"], deal.id)).toEqual([]);
  // Day 1: he won't do business, and says so.
  state = executeLocationAction(state, context, open).state;
  expect(offers()).toEqual(["leave"]);
  expect(queryLocation(state, context).actions.find(({ command }) => command.responseId === "leave")!.detail).toContain("Come back tomorrow");
  state = executeLocationAction(state, context, { type: "respondEncounter", targetId: deal.id, responseId: "leave" }).state;
  expect(knowsTrioSpot(state)).toBe(true);
  // The other two leave the talking to him.
  expect(talkTo(state, yard, "dizzy", "rio").error).toContain("Talk to Joker");

  state = moveTo(advanceDay(deserialize(serialize(state))), yard);
  state = executeLocationAction(state, context, open).state;
  expect(offers()).toEqual(["negotiate", "buyback", "recover", "leave"]);
  const buyback = queryLocation(state, context).actions.find(({ command }) => command.responseId === "buyback")!;
  expect(buyback.cost).toMatchObject({ cash: 1250 });
  const short = executeLocationAction(state, context, buyback.command);
  expect(short.error).toMatch(/cash/);
  expect(short.state).toBe(state);
  state.characters[state.playerId].wallet.clean = 1300;
  const paid = executeLocationAction(state, context, buyback.command);
  expect(paid.error).toBeNull();
  state = deserialize(serialize(paid.state));
  expect(state.incidents["the-chains"]).toMatchObject({ status: "resolved", resolution: "buyback", paidDemand: 1250 });
  expect(state.properties.chains.possession).toEqual({ kind: "character", id: "player" });
  expect(state.commitments.map((entry) => entry.status)).toEqual(["fulfilled"]);
  expect(executeLocationAction(state, context, buyback.command).state).toBe(state);

  state = moveTo(state, "south.court");
  const court = { ...context, locationId: "south.court", peopleHere: ["mega"] };
  const talk = queryLocation(state, court).actions.find(({ label }) => label === "Talk about the chain")!;
  state = executeLocationAction(state, court, talk.command).state;
  const hand = queryLocation(state, court).actions.find(({ command }) => command.responseId === "acknowledge")!;
  expect(hand.label).toBe("Hand Cuzzo his chain");
  state = deserialize(serialize(executeLocationAction(state, court, hand.command).state));
  expect(state.properties.chains.possession).toEqual({ kind: "character", id: "mega" });
  expect(advanceDay(state).incidents["the-chains"].resolvedEventId).toBe(state.incidents["the-chains"].resolvedEventId);
});

it("asks around the Southside: most know nothing, a few say who, a few say where, each once", () => {
  let state = begin("promise").state;
  const counts = { nothing: 0, names: 0, spot: 0 };
  for (const person of SOUTHSIDE_RESIDENTS) {
    counts[person.word]++;
    state = moveTo(state, person.place);
    const view = talkTo(state, person.place, person.id);
    const ask = view.actions.find(({ command }) => command.type === "location" && command.command.type === "askAround")!;
    expect(ask.error, person.id).toBeNull();
    expect(ask.cost.ap).toBe(0);
    const knew = knowsTrioSpot(state);
    const observation = { time: worldTime(state), zone: "south" as const, locationId: person.place, playerPresent: true, nearbyCharacterIds: [person.id] };
    const result = executeStreetConversationAction(state, observation, ask.command);
    expect(result.error).toBeNull();
    expect(result.feedback!.some((line) => JSON.stringify(line).includes(person.line.slice(1, 20)))).toBe(true);
    state = result.state;
    expect(knowsTrioSpot(state)).toBe(knew || person.word === "spot");
    expect(talkTo(state, person.place, person.id).actions.some(({ command }) => command.type === "location" && command.command.type === "askAround")).toBe(false);
  }
  expect(counts.nothing).toBeGreaterThanOrEqual(counts.names + counts.spot);
  expect(counts.names).toBeGreaterThan(1);
  expect(counts.spot).toBeGreaterThan(1);
  expect(deserialize(serialize(state))).toEqual(state);
});
