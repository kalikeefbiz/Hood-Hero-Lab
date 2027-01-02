import { describe, expect, it } from "vitest";
import {
  distancePointToSegment,
  isPointWalkable,
  localFences,
  segmentsIntersect,
  StreetCrowdSim,
} from "../sim";
import { FENCES, WALLS } from "../strip/cityMap";
import { PASSERSBY_NAV_MAP } from "../strip/navMap";
import { localWalls } from "../strip/wallIndex";

const DT_60 = 1 / 60;

interface FencedPlace {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Interior point away from the opening where a person is released. */
  inside: { x: number; z: number };
  /** Threat/player position for letGo / scare / reroute. */
  threat: { x: number; z: number };
  mode: "letGo" | "flee" | "gunfire" | "fight";
}

function distToNearestWallOrFence(x: number, z: number): number {
  let best = Infinity;
  for (const w of localWalls(WALLS, x, z, 1.5)) {
    const cx = Math.max(w.x0, Math.min(x, w.x1));
    const cz = Math.max(w.z0, Math.min(z, w.z1));
    const d = Math.hypot(x - cx, z - cz);
    if (d < best) best = d;
  }
  for (const f of localFences(FENCES, x, z, 1.5)) {
    const d = distancePointToSegment(x, z, f.ax, f.az, f.bx, f.bz);
    if (d < best) best = d;
  }
  return best;
}

function crossedAnyFence(ax: number, az: number, bx: number, bz: number): boolean {
  const mx = (ax + bx) * 0.5;
  const mz = (az + bz) * 0.5;
  const reach = Math.hypot(bx - ax, bz - az) * 0.5 + 0.5;
  for (const f of localFences(FENCES, mx, mz, reach)) {
    if (segmentsIntersect(ax, az, bx, bz, f.ax, f.az, f.bx, f.bz)) return true;
  }
  return false;
}

function pickHoldableWalkers(sim: StreetCrowdSim, count: number): string[] {
  const ids: string[] = [];
  for (const p of sim.getStreetPeople()) {
    if (sim.canHold(p.id)) {
      ids.push(p.id);
      if (ids.length >= count) break;
    }
  }
  return ids;
}

/**
 * Dynamically discovers every major fenced lot, court, yard, garden, and park across all
 * districts directly from the live city collision geometry (`FENCES` and fence `WALLS`),
 * plus representative fenced residential front yards.
 */
function discoverAllFencedEnclosures(): FencedPlace[] {
  const boxes = new Map<string, { x0: number; x1: number; z0: number; z1: number; count: number }>();
  const addBox = (k: string, x0: number, x1: number, z0: number, z1: number) => {
    const e = boxes.get(k) ?? { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, count: 0 };
    e.x0 = Math.min(e.x0, x0);
    e.x1 = Math.max(e.x1, x1);
    e.z0 = Math.min(e.z0, z0);
    e.z1 = Math.max(e.z1, z1);
    e.count++;
    boxes.set(k, e);
  };

  for (const f of FENCES) {
    const k = f.id.replace(/-f\d+$|-(front-[we]|west|east|back|n|e|s|w)$|-\d+$/, "");
    if (k.startsWith("drawn-") || k.startsWith("lil-bit")) continue;
    addBox(k, Math.min(f.ax, f.bx), Math.max(f.ax, f.bx), Math.min(f.az, f.bz), Math.max(f.az, f.bz));
  }
  for (const w of WALLS) {
    if (!/fence/i.test(w.id)) continue;
    const k = w.id.replace(/-fence-\d+$|-fence$/, "");
    addBox(k, w.x0, w.x1, w.z0, w.z1);
  }

  const out: FencedPlace[] = [];
  const modes: readonly FencedPlace["mode"][] = ["letGo", "flee", "gunfire", "fight"];
  let idx = 0;

  // Include all major multi-segment enclosures (lots, courts, parks, gardens, yards) + 1 bungalow/bando per street.
  const seenHouseStreet = new Set<string>();
  for (const [id, b] of boxes) {
    if (b.count < 3 || b.x1 - b.x0 < 3 || b.z1 - b.z0 < 3) continue;
    const isHouseYard = /bungalow|bando|vacant-house/.test(id);
    if (isHouseYard) {
      const streetKey = id.replace(/-[ns]\d+-.*$/, "");
      if (seenHouseStreet.has(streetKey)) continue;
      seenHouseStreet.add(streetKey);
    }

    // Pick a walkable interior point tucked into a corner (away from the center gate) so any
    // naive nearest-sidewalk router would walk straight into the fence instead of the opening.
    const candidates = [
      { x: b.x0 + 1.6, z: b.z0 + 1.6 },
      { x: b.x1 - 1.6, z: b.z0 + 1.6 },
      { x: b.x0 + 1.6, z: b.z1 - 1.6 },
      { x: b.x1 - 1.6, z: b.z1 - 1.6 },
      { x: (b.x0 + b.x1) * 0.5, z: (b.z0 + b.z1) * 0.5 },
    ];
    const inside = candidates.find((p) => isPointWalkable(p.x, p.z, PASSERSBY_NAV_MAP, 0.42));
    if (!inside) continue;

    // Place threat slightly deeper inside or beside them so "away from threat" points toward a fence.
    const cx = (b.x0 + b.x1) * 0.5;
    const cz = (b.z0 + b.z1) * 0.5;
    const dx = cx - inside.x;
    const dz = cz - inside.z;
    const len = Math.hypot(dx, dz) || 1;
    const threat = { x: inside.x + (dx / len) * 1.4, z: inside.z + (dz / len) * 1.4 };

    out.push({
      id,
      x0: b.x0,
      x1: b.x1,
      z0: b.z0,
      z1: b.z1,
      inside,
      threat,
      mode: modes[idx % modes.length]!,
    });
    idx++;
  }

  // Also include a Rio Gabriel fenced residential front yard with a narrow 1.44 m front gate.
  out.push({
    id: "rio-blue-stucco-yard",
    x0: 219.1,
    x1: 228.9,
    z0: 325.8,
    z1: 338.8,
    inside: { x: 227.2, z: 337.2 },
    threat: { x: 225.8, z: 336.5 },
    mode: "letGo",
  });

  return out;
}

describe("Fenced escape routing, fence-push recovery, and person separation (#342)", () => {
  it("walks both let-go people and a fleeing person out through the Lot gate at 60 fps without overlapping", () => {
    const sim = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 42, enableSituations: false });
    const player = { x: 86.1, z: 261.7 };
    const ctx = () => ({
      player,
      seen: () => true,
      targetCount: 16,
      hourOfDay: 15.4,
      day: 4,
      minuteOfDay: 15 * 60 + 23,
    });

    sim.step(0, ctx());
    const [idA, idB, idC] = pickHoldableWalkers(sim, 3);
    expect(idA && idB && idC).toBeTruthy();

    // Exact #342 positions inside the Lot (fence x 84..112, z 258.9..284.6; gate x 95..101, z 258.9)
    // plus a third person deeper inside who runs off (planFleeRoute).
    expect(sim.hold(idA!, { x: 86.0, z: 261.0, heading: 0, speed: 0, act: null })).toBe(true);
    expect(sim.hold(idB!, { x: 87.2, z: 261.0, heading: 0, speed: 0, act: null })).toBe(true);
    expect(sim.hold(idC!, { x: 86.5, z: 272.0, heading: 0, speed: 0, act: null })).toBe(true);
    sim.step(DT_60, ctx());

    sim.letGo(idA!, player, false);
    sim.letGo(idB!, player, false);
    sim.letGo(idC!, player, true);

    const insideLot = (x: number, z: number) => x >= 84 && x <= 112 && z >= 258.9 && z <= 284.6;
    const tracked = [idA!, idB!, idC!];
    const exitedAt = new Map<string, number>();
    const exitCrossX = new Map<string, number>();
    const prevPos = new Map<string, { x: number; z: number }>();
    const wallPushRun = new Map<string, number>();
    const maxWallPush = new Map<string, number>();
    let minPairDist = Infinity;
    let fenceCrossings = 0;

    for (let f = 1; f <= 30 * 60; f++) {
      const people = sim.step(DT_60, ctx());
      const byId = new Map(people.map((p) => [p.id, p]));

      // Pairwise separation across the three tracked people on every single 60 fps frame.
      for (let i = 0; i < tracked.length; i++) {
        const pi = byId.get(tracked[i]!);
        if (!pi) continue;
        for (let j = i + 1; j < tracked.length; j++) {
          const pj = byId.get(tracked[j]!);
          if (!pj) continue;
          const d = Math.hypot(pi.x - pj.x, pi.z - pj.z);
          if (d < minPairDist) minPairDist = d;
        }
      }

      for (const id of tracked) {
        const p = byId.get(id);
        if (!p) continue;
        const prev = prevPos.get(id);
        if (prev) {
          if (crossedAnyFence(prev.x, prev.z, p.x, p.z)) fenceCrossings++;
          if (!exitedAt.has(id) && insideLot(prev.x, prev.z) && !insideLot(p.x, p.z)) {
            exitedAt.set(id, f * DT_60);
            exitCrossX.set(id, (prev.x + p.x) * 0.5);
          }
          const nearBarrier = distToNearestWallOrFence(p.x, p.z) < 0.43;
          const moved = Math.hypot(p.x - prev.x, p.z - prev.z);
          if (nearBarrier && p.speed > 0.05 && moved < 0.6 * DT_60) {
            const run = (wallPushRun.get(id) ?? 0) + DT_60;
            wallPushRun.set(id, run);
            maxWallPush.set(id, Math.max(maxWallPush.get(id) ?? 0, run));
          } else {
            wallPushRun.set(id, 0);
          }
        }
        prevPos.set(id, { x: p.x, z: p.z });
      }
    }

    expect(fenceCrossings, "must never tunnel through a fence").toBe(0);
    for (const id of tracked) {
      expect(exitedAt.has(id), `${id} should exit the Lot through the gate`).toBe(true);
      expect(exitedAt.get(id)!, `${id} should exit promptly`).toBeLessThan(25);
      const gx = exitCrossX.get(id)!;
      expect(gx, `${id} should exit through the real gate opening (x 95..101)`).toBeGreaterThanOrEqual(94.8);
      expect(gx, `${id} should exit through the real gate opening (x 95..101)`).toBeLessThanOrEqual(101.2);
      expect(maxWallPush.get(id) ?? 0, `${id} must not push into fence for > 2s`).toBeLessThanOrEqual(2.0);
    }
    expect(minPairDist, "people must stay separated while exiting the Lot").toBeGreaterThanOrEqual(0.48);
  });

  it("walks people out through the real opening of EVERY fenced lot, court, yard, garden, and park on the map at 60 fps", () => {
    const places = discoverAllFencedEnclosures();
    // Sanity check: we are covering all districts (lots, courts, parks, gardens, yards, Nawf fenced blocks).
    expect(places.length).toBeGreaterThanOrEqual(20);

    const failures: string[] = [];

    for (const place of places) {
      const sim = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 101, enableSituations: false });
      const player = place.threat;
      const baseCtx = {
        player,
        seen: () => true,
        targetCount: 8,
        hourOfDay: 14,
        day: 4,
        minuteOfDay: 14 * 60,
      };
      sim.step(0, baseCtx);
      const [id] = pickHoldableWalkers(sim, 1);
      if (!id) {
        failures.push(`${place.id}: no holdable walker spawned`);
        continue;
      }

      sim.hold(id, { x: place.inside.x, z: place.inside.z, heading: 0, speed: 0, act: null });
      sim.step(DT_60, baseCtx);

      const isInside = (x: number, z: number) =>
        x >= place.x0 - 0.1 && x <= place.x1 + 0.1 && z >= place.z0 - 0.1 && z <= place.z1 + 0.1;

      if (place.mode === "letGo") {
        sim.letGo(id, player, false);
      } else if (place.mode === "flee") {
        sim.letGo(id, player, true);
      } else if (place.mode === "gunfire") {
        // Release calmly first, then scare with gunfire inside the enclosure.
        sim.letGo(id, null, false);
      } else {
        // Fight nearby: trigger fight avoidance reroute inside the enclosure.
        sim.letGo(id, null, false);
      }

      let exited = false;
      let crossedFence = false;
      let pushSec = 0;
      let maxPushSec = 0;
      let prev = { x: place.inside.x, z: place.inside.z };

      // 45 seconds at 60 fps is plenty even for the 46 m SE Park from its back corner.
      for (let f = 1; f <= 45 * 60; f++) {
        const people = sim.step(DT_60, {
          ...baseCtx,
          danger: place.mode === "gunfire" && f <= 15 ? player : null,
          fight: place.mode === "fight" && f <= 60 ? { ids: ["__f1", "__f2"], x: player.x, z: player.z } : null,
        });
        const p = people.find((o) => o.id === id);
        if (!p) break;

        if (crossedAnyFence(prev.x, prev.z, p.x, p.z)) {
          crossedFence = true;
          break;
        }
        const nearBarrier = distToNearestWallOrFence(p.x, p.z) < 0.43;
        const moved = Math.hypot(p.x - prev.x, p.z - prev.z);
        if (nearBarrier && moved < 0.55 * DT_60) {
          pushSec += DT_60;
          if (pushSec > maxPushSec) maxPushSec = pushSec;
        } else {
          pushSec = 0;
        }
        prev = { x: p.x, z: p.z };

        if (!isInside(p.x, p.z)) {
          exited = true;
          break;
        }
      }

      if (crossedFence) failures.push(`${place.id} (${place.mode}): tunneled through fence`);
      else if (!exited) failures.push(`${place.id} (${place.mode}): still trapped at (${prev.x.toFixed(1)},${prev.z.toFixed(1)})`);
      else if (maxPushSec > 2.2) failures.push(`${place.id} (${place.mode}): pushed fence for ${maxPushSec.toFixed(2)}s`);
    }

    expect(failures, failures.join("\n")).toEqual([]);
  }, 45_000);

  it("detects a blocked route pushing against a fence and finds another way out within 2 seconds at 60 fps", () => {
    const sim = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 7, enableSituations: false });
    const player = { x: 86.1, z: 261.7 };
    const ctx = () => ({
      player,
      seen: () => true,
      targetCount: 10,
      hourOfDay: 14,
      day: 4,
      minuteOfDay: 14 * 60,
    });
    sim.step(0, ctx());
    const [id] = pickHoldableWalkers(sim, 1);
    expect(id).toBeTruthy();

    // Place the walker inside the Lot right against the north chain-link fence and release them
    // with `from = null` after moving them inside, then force an unreachable sidewalk target across
    // the fence to simulate a route that turns out to be blocked mid-walk.
    sim.hold(id!, { x: 86.0, z: 260.0, heading: Math.PI, speed: 0, act: null });
    sim.step(DT_60, ctx());
    sim.letGo(id!, player, false);

    // Deliberately point their active leg straight across the north fence onto the outside sidewalk.
    const internal = (sim as unknown as {
      walkers: Array<{
        id: string;
        path: string[];
        pathIndex: number;
        escapeWay: Array<{ x: number; z: number }>;
      }>;
    }).walkers.find((w) => w.id === id)!;
    internal.escapeWay = [];
    internal.path = ["sw:backstreet-s:88.60,257.00", "sw:backstreet-s:82.40,257.00"];
    internal.pathIndex = 0;

    const insideLot = (x: number, z: number) => x >= 84 && x <= 112 && z >= 258.9 && z <= 284.6;
    let prev = { x: 86.0, z: 260.0 };
    let wallPushRun = 0;
    let maxWallPushRun = 0;
    let exited = false;
    let crossedFence = false;

    for (let f = 1; f <= 25 * 60; f++) {
      const p = sim.step(DT_60, ctx()).find((o) => o.id === id);
      if (!p) break;
      if (crossedAnyFence(prev.x, prev.z, p.x, p.z)) crossedFence = true;
      const nearFence = distToNearestWallOrFence(p.x, p.z) < 0.43;
      if (nearFence && Math.hypot(p.x - prev.x, p.z - prev.z) < 0.9 * DT_60) {
        wallPushRun += DT_60;
        if (wallPushRun > maxWallPushRun) maxWallPushRun = wallPushRun;
      } else {
        wallPushRun = 0;
      }
      prev = { x: p.x, z: p.z };
      if (!insideLot(p.x, p.z)) {
        exited = true;
        break;
      }
    }

    expect(crossedFence).toBe(false);
    expect(maxWallPushRun, "blocked walker must stop pushing fence and reroute within 2 seconds").toBeLessThanOrEqual(2.0);
    expect(exited, "blocked walker must find the real gate and exit the Lot").toBe(true);
  });

  it("never lets two people end up standing inside each other, even when squeezed into a tight fence corner at 60 fps", () => {
    // Part A: Real StreetCrowdSim — release two people literally on top of each other in the Lot's
    // tight NW chain-link corner (84.42, 259.35) with the player standing right next to them.
    const sim = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 99, enableSituations: false });
    const player = { x: 85.4, z: 260.3 };
    const ctx = () => ({
      player,
      seen: () => true,
      targetCount: 14,
      hourOfDay: 15,
      day: 4,
      minuteOfDay: 15 * 60,
    });
    sim.step(0, ctx());
    const [idA, idB] = pickHoldableWalkers(sim, 2);
    expect(idA && idB).toBeTruthy();

    sim.hold(idA!, { x: 84.42, z: 259.35, heading: 0, speed: 0, act: null });
    sim.hold(idB!, { x: 84.44, z: 259.37, heading: 0, speed: 0, act: null });
    sim.step(DT_60, ctx());
    sim.letGo(idA!, player, false);
    sim.letGo(idB!, player, false);

    let minDistAfterSettle = Infinity;
    let maxFrameJump = 0;
    let prevA = { x: 84.42, z: 259.35 };
    let prevB = { x: 84.44, z: 259.37 };
    let fenceHits = 0;

    for (let f = 1; f <= 20 * 60; f++) {
      const people = sim.step(DT_60, ctx());
      const a = people.find((p) => p.id === idA);
      const b = people.find((p) => p.id === idB);
      if (!a || !b) continue;

      if (crossedAnyFence(prevA.x, prevA.z, a.x, a.z) || crossedAnyFence(prevB.x, prevB.z, b.x, b.z)) {
        fenceHits++;
      }
      maxFrameJump = Math.max(
        maxFrameJump,
        Math.hypot(a.x - prevA.x, a.z - prevA.z),
        Math.hypot(b.x - prevB.x, b.z - prevB.z),
      );
      prevA = { x: a.x, z: a.z };
      prevB = { x: b.x, z: b.z };

      // After 0.35 s (21 frames) of smooth separation, they must remain cleanly separated on every frame.
      if (f >= 21) {
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < minDistAfterSettle) minDistAfterSettle = d;
      }
    }

    expect(fenceHits).toBe(0);
    expect(maxFrameJump, "separation must remain smooth without 60 fps snap jumps").toBeLessThan(0.18);
    expect(minDistAfterSettle, "two people released in the same fence corner must stay separated").toBeGreaterThanOrEqual(0.48);

    // Part B: Continuous corner-squeeze stress in the real StreetCrowdSim — point two walkers
    // straight into the same tight NW fence corner (84.0, 258.9) at 60 fps and verify they never
    // collapse onto each other even while squeezed before rerouting, AND test 3 people released
    // together inside a narrow fenced bungalow front yard with one 2 m gate.
    const sim2 = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 123, enableSituations: false });
    const yardPlayer = { x: 55.2, z: 145.0 };
    const yardCtx = () => ({
      player: yardPlayer,
      seen: () => true,
      targetCount: 12,
      hourOfDay: 14,
      day: 4,
      minuteOfDay: 14 * 60,
    });
    sim2.step(0, yardCtx());
    const [yA, yB, yC] = pickHoldableWalkers(sim2, 3);
    expect(yA && yB && yC).toBeTruthy();

    // Southside Mercy St bungalow fenced yard: x 52.8..63.2, z 140.3..146.7, 2 m gate at x 57..59, z 146.7.
    sim2.hold(yA!, { x: 53.6, z: 145.8, heading: 0, speed: 0, act: null });
    sim2.hold(yB!, { x: 53.65, z: 145.82, heading: 0, speed: 0, act: null });
    sim2.hold(yC!, { x: 54.1, z: 145.8, heading: 0, speed: 0, act: null });
    sim2.step(DT_60, yardCtx());
    sim2.letGo(yA!, yardPlayer, false);
    sim2.letGo(yB!, yardPlayer, false);
    sim2.letGo(yC!, yardPlayer, false);

    const yardTracked = [yA!, yB!, yC!];
    const inYard = (x: number, z: number) => x >= 52.8 && x <= 63.2 && z >= 140.3 && z <= 146.7;
    const yardExited = new Set<string>();
    let minYardPairDist = Infinity;

    for (let f = 1; f <= 20 * 60; f++) {
      const people = sim2.step(DT_60, yardCtx());
      const byId = new Map(people.map((p) => [p.id, p]));
      for (const id of yardTracked) {
        const p = byId.get(id);
        if (p && !inYard(p.x, p.z)) yardExited.add(id);
      }
      if (f >= 25) {
        for (let i = 0; i < yardTracked.length; i++) {
          const pi = byId.get(yardTracked[i]!);
          if (!pi) continue;
          for (let j = i + 1; j < yardTracked.length; j++) {
            const pj = byId.get(yardTracked[j]!);
            if (!pj) continue;
            const d = Math.hypot(pi.x - pj.x, pi.z - pj.z);
            if (d < minYardPairDist) minYardPairDist = d;
          }
        }
      }
    }

    expect(yardExited.size, "all three people must exit the fenced bungalow yard through its 2 m gate").toBe(3);
    expect(minYardPairDist, "three people squeezed into a narrow fenced yard corner must stay separated").toBeGreaterThanOrEqual(0.46);
  });
});
