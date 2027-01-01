import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { advanceActiveTime, worldTime } from "../core/TimeSystem";
import { withSimulationSnapshot } from "../persistence/SimulationSnapshot";
import { AvatarAdapter } from "../render/AvatarAdapter";
import {
  extractSimSnapshot,
  LivingBlockSim,
  reconcileSimFromCampaign,
  StreetCrowdSim,
  touchesStreetObstacle,
  type SituationOutcome,
  type SituationRecord,
} from "../sim";
import { WALLS } from "../strip/cityMap";
import { PASSERSBY_NAV_MAP, RESERVOIR_NAV_MAP } from "../strip/navMap";

function watchHood(
  player: { x: number; z: number },
  hourOfDay: number,
  seed: number,
  durationSec = 160,
  hz = 15,
  stopAfterResolvedSec = 0,
) {
  const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed });
  const seen = () => true;
  const ctx = { player, seen, targetCount: 45, hourOfDay, day: 1, minuteOfDay: hourOfDay * 60, danger: null };
  crowd.step(0, ctx);

  let sawBrewing = false;
  let sawEscalating = false;
  let sawClimax = false;
  let sawPeacemakerOrBacker = false;
  let sawWatcher = false;
  let sawBackoff = false;
  let sawFists = false;
  let wallHits = 0;
  let furnitureHits = 0;
  let snapJumps = 0;
  const prevPos = new Map<string, { x: number; z: number }>();

  const dt = 1 / hz;
  const maxStepJump = 4.5 * dt + 0.25;
  const steps = Math.round(durationSec / dt);
  let resolvedAgeSec = -1;
  for (let i = 0; i < steps; i++) {
    const people = crowd.step(dt, ctx);
    const active = crowd.getActiveSituation();
    if (active) {
      if (active.phase === "brewing") sawBrewing = true;
      if (active.phase === "escalating") sawEscalating = true;
      if (active.phase === "climax") sawClimax = true;
      if (active.peacemakerIds.length > 0 || active.backerIds.length > 0) {
        sawPeacemakerOrBacker = true;
      }
    }
    for (let j = 0; j < people.length; j++) {
      const p = people[j]!;
      const prev = prevPos.get(p.id);
      if (prev && Math.hypot(p.x - prev.x, p.z - prev.z) > maxStepJump) snapJumps++;
      prevPos.set(p.id, { x: p.x, z: p.z });
      if (i % 4 === 0) {
        if (p.act?.kind === "watch") sawWatcher = true;
        if (p.act?.kind === "backoff") sawBackoff = true;
        if (p.act?.kind === "fists") sawFists = true;
        if (WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1)) wallHits++;
        if (touchesStreetObstacle(p.x, p.z, 0.22)) furnitureHits++;
      }
    }
    if (stopAfterResolvedSec > 0 && crowd.getSituationRecords().length > 0 && !active) {
      if (resolvedAgeSec < 0) resolvedAgeSec = 0;
      else resolvedAgeSec += dt;
      if (resolvedAgeSec >= stopAfterResolvedSec) break;
    }
  }

  return {
    crowd,
    records: crowd.getSituationRecords(),
    sawBrewing,
    sawEscalating,
    sawClimax,
    sawPeacemakerOrBacker,
    sawWatcher,
    sawBackoff,
    sawFists,
    wallHits,
    furnitureHits,
    snapJumps,
  };
}

describe("G6 Stage 5 PR 1 — A situation starts, and the block answers", () => {
  it("starts, builds, turns, and ends real situations on every one of the five hoods with zero wall/furniture hits", () => {
    const hoods = [
      { name: "The Reservoir (Lil Bit Lane)", pos: { x: -10, z: 8 }, hour: 19 },
      { name: "Southside (Back Street Blvd)", pos: { x: 87.7, z: 257 }, hour: 19 },
      { name: "Rio Gabriel (Cerveza Blvd)", pos: { x: 246.2, z: 2 }, hour: 17 },
      { name: "The Nawf (Mason St Frontline)", pos: { x: 79.1, z: -219.1 }, hour: 19 },
      { name: "Downtown (Civic Plaza)", pos: { x: 100, z: 20.6 }, hour: 14 },
    ] as const;

    for (const h of hoods) {
      const res = watchHood(h.pos, h.hour, 50501, 150, 12, 8);
      expect(res.records.length, `${h.name} should resolve at least one situation`).toBeGreaterThanOrEqual(1);
      expect(res.sawBrewing, `${h.name} should build through brewing`).toBe(true);
      expect(res.sawEscalating, `${h.name} should escalate`).toBe(true);
      expect(res.sawClimax, `${h.name} should turn into a climax`).toBe(true);
      expect(res.wallHits, `${h.name} zero wall hits`).toBe(0);
      expect(res.furnitureHits, `${h.name} zero furniture hits`).toBe(0);
      expect(res.snapJumps, `${h.name} zero snap jumps`).toBe(0);
    }
  });

  it("plays out differently across runs (multiple outcomes) and rallies peacemakers, backers, and onlookers", () => {
    const outcomes = new Set<SituationOutcome>();
    const causes = new Set<string>();
    let sawResponders = false;
    let sawWitnesses = false;
    let sawWatchers = false;

    const runs = [
      { pos: { x: 79.1, z: -219.1 }, hour: 19, seed: 101 },
      { pos: { x: 79.1, z: -219.1 }, hour: 19, seed: 202 },
      { pos: { x: 79.1, z: -219.1 }, hour: 19, seed: 303 },
      { pos: { x: -10, z: 8 }, hour: 19, seed: 404 },
      { pos: { x: 87.7, z: 257 }, hour: 19, seed: 505 },
      { pos: { x: 79.1, z: -219.1 }, hour: 14, seed: 606 },
    ] as const;

    for (const run of runs) {
      const res = watchHood(run.pos, run.hour, run.seed, 115, 12, 4);
      if (res.sawPeacemakerOrBacker) sawResponders = true;
      if (res.sawWatcher) sawWatchers = true;
      for (const r of res.records) {
        if (r.outcome) outcomes.add(r.outcome);
        causes.add(r.cause);
        if (r.witnesses.length > 0) sawWitnesses = true;
      }
    }

    expect(outcomes.size, "multiple distinct outcomes across runs").toBeGreaterThanOrEqual(3);
    expect(causes.size, "real varied causes").toBeGreaterThanOrEqual(2);
    expect(sawResponders, "nearby people should step in or hold someone back").toBe(true);
    expect(sawWatchers, "onlookers should watch").toBe(true);
    expect(sawWitnesses, "ground-truth witnesses should be recorded for detectives").toBe(true);
  });

  it("records ground-truth presence separately from unobstructed LOS witnesses for Astra's detectives", () => {
    const res = watchHood({ x: -10, z: 8 }, 19, 7771, 130, 15);
    expect(res.records.length).toBeGreaterThan(0);
    const rec: SituationRecord = res.records[0]!;
    expect(rec.id).toMatch(/^sit:/);
    expect(rec.participants.length).toBeGreaterThanOrEqual(2);
    expect(rec.presentIds.length).toBeGreaterThanOrEqual(2);
    expect(rec.endedMinute).not.toBeNull();
    expect(rec.outcome).not.toBeNull();
    for (const w of rec.witnesses) {
      expect(w.hadLineOfSight).toBe(true);
      expect(["clear", "partial", "glimpse"]).toContain(w.clarity);
      expect(w.observedSec).toBeGreaterThan(0);
      expect(rec.participants.some((p) => p.id === w.id && (p.role === "instigator" || p.role === "target"))).toBe(false);
    }
  });

  it("never grabs a held or kept person, and handles walk-away & save/reload cleanly with no duplicates or stuck NPCs", () => {
    let state = newGame("Stage5", "reservoir", 42, { openCity: true });
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    sim.setCameraInArea(true);
    const crowd = sim.getStreetCrowd();
    const player = { x: -10, z: 8 };
    const ctx = { player, seen: () => true, targetCount: 40, hourOfDay: 19, danger: null };
    sim.stepStreetCrowd(0, ctx);

    // Hold a passerby for a player encounter; verify situations NEVER pull them in.
    for (let i = 0; i < 30; i++) sim.stepStreetCrowd(1 / 30, ctx);
    const heldCandidate = crowd.getStreetPeople().find((p) => crowd.canHold(p.id))!;
    expect(crowd.hold(heldCandidate.id, { x: heldCandidate.x, z: heldCandidate.z, heading: 0, speed: 0, act: null })).toBe(true);

    let sawActiveMidSituation = false;
    for (let i = 0; i < 30 * 90; i++) {
      state = advanceActiveTime(state, (1 / 30) * 1000);
      sim.updateWithClock(1 / 30, worldTime(state));
      sim.stepStreetCrowd(1 / 30, ctx);
      const active = sim.getActiveSituation();
      if (active) {
        expect(active.instigatorId).not.toBe(heldCandidate.id);
        expect(active.targetId).not.toBe(heldCandidate.id);
        if (active.phase === "escalating" || active.phase === "climax") {
          sawActiveMidSituation = true;
          break;
        }
      }
    }
    expect(sawActiveMidSituation, "should reach mid-situation").toBe(true);
    crowd.letGo(heldCandidate.id);

    // Save mid-situation, reload, and verify zero duplicate records and nobody stuck!
    const savedState = withSimulationSnapshot(state, extractSimSnapshot(sim));
    const reloaded = reconcileSimFromCampaign(savedState, { navMap: RESERVOIR_NAV_MAP });
    expect(reloaded.restoredFromSnapshot).toBe(true);
    expect(reloaded.sim.getActiveSituation()).toBeNull();
    const reloadedIds = reloaded.sim.getSituationRecords().map((r) => r.id);
    expect(new Set(reloadedIds).size).toBe(reloadedIds.length);
    for (let i = 0; i < 60; i++) {
      reloaded.sim.updateWithClock(1 / 20, worldTime(savedState));
    }
    expect(reloaded.sim.getNpcs().every((n) => Number.isFinite(n.x) && Number.isFinite(n.z))).toBe(true);

    // Now walk far away (> 70 m) in the original sim mid-situation: situation resolves cleanly and releases everyone.
    const farPlayer = { x: player.x + 85, z: player.z };
    sim.stepStreetCrowd(1 / 30, { ...ctx, player: farPlayer });
    expect(sim.getActiveSituation()).toBeNull();
    expect(sim.getSituationRecords().length).toBeGreaterThanOrEqual(1);
    const idsAfter = sim.getSituationRecords().map((r) => r.id);
    expect(new Set(idsAfter).size).toBe(idsAfter.length);
  });

  it("makes named NPCs react to a player fistfight (watch, back off, or steer clear) instead of walking through it", () => {
    let state = newGame("NamedFight", "reservoir", 99, { openCity: true });
    state = advanceActiveTime(state, 5 * 60 * 1000); // midday
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    sim.setCameraInArea(true);
    const adapter = new AvatarAdapter();

    // Find an outdoor named NPC on Lil Bit Lane (e.g. Quanny).
    const quanny = sim.getNpc("quanny")!;
    quanny.isIndoors = false;
    const fightPos = { x: quanny.x + 3.0, z: quanny.z };
    const playerFight = { ids: [state.playerId, "street:rival"] as const, x: fightPos.x, z: fightPos.z };

    let sawNamedWatchOrBackoff = false;
    let walkedThroughFight = false;
    for (let i = 0; i < 80; i++) {
      sim.setActiveStreetFight(playerFight, { isPlayerFight: true, isHands: true, ttlSec: 1.0 });
      sim.updateWithClock(1 / 20, worldTime(state));
      const poses = adapter.sync(sim, 1);
      const qp = poses.find((p) => p.id === "quanny");
      if (qp) {
        if (qp.act?.kind === "watch" || qp.act?.kind === "backoff") sawNamedWatchOrBackoff = true;
        if (Math.hypot(qp.x - fightPos.x, qp.z - fightPos.z) < 2.2) walkedThroughFight = true;
      }
    }

    expect(sawNamedWatchOrBackoff, "Quanny should back off / watch a nearby player fistfight").toBe(true);
    expect(walkedThroughFight, "Quanny must not walk straight through the fistfight").toBe(false);
    // After the fight clears, Quanny settles back out of the fight pose cleanly.
    sim.setActiveStreetFight(null);
    for (let i = 0; i < 80; i++) sim.updateWithClock(1 / 20, worldTime(state));
    const afterPose = adapter.sync(sim, 1).find((p) => p.id === "quanny");
    expect(afterPose?.act?.kind).not.toBe("backoff");
  });

  it("lets named NPCs sit on real benches and eat/carry food after errands like everyone else", () => {
    let state = newGame("NamedCityUse", "reservoir", 123, { openCity: true });
    // Advance ~3.5 real minutes from 06:00 AM -> ~14:30 afternoon when Marisol and Pablo are awake & outdoors!
    state = advanceActiveTime(state, 210_000);
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    sim.setCameraInArea(true);
    const adapter = new AvatarAdapter();

    // Place Marisol right beside the Rio Plaza bench (218.4, 24) on her afternoon post_up slot.
    const marisol = sim.getNpc("contact-angels");
    expect(marisol).toBeDefined();
    if (marisol) {
      marisol.isIndoors = false;
      marisol.x = marisol.prevX = 218.4;
      marisol.z = marisol.prevZ = 23.1; // right beside rio-plaza bench front (218.4, 23.15)
      marisol.path = [];
      marisol.pathIndex = 0;
      marisol.goal = {
        ...marisol.goal,
        slotId: "marisol-pm",
        activity: "post_up",
        priority: 20,
      };
    }

    // Also test Pablo emerging from La Esquina Taqueria -> eats food!
    const pablo = sim.getNpc("pablo");
    if (pablo) {
      pablo.isIndoors = true;
      pablo.indoorNodeId = "door:rio.taqueria";
      pablo.goal = {
        ...pablo.goal,
        activity: "shop_errand",
        targetNodeId: "door:rio.taqueria",
        priority: 20,
      };
      pablo.path = ["door:rio.taqueria", pablo.homeNodeId];
      pablo.pathIndex = 1;
    }

    let sawNamedSit = false;
    let sawNamedEat = false;
    for (let i = 0; i < 1200; i++) {
      sim.updateWithClock(1 / 20, worldTime(state));
      const poses = adapter.sync(sim, 1);
      for (const p of poses) {
        if (p.doing === "sit" && p.act?.seat) sawNamedSit = true;
        if (p.doing === "eat") sawNamedEat = true;
      }
      if (sawNamedSit && sawNamedEat) break;
    }

    expect(sawNamedSit, "named NPC near a free bench should sit on it").toBe(true);
    expect(sawNamedEat, "named NPC leaving a taqueria/food errand should eat").toBe(true);
  });
});
