import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { advanceWorldTime, worldTime } from "../core/TimeSystem";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { withSimulationSnapshot } from "../persistence/SimulationSnapshot";
import {
  ACTIVE_DT,
  LivingBlockSim,
  NPC_COLLISION_RADIUS,
  OFFVIEW_DT,
  buildNavGraphIndex,
  doorNodeId,
  extractSimSnapshot,
  findNavPath,
  homeNodeId,
  isPointWalkable,
  isSnapshotNavCompatible,
  reconcileSimFromCampaign,
  resolveHoodHeroNodeZone,
  resolveWorldCollision,
  restoreSimFromSave,
  type SimNpcProfile,
} from "../sim";
import { DISTRICT_FRAMES } from "../strip/cityGeography";
import { DOORS, GATHERING_SPOTS, HOUSES, NPC_SPOTS, STOREFRONTS } from "../strip/cityMap";
import { districtAt } from "../strip/districts";
import { RESERVOIR_NAV_MAP } from "../strip/navMap";
import { queryGangWorld } from "../systems/gang";

function makeCrossDistrictProfile(
  id: string,
  displayName: string,
  startNodeId: string,
  targetNodeId: string,
  destinationId: string,
  affiliation: SimNpcProfile["affiliation"] = null,
  homeZone: SimNpcProfile["homeZone"] = "reservoir",
): SimNpcProfile {
  return {
    id,
    displayName,
    isCanonical: false,
    affiliation,
    homeZone,
    homeNodeId: startNodeId,
    homeDestinationId: startNodeId,
    startNodeId,
    walkSpeed: 1.45,
    runSpeed: 2.9,
    traits: { sociability: 60, caution: 55, punctuality: 80 },
    accentColor: "#38bdf8",
    schedule: [
      {
        id: `${id}-journey`,
        startMinute: 0,
        endMinute: 1440,
        targetNodeId,
        destinationId,
        destinationLabel: destinationId,
        activity: "shop_errand",
        reason: `Cross-district journey to ${destinationId}`,
      },
    ],
  };
}

describe("G2 — City Simulation and Navigation Reliability", () => {
  it("1. validates city-wide nav graph continuity, destination reachability, settle slots, and 100% district zone classification", () => {
    const nav = RESERVOIR_NAV_MAP;
    const idx = buildNavGraphIndex(nav);

    // Single connected component across Reservoir, Downtown connectors, Southside, and Rio Gabriel.
    const components = new Set(idx.componentByNodeId.values());
    expect(components.size).toBe(1);

    // Every nav node is walkable at NPC_COLLISION_RADIUS.
    const unwalkable = nav.nodes.filter((n) => !isPointWalkable(n.x, n.z, nav, NPC_COLLISION_RADIUS));
    expect(unwalkable).toHaveLength(0);

    // Every door, storefront, house, NPC spot, and gathering spot is reachable from Lil Jay's.
    const allDestIds = [
      ...DOORS.map((d) => `door:${d.locationId}`),
      ...STOREFRONTS.map((s) => `door:${s.id}`),
      ...HOUSES.map((h) => `home:${h.id}`),
      ...NPC_SPOTS.map((s) => `spot:${s.characterId}`),
      ...GATHERING_SPOTS.map((g) => `spot:${g.id}`),
    ];
    for (const id of allDestIds) {
      const path = findNavPath(idx, "door:reservoir.lil-jays", id);
      expect(path, `unreachable destination ${id}`).not.toBeNull();
    }

    // 100% agreement between resolveHoodHeroNodeZone and authoritative districtAt (cityGeography.json).
    const mismatches: string[] = [];
    for (const n of nav.nodes) {
      const expected = districtAt(n.x, n.z).id;
      const actual = resolveHoodHeroNodeZone(n, nav.hood);
      if (expected !== actual) {
        mismatches.push(`${n.id} (${n.x.toFixed(1)},${n.z.toFixed(1)}): expected=${expected}, actual=${actual}`);
      }
    }
    expect(mismatches).toEqual([]);

    // Resolved collision points around tight anchors satisfy isPointWalkable cleanly.
    const tightNodes = [
      "spot:quanny",
      "spot:res-yard-bb-lil-bit",
      "spot:res-corner-blocc-kirkwood",
      "spot:res-stoop-duplex",
    ];
    const clusterOffsets: readonly [number, number][] = [
      [0.95, 0.15],
      [-0.95, 0.15],
      [1.75, 0.55],
      [-1.75, 0.55],
      [0.45, 0.95],
      [-0.45, 0.95],
    ];
    for (const id of tightNodes) {
      const n = idx.nodeById.get(id)!;
      const f = n.facing ?? 0;
      for (const [lat, fwd] of clusterOffsets) {
        const rx = n.x + Math.cos(f) * lat + Math.sin(f) * fwd;
        const rz = n.z - Math.sin(f) * lat + Math.cos(f) * fwd;
        const r = resolveWorldCollision(rx, rz, nav, NPC_COLLISION_RADIUS);
        expect(
          isPointWalkable(r.x, r.z, nav, NPC_COLLISION_RADIUS),
          `settle point at ${id} failed walkability after resolveWorldCollision`,
        ).toBe(true);
      }
    }
  });

  it("2. completes cross-district journeys across all three Downtown connectors and Southside with zero collisions and accurate presence", () => {
    const profiles: SimNpcProfile[] = [
      // Lil Bit -> Cerveza connector -> Rio Bodega
      makeCrossDistrictProfile(
        "xdist-lilbit-rio",
        "Traveler LilBit-Rio",
        "door:reservoir.lil-jays",
        "door:rio.bodega",
        "rio.bodega",
      ),
      // Big Mouth -> Mercado connector -> Rio Mission
      makeCrossDistrictProfile(
        "xdist-bigmouth-rio",
        "Traveler BigMouth-Rio",
        "door:reservoir.boarded-house",
        "door:rio.mission",
        "rio.mission",
      ),
      // Blocc Boy -> Lorena connector -> Rio Courtyard
      makeCrossDistrictProfile(
        "xdist-blocc-rio",
        "Traveler Blocc-Rio",
        "door:reservoir.pawn",
        "door:rio.courtyard",
        "rio.courtyard",
      ),
      // Reservoir -> Southside Towers via Kirkwood St
      makeCrossDistrictProfile(
        "xdist-res-south",
        "Traveler Res-South",
        "door:reservoir.lot-court",
        "door:south.towers",
        "south.towers",
      ),
      // Southside -> Rio Gabriel home (long cross-city journey)
      makeCrossDistrictProfile(
        "xdist-south-rio",
        "Traveler South-Rio",
        "door:south.church",
        "home:rio-home-01",
        "rio-home-01",
      ),
    ];

    const sim = new LivingBlockSim({
      seed: 20261212,
      clockMode: "standalone",
      startMinuteOfDay: 540,
      simMinutesPerSecond: 0,
      profiles,
    });

    let unwalkableSteps = 0;
    let sawDowntownTransit = false;
    const dtBounds = DISTRICT_FRAMES.downtown.bounds;

    // 450 seconds of real walking at 1.45 m/s = ~650m max distance (covers South -> Rio ~460m).
    for (let i = 0; i < 450; i++) {
      sim.stepFixed(OFFVIEW_DT);
      for (const npc of sim.getNpcs()) {
        if (!isPointWalkable(npc.x, npc.z, sim.navMap, NPC_COLLISION_RADIUS - 0.02)) {
          unwalkableSteps++;
        }
        if (npc.x > dtBounds.x0 && npc.x < dtBounds.x1) {
          sawDowntownTransit = true;
        }
      }
    }

    expect(unwalkableSteps).toBe(0);
    expect(sawDowntownTransit).toBe(true);

    // All 5 travelers arrived at their exact destinations and appear in peopleHere().
    for (const p of profiles) {
      const npc = sim.getNpc(p.id)!;
      const targetId = p.schedule[0]!.targetNodeId;
      const destId = p.schedule[0]!.destinationId;
      expect(npc.currentNodeId, `${p.id} did not reach ${targetId}`).toBe(targetId);
      expect(npc.pathIndex).toBeGreaterThanOrEqual(npc.path.length);
      expect(npc.blockedTicks).toBe(0);
      expect(sim.peopleHere(destId).some((e) => e.characterId === p.id)).toBe(true);
    }

    // Property-level home arrival also registers under location-level rio.homes.
    expect(sim.peopleHere("rio.homes").some((e) => e.characterId === "xdist-south-rio")).toBe(true);

    const health = sim.getNavHealthStats();
    expect(health.routesFailed).toBe(0);
    expect(health.activeRecovering).toBe(0);
    expect(health.districtCounts.rio).toBe(4);
    expect(health.districtCounts.south).toBe(1);
  });

  it("3. enforces territorial awareness across corrected Reservoir, Downtown, Southside, and Rio Gabriel geography", () => {
    const state = newGame("G2Terr", "reservoir", 2026);
    const world = queryGangWorld(state);
    const sim = new LivingBlockSim({
      gangWorld: world,
      setMemberIds: state.crew.members,
      seed: 2026,
    });

    const terr = sim.getTerritorialEvaluator();
    const quannyBp = sim.getBehavioralProfile("quanny")!;
    const routinePred = terr.createRouteCostPredicate(quannyBp, "routine_movement", null);

    // Every single Rio Gabriel node (doors, homes, storefronts, sidewalks, crosswalks) is blocked for Blocc Boys routine movement.
    const rioNodes = sim.navMap.nodes.filter((n) => districtAt(n.x, n.z).id === "rio");
    expect(rioNodes.length).toBeGreaterThan(200);
    const rioAllowedRoutine = rioNodes.filter((n) => Number.isFinite(routinePred(n)));
    expect(rioAllowedRoutine).toHaveLength(0);

    // Downtown connectors are neutral commercial (not hostile), so routing across Downtown is finite.
    const downtownNodes = sim.navMap.nodes.filter((n) => districtAt(n.x, n.z).id === "downtown");
    expect(downtownNodes.length).toBeGreaterThan(40);
    expect(downtownNodes.every((n) => Number.isFinite(routinePred(n)))).toBe(true);

    // Gabriel's Angels actor treats Downtown connectors as neutral (allowed), NOT hostile Reservoir.
    const angelsActor = {
      id: "pablo",
      affiliation: "angels" as const,
      homeZone: "rio" as const,
      police: 10,
      stress: 10,
    };
    const angelsPred = terr.createRouteCostPredicate(angelsActor, "routine_movement", null);
    expect(downtownNodes.every((n) => Number.isFinite(angelsPred(n)))).toBe(true);
    const reservoirNodes = sim.navMap.nodes.filter((n) => districtAt(n.x, n.z).id === "reservoir");
    expect(reservoirNodes.every((n) => !Number.isFinite(angelsPred(n)))).toBe(true);

    // Purposeful authorized activity allows Blocc Boys to pathfind to a Rio Gabriel target.
    const authPred = terr.createRouteCostPredicate(
      quannyBp,
      "authorized_faction_activity",
      "story:rio-contact",
    );
    const authPath = findNavPath(
      sim.navIndex,
      "door:reservoir.lil-jays",
      "door:rio.bodega",
      undefined,
      authPred,
    );
    expect(authPath).not.toBeNull();
  });

  it("4. runs normal 24-hour daily population movement (25 canonical NPCs) with high completion, zero stranded NPCs, and mobile CPU budget", () => {
    let state = newGame("G2Daily", "reservoir", 20261212);
    let sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 20261212,
    });

    let unwalkableSteps = 0;
    const stepMsSamples: number[] = [];

    // Simulate 12 time slices across a full 24h cycle (2h jumps + 20s active 20Hz simulation each).
    for (let slice = 0; slice < 12; slice++) {
      for (let tick = 0; tick < 400; tick++) {
        sim.stepFixed(ACTIVE_DT);
        stepMsSamples.push(sim.getPerformanceStats().lastStepMs);
        for (const npc of sim.getNpcs()) {
          if (!isPointWalkable(npc.x, npc.z, sim.navMap, NPC_COLLISION_RADIUS - 0.02)) {
            unwalkableSteps++;
          }
        }
      }
      state = advanceWorldTime(state, 120);
      sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
    }

    const sortedMs = [...stepMsSamples].sort((a, b) => a - b);
    const avgMs = sortedMs.reduce((a, b) => a + b, 0) / sortedMs.length;
    const p95Ms = sortedMs[Math.floor(sortedMs.length * 0.95)]!;
    const health = sim.getNavHealthStats();

    console.log(
      "G2_DAILY_24H_METRICS",
      JSON.stringify({
        npcCount: sim.getNpcs().length,
        ticks: stepMsSamples.length,
        avgMs: Number(avgMs.toFixed(4)),
        p95Ms: Number(p95Ms.toFixed(4)),
        unwalkableSteps,
        navHealth: health,
      }),
    );

    expect(unwalkableSteps).toBe(0);
    expect(health.routesFailed).toBe(0);
    expect(health.activeRecovering).toBe(0);
    expect(avgMs).toBeLessThan(2.0);
  });

  it("5. handles busy sidewalks and crowded gathering locations without deadlocks or wall-stuck settling", () => {
    // Send 16 NPCs converging from opposite ends of Lil Bit Lane toward Lil Jay's and its stoop.
    const profiles: SimNpcProfile[] = [];
    for (let i = 0; i < 8; i++) {
      profiles.push(
        makeCrossDistrictProfile(
          `crowd-w-${i}`,
          `West Crowd ${i}`,
          "home:res-home-03",
          i % 2 === 0 ? "door:reservoir.lil-jays" : "spot:res-lil-jays-stoop",
          "reservoir.lil-jays",
        ),
      );
      profiles.push(
        makeCrossDistrictProfile(
          `crowd-e-${i}`,
          `East Crowd ${i}`,
          "home:res-home-07",
          i % 2 === 0 ? "door:reservoir.lil-jays" : "spot:res-lil-jays-stoop",
          "reservoir.lil-jays",
        ),
      );
    }

    const sim = new LivingBlockSim({
      seed: 9001,
      clockMode: "standalone",
      startMinuteOfDay: 600,
      simMinutesPerSecond: 0,
      profiles,
      cameraInArea: true,
    });

    // Run 60 seconds at 20 Hz active simulation (1200 ticks) so everyone crosses, yields, arrives, and settles.
    let unwalkableSteps = 0;
    for (let i = 0; i < 1200; i++) {
      sim.stepFixed(ACTIVE_DT);
      for (const npc of sim.getNpcs()) {
        if (!isPointWalkable(npc.x, npc.z, sim.navMap, NPC_COLLISION_RADIUS - 0.02)) {
          unwalkableSteps++;
        }
      }
    }

    expect(unwalkableSteps).toBe(0);
    // Every NPC arrived and settled (none stuck walking in place at settleSlot).
    const stillWalking = sim.getNpcs().filter((n) => n.locomotion === "walk");
    expect(stillWalking).toHaveLength(0);
    expect(sim.peopleHere("reservoir.lil-jays").length).toBe(16);
  });

  it("6. recovers cleanly from blocked routes, boxed-in nodes, persistent blockages (backoff), and physical movement stalls", () => {
    const state = newGame("G2Block", "reservoir", 2026);
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 2026,
    });

    // 6a. Boxed-in single-tick CPU guard: block every neighbor of Mr. Lewis's current node.
    const lewis = sim.getNpc("mr-lewis")!;
    const adj = sim.navIndex.adjacency.get(lewis.currentNodeId) ?? [];
    for (const { to } of adj) sim.blockNode(to, true);
    const t0 = performance.now();
    sim.stepFixed(ACTIVE_DT);
    const boxedTickMs = performance.now() - t0;
    for (const { to } of adj) sim.blockNode(to, false);
    expect(boxedTickMs).toBeLessThan(15);

    // 6b. Persistent blocked target backoff: block Lil Jay's for 30s and confirm no A* / log storm.
    const standalone = new LivingBlockSim({
      seed: 77,
      clockMode: "standalone",
      startMinuteOfDay: 480,
      simMinutesPerSecond: 0,
    });
    const lilJays = doorNodeId("reservoir.lil-jays");
    standalone.blockNode(lilJays, true);
    for (let i = 0; i < 300; i++) standalone.stepFixed(ACTIVE_DT); // first 15s
    const failedFirst15s = standalone.getNavHealthStats().routesFailed;
    for (let i = 0; i < 300; i++) standalone.stepFixed(ACTIVE_DT); // second 15s (backed off to 12s -> 24s)
    const failedTotal30s = standalone.getNavHealthStats().routesFailed;
    const drew = standalone.getNpc("resident-reservoir")!;
    expect(drew.goal.activity).toBe("recover_route");
    // 3 NPCs target Lil Jay's at 08:00; exponential backoff limits retries in the second 15s window.
    expect(failedTotal30s - failedFirst15s).toBeLessThanOrEqual(failedFirst15s);
    expect(failedTotal30s).toBeLessThanOrEqual(10);

    // Unblocking promptly restores normal routing within 2 seconds.
    standalone.blockNode(lilJays, false);
    for (let i = 0; i < 60; i++) standalone.stepFixed(ACTIVE_DT); // 3s
    expect(drew.goal.activity).not.toBe("recover_route");

    // 6c. Physical movement stall detection & recovery (`blockedTicks`).
    const stallSim = new LivingBlockSim({
      seed: 88,
      clockMode: "standalone",
      startMinuteOfDay: 540,
      simMinutesPerSecond: 0,
      profiles: [
        makeCrossDistrictProfile(
          "stall-npc",
          "Stall Test NPC",
          "door:reservoir.lil-jays",
          "door:reservoir.pawn",
          "reservoir.pawn",
        ),
      ],
    });
    const sNpc = stallSim.getNpc("stall-npc")!;
    // Pin the NPC right behind the north edge of lil-jays wall while its next waypoint is south of the wall.
    sNpc.x = 0.0;
    sNpc.z = -10.48;
    for (let i = 0; i < 20; i++) stallSim.stepFixed(ACTIVE_DT);
    expect(stallSim.getNavHealthStats().stallRecoveries).toBeGreaterThanOrEqual(1);
    expect(sNpc.blockedTicks).toBe(0);
  });

  it("7. maintains extended 1 Hz off-screen simulation continuity and smooth return to 20 Hz active view", () => {
    const profiles = [
      makeCrossDistrictProfile(
        "offview-traveler",
        "Offview Traveler",
        "door:reservoir.lil-jays",
        "door:rio.bodega",
        "rio.bodega",
      ),
    ];
    const sim = new LivingBlockSim({
      seed: 4242,
      clockMode: "standalone",
      startMinuteOfDay: 540,
      simMinutesPerSecond: 0.5,
      profiles,
      cameraInArea: false,
    });
    expect(sim.getPerformanceStats().mode).toBe("offview-1hz");

    // Run 30 simulated minutes off-screen (1800 1 Hz ticks).
    let unwalkable = 0;
    const t0 = performance.now();
    for (let i = 0; i < 1800; i++) {
      sim.stepFixed(OFFVIEW_DT);
      const npc = sim.getNpc("offview-traveler")!;
      if (!isPointWalkable(npc.x, npc.z, sim.navMap, NPC_COLLISION_RADIUS - 0.02)) unwalkable++;
    }
    const elapsedMs = performance.now() - t0;

    const npc = sim.getNpc("offview-traveler")!;
    expect(unwalkable).toBe(0);
    expect(npc.currentNodeId).toBe("door:rio.bodega");
    expect(sim.peopleHere("rio.bodega").some((p) => p.characterId === "offview-traveler")).toBe(true);

    // Return to 20 Hz active view without interpolation snap.
    sim.setCameraInArea(true);
    expect(sim.getPerformanceStats().mode).toBe("active-20hz");
    expect(npc.prevX).toBe(npc.x);
    expect(npc.prevZ).toBe(npc.z);
    expect(elapsedMs).toBeLessThan(1000);
  });

  it("8. restores mid-journey cross-district saves cleanly and rejects incompatible C2/stale snapshots", () => {
    let state = newGame("G2Save", "reservoir", 2026);
    state = advanceWorldTime(state, 90);

    // 8a. Mid-journey save/load across a Downtown connector (standalone + restoreSimFromSave).
    const journeySim = new LivingBlockSim({
      seed: 5555,
      clockMode: "standalone",
      startMinuteOfDay: 540,
      simMinutesPerSecond: 0,
      profiles: [
        makeCrossDistrictProfile(
          "mid-connector",
          "Mid Connector",
          "door:reservoir.lil-jays",
          "door:rio.bodega",
          "rio.bodega",
        ),
      ],
    });
    // Walk ~75 seconds (~108m east -> mid-Downtown connector around x ≈ 108).
    for (let i = 0; i < 75; i++) journeySim.stepFixed(OFFVIEW_DT);
    const midNpc = journeySim.getNpc("mid-connector")!;
    expect(districtAt(midNpc.x, midNpc.z).id).toBe("downtown");
    expect(midNpc.pathIndex).toBeLessThan(midNpc.path.length);

    const midSnap = extractSimSnapshot(journeySim);
    expect(isSnapshotNavCompatible(midSnap, RESERVOIR_NAV_MAP)).toBe(true);

    const restoredMid = restoreSimFromSave(
      { day: 1, sim: midSnap },
      {
        clockMode: "standalone",
        profiles: [
          makeCrossDistrictProfile(
            "mid-connector",
            "Mid Connector",
            "door:reservoir.lil-jays",
            "door:rio.bodega",
            "rio.bodega",
          ),
        ],
      },
    );
    expect(restoredMid.restoredFromSnapshot).toBe(true);
    const resumedNpc = restoredMid.sim.getNpc("mid-connector")!;
    expect(resumedNpc.x).toBeCloseTo(midNpc.x, 4);
    expect(resumedNpc.z).toBeCloseTo(midNpc.z, 4);

    // Continue walking after restore -> arrives cleanly at Rio Bodega.
    for (let i = 0; i < 120; i++) restoredMid.sim.stepFixed(OFFVIEW_DT);
    expect(resumedNpc.currentNodeId).toBe("door:rio.bodega");

    // 8b. Campaign round-trip + C2 persistence compatibility guard checks.
    const campSim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 2026,
    });
    for (let i = 0; i < 40; i++) campSim.stepFixed(ACTIVE_DT);
    const campSnap = extractSimSnapshot(campSim);

    const okRestore = reconcileSimFromCampaign(
      deserialize(serialize(withSimulationSnapshot(state, campSnap))),
      { seed: 2026 },
    );
    expect(okRestore.restoredFromSnapshot).toBe(true);

    // Reject stale pre-C2 coordinates inside a solid Downtown reserve wall (even if drift < 40m).
    const insideWallSnap = structuredClone(campSnap);
    insideWallSnap.npcs[0] = {
      ...insideWallSnap.npcs[0]!,
      x: 106,
      z: 25, // inside downtown-reserve wall
    };
    expect(isSnapshotNavCompatible(insideWallSnap, RESERVOIR_NAV_MAP)).toBe(false);
    expect(restoreSimFromSave({ day: 1, sim: insideWallSnap }).restoredFromSnapshot).toBe(false);
    const wallReject = reconcileSimFromCampaign(
      deserialize(serialize(withSimulationSnapshot(state, insideWallSnap))),
      { seed: 2026 },
    );
    expect(wallReject.restoredFromSnapshot).toBe(false);
    expect(wallReject.droppedReason).toBe("incompatible_nav_map");

    // Reject stale interruptedGoal.targetNodeId.
    const staleInterruptSnap = structuredClone(campSnap);
    staleInterruptSnap.npcs[0] = {
      ...staleInterruptSnap.npcs[0]!,
      interruptedGoal: {
        ...staleInterruptSnap.npcs[0]!.goal,
        targetNodeId: "sw:removed-old-rio:84.00,2.20",
      },
    };
    expect(isSnapshotNavCompatible(staleInterruptSnap, RESERVOIR_NAV_MAP)).toBe(false);

    // Reject out-of-bounds pathIndex or non-finite coordinates.
    const badIndexSnap = structuredClone(campSnap);
    badIndexSnap.npcs[0] = { ...badIndexSnap.npcs[0]!, pathIndex: 999 };
    expect(isSnapshotNavCompatible(badIndexSnap, RESERVOIR_NAV_MAP)).toBe(false);
  });
});
