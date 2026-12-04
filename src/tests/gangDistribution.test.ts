import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { advanceActiveTime, advanceDay, advanceWorldTime, worldTime } from "../core/TimeSystem";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { withSimulationSnapshot } from "../persistence/SimulationSnapshot";
import {
  ACTIVE_DT,
  discoverHangoutAnchors,
  extractSimSnapshot,
  isPointWalkable,
  LivingBlockSim,
  NPC_COLLISION_RADIUS,
  OFFVIEW_DT,
  reconcileSimFromCampaign,
} from "../sim";
import { RESERVOIR_NAV_MAP } from "../strip/navMap";
import { queryGangWorld } from "../systems/gang";

describe("Reservoir World Simulation — Distributed Gang Presence & GroupSession Lifecycle", () => {
  it("1. distributes Blocc Boys across multiple simultaneous hangouts across days and seeds without converging at Lil Jay's", () => {
    const seeds = [101, 2026, 90210];
    const sampleMinutes = [
      10 * 60 + 30, // 10:30 morning hangout
      15 * 60, // 15:00 afternoon hangout
      19 * 60 + 30, // 19:30 evening hangout
    ];

    const distributionSignatures = new Set<string>();

    for (const seed of seeds) {
      let state = newGame("Observer", "reservoir", seed, { openCity: true });
      const sim = new LivingBlockSim({
        gangWorld: queryGangWorld(state),
        setMemberIds: state.crew.members,
        seed,
      });

      let multiSessionSamples = 0;
      let totalSamples = 0;

      for (let dayIdx = 0; dayIdx < 2; dayIdx++) {
        if (dayIdx > 0) {
          state = advanceDay(state);
          sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
        }

        for (const targetMinute of sampleMinutes) {
          const curMin = worldTime(state).minuteOfDay;
          const delta = targetMinute - curMin;
          if (delta > 0) {
            state = advanceWorldTime(state, delta);
            sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
          }
          // Step a few ticks so arrivals and session states settle cleanly.
          for (let i = 0; i < 60; i++) sim.stepFixed(ACTIVE_DT);

          totalSamples++;
          const sessions = sim.getGroupSessions();
          const activeAnchorCount = new Set(sessions.map((s) => s.anchorNodeId)).size;
          if (activeAnchorCount >= 2) multiSessionSamples++;

          // Every session must respect its maxSize capacity (no full-faction collapse).
          for (const s of sessions) {
            expect(
              s.participants.length,
              `seed=${seed} day=${state.day} min=${targetMinute} session=${s.id} at ${s.destinationLabel}`,
            ).toBeLessThanOrEqual(s.maxSize);
            // Every participant must be a canonical individual (no anonymous fillers).
            for (const p of s.participants) {
              const npc = sim.getNpc(p.npcId);
              expect(npc?.isCanonical).toBe(true);
            }
          }

          // Lil Jay's stoop must NEVER swallow the Blocc Boys faction.
          const blocksAtLilJays = sim
            .getNpcs()
            .filter(
              (n) =>
                n.affiliation === "blocks" &&
                (n.goal.targetNodeId === "spot:res-lil-jays-stoop" ||
                  n.goal.destinationId === "reservoir.lil-jays"),
            );
          expect(
            blocksAtLilJays.length,
            `seed=${seed} day=${state.day} min=${targetMinute}: too many Blocc Boys at Lil Jay's (${blocksAtLilJays.map((n) => n.id).join(", ")})`,
          ).toBeLessThanOrEqual(6);

          // Check Blocc Boys target spread across multiple distinct nodes.
          const blocksNpcs = sim.getNpcs().filter((n) => n.affiliation === "blocks");
          const distinctTargets = new Set(blocksNpcs.map((n) => n.goal.targetNodeId));
          expect(distinctTargets.size).toBeGreaterThanOrEqual(3);

          // Record anchor counts signature to verify organic variation across seeds/days.
          const sig = sessions
            .map((s) => `${s.anchorNodeId}:${s.participants.length}`)
            .sort()
            .join("|");
          if (sig) distributionSignatures.add(sig);

          // Every NPC remains on valid walkable ground.
          for (const npc of sim.getNpcs()) {
            expect(
              isPointWalkable(npc.x, npc.z, sim.navMap, NPC_COLLISION_RADIUS - 0.05),
              `seed=${seed} day=${state.day} min=${targetMinute} npc=${npc.id} pos=(${npc.x.toFixed(2)},${npc.z.toFixed(2)}) node=${npc.currentNodeId} target=${npc.goal.targetNodeId} dest=${npc.goal.destinationId}`,
            ).toBe(true);
          }
        }
      }

      // Multiple independent gatherings must coexist in the vast majority of daytime/evening samples.
      expect(multiSessionSamples).toBeGreaterThanOrEqual(totalSamples - 1);
    }

    // Different seeds/days produce varied organic distributions, not one rigid pattern.
    expect(distributionSignatures.size).toBeGreaterThanOrEqual(3);
  });

  it("2. exercises GroupSession lifecycle: formation, arrival, independent departure, reassignment, and dissolution", () => {
    let state = newGame("Lifecycle", "reservoir", 4040, { openCity: true });
    // Advance to 10:30 when Blocc Boys are in their morning hangout window.
    state = advanceWorldTime(state, 4 * 60 + 30);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 4040,
    });

    // Advance active time in 1-minute increments over 2.5 hours so NPCs arrive, stay, depart independently, and reassign.
    let sawFormingOrActive = false;
    let sawIndependentDepart = false;
    let sawDissolved = false;
    const initialAssignments = new Map<string, string>();

    for (const s of sim.getGroupSessions()) {
      for (const p of s.participants) {
        initialAssignments.set(p.npcId, s.anchorNodeId);
      }
    }

    for (let step = 0; step < 150; step++) {
      state = advanceActiveTime(state, 25_000); // ~1 game min per step during daylight
      sim.updateWithClock(1.0, worldTime(state));

      const sessions = sim.getGroupSessions();
      if (sessions.some((s) => s.state === "active")) sawFormingOrActive = true;

      const log = sim.getInspectorSnapshot().recentDecisions;
      if (log.some((e) => e.event === "group_session_depart" || e.event === "group_session_split")) {
        sawIndependentDepart = true;
      }
      if (log.some((e) => e.event === "group_session_dissolved")) {
        sawDissolved = true;
      }
    }

    expect(sawFormingOrActive).toBe(true);
    expect(sawIndependentDepart).toBe(true);

    // At least some members moved independently to different destinations or resumed personal routines.
    let movedToNewTarget = 0;
    for (const [npcId, initialAnchor] of initialAssignments.entries()) {
      const npc = sim.getNpc(npcId);
      if (npc && npc.goal.targetNodeId !== initialAnchor) {
        movedToNewTarget++;
      }
    }
    expect(movedToNewTarget).toBeGreaterThanOrEqual(3);

    // Advance late into the night (23:30) -> hangout sessions dissolve as members return to bandos.
    const curMin = worldTime(state).minuteOfDay;
    const toNight = 23 * 60 + 30 - curMin;
    if (toNight > 0) {
      state = advanceWorldTime(state, toNight);
      sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
    }
    for (let i = 0; i < 60; i++) sim.stepFixed(ACTIVE_DT);

    const nightSessions = sim.getGroupSessions();
    expect(nightSessions.length).toBe(0);
    if (!sawDissolved) {
      expect(
        sim.getInspectorSnapshot().recentDecisions.some((e) => e.event === "group_session_dissolved"),
      ).toBe(true);
    }
  });

  it("3. prevents destination oscillation and repeated path recalculation while committed to a session", () => {
    let state = newGame("Stable", "reservoir", 7070, { openCity: true });
    state = advanceWorldTime(state, 5 * 60); // 11:00
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 7070,
    });

    // Let NPCs walk for 5 seconds, then track schedule/hangout target changes over 15 seconds (300 active ticks).
    for (let i = 0; i < 100; i++) sim.stepFixed(ACTIVE_DT);

    const lastScheduleTarget = new Map<string, string>();
    for (const npc of sim.getNpcs()) {
      if (npc.goal.priority <= 20) lastScheduleTarget.set(npc.id, npc.goal.targetNodeId);
    }
    const targetChanges = new Map<string, number>();

    for (let i = 0; i < 300; i++) {
      sim.stepFixed(ACTIVE_DT);
      for (const npc of sim.getNpcs()) {
        if (npc.goal.priority > 20) continue; // ignore transient yield_wait / social_chat interrupts
        const prev = lastScheduleTarget.get(npc.id);
        if (prev && npc.goal.targetNodeId !== prev) {
          targetChanges.set(npc.id, (targetChanges.get(npc.id) ?? 0) + 1);
          lastScheduleTarget.set(npc.id, npc.goal.targetNodeId);
        } else if (!prev) {
          lastScheduleTarget.set(npc.id, npc.goal.targetNodeId);
        }
      }
    }

    // No NPC should oscillate hangout destinations while committed to a valid session.
    for (const [npcId, changes] of targetChanges.entries()) {
      expect(changes, `${npcId} oscillated schedule/hangout targets ${changes} times in 15s`).toBeLessThanOrEqual(1);
    }
  });

  it("4. automatically discovers new Claude-registered gathering anchors from NavMap", () => {
    const augmentedNavMap = {
      ...RESERVOIR_NAV_MAP,
      nodes: [
        ...RESERVOIR_NAV_MAP.nodes,
        {
          id: "spot:res-bando-yard-03",
          kind: "spot" as const,
          x: -28.0,
          z: 0.5,
          street: "Lil Bit Lane",
          locationId: "reservoir.homes",
          radius: 2.8,
        },
        {
          id: "spot:res-blocc-corner",
          kind: "spot" as const,
          x: -10.0,
          z: 47.1,
          street: "Blocc Boy Blvd",
          locationId: null,
          radius: 2.5,
        },
      ],
    };

    const anchors = discoverHangoutAnchors(augmentedNavMap);
    const ids = anchors.map((a) => a.nodeId);
    expect(ids).toContain("spot:res-bando-yard-03");
    expect(ids).toContain("spot:res-blocc-corner");
    // Individual NPC spots (quanny, mr-lewis) must NOT be treated as generic gathering spots.
    expect(ids).not.toContain("spot:quanny");
    expect(ids).not.toContain("spot:mr-lewis");
  });

  it("5. preserves GroupSessions across save/load and off-screen 1 Hz simulation without resetting", () => {
    let state = newGame("Persist", "reservoir", 8080, { openCity: true });
    state = advanceWorldTime(state, 4 * 60 + 30); // 10:30
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 8080,
    });
    for (let i = 0; i < 60; i++) sim.stepFixed(ACTIVE_DT);

    const beforeSessions = sim.getGroupSessions();
    expect(beforeSessions.length).toBeGreaterThanOrEqual(2);

    // Save & reload through Codex's SaveSystem + SimulationSnapshot contract.
    const saved = withSimulationSnapshot(state, extractSimSnapshot(sim));
    expect(saved.sim).toBeDefined();
    const roundTripped = deserialize(serialize(saved));
    const restored = reconcileSimFromCampaign(roundTripped, { seed: 8080 });
    expect(restored.restoredFromSnapshot).toBe(true);
    expect(restored.sim.getGroupSessions()).toEqual(beforeSessions);

    // Switch off-screen (1 Hz), run 30s, return to view -> sessions persist without arbitrary reset.
    restored.sim.setCameraInArea(false);
    for (let i = 0; i < 30; i++) restored.sim.stepFixed(OFFVIEW_DT);
    const offscreenSessions = restored.sim.getGroupSessions().map((s) => s.id);
    restored.sim.setCameraInArea(true);
    expect(restored.sim.getGroupSessions().map((s) => s.id)).toEqual(offscreenSessions);
  });

  it("6. preserves player conversation interrupts, civilian schedules, and mobile step performance", () => {
    let state = newGame("MobilePerf", "reservoir", 9090, { openCity: true });
    state = advanceWorldTime(state, 5 * 60); // 11:00
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 9090,
    });

    // Mr. Lewis is working at Lil Jay's Market (civilian schedule intact).
    expect(sim.getNpc("mr-lewis")?.goal.activity).toBe("work_shift");
    expect(sim.getNpc("mr-lewis")?.goal.destinationId).toBe("reservoir.lil-jays");

    // Interrupt a Blocc Boy in a GroupSession with a player conversation, then end it -> clean resume.
    const tyTy = sim.getNpc("ty-ty")!;
    const prevSessionId = tyTy.groupSessionId;
    expect(sim.beginPlayerConversation("ty-ty", { x: tyTy.x + 1, z: tyTy.z })).toBe(true);
    expect(tyTy.goal.activity).toBe("player_talk");
    sim.endPlayerConversation("ty-ty");
    expect(tyTy.goal.activity).not.toBe("player_talk");
    if (prevSessionId) {
      expect(tyTy.groupSessionId).toBe(prevSessionId);
    }

    // Measure 200 active ticks (10s at 20 Hz) for mobile performance budget.
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) sim.stepFixed(ACTIVE_DT);
    const avgMs = (performance.now() - t0) / 200;
    expect(avgMs).toBeLessThan(2.0);
  });
});
