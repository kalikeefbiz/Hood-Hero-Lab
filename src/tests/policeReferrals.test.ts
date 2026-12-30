import { describe, it, expect, vi } from "vitest";
import { newGame } from "../core/Simulation";
import { record } from "../core/EventLog";
import * as RNG from "../core/Random";
import { presenceOf } from "../board/presence";
import { referArrest } from "../systems/Incarceration";
import { acquire } from "../systems/StreetEconomy";
import { initiateConflict, violence } from "../systems/Danger";
import { offerTarget } from "../systems/RobberyCareer";
import { startRobbery } from "../systems/Robbery";
import { at, base, finish, input, ok, shop } from "./robberyFixtures";
import { startStreetSession, advanceStreetSession } from "../systems/StreetSessions";
import { addExposure } from "../systems/CriminalExposure";
import { advancePressure } from "../systems/Reputation";
import { currentStop, resolveStop } from "../systems/PoliceContact";
import { serialize, deserialize } from "../persistence/SaveSystem";
import { PatrolNetwork, observeEvents } from "../sim/police";
import { transportPose, precinct, routeToPrecinct } from "../sim/precinctRoute";
import { edgeBlocked, RESERVOIR_NAV_MAP as map } from "../strip/navMap";
import { buildNavGraphIndex } from "../sim/pathfinding";

const graph = buildNavGraphIndex(map);
const net = new PatrolNetwork(map, graph);
const start = () => {
  const s = newGame("Referral", "reservoir", 2026, { openCity: true });
  const p = net.restore(s);
  const o = p.officers[0];
  const player = { id: s.playerId, x: o.x - 3, z: o.z };
  const partner = { ...player, id: "joker", x: player.x - 0.4 };
  return { s, p, o, player, partner };
};
describe("officer-led arrests", () => {
  it.each(["patrol", "buyer"] as const)(
    "keeps a %s beat pending across reload and interrupts street work at booking",
    (kind) => {
      const initial = newGame("Referral", "south", 2026, { openCity: true });
      acquire(initial, "mega", "consignment");
      for (const e of initial.encounters) e.status = "closed";
      const location = "south.the-lot";
      initial.presence = { ...presenceOf(initial), location, zone: "south" };
      const state = startStreetSession(initial, location).state;
      const session = state.activeSession!;
      session.beats[0] = { kind, seed: 1, duration: 7200 };
      const o = net.restore(state).officers.find((o) => o.unit === "SO-1D")!;
      const door = graph.nodeById.get("door:" + location)!;
      const player = { id: state.playerId, x: door.x, z: door.z - 1 };
      Object.assign(o, { x: door.x, z: door.z - 2, heading: 0 });
      const roll = vi.spyOn(RNG, "random").mockReturnValue(0);
      let s;
      try {
        s = advanceStreetSession(state, session.id, 0);
      } finally {
        roll.mockRestore();
      }
      expect(s.characters.player.status).toBe("active");
      expect(s.police!.referrals).toHaveLength(1);
      s = deserialize(serialize(s));
      const p = s.police!;
      observeEvents(s, p, graph, player, []);
      net.advance(p, p.at + 2, [player]);
      const stop = currentStop(s)!;
      expect(stop.contact.grounds).toBe("referral");
      const source = stop.call.source;
      expect(resolveStop(s, source, o.unit, "question", "silent")).toBe(true);
      expect(resolveStop(s, source, o.unit, "detained", "ride")).toBe(true);
      expect(resolveStop(s, source, o.unit, "transport", "book")).toBe(false);
      net.advance(p, p.at + 60, [player]);
      expect(resolveStop(s, source, o.unit, "transport", "book")).toBe(true);
      expect(s.activeSession!.status).toBe("ended");
      expect(p.officers.find((driver) => driver.unit === o.unit)).toMatchObject({
        x: precinct.x,
        z: precinct.z,
        duty: "return",
        assignment: null,
      });
      expect(s.street.custody.find((c) => c.character === s.playerId)?.cause).toBe(
        kind === "patrol" ? "police patrol during street work" : "police intervention during street work",
      );
    },
  );
  it.each(["legacy", "career"])("dispatches the failed %s job at its actual door", (mode) => {
    let s = shop(base(8));
    at(s, "rio.courtyard");
    s = ok(offerTarget(s, "street.rio"));
    const job = s.robberies!.jobs[0];
    if (mode === "legacy") delete job.targetId;
    s = startRobbery(s, job.id).state;
    net.restore(s);
    if (mode === "career") {
      Object.assign(s.activeRobbery!.career!, { roll: 0.999, riskRoll: 0 });
      s = finish(s);
    } else {
      s = input(input(s, "rush"), "0,0,0");
      const roll = vi.spyOn(RNG, "random").mockReturnValueOnce(0.999).mockReturnValueOnce(0);
      try {
        s = input(s, "push");
      } finally {
        roll.mockRestore();
      }
    }
    const history = s.robberies!.history[0];
    expect(history.outcome).toBe("failed");
    expect(s.characters.player.status).toBe("active");
    const p = s.police!;
    const door = graph.nodeById.get("door:" + job.location)!;
    // A late observation shouldn't move the scene to where the player has gone.
    observeEvents(s, p, graph, { x: 0, z: 0 }, []);
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0]).toMatchObject({
      x: door.x,
      z: door.z,
      source: history.eventId,
      contact: { grounds: "referral" },
      charges: [
        {
          target: s.playerId,
          cause: mode === "legacy" ? "witness report after robbery" : "witnessed robbery",
        },
      ],
    });
    net.advance(p, p.at + 90, [{ x: 0, z: 0, id: s.playerId }]);
    expect(currentStop(s)).toBeUndefined();
    expect(s.characters.player.status).toBe("active");
  });
  it.each(["player", "joker"])("refers %s for violence without arresting the victim", (actor) => {
    const { s, p, player, partner } = start();
    at(s, "rio.courtyard");
    const roll = vi.spyOn(RNG, "random").mockReturnValue(0);
    try {
      if (actor === "joker") violence(s, s.characters.joker, undefined, false);
      else initiateConflict(s, partner.id, "fight");
    } finally {
      roll.mockRestore();
    }
    expect(p.referrals).toMatchObject([{ target: actor }]);
    expect(s.characters[actor].status).toBe("active");
    const door = graph.nodeById.get("door:rio.courtyard")!;
    observeEvents(s, p, graph, door, [{ ...partner, x: door.x, z: door.z }]);
    const call = p.calls.find((c) => c.charges);
    expect(call?.suspects).toEqual([actor]);
    expect(call?.status).toBe("queued");
    expect(call?.contact?.target).toBe(actor === "player" ? player.id : undefined);
  });
  it("keeps player and partner on one report and books each only within reach", () => {
    const { s, p, o, player, partner } = start();
    const e = record(s, "risk", "Robbery", [player.id, partner.id], [], {
      world: { kind: "crime", zone: "reservoir" },
    });
    for (let i = 0; i < 2; i++) {
      referArrest(s, player.id, "witnessed robbery", 1, e.id);
      referArrest(s, partner.id, "participating in robbery", 1, e.id);
    }
    const observe = (x: number) => observeEvents(s, p, graph, player, [{ ...partner, x }]);
    observe(100);
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0].charges).toHaveLength(2);
    net.advance(p, p.at + 3, [player]);
    observe(100);
    expect(s.characters.joker.status).toBe("active");
    observe(partner.x);
    observe(partner.x);
    expect(s.characters.joker.status).toBe("arrested");
    expect(currentStop(s)?.contact.phase).toBe("question");
    expect(resolveStop(s, e.id, o.unit, "question", "answer")).toBe(true);
    expect(resolveStop(s, e.id, o.unit, "detained", "ride")).toBe(true);
    net.advance(p, p.at + 25);
    expect(resolveStop(s, e.id, o.unit, "transport", "book")).toBe(true);
    referArrest(s, player.id, "witnessed robbery", 1, e.id);
    observe(100);
    expect(s.events.filter((r) => r.world?.kind === "arrest" && r.world.sourceEventId === e.id)).toHaveLength(
      2,
    );
    expect(p.calls[0].result).toBe("booked");
  });
  it("never dispatches for pressure alone, but keeps the source of an identified open case", () => {
    const { s, p, player } = start();
    addExposure(s, player.id, "reservoir", 200, true);
    const roll = vi.spyOn(RNG, "random").mockReturnValue(0);
    try {
      advancePressure(s);
      expect(p.referrals).toBeUndefined();
      const e = record(s, "risk", "Sale", [player.id], [], { world: { kind: "crime", zone: "reservoir" } });
      observeEvents(s, p, graph, player, []);
      advancePressure(s);
      expect(p.referrals?.find((q) => q.target === player.id)?.source).toBe(e.id);
      expect(s.characters.player.status).toBe("active");
    } finally {
      roll.mockRestore();
    }
  });
  it("lets a player escape a referred charge without remote confiscation or booking", () => {
    const { s, p, o, player } = start();
    const e = record(s, "risk", "Confrontation", [player.id], [], {
      world: { kind: "violence", zone: "reservoir" },
    });
    referArrest(s, player.id, "witnessed violence", 3, e.id);
    observeEvents(s, p, graph, player, []);
    net.advance(p, p.at + 3, [player]);
    expect(resolveStop(s, e.id, o.unit, "question", "run")).toBe(true);
    net.advance(p, p.at + 7, []);
    expect(p.calls[0].result).toBe("escaped");
    expect(s.characters.player.status).toBe("active");
  });
  it("discards stale dispatches and does not treat an injured victim as the suspect", () => {
    const { s, p, player, partner } = start();
    const incident = record(s, "risk", "Assault", [partner.id, player.id], [], {
      world: { kind: "violence", zone: "reservoir", subjectId: player.id },
    });
    record(s, "risk", "Treatment", [player.id], [], {
      world: {
        kind: "injury",
        transition: "hospital-admission",
        subjectId: player.id,
        sourceEventId: incident.id,
      },
    });
    referArrest(s, partner.id, "witnessed assault", 1, incident.id);
    observeEvents(s, p, graph, player, [partner]);
    expect(p.calls[0].contact).toBeUndefined();
    expect(p.calls[0].status).toBe("queued");
    net.advance(p, p.at + 3, [player, partner]);
    observeEvents(s, p, graph, player, [partner]);
    expect(s.characters.joker.status).toBe("arrested");
    expect(s.characters.player.status).toBe("active");
    const late = record(s, "risk", "Stale patrol request", [player.id], [], {
      world: { kind: "disturbance", zone: "reservoir" },
    });
    referArrest(s, player.id, "police patrol during street work", 1, late.id);
    net.advance(p, p.at + 190, []);
    observeEvents(s, p, graph, player, []);
    expect(p.calls.some((c) => c.source === late.id)).toBe(false);
  });
  it.each([
    [-37, -269],
    [206, -325],
    [262, -133],
    [296, 223],
    [-55, 217],
  ])("uses a nearby local avenue for pickup at %i,%i", (x, z) => {
    const [pickup] = routeToPrecinct({ x, z });
    expect(Math.hypot(pickup.x - x, pickup.z - z)).toBeLessThan(5);
  });
  it.each([
    [1, 2],
    [-33, 46],
    [-60, 7],
    [-52, 8],
    [98, 257],
    [228, 56],
    [105, -192],
    [-37, -269],
    [206, -325],
    [262, -133],
    [296, 223],
    [-55, 217],
    [163, 89],
  ])("drives from %i,%i to the precinct without crossing a wall", (x, z) => {
    const start = { x, z };
    const path = routeToPrecinct(start);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i];
      expect(edgeBlocked(a.x, a.z, b.x, b.z, 0.9), JSON.stringify({ a, b })).toBe(false);
    }
    const atEnd = transportPose({ start, started: 30 }, 120);
    expect(atEnd.arrived).toBe(true);
    expect(atEnd.x).toBeCloseTo(precinct.x);
    expect(Math.abs(atEnd.z - precinct.z)).toBeLessThan(11);
  });
});
