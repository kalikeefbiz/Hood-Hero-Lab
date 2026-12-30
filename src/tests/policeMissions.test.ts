import { describe, expect, it } from "vitest";
import { PreviewSession } from "../strip/previewSession";
import { record } from "../core/EventLog";
import { CYCLE_MS } from "../content/worldClock";
import { performAction } from "../core/ActionEngine";
import { moveTo } from "../board/presence";
import { openEncounter, respondEncounter } from "../systems/Encounters";
import { atJoker, clearScenes, doTheMove } from "./chainsFixtures";
import { arrest, referArrest } from "../systems/Incarceration";
import { currentStop } from "../systems/PoliceContact";
import { policeTime } from "../systems/PoliceState";
import { stationIncidentTargetDay } from "../systems/Season1Events";
import { PatrolNetwork, districtAt, observeEvents } from "../sim/police";
import { buildNavGraphIndex } from "../sim/pathfinding";
import { RESERVOIR_NAV_MAP as map } from "../strip/navMap";
import { carryingChain, handOverChain } from "../systems/Chains";
import { incidentDueDay } from "../systems/Commitments";
import { resolveIncident } from "../systems/Incidents";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { moveUnderway, loadedCount, MOVING_ITEMS } from "../systems/MovingJob";
import { stockOf, shopOpen } from "../systems/MissingStock";
import { cutsOf, chairOpen, CUSTOMERS } from "../systems/SidewalkCuts";
import { cruiseHours, cruiseOf, cruiseOffered, cruiseOn, ROUNDS } from "../systems/CruiseNight";
import { wallOf, wallHours, wallOffered, wallOn } from "../systems/MemorialWall";
import { openingObjective, chainsOpen, chainsEnding } from "../strip/story/chains";

// An officer can take the player off the street in the middle of anything (PoliceContact.ts). Whatever they were
// doing has to be there, and still be possible to finish, when they get out.
const start = (setup: (s: PreviewSession) => void) => {
  const s = new PreviewSession({ peopleAt: () => [] }, { mode: "sandbox", seed: 2026 });
  setup(s);
  return s;
};
const graph = buildNavGraphIndex(map);
const net = new PatrolNetwork(map, graph);

// Stage the call at a real sidewalk on the Reservoir beat. Use the same commands as the
// panel and restore a campaign mid-ride so no mission can depend on an in-memory object.
function bookAtPrecinct(s: PreviewSession, severity: number) {
  const p = net.restore(s.state);
  net.advance(p, policeTime(s.state));
  const start = graph.nodeById.get(p.officers.find(o => o.unit === "RE-1D")!.beat[0])!;
  const me = { id: s.state.playerId, x: start.x - 1, z: start.z };
  const incident = record(s.state, "risk", "Assault", [me.id], [], { world: { kind: "violence", zone: districtAt(me) } });
  const tick = (ms: number) => {
    s.advance(ms);
    net.advance(s.state.police!, policeTime(s.state), [me]);
  };
  referArrest(s.state, me.id, "witnessed violence", severity, incident.id);
  observeEvents(s.state, p, graph, me, []);
  for (let i = 0; i < 120 && !currentStop(s.state); i++) tick(1000);
  const stop = currentStop(s.state)!;
  expect(stop?.contact.phase).toBe("question");
  const { unit } = stop.officer;
  expect(s.policeChoice(incident.id, unit, "question", "answer")).toBe(true);
  expect(s.policeChoice(incident.id, unit, "detained", "ride")).toBe(true);
  tick(3000);
  s.state = deserialize(serialize(s.state));
  expect(currentStop(s.state)?.contact.trip?.arrived).toBe(false);
  expect(s.policeChoice(incident.id, unit, "transport", "book")).toBe(false);
  expect(s.player.status).toBe("active");
  tick(60000);
  expect(currentStop(s.state)?.contact.trip?.arrived).toBe(true);
  expect(s.policeChoice(incident.id, unit, "transport", "book")).toBe(true);
  expect(s.policeChoice(incident.id, unit, "transport", "book")).toBe(false);
  expect(s.state.events.filter(e => e.world?.kind === "arrest" && e.world.sourceEventId === incident.id)).toHaveLength(1);
}

function serve(s: PreviewSession, path: string, severity: number) {
  const day = s.state.day;
  if (path === "officer") bookAtPrecinct(s, severity);
  else s.devApply(g => arrest(g, g.playerId, "witnessed violence", severity));
  expect(s.state.characters[s.state.playerId].status).toBe("arrested");
  expect(s.serveSentence()).toBe(true);
  expect(s.state.characters[s.state.playerId].status).toBe("active");
  expect(s.state.day).toBeGreaterThan(day);
  expect(s.state.end).toBeFalsy();
  expect(deserialize(serialize(s.state)).neighbors).toEqual(s.state.neighbors);
}

it("keeps the driver and the job when dawn brings the Station Incident during the ride", () => {
  const s = start((x) => x.setupCruise());
  s.cruise("take");
  const day = stationIncidentTargetDay(s.state);
  s.skip((day - s.state.day - 1) * 1440);
  s.advance(CYCLE_MS - s.state.cycleElapsedMs - 10_000);
  expect(s.state.day).toBe(day - 1);
  expect(cruiseOn(s.state)).toBe(true);
  bookAtPrecinct(s, 1);
  expect(s.state.politics?.stationIncident.resolvedDay).toBe(day);
  expect(s.state.street.custody.find(r => r.character === s.state.playerId)?.arrestDay).toBe(day);
  expect(s.serveSentence()).toBe(true);
  s.state = deserialize(serialize(s.state));
  expect(cruiseOn(s.state)).toBe(true);
  s.skip(11 * 60);
  s.cruise("drive");
  for (let i = 0; i < ROUNDS; i++) s.cruise({ round: { score: 80, slams: 0 } });
  s.cruise("finish");
  expect(cruiseOf(s.state)?.status).toBe("done");
  expect(wallOffered(s.state)).toBe(true);
});

it("closes an uninterrupted cruise on schedule without blocking the wall", () => {
  const s = start((x) => x.setupCruise());
  s.cruise("take");
  const day = stationIncidentTargetDay(s.state);
  s.skip((day - s.state.day) * 1440);
  expect(cruiseOn(s.state)).toBe(false);
  expect(wallOffered(s.state)).toBe(true);
  serve(s, "officer", 1);
  expect(cruiseOn(s.state)).toBe(false);
  expect(wallOffered(s.state)).toBe(true);
});

describe.each(["direct", "officer"])("%s booking in the middle of a mission", (path) => {
  const jail = (s: PreviewSession, severity = 2) => serve(s, path, severity);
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
  it("leaves an accepted set of switches playable if the Station Incident happens inside", () => {
    const s = start((x) => x.setupCruise());
    s.cruise("take"); s.cruise("drive"); s.cruise({ round: { score: 70, slams: 0 } });
    const day = stationIncidentTargetDay(s.state);
    s.skip((day - s.state.day - 1) * 1440);
    expect(cruiseOn(s.state)).toBe(true);
    jail(s);
    s.state = deserialize(serialize(s.state));
    expect(s.state.politics?.stationIncident.resolvedDay).toBe(day);
    expect(cruiseOffered(s.state)).toBe(false);
    expect(wallOffered(s.state)).toBe(false);
    s.skip(11 * 60);
    expect(cruiseHours(s.state) && cruiseOn(s.state)).toBe(true);
    expect(cruiseOf(s.state)?.scores).toEqual([70]);
    s.cruise("drive");
    for (let i = 1; i < ROUNDS; i++) s.cruise({ round: { score: 75, slams: 0, inches: 40, won: true } });
    const jobs = s.state.progression.jobs;
    s.cruise("finish"); s.cruise("finish");
    expect(s.state.progression.jobs).toBe(jobs + 1);
    expect(cruiseOf(s.state)?.status).toBe("done");
    expect(wallOffered(s.state)).toBe(true);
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
  it("lets a released player pay Joker and return the chain before the deadline", () => {
    const s = start((x) => x.setupMove());
    s.state = doTheMove(s.state);
    jail(s, 1);
    expect(s.state.day).toBeLessThan(incidentDueDay(s.state.incidents["the-chains"]));
    const paid = performAction(atJoker(s.state, 1250), { actor: s.state.playerId, type: "buyback", incidentId: "the-chains" });
    expect(paid.error).toBeNull();
    s.state = paid.state;
    expect(openingObjective(s.state)?.key).toBe("deliver");
    const court = clearScenes(moveTo(s.state, "south.court"));
    const reaction = court.encounters.find(e => e.definitionId === "chains-reaction")!;
    const returned = respondEncounter(openEncounter(court, reaction.id), reaction.id, "acknowledge");
    expect(returned.error).toBeNull();
    s.state = returned.state;
    expect(s.state.properties.chains.possession).toMatchObject({ id: "mega" });
    expect(chainsEnding(s.state)?.tone).toBe("kept");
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
