import { describe, expect, it } from "vitest";
import { executeLocationAction, queryLocation } from "../city/LocationInteractions";
import { executeStreetConversationAction, queryStreetConversation } from "../city/StreetInteractions";
import { worldTime } from "../core/TimeSystem";
import { command, interruptionFixture, targetId } from "./conversationInterruptionFixture";

describe("conversation interruption", () => {
  it("projects after the street command and harm have both settled", () => {
    const { state, observation } = interruptionFixture();
    const result = executeStreetConversationAction(state, observation, command);
    expect(result.error).toBeNull();
    expect(result.state.events.slice(state.events.length).map(event => event.world?.kind)).toContain("violence");
    expect(result.feedback!.map(event => event.text).join(" ")).not.toContain("You’re getting closer.");
    expect(result.conversation).toEqual({ targetId, phase: "interrupted" });
    expect(result.feedback!.some(event => /shooting|assault/.test(event.text ?? ""))).toBe(true);
    const closed = { ...observation, time: worldTime(result.state), conversation: result.conversation };
    expect(queryStreetConversation(result.state, closed, targetId).actions).toEqual([]);
    expect(executeStreetConversationAction(result.state, closed, command).error).toBeTruthy();
  });

  it("uses the same settled feedback for the mapped social command", () => {
    const { state, context } = interruptionFixture();
    const result = executeLocationAction(state, context, command);
    expect(result.error).toBeNull();
    expect(result.conversation).toEqual({ targetId, phase: "interrupted" });
    expect(result.feedback.map(event => event.text).join(" ")).not.toContain("You’re getting closer.");
    expect(result.changes.apSpent).toBe(state.ap - result.state.ap);
    const closed = { ...context, time: worldTime(result.state), conversation: result.conversation };
    expect(queryLocation(result.state, closed).actions.some(action => action.command.targetId === targetId)).toBe(false);
  });

  it("keeps ordinary observed feedback when the command is not interrupted", () => {
    const { state, observation } = interruptionFixture(false);
    const result = executeStreetConversationAction(state, observation, command);
    expect(result.error).toBeNull();
    expect(result.conversation).toBeNull();
    expect(result.feedback!.map(event => event.text).join(" ")).toContain("You’re getting closer.");
  });
});
