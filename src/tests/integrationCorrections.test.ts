import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { advanceDay, advanceWorldTime, worldTime } from "../core/TimeSystem";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { withSimulationSnapshot } from "../persistence/SimulationSnapshot";
import {
  AvatarAdapter,
  createCharacterAssetRegistry,
  resolveAvatarAssets,
} from "../render/AvatarAdapter";
import {
  ACTIVE_DT,
  campaignTotalMinutes,
  extractSimSnapshot,
  isPointWalkable,
  LivingBlockSim,
  NPC_COLLISION_RADIUS,
  reconcileSimFromCampaign,
  worldMinutesToRealSec,
} from "../sim";
import { queryGangWorld } from "../systems/gang";
import { arrest } from "../systems/Incarceration";

describe("Integration Corrections — Time-Skip Continuity, Asset Registry & Classification", () => {
  it("1. four-hour employment shift progresses elapsed routines without synchronized mass rerouting", () => {
    let state = newGame("Worker", "reservoir", 1001);
    // Start at 08:00 (120m after 06:00 dawn).
    state = advanceWorldTime(state, 120);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 1001,
    });

    const walletsBefore = Object.fromEntries(
      Object.values(state.characters).map((c) => [c.id, { ...c.wallet }]),
    );
    const relationshipsBefore = structuredClone(state.characters["mr-lewis"].relationships);

    // Player works a 4-hour shift (08:00 -> 12:00).
    state = advanceWorldTime(state, 240);
    sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });

    const npcs = sim.getNpcs();
    expect(npcs.length).toBeGreaterThanOrEqual(20);

    // Majority of NPCs whose current slot began well before 12:00 are ALREADY settled at their destination,
    // NOT launching simultaneously in a synchronized walking wave.
    const settled = npcs.filter((n) => n.atDestinationId !== null && n.locomotion !== "walk");
    const enRoute = npcs.filter((n) => n.atDestinationId === null && n.locomotion === "walk");
    expect(settled.length).toBeGreaterThan(enRoute.length);
    expect(settled.length).toBeGreaterThanOrEqual(10);

    // Every NPC is on valid walkable ground with synced prev poses (no render interpolation streak).
    for (const npc of npcs) {
      expect(
        isPointWalkable(npc.x, npc.z, sim.navMap, NPC_COLLISION_RADIUS - 0.05),
        `${npc.id} walkable at (${npc.x}, ${npc.z})`,
      ).toBe(true);
      expect(npc.prevX).toBe(npc.x);
      expect(npc.prevZ).toBe(npc.z);
    }

    // Zero duplicated gameplay settlement during elapsed physical time.
    for (const c of Object.values(state.characters)) {
      expect(c.wallet).toEqual(walletsBefore[c.id]);
    }
    expect(state.characters["mr-lewis"].relationships).toEqual(relationshipsBefore);
    expect(sim.relationships.drainProposedDeltas()).toHaveLength(0);
  });

  it("2. distinguishes completed journeys from journeys still in progress after a mid-transition skip", () => {
    let state = newGame("MidJourney", "reservoir", 1002);
    // Advance to 09:25 (205m after 06:00 dawn) -> Quanny is at Lil Jay's; at 09:30 he heads to Pawn (~50m south).
    state = advanceWorldTime(state, 205);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      seed: 1002,
    });
    // Step briefly so everyone is settled at 09:25.
    for (let i = 0; i < 40; i++) sim.stepFixed(ACTIVE_DT);

    // Jump 20 minutes to 09:45 -> Quanny departed ~15 game min ago (~6.25 real sec * 1.48 m/s ≈ 9.2m of a ~50m walk).
    // Meanwhile Mr. Lewis's 07:30-11:30 market shift has been active for >2 hours -> already settled at Lil Jay's.
    state = advanceWorldTime(state, 20);
    sim.syncCampaignState(queryGangWorld(state));

    const quanny = sim.getNpc("quanny")!;
    const lewis = sim.getNpc("mr-lewis")!;

    // Mr. Lewis is settled at Lil Jay's Market.
    expect(lewis.atDestinationId).toBe("reservoir.lil-jays");
    expect(lewis.locomotion).not.toBe("walk");

    // Quanny is mid-journey (walking toward Pawn, not teleported to Pawn and not stuck at Lil Jay's).
    expect(quanny.goal.destinationId).toBe("reservoir.pawn");
    expect(quanny.locomotion).toBe("walk");
    expect(quanny.atDestinationId).toBeNull();
    expect(quanny.pathIndex).toBeLessThan(quanny.path.length);
  });

  it("3. overnight skip and dawn transition settle night routines without a dawn mass-rerouting wave", () => {
    let state = newGame("DawnTest", "reservoir", 1003);
    // Jump to 22:00 (16h = 960m after 06:00 dawn).
    state = advanceWorldTime(state, 960);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      seed: 1003,
    });

    // Advance across overnight to Day 2 dawn (06:00) via authoritative advanceDay.
    state = advanceDay(state);
    expect(state.day).toBe(2);
    expect(worldTime(state).minuteOfDay).toBe(360);

    sim.syncCampaignState(queryGangWorld(state));

    // At 06:00 dawn, night/early-morning slots have been active for hours -> NPCs are settled at their
    // early-morning destinations (no dawn wave of NPCs running across the neighborhood).
    const walkingAtDawn = sim.getNpcs().filter((n) => n.locomotion === "walk");
    expect(walkingAtDawn.length).toBe(0);
    expect(sim.getNpc("mr-lewis")?.atDestinationId).toBe("res-home-04");
    expect(sim.getNpc("resident-reservoir")?.atDestinationId).toBe("res-home-02");
  });

  it("4. handles multiple consecutive time jumps, save/reload after jump, and unavailability during elapsed time", () => {
    let state = newGame("MultiJump", "reservoir", 1004);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 1004,
    });

    // Consecutive jumps: +2h (08:00), +3h (11:00), +4h (15:00), +5h (20:00).
    for (const mins of [120, 180, 240, 300]) {
      state = advanceWorldTime(state, mins);
      sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
      for (const npc of sim.getNpcs()) {
        expect(isPointWalkable(npc.x, npc.z, sim.navMap, NPC_COLLISION_RADIUS - 0.05)).toBe(true);
      }
    }

    // Arrest Bam during elapsed time -> must be suspended cleanly on sync.
    arrest(state, "bam", "Arrested during skipped shift", 2);
    state = advanceWorldTime(state, 60); // 21:00
    sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
    expect(sim.getNpc("bam")).toBeUndefined();
    expect(sim.getStatusRecord("bam")?.worldStatus).toBe("incarcerated");

    // Save & reload after time jump (using integer-minute worldTime).
    const captured = withSimulationSnapshot(state, extractSimSnapshot(sim));
    expect(captured.sim).toBeDefined();
    const reloaded = deserialize(serialize(captured));
    const restored = reconcileSimFromCampaign(reloaded, { seed: 1004 });
    expect(restored.restoredFromSnapshot).toBe(true);
    expect(restored.sim.getNpc("bam")).toBeUndefined();
    expect(restored.sim.getNpc("quanny")?.x).toBeCloseTo(sim.getNpc("quanny")!.x, 5);
    expect(restored.sim.getNpc("quanny")?.z).toBeCloseTo(sim.getNpc("quanny")!.z, 5);
  });

  it("5. preserves active player conversation interrupt across a time jump while updating resume target", () => {
    let state = newGame("ConvSkip", "reservoir", 1005);
    state = advanceWorldTime(state, 120); // 08:00
    const sim = new LivingBlockSim({ gangWorld: queryGangWorld(state), seed: 1005 });
    const drew = sim.getNpc("resident-reservoir")!;

    expect(sim.beginPlayerConversation("resident-reservoir", { x: drew.x + 1, z: drew.z })).toBe(true);
    const talkPos = { x: drew.x, z: drew.z };

    // Time jumps +4h while player is in conversation -> NPC stays paused with player, resume goal updates.
    state = advanceWorldTime(state, 240); // 12:00
    sim.syncCampaignState(queryGangWorld(state));
    expect(drew.goal.activity).toBe("player_talk");
    expect(drew.x).toBeCloseTo(talkPos.x, 5);
    expect(drew.z).toBeCloseTo(talkPos.z, 5);
    expect(drew.interruptedGoal?.slotId).toBe("drew-midday-home");
  });

  it("6. CharacterAssetRegistry decouples Claude-owned model registration from Gemini AvatarAdapter", () => {
    const state = newGame("Assets", "reservoir", 1006);
    const sim = new LivingBlockSim({ gangWorld: queryGangWorld(state), seed: 1006 });

    // Custom Claude-owned registry initially has only Quanny.
    const claudeRegistry = createCharacterAssetRegistry({
      quanny: {
        modelUrl: "assets/models/characters/quanny.glb",
        clips: {
          idle: "assets/models/characters/quanny-idle.glb",
          walk: "assets/models/characters/quanny-walk.glb",
          run: "assets/models/characters/quanny-run.glb",
        },
        heightM: 1.9,
        clipSpeedMps: { walk: 0.92, run: 2.73 },
      },
    });

    const adapter = new AvatarAdapter(claudeRegistry);
    const initialPoses = adapter.sync(sim, 0);
    expect(initialPoses.find((p) => p.id === "quanny")?.isTemporaryVisual).toBe(false);
    expect(initialPoses.find((p) => p.id === "ty-ty")?.isTemporaryVisual).toBe(true);
    expect(resolveAvatarAssets("ty-ty", claudeRegistry).usesApprovedModel).toBe(false);

    // Claude registers a newly approved model for `ty-ty` without touching any simulation logic.
    claudeRegistry.register("ty-ty", {
      modelUrl: "assets/models/characters/ty-ty.glb",
      clips: {
        idle: "assets/models/characters/ty-ty.glb#Idle",
        walk: "assets/models/characters/ty-ty.glb#Walk",
        run: "assets/models/characters/ty-ty.glb#Run",
      },
      heightM: 1.82,
      clipSpeedMps: { walk: 0.85, run: 2.6 },
    });
    adapter.setAssetRegistry(claudeRegistry);

    const updatedPose = adapter.getPose("ty-ty")!;
    expect(updatedPose.isTemporaryVisual).toBe(false);
    expect(updatedPose.temporaryVisualLabel).toBeNull();
    expect(updatedPose.assets.modelUrl).toBe("assets/models/characters/ty-ty.glb");
    expect(updatedPose.assets.clipSpeedMps).toEqual({ walk: 0.85, run: 2.6 });
  });

  it("7. consumes authoritative ten-Hero classification and score-independent family relations without inference, and reflects retired contact-blocks", () => {
    const APPROVED_HEROES = [
      "mega",
      "flacco",
      "quanny",
      "mr-lewis",
      "pablo",
      "dizzy",
      "babycanon",
      "joker",
      "loco",
      "justice",
    ].sort();

    const state = newGame("Classify", "reservoir", 1007);
    const baseWorld = queryGangWorld(state);

    // When PR #91's authoritative fields are present on baseWorld, verify the live ten-Hero roster,
    // score-independent Quanny <-> Ty Ty family relation, and retired contact-blocks directly.
    const hasLiveClassification = baseWorld.characters.some(
      (c) => (c as { classification?: unknown }).classification !== undefined,
    );
    if (hasLiveClassification) {
      expect(
        baseWorld.characters
          .filter((c) => (c as { classification?: unknown }).classification === "hero")
          .map((c) => c.id)
          .sort(),
      ).toEqual(APPROVED_HEROES);
      expect(
        (baseWorld.characters.find((c) => c.id === "quanny") as { familyRelations?: unknown })
          ?.familyRelations,
      ).toEqual([{ characterId: "ty-ty", relation: "twin-brother" }]);
      expect(
        (baseWorld.characters.find((c) => c.id === "ty-ty") as { familyRelations?: unknown })
          ?.familyRelations,
      ).toEqual([{ characterId: "quanny", relation: "twin-brother" }]);
      expect(baseWorld.characters.find((c) => c.id === "contact-blocks")).toBeUndefined();
    }

    // Deliberately omit the authoritative field to exercise the legacy no-inference fallback
    // (must never infer Hero status from gang rank, model quality, occupation, or personal Set).
    const noClassificationWorld = structuredClone(baseWorld);
    for (const actor of noClassificationWorld.characters) {
      delete (actor as { classification?: unknown }).classification;
    }
    const sim = new LivingBlockSim({
      gangWorld: noClassificationWorld,
      setMemberIds: ["quanny", "resident-reservoir"],
      seed: 1007,
    });
    expect(sim.getStatusRecord("quanny")?.classification).toBe("unclassified");
    expect(sim.getStatusRecord("mr-lewis")?.classification).toBe("unclassified");
    expect(sim.getStatusRecord("resident-reservoir")?.classification).toBe("unclassified");

    // Feed PR #91's exact ten-Hero roster, Quanny <-> Ty Ty twin-brother family relation,
    // and retired contact-blocks exclusion into LivingBlockSim and verify authoritative consumption.
    const heroSet = new Set(APPROVED_HEROES);
    const authoritativeWorld = {
      ...baseWorld,
      characters: baseWorld.characters
        .filter((c) => c.id !== "contact-blocks")
        .map((c) => ({
          ...c,
          classification: (heroSet.has(c.id) ? "hero" : "ordinary") as "hero" | "ordinary",
          familyRelations:
            c.id === "quanny"
              ? [{ characterId: "ty-ty", relation: "twin-brother" }]
              : c.id === "ty-ty"
                ? [{ characterId: "quanny", relation: "twin-brother" }]
                : [],
        })),
    };

    // Verify all 10 approved Heroes exist in the campaign roster and are classified accurately.
    expect(
      authoritativeWorld.characters
        .filter((c) => c.classification === "hero")
        .map((c) => c.id)
        .sort(),
    ).toEqual(APPROVED_HEROES);

    sim.syncCampaignState(authoritativeWorld);
    expect(sim.getStatusRecord("quanny")?.classification).toBe("hero");
    expect(sim.getStatusRecord("mr-lewis")?.classification).toBe("hero");
    expect(sim.getStatusRecord("ty-ty")?.classification).toBe("ordinary");

    // Familial relation persists independently of emotional relationship scores.
    const affinityBefore = sim.relationships.getAffinity("quanny", "ty-ty");
    expect(sim.getStatusRecord("quanny")?.familyRelations).toEqual([
      { characterId: "ty-ty", relation: "twin-brother" },
    ]);
    expect(sim.getStatusRecord("ty-ty")?.familyRelations).toEqual([
      { characterId: "quanny", relation: "twin-brother" },
    ]);

    // Mutating emotional relationship scores (e.g. high grievance) leaves familyRelations intact.
    const strainedWorld = structuredClone(authoritativeWorld);
    const q = strainedWorld.characters.find((c) => c.id === "quanny")!;
    q.relationships["ty-ty"] = { trust: -30, respect: 10, affection: 0, grievance: 80, history: [] };
    sim.syncCampaignState(strainedWorld);
    expect(sim.relationships.getAffinity("quanny", "ty-ty")).not.toBe(affinityBefore);
    expect(sim.getStatusRecord("quanny")?.familyRelations).toEqual([
      { characterId: "ty-ty", relation: "twin-brother" },
    ]);

    // Retired generic contact-blocks is excluded purely through authoritative population data.
    expect(sim.getNpc("contact-blocks")).toBeUndefined();
    expect(sim.getStatusRecord("contact-blocks")).toBeUndefined();
  });

  it("8. verifies World Clock V3 elapsed-time conversion and 24-NPC simulation performance budget", () => {
    // Verify dawn-based total minute monotonicity and exact 12-minute World Clock V3 full-day real duration (720s).
    expect(campaignTotalMinutes(1, 360)).toBe(0);
    expect(campaignTotalMinutes(1, 1380)).toBe(1020);
    expect(campaignTotalMinutes(2, 360)).toBe(1440);
    expect(worldMinutesToRealSec(360, 1440)).toBeCloseTo(720, 4);

    // Measure 24+ NPC 20 Hz step + AvatarAdapter.sync + time-skip latency.
    let state = newGame("Perf24", "reservoir", 1008);
    const sim = new LivingBlockSim({ gangWorld: queryGangWorld(state), seed: 1008 });
    const adapter = new AvatarAdapter();

    const tSkip0 = performance.now();
    state = advanceWorldTime(state, 240);
    sim.syncCampaignState(queryGangWorld(state));
    const skipMs = performance.now() - tSkip0;

    const samples: number[] = [];
    for (let i = 0; i < 400; i++) {
      const t0 = performance.now();
      sim.stepFixed(ACTIVE_DT);
      adapter.sync(sim, 0.5);
      samples.push(performance.now() - t0);
    }
    const avgMs = samples.reduce((a, b) => a + b, 0) / samples.length;
    const sorted = [...samples].sort((a, b) => a - b);
    const p95Ms = sorted[Math.floor(sorted.length * 0.95)]!;
    console.log(
      `SIM_24NPC_PERF ${JSON.stringify({
        npcCount: sim.getNpcs().length,
        fourHourSkipMs: Number(skipMs.toFixed(3)),
        avgStepMs: Number(avgMs.toFixed(4)),
        p95StepMs: Number(p95Ms.toFixed(4)),
      })}`,
    );
    expect(avgMs).toBeLessThan(3.0);
  });
});
