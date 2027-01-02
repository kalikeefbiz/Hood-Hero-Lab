import { describe, expect, it } from "vitest";
import { BEHIND_YOU, ON_STORY, WALKED_OFF, behindFor, unfinished } from "../strip/story/unfinished";

describe("somebody you aren't done with", () => {
  it("stays on the screen down the block and leaves it once you have gone", () => {
    expect(unfinished(20, false, false)).toEqual({ tag: true, call: true });
    expect(unfinished(123, false, false)).toEqual({ tag: false, call: false });
  });
  it("keeps somebody who robbed you marked however far they run", () => {
    expect(unfinished(123, true, false)).toEqual({ tag: true, call: false });
    expect(behindFor(5, 123, true, 1)).toBe(0);
  });
  it("gets out of the way beside who the story sent you to, unless they are right there", () => {
    for (const owes of [false, true]) {
      expect(unfinished(ON_STORY + 1, owes, true)).toEqual({ tag: false, call: false });
      expect(unfinished(3, owes, true)).toEqual({ tag: true, call: true });
    }
  });
  it("is over a little after you walk off, and not if you come back", () => {
    let t = 0;
    for (let i = 0; i <= WALKED_OFF; i++) t = behindFor(t, BEHIND_YOU + 1, false, 1);
    expect(t).toBeGreaterThan(WALKED_OFF);
    expect(behindFor(t, BEHIND_YOU - 1, false, 1)).toBe(0);
  });
});
