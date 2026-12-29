import { describe, expect, it } from "vitest";
import { cash, player } from "../core/GameState";
import { newGame } from "../core/Simulation";
import { advanceDay } from "../core/TimeSystem";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { MARK, Mural, TAG_AGAIN, UNDER, point, pointsOf, type Width } from "../strip/story/mural";
import { GRID } from "../strip/story/muralMap";
import { IMANI, SEEN_COST, WALL_PAY, ZAIRE, answerZaire, finishWall, keepMarks, takeWall, walkedBy, wallOf, wallOffered, wallPay } from "../systems/MemorialWall";
import { startMove } from "../systems/MovingJob";
import { takeClippers } from "../systems/SidewalkCuts";
import { doTheMove } from "./chainsFixtures";

/** Go over every square that needs it, row by row. */
function over(tool: string, width: Width, want: (under: string) => boolean) {
  const marks: string[] = [];
  for (let y = 0; y < GRID.h; y++) {
    let from = -1;
    for (let x = 0; x <= GRID.w; x++) {
      const on = x < GRID.w && want(UNDER[y * GRID.w + x]);
      if (on && from < 0) from = x;
      if (!on && from >= 0) { marks.push(tool + width + point(from * 8 + 4, y * 8 + 4) + point(x * 8 - 4, y * 8 + 4)); from = -1; }
    }
  }
  return marks;
}
const scrubbed = () => over("s", "a", (u) => u !== ".");
const fixed = () => [...scrubbed(), ...["g", "b", "w"].flatMap((c) => over(c, "a", (u) => u === c))];

describe("the memorial as marks", () => {
  it("writes a mark and reads it back", () => {
    const m = "sa" + point(1023, 693) + point(0, 5);
    expect(m).toMatch(MARK);
    expect(pointsOf(m)).toEqual([{ x: 1023, y: 693 }, { x: 0, y: 5 }]);
  });
  it("starts tagged, comes back with the right colours, and is only paint with the wrong ones", () => {
    expect(new Mural().scrubbed).toBe(0);
    const bare = new Mural(scrubbed());
    expect(bare.scrubbed).toBeGreaterThan(0.99);
    expect(bare.restored).toBe(0);
    expect(new Mural(fixed()).restored).toBeGreaterThan(0.95);
    expect(new Mural([...scrubbed(), ...over("b", "a", (u) => u !== ".")]).restored).toBeLessThan(0.1);
  });
  it("slopping a little over the line is forgiven", () => {
    const wide = [...scrubbed(), ...["b", "g", "w"].flatMap((c) => over(c, "c", (u) => u === c))];
    expect(new Mural(wide).restored).toBeGreaterThan(0.85);
  });
  it("going over feathers that were never tagged does no harm, and white on his face does", () => {
    const m = new Mural(fixed()), before = m.restored;
    m.add("we" + point(980, 260) + point(990, 330));
    expect(m.restored).toBeCloseTo(before);
    m.add("we" + point(420, 130) + point(480, 130));
    expect(m.restored).toBeLessThan(before);
  });
  it("what you add of your own takes nothing away, and tagging it again does", () => {
    const m = new Mural([...fixed(), "2a" + point(100, 450) + point(900, 450)]), before = m.restored;
    expect(before).toBeGreaterThan(0.95);
    for (const t of TAG_AGAIN) { expect(t).toMatch(MARK); m.add(t); }
    expect(m.scrubbed).toBeLessThan(0.95);
    expect(m.restored).toBeLessThan(before - 0.1);
  });
});

function ready() {
  const s = newGame("Brush", "reservoir");
  startMove(s);
  let next = doTheMove(s);
  for (let i = 0; i < 4; i++) next = advanceDay(next);
  return structuredClone(next);
}
const on = () => { const s = ready(); takeWall(s); return s; };
const trust = (s: ReturnType<typeof ready>, id: string) => s.characters[id].relationships[s.playerId]?.trust ?? 0;

describe("the wall", () => {
  it("is offered four days after the move, once, between other favors, and never to either side", () => {
    const s = ready();
    expect(wallOffered(s)).toBe(true);
    const busy = structuredClone(s);
    takeClippers(busy);
    expect(wallOffered(busy)).toBe(false);
    const blip = structuredClone(s);
    player(blip).affiliation = "blips";
    expect(wallOffered(blip)).toBe(false);
    takeWall(s);
    expect(wallOffered(s)).toBe(false);
  });
  it("isn't finished until he is back, and then Zaire asks", () => {
    const s = on();
    keepMarks(s, scrubbed(), 40);
    finishWall(s);
    expect(wallOf(s)!.status).toBe("fixing");
    keepMarks(s, fixed(), 96);
    finishWall(s);
    expect(wallOf(s)!.status).toBe("asked");
  });
  it("being seen puts the tag back and comes out of the pay, twice at most", () => {
    const s = on();
    for (let i = 0; i < 3; i++) walkedBy(s, true, TAG_AGAIN);
    expect(wallOf(s)).toMatchObject({ passes: 2, seen: 2 });
    expect(wallOf(s)!.marks).toHaveLength(TAG_AGAIN.length * 2);
    expect(wallPay(wallOf(s)!)).toBe(WALL_PAY - 2 * SEEN_COST);
  });
  it("one side or the other minds what went up, and it stays up", () => {
    const end = (name: boolean) => {
      const s = on(), had = cash(player(s)), was = { imani: trust(s, IMANI), zaire: trust(s, ZAIRE) };
      keepMarks(s, fixed(), 96);
      answerZaire(s, name);
      finishWall(s);
      finishWall(s);
      expect(cash(player(s))).toBe(had + WALL_PAY);
      return { s, imani: trust(s, IMANI) - was.imani, zaire: trust(s, ZAIRE) - was.zaire };
    };
    const no = end(false), yes = end(true);
    expect(no.imani).toBeGreaterThan(0);
    expect(yes.imani).toBeLessThan(0);
    expect(yes.zaire).toBeGreaterThan(0);
    expect(player(yes.s).organizationStanding.blips).toBeGreaterThan(player(no.s).organizationStanding.blips);
    const kept = deserialize(serialize(yes.s));
    expect(wallOf(kept)).toEqual(wallOf(yes.s));
    keepMarks(kept, [], 0);
    expect(wallOf(kept)!.marks.length).toBeGreaterThan(0);
  });
  it("refuses a save with a wall nobody could have painted", () => {
    const s = on();
    wallOf(s)!.seen = 1;
    expect(() => deserialize(serialize(s))).toThrow();
  });
});
