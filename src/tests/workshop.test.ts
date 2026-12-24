import { describe, expect, it } from "vitest";
import { newGame } from "./legacyGame";
import { cash, player, type GameState } from "../core/GameState";
import { advanceDay } from "../core/TimeSystem";
import { WORKSHOP_BALANCE as B } from "../content/workshop";
import type { MerchandiseId } from "../content/street";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { presenceOf } from "../board/presence";
import { queryLocation } from "../city/LocationInteractions";
import { worldTime } from "../core/TimeSystem";
import { advanceStreetSession, startStreetSession } from "../systems/StreetSessions";
import { consignmentTerms } from "../systems/Consignment";
import { acquire, unitPrice } from "../systems/StreetEconomy";
import { skillsOf } from "../systems/Skills";
import { baseline, newExchanges } from "../ui/exchanges";
import {
  advanceWorkshop, bakeState, batchAt, batchUnits, buyStation, buyStationError, inHands, nextStop, orderCrate, orderError,
  packBatch, pickUp, pickUpError, productionRank, putDown, putDownError, rentWorkshop, takeFromShelf, takeLimit, workBatch, workPace,
} from "../systems/Workshop";

type Step = { state: GameState; error: string | null };
const ok = (r: Step) => { expect(r.error).toBeNull(); return r.state; };
const wait = (s: GameState, ms: number) => ({ ...s, cycleElapsedMs: s.cycleElapsedMs + ms });
function shop(money = 5000) {
  const s = newGame("Maker", "south", 77);
  for (const e of s.encounters) e.status = "closed";
  player(s).wallet.clean = money;
  return ok(rentWorkshop(s));
}
const rank = (s: GameState, xp: number) => { const n = structuredClone(s); skillsOf(player(n)).xp.production = xp; return n; };
/** Raw crate to packed goods, by hand. */
function make(s: GameState, id: MerchandiseId, how = 1, spilled = 0) {
  s = wait(ok(orderCrate(s, id)), B.deliveryMs);
  s = ok(pickUp(s, s.workshop!.batches[0].id));
  for (let stop = nextStop(inHands(s)!); stop !== "bench"; stop = nextStop(inHands(s)!)) {
    s = ok(putDown(s, stop));
    if (stop === "oven") s = wait(s, B.bakeMs);
    else s = ok(workBatch(s, stop, how));
    s = ok(pickUp(s, batchAt(s, stop)!.id));
  }
  return ok(packBatch(ok(putDown(s, "bench")), spilled));
}

describe("workshop", () => {
  it("takes Pink Magic from a raw crate to packed goods without AP, and only through every station", () => {
    let s = shop();
    const ap = s.ap;
    s = ok(orderCrate(s, "nightgoods"));
    const id = s.workshop!.batches[0].id;
    expect(pickUpError(s, id)).toBe("It’s on the way.");
    s = ok(pickUp(wait(s, B.deliveryMs), id));
    expect(putDownError(s, "bench")).toContain("mixing table");
    s = ok(putDown(s, "table"));
    // Lifting it off unworked is fine; it still can't be packed.
    s = ok(pickUp(s, id));
    expect(putDownError(s, "bench")).not.toBeNull();
    s = ok(workBatch(ok(putDown(s, "table")), "table", 1));
    expect(workBatch(s, "table", 1).error).not.toBeNull();
    s = ok(packBatch(ok(putDown(ok(pickUp(s, id)), "bench")), 0));
    expect(s.workshop!.shelf).toMatchObject([{ product: "nightgoods", units: 6, quality: 80 }]);
    expect(s.ap).toBe(ap);
    expect(skillsOf(player(s)).xp.production).toBeGreaterThan(0);
    expect(deserialize(serialize(s))).toEqual(s);
  });

  it("turns shelf goods into an ordinary street lot that sells, saves and shows in the feed", () => {
    let s = make(ok(buyStation(shop(), "press")), "knockoffs");
    const seen = baseline(s);
    s = ok(takeFromShelf(s, s.workshop!.shelf[0].id, 4));
    expect(newExchanges(s, seen).exchanges).toMatchObject([{ get: { name: "Knockoff tees", quantity: 4 } }]);
    expect(s.workshop!.shelf[0].units).toBe(2);
    expect(deserialize(serialize(s))).toEqual(s);
    s.presence = { ...presenceOf(s), location: "south.the-lot", zone: "south" };
    let r = startStreetSession(s, "south.the-lot");
    expect(r.error).toBeNull();
    s = r.state;
    s.activeSession!.beats = s.activeSession!.beats.map((b) => ({ ...b, kind: "buyer" as const }));
    while (s.activeSession!.status === "active") s = advanceStreetSession(s, s.activeSession!.id, s.activeSession!.cursor);
    expect(s.street.transactions.length).toBeGreaterThan(0);
    expect(s.events.some((e) => /Knockoff tees for \$/.test(e.text))).toBe(true);
    expect(deserialize(serialize(s))).toEqual(s);
  });

  it("offers each kind of goods on you at a trapping spot, and Quanny only ever takes Pink Magic", () => {
    let s = make(ok(buyStation(shop(), "press")), "knockoffs");
    s = ok(takeFromShelf(s, s.workshop!.shelf[0].id, 3));
    expect(consignmentTerms(s)).toBeNull();
    acquire(s, "mega", "cash");
    for (const e of s.encounters) e.status = "closed";
    s.presence = { ...presenceOf(s), location: "south.the-lot", zone: "south" };
    const { actions } = queryLocation(s, { actorId: s.playerId, locationId: "south.the-lot", peopleHere: [], time: worldTime(s) } as Parameters<typeof queryLocation>[1]);
    expect(actions.filter((a) => a.command.type === "startTrapping").map((a) => a.label)).toEqual([
      "Start trapping · Pink Magic",
      "Start trapping · Knockoff tees",
    ]);
  });

  it("prices goods by how well they were made", () => {
    const s = shop();
    const price = (quality?: number) => unitPrice(s, "south", { category: "nightgoods", quality });
    expect(price(95)).toBeGreaterThan(price(70));
    expect(price(70)).toBeGreaterThan(price(42));
    expect(price()).toBe(unitPrice(s, "south"));
    const good = make(shop(), "nightgoods", 1).workshop!.shelf[0], bad = make(shop(), "nightgoods", 0, 99).workshop!.shelf[0];
    expect(bad.quality).toBeLessThan(good.quality);
    expect(bad.units).toBe(4); // sloppy packing ruins at most a third
  });

  it("needs the right setup, practice and plug for Space Glue, and the oven can burn it", () => {
    let s = shop();
    expect(orderError(s, "spaceglue")).toContain("practice");
    expect(buyStationError(s, "oven")).toContain("practice");
    s = rank(s, 500);
    expect(productionRank(s)).toBe(2);
    expect(orderError(s, "spaceglue")).toBe("You need a lab bench and an industrial oven first.");
    s = ok(buyStation(ok(buyStation(s, "lab")), "oven"));
    for (const c of Object.values(s.characters)) if (c.relationships.player) c.relationships.player.trust = 0;
    expect(orderError(s, "spaceglue")).toContain("plug who trusts you");
    player(s).connections = [...new Set([...player(s).connections, "mega"])];
    s.characters.mega.relationships.player.trust = 40;
    expect(make(s, "spaceglue").workshop!.shelf[0]).toMatchObject({ product: "spaceglue", units: 8 });
    // The same crate left in too long.
    s = wait(ok(orderCrate(s, "spaceglue")), B.deliveryMs);
    const id = s.workshop!.batches[0].id;
    s = ok(pickUp(ok(workBatch(ok(putDown(ok(pickUp(s, id)), "lab")), "lab", 1)), id));
    s = ok(putDown(s, "oven"));
    expect(pickUpError(s, id)).toBe("It isn’t done yet.");
    const burnt = wait(s, B.bakeMs + B.bakeWindowMs + B.bakeSpoilMs);
    expect(bakeState(burnt, batchAt(burnt, "oven")!).score).toBe(0);
    expect(inHands(ok(pickUp(burnt, id)))!.scores).toEqual([1, 0]);
  });

  it("gets faster, takes bigger crates and runs better equipment with practice", () => {
    const s = shop(), better = rank(s, 2000);
    expect(batchUnits(better)).toBeGreaterThan(batchUnits(s));
    expect(workPace(better, "table")).toBeLessThan(workPace(s, "table"));
    expect(buyStationError(s, "table")).toContain("practice");
    const upgraded = ok(buyStation(better, "table"));
    expect(workPace(upgraded, "table")).toBeLessThan(workPace(better, "table"));
    expect(make(upgraded, "nightgoods").workshop!.shelf[0].quality).toBeGreaterThan(make(better, "nightgoods").workshop!.shelf[0].quality);
  });

  it("never gives out more than fits in the player's pockets", () => {
    let s = rank(shop(), 6000);
    for (let i = 0; i < 3; i++) s = make(s, "nightgoods");
    const [a, b] = s.workshop!.shelf.map((x) => x.id);
    s = ok(takeFromShelf(s, a, takeLimit(s, a)));
    const left = takeLimit(s, b);
    expect(left).toBeLessThan(12);
    expect(takeFromShelf(s, b, left + 1).error).not.toBeNull();
  });

  it("bills rent weekly, warns once, then locks the player out", () => {
    let s = shop(B.rent * 2);
    expect(cash(player(s))).toBe(B.rent);
    s.day = s.workshop!.rent.dueDay;
    advanceWorkshop(s);
    expect(cash(player(s))).toBe(0);
    s.day = s.workshop!.rent.dueDay;
    advanceWorkshop(s);
    expect(s.workshop!.rent.overdueSince).toBe(s.day);
    s.day += B.rentGraceDays;
    advanceWorkshop(s);
    expect(s.workshop).toBeUndefined();
    expect(advanceDay(shop()).workshop).toBeDefined();
  });

  it("stays closed until the player has done honest work and learned from Cuzzo", () => {
    const s = newGame("New", "south", 5);
    s.streetLife = { ...s.streetLife!, legacy: false, decision: "unasked", lesson: "waiting" };
    expect(rentWorkshop(s).error).toContain("Cuzzo");
  });

  it("loads a save from before the workshop existed", () => {
    const raw = JSON.parse(serialize(newGame("Old", "south", 9)));
    expect(raw.workshop ?? raw.state?.workshop).toBeUndefined();
    const text = serialize(newGame("Old", "south", 9)).replace(/,"production":0/g, "");
    expect(skillsOf(player(deserialize(text))).xp.production).toBe(0);
  });
});
