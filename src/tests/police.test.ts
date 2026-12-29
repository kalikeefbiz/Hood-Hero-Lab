import { describe, it, expect } from "vitest";
import { newGame } from "../core/Simulation";
import { serialize, deserialize } from "../persistence/SaveSystem";
import { RESERVOIR_NAV_MAP as map } from "../strip/navMap";
import { buildNavGraphIndex } from "../sim/pathfinding";
import { PatrolNetwork, perceive, observeEvents, closeCall, streetDispute } from "../sim/police";
import { officerName, policeSchema } from "../systems/PoliceState";
import { ASTRA_CAST } from "../strip/player/astraAvatar";
import { StreetCrowdSim } from "../sim/streetCrowd";
import { arrest } from "../systems/Incarceration";
import { advanceDay, advanceActiveTime } from "../core/TimeSystem";
import { reconcileSimFromCampaign } from "../sim";
import { record } from "../core/EventLog";
import type { StreetPerson } from "../sim/streetTypes";
const graph = buildNavGraphIndex(map),
  net = new PatrolNetwork(map, graph);
function setup() {
  const s = newGame("Test", "reservoir", 2026, { openCity: true });
  const p = net.restore(s),
    o = p.officers[0];
  const e = {
    source: "event-a",
    zone: "reservoir" as const,
    x: o.x - 7,
    z: o.z,
    severity: 2 as const,
    description: "fight",
    participants: ["a", "b"],
  };
  return { s, p, o, e };
}
describe("CCJ-02 city patrol", () => {
  it("migrates old saves once with day and night coverage in every district", () => {
    const { s, p } = setup();
    delete s.police;
    const migrated = net.restore(deserialize(serialize(s)));
    expect(migrated).toEqual(p);
    expect(new Set(p.officers.map((o) => o.id)).size).toBe(24);
    expect(p.officers.filter((o) => o.district === "downtown" && o.duty === "patrol")).toHaveLength(4);
    const first = p.officers[0].x;
    net.advance(p, 5);
    expect(p.officers[0].x).not.toBe(first);
  });
  it("stages a repeatable visible incident from G6 sidewalk walkers", () => {
    const { p, s, o } = setup();
    const player = { x: 6, z: 3.1 };
    const crowd = new StreetCrowdSim({ seed: 2026 });
    net.advance(p, 4);
    const walkers = crowd.stageDispute(player, 6);
    expect(walkers.length).toBe(2);
    streetDispute(s, p, walkers, walkers, player, true);
    const c = p.calls[0];
    expect(c.via).toBe("officer");
    net.advance(p, 5);
    expect(o.duty).toBe("respond");
    const pair = crowd.step(0.05, {
      player,
      seen: () => true,
      targetCount: 2,
      hourOfDay: 6,
      fight: p.fight,
    });
    expect(pair.map((w) => w.strike).sort()).toEqual([0, 1]);
    net.advance(p, 12);
    expect(c.status).toBe("assessing");
    expect(c.backup).toBeTruthy();
    net.advance(p, 58);
    expect(o.duty).toBe("patrol");
  });
  it("keeps heat, unseen behavior and peaceful proximity out of dispatch", () => {
    const { p, e } = setup();
    net.advance(p, 1, [{ id: "player", x: 0, z: 2 }]);
    expect(p.calls).toEqual([]);
    expect(perceive(p, { ...e, x: -500 }, [])).toBeUndefined();
  });
  it("distinguishes witness accounts, anonymous reports and officer observation", () => {
    const { p, e, o } = setup();
    expect(perceive(p, { ...e, x: o.x - 1 }, [])?.via).toBe("officer");
    const far = { ...e, x: -500, source: "other" };
    const c = perceive(p, { ...far, anonymous: true }, [])!;
    expect(c.via).toBe("anonymous");
    expect(c.suspects).toEqual([]);
    expect(perceive(p, far, [{ id: "w", x: far.x, z: e.z }])).toBe(c);
    expect(c.witnesses).toContain("w");
    expect(p.calls).toHaveLength(2);
  });
  it("identifies only an initiator recognized by a witness who saw the event", () => {
    const { p, e } = setup();
    const event = { ...e, x: -500, initiator: "a" };
    const unnamed = { id: "street:101", x: -500, z: e.z };
    const known = { ...unnamed, id: "named", known: ["a", "b"] };
    const c = perceive(p, event, [unnamed, { ...known, x: 200 }])!;
    expect(c.via).toBe("anonymous");
    expect(c.suspects).toEqual([]);
    perceive(p, event, [known]);
    expect(c.suspects).toEqual(["a"]);
    expect(c.participants).toEqual(["a", "b"]);
    expect(p.calls).toHaveLength(1);
  });
  it("rejects duplicate identities, ghost assignments and evidence unrelated to a report", () => {
    const { p, o, e } = setup();
    const report = perceive(p, { ...e, anonymous: true }, [])!;
    net.advance(p, 0.2);
    expect(policeSchema.safeParse(p).success).toBe(true);
    expect(policeSchema.safeParse({ ...p, officers: [...p.officers, o] }).success).toBe(false);
    expect(policeSchema.safeParse({ ...p, calls: [] }).success).toBe(false);
    report.suspects.push("uninvolved-player");
    expect(policeSchema.safeParse(p).success).toBe(false);
  });
  it("reserves one unit for the severe call, queues the other and releases on injury", () => {
    const { p, e, o } = setup();
    p.officers = [o];
    const low = perceive(p, { ...e, anonymous: true }, [])!;
    const high = perceive(p, { ...e, anonymous: true, severity: 3, source: "second" }, [])!;
    net.advance(p, 1);
    expect(high.primary).toBe(o.id);
    expect(low.status).toBe("queued");
    o.health = 0;
    o.recoverAt = 4;
    net.advance(p, 2);
    expect(high.primary).toBeNull();
    expect(o.duty).toBe("injured");
    net.advance(p, 5);
    expect(high.primary).toBe(o.id);
    closeCall(p, high, "resolved");
    net.advance(p, 6);
    expect(low.primary).toBe(o.id);
  });
  it("walks there on G6, saves mid-response, finds a departed suspect, returns and changes shifts", () => {
    const { s, p, e, o } = setup();
    const c = perceive(p, { ...e, anonymous: true }, [])!;
    net.advance(p, 1);
    s.cycleElapsedMs = 1000;
    expect(o.duty).toBe("respond");
    expect(Math.abs(e.x - o.x)).toBeGreaterThan(2);
    const loaded = deserialize(serialize(s));
    const restored = net.restore(loaded);
    net.advance(p, 45);
    net.advance(restored, 45);
    expect(restored).toEqual(p);
    expect(c.result).toBe("departed");
    expect(o.duty).toBe("patrol");
    net.advance(p, 301);
    expect(o.duty).toBe("off");
    expect(p.officers[1].duty).toBe("patrol");
  });
  it("sends delayed backup after a witnessed NPC fight without booking the player", () => {
    const { s, p, o } = setup();
    const pair: StreetPerson[] = [1, 2].map((i) => ({
      id: "w" + i,
      x: o.x - i,
      z: o.z,
      kind: "worker",
      look: i,
      heading: 0,
      speed: 1,
      doing: "walk",
    }));
    streetDispute(s, p, pair, pair, o, true);
    const c = p.calls[0];
    net.advance(p, 1, pair);
    expect(c.status).toBe("assessing");
    expect(c.backup).toBeNull();
    net.advance(p, 4, pair);
    expect(c.backup).toBeTruthy();
    expect(c.backup).not.toBe(c.primary);
    net.advance(p, 18, pair);
    expect(c.result).toBe("settled");
    expect(s.characters[s.playerId].status).toBe("active");
  });
  it("closes legacy resolutions and does not replay an event after load", () => {
    const { s, p, o } = setup();
    const a = record(s, "risk", "crime", [s.playerId], [], {
      world: { kind: "crime", zone: "reservoir" },
    });
    observeEvents(s, p, graph, o, []);
    expect(p.calls[0].source).toBe(a.id);
    arrest(s, s.playerId, "witnessed robbery", 1, a.id);
    observeEvents(s, p, graph, o, []);
    expect(p.calls[0].result).toBe("resolved");
    const loaded = deserialize(serialize(s));
    observeEvents(loaded, loaded.police!, graph, o, []);
    expect(loaded.police!.calls).toHaveLength(1);
    const bookings = loaded.street.custody.filter((r) => r.character === s.playerId);
    expect(bookings).toHaveLength(1);
    expect(loaded.characters[s.playerId].status).toBe("arrested");
    let dawn = loaded;
    while (dawn.day < bookings[0].releaseDay!) dawn = advanceDay(dawn);
    expect(dawn.characters[s.playerId].status).toBe("active");
    expect(dawn.street.custody.filter((r) => r.character === s.playerId)).toHaveLength(1);
  });
  it("recovers from a missing waypoint without moving through the blockage", () => {
    const { p, o } = setup();
    o.route = ["removed-node"];
    const start = o.x;
    net.advance(p, 0.1);
    expect(o.duty).toBe("blocked");
    expect(o.x).toBe(start);
    net.advance(p, 8);
    expect(o.duty).toBe("patrol");
    expect(p.log.some((l) => l.unit === o.unit && l.reason === "on duty")).toBe(true);
  });

  it("does not infer identity or dispatch through a wall or outside the officer's field of view", () => {
    const { p, o, e } = setup();
    p.officers = [o];
    o.heading = Math.PI / 2;
    expect(perceive(p, e, [])).toBeUndefined();
    o.heading = Math.PI;
    expect(perceive(p, { ...e, x: 1, z: -4 }, [])).toBeUndefined();
    expect(p.calls).toHaveLength(0);
  });

  it("keeps physical coverage through an offscreen save and streamer change", () => {
    let { s } = setup();
    const { sim } = reconcileSimFromCampaign(s, { navMap: map });
    const player = { x: 6, z: 3.1 };
    const ctx = {
      player,
      seen: (x: number) => x < 6,
      targetCount: 20,
      hourOfDay: 6,
    };
    sim.stepStreetCrowd(0, ctx);
    for (let i = 0; i < 95; i++) {
      s = advanceActiveTime(s, 50);
      sim.stepPatrol(s, player, true);
      sim.stepStreetCrowd(0.05, ctx);
    }
    const p = s.police!,
      unit = p.officers[0];
    expect(unit.duty).toBe("respond");
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0].via).toBe("officer");
    const restored = deserialize(serialize(s));
    const { sim: away } = reconcileSimFromCampaign(restored, { navMap: map });
    const later = advanceActiveTime(restored, 8000);
    away.stepPatrol(later, { x: 106, z: 2 }, true);
    const call = later.police!.calls[0];
    expect(call.status).toBe("assessing");
    expect(call.arrived! - call.at).toBeGreaterThan(1);
    expect(call.backup).toBeTruthy();
    const returned = advanceActiveTime(later, 50000);
    away.stepPatrol(returned, player, true);
    expect(returned.police!.calls).toHaveLength(1);
    expect(returned.police!.officers[0].id).toBe(unit.id);
    expect(returned.police!.officers[0].duty).toBe("patrol");
    const ids = away
      .getStreetPeople()
      .filter((w) => w.kind === "police")
      .map((w) => w.id);
    expect(new Set(ids).size).toBe(12);
    expect(ids).toHaveLength(12);
  });

  it("dresses every officer in an approved uniform, with the ten named ones out once each", () => {
    const { p } = setup();
    const heads = [["police-patrol", "police-tactical", "police-narcotics-2", "police-detective-2"], ["police-patrol-2", "police-patrol-4", "police-detective"], ["police-patrol-3", "police-tactical-2", "police-narcotics"]];
    const head = (look: string) => heads.findIndex((h) => h.includes(look));
    for (const o of p.officers) expect(ASTRA_CAST[o.appearance]?.model, o.unit).toContain(`/${o.appearance}.glb`);
    const named = p.officers.filter((o) => !officerName(o).endsWith(o.unit));
    expect(new Set(named.map((o) => o.appearance)).size).toBe(10);
    expect(named).toHaveLength(10);
    // Two people made from one head never share a beat (Downtown has four units and three heads: its two are the far ends).
    for (const shift of ["day", "night"]) for (const d of ["reservoir", "rio", "south", "nawf"]) {
      const on = p.officers.filter((o) => o.shift === shift && o.district === d);
      expect(new Set(on.map((o) => head(o.appearance))).size, d + " " + shift).toBe(on.length);
    }
  });
  it("gets through a week in jail without walking it, and lets old calls lapse", () => {
    const { p, e } = setup();
    const c = perceive(p, { ...e, anonymous: true }, [])!;
    net.advance(p, 1);
    const at = p.officers.map((o) => ({ x: o.x, z: o.z }));
    const week = 7 * 720 + 5;
    net.advance(p, week);
    expect(p.at).toBeCloseTo(week);
    expect(c.result).toBe("expired");
    expect(policeSchema.safeParse(p).success).toBe(true);
    expect(p.officers.filter((o) => o.shift === "day").every((o) => o.duty !== "off")).toBe(true);
    // Only the last twenty seconds were walked.
    p.officers.forEach((o, i) => expect(Math.hypot(o.x - at[i].x, o.z - at[i].z)).toBeLessThan(80));
  });
});
