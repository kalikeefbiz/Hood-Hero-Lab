import { expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { presenceOf } from "../board/presence";
import { acquire } from "../systems/StreetEconomy";
import { startStreetSession, advanceStreetSession } from "../systems/StreetSessions";
import { serialize, deserialize } from "../persistence/SaveSystem";
import { PatrolNetwork, observeEvents } from "../sim/police";
import { RESERVOIR_NAV_MAP as map } from "../strip/navMap";
import { buildNavGraphIndex } from "../sim/pathfinding";
import { currentStop, resolveStop, stopView } from "../systems/PoliceContact";
import { inventoryOf } from "../systems/Inventory";
import { CITY_ANCHORS } from "../strip/anchors";
import { locationById } from "../board/locations";
import { WORLD_CLOCK } from "../content/worldClock";

const graph = buildNavGraphIndex(map);
const net = new PatrolNetwork(map, graph);
const player = { id: "player", x: 98.4, z: 256.6 };

function lot(unit: string) {
  const initial = newGame("Review", "south", 2026, { openCity: true });
  acquire(initial, "mega", "consignment");
  for (const event of initial.encounters) event.status = "closed";
  const location = "south.the-lot";
  initial.presence = { ...presenceOf(initial), location, zone: "south" };
  if (unit.endsWith("N")) initial.cycleElapsedMs = WORLD_CLOCK.daylightMs;
  const s = startStreetSession(initial, location).state;
  const officer = net.restore(s).officers.find(o => o.unit === unit)!;
  Object.assign(officer, { x: 102, z: player.z, heading: -Math.PI / 2 });
  return s;
}
function serve(s: ReturnType<typeof lot>, at = player, sold = true) {
  const a = s.activeSession!;
  for (let seed = 1; seed < 500; seed++) {
    a.beats[a.cursor] = { kind: "buyer", seed, duration: 7200 };
    const next = advanceStreetSession(s, a.id, a.cursor);
    const t = next.street.transactions.at(-1);
    if (next.police?.referrals?.length || !t || t.sessionCursor !== a.cursor || !!t.sold !== sold) continue;
    observeEvents(next, net.restore(next), graph, at, []);
    return next;
  }
  throw Error("No matching transaction");
}
it("SO-1D watches independent sales across a save, then walks up", () => {
  const first = serve(lot("SO-1D"));
  const loaded = deserialize(serialize(first));
  const p = net.restore(loaded);
  observeEvents(loaded, p, graph, player, []);
  net.advance(p, p.at + 5, [player]);
  const unit = p.officers.find(o => o.unit === "SO-1D")!;
  expect(unit.watch?.count).toBe(1);
  expect(unit.x).toBe(102);
  expect(currentStop(loaded)).toBeUndefined();
  const second = serve(loaded);
  const police = net.restore(second);
  net.advance(police, police.at + 7, [player]);
  expect(currentStop(second)?.officer.unit).toBe("SO-1D");
});
it.each(["SO-2D", "SO-2N"])("%s approaches on one close sale and searches current pockets", unit => {
  const s = serve(lot(unit));
  const p = net.restore(s);
  net.advance(p, p.at + 2, [player]);
  expect(currentStop(s)).toBeUndefined();
  net.advance(p, p.at + 5, [player]);
  const stop = currentStop(s)!;
  expect(stop?.officer.unit).toBe(unit);
  expect(resolveStop(s, stop.call.source, unit, "question", "silent")).toBe(true);
  if (unit.endsWith("N")) inventoryOf(s).slots = [];
  expect(resolveStop(s, stop.call.source, unit, "search", "search")).toBe(true);
  expect(stop.contact.phase).toBe(unit.endsWith("N") ? "warning" : "detained");
});
it("ignores failed, behind, distant and fenced exchanges", () => {
  for (const at of [player, { ...player, x: 103 }, { ...player, x: 80 }, { ...player, x: 101.1, z: 260 }]) {
    const s = lot("SO-2D");
    if (at.z === 260) s.police!.officers.find(o => o.unit === "SO-2D")!.heading = 0;
    const p = serve(s, at, at !== player).police!;
    expect(p.officers.some(o => o.watch)).toBe(false);
    expect(p.calls).toHaveLength(0);
  }
});
it("lets a seller leave before contact", () => {
  const s = serve(lot("SO-2D"));
  const p = net.restore(s);
  net.advance(p, p.at + 8, [{ ...player, x: 92 }]);
  expect(p.officers.some(o => o.watch)).toBe(false);
  expect(currentStop(s)).toBeUndefined();
});
it("walks every live corner into a beat, day and night, on a new game and on a save from before", () => {
  const spots = CITY_ANCHORS.filter(a => { const l = a.locationId && locationById(a.locationId); return l && l.status === "live" && l.links.street; });
  expect(spots.map(a => a.id)).toContain("south.the-lot");
  const old = newGame("Review", "south", 2026, { openCity: true });
  // A save from before the corners were on anybody's beat.
  for (const o of net.restore(old).officers) { o.beat = o.beat.slice(0, 2); o.stop = 1; }
  const loaded = deserialize(serialize(old));
  const p = net.restore(loaded);
  const beats = JSON.stringify(p.officers.map(o => o.beat));
  net.restore(loaded);
  expect(JSON.stringify(p.officers.map(o => o.beat))).toBe(beats);
  const seen = new Set<string>();
  for (let t = 0; t < 1440; t += 0.5) {
    net.advance(p, p.at + 0.5, []);
    for (const a of spots) for (const o of p.officers) {
      const d = Math.hypot(o.x - a.x, o.z - a.z);
      if (o.duty === "patrol" && o.speed === 0 && d < 9.5 && Math.sin(o.heading) * (a.x - o.x) + Math.cos(o.heading) * (a.z - o.z) > d * 0.9) seen.add(a.id + o.shift);
    }
  }
  for (const a of spots) for (const shift of ["day", "night"]) expect(seen).toContain(a.id + shift);
  expect(() => deserialize(serialize(loaded))).not.toThrow();
});
it("running with it on you: toss it out of reach and there is nothing to find, toss it in their face and there is", () => {
  for (const [lead, tossed, phase] of [[9, "clean", "warning"], [2, "seen", "detained"]] as const) {
    const s = serve(lot("SO-2D"));
    const p = net.restore(s);
    net.advance(p, p.at + 7, [player]);
    const stop = currentStop(s)!, { source } = stop.call;
    // Nothing to toss until you run, and nothing left to toss after.
    expect(resolveStop(s, source, "SO-2D", "question", "toss")).toBe(false);
    resolveStop(s, source, "SO-2D", "question", "run");
    expect(stopView(stop, s)!.choices.map(([c]) => c)).toEqual(["surrender", "toss"]);
    Object.assign(stop.officer, { x: player.x + lead, z: player.z });
    Object.assign(stop.contact.trail!, { x: player.x, z: player.z, seen: p.at });
    expect(resolveStop(s, source, "SO-2D", "pursuit", "toss")).toBe(true);
    expect(stop.contact.tossed).toBe(tossed);
    expect(inventoryOf(s).slots.some(i => i.kind === "merchandise")).toBe(false);
    expect(stopView(stop, s)!.choices.map(([c]) => c)).toEqual(["surrender"]);
    const back = deserialize(serialize(s)), again = currentStop(back)!;
    expect(resolveStop(back, source, "SO-2D", "pursuit", "surrender")).toBe(true);
    expect(resolveStop(back, source, "SO-2D", "search", "search")).toBe(true);
    expect(again.contact.phase).toBe(phase);
    expect(() => deserialize(serialize(back))).not.toThrow();
  }
});
it("keeps after somebody hugging the Lot's fence", () => {
  const s = serve(lot("SO-2D"));
  const p = net.restore(s);
  net.advance(p, p.at + 7, [player]);
  const stop = currentStop(s)!;
  resolveStop(s, stop.call.source, "SO-2D", "question", "run");
  // Where a chase on the live build stood still: in sight, no sidewalk to route from, the player against the fence.
  Object.assign(stop.officer, { x: 85.13, z: 276.35, from: { x: 85.13, z: 276.35 }, route: [], heading: 0 });
  Object.assign(stop.contact.trail!, { x: 84.3, z: 284.3, started: p.at - 2 });
  net.advance(p, p.at + 4, [{ id: "player", x: 84.3, z: 284.3 }]);
  expect(stop.contact.phase).toBe("search");
});
