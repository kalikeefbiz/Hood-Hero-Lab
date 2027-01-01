import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { advanceActiveTime, worldTime } from "../core/TimeSystem";
import { withSimulationSnapshot } from "../persistence/SimulationSnapshot";
import {
  DEFAULT_CITY_PLACE_INDEX,
  extractSimSnapshot,
  reconcileSimFromCampaign,
  StreetCrowdSim,
  StreetWordLedger,
  streetPersonMemoryKey,
  toCampaignMinutes,
  type SituationRecord,
} from "../sim";
import { PASSERSBY_NAV_MAP, RESERVOIR_NAV_MAP } from "../strip/navMap";

function makeSampleSituation(overrides?: Partial<SituationRecord>): SituationRecord {
  return {
    id: "sit:1:900",
    cause: "crew_walkup",
    causeDetail: "blips and muds squaring up outside Mason St Corner",
    sceneId: "scene:mason-corner",
    sceneKind: "hang",
    placeId: "door:reservoir.lil-jays",
    hood: "reservoir",
    zone: "reservoir",
    blockId: "reservoir:lil-bit-west",
    blockLabel: "Lil Bit Lane",
    x: 0.4,
    z: 2.2,
    startedDay: 1,
    startedMinute: 780,
    endedDay: 1,
    endedMinute: 782,
    phase: "resolved",
    outcome: "hands",
    presentIds: ["street:a", "street:b", "street:wit1", "street:behind-wall", "quanny"],
    participants: [
      { id: "street:a", isNamed: false, kind: "blocks", affiliation: "blocks", role: "instigator", look: 111 },
      { id: "street:b", isNamed: false, kind: "hustler", affiliation: null, role: "target", look: 222 },
    ],
    witnesses: [
      {
        id: "street:wit1",
        isNamed: false,
        kind: "resident",
        affiliation: null,
        minDist: 6.5,
        hadLineOfSight: true,
        clarity: "clear",
        sawInitiator: true,
        sawOutcome: true,
        observedSec: 4.5,
        response: "watched",
      },
      {
        id: "quanny",
        isNamed: true,
        kind: "named",
        affiliation: "blocks",
        minDist: 7.2,
        hadLineOfSight: true,
        clarity: "clear",
        sawInitiator: true,
        sawOutcome: true,
        observedSec: 4.0,
        response: "watched",
      },
    ],
    ...overrides,
  };
}

describe("G6 Stage 5 PR 2 — It travels, and it lasts", () => {
  it("moves word from witnesses hop-by-hop with distortion, bridges into named NPC rumors, and NEVER leaks unseen situations into activityFeed or news", () => {
    const state = newGame("WordTravel", "reservoir", 55, { openCity: true });
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    const ledger = sim.getStreetWordLedger();

    const feedBefore = sim.informationPropagation.getActivityFeed().length;
    const newsBefore = sim.informationPropagation.getNews().length;

    const rec = makeSampleSituation();
    const pkt = ledger.ingestSituation(rec, {
      nearShopPlaceIds: ["door:reservoir.lil-jays"],
      winnerId: "street:a",
      loserId: "street:b",
    });
    expect(pkt).not.toBeNull();

    // Only real unobstructed LOS witnesses hold hop-0 word (not someone behind a wall).
    expect(pkt!.carriers["street:wit1"]?.hops).toBe(0);
    expect(pkt!.carriers["quanny"]?.hops).toBe(0);
    expect(pkt!.carriers["street:behind-wall"]).toBeUndefined();

    // Person-to-person hops: witness -> listener 1 (hop 1) -> listener 2 (hop 2, distorted) -> named NPC (hop 3).
    const nowMin = toCampaignMinutes(1, 785);
    expect(ledger.spreadBetween("street:wit1", "look:303", false, nowMin)).toBe(1);
    expect(pkt!.carriers["look:303"]?.hops).toBe(1);
    expect(pkt!.carriers["look:303"]?.distorted).toBe(false);

    expect(ledger.spreadBetween("look:303", "look:404", false, nowMin + 2)).toBe(1);
    expect(pkt!.carriers["look:404"]?.hops).toBe(2);
    expect(pkt!.carriers["look:404"]?.distorted).toBe(true);

    expect(ledger.spreadBetween("look:404", "dizzy", true, nowMin + 4)).toBe(1);
    expect(pkt!.carriers["dizzy"]?.hops).toBe(3);
    expect(pkt!.hopCount).toBe(3);

    // Bridged into InformationPropagationEngine for named NPCs, strictly in streetWordOnly mode:
    const quannyRumors = sim.informationPropagation.getNpcKnownRumors("quanny");
    const dizzyRumors = sim.informationPropagation.getNpcKnownRumors("dizzy");
    expect(quannyRumors.some((r) => r.sourceEventId === rec.id && r.streetWordOnly)).toBe(true);
    expect(dizzyRumors.some((r) => r.sourceEventId === rec.id && r.streetWordOnly)).toBe(true);

    // Advance sim so LivingBlockSim runs InformationPropagationEngine.propagateStep — STILL zero leak to feed/news!
    let nextState = state;
    for (let i = 0; i < 60; i++) {
      nextState = advanceActiveTime(nextState, 500);
      sim.updateWithClock(0.5, worldTime(nextState));
    }
    expect(sim.informationPropagation.getActivityFeed().length, "unseen street word must never enter activityFeed").toBe(feedBefore);
    expect(sim.informationPropagation.getNews().length, "unseen street word must never enter news").toBe(newsBefore);
  });

  it("empties corners and raises block detours for hours after shots or fights, then cools off cleanly", () => {
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 8080 });
    const corner = { x: 79.1, z: -219.1 }; // Mason St Frontline
    const startMin = toCampaignMinutes(1, 14 * 60);

    // Baseline before gunfire: low aftermath heat, zero corner suppression.
    expect(crowd.wordLedger.evaluateAftermathHeatAt(corner.x, corner.z, startMin)).toBe(0);
    expect(crowd.wordLedger.cornerSuppressionAt(corner.x, corner.z, startMin)).toBe(0);

    // Gunfire on the corner empties it for 14 in-game hours.
    crowd.wordLedger.ingestGunfire({
      sourceId: "shots:1:test",
      hood: "nawf",
      zone: "nawf",
      blockId: "nawf:frontline-mason",
      blockLabel: "Mason St Frontline",
      x: corner.x,
      z: corner.z,
      day: 1,
      minuteOfDay: 14 * 60,
      witnesses: [{ id: "street:w1", isNamed: false, look: 55 }],
    });

    // Compare opening scene occupancy on that corner calm vs 1 hour after shots:
    const calmCrowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 8080, enableSituations: false });
    const atOneHour = {
      player: corner,
      seen: () => true,
      targetCount: 45,
      hourOfDay: 15,
      day: 1,
      minuteOfDay: 15 * 60,
      danger: null,
    };
    calmCrowd.step(0, atOneHour);
    crowd.step(0, atOneHour);

    const oneHourLater = toCampaignMinutes(1, 15 * 60);
    expect(crowd.wordLedger.evaluateAftermathHeatAt(corner.x, corner.z, oneHourLater)).toBeGreaterThan(0.35);
    expect(crowd.wordLedger.cornerSuppressionAt(corner.x, corner.z, oneHourLater)).toBeGreaterThan(0.7);
    expect(crowd.dangerField.evaluateAt(corner.x, corner.z, 15).localHeat).toBeGreaterThan(0.35);

    const countCornerPeople = (simCrowd: StreetCrowdSim) =>
      simCrowd
        .getScenes()
        .filter((s) => s.kind === "hang" || s.kind === "dice" || s.kind === "stoop" || s.kind === "barrel")
        .reduce((sum, s) => sum + s.people.length, 0);
    expect(countCornerPeople(calmCrowd)).toBeGreaterThan(0);
    expect(countCornerPeople(crowd), "hot corner should empty casual scenes for hours").toBeLessThan(
      countCornerPeople(calmCrowd),
    );

    // 16 hours later (next morning): aftermath expires and corner cools off completely.
    const nextMorning = toCampaignMinutes(2, 6 * 60);
    crowd.wordLedger.pruneExpired(nextMorning);
    expect(crowd.wordLedger.evaluateAftermathHeatAt(corner.x, corner.z, nextMorning)).toBe(0);
    expect(crowd.wordLedger.cornerSuppressionAt(corner.x, corner.z, nextMorning)).toBe(0);
  });

  it("steers timid regulars away from a shop when trouble hits the door or rough crews post up outside (unnamed and named)", () => {
    const ledger = new StreetWordLedger();
    const nowMin = toCampaignMinutes(1, 13 * 60);

    // 1. Live rough loiterers outside Ms. Tonya's Beauty Supply deter elders & timid shoppers, not hustlers.
    const pressure = new Map<string, number>([["door:res-store-beauty-supply", 0.85]]);
    ledger.updateLiveShopPressure(pressure, () => "reservoir:blocc-boy", nowMin);

    const elderAvoid = ledger.shopAvoidanceFor(
      "door:res-store-beauty-supply",
      { id: "street:elder", isNamed: false, kind: "elder", affiliation: null, boldness: 0.2 },
      nowMin,
    );
    const shopperAvoid = ledger.shopAvoidanceFor(
      "door:res-store-beauty-supply",
      { id: "street:shop", isNamed: false, kind: "shopper", affiliation: null, boldness: 0.35 },
      nowMin,
    );
    const hustlerAvoid = ledger.shopAvoidanceFor(
      "door:res-store-beauty-supply",
      { id: "street:hustler", isNamed: false, kind: "hustler", affiliation: null, boldness: 0.85 },
      nowMin,
    );
    expect(elderAvoid).toBeGreaterThan(0.75);
    expect(shopperAvoid).toBeGreaterThan(0.68);
    expect(hustlerAvoid).toBeLessThan(0.2);

    // 2. Live crowd check: heavy trouble outside Lil Jay's Market slashes visits compared to a calm afternoon.
    const calmCrowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 4040, enableSituations: false });
    const hotCrowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 4040, enableSituations: false });
    hotCrowd.wordLedger.ingestSituation(makeSampleSituation({ outcome: "hands" }), {
      nearShopPlaceIds: ["door:reservoir.lil-jays"],
      winnerId: "street:a",
      loserId: "street:b",
    });

    const at = { player: { x: 0, z: 6 }, seen: () => true, targetCount: 55, hourOfDay: 13, day: 1, minuteOfDay: 13 * 60, danger: null };
    calmCrowd.step(0, at);
    hotCrowd.step(0, at);
    for (let t = 0; t < 15 * 240; t++) {
      calmCrowd.step(1 / 15, at);
      hotCrowd.step(1 / 15, at);
    }
    const calmVisits = calmCrowd.smartRegistry.getStats("door:reservoir.lil-jays")?.visitsToday ?? 0;
    const hotVisits = hotCrowd.smartRegistry.getStats("door:reservoir.lil-jays")?.visitsToday ?? 0;
    expect(calmVisits).toBeGreaterThan(3);
    expect(hotVisits, "trouble at the door should drive regulars away from Lil Jay's").toBeLessThan(calmVisits);
  });

  it("remembers personal fallout for 1-3 days: cautious/losing side avoids, bold rival re-escalates", () => {
    const ledger = new StreetWordLedger();
    const rec = makeSampleSituation({ outcome: "hands" });
    ledger.ingestSituation(rec, { winnerId: "street:a", loserId: "street:b" });

    const keyA = streetPersonMemoryKey("street:a", false, 111);
    const keyB = streetPersonMemoryKey("street:b", false, 222);
    const nextDayMin = toCampaignMinutes(2, 12 * 60);

    // Loser with moderate/low boldness keeps their distance the next day.
    const cautiousRx = ledger.falloutReaction(keyB, keyA, 0.42, null, nextDayMin);
    expect(cautiousRx.mode).toBe("avoid");

    // Bold winner / hot-headed rival does NOT back off and feeds high extraPairTension.
    const boldRx = ledger.falloutReaction(keyA, keyB, 0.78, "blocks", nextDayMin);
    expect(boldRx.mode).toBe("confront");
    expect(ledger.pairFalloutTension(keyA, 0.78, "blocks", keyB, 0.42, null, nextDayMin)).toBeGreaterThan(0.4);

    // After 4 days, the fallout expires cleanly.
    const dayFiveMin = toCampaignMinutes(5, 12 * 60);
    expect(ledger.falloutReaction(keyB, keyA, 0.42, null, dayFiveMin).mode).toBe("none");
    expect(ledger.pairFalloutTension(keyA, 0.78, "blocks", keyB, 0.42, null, dayFiveMin)).toBe(0);
  });

  it("persists street word, corner aftermath, shop avoidance, and fallout cleanly across save/reload with zero duplicates", () => {
    let state = newGame("WordSave", "reservoir", 88, { openCity: true });
    state = advanceActiveTime(state, 180_000); // midday
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    const ledger = sim.getStreetWordLedger();
    const wt = worldTime(state);

    ledger.ingestSituation(
      makeSampleSituation({ startedDay: wt.day, startedMinute: wt.minuteOfDay, endedDay: wt.day, endedMinute: wt.minuteOfDay }),
      { nearShopPlaceIds: ["door:reservoir.lil-jays"], winnerId: "street:a", loserId: "street:b" },
    );
    ledger.spreadBetween("street:wit1", "look:777", false, toCampaignMinutes(wt.day, wt.minuteOfDay));

    const saved = withSimulationSnapshot(state, extractSimSnapshot(sim));
    const reloaded = reconcileSimFromCampaign(saved, { navMap: RESERVOIR_NAV_MAP });
    expect(reloaded.restoredFromSnapshot).toBe(true);

    const rl = reloaded.sim.getStreetWordLedger();
    expect(rl.getPackets().length).toBe(1);
    expect(rl.getPackets()[0]!.carriers["look:777"]?.hops).toBe(1);
    expect(rl.getBlockAftermath().length).toBe(1);
    expect(rl.getShopAvoidance().length).toBe(1);
    expect(rl.getFalloutRecords().length).toBe(1);

    // Re-ingesting the same situation ID after reload must not duplicate.
    rl.ingestSituation(
      makeSampleSituation({ startedDay: wt.day, startedMinute: wt.minuteOfDay, endedDay: wt.day, endedMinute: wt.minuteOfDay }),
      { nearShopPlaceIds: ["door:reservoir.lil-jays"] },
    );
    expect(rl.getPackets().length).toBe(1);
    expect(rl.getFalloutRecords().length).toBe(1);
  });

  it("recovers shop customer volume with street scenes active (>= 80% of no-scenes baseline)", () => {
    const spots = [
      { pos: { x: 0, z: 6 }, hour: 12 },
      { pos: { x: 245, z: 8 }, hour: 14 },
    ] as const;

    let noScenesTotal = 0;
    let withScenesTotal = 0;

    for (const s of spots) {
      const noSc = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 4040, scenes: [], enableSituations: false });
      const withSc = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 4040, enableSituations: false });
      const at = { player: s.pos, seen: () => true, targetCount: 55, hourOfDay: s.hour, day: 1, minuteOfDay: s.hour * 60, danger: null };
      noSc.step(0, at);
      withSc.step(0, at);
      for (let t = 0; t < 10 * 240; t++) {
        noSc.step(1 / 10, at);
        withSc.step(1 / 10, at);
      }
      for (const p of DEFAULT_CITY_PLACE_INDEX.places) {
        if (p.role === "shop" || p.role === "food" || p.role === "service") {
          noScenesTotal += noSc.smartRegistry.getStats(p.id)?.visitsToday ?? 0;
          withScenesTotal += withSc.smartRegistry.getStats(p.id)?.visitsToday ?? 0;
        }
      }
    }

    expect(noScenesTotal).toBeGreaterThan(60);
    expect(withScenesTotal / noScenesTotal, "shop visits with scenes active should recover >= 80% of baseline").toBeGreaterThanOrEqual(0.8);
  });
});
