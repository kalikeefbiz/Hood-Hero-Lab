import { describe, expect, it } from "vitest";
import { PreviewSession } from "../strip/previewSession";
import { arrest } from "../systems/Incarceration";
import { carryingChain, handOverChain } from "../systems/Chains";
import { incidentDueDay } from "../systems/Commitments";
import { resolveIncident } from "../systems/Incidents";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { moveUnderway, loadedCount, MOVING_ITEMS } from "../systems/MovingJob";
import { stockOf, shopOpen } from "../systems/MissingStock";
import { cutsOf, chairOpen, CUSTOMERS } from "../systems/SidewalkCuts";
import { cruiseOf, cruiseOn, ROUNDS } from "../systems/CruiseNight";
import { wallOf, wallHours, wallOn } from "../systems/MemorialWall";
import { openingObjective, chainsOpen, chainsEnding } from "../strip/story/chains";

// An officer can take the player off the street in the middle of anything (PoliceContact.ts). Whatever they were
// doing has to be there, and still be possible to finish, when they get out.
const start = (setup: (s: PreviewSession) => void) => {
  const s = new PreviewSession({ peopleAt: () => [] }, { mode: "sandbox", seed: 2026 });
  setup(s);
  return s;
};
function jail(s: PreviewSession, severity = 2) {
  const day = s.state.day;
  s.devApply((g) => { arrest(g, g.playerId, "witnessed violence", severity); });
  expect(s.state.characters[s.state.playerId].status).toBe("arrested");
  expect(s.serveSentence()).toBe(true);
  expect(s.state.characters[s.state.playerId].status).toBe("active");
  expect(s.state.day).toBeGreaterThan(day);
  expect(s.state.end).toBeFalsy();
  expect(deserialize(serialize(s.state)).neighbors).toEqual(s.state.neighbors);
}

describe("an arrest in the middle of a mission", () => {
  it("leaves Uncle Jaybo's truck where it was, half loaded, and he still pays", () => {
    const s = start((x) => x.setupMove());
    if (!moveUnderway(s.state)) s.devApply((g) => { g.streetLife!.move = { status: "loading", items: {} }; });
    MOVING_ITEMS.slice(0, 5).forEach((i) => s.handleMovingItem(i.id, "player", "placed"));
    jail(s);
    expect(loadedCount(s.state)).toBe(5);
    MOVING_ITEMS.slice(5).forEach((i) => s.handleMovingItem(i.id, "player", "placed"));
    expect(s.payForMove()).toBeNull();
  });
  it("leaves Ms. Tonya's thief to be found", () => {
    const s = start((x) => x.setupStock());
    s.stock("take"); jail(s);
    s.skip(240);
    expect(shopOpen(s.state)).toBe(true);
    s.stock("find"); jail(s);
    s.stock({ ask: "people" }); s.stock({ settle: "returned" });
    expect(stockOf(s.state)?.status).toBe("done");
  });
  it("leaves the rest of Unc Ray's heads to cut", () => {
    const s = start((x) => x.setupCuts());
    s.cuts("take"); s.cuts({ cut: CUSTOMERS[0], score: 80 }); jail(s);
    s.skip(240);
    expect(chairOpen(s.state)).toBe(true);
    for (const id of CUSTOMERS.slice(1)) s.cuts({ cut: id, score: 80 });
    s.cuts("finish");
    expect(cutsOf(s.state)?.status).toBe("done");
  });
  it("leaves the rest of cruise night for another night", () => {
    const s = start((x) => x.setupCruise());
    s.cruise("take"); s.cruise("drive"); s.cruise({ round: { score: 70, slams: 0 } }); jail(s);
    expect(cruiseOn(s.state)).toBe(true);
    for (let i = 1; i < ROUNDS; i++) s.cruise({ round: { score: 70, slams: 0, inches: 40, won: true } });
    s.cruise("finish");
    expect(cruiseOf(s.state)?.status).toBe("done");
  });
  it("leaves the wall as far as it had got", () => {
    const s = start((x) => x.setupWall());
    s.wall("take"); s.wall({ marks: [], restored: 40 }); jail(s);
    s.skip(240);
    expect(wallOn(s.state) && wallHours(s.state)).toBe(true);
    expect(wallOf(s.state)?.restored).toBe(40);
    s.wall({ marks: [], restored: 90 }); s.wall({ zaire: false }); s.wall("finish");
    expect(wallOf(s.state)?.status).toBe("done");
  });
  it("lets The Chains run on: still open with days left, and ended properly when the days run out inside", () => {
    const s = start((x) => x.setupMove());
    const chains = () => s.state.incidents["the-chains"];
    jail(s, 1);
    expect(s.state.day).toBeLessThan(incidentDueDay(chains()));
    expect(openingObjective(s.state)).toBeTruthy();
    for (let i = 0; i < 4 && chains().status === "active"; i++) jail(s);
    expect(chains().status).not.toBe("active");
    expect(chainsOpen(s.state) ? openingObjective(s.state) : chainsEnding(s.state)).toBeTruthy();
  });
  it("doesn't take Cuzzo's chain off you for good on the way back to him", () => {
    const s = start((x) => x.setupMove());
    s.devApply((g) => { resolveIncident(g, g.incidents["the-chains"], "buyback", g.playerId); });
    expect(carryingChain(s.state)).toBeTruthy();
    jail(s, 1);
    expect(carryingChain(s.state)).toBeTruthy();
    s.devApply((g) => { handOverChain(g); });
    expect(carryingChain(s.state)).toBeFalsy();
  });
});
