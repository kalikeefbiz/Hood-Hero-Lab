import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { worldTime } from "../core/TimeSystem";
import {
  BlockDangerField,
  DEFAULT_TURF_BLOCKS,
  DANGER_AVOID_THRESHOLD,
  isOrdinaryCivilianKind,
  reconcileSimFromCampaign,
  selectStreetDisputePair,
  StreetCrowdSim,
  touchesStreetObstacle,
  type StreetPerson,
  type TurfBlock,
} from "../sim";
import { WALLS } from "../strip/cityMap";
import { PASSERSBY_NAV_MAP, RESERVOIR_NAV_MAP } from "../strip/navMap";
import { storyPostObligations } from "../strip/storyPosts";

function sampleKinds(
  x: number,
  z: number,
  hourOfDay: number,
  minutes = 2,
  onlyBlockId?: string,
): Record<string, number> {
  const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 20261228 });
  const player = { x, z };
  const seen = () => true;
  crowd.step(0, { player, seen, targetCount: 55, hourOfDay, danger: null });
  const counts: Record<string, number> = {};
  const steps = Math.round(minutes * 60 * 15);
  for (let t = 0; t < steps; t++) {
    const people = crowd.step(1 / 15, { player, seen, targetCount: 55, hourOfDay, danger: null });
    if (t % 15 !== 0) continue;
    for (const p of people) {
      if (onlyBlockId && p.provenance?.blockId !== onlyBlockId) continue;
      counts[p.kind] = (counts[p.kind] ?? 0) + 1;
    }
  }
  return counts;
}

describe("G6 Stage 3 — You can tell which hood you are in from the people", () => {
  it("gives every hood and micro-street a recognizable demographic makeup and never spawns unnamed police", () => {
    const downtownDay = sampleKinds(106, 0, 11, 1.5);
    const rioDay = sampleKinds(236, 8, 15, 1.5);
    const southEvening = sampleKinds(100, 248, 20, 1.5);
    const lilBitEvening = sampleKinds(-18, 8, 20, 1.5, "res:lil-bit");
    const dirtyMoneyDay = sampleKinds(-18, -87, 13, 1.5, "res:dirty-money");
    const nawfDay = sampleKinds(74, -225, 14, 1.5);

    // Police presence belongs strictly to Vesper's roster, never unnamed crowd spawns.
    for (const mix of [downtownDay, rioDay, southEvening, lilBitEvening, dirtyMoneyDay, nawfDay]) {
      expect(mix.police ?? 0).toBe(0);
    }

    const total = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
    const share = (m: Record<string, number>, ...keys: string[]) =>
      keys.reduce((s, k) => s + (m[k] ?? 0), 0) / Math.max(1, total(m));

    // Downtown daytime: commuters, workers, shoppers dominate; zero gang corner-posting.
    expect(share(downtownDay, "commuter", "worker", "shopper")).toBeGreaterThan(0.75);
    expect(share(downtownDay, "blocks", "backstreet", "angels", "blips", "muds")).toBe(0);

    // Rio Gabriel: Angels present alongside public family life (residents, elders, shoppers).
    expect(rioDay.angels ?? 0).toBeGreaterThan(0);
    expect(share(rioDay, "resident", "elder", "shopper", "youth")).toBeGreaterThan(0.55);

    // Southside evening: Back Street + hustlers + unhoused visibly present.
    expect(southEvening.backstreet ?? 0).toBeGreaterThan(0);
    expect((southEvening.hustler ?? 0) + (southEvening.unhoused ?? 0)).toBeGreaterThan(0);

    // Micro-street grain inside The Reservoir: Lil Bit Lane (link-up) is markedly rougher than Dirty Money Dr (homes).
    expect(share(lilBitEvening, "blocks", "hustler")).toBeGreaterThan(
      share(dirtyMoneyDay, "blocks", "hustler") * 2,
    );
    expect(share(dirtyMoneyDay, "resident", "elder", "shopper", "worker", "youth", "commuter")).toBeGreaterThan(0.70);

    // The Nawf frontline shows both Blips and Mudgang alongside commuters/hustlers.
    expect((nawfDay.blips ?? 0) + (nawfDay.muds ?? 0)).toBeGreaterThan(0);
  });

  it("keeps Nawf turf swappable in one data table and respects live faction diplomacy", () => {
    const field = new BlockDangerField();
    // Default layout: Blips NW projects, Mudgang Freeman Blvd.
    expect(field.getBlockAt(-40, -280).controller).toBe("blips");
    expect(field.getBlockAt(10, -160).controller).toBe("muds");

    // Under active_warfare, Blips treat Mudgang turf as hostile (Infinity route cost).
    const blipOnMuds = field.evaluatePersonSafety(
      { kind: "blips", affiliation: "blips", homeBlockId: "nawf:blips-west", workBlockId: null, visitTieBlockId: null },
      10,
      -160,
      14,
    );
    expect(blipOnMuds.allowedForCasual).toBe(false);
    expect(blipOnMuds.routeCostMultiplier).toBe(Infinity);

    // Downtown: gang members keep a low profile (cannot post up).
    const blipDowntown = field.evaluatePersonSafety(
      { kind: "blips", affiliation: "blips", homeBlockId: "nawf:blips-west", workBlockId: null, visitTieBlockId: null },
      106,
      0,
      14,
    );
    expect(blipDowntown.allowedForCasual).toBe(true);
    expect(blipDowntown.canPostUp).toBe(false);

    // Live diplomacy change: if Blips & Mudgang cool to friendly_neutrality, hostility lifts immediately.
    field.setResolvers((a, b) =>
      (a === "blips" && b === "muds") || (a === "muds" && b === "blips") ? "friendly_neutrality" : undefined,
    );
    const cooled = field.evaluatePersonSafety(
      { kind: "blips", affiliation: "blips", homeBlockId: "nawf:blips-west", workBlockId: null, visitTieBlockId: null },
      10,
      -160,
      14,
    );
    expect(cooled.allowedForCasual).toBe(true);
    expect(cooled.canPostUp).toBe(false);
    expect(Number.isFinite(cooled.routeCostMultiplier)).toBe(true);

    // Swapping turf data in one array immediately moves block control without code changes.
    const swapped: TurfBlock[] = DEFAULT_TURF_BLOCKS.map((b) =>
      b.id === "nawf:blips-west" ? { ...b, controller: "muds" } : b,
    );
    field.setTurfBlocks(swapped);
    expect(field.getBlockAt(-40, -280).controller).toBe("muds");
  });

  it("models local moving danger (hours + decaying incidents), keeps unaffiliated civilians without a tie off hot blocks, and reads identically with or without police", () => {
    const field = new BlockDangerField();
    // Same quiet block is calmer by day than after a local shooting, and cools back down over time.
    const calmDay = field.evaluateAt(-18, -87, 13);
    expect(calmDay.isDangerous).toBe(false);

    field.recordIncident(-18, -87, "high", "shots fired on Dirty Money");
    const hotNow = field.evaluateAt(-18, -87, 13);
    expect(hotNow.danger).toBeGreaterThan(calmDay.danger + 0.35);
    expect(hotNow.isDangerous).toBe(true);
    // Another district stays calm — danger is local, not citywide.
    expect(field.evaluateAt(106, 0, 13).localHeat).toBe(0);

    // Decay over time clears the local spike.
    field.advanceClock(200);
    const cooled = field.evaluateAt(-18, -87, 13);
    expect(cooled.localHeat).toBe(0);
    expect(cooled.danger).toBeCloseTo(calmDay.danger, 3);

    // Unaffiliated resident WITH a home tie on a hot frontline block is allowed; without a tie is steered away.
    const masonDay = field.evaluateAt(74, -225, 22);
    expect(masonDay.danger).toBeGreaterThanOrEqual(DANGER_AVOID_THRESHOLD);

    const noTie = field.evaluatePersonSafety(
      { kind: "resident", affiliation: null, homeBlockId: "res:dirty-money", workBlockId: null, visitTieBlockId: null },
      74,
      -225,
      22,
    );
    expect(noTie.hasTie).toBe(false);
    expect(noTie.allowedForCasual).toBe(false);
    expect(noTie.routeCostMultiplier).toBeGreaterThan(5);
    expect(noTie.hurry).toBe(true);

    const localResident = field.evaluatePersonSafety(
      { kind: "resident", affiliation: null, homeBlockId: masonDay.block.id, workBlockId: null, visitTieBlockId: null },
      74,
      -225,
      22,
    );
    expect(localResident.hasTie).toBe(true);
    expect(localResident.allowedForCasual).toBe(true);
    expect(localResident.routeCostMultiplier).toBe(1);

    // On a live hot block at 23:00, every ordinary unaffiliated person present either has a local tie or is hurrying/detouring.
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 303 });
    const player = { x: 74, z: -225 };
    crowd.step(0, { player, seen: () => true, targetCount: 45, hourOfDay: 23, danger: null });
    let casualNoReason = 0;
    for (let t = 0; t < 15 * 45; t++) {
      const people = crowd.step(1 / 15, { player, seen: () => true, targetCount: 45, hourOfDay: 23, danger: null });
      if (t % 15 !== 0) continue;
      for (const p of people) {
        if (!isOrdinaryCivilianKind(p.kind)) continue;
        const r = crowd.dangerField.evaluateAt(p.x, p.z, 23);
        if (!r.isDangerous) continue;
        const hurrying = p.doing === "flee" || Boolean(p.provenance?.reason?.includes("avoid") || p.provenance?.reason?.includes("detour") || p.provenance?.reason?.includes("calmer"));
        if (!p.provenance?.hasLocalTie && !hurrying) casualNoReason++;
      }
    }
    expect(casualNoReason).toBe(0);

    // Roughness & turf read the exact same with an officer standing right on the corner vs. absent.
    const beforeOfficer = crowd.dangerField.evaluateAt(74, -225, 23);
    crowd.step(1 / 15, {
      player,
      seen: () => true,
      targetCount: 45,
      hourOfDay: 23,
      extraBodies: [{ id: "officer-test-1", kind: "police", x: 74, z: -225 }],
    });
    const withOfficer = crowd.dangerField.evaluateAt(74, -225, 23);
    expect(withOfficer.danger).toBeCloseTo(beforeOfficer.danger, 5);
    expect(withOfficer.controller).toBe(beforeOfficer.controller);
  });

  it("reacts to a live street fight (onlookers watch, cautious people steer clear, street settles) and clears corners when police patrol passes", () => {
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 555 });
    const player = { x: -18, z: 8 }; // Lil Bit Lane evening
    const seen = () => true;
    crowd.step(0, { player, seen, targetCount: 50, hourOfDay: 20, danger: null });
    for (let t = 0; t < 30 * 6; t++) {
      crowd.step(1 / 30, { player, seen, targetCount: 50, hourOfDay: 20, danger: null });
    }

    const active = crowd.getStreetPeople();
    const fighterA = active[0]!;
    const fighterB = active.find((p) => p.id !== fighterA.id && !fighterA.withIds?.includes(p.id))!;
    const fight = { ids: [fighterA.id, fighterB.id] as const, x: player.x, z: player.z };

    let sawWatchers = 0;
    let sawAvoiders = 0;
    let wallHits = 0;
    let furnitureHits = 0;
    for (let t = 0; t < 30 * 5; t++) {
      const people = crowd.step(1 / 30, { player, seen, targetCount: 50, hourOfDay: 20, fight });
      for (const p of people) {
        if (p.provenance?.reason === "watching a street fight") sawWatchers++;
        if (p.provenance?.reason === "steering clear of a street fight") sawAvoiders++;
        if (WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1)) wallHits++;
        if (touchesStreetObstacle(p.x, p.z, 0.22)) furnitureHits++;
      }
    }
    expect(sawWatchers + sawAvoiders, "crowd must react to an active street fight").toBeGreaterThan(20);
    expect(wallHits).toBe(0);
    expect(furnitureHits).toBe(0);

    // After the fight clears, watchers settle back into normal trips.
    for (let t = 0; t < 30 * 6; t++) {
      crowd.step(1 / 30, { player, seen, targetCount: 50, hourOfDay: 20, fight: null });
    }
    const stillWatching = crowd
      .getStreetPeople()
      .filter((p) => p.provenance?.reason === "watching a street fight");
    expect(stillWatching.length).toBe(0);

    // Patrol corner-clearing: place an officer right next to a hustler and verify they drift off the corner.
    const hustler = crowd.getStreetPeople().find((p) => p.kind === "hustler");
    expect(hustler, "Lil Bit Lane evening should include hustlers").toBeDefined();
    let sawDrift = false;
    for (let t = 0; t < 30 * 4; t++) {
      const people = crowd.step(1 / 30, {
        player,
        seen,
        targetCount: 50,
        hourOfDay: 20,
        extraBodies: [{ id: "officer-1A", x: hustler!.x + 2, z: hustler!.z }],
      });
      if (people.some((p) => p.provenance?.reason === "drifting off the corner as police pass")) {
        sawDrift = true;
      }
    }
    expect(sawDrift).toBe(true);
  });

  it("never picks walking friends, elders, youth, or police in selectStreetDisputePair and prioritizes rivals and hustler corner clashes", () => {
    const field = new BlockDangerField();
    const mk = (
      id: string,
      kind: StreetPerson["kind"],
      x: number,
      z: number,
      withIds?: string[],
    ): StreetPerson => ({
      id,
      kind,
      look: 1,
      x,
      z,
      heading: 0,
      speed: 1.2,
      doing: "walk",
      withIds,
    });

    // Two friends walking side-by-side must NEVER be picked to fight each other.
    const friendsOnly = [
      mk("street:1", "hustler", -18, 8, ["street:2"]),
      mk("street:2", "hustler", -17, 8, ["street:1"]),
      mk("street:3", "elder", -16.5, 8),
      mk("street:4", "youth", -16, 8),
    ];
    expect(selectStreetDisputePair(friendsOnly, field, 22, { x: -18, z: 8 })).toBeNull();

    // Rivals on a contested Nawf block beat two ordinary strangers nearby.
    const mixed = [
      mk("street:10", "resident", 74, -225),
      mk("street:11", "worker", 75, -225),
      mk("street:12", "blips", 78, -225),
      mk("street:13", "muds", 79, -225),
    ];
    const picked = selectStreetDisputePair(mixed, field, 15, { x: 76, z: -225 });
    expect(picked).not.toBeNull();
    expect(new Set([picked!.a.id, picked!.b.id])).toEqual(new Set(["street:12", "street:13"]));
    expect(picked!.reason).toContain("rival");

    // 20-minute live check: selectStreetDisputePair never picks a friend pair across 20 simulated minutes.
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 20261229, dangerField: field });
    const player = { x: -18, z: 8 };
    crowd.step(0, { player, seen: () => true, targetCount: 55, hourOfDay: 21, danger: null });
    let friendFights = 0;
    let reasonedFights = 0;
    for (let t = 0; t < 1200; t++) {
      // 1-second steps (10 x 0.1 s) over 20 simulated minutes
      const people = crowd.step(0.1, { player, seen: () => true, targetCount: 55, hourOfDay: 21, danger: null });
      if (t % 10 !== 0) continue;
      const cand = selectStreetDisputePair(people, field, 21, player);
      if (!cand) continue;
      reasonedFights++;
      if (cand.a.withIds?.includes(cand.b.id) || cand.b.withIds?.includes(cand.a.id)) {
        friendFights++;
      }
    }
    expect(friendFights).toBe(0);
    expect(reasonedFights).toBeGreaterThan(0);

    // LivingBlockSim wires live BlockDangerField into getBlockDangerAt and triggerDisturbance.
    const state = newGame("Stage3", "reservoir", 77, { openCity: true });
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    sim.setNarrativeObligations(storyPostObligations(sim.profiles, state));
    const beforeDist = sim.getBlockDangerAt(-18, -87, 12);
    sim.triggerDisturbance({ kind: "commotion", x: -18, z: -87, radius: 14, remainingSec: 10, label: "Shots on Dirty Money" });
    sim.updateWithClock(0.05, worldTime(state));
    const afterDist = sim.getBlockDangerAt(-18, -87, 12);
    expect(afterDist.localHeat).toBeGreaterThan(0.4);
    expect(afterDist.danger).toBeGreaterThan(beforeDist.danger);
  });

  it("lets crews hold their corners, and one crew never fights itself", () => {
    const crowd = new StreetCrowdSim({ seed: 3 });
    const at = { player: { x: 60, z: 248 }, seen: (x: number) => x > 60, targetCount: 60, hourOfDay: 20, danger: null };
    crowd.step(0, at);
    let crew = 0, posted = 0;
    for (let t = 0; t < 30 * 120; t++) for (const p of crowd.step(1 / 30, at)) {
      if (p.kind === "backstreet" || p.kind === "hustler") { crew++; if (p.doing === "post_up") posted++; }
      else if (p.kind !== "youth") expect(p.doing).not.toBe("post_up");
    }
    expect(posted / crew).toBeGreaterThan(0.15);
    expect(posted / crew).toBeLessThan(0.7);

    const one = (id: string, kind: StreetPerson["kind"], x: number): StreetPerson => ({ id, kind, look: 1, x, z: -225, heading: 0, speed: 1, doing: "walk" });
    const pick = (a: StreetPerson["kind"], b: StreetPerson["kind"]) =>
      selectStreetDisputePair([one("a", a, 74), one("b", b, 75)], new BlockDangerField(), 23, { x: 74, z: -225 });
    expect(pick("muds", "muds")).toBeNull();
    expect(pick("muds", "blips")).not.toBeNull();
  });
});
