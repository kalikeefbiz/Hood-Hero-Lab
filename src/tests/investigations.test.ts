import { reconcileSimFromCampaign, type SituationRecord } from "../sim";
import { newGunfight } from "../systems/StreetGuns";
import { caseReview } from "../strip/caseReview";
import { PreviewSession } from "../strip/previewSession";

import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { record } from "../core/EventLog";
import { serialize, deserialize } from "../persistence/SaveSystem";
import { PatrolNetwork, observeEvents, type Observer } from "../sim/police";
import { RESERVOIR_NAV_MAP as map } from "../strip/navMap";
import { buildNavGraphIndex } from "../sim/pathfinding";
import { currentStop, resolveStop, stopView, type PoliceChoice } from "../systems/PoliceContact";
import { policeSchema } from "../systems/PoliceState";
import { newWardrobe } from "../systems/Wardrobe";
import { settleFight } from "../systems/StreetFights";

const graph = buildNavGraphIndex(map);
const net = new PatrolNetwork(map, graph);
const site = { x: -11, z: 2.05 };
const away = { x: -38, z: 14 };
const passer = { id: "street:7", x: -10, z: 2.05 };
const friend = { ...passer, x: -12, id: "joker" };
function setup() {
  let s = newGame("Test", "reservoir", 2026, { openCity: true });
  const p = () => net.restore(s);
  const unit = () => p().officers.find((o) => o.unit === "RE-1D")!;
  const detective = () => p().officers.find((o) => o.unit === "RE-2D")!;
  Object.assign(unit(), { x: 2, z: 2.05, heading: Math.PI / 2 });
  Object.assign(detective(), { x: 6, z: 2.05, heading: Math.PI / 2 });
  s.characters.joker.known.push(s.playerId);
  function tick(seconds: number) {
    net.advance(p(), p().at + seconds, [{ ...away, id: s.playerId }]);
    s.cycleElapsedMs = Math.round(p().at * 1000);
  }
  function witness(people: Observer[], sourceEventId?: string) {
    const e = record(s, "risk", "Test incident", [s.playerId], [], {
      world: {
        kind: "violence",
        zone: "reservoir",
        sourceEventId,
        visibility: "local_witnesses",
        streetEncounter: { opponent: "street:2", action: "shot" },
      },
    });
    observeEvents(s, p(), graph, site, people);
    return e.id;
  }
  function find(guns = false) {
    const { x, z } = unit();
    observeEvents(s, p(), graph, { x: x + 0.5, z }, [], guns);
  }
  const choose = (choice: PoliceChoice) => {
    const stop = currentStop(s)!;
    expect(resolveStop(s, stop.call.source, stop.officer.unit, stop.contact.phase, choice)).toBe(true);
  };
  return {
    p,
    unit,
    detective,
    tick,
    witness,
    find,
    choose,
    get s() {
      return s;
    },
    reload() {
      s = deserialize(serialize(s));
    },
    call: () => p().calls[0],
  };
}

describe("detective follow-up", () => {
  it("works one incident across reload, then requires a fresh sighting and books only once", () => {
    const f = setup();
    const id = f.witness([passer, friend]);
    f.witness([passer, friend], id);
    expect(f.call().investigation?.evidence).toHaveLength(2);
    f.tick(12);
    expect(f.call().investigation?.phase).toBe("waiting");
    f.find();
    expect(currentStop(f.s)).toBeUndefined();
    f.tick(11);
    expect(f.call().investigation?.phase).toBe("canvass");
    expect(f.detective().assignment).toBe(id);
    f.reload();
    f.tick(25);
    expect(f.call().investigation).toMatchObject({ phase: "actionable", detective: f.detective().id });
    expect(f.detective().assignment).toBeNull();
    f.reload();
    f.find(true);
    expect(currentStop(f.s)).toBeUndefined();
    f.find();
    expect(stopView(currentStop(f.s)!)?.message).toContain("Someone gave a statement");
    f.reload();
    f.choose("silent");
    f.choose("ride");
    f.choose("skip");
    f.choose("book");
    f.find();
    expect(f.p().calls).toHaveLength(1);
    expect(f.call().investigation?.phase).toBe("resolved");
    expect(f.s.street.custody.filter((c) => c.character === f.s.playerId)).toHaveLength(1);
    f.reload();
  });

  it("can match a close description later, without a search, a charge or a second stop", () => {
    const f = setup();
    const id = f.witness([passer]);
    f.witness([passer], id);
    f.tick(50);
    expect(f.call().suspects).toEqual([]);
    f.s.wardrobe = newWardrobe();
    const top = f.s.wardrobe.equipped.top;
    f.s.wardrobe.equipped.top = null;
    f.find();
    expect(currentStop(f.s)).toBeUndefined();
    f.s.wardrobe.equipped.top = top;
    f.find();
    expect(currentStop(f.s)?.contact.grounds).toBe("identified");
    f.choose("answer");
    expect(currentStop(f.s)?.contact.phase).toBe("release");
    f.choose("leave");
    f.find();
    expect(currentStop(f.s)).toBeUndefined();
    expect(f.call().result).toBe("released");
  });

  it("does nothing with no outside eyes, even with heat, a victim or a turned back", () => {
    const f = setup();
    f.s.characters.player.police = 100;
    f.witness([
      { ...passer, id: "street:2" },
      { ...passer, x: -7, heading: Math.PI / 2 },
    ]);
    f.tick(60);
    f.find();
    expect(f.p().calls).toEqual([]);
  });

  it("leaves a distant account cold instead of learning a name from the participant list", () => {
    const f = setup();
    f.witness([{ ...passer, x: -1 }]);
    f.tick(60);
    expect(f.call().investigation?.phase).toBe("cold");
    expect(f.call().suspects).toEqual([]);
    f.find();
    expect(currentStop(f.s)).toBeUndefined();
  });

  it("keeps the witness to a gun draw separate from an unseen shot at the player", () => {
    const f = setup(),
      s = f.s;
    const e = record(s, "risk", "Draw", [s.playerId], [], { world: { kind: "crime", zone: "reservoir" } });
    observeEvents(s, f.p(), graph, site, [friend]);
    record(s, "risk", "Return fire", [], [], {
      world: { kind: "violence", zone: "reservoir", subjectId: s.playerId, sourceEventId: e.id },
    });
    observeEvents(s, f.p(), graph, site, [passer]);
    f.tick(60);
    f.find();
    expect(f.call().investigation?.phase).toBe("cold");
    expect(currentStop(s)).toBeUndefined();
  });

  it("uses actual fistfight events and hands a stalled investigation back to the next shift", () => {
    const f = setup();
    settleFight(
      f.s,
      {
        who: { kind: "resident", woman: false, look: 4 },
        started: true,
        came: null,
        end: "bolted",
        jumped: false,
        hood: "reservoir",
      },
      () => 0.9,
    );
    observeEvents(f.s, f.p(), graph, site, [passer]);
    f.tick(23);
    f.detective().health = 0;
    f.tick(1);
    expect(f.call().investigation?.phase).toBe("waiting");
    expect(f.detective().assignment).toBeNull();
    f.reload();
    f.tick(780);
    expect(f.call().investigation?.phase).toBe("cold");
  });

  it("rejects fabricated statements and invalid detective assignments in saves", () => {
    const f = setup();
    f.witness([passer]);
    const file = f.call().investigation!;
    file.detective = f.unit().id;
    expect(policeSchema.safeParse(f.p()).success).toBe(false);
    file.detective = null;
    file.evidence.push({ ...file.evidence[0] });
    expect(policeSchema.safeParse(f.p()).success).toBe(false);
    file.evidence.pop();
    file.evidence[0].witness = "imaginary";
    expect(policeSchema.safeParse(f.p()).success).toBe(false);
  });
});

it.each([true, false])("case sandbox follows normal beats, with a witness = %s", (seen) => {
  const session = new PreviewSession({ peopleAt: () => [] }, { mode: "sandbox", seed: 2026 });
  net.restore(session.state);
  const at = caseReview(session, graph, seen)!;
  const s = session.state,
    p = s.police!;
  expect(p.calls).toHaveLength(seen ? 1 : 0);
  for (let i = 0; i < 180 && !currentStop(s); i++) {
    net.advance(p, p.at + 1, [{ ...at, id: s.playerId }]);
    observeEvents(s, p, graph, at, []);
  }
  expect(!!currentStop(s)).toBe(seen);
  if (seen) {
    expect(p.at).toBeGreaterThan(20);
    expect(currentStop(s)?.call.investigation?.phase).toBe("contact");
    expect(p.calls[0].witnesses).toEqual(["street:fixture-neighbor"]);
  }
});

it("takes evidence from a real street round and never counts its target as an independent witness", () => {
  const session = new PreviewSession({ peopleAt: () => [] }, { mode: "sandbox", seed: 2026 });
  session.setupGun("law-19");
  expect(session.combatCarry(session.state.playerId, "draw").ok).toBe(true);
  const target = { id: "street:target", kind: "resident" as const, woman: false, look: 4 };
  const source = session.streetPulled("reservoir");
  const gun = newGunfight(target, "reservoir", source);
  const p = net.restore(session.state);
  for (const unit of p.officers) unit.heading = Math.PI / 2;
  expect(session.streetRound(gun, "you", 0, { clear: true, distance: 3, zone: "body" })).toBeTruthy();
  const s = session.state;
  observeEvents(s, s.police!, graph, site, [{ ...passer, id: target.id }, passer]);
  const call = deserialize(serialize(s)).police!.calls[0];
  expect(call.source).toBe(source);
  expect(call.investigation?.shooting).toBe(true);
  expect(call.witnesses).toEqual([passer.id]);
  expect(call.participants).toContain(target.id);
});

it("works a named NPC assault without targeting the bystander or arresting an absent suspect", () => {
  const f = setup(),
    s = f.s;
  const actor = { ...site, id: "bam" };
  s.characters.joker.known.push(actor.id);
  s.characters.mookie.known.push(actor.id);
  record(s, "city", "Test NPC incident", [actor.id], [], { world: { kind: "violence", zone: "reservoir" } });
  observeEvents(s, f.p(), graph, away, [actor, friend, { ...passer, id: "mookie" }]);
  f.tick(60);
  f.find();
  expect(currentStop(s)).toBeUndefined();
  expect(s.characters.bam.status).toBe("active");
  const { x, z } = f.unit();
  observeEvents(s, f.p(), graph, away, [{ id: "bam", x: x + 0.5, z }]);
  expect(s.characters.bam.status).toBe("arrested");
  expect(f.call().investigation?.phase).toBe("resolved");
  expect(s.characters.player.status).toBe("active");
  f.reload();
});

it("uses the Stage 5 witness snapshot once and checks a walker's appearance after repopulation", () => {
  const f = setup();
  const { sim } = reconcileSimFromCampaign(f.s, { navMap: map });
  const crowd = sim.getStreetCrowd();
  const witness = {
    id: "street:neighbor",
    isNamed: false,
    kind: "resident",
    affiliation: null,
    minDist: 3,
    hadLineOfSight: true,
    clarity: "clear",
    sawInitiator: true,
    sawOutcome: true,
    observedSec: 6,
    response: "watched",
  } as const;
  const scene: SituationRecord = {
    id: "sit:1:40",
    cause: "old_beef",
    causeDetail: "Test",
    sceneId: null,
    sceneKind: null,
    placeId: null,
    hood: "reservoir",
    zone: "reservoir",
    blockId: "reservoir:west",
    blockLabel: "Lil Bit Lane",
    ...site,
    startedDay: 1,
    startedMinute: 490,
    endedDay: 1,
    endedMinute: 491,
    phase: "resolved",
    outcome: "hands",
    participants: [
      { id: "street:a", isNamed: false, affiliation: null, kind: "resident", role: "instigator", look: 314 },
      { id: "street:b", isNamed: false, affiliation: null, kind: "resident", role: "target", look: 215 },
    ],
    presentIds: ["street:a", "street:b", "street:behind-wall", witness.id],
    witnesses: [
      witness,
      { ...witness, id: "street:b" },
      { ...witness, id: "street:behind-wall", hadLineOfSight: false },
    ],
  };
  crowd.restoreSituationRecords([{ ...scene, id: "sit:1:34" }]);
  crowd.onSituationResolved!({ ...scene, id: "sit:1:35", outcome: "talked_down" });
  crowd.onSituationResolved!({ ...scene, id: "sit:1:36", witnesses: [] });
  crowd.onSituationResolved!({ ...scene, id: "sit:1:37", witnesses: [{ ...witness, sawOutcome: false }] });
  sim.stepPatrol(f.s, away, false);
  expect(f.p().calls).toHaveLength(0);
  crowd.onSituationResolved!(scene);
  crowd.onSituationResolved!(scene);
  sim.stepPatrol(f.s, away, false);
  expect(f.p().calls).toHaveLength(1);
  expect(f.call().witnesses).toEqual([witness.id]);
  expect(f.call().investigation?.evidence[0]).toMatchObject({ kind: "appearance", look: 314 });
  f.tick(60);
  f.reload();
  const { x, z } = f.unit();
  const check = (look: number) =>
    observeEvents(f.s, f.p(), graph, away, [{ id: "street:new", x: x + 0.5, z, look }]);
  check(215);
  expect(f.call().investigation?.phase).toBe("actionable");
  check(314);
  expect(f.call().result).toBe("warned");
  expect(f.call().investigation?.phase).toBe("resolved");
  expect(currentStop(f.s)).toBeUndefined();
  f.reload();
});

it("keeps a save loadable when an officer sees a shooting but not who fired", () => {
  const f = setup();
  Object.assign(f.unit(), { x: 2, z: 2.05, heading: -Math.PI / 2 });
  record(f.s, "risk", "Somebody shot at you on the block.", [], [], {
    world: { kind: "violence", zone: "reservoir", subjectId: f.s.playerId },
  });
  observeEvents(f.s, f.p(), graph, { x: -4, z: 2.05 }, []);
  expect(f.call().investigation?.evidence).toMatchObject([{ witness: f.unit().id, kind: "account" }]);
  f.reload();
  expect(f.call().suspects).toEqual([]);
});

// The owner plays a resumed save anywhere in the city, not the Reservoir scenario.
it.each(["reservoir", "south", "rio", "downtown", "nawf"] as const)(
  "the %s detective works a stranger's fight on a save from before investigations",
  (hood) => {
    const session = new PreviewSession({ peopleAt: () => [] }, { mode: "sandbox", seed: 2026 });
    net.restore(session.state);
    session.state = deserialize(serialize(session.state));
    const p = () => session.state.police!;
    const detective = p().officers.find((o) => o.district === hood && o.role === "detective" && o.duty !== "off")!;
    const spot = graph.nodeById.get(detective.beat[1])!;
    const who = { id: "street:victim", kind: "resident" as const, look: 8, woman: false };
    session.streetFight({ who, started: true, came: null, end: "bolted", jumped: false, hood }, () => 0.9);
    const neighbor = { id: "street:neighbor", x: spot.x + 2, z: spot.z, heading: -Math.PI / 2 };
    observeEvents(session.state, p(), graph, spot, [neighbor]);
    const call = () => p().calls[0];
    expect(call().zone).toBe(hood);
    expect(call().witnesses).toContain(neighbor.id);
    for (let i = 0; i < 400 && call().investigation?.phase !== "actionable"; i++) net.advance(p(), p().at + 1);
    expect(call().investigation).toMatchObject({ phase: "actionable", detective: detective.id });
  },
);
