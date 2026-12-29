import { describe, expect, it } from "vitest";
import { openingObjective, storyWord } from "../strip/story/chains";
import { newGame } from "../core/Simulation";
import { cash, player, type GameState } from "../core/GameState";
import { doTheMove } from "./chainsFixtures";
import { BREAKAGE, MOVING_ITEMS, MOVING_PAY, breaks, brokenCount, finishMove, handleItem, loadedCount, movingPay, startMove, truckLoaded } from "../systems/MovingJob";
import { deserialize, serialize } from "../persistence/SaveSystem";

const job = () => { const s = newGame("Mover", "south"); startMove(s); return s; };
const earned = (before: GameState, after: GameState, id: string) => cash(after.characters[id]) - cash(before.characters[id]);

describe("Flacco's uncle's move", () => {
  it("only what suits a thing keeps it whole", () => {
    expect(["soft", "sturdy", "fragile"].map((t) => (["placed", "tossed", "ground"] as const).map((h) => breaks(t as "soft", h)))).toEqual([
      [false, false, false], [false, false, true], [false, true, true],
    ]);
  });
  it("pays both of you in full for a clean job", () => {
    const s = job(), done = doTheMove(s);
    expect(earned(s, done, s.playerId)).toBe(MOVING_PAY);
    expect(earned(s, done, "flacco")).toBe(MOVING_PAY);
    expect(done.events.some((e) => e.title === "Not a scratch")).toBe(true);
  });
  it("takes a set cost per broken thing from your pay and Flacco's", () => {
    const s = job(), done = doTheMove(s, { dishes: "tossed", kitchen: "ground", clothes: "ground", books: "tossed" });
    expect(brokenCount(done)).toBe(2);
    for (const id of [s.playerId, "flacco"]) expect(earned(s, done, id)).toBe(MOVING_PAY - 2 * BREAKAGE);
  });
  it("breaks a thing once, however often it is dropped, and never loads it twice", () => {
    const s = job();
    expect(handleItem(s, "tv", "player", "ground")).toBe(true);
    expect(handleItem(s, "tv", "player", "ground")).toBe(false);
    expect(loadedCount(s)).toBe(0);
    expect(handleItem(s, "tv", "player", "placed")).toBe(false);
    expect(handleItem(s, "tv", "flacco", "tossed")).toBeNull();
    expect(handleItem(s, "piano", "player", "placed")).toBeNull();
    expect(movingPay(s)).toBe(MOVING_PAY - BREAKAGE);
  });
  it("pays once, only when everything is in, and never below nothing", () => {
    const s = job(), before = cash(player(s));
    finishMove(s);
    expect(cash(player(s))).toBe(before);
    for (const { id } of MOVING_ITEMS) { handleItem(s, id, "player", "ground"); handleItem(s, id, "player", "tossed"); }
    expect(truckLoaded(s)).toBe(true);
    expect(brokenCount(s)).toBe(MOVING_ITEMS.filter((i) => i.tough !== "soft").length);
    const pay = movingPay(s);
    finishMove(s); finishMove(s);
    expect(pay).toBeGreaterThanOrEqual(0);
    expect(cash(player(s))).toBe(before + pay);
  });
  it("leads back to Cuzzo once you are paid, whatever work you did before", () => {
    for (const worked of [false, true]) {
      const s = job();
      if (worked) s.streetLife!.workEvent = "earlier-shift";
      for (const { id } of MOVING_ITEMS) handleItem(s, id, "player", "placed");
      finishMove(s);
      expect(storyWord(s).filter((w) => w.from === "mega").map((w) => w.text)).toEqual([expect.stringContaining("Come see me about a pack")]);
      expect(openingObjective(s)).toMatchObject({ characterId: "mega" });
      if (worked) expect(s.streetLife!.workEvent).toBe("earlier-shift");
    }
  });
  it("keeps a half-loaded truck across a save", () => {
    const s = job();
    handleItem(s, "lamp", "player", "tossed");
    handleItem(s, "books", "flacco", "placed");
    expect(deserialize(serialize(s)).streetLife!.move).toEqual(s.streetLife!.move);
  });
});
