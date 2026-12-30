import { describe, expect, it } from "vitest";
import { StreetCrowdSim } from "../sim/streetCrowd";
import { buildStreetScenes, sceneGoing } from "../sim/streetScenes";
import { DEFAULT_CITY_PLACE_INDEX } from "../sim/streetDoors";
import { WALLS } from "../strip/cityMap";

/** The street as the player finds it: minutes of it, sampled twice a second. */
function watch(x: number, z: number, hourOfDay: number, seed = 5, minutes = 2) {
  const crowd = new StreetCrowdSim({ seed }), at = { player: { x, z }, seen: () => true, targetCount: 45, hourOfDay, danger: null };
  const acts = new Map<string, number>(), last = new Map<string, { x: number; z: number }>();
  let people = 0, still = 0, inWall = 0, jumps = 0, balls = 0;
  for (let t = 0; t < minutes * 60 * 30; t++) {
    const now = crowd.step(1 / 30, at);
    for (const p of now) {
      const was = last.get(p.id);
      if (was && Math.hypot(p.x - was.x, p.z - was.z) > 0.3) jumps++;
      last.set(p.id, { x: p.x, z: p.z });
      if (t % 15) continue;
      people++;
      if (p.speed < 0.15) still++;
      if (p.act) acts.set(p.act.kind, (acts.get(p.act.kind) ?? 0) + 1);
      if (WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1)) inWall++;
    }
    if (t % 15 === 0) balls += crowd.getBalls().length;
  }
  return { crowd, acts, still: still / people, inWall, jumps, balls };
}

describe("street scenes: people who stay put for a reason", () => {
  it("has something going on in every hood by day, and nothing on Downtown's corners at 3 AM", () => {
    const scenes = buildStreetScenes(DEFAULT_CITY_PLACE_INDEX);
    for (const hood of ["reservoir", "nawf", "downtown", "south", "southwest", "southeast", "rio"]) {
      expect(scenes.filter((s) => s.hood === hood && sceneGoing(s, 14, 1)).length, hood).toBeGreaterThan(3);
    }
    expect(scenes.filter((s) => s.hood === "downtown" && sceneGoing(s, 3, 1))).toHaveLength(0);
    expect(new Set(scenes.map((s) => s.id)).size).toBe(scenes.length);
  });

  it("gives people conversations, steps to sit on and a ball game, with nobody in a wall or skipping about", () => {
    for (const [x, z, hour] of [[-10, 8, 17], [54, 262, 17], [20, -200, 15], [236, 8, 14]] as const) {
      const s = watch(x, z, hour);
      expect(s.inWall, `${x},${z} in a wall`).toBe(0);
      expect(s.jumps, `${x},${z} jumps`).toBe(0);
      expect(s.still, `${x},${z} share standing or sitting`).toBeGreaterThan(0.15);
      expect(s.acts.size, `${x},${z} kinds of thing to do`).toBeGreaterThan(2);
    }
    expect(watch(97, 268, 17).balls).toBeGreaterThan(0);
  });

  it("shares a conversation out: one speaker at a time", () => {
    const { crowd } = watch(-10, 8, 17, 5, 0.5);
    const people = new Map(crowd.getStreetPeople().map((p) => [p.id, p]));
    for (const s of crowd.getScenes()) expect(s.people.filter((id) => people.get(id)?.act?.speaks).length, s.id).toBeLessThan(2);
  });

  it("has people watch a fight from a distance and back away from it up close", () => {
    const crowd = new StreetCrowdSim({ seed: 9 }), at = { player: { x: -10, z: 8 }, seen: () => true, targetCount: 45, hourOfDay: 16, danger: null };
    for (let t = 0; t < 30 * 30; t++) crowd.step(1 / 30, at);
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const p = crowd.getStreetPeople()[i * 3];
      if (!p) continue;
      const fight = { ids: ["a", "b"] as const, x: p.x + 2, z: p.z + 1 };
      for (let t = 0; t < 30 * 6; t++) for (const q of crowd.step(1 / 30, { ...at, fight })) if (q.act?.kind === "watch" || q.act?.kind === "backoff") seen.add(q.act.kind);
    }
    expect([...seen].sort()).toEqual(["backoff", "watch"]);
  });
});
