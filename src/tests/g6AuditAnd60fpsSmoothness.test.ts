import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { advanceActiveTime, worldTime } from "../core/TimeSystem";
import {
  DEFAULT_CITY_PLACE_INDEX,
  reconcileSimFromCampaign,
  StreetCrowdSim,
  touchesStreetObstacle,
} from "../sim";
import { WALLS } from "../strip/cityMap";
import { EAST_AVENUES } from "../strip/eastsideMap";
import { PASSERSBY_NAV_MAP, RESERVOIR_NAV_MAP } from "../strip/navMap";
import { NORTH_BENCHES, NORTH_CROSSINGS } from "../strip/northDoors";
import { storyPostObligations } from "../strip/storyPosts";

const ROAD = 9.4;
const ROADS = [
  ...[-348.7, -304.7, -256.7, -214.7, -166.7].map((z) => ({ x0: -82, x1: 310, z0: z, z1: z + ROAD })),
  ...[-92, -40.6, 3.3, 48, 92].map((z) => ({ x0: -82, x1: 306, z0: z, z1: z + ROAD })),
  ...[150, 198, 246, 294, 342].map((z) => ({ x0: -78, x1: 306, z0: z, z1: z + ROAD })),
  { x0: -63.8, x1: -54.4, z0: -32, z1: 352 },
  { x0: -44.7, x1: -35.3, z0: -378, z1: -118 },
  { x0: 6.6, x1: 14.0, z0: -118, z1: 352 },
  { x0: 5.6, x1: 15.0, z0: -378, z1: -118 },
  ...[55.3, 101.3, 147.3].map((x) => ({ x0: x, x1: x + ROAD, z0: -378, z1: 112 })),
  ...[199.3, 255.3].map((x) => ({ x0: x, x1: x + ROAD, z0: -378, z1: -118 })),
  ...EAST_AVENUES.map((a) => ({ x0: a.x0, x1: a.x1, z0: -116, z1: 352 })),
];
const onRoad = (x: number, z: number) => ROADS.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
const NS = ROADS.filter((r) => r.z1 - r.z0 > 50);
const EW = ROADS.filter((r) => r.x1 - r.x0 > 50);
const onPainted = (x: number, z: number) =>
  NORTH_CROSSINGS.some((c) => {
    const pad = c.width * 0.5 + 1.5;
    return (
      x >= Math.min(c.a[0], c.b[0]) - pad &&
      x <= Math.max(c.a[0], c.b[0]) + pad &&
      z >= Math.min(c.a[1], c.b[1]) - pad &&
      z <= Math.max(c.a[1], c.b[1]) + pad
    );
  });
const isMidBlockRoad = (x: number, z: number) =>
  onRoad(x, z) &&
  !onPainted(x, z) &&
  !NS.some((n) => x > n.x0 - 6 && x < n.x1 + 6 && EW.some((e) => z > e.z0 - 6 && z < e.z1 + 6));

describe("G6 Multi-Hour Audit & 60 fps Locomotion Smoothness", () => {
  it("keeps 60 fps heading reversals, micro-wobbles, and snap jumps near zero for unnamed crowds across districts", () => {
    const streets = [
      { name: "Lil Bit Lane", x: -18, z: 8 },
      { name: "Blocc Boy Blvd", x: -10, z: 47 },
      { name: "Nawf Avenue", x: 0, z: -300 },
      { name: "Downtown", x: 106, z: 0 },
    ];

    for (const s of streets) {
      const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 20261226 });
      const player = { x: s.x, z: s.z };
      const seen = () => true;
      crowd.step(0, { player, seen, targetCount: 55, hourOfDay: 14, danger: null });

      const tracks = new Map<
        string,
        { lastFrame: number; x: number; z: number; h: number; wayHard: number; waySoft: number; flips: number[] }
      >();
      let frames = 0;
      let walkingFrames = 0;
      let hardFlips = 0;
      let wobbles = 0;
      let snapJumps = 0;
      let maxTurnRad = 0;

      for (let f = 0; f < 30 * 60; f++) {
        const people = crowd.step(1 / 60, { player, seen, targetCount: 55, hourOfDay: 14, danger: null });
        for (const p of people) {
          frames++;
          const prev = tracks.get(p.id);
          if (!prev || f - prev.lastFrame !== 1) {
            tracks.set(p.id, { lastFrame: f, x: p.x, z: p.z, h: p.heading, wayHard: 0, waySoft: 0, flips: [] });
            continue;
          }
          const dist = Math.hypot(p.x - prev.x, p.z - prev.z);
          if (dist > 0.18 && dist < 8) snapJumps++;
          const turn = Math.atan2(Math.sin(p.heading - prev.h), Math.cos(p.heading - prev.h));
          const absTurn = Math.abs(turn);
          if (p.speed > 0.2) {
            walkingFrames++;
            if (absTurn > maxTurnRad) maxTurnRad = absTurn;
          }
          const wayHard = absTurn > 0.05 ? Math.sign(turn) : 0;
          if (wayHard !== 0 && prev.wayHard === -wayHard) hardFlips++;
          prev.wayHard = wayHard;

          const waySoft = p.speed > 0.2 && absTurn > 0.015 ? Math.sign(turn) : 0;
          if (waySoft !== 0) {
            if (prev.waySoft === -waySoft) {
              prev.flips.push(f);
              while (prev.flips.length > 0 && f - prev.flips[0]! > 15) prev.flips.shift();
              if (prev.flips.length >= 2) wobbles++;
            }
            prev.waySoft = waySoft;
          }
          prev.lastFrame = f;
          prev.x = p.x;
          prev.z = p.z;
          prev.h = p.heading;
        }
      }

      expect(hardFlips / Math.max(1, frames), `${s.name} hard heading flips`).toBeLessThan(0.0005);
      expect(wobbles / Math.max(1, walkingFrames), `${s.name} 60 fps micro-wobbles`).toBeLessThan(0.001);
      expect(snapJumps, `${s.name} snap jumps`).toBe(0);
      expect((maxTurnRad * 180) / Math.PI, `${s.name} max single-frame turn deg`).toBeLessThan(10);
    }
  });

  it("prevents named NPC 60 fps snap jumps and suppresses corridor micro-wobble", () => {
    let state = newGame("SmoothNamed", "reservoir", 77, { openCity: true });
    while (worldTime(state).minuteOfDay < 12 * 60) {
      state = advanceActiveTime(state, 5000);
    }
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    sim.setCameraInArea(true);
    sim.setNarrativeObligations(storyPostObligations(sim.profiles, state));

    const tracks = new Map<string, { lastFrame: number; x: number; z: number; h: number; waySoft: number; flips: number[] }>();
    let walkingFrames = 0;
    let wobbles = 0;
    let snapJumps = 0;

    for (let f = 0; f < 45 * 60; f++) {
      state = advanceActiveTime(state, (1 / 60) * 1000);
      sim.updateWithClock(1 / 60, worldTime(state));
      for (const n of sim.getNpcs()) {
        if (n.isIndoors) continue;
        const prev = tracks.get(n.id);
        if (!prev || f - prev.lastFrame !== 1) {
          tracks.set(n.id, { lastFrame: f, x: n.x, z: n.z, h: n.facing, waySoft: 0, flips: [] });
          continue;
        }
        const dist = Math.hypot(n.x - prev.x, n.z - prev.z);
        if (dist > 0.18 && dist < 8) snapJumps++;
        const turn = Math.atan2(Math.sin(n.facing - prev.h), Math.cos(n.facing - prev.h));
        if (n.speed > 0.2) walkingFrames++;
        const waySoft = n.speed > 0.2 && Math.abs(turn) > 0.015 ? Math.sign(turn) : 0;
        if (waySoft !== 0) {
          if (prev.waySoft === -waySoft) {
            prev.flips.push(f);
            while (prev.flips.length > 0 && f - prev.flips[0]! > 15) prev.flips.shift();
            if (prev.flips.length >= 2) wobbles++;
          }
          prev.waySoft = waySoft;
        }
        prev.lastFrame = f;
        prev.x = n.x;
        prev.z = n.z;
        prev.h = n.facing;
      }
    }

    expect(snapJumps, "stall recovery must never teleport named NPCs").toBe(0);
    expect(wobbles / Math.max(1, walkingFrames), "named NPC micro-wobble rate must stay < 0.5%").toBeLessThan(0.005);
  });

  it("eliminates mid-block crossings, empty-sidewalk idle standing, and ant-line clusters across morning, midday, evening, and 3 AM", () => {
    const spots = [
      { name: "Lil Bit Lane", x: -18, z: 8, hour: 8 },
      { name: "Cerveza Blvd", x: 236, z: 8, hour: 14 },
      { name: "West No Love Lane", x: -30, z: 204, hour: 3 },
      { name: "Downtown", x: 106, z: 0, hour: 3 },
    ];
    const placeScratch: ReturnType<typeof DEFAULT_CITY_PLACE_INDEX.queryRadius> = [];

    for (const s of spots) {
      const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 20261226 });
      const player = { x: s.x, z: s.z };
      const seen = () => true;
      crowd.step(0, { player, seen, targetCount: 55, hourOfDay: s.hour, danger: null });

      let seenCount = 0;
      let walking = 0;
      let following = 0;
      let standingNoReason = 0;
      let midBlockHits = 0;
      let wallHits = 0;
      let furnHits = 0;

      for (let t = 0; t < 3 * 60 * 30; t++) {
        const people = crowd.step(1 / 30, { player, seen, targetCount: 55, hourOfDay: s.hour, danger: null });
        if (t % 15 !== 0) continue;
        for (const p of people) {
          seenCount++;
          if (WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1)) wallHits++;
          if (touchesStreetObstacle(p.x, p.z, 0.22)) furnHits++;
          if (isMidBlockRoad(p.x, p.z)) midBlockHits++;
          if (p.speed < 0.15) {
            // In conversation, on the phone, at the ball court (streetScenes.ts): that is a reason.
            const hasReason =
              p.act !== undefined ||
              p.doing === "post_up" ||
              p.doing === "sit" ||
              p.doing === "browse" ||
              p.doing === "eat" ||
              p.doing === "board" ||
              (p.doing === "wait" &&
                (DEFAULT_CITY_PLACE_INDEX.queryRadius(p.x, p.z, 2.8, placeScratch).length > 0 ||
                  NORTH_BENCHES.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 2.2)));
            if (!hasReason) standingNoReason++;
          }
          if (p.speed >= 0.3) {
            walking++;
            const fx = Math.sin(p.heading);
            const fz = Math.cos(p.heading);
            if (
              people.some((o) => {
                if (o === p || o.speed < 0.3 || Math.cos(o.heading - p.heading) < 0.94) return false;
                const dx = o.x - p.x;
                const dz = o.z - p.z;
                const ahead = dx * fx + dz * fz;
                return ahead > 0.4 && ahead < 5 && Math.abs(dx * fz - dz * fx) < 0.25;
              })
            ) {
              following++;
            }
          }
        }
      }

      expect(wallHits, `${s.name} wall hits`).toBe(0);
      expect(furnHits, `${s.name} furniture hits`).toBe(0);
      expect(midBlockHits, `${s.name} mid-block road samples`).toBe(0);
      expect(standingNoReason / Math.max(1, seenCount), `${s.name} standing with no reason`).toBeLessThan(0.004);
      expect(following / Math.max(1, walking), `${s.name} in-a-line rate`).toBeLessThan(0.035);
    }
  });
});
