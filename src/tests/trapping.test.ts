import { describe, expect, it } from "vitest";
import { carriedLotQuantity } from "../systems/Inventory";
import { missStreetBuyer, sessionRunning } from "../systems/StreetSessions";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { cash } from "../core/GameState";
import { PreviewSession } from "../strip/previewSession";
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
});
