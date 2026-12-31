import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { advanceActiveTime } from "../core/TimeSystem";
import { cash } from "../core/GameState";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { REACH, newFight, stepFight, throwMove, type Fight, type FightEnd } from "../systems/Fists";
import { TWICE, WORD, broughtUp, knownIn, seenDoing, standing, streetName, talkOf } from "../systems/StreetName";
import { answer, approach, offLimits, type Stranger } from "../systems/StreetTalk";
import { REPLIES, TALK } from "../strip/story/streetLines";
import type { StreetPersonKind } from "../sim/streetTypes";

const dice = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
/** Plays a fight out at 60 frames a second. */
function play(seed: number, you: (f: Fight) => void, heart = 80, heavy = 1, gap = 1.05): { end: FightEnd | null; time: number } {
  const f = newFight(heart, heavy), roll = dice(seed);
  while (!f.end && f.time < 60) { you(f); stepFight(f, 1 / 60, gap, roll); }
  return { end: f.end, time: f.time };
}
const seeds = Array.from({ length: 200 }, (_, i) => i * 7919 + 11);
const mash = (f: Fight) => { throwMove(f, "swing"); };
const watch = (f: Fight) => {
  if (f.them.move === "swing" && !f.them.thrown) { if (f.them.t > 0.25) throwMove(f, "slip"); }
  else if (f.them.open > 0 || f.you.wind > 45) throwMove(f, "swing");
};
const wins = (how: (f: Fight) => void, heart?: number, heavy?: number) => seeds.filter((s) => play(s, how, heart, heavy).end === "won").length / seeds.length;

describe("hands", () => {
  it("standing there loses, and takes a while", () => {
    const all = seeds.map((s) => play(s, () => {}));
    expect(all.every((r) => r.end === "lost" && r.time > 8)).toBe(true);
  });
  it("watching their shoulders beats mashing the button against somebody hard", () => {
    const smart = wins(watch, 98, 1.2), wild = wins(mash, 98, 1.2);
    expect(smart).toBeGreaterThan(0.85);
    expect(smart).toBeGreaterThan(wild + 0.3);
  });
  it("is never over in one punch", () => {
    expect(Math.min(...seeds.map((s) => play(s, watch, 62, 0.75).time))).toBeGreaterThan(2);
  });
  it("can be walked out of", () => {
    expect(play(1, () => {}, 80, 1, 8).end).toBe("ran");
    expect(play(1, () => {}, 80, 1, REACH + 1).end).toBe("broken-up");
  });
});

describe("what the block makes of you", () => {
  const kinds: StreetPersonKind[] = ["resident", "elder", "youth", "worker", "shopper", "hustler", "unhoused", "blocks"];
  it("never squares up with old folks, kids or women, and has a line for everything", () => {
    for (const kind of kinds) for (const woman of [false, true]) for (const seed of seeds.slice(0, 40)) {
      const p: Stranger = { kind, woman, look: seed * 31 }, roll = dice(seed + 1);
      for (const play of ["love", "crack", "press", "ask"] as const) for (const foul of [0, 3]) for (const love of [0, 3]) for (const round of [0, 1, 3]) {
        const o = approach(p, play, { known: false, love, hard: 0, foul }, round, roll);
        expect(REPLIES).toHaveProperty(o.says);
        if (offLimits(p)) expect(o.then).not.toBe("squares");
      }
      for (const a of ["from-here", "dont-bang", "whos-asking", "walk-off"] as const) expect(REPLIES).toHaveProperty(answer(p, a, roll).says);
    }
  });
  it("pressing somebody's grandmother brings somebody over", () => {
    expect(approach({ kind: "elder", woman: true, look: 5 }, "press", { known: true, love: 0, hard: 9, foul: 0 }, 0, () => 0).then).toBe("steps-in");
  });
  it("talks about it once word gets round, then lets it go", () => {
    const s = newGame("Cousin", "south");
    seenDoing(s, "won-fight", "reservoir");
    expect(talkOf(s, "reservoir")).toBeNull();
    const later = structuredClone(advanceActiveTime(s, WORD + 1000));
    for (let i = 0; i < TWICE; i++) { const t = talkOf(later, "reservoir")!; expect(TALK[t.deed]).toBeTruthy(); broughtUp(later, t.index); }
    expect(talkOf(later, "reservoir")).toBeNull();
    expect(talkOf(later, "rio")).toBeNull();
  });
  it("costs pocket money to lose, never more than there is, and survives a save", () => {
    const s = newGame("Cousin", "south"), had = cash(s.characters[s.playerId]);
    const took = seenDoing(s, "lost-fight", "reservoir");
    expect(took).toBe(Math.min(20, Math.floor(had)));
    expect(cash(s.characters[s.playerId])).toBe(had - took);
    knownIn(s, "reservoir");
    for (let i = 0; i < 40; i++) seenDoing(s, "jokes", "reservoir");
    const back = deserialize(serialize(s));
    expect(streetName(back).deeds.length).toBeLessThanOrEqual(24);
    expect(standing(back, "reservoir").known).toBe(true);
  });
});
