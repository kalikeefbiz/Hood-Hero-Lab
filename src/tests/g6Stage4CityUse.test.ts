import { describe, expect, it } from "vitest";
import { CYCLE_MS } from "../content/worldClock";
import { newGame } from "../core/Simulation";
import { advanceActiveTime, worldTime } from "../core/TimeSystem";
import {
  classifySmartOffer,
  DEFAULT_CITY_PLACE_INDEX,
  HERO_BUSINESSES,
  NAWF_STATION_COORDS,
  reconcileSimFromCampaign,
  SmartPlaceRegistry,
  StreetCrowdSim,
  touchesStreetObstacle,
} from "../sim";
import { WALLS } from "../strip/cityMap";
import { PASSERSBY_NAV_MAP, RESERVOIR_NAV_MAP } from "../strip/navMap";
import { storyPostObligations } from "../strip/storyPosts";

describe("G6 Stage 4 — They use the city (shops, food, benches, and the train)", () => {
  it("advertises Hero NPC businesses, walkable benches, and new places automatically via smart objects", () => {
    const reg = new SmartPlaceRegistry();
    expect(reg.heroOffers.length).toBe(Object.keys(HERO_BUSINESSES).length);
    expect(reg.getOffer("door:reservoir.lil-jays")?.ownerId).toBe("mr-lewis");
    expect(reg.getOffer("door:res-store-barber")?.ownerId).toBe("unc-ray");
    expect(reg.getOffer("door:res-store-beauty-supply")?.ownerId).toBe("ms-tonya");
    expect(reg.getOffer("door:res-store-auto")?.ownerId).toBe("reggie-auto");
    expect(reg.getOffer("door:reservoir.pawn")?.ownerId).toBe("nell-price");

    // Walkable benches from NORTH_BENCHES stay strictly clear of walls and street furniture.
    expect(reg.benchSeats.length).toBeGreaterThan(50);
    for (const s of reg.benchSeats) {
      expect(WALLS.some((w) => s.x > w.x0 - 0.22 && s.x < w.x1 + 0.22 && s.z > w.z0 - 0.22 && s.z < w.z1 + 0.22)).toBe(false);
      expect(touchesStreetObstacle(s.x, s.z, 0.22)).toBeNull();
    }

    // Adding a brand-new place works automatically without any new NPC code.
    const customOffer = classifySmartOffer({
      id: "door:custom.bakery",
      navNodeId: "door:custom.bakery",
      hood: "reservoir",
      role: "food",
      label: "Corner Bakery & Deli",
      canEnter: true,
      x: 0,
      z: 0,
      doorX: 0,
      doorZ: -0.5,
      facing: 0,
      openHour: 7,
      closeHour: 19,
    });
    expect(customOffer.needs).toContain("food");
    expect(customOffer.postExitCarry).toBe("eat");

    // Owner relationship affinity shapes who visits a Hero business.
    const lilJays = reg.getOffer("door:reservoir.lil-jays")!;
    reg.setResolvers((actorId, ownerId) => {
      if (actorId === "enemy" && ownerId === "mr-lewis") return -0.6;
      if (actorId === "regular" && ownerId === "mr-lewis") return 0.7;
      return 0;
    });
    const enemyScore = reg.scoreOffer(lilJays, {
      actorId: "enemy",
      desiredNeeds: ["groceries", "food"],
      hourOfDay: 13,
      distance: 25,
    });
    const regularScore = reg.scoreOffer(lilJays, {
      actorId: "regular",
      desiredNeeds: ["groceries", "food"],
      hourOfDay: 13,
      distance: 25,
    });
    expect(enemyScore).toBe(-Infinity);
    expect(regularScore).toBeGreaterThan(20);
  });

  it("brings real daytime customers to Lil Jay's Market (with carry/eat & waiting turns) and closes at night", () => {
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 4040 });
    const player = { x: 0, z: 6 }; // Standing outside Lil Jay's Market
    const seen = () => true;
    crowd.step(0, { player, seen, targetCount: 55, hourOfDay: 12, danger: null });

    let sawCarryOrEat = 0;
    let wallHits = 0;
    let furnitureHits = 0;
    for (let t = 0; t < 15 * 240; t++) {
      const people = crowd.step(1 / 15, { player, seen, targetCount: 55, hourOfDay: 12, danger: null });
      if (t % 5 !== 0) continue;
      for (const p of people) {
        if (p.doing === "carry" || p.doing === "eat") sawCarryOrEat++;
        if (WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1)) wallHits++;
        if (touchesStreetObstacle(p.x, p.z, 0.22)) furnitureHits++;
      }
    }

    const lilJaysStats = crowd.smartRegistry.getStats("door:reservoir.lil-jays")!;
    // One afternoon varies between 3 and 14 customers with the seed, so two are counted.
    const another = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 4041 });
    for (let t = 0; t < 15 * 240; t++) another.step(1 / 15, { player, seen, targetCount: 55, hourOfDay: 12, danger: null });
    const visits = lilJaysStats.visitsToday + another.smartRegistry.getStats("door:reservoir.lil-jays")!.visitsToday;
    expect(visits, "Lil Jay's must draw real daytime customers").toBeGreaterThan(7);
    expect(sawCarryOrEat, "shoppers should emerge carrying groceries or eating").toBeGreaterThan(0);
    expect(wallHits).toBe(0);
    expect(furnitureHits).toBe(0);

    // Verify queue behavior when a shop is full: fill all 5 slots at Lil Jay's and verify 6th joins queue.
    const reg = new SmartPlaceRegistry();
    for (let i = 0; i < 5; i++) {
      expect(reg.tryEnter("door:reservoir.lil-jays", `c${i}`)).toBe(true);
    }
    expect(reg.isAtCapacity("door:reservoir.lil-jays")).toBe(true);
    expect(reg.tryEnter("door:reservoir.lil-jays", "c5")).toBe(false);
    expect(reg.joinQueue("door:reservoir.lil-jays", "c5")).toBe(0);
    reg.leave("c0", "door:reservoir.lil-jays");
    // Head of queue now enters cleanly.
    expect(reg.tryEnter("door:reservoir.lil-jays", "c5")).toBe(true);
    expect(reg.getQueueLength("door:reservoir.lil-jays")).toBe(0);

    // Closed at 23:30: Lil Jay's score drops to -Infinity.
    const lilOffer = reg.getOffer("door:reservoir.lil-jays")!;
    expect(
      reg.scoreOffer(lilOffer, {
        actorId: "street:night",
        look: 7,
        desiredNeeds: ["groceries", "food"],
        hourOfDay: 23.5,
        distance: 20,
      }),
    ).toBe(-Infinity);
  });

  it("draws customers to Blocc Boy Blvd Hero shops and lets people browse stalls and sit in parks", () => {
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 4141 });
    const player = { x: -14, z: 49 }; // Blocc Boy Blvd (Unc Ray's Barbershop & Ms. Tonya's Beauty Supply)
    crowd.step(0, { player, seen: () => true, targetCount: 55, hourOfDay: 13, danger: null });
    for (let t = 0; t < 15 * 240; t++) {
      crowd.step(1 / 15, { player, seen: () => true, targetCount: 55, hourOfDay: 13, danger: null });
    }
    const barberVisits = crowd.smartRegistry.getStats("door:res-store-barber")?.visitsToday ?? 0;
    const beautyVisits = crowd.smartRegistry.getStats("door:res-store-beauty-supply")?.visitsToday ?? 0;
    expect(barberVisits + beautyVisits, "Unc Ray's and Ms. Tonya's must attract real customers").toBeGreaterThan(2);

    // Outdoor park / plaza sitting & market stall browsing on Cerveza Blvd / Rio Gabriel.
    const rioCrowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 4242 });
    const rioPlayer = { x: 245, z: 8 };
    rioCrowd.step(0, { player: rioPlayer, seen: () => true, targetCount: 55, hourOfDay: 14, danger: null });
    let sawOutdoorUse = 0;
    let rioWallHits = 0;
    for (let t = 0; t < 15 * 180; t++) {
      const people = rioCrowd.step(1 / 15, { player: rioPlayer, seen: () => true, targetCount: 55, hourOfDay: 14, danger: null });
      if (t % 5 !== 0) continue;
      for (const p of people) {
        if (p.doing === "sit" || p.doing === "browse" || p.doing === "eat" || p.doing === "carry") {
          sawOutdoorUse++;
        }
        if (WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1)) rioWallHits++;
      }
    }
    expect(sawOutdoorUse, "Rio Gabriel plaza/market/taqueria should show sit/browse/eat/carry").toBeGreaterThan(10);
    expect(rioWallHits).toBe(0);
  });

  it("runs two-way Nawf Ave Station train commuters up and down the stairs (off-map rail, zero collisions)", () => {
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 4343 });
    const player = { x: NAWF_STATION_COORDS.x - 10, z: NAWF_STATION_COORDS.z + 6 };
    // Looking down Nawf Avenue, with the platform out of view: nobody may come or go on camera.
    const seen = (x: number) => x < NAWF_STATION_COORDS.x - 14;
    crowd.step(0, { player, seen, targetCount: 50, hourOfDay: 8, danger: null });

    let sawElevatedBoard = 0;
    let sawStairClimbOrDescend = 0;
    let wallHits = 0;
    let furnHits = 0;

    for (let t = 0; t < 15 * 240; t++) {
      const people = crowd.step(1 / 15, { player, seen, targetCount: 50, hourOfDay: 8, danger: null });
      if (t % 5 !== 0) continue;
      for (const p of people) {
        if ((p.y ?? 0) > 6.0 && p.doing === "board") sawElevatedBoard++;
        if ((p.y ?? 0) > 0.5 && (p.y ?? 0) < 6.4 && p.speed > 0.2) sawStairClimbOrDescend++;
        if (WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1)) wallHits++;
        if (touchesStreetObstacle(p.x, p.z, 0.22)) furnHits++;
      }
    }

    const stats = crowd.getTrainStats();
    expect(stats.arrived, "commuters must arrive off the train at Nawf Ave Station").toBeGreaterThan(3);
    expect(stats.departed, "commuters must climb stairs and depart on the off-map train").toBeGreaterThan(0);
    expect(sawElevatedBoard).toBeGreaterThan(0);
    expect(sawStairClimbOrDescend).toBeGreaterThan(0);
    expect(wallHits).toBe(0);
    expect(furnHits).toBe(0);
  });

  it("lets nobody appear or vanish on the platform while the player watches it", () => {
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 4343 });
    const at = { player: { x: NAWF_STATION_COORDS.x - 10, z: NAWF_STATION_COORDS.z }, seen: () => true, targetCount: 50, hourOfDay: 8, danger: null };
    let last = new Map(crowd.step(0, at).map((p) => [p.id, p.y ?? 0]));
    let popped = 0;
    for (let t = 0; t < 15 * 180; t++) {
      const now = new Map(crowd.step(1 / 15, at).map((p) => [p.id, p.y ?? 0]));
      for (const [id, y] of now) if (y > 6 && !last.has(id)) popped++;
      for (const [id, y] of last) if (y > 6 && !now.has(id)) popped++;
      last = now;
    }
    expect(popped).toBe(0);
  });

  it("keeps two friends together at a stop, and never sends one of them straight across the road", () => {
    for (const [x, z, hour] of [[-18, 8, 8], [60, 248, 14]] as const) {
      const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 20261226 });
      const at = { player: { x, z }, seen: () => true, targetCount: 55, hourOfDay: hour, danger: null };
      crowd.step(0, at);
      let apart = 0, together = 0;
      for (let t = 0; t < 15 * 180; t++) {
        const people = crowd.step(1 / 15, at), by = new Map(people.map((p) => [p.id, p]));
        for (const p of people) {
          const mate = p.withIds?.[0] ? by.get(p.withIds[0]) : undefined;
          if (!mate) continue;
          if (Math.hypot(p.x - mate.x, p.z - mate.z) > 12) apart++; else together++;
        }
      }
      expect(apart / together, `${x}, ${z}`).toBeLessThan(0.02);
    }
  });

  it("keeps all Hero shop owners visible while working their shifts across a full campaign day", () => {
    let state = newGame("Stage4", "reservoir", 77, { openCity: true });
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    sim.setCameraInArea(true);
    sim.setNarrativeObligations(storyPostObligations(sim.profiles, state));

    const owners = ["mr-lewis", "unc-ray", "ms-tonya", "reggie-auto", "nell-price"];
    let hiddenWhileWorking = 0;
    let workSamples = 0;

    for (let t = 0; t < Math.ceil(CYCLE_MS / 250); t++) {
      state = advanceActiveTime(state, 250);
      sim.updateWithClock(0.25, worldTime(state));
      for (const n of sim.getNpcs()) {
        if (!owners.includes(n.id)) continue;
        if (n.goal.activity === "work_shift") {
          workSamples++;
          if (n.isIndoors) hiddenWhileWorking++;
        }
      }
    }

    expect(DEFAULT_CITY_PLACE_INDEX.byId.has("door:reservoir.lil-jays")).toBe(true);
    expect(workSamples).toBeGreaterThan(100);
    expect(hiddenWhileWorking).toBe(0);
  });
});
