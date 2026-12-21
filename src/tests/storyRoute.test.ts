import { describe, expect, it } from "vitest";
import { anchorById } from "../strip/anchors";
import { PLAYER_START } from "../strip/cityMap";
import { MAP_SOLIDS } from "../strip/player/collision";
import { PlayerController } from "../strip/player/controller";
import { routeBetween, stepsAlong } from "../strip/story/route";

describe("the way to an objective", () => {
  const from = anchorById("reservoir.lil-jays")!, to = anchorById("south.towers")!;
  it("runs on foot from Lil Jay's to Southside Towers", () => {
    const r = routeBetween(from, to)!;
    expect(r.points[0]).toEqual({ x: from.x, z: from.z });
    expect(r.points.at(-1)).toEqual({ x: to.x, z: to.z });
    const straight = Math.hypot(to.x - from.x, to.z - from.z);
    expect(r.length).toBeGreaterThanOrEqual(straight);
    expect(r.length).toBeLessThan(straight * 2);
  });
  it("spaces its steps evenly and stops at the count asked for", () => {
    const line = { points: [{ x: 0, z: 0 }, { x: 0, z: 5 }, { x: 5, z: 5 }], length: 10 };
    const s = stepsAlong(line, 2, 2, 4);
    expect(s.map(({ x, z }) => [x, z])).toEqual([[0, 2], [0, 4], [1, 5], [3, 5]]);
    expect(s[0].heading).toBeCloseTo(0);
    expect(s[3].heading).toBeCloseTo(Math.PI / 2);
  });
});

describe("walking it", () => {
  // The trail uses the sidewalks people in the city use; the player's own collision must agree.
  const follow = (from: { x: number; z: number }, to: { x: number; z: number }) => {
    const player = new PlayerController({ x: from.x, z: from.z, heading: 0, solids: MAP_SOLIDS });
    let seconds = 0;
    for (; seconds < 180 && Math.hypot(player.x - to.x, player.z - to.z) > 1.5; seconds += 1 / 30) {
      const [step] = stepsAlong(routeBetween(player, to)!, 1.2, 1, 1);
      const aim = step ?? to;
      player.update(1 / 30, { x: 0, y: 1, run: true, cameraYaw: Math.atan2(aim.x - player.x, aim.z - player.z) });
    }
    return seconds;
  };
  const front = (id: string) => { const a = anchorById(id)!; return { x: a.x + Math.sin(a.facing) * 1.2, z: a.z + Math.cos(a.facing) * 1.2 }; };
  it("gets from the start to Mega, and from Mega to Mr. Lewis, at a run in under two minutes", () => {
    expect(follow(PLAYER_START, front("south.towers"))).toBeLessThan(120);
    expect(follow(front("south.towers"), front("reservoir.lil-jays"))).toBeLessThan(120);
  }, 60_000);
});
