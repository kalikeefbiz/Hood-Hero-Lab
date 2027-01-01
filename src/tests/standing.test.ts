import { describe, expect, it } from "vitest";
import { numberOf, standing, type Standing } from "../strip/player/standing";

/** What somebody does over ten minutes, once a second. */
const day = (who: number, how?: Standing) => Array.from({ length: 600 }, (_, t) => standing(who, t, how)?.kind ?? "rest");

describe("standing around", () => {
  it("is the same every time, and not the same as the next person", () => {
    expect(day(12)).toEqual(day(12));
    const a = day(numberOf("dre-towers")), b = day(numberOf("sy"));
    expect(a.filter((k, i) => k === b[i]).length).toBeLessThan(400);
  });
  it("has something going on for everybody, and a plain stand in between", () => {
    for (let who = 1; who < 60; who++) {
      const kinds = new Set(day(who));
      expect(kinds.size).toBeGreaterThan(3);
      expect(kinds).toContain("rest");
    }
  });
  it("keeps officers off the phone and the cigarettes", () => {
    for (let who = 1; who < 60; who++) for (const k of day(who, { officer: true })) expect(["rest", "belt", "clasped", "folded"]).toContain(k);
  });
  it("gives two people one conversation with one of them talking", () => {
    let said = 0;
    for (let t = 0; t < 600; t++) {
      const a = standing(5, t, { mate: 9 })?.kind, b = standing(9, t, { mate: 5 })?.kind;
      const talk = (k?: string) => k === "talk" || k === "listen";
      expect(talk(a)).toBe(talk(b));
      if (talk(a)) { said++; expect(a).not.toBe(b); }
    }
    expect(said).toBeGreaterThan(200);
  });
  it("leaves the player's conversation alone", () => {
    for (const k of day(7, { faced: true, mate: 9 })) expect(["rest", "folded", "pockets"]).toContain(k);
  });
});
