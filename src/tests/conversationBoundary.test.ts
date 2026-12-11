import { describe, expect, it } from "vitest";
import { moveTo } from "../board/presence";
import { executeLocationAction, queryLocation } from "../city/LocationInteractions";
import { executeStreetConversationAction, queryStreetConversation } from "../city/StreetInteractions";
import { newCampaign } from "../core/Simulation";
import { advanceDay, worldTime } from "../core/TimeSystem";

const locationId = "reservoir.lil-jays";
const targetId = "quanny";
const campaign = () => moveTo(advanceDay(newCampaign("Player", 10, { openCity: true })), locationId);

describe("dismissed conversations", () => {
  it("keeps private reasoning in engine history and closes the mapped exchange", () => {
    const state = campaign();
    const context = { actorId: state.playerId, locationId, peopleHere: [targetId] };
    const met = executeLocationAction(state, context, { type: "meetQuanny", targetId }).state;
    const command = queryLocation(met, context).actions.find(a => a.command.responseId === "claim:blocks")!.command;
    const result = executeLocationAction(met, context, command);
    const secret = result.state.events.find(e => e.text.includes("recognized a false Blocc Boys claim"))!;
    expect(secret.observedBy).toEqual([targetId]);
    expect(result.changes.eventIds).not.toContain(secret.id);
    expect(result.feedback.map(e => e.text).join(" ")).toContain("He turns his back");
    expect(result.conversation).toEqual({ targetId, phase: "ended" });
    const sameCard = { ...context, conversation: result.conversation };
    expect(queryLocation(result.state, sameCard).actions).not.toContainEqual(
      expect.objectContaining({ command: expect.objectContaining({ targetId }) }),
    );
    expect(queryLocation(result.state, sameCard).actions).toEqual(
      expect.arrayContaining([expect.objectContaining({ command: { type: "buy", targetId: "necessities" } })]),
    );
    const greet = { type: "greet", targetId } as const;
    expect(executeLocationAction(result.state, sameCard, greet).error).toBeTruthy();
    expect(queryLocation(result.state, context).actions.some(a => a.command.type === "greet")).toBe(true);
  });

  it("uses the same boundary through the person card", () => {
    const state = campaign();
    const observation = {
      time: worldTime(state), zone: "reservoir" as const, locationId,
      playerPresent: true, nearbyCharacterIds: [targetId],
    };
    const meet = { type: "location", targetId, command: { type: "meetQuanny", targetId } } as const;
    const met = executeStreetConversationAction(state, observation, meet).state;
    const response = queryStreetConversation(met, observation, targetId).actions.find(
      a => a.command.type === "location" && a.command.command.responseId === "claim:blocks",
    )!.command;
    const result = executeStreetConversationAction(met, observation, response);
    const eventText = result.state.events.filter(e => result.eventIds.includes(e.id)).map(e => e.text).join(" ");
    expect(eventText).toContain("He turns his back");
    expect(eventText).not.toContain("recognized a false Blocc Boys claim");
    expect(result.conversation).toEqual({ targetId, phase: "ended" });
    const sameCard = { ...observation, conversation: result.conversation };
    expect(queryStreetConversation(result.state, sameCard, targetId).actions).toEqual([]);
    expect(executeStreetConversationAction(result.state, sameCard, { type: "greet", targetId }).error).toBeTruthy();
    expect(queryStreetConversation(result.state, observation, targetId).actions.some(a => a.command.type === "greet")).toBe(true);
  });
});
