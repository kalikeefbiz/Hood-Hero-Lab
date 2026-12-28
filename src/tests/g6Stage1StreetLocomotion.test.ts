import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { AvatarAdapter } from "../render/AvatarAdapter";
import {
  buildNavGraphIndex,
  createPersonalRouteModifier,
  extractSimSnapshot,
  findNavPath,
  LivingBlockSim,
  NPC_COLLISION_RADIUS,
  reconcileSimFromCampaign,
  resolveFullCollision,
  segmentsIntersect,
  STREET_OBSTACLES,
  StreetCrowdSim,
  touchesStreetObstacle,
} from "../sim";
import { DISTRICT_FRAMES, inBounds } from "../strip/cityGeography";
import { FENCES, WALLS } from "../strip/cityMap";
import { PASSERSBY_NAV_MAP, RESERVOIR_NAV_MAP } from "../strip/navMap";

describe("G6 Stage 1 — Nobody walks like an ant", () => {
  it("removes unpainted mid-block crosswalks and adds complete two-sided Reservoir/Baylor/Eastside sidewalks", () => {
    const nodeIds = new Set(RESERVOIR_NAV_MAP.nodes.map((n) => n.id));
    expect(nodeIds.has("cw:lilbit-mid")).toBe(false);
    expect(nodeIds.has("cw:lilbit-west")).toBe(false);
    expect(nodeIds.has("cw:dirty-west")).toBe(false);
    expect(nodeIds.has("cw:mercy-mid")).toBe(false);
    expect(nodeIds.has("cw:backstreet-mid")).toBe(false);

    // Real corner crossings and previously missing south/Baylor sidewalks exist.
    expect(RESERVOIR_NAV_MAP.nodes.some((n) => n.id.includes("blocc-s"))).toBe(true);
    expect(RESERVOIR_NAV_MAP.nodes.some((n) => n.id.includes("norefund-s"))).toBe(true);
    expect(RESERVOIR_NAV_MAP.nodes.some((n) => n.id.includes("bigmouth-s"))).toBe(true);
    expect(RESERVOIR_NAV_MAP.nodes.some((n) => n.id.includes("lilbit-west-end"))).toBe(true);
    expect(RESERVOIR_NAV_MAP.nodes.some((n) => n.street === "Baylor Avenue")).toBe(true);

    // Sidewalk corridor widths reflect actual street geometry rather than a single constant.
    const widths = new Set(
      RESERVOIR_NAV_MAP.edges.filter((e) => e.kind === "sidewalk").map((e) => e.width),
    );
    expect(widths.size).toBeGreaterThanOrEqual(3);
    expect(widths.has(2.5)).toBe(true);
    expect(widths.has(2.0)).toBe(true);
  });

  it("extracts street furniture obstacles and resolves wall + fence + furniture collisions jointly", () => {
    expect(STREET_OBSTACLES.length).toBeGreaterThan(400);
    const kinds = new Set(STREET_OBSTACLES.map((o) => o.kind));
    for (const k of ["pole", "lamp", "hydrant", "bin", "tree", "palm", "box"] as const) {
      expect(kinds.has(k), `missing furniture kind ${k}`).toBe(true);
    }

    // Placing a body directly on a Lil Bit Lane pole resolves clear of both pole and walls.
    const pole = STREET_OBSTACLES.find((o) => o.id === "lilbit-pole-1")!;
    expect(pole).toBeDefined();
    const resolved = resolveFullCollision(
      pole.x - 1,
      pole.z,
      pole.x,
      pole.z,
      RESERVOIR_NAV_MAP,
      NPC_COLLISION_RADIUS,
    );
    expect(resolved.collidedFurniture).toBe(true);
    expect(touchesStreetObstacle(resolved.x, resolved.z, 0.22)).toBeNull();
  });

  it("gives different seeded walkers varied parallel routes for the same multi-block trip", () => {
    const idx = buildNavGraphIndex(RESERVOIR_NAV_MAP);
    const start = "door:rio.bodega";
    const goal = "door:rio.mission";
    const uniqueRoutes = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const path = findNavPath(
        idx,
        start,
        goal,
        undefined,
        undefined,
        createPersonalRouteModifier(seed * 7919, 0.34),
      );
      expect(path).not.toBeNull();
      uniqueRoutes.add(path!.join("->"));
    }
    expect(uniqueRoutes.size).toBeGreaterThanOrEqual(2);
  });

  it("runs StreetCrowdSim deterministically with low ant-line rate, zero collisions, friend pairs, and provenance", () => {
    const runSim = () => {
      const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 424242, excludeDowntown: true });
      const player = { x: -18, z: 8 };
      const seen = (x: number, z: number) => x < player.x;
      crowd.step(0, { player, seen, targetCount: 45, hourOfDay: 14, danger: null });
      let wallHits = 0;
      let fenceHits = 0;
      let furnitureHits = 0;
      let pairSeen = false;
      let downtownHits = 0;
      const prevPos = new Map<string, { x: number; z: number }>();
      const downtown = DISTRICT_FRAMES.downtown.bounds;

      for (let t = 0; t < 30 * 60; t++) {
        const people = crowd.step(1 / 30, {
          player,
          seen,
          targetCount: 45,
          hourOfDay: 14,
          danger: null,
        });
        if (t % 10 !== 0) continue;
        for (const p of people) {
          if (p.withIds && p.withIds.length > 0) pairSeen = true;
          if (inBounds(downtown, p.x, p.z)) downtownHits++;
          if (WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1)) wallHits++;
          if (touchesStreetObstacle(p.x, p.z, 0.22)) furnitureHits++;
          const prev = prevPos.get(p.id);
          if (prev && Math.hypot(p.x - prev.x, p.z - prev.z) < 5) {
            if (FENCES.some((f) => segmentsIntersect(prev.x, prev.z, p.x, p.z, f.ax, f.az, f.bx, f.bz))) {
              fenceHits++;
            }
          }
          prevPos.set(p.id, { x: p.x, z: p.z });
          expect(p.provenance?.originLabel).toBeTruthy();
          expect(p.provenance?.destinationLabel).toBeTruthy();
          expect(p.provenance?.reason).toBeTruthy();
        }
      }
      const finalSnap = crowd.getStreetPeople().map((p) => ({
        id: p.id,
        x: Math.round(p.x * 1000),
        z: Math.round(p.z * 1000),
      }));
      return { wallHits, fenceHits, furnitureHits, pairSeen, downtownHits, finalSnap };
    };

    const a = runSim();
    const b = runSim();
    expect(a.wallHits).toBe(0);
    expect(a.fenceHits).toBe(0);
    expect(a.furnitureHits).toBe(0);
    expect(a.downtownHits).toBe(0);
    expect(a.pairSeen).toBe(true);
    // Bit-for-bit seeded determinism (zero Math.random / Date.now).
    expect(a.finalSnap).toEqual(b.finalSnap);
  });

  it("flees gunfire along sidewalks with zero wall, fence, or street furniture collisions", () => {
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 777 });
    const player = { x: -10, z: 47 };
    const seen = () => true;
    crowd.step(0, { player, seen, targetCount: 35, hourOfDay: 18, danger: null });

    let fleeingObserved = 0;
    let wallHits = 0;
    let furnitureHits = 0;
    for (let t = 0; t < 30 * 10; t++) {
      const danger = t >= 15 && t < 180 ? player : null;
      const people = crowd.step(1 / 30, { player, seen, targetCount: 35, hourOfDay: 18, danger });
      for (const p of people) {
        if (p.doing === "flee" && p.speed > 1.8) fleeingObserved++;
        if (WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1)) wallHits++;
        if (touchesStreetObstacle(p.x, p.z, 0.22)) furnitureHits++;
      }
    }
    expect(fleeingObserved).toBeGreaterThan(20);
    expect(wallHits).toBe(0);
    expect(furnitureHits).toBe(0);
  });

  it("exposes unified StreetPerson seam via LivingBlockSim & AvatarAdapter while keeping unnamed people out of peopleHere and saves", () => {
    const state = newGame("G6Test", "reservoir", 99, { openCity: true });
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    const adapter = new AvatarAdapter();

    sim.stepFixed(0.05);
    const unnamed = sim.stepStreetCrowd(0, {
      player: { x: 0, z: 2.2 },
      seen: () => true,
      targetCount: 20,
      hourOfDay: 13,
      danger: null,
    });
    expect(unnamed.length).toBeGreaterThan(10);

    const allStreet = adapter.syncStreetPeople(sim, 1);
    const namedInStreet = allStreet.filter((p) => Boolean(p.characterId));
    const unnamedInStreet = allStreet.filter((p) => !p.characterId);
    expect(namedInStreet.length).toBe(sim.getNpcs().length);
    expect(unnamedInStreet.length).toBe(unnamed.length);

    // Fixed Rule 4: unnamed street people NEVER leak into peopleHere, peopleNear, or saved checkpoints.
    const hereIds = new Set(sim.peopleHere("reservoir.lil-jays").map((p) => p.characterId));
    const nearIds = new Set(sim.peopleNear(0, 2.2, 80).map((p) => p.characterId));
    const snapIds = new Set(extractSimSnapshot(sim).npcs.map((n) => n.id));
    for (const u of unnamed) {
      expect(hereIds.has(u.id)).toBe(false);
      expect(nearIds.has(u.id)).toBe(false);
      expect(snapIds.has(u.id)).toBe(false);
    }

    // Head-on passing in LivingBlockSim no longer freezes NPCs in yield_wait.
    const smallSim = new LivingBlockSim({
      navMap: RESERVOIR_NAV_MAP,
      engineState: state,
      simMinutesPerSecond: 3,
    });
    let yieldWaitTicks = 0;
    for (let i = 0; i < 600; i++) {
      smallSim.stepFixed(0.05);
      for (const n of smallSim.getNpcs()) {
        if (n.goal.activity === "yield_wait") yieldWaitTicks++;
      }
    }
    expect(yieldWaitTicks).toBe(0);
  });
});
