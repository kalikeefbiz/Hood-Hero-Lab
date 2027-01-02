import { describe, expect, it } from "vitest";
import { gaze, type Onlooker, type Scene } from "../strip/attention";
import { fits, inHours } from "../strip/overheard";
import { ABOUT_YOU, ARGUES, BRUSHED, CHATS, NEWS, RINGSIDE } from "../strip/story/overheardLines";

const calm: Scene = { player: { x: 0, z: 3, speed: 0 }, gun: false, trouble: null, name: { known: false, love: 0, hard: 0, foul: 0 } };
const person = (look: number, more: Partial<Onlooker> = {}): Onlooker => ({ x: 0, z: 0, heading: 0, look, kind: "resident", ...more });
/** How much of a minute people spend looking at the player. */
const looks = (s: Scene, more: Partial<Onlooker> = {}) => {
  let n = 0;
  for (let who = 1; who <= 40; who++) for (let t = 0; t < 60; t += 2) { const g = gaze(person(who, more), s, t); if (g && g.z === s.player.z) n++; }
  return n / 1200;
};

describe("who people look at", () => {
  it("gives the player a look now and then, not a stare from everybody", () => {
    expect(looks(calm)).toBeGreaterThan(0.25);
    expect(looks(calm)).toBeLessThan(0.6);
    expect(looks(calm, { kind: "blocks" })).toBeGreaterThan(looks(calm));
    expect(looks(calm, { busy: true })).toBeLessThan(0.3);
  });
  it("doesn't look behind itself or at somebody far off", () => {
    expect(looks(calm, { heading: Math.PI })).toBe(0);
    expect(looks({ ...calm, player: { x: 0, z: 12, speed: 0 } })).toBe(0);
  });
  it("turns every head to a gun, and to trouble before the player", () => {
    expect(looks({ ...calm, gun: true })).toBe(1);
    for (let t = 0; t < 30; t++) expect(gaze(person(3), { ...calm, trouble: { x: 6, z: 6 } }, t)).toMatchObject({ x: 6, z: 6 });
  });
  it("nods at people it knows and never at whoever bothers people", () => {
    const nods = (name: Scene["name"]) => { let n = 0; for (let who = 1; who <= 60; who++) for (let t = 0; t < 40; t += 0.2) if (gaze(person(who), { ...calm, name }, t)?.nod) n++; return n; };
    expect(nods({ known: true, love: 2, hard: 0, foul: 0 })).toBeGreaterThan(nods(calm.name));
    expect(nods({ known: true, love: 2, hard: 0, foul: 4 })).toBe(0);
  });
});

describe("what people say to each other", () => {
  const everything = [...CHATS, ...NEWS].flatMap((c) => c.lines).concat(Object.values(ABOUT_YOU).flat(2) as string[], Object.values(ARGUES).flatMap((a) => [...a.starts, ...a.answers]), RINGSIDE, BRUSHED);
  it("fits over a head on a phone", () => { for (const l of everything) expect(l.length, l).toBeLessThanOrEqual(70); });
  it("has something for everybody, everywhere, at any hour", () => {
    for (const hood of ["reservoir", "downtown", "rio", "south", "southwest", "southeast", "nawf", null] as const)
      for (const kind of ["resident", "elder", "youth", "commuter", "blips", "named"] as const)
        for (let hour = 0; hour < 24; hour += 3) expect(CHATS.filter((c) => fits(c, kind, kind === "named", hood, hour)).length).toBeGreaterThan(10);
  });
  it("keeps people with a name to small talk, and a hood's talk in that hood", () => {
    for (const c of CHATS) {
      if (c.who || c.hoods) expect(fits(c, "named", true, "nawf", 12)).toBe(false);
      if (c.hoods && !c.hoods.includes("rio")) expect(fits(c, c.who?.[0] ?? "resident", false, "rio", 12)).toBe(false);
    }
  });
  it("knows that one in the morning is late at night", () => {
    expect(inHours(1, { from: 22, to: 29 })).toBe(true);
    expect(inHours(12, { from: 22, to: 29 })).toBe(false);
  });
});
