import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { EQUIPMENT, equipmentOf } from "../systems/Equipment";
import { equipmentContactError } from "../systems/Robbery";
import { skillRank } from "../systems/Skills";
import { peopleOf } from "../systems/StreetFights";
import { mindsBandana, reason } from "../systems/StreetHoods";
import { answer, sameSide, type Stranger } from "../systems/StreetTalk";
import { BY_CREW, CALLED, CLAIMED_HOME, EXPLAIN, TIPS } from "../strip/story/streetLines";
import { groundAt } from "../strip/story/street";

const p = (kind: Stranger["kind"], look = 8): Stranger => ({ kind, woman: false, look });
describe("every hood", () => {
  it("knows whose ground it is", () => {
    expect(groundAt(4, 5)).toEqual({ hood: "reservoir", area: "reservoir", crews: ["blocks"] });
    expect(groundAt(90, 252)).toMatchObject({ hood: "south", crews: ["backstreet"] });
    expect(groundAt(246, 2)).toMatchObject({ hood: "rio", crews: ["angels"] });
    expect(groundAt(79, -219)).toMatchObject({ hood: "nawf", crews: ["blips", "muds"] });
    expect(groundAt(100, 20)).toMatchObject({ hood: "downtown", crews: [] });
    // The corners between two hoods have no zone of their own in the engine.
    expect(groundAt(245, 180)).toMatchObject({ hood: "south", area: "southeast", crews: ["angels"] });
  });
  it("only stops you where somebody has a reason to", () => {
    const at = (x: number, z: number) => groundAt(x, z);
    expect(reason(at(4, 5), false, "worn")?.why).toBe("new-face");
    expect(reason(at(4, 5), true, "worn")).toBeNull();
    // The Eastside doesn't care who you are. It cares what is in your pocket.
    expect(reason(at(246, 2), false, "worn")?.why).toBe("bandana");
    expect(reason(at(246, 2), false, "put-up")).toBeNull();
    // The Nawf only where the two are fighting over the block.
    expect(reason(at(79, -219), false, "worn")?.why).toBe("war");
    expect(reason(at(-60, -320), false, "worn")).toBeNull();
    expect(reason(at(100, 20), false, "worn")).toBeNull();
  });
  it("hears the same answer its own way", () => {
    const squares = (by: Stranger["kind"]) => answer("claim", "check", false, () => 0.2, 0, by).then === "squares";
    expect([squares("backstreet"), squares("angels"), squares("blips"), squares("muds")]).toEqual([false, true, true, true]);
    // At home too, it can go wrong.
    expect(answer("claim", "check", false, () => 0.05, 0, "backstreet").then).toBe("squares");
    expect(["blocks", "angels", "backstreet", "blips", "muds"].filter((k) => mindsBandana(k as Stranger["kind"]))).toEqual(["blocks", "angels"]);
  });
  it("keeps the two sides of a war apart, and sends the right people after you", () => {
    expect(sameSide(p("blips"), p("muds"))).toBe(false);
    expect(sameSide(p("blips"), p("blips"))).toBe(true);
    expect(sameSide(p("resident"), p("worker"))).toBe(true);
    const s = newGame("Cousin", "reservoir");
    for (const kind of ["blocks", "backstreet", "angels", "blips", "muds"] as const) for (const look of [8, 800, 80000]) expect(peopleOf(s, p(kind, look), "south")?.affiliation).toBe(kind);
  });
  it("has words for every crew", () => {
    for (const k of ["backstreet", "angels", "blips", "muds"] as const) { expect(BY_CREW[k]).toBeDefined(); expect(EXPLAIN[k]).toBeDefined(); expect(CALLED[k]).toBeDefined(); }
    for (const z of ["south", "rio", "nawf", "downtown"] as const) expect(TIPS[z]!.length).toBeGreaterThan(0);
    expect(CLAIMED_HOME.length).toBeGreaterThan(0);
  });
});

describe("a gun is earned", () => {
  it("is not in anybody's New Game pockets, and nobody sells one to somebody with no name", () => {
    for (const home of ["reservoir", "south"] as const) {
      const s = newGame("Cousin", home), me = s.characters[s.playerId];
      expect(equipmentOf(me).owned).toEqual([]);
      expect((me.inventory?.slots ?? []).filter((x) => x.kind === "equipment" || x.itemId in EQUIPMENT || x.itemId === "combat-ammo")).toEqual([]);
      expect(skillRank(me, "combat")).toBeLessThan(2);
      for (const id of Object.keys(s.characters)) if (id !== s.playerId) expect(equipmentContactError(s, id)).toBeTruthy();
    }
  });
});
