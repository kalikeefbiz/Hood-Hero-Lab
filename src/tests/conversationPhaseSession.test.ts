import { describe, expect, it } from "vitest";
import { PreviewSession } from "../strip/previewSession";
import { anchorById } from "../strip/anchors";
import { command, interruptionFixture, locationId, targetId } from "./conversationInterruptionFixture";

// The cards hold no conversation state of their own: PreviewSession keeps the phase gameplay returns
// and passes it back in, so an interrupted exchange retires that person's commands until a new approach.
function session() {
  const { state } = interruptionFixture();
  const s = new PreviewSession({ peopleAt: () => [targetId] } as never);
  s.state = state;
  return s;
}

describe("conversation phase in the preview session", () => {
  it("retires the target's mapped commands after an interruption, until a new approach", () => {
    const s = session();
    const anchor = anchorById(locationId)!;
    expect(s.query(anchor).actions.some(a => a.command.targetId === targetId)).toBe(true);
    const result = s.run(anchor, command);
    expect(result.error).toBeNull();
    expect(s.conversation).toEqual({ targetId, phase: "interrupted" });
    expect(s.query(anchor).actions.some(a => a.command.targetId === targetId)).toBe(false);
    s.resetConversation();
    expect(s.conversation).toBeNull();
  });

  it("closes the street conversation for that person and rejects a retry", () => {
    const s = session();
    const obs = () => s.observe([targetId], locationId, targetId);
    const result = s.say(obs(), command);
    expect(result.conversation).toEqual({ targetId, phase: "interrupted" });
    expect(s.talk(obs(), targetId).actions).toEqual([]);
    expect(s.say(obs(), command).error).toBeTruthy();
  });
});
