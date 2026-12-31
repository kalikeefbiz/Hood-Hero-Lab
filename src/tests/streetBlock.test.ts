import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { advanceActiveTime } from "../core/TimeSystem";
import { cash } from "../core/GameState";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { REACH, carryOver, joinIn, jumpIn, newFight, stepFight, swingFirst, throwMove, type Fight, type FightEnd } from "../systems/Fists";
import { GROWN, HEARD, TWICE, WORD, broughtUp, answerFor, flagOf, knownIn, nickname, seenDoing, standing, streetName, talkOf } from "../systems/StreetName";
import { RISK, answer, approach, fade, friendDoes, learnTalking, squash, standsUp, wayWithWords, yieldFlag, type Stranger } from "../systems/StreetTalk";
import { callPeople, settleFight, type Fought } from "../systems/StreetFights";
import { skillsOf } from "../systems/Skills";
import { REPLIES, TALK, telling } from "../strip/story/streetLines";
import type { StreetPersonKind } from "../sim/streetTypes";
import { StreetCrowdSim } from "../sim/streetCrowd";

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
  it("ends with both of them out of breath when nobody can finish it", () => {
    const slow = (f: Fight) => { if (f.them.move === "swing" && !f.them.thrown && f.them.t > 0.25) throwMove(f, "slip"); };
    const all = seeds.map((s) => play(s, slow));
    expect(all.filter((r) => r.end === "tired-out").length).toBeGreaterThan(150);
  });
  it("two on one is worse, and can still be got through by slipping", () => {
    const both = (how: (f: Fight) => void) => (f: Fight) => { if (f.time > 5) jumpIn(f); how(f); };
    const two = (f: Fight) => { if ([f.them, f.friend].some((m) => m?.move === "swing" && !m.thrown && m.t > 0.25)) throwMove(f, "slip"); else watch(f); };
    expect(wins(both(mash))).toBeLessThan(wins(mash));
    expect(wins(both(two))).toBeGreaterThan(0.6);
    expect(seeds.every((s) => friendDoes({ kind: "blocks", woman: false, look: s }, { known: true, love: 3, hard: 0, foul: 0 }, (s % 100) / 100) !== "jumps-in")).toBe(true);
  });
  it("can be walked out of", () => {
    expect(play(1, () => {}, 80, 1, 8).end).toBe("ran");
    expect(play(1, () => {}, 80, 1, REACH + 1).end).toBe("tired-out");
  });
});

describe("what the block makes of you", () => {
  const kinds: StreetPersonKind[] = ["resident", "elder", "youth", "worker", "shopper", "hustler", "unhoused", "blocks"];
  it("has a line for everything, and anybody can square up", () => {
    const squared = new Set<string>();
    for (const kind of kinds) for (const woman of [false, true]) for (const seed of seeds.slice(0, 40)) {
      const p: Stranger = { kind, woman, look: seed * 31 }, roll = dice(seed + 1);
      for (const play of ["love", "crack", "press", "ask"] as const) for (const foul of [0, 3]) for (const love of [0, 3]) for (const round of [0, 1, 3]) {
        const o = approach(p, play, { known: false, love, hard: 0, foul }, round, roll);
        expect(REPLIES).toHaveProperty(o.says);
        if (o.then === "squares") squared.add(`${kind}:${woman}`);
      }
      for (const a of ["dont-bang", "explain", "claim", "walk-off"] as const) for (const came of ["check", "take", "fight"] as const) for (const flag of [true, false]) expect(REPLIES).toHaveProperty(answer(a, came, flag, roll).says);
    }
    for (const who of ["resident:true", "youth:false", "youth:true", "blocks:true", "blocks:false"]) expect(squared).toContain(who);
  });
  it("pressing somebody's grandmother can bring somebody over", () => {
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
    // By the next day it has grown, and goes round again.
    let next = structuredClone(later);
    while (next.day * 1 === later.day) next = structuredClone(advanceActiveTime(next, 60_000));
    next = structuredClone(advanceActiveTime(next, GROWN));
    const grown = talkOf(next, "reservoir")!;
    expect(grown.grown).toBe(true);
    expect(telling("won-fight", null, true)).toBe(TALK["won-fight"]!.nextDay);
    expect(telling("won-fight", "elder", true)).toBe(TALK["won-fight"]!.elder);
  });
  it("has no answer that is always safe, and saying you don't bang is the safest", () => {
    const risk = (a: keyof typeof RISK) => 0.55 * RISK[a].check + 0.27 * RISK[a].take + 0.18 * RISK[a].fight;
    for (const a of ["explain", "claim", "walk-off"] as const) expect(risk(a)).toBeGreaterThan(risk("dont-bang"));
    for (const a of ["dont-bang", "explain", "claim", "walk-off"] as const) expect(RISK[a].fight).toBeGreaterThan(0.3);
    expect(answer("claim", "fight", false, () => 0.99).then).toBe("squares");
  });
  it("asks for the bandana, and lets you keep it if you put it away right", () => {
    expect(answer("dont-bang", "check", true, () => 0.9).then).toBe("wants");
    expect(answer("dont-bang", "check", false, () => 0.9).then).toBe("leaves");
    expect(yieldFlag("keep", "take", () => 0.9)).toMatchObject({ deed: "kept-it", then: "leaves" });
    expect(yieldFlag("refuse", "take", () => 0.5).then).toBe("squares");
    const s = newGame("Cousin", "south");
    expect(flagOf(s)).toBe("worn");
    seenDoing(s, "kept-it", "reservoir");
    expect(flagOf(deserialize(serialize(s)))).toBe("put-up");
  });
  it("comes back to you about a claim, until you answer for it", () => {
    const s = newGame("Cousin", "south");
    seenDoing(s, "claimed", "reservoir");
    expect(answerFor(s, "reservoir")).toBeNull();
    const later = structuredClone(advanceActiveTime(s, HEARD + 1000));
    expect(answerFor(later, "reservoir")).toBe("claimed");
    seenDoing(later, "gave-name", "reservoir");
    expect(answerFor(later, "reservoir")).toBeNull();
  });
  it("gives you a name for what you keep doing", () => {
    const s = newGame("Cousin", "south");
    seenDoing(s, "won-fight", "reservoir");
    expect(nickname(s, "reservoir")).toBeNull();
    seenDoing(s, "won-fight", "reservoir");
    expect(nickname(s, "reservoir")).toBe("winner");
    seenDoing(s, "ran", "reservoir"); seenDoing(s, "ran", "reservoir");
    expect(nickname(s, "reservoir")).toBe("runner");
  });
  const lost = (over: Partial<Fought> = {}): Fought => ({ who: { kind: "blocks", woman: false, look: 77 }, started: false, came: "check", end: "lost", jumped: false, hood: "reservoir", ...over });
  it("losing has no price of its own: it depends what it was about", () => {
    const s = newGame("Cousin", "south"), me = () => s.characters[s.playerId], had = cash(me());
    expect(settleFight(s, lost(), () => 0.5)).toMatchObject({ took: null, hospital: false });
    expect(settleFight(s, lost({ came: null, started: true }), () => 0.5).took).toBeNull();
    expect(flagOf(s)).toBe("worn");
    expect(cash(me())).toBe(had);
    // Somebody who came to rob you robs you: what is showing first, then your pocket.
    expect(settleFight(s, lost({ came: "take" }), () => 0.5).took).toBe("bandana");
    expect(flagOf(s)).toBe("gone");
    const took = settleFight(s, lost({ came: "take" }), () => 0.5).took as number;
    expect(took).toBeGreaterThan(0);
    expect(cash(me())).toBe(had - took);
    // Two of them who came to hurt you can put you in the hospital.
    expect(settleFight(s, lost({ came: "fight", jumped: true }), () => 0).hospital).toBe(true);
    expect(me().status).toBe("laying-low");
  });
  it("going after a woman or a teenager follows you, and defending yourself from one doesn't", () => {
    for (const who of [{ kind: "resident", woman: true, look: 900 }, { kind: "youth", woman: false, look: 41 }] as Stranger[]) {
      const s = newGame("Cousin", "south");
      s.characters[s.playerId].neighborhoodStanding.reservoir = 20;
      const out = settleFight(s, lost({ who, started: true, came: null, end: "won" }), () => 0.5);
      expect(out).toMatchObject({ deed: "targeted" });
      const grudge = s.danger.conflicts.find((c) => c.participants.includes(out.grudge!) && c.participants.includes(s.playerId))!;
      expect(grudge.seriousness).toBeGreaterThanOrEqual(50);
      expect(s.characters[s.playerId].neighborhoodStanding.reservoir).toBeLessThan(20);
      expect(s.characters[s.playerId].notoriety).toBeGreaterThan(0);
      expect(standing(s, "reservoir").foul).toBeGreaterThanOrEqual(3);
      expect(s.events.some((e) => e.world?.kind === "violence" && e.actors[0] === s.playerId)).toBe(true);
      expect(answerFor(structuredClone(advanceActiveTime(s, HEARD + 1000)), "reservoir")).toBe("targeted");
      deserialize(serialize(s));
      const self = newGame("Cousin", "south");
      expect(settleFight(self, lost({ who, end: "won" }), () => 0.5)).toMatchObject({ deed: "won-fight", grudge: null });
      expect(self.danger.conflicts.length).toBe(newGame("Cousin", "south").danger.conflicts.length);
    }
  });
  it("teaches the skills shootings are survived with, once a day", () => {
    const s = newGame("Cousin", "south"), xp = () => skillsOf(s.characters[s.playerId]).xp.survival;
    settleFight(s, lost(), () => 0.5);
    const once = xp();
    expect(once).toBeGreaterThan(0);
    settleFight(s, lost(), () => 0.5);
    expect(xp()).toBe(once);
  });
  it("runs on the Social skill: it helps you talk, never makes you safe, and talking teaches it once a day", () => {
    const s = newGame("Cousin", "south"), me = s.characters[s.playerId], xp = () => skillsOf(me).xp.social;
    expect(wayWithWords(me)).toBe(0);
    const at = (r: number, words: number) => answer("dont-bang", "fight", false, () => r, words).then;
    expect([at(0.4, 0), at(0.4, 1)]).toEqual(["squares", "leaves"]);
    expect(at(0.2, 1)).toBe("squares");
    expect(answer("claim", "fight", false, () => 0.99, 1).then).toBe("squares");
    const good = answer("dont-bang", "take", false, () => 0.99), had = xp();
    learnTalking(s, good, "check");
    expect(xp()).toBe(had);
    learnTalking(s, good, "take");
    expect(xp()).toBe(had + 100);
    learnTalking(s, good, "fight");
    expect(xp()).toBe(had + 100);
    me.skills.social = 100;
    expect(wayWithWords(me)).toBe(1);
  });
  it("swinging first lands clean, never ends it, and running one back starts from how the last one left you", () => {
    const f = newFight(80, 1);
    swingFirst(f);
    const beats = Array.from({ length: 20 }, () => stepFight(f, 1 / 60, 1.25, () => 0.5)).flat();
    expect(beats.some((b) => b.what === "clean" && b.by === "you")).toBe(true);
    expect(f.end).toBeNull();
    const again = newFight(80, 1), later = newFight(80, 1);
    carryOver(again, 90, 60, 5); carryOver(later, 90, 60, 200);
    expect(again.you.hurt).toBeGreaterThan(50);
    expect(again.them.hurt).toBeLessThan(80);
    expect([later.you.hurt, later.them.hurt]).toEqual([0, 0]);
  });
  it("some take a fade, some take off, and somebody you already fought mostly wants it back", () => {
    const all = seeds.map((s) => ({ kind: "resident", woman: false, look: s * 31 }) as Stranger), roll = dice(9);
    const yes = (beef: boolean) => all.filter((p) => fade(p, roll, beef).then === "squares").length / all.length;
    expect(yes(false)).toBeGreaterThan(0.3);
    expect(yes(false)).toBeLessThan(0.9);
    expect(yes(true)).toBeGreaterThan(yes(false) + 0.1);
    const stand = all.filter((p) => standsUp(p)).length / all.length;
    expect(stand).toBeGreaterThan(0.4);
    expect(stand).toBeLessThan(0.95);
    for (const p of [...all, { kind: "elder", woman: true, look: 5 } as Stranger]) for (const beef of [true, false]) { expect(REPLIES).toHaveProperty(fade(p, roll, beef).says); expect(REPLIES).toHaveProperty(squash(p, roll).says); }
  });
  it("hitting somebody who never put their hands up, or going back in past an officer, is violence; a fair one isn't", () => {
    const last = (over: Partial<Fought>) => { const s = newGame("Cousin", "south"), out = settleFight(s, lost({ started: true, came: null, ...over }), () => 0); return { out, kind: s.events.filter((e) => e.world).at(-1)!.world!.kind }; };
    expect(last({ end: "bolted" })).toMatchObject({ kind: "violence", out: { deed: "pressed" } });
    expect(last({ end: "broken-up", warned: true }).kind).toBe("violence");
    expect(last({ end: "won", fair: true })).toMatchObject({ out: { grudge: null } });
    expect(last({ end: "won" }).out.grudge).not.toBeNull();
  });
  it("your own people come if they would, once a day, and what they do lands on them too", () => {
    const s = newGame("Cousin", "south"), me = s.playerId;
    s.crew.members = [];
    expect(callPeople(s)).toEqual([]);
    const square = Object.values(s.characters).find((c) => c.id !== me && c.traits.lawful >= 70)!.id;
    s.crew.members = ["mookie", square];
    s.crew.capacity = 4;
    for (const id of s.crew.members) { Object.assign(s.characters[id], { status: "active", stress: 0, availableDay: 0, police: 0 }); Object.assign(s.characters[id].relationships[me] ??= { trust: 0, respect: 0, affection: 0, grievance: 0, history: [] }, { trust: 95, grievance: 0 }); }
    const asked = callPeople(s);
    expect(asked.find((p) => p.id === "mookie")!.comes).toBe(true);
    // Not everybody does that, however much they like you, and nobody does it twice in a day.
    expect(asked.find((p) => p.id === square)).toMatchObject({ comes: false });
    expect(callPeople(s).some((p) => p.comes)).toBe(false);
    const heat = s.characters.mookie.police, out = settleFight(s, lost({ started: true, came: null, end: "won", set: ["mookie"] }), () => 0.9);
    expect(out.deed).toBe("brought-set");
    expect(out.grudge).not.toBeNull();
    expect(s.characters.mookie.police).toBeGreaterThan(heat);
    expect(s.events.some((e) => e.world?.kind === "violence" && e.actors.includes("mookie") && e.actors[0] === me)).toBe(true);
    deserialize(serialize(s));
    // It is easier with them, and still not free.
    const alone = wins(mash, 98, 1.2), helped = wins((f) => { if (f.time > 1 && f.allies.length < 2) joinIn(f); mash(f); }, 98, 1.2);
    expect(helped).toBeGreaterThan(alone + 0.2);
  });
  it("survives a save", () => {
    const s = newGame("Cousin", "south");
    knownIn(s, "reservoir");
    for (let i = 0; i < 40; i++) seenDoing(s, "jokes", "reservoir");
    const back = deserialize(serialize(s));
    expect(streetName(back).deeds.length).toBeLessThanOrEqual(24);
    expect(standing(back, "reservoir").known).toBe(true);
  });
});

describe("somebody you aren't done with", () => {
  it("is still out there minutes later, however far off, on foot and out of sight", () => {
    for (const seed of [3, 11, 29]) {
      const sim = new StreetCrowdSim({ seed }), ctx = { player: { x: 6, z: 2.4 }, seen: () => false, targetCount: 14, hourOfDay: 14, danger: null };
      let people = sim.step(1 / 30, ctx);
      for (let i = 0; i < 60; i++) people = sim.step(1 / 30, ctx);
      const who = people.find((p) => sim.canHold(p.id))!;
      sim.hold(who.id, { x: who.x, z: who.z, heading: 0, speed: 0, act: null });
      sim.keep(who.id);
      sim.letGo(who.id, ctx.player);
      let missing = 0;
      for (let i = 0; i < 10 * 180; i++) if (!sim.step(0.1, ctx).some((p) => p.id === who.id)) missing++;
      expect(missing).toBe(0);
    }
  });
});
