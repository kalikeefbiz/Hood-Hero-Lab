import { describe, expect, it } from "vitest";
import { moveTo, presenceOf } from "../board/presence";
import { queryLocation } from "../city/LocationInteractions";
import { queryStreetConversation } from "../city/StreetInteractions";
import { record } from "../core/EventLog";
import { worldTime } from "../core/TimeSystem";
import { LivingBlockSim, BEHAVIOR_PRIORITY } from "../sim";
import { RESERVOIR_NAV_MAP } from "../strip/navMap";
import { PreviewSession } from "../strip/previewSession";
import { computeSpatialAim, zoneAt } from "../strip/combat";
import { buildOutcomeView } from "../strip/combatUi";
import { combatTime, firearmState, queryCombat, setCombatCarry, startCombat, submitCombatIntent } from "../systems/Combat";
import { addGrievance } from "../systems/Danger";
import { gain, physicalActionError, receivePhysical } from "../systems/Inventory";
import { skillsOf } from "../systems/Skills";
import { base } from "./robberyFixtures";

function setupFight() {
  const s = base();
  for (const id of [s.playerId, "quanny"]) {
    skillsOf(s.characters[id]).milestones.certified = 1;
    skillsOf(s.characters[id]).xp.combat = 220;
  }
  const ev = record(s, "risk", "Test lethal conflict", [s.playerId, "quanny"]);
  addGrievance(s, s.playerId, "quanny", "Test lethal conflict", ev.id, 90, true);
  receivePhysical(s, s.playerId, gain("law-19"));
  receivePhysical(s, s.playerId, gain("combat-ammo", 6));
  let r = setCombatCarry(s, s.playerId, { equip: "law-19" });
  if (!r.ok) throw new Error(r.reason);
  r = setCombatCarry(r.state, s.playerId, "draw");
  if (!r.ok) throw new Error(r.reason);
  const frame = { at: combatTime(r.state), zone: "reservoir" as const, present: [r.state.playerId, "quanny"] };
  const started = startCombat(
    r.state,
    r.state.playerId,
    { requestId: "gate-test", mode: "offensive", attackers: [r.state.playerId], defenders: ["quanny"] },
    frame,
  );
  if (!started.ok) throw new Error(started.reason);
  return { state: started.state, encounterId: started.encounterId! };
}

describe("CCJ-01 combat integration", () => {
  it("gates moveTo, physicalActionError, street conversations, and location actions during active combat", () => {
    const { state } = setupFight();
    const beforePlace = presenceOf(state).location;
    const otherPlace = beforePlace === "reservoir.lil-jays" ? "reservoir.pawn" : "reservoir.lil-jays";

    // moveTo is refused mid-fight
    const moved = moveTo(state, otherPlace);
    expect(presenceOf(moved).location).toBe(beforePlace);

    // physicalActionError blocks inventory actions mid-fight
    expect(physicalActionError(state)).toMatch(/combat/i);

    // Street conversation / greeting is blocked mid-fight
    const conv = queryStreetConversation(
      state,
      {
        time: worldTime(state),
        zone: "reservoir",
        playerPresent: true,
        nearbyCharacterIds: ["mr-lewis"],
      },
      "mr-lewis",
    );
    expect(conv.error).toMatch(/combat/i);
    expect(conv.actions.every((a) => Boolean(a.error))).toBe(true);

    // Location actions (e.g. lewisDelivery / shopping) are blocked mid-fight
    const loc = queryLocation(state, {
      actorId: state.playerId,
      locationId: beforePlace,
      peopleHere: ["mr-lewis"],
      time: worldTime(state),
    });
    expect(loc.actions.length).toBeGreaterThan(0);
    expect(loc.actions.every((a) => Boolean(a.error))).toBe(true);
  });

  it("holds NPCs in LivingBlockSim combat above disturbances and cleanly releases them", () => {
    const sim = new LivingBlockSim({ navMap: RESERVOIR_NAV_MAP, seed: 42 });
    const q = sim.getNpc("quanny");
    expect(q).toBeDefined();

    const entered = sim.enterCombat("quanny", {
      moveTo: { x: q!.x + 2, z: q!.z },
      facePos: { x: q!.x + 5, z: q!.z },
      run: true,
    });
    expect(entered).toBe(true);
    expect(sim.getNpc("quanny")!.goal.activity).toBe("combat_engage");
    expect(sim.getNpc("quanny")!.goal.priority).toBe(BEHAVIOR_PRIORITY.combat);
    expect(BEHAVIOR_PRIORITY.combat).toBeGreaterThan(BEHAVIOR_PRIORITY.disturbance);
    expect(BEHAVIOR_PRIORITY.combat).toBeGreaterThan(BEHAVIOR_PRIORITY.recovery);

    // Triggering a disturbance nearby must NOT override an active combatant
    sim.triggerDisturbance({
      kind: "commotion",
      x: q!.x,
      z: q!.z,
      radius: 15,
      remainingSec: 15,
      label: "Gunshot commotion",
    });
    const x0 = sim.getNpc("quanny")!.x;
    for (let i = 0; i < 10; i++) sim.update(0.05);
    expect(sim.getNpc("quanny")!.goal.activity).toBe("combat_engage");
    expect(Math.abs(sim.getNpc("quanny")!.x - x0)).toBeGreaterThan(0.1);

    // Releasing combat restores normal activity cleanly
    sim.leaveCombat("quanny");
    expect(sim.getNpc("quanny")!.goal.activity).not.toBe("combat_engage");
  });

  it("computes 2D spatial aim respecting WALLS obstruction, see-through FENCES, and bystander intersections", () => {
    // Zone derivation
    expect(zoneAt(0, 5)).toBe("reservoir");
    expect(zoneAt(50, 150)).toBe("south");

    // Clear LOS along Lil Bit Lane sidewalk (z = 5)
    const clear = computeSpatialAim("player", 4, 5, -3, 5, "quanny", [
      { id: "player", x: 4, z: 5 },
      { id: "quanny", x: -3, z: 5 },
    ]);
    expect(clear.blockedByWall).toBe(false);
    expect(clear.aim).toEqual({ actorId: "player", targetId: "quanny", quality: 1, distance: 7 });

    // Blocked by Lil Jay's Market footprint (x: -4.04..4.79, z: -10.05..0.95)
    const walled = computeSpatialAim("player", 0, 5, 0, -14, "quanny", [
      { id: "player", x: 0, z: 5 },
      { id: "quanny", x: 0, z: -14 },
    ]);
    expect(walled.blockedByWall).toBe(true);
    expect(walled.aim.targetId).toBeNull();

    // See-through chain-link fence at Lot Court (z = 88.7) does NOT block shots
    const fenced = computeSpatialAim("player", -22, 91, -22, 85, "quanny", [
      { id: "player", x: -22, z: 91 },
      { id: "quanny", x: -22, z: 85 },
    ]);
    expect(fenced.blockedByWall).toBe(false);
    expect(fenced.aim.targetId).toBe("quanny");

    // Bystander directly in the line of fire is intersected first (engine will reject without spending ammo)
    const bystander = computeSpatialAim("player", 4, 5, -4, 5, "quanny", [
      { id: "player", x: 4, z: 5 },
      { id: "mr-lewis", x: 0, z: 5 },
      { id: "quanny", x: -4, z: 5 },
    ]);
    expect(bystander.aim.targetId).toBe("mr-lewis");
  });

  it("provisions isolated sandbox Scenario A (offensive) and Scenario B (defensive armed/unarmed) and notifies on silent expiry", () => {
    const session = new PreviewSession({ peopleAt: () => [] }, { mode: "sandbox" });
    const reasons: string[] = [];
    session.onChange((r) => reasons.push(r));

    // Scenario A: Offensive
    expect(session.setupCombatScenario("offensive")).toBe(true);
    expect(session.state.ap).toBe(2);
    expect(session.firearmOf().drawn).toBe(true);
    expect(session.firearmOf().loaded).toBe(6);
    expect(session.firearmOf().reserve).toBe(12);
    expect(session.state.crew.members).toContain("mookie");
    expect(session.firearmOf("mookie").loaded).toBe(6);

    const frame = {
      at: combatTime(session.state),
      zone: "reservoir" as const,
      present: [session.state.playerId, "quanny", "mookie"],
    };
    const started = session.combatStart(
      session.state.playerId,
      {
        requestId: "scen-a-start",
        mode: "offensive",
        attackers: [session.state.playerId, "mookie"],
        defenders: ["quanny"],
      },
      frame,
    );
    expect(started.ok).toBe(true);
    expect(session.state.ap).toBe(1);
    expect(session.activeCombat()?.active).toBe(true);

    // Bystander shot is rejected by engine with zero ammo consumed
    const rejected = session.combatIntent(
      session.state.playerId,
      { kind: "fire", encounterId: started.ok ? started.encounterId! : "", id: "bad-shot" },
      frame,
      { actorId: session.state.playerId, targetId: "mookie", quality: 1 },
    );
    expect(rejected.ok).toBe(false);
    expect(session.firearmOf().loaded).toBe(6);

    // Silent expiry via advance() fires "combat-end"
    session.advance(30_500);
    expect(session.activeCombat()).toBeNull();
    expect(reasons).toContain("combat-end");

    // Scenario B: Defensive (0 AP, holstered)
    expect(session.setupCombatScenario("defensive")).toBe(true);
    expect(session.state.ap).toBe(0);
    expect(session.firearmOf().equipped).toBe("law-19");
    expect(session.firearmOf().drawn).toBe(false);
    expect(session.firearmOf("quanny").drawn).toBe(true);
    expect(session.firearmOf("quanny").loaded).toBe(6);

    const defFrame = {
      at: combatTime(session.state),
      zone: "reservoir" as const,
      present: [session.state.playerId, "quanny"],
      ambush: { attackerId: "quanny", defenderId: session.state.playerId },
    };
    const ambushed = session.combatStart(
      session.state.playerId,
      {
        requestId: "scen-b-start",
        mode: "defensive",
        attackers: ["quanny"],
        defenders: [session.state.playerId],
      },
      defFrame,
    );
    expect(ambushed.ok).toBe(true);
    expect(session.state.ap).toBe(0);

    // Scenario B: Unarmed variant
    expect(session.setupCombatScenario("defensive", { unarmed: true })).toBe(true);
    expect(session.firearmOf().equipped).toBeNull();
    expect(session.state.ap).toBe(0);
  });

  it("interprets defensive win cleanly when lone attacker is incapacitated while defender survives", () => {
    const view = buildOutcomeView(
      {
        id: "enc-1",
        requestId: "req-1",
        mode: "defensive",
        zone: "reservoir",
        attackers: ["quanny"],
        defenders: ["player"],
        startedAt: 1000,
        durationMs: 12000,
        actions: [],
        outcome: { reason: "unavailable", achieved: false, at: 5000, eventId: "ev-close" },
      },
      "player",
      "active",
      (id) => (id === "quanny" ? "Quanny" : "You"),
      (id) => (id === "quanny" ? "hospitalized" : "active"),
      null,
      true,
    );
    expect(view.title).toBe("Ambush Repelled");
    expect(view.severity).toBe("good");
  });
});
