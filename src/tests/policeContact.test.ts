import { describe, it, expect } from "vitest";
import { newGame } from "../core/Simulation";
import { presenceOf } from "../board/presence";
import { acquire } from "../systems/StreetEconomy";
import { startStreetSession, advanceStreetSession } from "../systems/StreetSessions";
import { record } from "../core/EventLog";
import { advanceDay } from "../core/TimeSystem";
import { serialize, deserialize } from "../persistence/SaveSystem";
import { transportPose } from "../sim/precinctRoute";
import { PatrolNetwork, observeEvents } from "../sim/police";
import { RESERVOIR_NAV_MAP as map } from "../strip/navMap";
import { buildNavGraphIndex } from "../sim/pathfinding";
import { currentStop, resolveStop, type PoliceChoice } from "../systems/PoliceContact";
import { arrest } from "../systems/Incarceration";
import { gain, inventoryOf, receivePhysical } from "../systems/Inventory";

const graph = buildNavGraphIndex(map);
const net = new PatrolNetwork(map, graph);
function fixture(
  kind: "crime" | "violence" = "crime",
  via: "direct" | "anon" | "known" | "victim" | "none" = "direct",
) {
  const s = newGame("Review", "reservoir", 2026, { openCity: true });
  const p = net.restore(s);
  const officer = p.officers[0];
  const player = { id: s.playerId, x: officer.x - 5, z: officer.z };
  if (via !== "direct" && via !== "victim") officer.heading = Math.PI / 2;
  const witness = { id: via === "known" ? "joker" : "street:1", x: player.x + 1, z: player.z };
  if (via === "known") s.characters.joker.known.push(player.id);
  const actors = via === "victim" ? ["bam", player.id] : [player.id];
  const e = record(s, "risk", "Street incident", actors, [], {
    world: { kind, zone: "reservoir", subjectId: via === "victim" ? player.id : undefined },
  });
  observeEvents(s, p, graph, player, via === "none" ? [] : [witness]);
  const advance = (seconds: number, at = player) => {
    net.advance(p, p.at + seconds, [at]);
    s.cycleElapsedMs = Math.round(p.at * 1000);
  };
  const choose = (choice: PoliceChoice) => {
    const stop = currentStop(s)!;
    expect(resolveStop(s, e.id, officer.unit, stop.contact.phase, choice)).toBe(true);
  };
  return { s, p, player, officer, e, advance, choose };
}

describe("player calls", () => {
  it("connects an actual street work witness beat at The Lot to its responding officer", () => {
    const initial = newGame("Review", "south", 2026, { openCity: true });
    acquire(initial, "mega", "consignment");
    for (const event of initial.encounters) event.status = "closed";
    const location = "south.the-lot";
    initial.presence = { ...presenceOf(initial), location, zone: "south" };
    const start = startStreetSession(initial, location);
    expect(start.error).toBeNull();
    const session = start.state.activeSession!;
    session.beats[0] = { kind: "witness", seed: 1, duration: 7200 };
    const p = net.restore(start.state);
    const door = graph.nodeById.get("door:" + location)!;
    const player = { id: initial.playerId, x: door.x, z: door.z - 1 };
    const unit = p.officers.find((o) => o.unit === "SO-1D")!;
    Object.assign(unit, { x: door.x, z: door.z - 2, heading: 0 });
    const s = advanceStreetSession(start.state, session.id, 0);
    const police = net.restore(s);
    observeEvents(s, police, graph, player, []);
    net.advance(police, police.at + 2, [player]);
    const stop = currentStop(s)!;
    expect(stop?.officer.unit).toBe(unit.unit);
    expect(stop.contact.phase).toBe("question");
    expect(s.events.find((e) => e.id === stop.call.source)?.world?.locationId).toBe(location);
    expect(resolveStop(s, stop.call.source, unit.unit, "question", "answer")).toBe(true);
    expect(resolveStop(s, stop.call.source, unit.unit, "search", "search")).toBe(true);
    expect(stop.contact.phase).toBe("detained");
  });
  it("requires arrival and a visible identified player before asking questions", () => {
    const { s, p, advance, choose, officer, e } = fixture();
    expect(currentStop(s)).toBeUndefined();
    advance(4);
    expect(currentStop(s)?.contact.phase).toBe("question");
    expect(resolveStop(s, e.id, officer.unit, "question", "book")).toBe(false);
    choose("silent");
    expect(resolveStop(s, e.id, officer.unit, "question", "run")).toBe(false);
    choose("search");
    expect(currentStop(s)?.contact.phase).toBe("warning");
    choose("leave");
    expect(p.calls[0].result).toBe("warned");
    expect(officer.assignment).toBeNull();
    expect(s.characters[s.playerId].status).toBe("active");
  });
  it.each(["anon", "victim", "none"] as const)("never targets an unconfirmed player (%s)", (via) => {
    const { s, p, advance } = fixture("violence", via);
    s.characters[s.playerId].police = 100;
    advance(5);
    expect(currentStop(s)).toBeUndefined();
    if (via === "none") expect(p.calls).toHaveLength(0);
  });
  it("takes a statement and releases on a witness identification alone", () => {
    const { s, p, advance, choose } = fixture("crime", "known");
    advance(4);
    expect(currentStop(s)?.contact.grounds).toBe("identified");
    choose("answer");
    choose("leave");
    expect(p.calls[0].result).toBe("released");
  });
  it("does not stop a departed player", () => {
    const { p, advance, player } = fixture();
    advance(10, { ...player, x: -40 });
    expect(p.calls[0].result).toBe("departed");
    expect(p.calls[0].contact).toBeUndefined();
  });
  it("starts a visible trip when restoring a pre-ride transport card", () => {
    const { s, advance, choose, officer, e } = fixture("violence");
    advance(4);
    choose("silent");
    choose("search");
    choose("ride");
    delete currentStop(s)!.contact.trip;
    const loaded = deserialize(serialize(s));
    expect(resolveStop(loaded, e.id, officer.unit, "transport", "book")).toBe(false);
    const p = loaded.police!;
    net.advance(p, p.at + 1);
    const trip = currentStop(loaded)?.contact.trip;
    expect(trip?.arrived).toBe(false);
    net.advance(p, p.at + 25);
    expect(currentStop(loaded)?.contact.trip).toBe(trip);
    expect(resolveStop(loaded, e.id, officer.unit, "transport", "book")).toBe(true);
  });
  it("restores transport, books once and keeps the standard dawn release", () => {
    const { s, advance, choose, officer, e } = fixture("violence");
    advance(4);
    choose("answer");
    choose("search");
    choose("ride");
    expect(resolveStop(s, e.id, officer.unit, "transport", "book")).toBe(false);
    const start = officer.x;
    advance(5);
    expect(officer.x).toBeGreaterThan(start);
    let loaded = deserialize(serialize(s));
    expect(resolveStop(loaded, e.id, officer.unit, "transport", "book")).toBe(false);
    net.advance(loaded.police!, loaded.police!.at + 18);
    loaded.cycleElapsedMs += 18000;
    expect(resolveStop(loaded, e.id, officer.unit, "transport", "book")).toBe(true);
    expect(resolveStop(loaded, e.id, officer.unit, "transport", "book")).toBe(false);
    expect(
      loaded.events.filter((r) => r.world?.kind === "arrest" && r.world.sourceEventId === e.id),
    ).toHaveLength(1);
    loaded = deserialize(serialize(loaded));
    const bookings = loaded.street.custody.filter((r) => r.character === s.playerId);
    expect(bookings).toHaveLength(1);
    expect(loaded.police!.calls[0].result).toBe("booked");
    while (loaded.day < bookings[0].releaseDay!) loaded = advanceDay(loaded);
    expect(loaded.characters[s.playerId].status).toBe("active");
  });
  it("skips the ride to the same booking, and a skipped ride survives a reload", () => {
    const { s, p, advance, choose, officer, e } = fixture("violence");
    advance(4);
    choose("answer");
    choose("search");
    choose("ride");
    advance(3);
    choose("skip");
    expect(s.characters[s.playerId].status).toBe("active");
    expect(resolveStop(s, e.id, officer.unit, "transport", "skip")).toBe(false);
    const end = transportPose(p.calls[0].contact!.trip!, p.at + 300);
    expect([officer.x, officer.z]).toEqual([end.x, end.z]);
    const loaded = deserialize(serialize(s));
    net.advance(loaded.police!, loaded.police!.at + 0.5);
    expect(loaded.police!.calls[0].contact!.trip!.arrived).toBe(true);
    expect(resolveStop(loaded, e.id, officer.unit, "transport", "book")).toBe(true);
    expect(loaded.street.custody.filter((r) => r.character === s.playerId)).toHaveLength(1);
    expect(loaded.police!.calls[0].result).toBe("booked");
  });
  it("finds carried stolen goods and only confiscates on booking", () => {
    const { s, advance, choose } = fixture();
    expect(receivePhysical(s, s.playerId, gain("jewelry", 1, "stolen:scene"))).toBeNull();
    advance(4);
    choose("answer");
    choose("search");
    expect(currentStop(s)?.contact.found).toBe(true);
    expect(inventoryOf(s).slots.some((i) => i.itemId === "jewelry")).toBe(true);
    choose("ride");
    advance(20);
    choose("book");
    expect(inventoryOf(s).slots.some((i) => i.itemId === "jewelry")).toBe(false);
  });
  it("lets the original arrest supersede an open question", () => {
    const { s, p, player, advance, e } = fixture();
    advance(4);
    arrest(s, s.playerId, "witnessed robbery", 1, e.id);
    observeEvents(s, p, graph, player, []);
    expect(currentStop(s)).toBeUndefined();
    expect(p.calls[0].result).toBe("resolved");
    expect(s.street.custody.filter((r) => r.character === s.playerId)).toHaveLength(1);
  });
  it("follows a runner physically and accepts surrender", () => {
    const { s, player, advance, choose, officer } = fixture();
    advance(4);
    choose("run");
    const start = officer.x;
    advance(0.7, { ...player, x: player.x - 5 });
    expect(officer.x).toBeLessThan(start);
    expect(start - officer.x).toBeLessThan(4);
    expect(currentStop(deserialize(serialize(s)))?.contact.phase).toBe("pursuit");
    choose("surrender");
    choose("search");
    choose("leave");
    expect(officer.assignment).toBeNull();
  });
  it("releases a runner caught on a witness report alone", () => {
    const { s, advance, choose } = fixture("crime", "known");
    advance(4);
    choose("run");
    advance(3);
    expect(currentStop(s)?.contact.phase).toBe("release");
    choose("leave");
  });
  it("does not attribute another person's violence on the same call to the player", () => {
    const { s, p, advance, choose, player, e } = fixture();
    record(s, "risk", "Another attack", ["bam", player.id], [], {
      world: { kind: "violence", zone: "reservoir", subjectId: player.id, sourceEventId: e.id },
    });
    observeEvents(s, p, graph, player, []);
    expect(p.calls[0].severity).toBe(3);
    advance(4);
    choose("answer");
    choose("search");
    expect(currentStop(s)?.contact.phase).toBe("warning");
  });
  it("breaks pursuit after losing sight and never books remotely", () => {
    const { s, p, player, advance, choose } = fixture();
    advance(4);
    choose("run");
    advance(6, { ...player, x: 120 });
    expect(p.calls[0].result).toBe("escaped");
    expect(s.characters[s.playerId].status).toBe("active");
  });

  it("makes running worth trying: flat out gets away, stopping to look back doesn't", () => {
    for (const [stops, end] of [
      [false, "escaped"],
      [true, "caught"],
    ] as const) {
      const { p, player, advance, choose } = fixture("violence");
      for (let i = 0; i < 200 && p.calls[0].contact?.phase !== "question"; i++) advance(0.1);
      choose("run");
      const at = { ...player };
      let result = "";
      // West along Lil Bit Lane, then round the corner, at the player's own running speed.
      for (let i = 0; i < 640 && !result; i++) {
        if (!stops || i < 20) {
          if (at.x > -38) at.x -= 0.441;
          else at.z += 0.441;
        }
        advance(0.1, at);
        const c = p.calls[0];
        if (c.closed !== null) result = c.result!;
        else if (c.contact?.phase !== "pursuit") result = "caught";
      }
      expect(result).toBe(end);
    }
  });
});
