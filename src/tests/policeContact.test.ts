import { describe, it, expect } from "vitest";
import { newGame } from "../core/Simulation";
import { record } from "../core/EventLog";
import { advanceDay } from "../core/TimeSystem";
import { serialize, deserialize } from "../persistence/SaveSystem";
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
  it("restores transport, books once and keeps the standard dawn release", () => {
    const { s, advance, choose, officer, e } = fixture("violence");
    advance(4);
    choose("answer");
    choose("search");
    choose("ride");
    let loaded = deserialize(serialize(s));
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
  it("finds carried stolen goods and only confiscates on booking", () => {
    const { s, advance, choose } = fixture();
    expect(receivePhysical(s, s.playerId, gain("jewelry", 1, "stolen:scene"))).toBeNull();
    advance(4);
    choose("answer");
    choose("search");
    expect(currentStop(s)?.contact.found).toBe(true);
    expect(inventoryOf(s).slots.some((i) => i.itemId === "jewelry")).toBe(true);
    choose("ride");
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
});
