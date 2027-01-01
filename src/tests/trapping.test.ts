import { describe, expect, it } from "vitest";
import { carriedLotQuantity } from "../systems/Inventory";
import { missStreetBuyer, sessionRunning } from "../systems/StreetSessions";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { cash } from "../core/GameState";
import { PreviewSession } from "../strip/previewSession";
import { demand } from "../systems/StreetTalk";
import { baseline, newExchanges } from "../ui/exchanges";
import { anchorById } from "../strip/anchors";

function atTheLot() {
  const session = new PreviewSession({ peopleAt: () => [] }, { mode: "sandbox", seed: 7 });
  session.setupTrap();
  const lot = anchorById("south.the-lot")!;
  expect(session.arrive(lot)).toBe(true);
  expect(session.run(lot, { type: "startTrapping" }).error).toBeNull();
  return session;
}
const pack = (s: PreviewSession) => carriedLotQuantity(s.state, s.state.playerId, s.state.activeSession!.lotId);

describe("trapping at a spot, as the city plays it", () => {
  it("every sale takes product off the player and puts its money on them", () => {
    const s = atTheLot(), had = pack(s), money = cash(s.player);
    let sold = 0, lost = 0, made = 0;
    for (let i = 0; i < 6 && sessionRunning(s.state); i++) {
      const t = s.trap("next");
      if (t) { sold += t.sold; lost += t.lost; made += t.gross - t.loss; }
      expect(pack(s)).toBe(had - sold - lost);
      expect(cash(s.player)).toBe(money + made);
    }
    expect(sold).toBeGreaterThan(0);
    expect(sessionRunning(s.state)).toBe(false);
    expect(s.state.activeSession!.totals).toMatchObject({ sold, lost });
    expect(() => deserialize(serialize(s.state))).not.toThrow();
  });
  it("a buyer nobody serves leaves with nothing, once", () => {
    const s = atTheLot();
    while (s.state.activeSession!.beats[s.state.activeSession!.cursor].kind !== "buyer") s.trap("next");
    const a = s.state.activeSession!, had = pack(s), money = cash(s.player);
    s.trap("miss");
    expect(s.state.activeSession!.cursor).toBe(a.cursor + 1);
    expect([pack(s), cash(s.player)]).toEqual([had, money]);
    expect(missStreetBuyer(s.state, a.id, a.cursor)).toBe(s.state);
    expect(() => deserialize(serialize(s.state))).not.toThrow();
  });
  it("missing everybody still ends the session", () => {
    const s = atTheLot();
    for (let i = 0; i < 6 && sessionRunning(s.state); i++) s.trap(s.state.activeSession!.beats[s.state.activeSession!.cursor].kind === "buyer" ? "miss" : "next");
    expect(sessionRunning(s.state)).toBe(false);
    expect(s.state.activeSession!.totals.sold).toBe(0);
  });
  it.each(["goods", "money"] as const)("what a buyer ran off with comes back once, and the books still balance (%s)", (takes) => {
    const s = atTheLot(), had = pack(s), wallet = { ...s.player.wallet };
    while (s.state.activeSession!.beats[s.state.activeSession!.cursor].kind !== "buyer") s.trap("next");
    s.rigRobbery(takes);
    const t = s.trap("next")!;
    expect(takes === "goods" ? t.lost : t.loss).toBeGreaterThan(0);
    const seen = baseline(s.state);
    expect(s.streetTakeBack(t.id)).toBe(true);
    expect(pack(s)).toBe(had);
    expect(s.player.wallet).toEqual(wallet);
    expect(s.state.activeSession!.totals).toMatchObject({ lost: 0, loss: 0 });
    expect(newExchanges(s.state, seen).exchanges).toMatchObject([{ get: { kind: takes === "goods" ? "item" : "cash", label: "Taken back" } }]);
    expect(s.streetTakeBack(t.id)).toBe(false);
    expect(pack(s)).toBe(had);
    expect(deserialize(serialize(s.state)).street.transactions.at(-1)!.recovered).toBe(t.lost || t.loss);
  });
  it("only somebody with nerve makes you take it", () => {
    const who = (look: number) => ({ kind: "resident" as const, woman: false, look });
    expect(demand(who(0), () => 0.5).then).toBe("leaves");
    expect(demand(who(99 << 3), () => 0.5).then).toBe("squares");
  });
});
