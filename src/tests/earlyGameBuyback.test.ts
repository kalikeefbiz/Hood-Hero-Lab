// The money in The Chains, played through the engine: $900 in hand, $1,250 asked, $900 if Joker takes
// the offer. Flacco's uncle's truck, a pack from Cuzzo and honest work have to cover the difference before the deadline.
import { expect, it } from "vitest";
import { moveTo } from "../board/presence";
import { newGame } from "../core/Simulation";
import { performAction, performActionAt, type Action } from "../core/ActionEngine";
import { advanceDay } from "../core/TimeSystem";
import { cash, player, type GameState } from "../core/GameState";
import { currentEncounter, respondEncounter } from "../systems/Encounters";
import { advanceStreetSession, endStreetSession, startStreetSession } from "../systems/StreetSessions";
import { atJoker, clearScenes, doTheMove } from "./chainsFixtures";
import { acquire, supplierError } from "../systems/StreetEconomy";
import { boardPeople } from "../board/people";
import { deserialize, serialize } from "../persistence/SaveSystem";

const ok = (r: { state: GameState; error: string | null }) => {
  expect(r.error).toBeNull();
  return r.state;
};
const deal = (type: "negotiate" | "buyback"): Action => ({ actor: "player", type, incidentId: "the-chains" });

/** Day 1 to the first morning with Joker: word given, honest work applied for, Flacco's uncle's truck loaded. */
function secondDay(seed: number) {
  let s = newGame("Worker", "south", seed);
  expect(cash(player(s))).toBe(900);
  s = ok(respondEncounter(s, currentEncounter(s)!.id, "promise"));
  expect(performActionAt(s, deal("buyback"), "rio.courtyard").error).toMatch(/tomorrow/);
  s = clearScenes(moveTo(s, "south.food-mart"));
  s = clearScenes(ok(performAction(s, { actor: "player", type: "apply", jobId: "retail-south" })));
  s = ok(performAction(s, { actor: "player", type: "acceptJob", jobId: "retail-south" }));
  s = clearScenes(advanceDay(deserialize(serialize(s))));
  expect(s.day).toBe(2);
  expect(performActionAt(s, deal("buyback"), "south.court").error).toMatch(/Joker/);
  expect(currentEncounter(s)?.definitionId).toBe("flacco-six");
  s = ok(respondEncounter(s, currentEncounter(s)!.id, "work"));
  return doTheMove(s);
}
function workTheLot(state: GameState) {
  let s = clearScenes(moveTo(clearScenes(state), "south.the-lot"));
  const started = startStreetSession(s, "south.the-lot");
  if (started.error) return state;
  s = started.state;
  const id = s.activeSession!.id;
  while (s.activeSession?.status === "active" && s.activeSession.cursor < s.activeSession.beats.length)
    s = advanceStreetSession(s, id, s.activeSession.cursor);
  return s.activeSession?.status === "ended" ? s : endStreetSession(s, id);
}

/** Another pack from Mega whenever there is nothing left to sell, the way the objective suggests. */
function restock(state: GameState) {
  if (state.street.lots.some((l) => l.owner === state.playerId && l.remaining > 0)) return state;
  const mega = boardPeople(state).find((n) => n.id === "mega")?.placeId;
  if (!mega) return state;
  const s = clearScenes(moveTo(clearScenes(state), mega));
  acquire(s, "mega", supplierError(s, "mega", "consignment") ? "cash" : "consignment");
  return s;
}

it("can be paid in full before the deadline, or for everything you have if he takes the offer", () => {
  let accepted = 0, refused = 0, paid = 0, tried = 0;
  for (let seed = 1; seed <= 24; seed++) {
    tried++;
    let s = secondDay(seed);
    s = workTheLot(restock(s));
    const asked = () => s.incidents["the-chains"].demand;
    while (s.incidents["the-chains"].status === "active" && s.day < 7) {
      if (player(s).status !== "active") { s = advanceDay(s); continue; }
      if (!s.incidents["the-chains"].negotiated && s.ap > 0) {
        s = ok(performAction(atJoker(clearScenes(s)), deal("negotiate")));
        expect([900, 1250]).toContain(asked());
        if (asked() === 900) accepted++;
        else refused++;
      }
      if (s.ap > 0 && cash(player(s)) >= asked()) {
        s = ok(performAction(atJoker(clearScenes(s)), deal("buyback")));
        break;
      }
      if (s.ap > 1) s = restock(s);
      if (s.ap > 0) s = workTheLot(s);
      if (s.ap >= 1 && player(s).status === "active") {
        const shift = performAction(clearScenes(moveTo(s, "south.food-mart")), { actor: "player", type: "work" });
        if (!shift.error) s = shift.state;
        else {
          const gig = performAction(clearScenes(moveTo(s, "downtown.docks")), { actor: "player", type: "gig" });
          if (!gig.error) s = gig.state;
        }
      }
      s = advanceDay(s);
    }
    if (s.incidents["the-chains"].resolution === "buyback") {
      paid++;
      expect(s.incidents["the-chains"].paidDemand).toBe(asked());
      expect(s.commitments.find((c) => c.kind === "recover-property")!.status).toBe("fulfilled");
    }
  }
  expect(accepted).toBeGreaterThan(0);
  expect(refused).toBeGreaterThan(0);
  // Lost days (an arrest, a bad night) can cost it; ordinary play gets there.
  expect(paid / tried).toBeGreaterThan(0.85);
});
