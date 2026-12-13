import { describe, expect, it } from "vitest";
import { Block, rivals } from "../street/block";

describe("Street Level • campaign boundary", () => {
  it("a warning leaves a two-sided memory within this visit", () => {
    const block = new Block(31);
    const id = "lil-deuce";
    const before = block.tension(id);
    const msg = block.memory(id, "backedOff");
    expect(block.tension(id)).toBeLessThan(before);
    expect(block.state.characters[id].memories.at(-1)?.meaning).toBe(msg);
    expect(block.state.characters[block.me].memories.at(-1)?.about).toBe(id);
    block.memory(id, "sawViolence");
    expect(block.tension(id)).toBeGreaterThan(before);
    expect(block.state.ap).toBe(3);
  });
  for (const id of rivals) {
    it(id + " can initiate only with a verified threat and presence", () => {
      const block = new Block(77);
      expect(block.start(id, "npc").ok).toBe(false);
      block.present = [block.me, id];
      expect(block.start(id, "npc").ok).toBe(false);
      block.carry(id, true);
      expect(block.start(id, "npc")).toMatchObject({ ok: true });
      expect(block.state.ap).toBe(3);
      expect(block.weapon().drawn).toBe(false);
      expect(block.leave(block.me).ok).toBe(true);
      expect(block.encounter?.encounter.outcome).toMatchObject({
        reason: "separated",
        achieved: true,
      });
    });
    it(
      id + " costs one action to engage and respects the encounter window",
      () => {
        const block = new Block(1234);
        block.present = [block.me, id, "flacco"];
        block.carry(block.me, true);
        expect(block.start(id, "player")).toMatchObject({ ok: true });
        expect(block.state.ap).toBe(2);
        const initial = block.weapon().loaded;
        expect(block.shot(block.me, "flacco", 1).ok).toBe(false);
        expect(block.shot(block.me, null, 0).ok).toBe(true);
        expect(block.shot(block.me, null, 0).ok).toBe(false);
        expect(block.weapon().loaded).toBe(initial - 1);
        block.advance(401);
        expect(block.reload().ok).toBe(true);
        expect(block.weapon().loaded).toBe(initial);
        block.advance(12001);
        expect(block.live).toBe(false);
        expect(block.shot(block.me, id, 1).ok).toBe(false);
      },
    );
  }
});
