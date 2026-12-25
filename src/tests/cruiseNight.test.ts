import { describe, expect, it } from "vitest";
import { cash, player } from "../core/GameState";
import { newGame } from "../core/Simulation";
import { advanceDay, advanceWorldTime } from "../core/TimeSystem";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { BEAT, CLEAN, CLOSE, Hitter, inchesOf, RAMIREZ, SHOW } from "../strip/story/switches";
import { CRUISE_PAY, HOP_PRIZE, SLAM_COST, cruiseHours, cruiseOf, cruiseOffered, cruiseOn, cruisePay, finishCruise, finishRound, takeSwitches } from "../systems/CruiseNight";
import { startMove } from "../systems/MovingJob";
import { takeClippers } from "../systems/SidewalkCuts";
import { doTheMove } from "./chainsFixtures";

function ready() {
  const s = newGame("Switches", "reservoir");
  startMove(s);
  return structuredClone(advanceDay(advanceDay(advanceDay(doTheMove(s)))));
}
const on = () => { const s = ready(); takeSwitches(s); return s; };
const feels = (s: ReturnType<typeof ready>, id: string) => ({ ...s.characters[id].relationships[s.playerId] });

describe("cruise night", () => {
  it("is offered three days after the move, once, between other favors and before the war", () => {
    const s = ready();
    expect(cruiseOffered(s)).toBe(true);
    const busy = structuredClone(s);
    takeClippers(busy);
    expect(cruiseOffered(busy)).toBe(false);
    let late = on();
    expect(cruiseOffered(late)).toBe(false);
    expect(cruiseOn(late)).toBe(true);
    while (!late.politics?.stationIncident.resolved) late = structuredClone(advanceDay(late));
    expect(cruiseOn(late)).toBe(false);
  });
  it("runs from late afternoon until two in the morning", () => {
    const s = ready();
    expect(cruiseHours(s)).toBe(false);
    expect(cruiseHours(advanceWorldTime(s, 10 * 60))).toBe(true);
    expect(cruiseHours(advanceWorldTime(s, 19 * 60))).toBe(true);
    expect(cruiseHours(advanceWorldTime(s, 21 * 60))).toBe(false);
  });
  it("pays for the work, more for beating Ramirez, less for every slam, and only after three rounds", () => {
    const s = on(), before = cash(player(s)), blocks = feels(s, "dooda");
    finishRound(s, { score: 80, slams: 1 });
    finishCruise(s);
    expect(cruiseOf(s)!.status).toBe("on");
    finishRound(s, { score: 70, slams: 0 });
    finishRound(s, { score: 90, slams: 0, inches: 52, won: true });
    finishRound(s, { score: 90, slams: 9 });
    expect(cruiseOf(s)).toMatchObject({ scores: [80, 70, 90], slams: 1, inches: 52, won: true });
    finishCruise(s); finishCruise(s);
    expect(cash(player(s))).toBe(before + CRUISE_PAY + HOP_PRIZE - SLAM_COST);
    expect(player(s).organizationStanding.angels).toBeGreaterThan(newGame("Same", "reservoir").characters[s.playerId].organizationStanding.angels);
    expect(feels(s, "dooda").trust).toBeLessThan(blocks.trust);
  });
  it("never pays less than nothing", () => expect(cruisePay({ status: "on", scores: [0, 0, 0], slams: 12, won: false })).toBe(0));
  it("survives a save, and a save that couldn't have happened doesn't", () => {
    const s = on();
    for (let i = 0; i < 3; i++) finishRound(s, { score: 60, slams: 0, inches: 40, won: false });
    finishCruise(s);
    expect(cruiseOf(deserialize(serialize(s)))).toEqual(cruiseOf(s));
    s.neighbors!.cruise!.scores.pop();
    expect(() => deserialize(serialize(s))).toThrow(/cruise night/);
  });
});

describe("the switches", () => {
  const play = (n: number, off: (i: number) => number | null) => {
    const h = new Hitter(SHOW[n]);
    for (const [i, note] of SHOW[n].notes.entries()) { const d = off(i); h.tick(note.t + (d ?? 0)); if (d !== null) h.press(note.kind, note.t + d); }
    h.tick(SHOW[n].length + 1);
    return h;
  };
  it("a clean round is worth everything, and goes higher than Ramirez", () => {
    for (const n of [0, 1, 2]) expect(play(n, () => 0)).toMatchObject({ score: 100, missed: 0, stray: 0, slams: 0 });
    expect(play(2, () => 0).best).toBe(inchesOf(1));
    expect(play(2, () => 0).won).toBe(true);
  });
  it("an ordinary player can beat him: half the hits only close, and two missed", () => {
    expect(play(2, (i) => (i === 4 || i === 24 ? null : i % 2 ? 0 : (CLEAN + CLOSE) / 2)).won).toBe(true);
  });
  it("missing every other one doesn't", () => {
    const h = play(2, (i) => (i % 2 ? null : 0));
    expect(h.won).toBe(false);
    expect(h.best).toBeLessThanOrEqual(RAMIREZ[1]);
  });
  it("mashing brings her down hard; standing there doesn't", () => {
    const h = new Hitter(SHOW[0]);
    for (let t = BEAT; t < SHOW[0].length; t += 0.13) { h.tick(t); h.press("front", t); }
    expect(h.slams).toBeGreaterThan(2);
    expect(h.score).toBeLessThan(40);
    expect(play(0, () => null)).toMatchObject({ slams: 0, score: 0, best: 0 });
  });
  it("letting go while she is up brings her down too", () => {
    expect(play(0, (i) => (i > 9 ? null : 0)).slams).toBe(1);
  });
  it("every note is inside the player's own turn", () => {
    for (const r of SHOW) for (const n of r.notes) expect(r.turns.some((t) => t.who === "you" && n.t >= t.from && n.t < t.to)).toBe(true);
  });
});
