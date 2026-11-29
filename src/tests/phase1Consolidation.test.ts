import { describe, expect, it } from "vitest";
import { queryStreetConversation } from "../city/StreetInteractions";
import { newGame } from "../core/Simulation";
import {
  advanceActiveTime,
  advanceDay,
  advanceWorldTime,
  worldTime,
} from "../core/TimeSystem";
import { deserialize, serialize } from "../persistence/SaveSystem";
import {
  campaignSimulationSnapshot,
  withSimulationSnapshot,
} from "../persistence/SimulationSnapshot";
import { AvatarAdapter } from "../render/AvatarAdapter";
import {
  ACTIVE_DT,
  extractSimSnapshot,
  hydratePopulationFromGangWorld,
  LivingBlockSim,
  reconcileSimFromCampaign,
} from "../sim";
import { RESERVOIR_NAV_MAP } from "../strip/navMap";
import { queryGangWorld } from "../systems/gang";
import { arrest } from "../systems/Incarceration";
import { change as changeRelationship } from "../systems/Relationships";

describe("Phase 1 — Unified NPC & World Simulation Consolidation", () => {
  it("1. uses one authoritative campaign clock (World Clock V3) and preserves standalone preview clock", () => {
    let state = newGame("Tester", "reservoir", 101);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 101,
    });

    expect(sim.getClockMode()).toBe("campaign");
    const startTime = worldTime(state);
    expect(sim.getClock().engineDay).toBe(startTime.day);
    expect(sim.getClock().minuteOfDay).toBeCloseTo(startTime.minuteOfDay, 6);

    // Stepping physical movement in campaign mode MUST NOT advance minuteOfDay independently.
    for (let i = 0; i < 40; i++) {
      sim.stepFixed(ACTIVE_DT);
    }
    expect(sim.getClock().minuteOfDay).toBeCloseTo(startTime.minuteOfDay, 6);
    expect(sim.getClock().dayWrapPending).toBe(false);

    // Campaign speed multipliers are ignored in campaign mode.
    sim.setSpeedMultiplier(60);
    expect(sim.getSpeedMultiplier()).toBe(1);

    // Advancing campaign active time drives the sim clock via updateWithClock.
    state = advanceActiveTime(state, 30_000);
    const nextTime = worldTime(state);
    sim.updateWithClock(0.05, nextTime);
    expect(sim.getClock().engineDay).toBe(nextTime.day);
    expect(sim.getClock().minuteOfDay).toBeCloseTo(nextTime.minuteOfDay, 6);

    // Standalone preview mode retains its own independent clock & speed controls.
    const standalone = new LivingBlockSim({
      clockMode: "standalone",
      startMinuteOfDay: 480,
      simMinutesPerSecond: 2,
    });
    standalone.setSpeedMultiplier(10);
    expect(standalone.getSpeedMultiplier()).toBe(10);
    standalone.stepFixed(ACTIVE_DT);
    expect(standalone.getClock().minuteOfDay).toBeGreaterThan(480);
  });

  it("2. deterministically hydrates canonical Reservoir population from queryGangWorld with zero duplicates and distinct gang/group/Set boundaries", () => {
    const state = newGame("Tester", "reservoir", 202);
    // Add a canonical Reservoir character to the player's independent Set (distinct from gang/group).
    state.crew.members = ["flacco", "resident-reservoir"];
    const world = queryGangWorld(state);

    const a = hydratePopulationFromGangWorld(world, RESERVOIR_NAV_MAP, {
      setMemberIds: state.crew.members,
    });
    const b = hydratePopulationFromGangWorld(world, RESERVOIR_NAV_MAP, {
      setMemberIds: state.crew.members,
    });
    expect(a).toEqual(b);

    // Exact canonical IDs, zero duplicates, zero anonymous test fixtures, no player.
    const ids = a.profiles.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(state.playerId);
    expect(ids.some((id) => id.startsWith("sim-resident-"))).toBe(false);

    // All canonical Reservoir residents + Quanny + Mr. Lewis + Splash Gang + Blocc Boys + civilians present.
    for (const requiredId of [
      "quanny",
      "mr-lewis",
      "resident-reservoir",
      "baby-reek",
      "tay-savage",
      "lil-deuce",
      "k3",
      "ty-ty",
      "mookie",
      "big-riq",
      "miss-denise",
      "unc-ray",
      "ms-tonya",
      "nell-price",
      "mr-harris",
      "reggie-auto",
      "keisha-reservoir",
      "miss-pat",
      "shay-reservoir",
    ]) {
      expect(ids).toContain(requiredId);
    }

    // Gang affiliation vs internal social group (Splash Gang) vs independent Personal Set.
    const quanny = a.profiles.find((p) => p.id === "quanny")!;
    const babyReek = a.profiles.find((p) => p.id === "baby-reek")!;
    const tyTy = a.profiles.find((p) => p.id === "ty-ty")!;
    const drew = a.profiles.find((p) => p.id === "resident-reservoir")!;

    expect(quanny.affiliation).toBe("blocks");
    expect(quanny.internalSocialGroup).toBe("splash-gang");
    expect(quanny.inPlayerSet).toBe(false);

    expect(babyReek.affiliation).toBe("blocks");
    expect(babyReek.internalSocialGroup).toBe("splash-gang");
    expect(babyReek.inPlayerSet).toBe(false);

    expect(tyTy.affiliation).toBe("blocks");
    expect(tyTy.internalSocialGroup).toBeNull();
    expect(tyTy.inPlayerSet).toBe(false);

    expect(drew.affiliation).toBeNull();
    expect(drew.internalSocialGroup).toBeNull();
    expect(drew.inPlayerSet).toBe(true);

    // Does not invent explicit household ownership for unmapped characters.
    expect(quanny.hasExplicitHousehold).toBe(true); // res-home-03 in cityMap HOUSEHOLDS
    expect(a.profiles.find((p) => p.id === "mr-lewis")!.hasExplicitHousehold).toBe(true); // res-home-04
    expect(a.profiles.find((p) => p.id === "miss-denise")!.hasExplicitHousehold).toBe(false);

    // Independent of 3D model availability: AvatarAdapter marks unmodeled canonical NPCs as temporary visuals.
    const sim = new LivingBlockSim({ gangWorld: world, setMemberIds: state.crew.members, seed: 202 });
    const adapter = new AvatarAdapter();
    const poses = adapter.sync(sim, 0);
    const quannyPose = poses.find((p) => p.id === "quanny")!;
    const lewisPose = poses.find((p) => p.id === "mr-lewis")!;
    const tyTyPose = poses.find((p) => p.id === "ty-ty")!;

    expect(quannyPose.isTemporaryVisual).toBe(false);
    expect(lewisPose.isTemporaryVisual).toBe(false);
    expect(tyTyPose.isTemporaryVisual).toBe(true);
    expect(tyTyPose.temporaryVisualLabel).toContain("Temporary visual");
  });

  it("3. synchronizes all 6 availability statuses, suspends unavailable NPCs from public presence, and preserves identities", () => {
    const state = newGame("Tester", "reservoir", 303);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      seed: 303,
    });
    const adapter = new AvatarAdapter();

    // Baseline: all public-eligible Reservoir characters are active.
    expect(sim.getNpc("quanny")).toBeDefined();
    expect(sim.getNpc("ty-ty")).toBeDefined();
    expect(sim.getNpc("mookie")).toBeDefined();
    expect(sim.getNpc("dooda")).toBeDefined();
    expect(sim.getNpc("bam")).toBeDefined();

    // Apply all distinct non-active statuses in authoritative GameState:
    // - ty-ty: temporarily-unavailable (still physically present!)
    state.characters["ty-ty"].availableDay = state.day + 2;
    // - mookie: laying-low (suspended from public routines)
    state.characters.mookie.status = "laying-low";
    state.characters.mookie.availableDay = state.day + 3;
    // - dooda: hospitalized (suspended)
    state.characters.dooda.status = "laying-low";
    state.characters.dooda.availableDay = state.day + 4;
    state.characters.dooda.hospitalizationEventId = "ev-hospital-test";
    // - bam: incarcerated (suspended)
    arrest(state, "bam", "Test arrest", 2);
    // - quanny: dead (suspended, identity preserved)
    state.characters.quanny.status = "dead";

    sim.syncCampaignState(queryGangWorld(state));

    // Verify status records preserve ALL identities and exact world statuses.
    expect(sim.getStatusRecord("ty-ty")?.worldStatus).toBe("temporarily-unavailable");
    expect(sim.getStatusRecord("mookie")?.worldStatus).toBe("laying-low");
    expect(sim.getStatusRecord("dooda")?.worldStatus).toBe("hospitalized");
    expect(sim.getStatusRecord("bam")?.worldStatus).toBe("incarcerated");
    expect(sim.getStatusRecord("quanny")?.worldStatus).toBe("dead");

    // Temporarily unavailable remains physically present; laying-low/hospitalized/incarcerated/dead are suspended.
    expect(sim.getNpc("ty-ty")).toBeDefined();
    expect(sim.getNpc("mookie")).toBeUndefined();
    expect(sim.getNpc("dooda")).toBeUndefined();
    expect(sim.getNpc("bam")).toBeUndefined();
    expect(sim.getNpc("quanny")).toBeUndefined();

    // Excluded from peopleHere / peopleNear & AvatarAdapter poses.
    const nearAll = sim.peopleNear(0, 0, 500).map((p) => p.characterId);
    expect(nearAll).toContain("ty-ty");
    expect(nearAll).not.toContain("mookie");
    expect(nearAll).not.toContain("dooda");
    expect(nearAll).not.toContain("bam");
    expect(nearAll).not.toContain("quanny");

    const poses = adapter.sync(sim, 0);
    expect(poses.map((p) => p.id)).not.toContain("bam");
    expect(poses.find((p) => p.id === "ty-ty")?.worldStatus).toBe("temporarily-unavailable");

    // Release bam back to active -> re-admitted cleanly with zero duplicates.
    state.characters.bam.status = "active";
    state.characters.bam.availableDay = state.day;
    sim.syncCampaignState(queryGangWorld(state));
    expect(sim.getNpc("bam")).toBeDefined();
    expect(sim.getNpcs().filter((n) => n.id === "bam")).toHaveLength(1);
  });

  it("4. connects read-only relationship adapter to authoritative engine relationships without settling changes", () => {
    const state = newGame("Tester", "reservoir", 404);
    changeRelationship(state.characters["mr-lewis"], "resident-reservoir", {
      trust: 40,
      respect: 30,
      affection: 20,
    });
    const relSnapshotBefore = structuredClone(state.characters["mr-lewis"].relationships);

    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      seed: 404,
    });

    const affinity = sim.relationships.getAffinity("mr-lewis", "resident-reservoir");
    expect(affinity).toBeGreaterThan(20);

    // Run 600 active ticks (30 sim seconds) in campaign mode -> zero relationship settlement or deltas.
    for (let i = 0; i < 600; i++) {
      sim.stepFixed(ACTIVE_DT);
    }
    expect(sim.relationships.drainProposedDeltas()).toHaveLength(0);
    expect(state.characters["mr-lewis"].relationships).toEqual(relSnapshotBefore);

    // Updating authoritative GameState relationships updates sim cache on sync.
    changeRelationship(state.characters["mr-lewis"], "resident-reservoir", { grievance: 90 });
    sim.syncCampaignState(queryGangWorld(state));
    expect(sim.relationships.getAffinity("mr-lewis", "resident-reservoir")).toBeLessThan(affinity);
  });

  it("5. supports mid-walk player conversation interruption, facing, authoritative street query, and clean routine resumption", () => {
    const state = newGame("Tester", "reservoir", 505);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      seed: 505,
    });

    // Advance to 08:05 so Drew (`resident-reservoir`) is walking toward Lil Jay's Market.
    const walkingState = advanceWorldTime(state, 125); // 06:00 + 2h05m = 08:05
    sim.syncCampaignState(queryGangWorld(walkingState));
    for (let i = 0; i < 40; i++) sim.stepFixed(ACTIVE_DT);

    const drew = sim.getNpc("resident-reservoir")!;
    const prevSlotId = drew.goal.slotId;
    const playerPos = { x: drew.x + 1.2, z: drew.z + 0.4 };

    // Interrupt mid-walk for player conversation.
    expect(sim.beginPlayerConversation("resident-reservoir", playerPos)).toBe(true);
    expect(drew.goal.activity).toBe("player_talk");
    expect(drew.locomotion).toBe("interact");
    expect(drew.speed).toBe(0);
    expect(drew.interruptedGoal?.slotId).toBe(prevSlotId);

    // Verify NPC stays paused & facing player across ticks.
    const pausedX = drew.x;
    const pausedZ = drew.z;
    for (let i = 0; i < 20; i++) sim.stepFixed(ACTIVE_DT);
    expect(drew.x).toBeCloseTo(pausedX, 5);
    expect(drew.z).toBeCloseTo(pausedZ, 5);

    // Verify Codex's queryStreetConversation accepts Gemini's peopleNear presence.
    const nearbyIds = sim
      .peopleNear(playerPos.x, playerPos.z, 2.5)
      .filter((p) => p.isCanonical)
      .map((p) => p.characterId);
    expect(nearbyIds).toContain("resident-reservoir");

    const convView = queryStreetConversation(
      walkingState,
      {
        time: worldTime(walkingState),
        zone: "reservoir",
        playerPresent: true,
        nearbyCharacterIds: nearbyIds,
      },
      "resident-reservoir",
    );
    expect(convView.present).toBe(true);
    expect(convView.target?.id).toBe("resident-reservoir");

    // End conversation with authoritative outcome -> resumes interrupted routine cleanly.
    sim.endPlayerConversation("resident-reservoir", {
      npcId: "resident-reservoir",
      ended: true,
      relationshipChanged: true,
      summary: "Checked in with Drew on Lil Bit Lane",
    });
    expect(drew.goal.activity).not.toBe("player_talk");
    expect(drew.interruptedGoal).toBeNull();
    expect(drew.goal.slotId).toBe(prevSlotId);
  });

  it("6. round-trips snapshots through PR #87 persistence contract, reconciles subsets, and falls back deterministically without mutating GameState", () => {
    const state = newGame("Tester", "reservoir", 606);
    const originalWallet = structuredClone(state.characters[state.playerId].wallet);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 606,
    });
    for (let i = 0; i < 60; i++) sim.stepFixed(ACTIVE_DT);

    // Capture against exact campaign time & serialize through SaveSystem.
    const snap = extractSimSnapshot(sim);
    const savedState = withSimulationSnapshot(state, snap);
    expect(savedState.sim).toBeDefined();
    expect(campaignSimulationSnapshot(savedState)).toBeDefined();

    const reloaded = deserialize(serialize(savedState));
    const restored = reconcileSimFromCampaign(reloaded, { seed: 606 });
    expect(restored.restoredFromSnapshot).toBe(true);
    expect(restored.reconciled).toBe(true);
    expect(restored.sim.getNpc("quanny")?.x).toBeCloseTo(sim.getNpc("quanny")!.x, 5);
    expect(restored.sim.getClockMode()).toBe("campaign");

    // Subset snapshot reconciliation: an older snapshot containing only 3 canonical NPCs restores
    // their positions AND fills in the rest of the canonical Reservoir roster cleanly.
    const subsetSnap = {
      ...snap,
      npcs: snap.npcs.filter((n) => ["quanny", "mr-lewis", "resident-reservoir"].includes(n.id)),
    };
    const subsetState = withSimulationSnapshot(state, subsetSnap);
    const subsetRestored = reconcileSimFromCampaign(subsetState, { seed: 606 });
    expect(subsetRestored.restoredFromSnapshot).toBe(true);
    expect(subsetRestored.sim.getNpcs().length).toBe(sim.getNpcs().length);
    expect(subsetRestored.sim.getNpc("quanny")?.x).toBeCloseTo(sim.getNpc("quanny")!.x, 5);

    // Missing or rejected snapshot falls back deterministically and never mutates GameState.
    const missing = reconcileSimFromCampaign({ ...state, sim: undefined }, { seed: 606 });
    const missingRepeat = reconcileSimFromCampaign({ ...state, sim: undefined }, { seed: 606 });
    expect(missing.restoredFromSnapshot).toBe(false);
    expect(missing.droppedReason).toBe("missing_snapshot");
    expect(missing.sim.serialize()).toEqual(missingRepeat.sim.serialize());
    expect(state.characters[state.playerId].wallet).toEqual(originalWallet);
  });

  it("7. consumes structured world events with deduplication and never invents locations for regional events", () => {
    const state = newGame("Tester", "reservoir", 707);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      seed: 707,
    });

    // Inject a located violence event + chained causal injury event + zone-only regional event.
    state.events.push(
      {
        id: "ev-loc-1",
        day: state.day,
        category: "risk",
        title: "Fight outside Lil Jay's",
        text: "A clash broke out outside Lil Jay's Market.",
        actors: ["quanny"],
        observedBy: ["quanny"],
        world: {
          kind: "violence",
          zone: "reservoir",
          locationId: "reservoir.lil-jays",
          subjectId: "quanny",
        },
      },
      {
        id: "ev-loc-1-injury",
        day: state.day,
        category: "risk",
        title: "Injury from fight",
        text: "Follow-up injury event.",
        actors: ["quanny"],
        observedBy: ["quanny"],
        world: {
          kind: "disturbance",
          zone: "reservoir",
          locationId: "reservoir.lil-jays",
          sourceEventId: "ev-loc-1",
        },
      },
      {
        id: "ev-regional-1",
        day: state.day,
        category: "city",
        title: "Westside tension",
        text: "Zone-only development with no specific street anchor.",
        actors: ["blocks"],
        observedBy: ["quanny"],
        world: {
          kind: "faction-development",
          zone: "reservoir",
        },
      },
    );

    const world1 = queryGangWorld(state);
    sim.syncCampaignState(world1);

    const snap1 = sim.getInspectorSnapshot();
    // Exactly 1 disturbance spawned (ev-loc-1); chained ev-loc-1-injury deduplicated; regional event spawned 0 disturbances.
    expect(snap1.disturbances).toHaveLength(1);
    expect(snap1.worldEventReactions.filter((r) => r.scope === "located")).toHaveLength(1);
    expect(snap1.worldEventReactions.filter((r) => r.scope === "regional")).toHaveLength(2);

    // Replaying the exact same GangWorldView produces zero duplicate disturbances or reactions.
    sim.syncCampaignState(world1);
    expect(sim.getInspectorSnapshot().disturbances).toHaveLength(1);
    expect(sim.getInspectorSnapshot().worldEventReactions).toHaveLength(3);
  });

  it("8. handles time jumps and dawn transitions without respawning or duplicating gameplay settlement", () => {
    let state = newGame("Tester", "reservoir", 808);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      seed: 808,
    });

    const initialIds = sim.getNpcs().map((n) => n.id);
    const snapshotMoneyBefore = Object.fromEntries(
      Object.values(state.characters).map((c) => [c.id, { ...c.wallet }]),
    );

    // Advance 3 hours via World Clock V3 (time jump within same day).
    state = advanceWorldTime(state, 180);
    const quannyBeforeJump = { x: sim.getNpc("quanny")!.x, z: sim.getNpc("quanny")!.z };
    sim.syncCampaignState(queryGangWorld(state));

    // Identity preserved, position not reset to spawn, zero money/gameplay mutation by sim.
    expect(sim.getNpcs().map((n) => n.id)).toEqual(initialIds);
    expect(sim.getNpc("quanny")!.x).toBeCloseTo(quannyBeforeJump.x, 5);
    expect(sim.getNpc("quanny")!.z).toBeCloseTo(quannyBeforeJump.z, 5);
    for (const c of Object.values(state.characters)) {
      expect(c.wallet).toEqual(snapshotMoneyBefore[c.id]);
    }

    // Dawn transition via authoritative advanceDay (single daily settlement path).
    const beforeDay = state.day;
    state = advanceDay(state);
    expect(state.day).toBe(beforeDay + 1);

    sim.syncCampaignState(queryGangWorld(state));
    expect(sim.getClock().engineDay).toBe(state.day);
    expect(sim.getClock().minuteOfDay).toBeCloseTo(worldTime(state).minuteOfDay, 6);
    expect(sim.getClock().dayWrapPending).toBe(false);
    expect(new Set(sim.getNpcs().map((n) => n.id)).size).toBe(sim.getNpcs().length);
  });
});
