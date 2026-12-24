import { describe, expect, it } from "vitest";
import { cash, player } from "../core/GameState";
import { newGame } from "../core/Simulation";
import { advanceDay } from "../core/TimeSystem";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { HEADS } from "../strip/story/chairHeads";
import { Lineup } from "../strip/story/clippers";
import { informationOf } from "../systems/InformationChannels";
import { startMove } from "../systems/MovingJob";
import { takeStockJob } from "../systems/MissingStock";
import { CUSTOMERS, CUT_PAY, HAT_DAYS, chairTalk, cutsOf, cutsOffered, finishCut, finishCuts, gradeOf, nextCustomer, takeClippers, wearsHat } from "../systems/SidewalkCuts";
import { doTheMove } from "./chainsFixtures";

function ready() {
  const s = newGame("Barber", "reservoir");
  startMove(s);
  return structuredClone(advanceDay(advanceDay(doTheMove(s))));
}
const chair = () => { const s = ready(); takeClippers(s); return s; };
const feels = (s: ReturnType<typeof ready>, id: string) => ({ ...s.characters[id].relationships[s.playerId] });

describe("sidewalk cuts", () => {
  it("is offered two days after the move, once, and waits for Ms. Tonya's business to be settled", () => {
    const s = ready();
    expect(cutsOffered(s)).toBe(true);
    const busy = structuredClone(s);
    takeStockJob(busy);
    expect(cutsOffered(busy)).toBe(false);
    takeClippers(s);
    expect(cutsOffered(s)).toBe(false);
    expect(nextCustomer(s)).toBe("mr-lewis");
  });
  it("pays by how it came out, in turn, and only once a head", () => {
    const s = chair(), before = cash(player(s));
    expect(finishCut(s, "boogie", 100)).toBeNull();
    expect(finishCut(s, "mr-lewis", 95)).toBe("crisp");
    expect(finishCut(s, "mr-lewis", 95)).toBeNull();
    expect(finishCut(s, "big-riq", 50)).toBe("rough");
    expect(cash(player(s))).toBe(before + CUT_PAY.crisp + CUT_PAY.rough);
    finishCuts(s);
    expect(cutsOf(s)!.status).toBe("cutting"); // Boogie is still waiting
  });
  it("puts a hat on Boogie for a week over a pushed back hairline, and the block hears why", () => {
    let s = chair();
    const riq = feels(s, "dooda");
    finishCut(s, "mr-lewis", 80); finishCut(s, "big-riq", 80);
    expect(finishCut(s, "boogie", 10)).toBe("pushed");
    expect(feels(s, "dooda").respect).toBeLessThan(riq.respect);
    expect(wearsHat(s)).toBe(true);
    for (let i = 1; i < HAT_DAYS; i++) s = structuredClone(advanceDay(s));
    expect(wearsHat(s)).toBe(true);
    expect(wearsHat(structuredClone(advanceDay(s)))).toBe(false);
  });
  it("a crisp one sends people your way, and Unc Ray closes it out", () => {
    const s = chair(), was = feels(s, "dooda"), ray = feels(s, "unc-ray");
    for (const id of CUSTOMERS) finishCut(s, id, 96);
    expect(wearsHat(s)).toBe(false);
    expect(feels(s, "dooda").trust).toBeGreaterThan(was.trust);
    finishCuts(s);
    expect(cutsOf(s)!.status).toBe("done");
    expect(feels(s, "unc-ray").trust).toBeGreaterThan(ray.trust);
    expect(cutsOf(deserialize(serialize(s)))).toEqual(cutsOf(s));
  });
  it("chair talk passes on something real that you hadn't heard", () => {
    const s = chair();
    expect(chairTalk(s, "mr-lewis")).toBeNull();
    informationOf(s).rumors.push({ id: "r1", sourceEventId: s.events[0].id, day: s.day, title: "Word", text: "Somebody hit the pawn.", visibility: "street_public", knownByPlayer: false });
    expect(chairTalk(s, "mr-lewis")).toBe("Somebody hit the pawn.");
    expect(informationOf(s).rumors.at(-1)).toMatchObject({ knownByPlayer: true, heardFromId: "mr-lewis" });
    expect(chairTalk(s, "boogie")).toBeNull();
  });
  it("won't load a record that couldn't have come from playing", () => {
    const s = chair();
    cutsOf(s)!.hatUntil = 9;
    expect(() => deserialize(serialize(s))).toThrow();
  });
});

describe("the clippers", () => {
  /** Follow the line this far past it, at this speed. */
  const trace = (id: keyof typeof HEADS, past: number, speed: number, every = 1) => {
    const l = new Lineup(HEADS[id].lines, HEADS[id].fuzz.reach);
    l.spots.filter((_, i) => i % every === 0).forEach((s) => l.cut(l.edge(s.x + s.nx * past, s.y + s.ny * past, speed)));
    return l;
  };
  it("nothing cut is nothing done", () => {
    const l = new Lineup(HEADS.boogie.lines, 40);
    expect(l.done).toBe(0);
    expect(gradeOf(l.score)).toBe("pushed");
  });
  it("following the line steadily is crisp on every head, wobble and all", () => {
    for (const id of CUSTOMERS) for (const past of [-9, 0, 9]) {
      const l = trace(id, past, 200);
      expect(l.done, `${id} ${past}`).toBeGreaterThan(0.95);
      expect(gradeOf(l.score), `${id} ${past}`).toBe("crisp");
    }
  });
  it("rushing it pushes the hairline back", () => {
    for (const id of CUSTOMERS) expect(["rough", "pushed"]).toContain(gradeOf(trace(id, 0, 1500).score));
  });
  it("one bad slip costs the crisp line but isn't a disaster", () => {
    const l = trace("mr-lewis", 0, 200), s = l.spots[30];
    l.cut({ x: s.x + s.nx * 26, y: s.y + s.ny * 26, nx: s.nx, ny: s.ny });
    expect(["good", "rough"]).toContain(gradeOf(l.score));
  });
  it("stopping short leaves it undone", () => expect(trace("boogie", -25, 200).done).toBeLessThan(0.1));
});
