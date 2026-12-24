import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { advanceDay } from "../core/TimeSystem";
import { cash, player } from "../core/GameState";
import { doTheMove } from "./chainsFixtures";
import { startMove } from "../systems/MovingJob";
import { BLOWN_COST, FOR_YOUR_TIME, HUSH, STOCK_FLOOR, STOCK_PAY, THIEF, TONYA, askForStock, blowTail, findStock, settleStock, stockAnswers, stockOf, stockOffered, stockPay, takeCut, takeStockJob } from "../systems/MissingStock";
import { deserialize, serialize } from "../persistence/SaveSystem";

function ready() {
  const s = newGame("Watcher", "reservoir");
  startMove(s);
  return structuredClone(advanceDay(doTheMove(s)));
}
const found = () => { const s = ready(); takeStockJob(s); findStock(s); return s; };
const feels = (s: ReturnType<typeof ready>, id: string) => ({ ...s.characters[id].relationships[s.playerId] });

describe("Ms. Tonya's missing stock", () => {
  it("is offered the day after Uncle Jaybo's move, once, while both of them are around", () => {
    const s = newGame("Watcher", "reservoir");
    expect(stockOffered(s)).toBe(false);
    startMove(s);
    const same = doTheMove(s);
    expect(stockOffered(same)).toBe(false);
    const next = structuredClone(advanceDay(same));
    expect(stockOffered(next)).toBe(true);
    const gone = structuredClone(next);
    gone.characters[THIEF].status = "arrested";
    expect(stockOffered(gone)).toBe(false);
    takeStockJob(next);
    expect(stockOf(next)).toEqual({ status: "asked", blown: 0 });
    expect(stockOffered(next)).toBe(false);
  });
  it("costs you each time he sees you, down to a floor", () => {
    const s = ready();
    takeStockJob(s);
    blowTail(s);
    expect(stockPay(s)).toBe(STOCK_PAY - BLOWN_COST);
    for (let i = 0; i < 9; i++) blowTail(s);
    expect(stockPay(s)).toBe(STOCK_FLOOR);
    findStock(s); blowTail(s);
    expect(stockOf(s)!.blown).toBe(10);
  });
  it("telling her pays, and the Blocc Boys hear who talked", () => {
    const s = found(), before = cash(player(s)), t = feels(s, TONYA), j = feels(s, THIEF), riq = feels(s, "big-riq");
    settleStock(s, "told"); settleStock(s, "told");
    expect(cash(player(s))).toBe(before + STOCK_PAY);
    expect(feels(s, TONYA).trust).toBeGreaterThan(t.trust);
    expect(feels(s, THIEF).grievance).toBeGreaterThan(j.grievance);
    expect(feels(s, "big-riq").trust).toBeLessThan(riq.trust);
  });
  it("asking right gets it back quietly; asking wrong leaves telling her or taking the cut", () => {
    const s = found(), j = feels(s, THIEF);
    expect(askForStock(s, "people")).toBe(true);
    expect(stockAnswers(s)).toEqual(["returned"]);
    takeCut(s);
    expect(stockOf(s)!.deal).toBe("returned");
    settleStock(s, "returned");
    expect(feels(s, THIEF).trust).toBeGreaterThan(j.trust);
    const wrong = found();
    expect(askForStock(wrong, "threat")).toBe(false);
    expect(askForStock(wrong, "business")).toBe(false);
    expect(stockAnswers(wrong)).toEqual(["told"]);
    takeCut(wrong);
    expect(stockAnswers(wrong)).toEqual(["cut", "crossed"]);
  });
  it("the cut is dirty money, and playing both sides is the worst thing you can do to him", () => {
    const s = found(), dirty = player(s).wallet.illicit, clean = player(s).wallet.clean;
    takeCut(s); takeCut(s);
    expect(player(s).wallet.illicit).toBe(dirty + HUSH);
    const both = structuredClone(s), told = found();
    settleStock(s, "cut");
    expect(player(s).wallet.clean).toBe(clean + FOR_YOUR_TIME);
    settleStock(both, "crossed"); settleStock(told, "told");
    expect(feels(both, THIEF).grievance).toBeGreaterThan(feels(told, THIEF).grievance);
  });
  it("is kept by a save at every step, and a damaged one is refused", () => {
    const s = ready();
    takeStockJob(s); blowTail(s);
    expect(deserialize(serialize(s)).neighbors).toEqual(s.neighbors);
    findStock(s); takeCut(s); settleStock(s, "cut");
    expect(deserialize(serialize(s)).neighbors).toEqual(s.neighbors);
    s.neighbors!.stock!.eventId = "event-nowhere";
    expect(() => deserialize(serialize(s))).toThrow();
  });
});
