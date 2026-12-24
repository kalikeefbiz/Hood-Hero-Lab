import { describe, expect, it } from "vitest";
import type { Rect } from "../strip/cityMap";
import { CLOSE, FAR, Tail, inSight, type Follower } from "../strip/story/tail";

const ROAD = [{ x: 0, z: 0 }, { x: 0, z: -150 }];
const CAR: Rect = { id: "car", top: 1.3, x0: 2, x1: 4, z0: -12, z1: -7 }, WALL: Rect = { id: "wall", x0: -9, x1: -3, z0: -12, z1: -2 };
/** Follow with `how` deciding where you are each step. Returns how it ended. */
function play(tail: Tail, you: Follower, how: (t: Tail, you: Follower, dt: number) => void, seconds = 200) {
  for (let i = 0; i < seconds * 20; i++) {
    how(tail, you, 0.05);
    const e = tail.update(0.05, you);
    if (e === "spotted" || e === "lost" || e === "arrived") return e;
  }
  return "nothing";
}
const walkBehind = (gap: number, freeze: boolean) => (t: Tail, you: Follower, dt: number) => {
  const go = !(freeze && t.doing !== "walking") && you.z - t.z > gap;
  you.speed = go ? 1.6 : 0;
  if (go) you.z -= 1.6 * dt;
};

describe("following somebody", () => {
  it("walls hide anyone, and a parked car only somebody down behind it", () => {
    const from = { x: 3, z: -20 };
    expect(inSight(from, { x: 3, z: 0 }, [CAR])).toBe(true);
    expect(inSight(from, { x: 3, z: 0, crouched: true }, [CAR])).toBe(false);
    expect(inSight({ x: -6, z: -20 }, { x: -6, z: 0 }, [WALL])).toBe(false);
  });
  it("staying back and stopping when he checks gets you there", () => {
    expect(play(new Tail(ROAD, [30, 60, 90, 120], []), { x: 0, z: 18, speed: 0 }, walkBehind(16, true))).toBe("arrived");
  });
  it("walking on while he looks at you gives you away, unless something is in between", () => {
    expect(play(new Tail(ROAD, [30], []), { x: 0, z: 22, speed: 0 }, walkBehind(8, false))).toBe("spotted");
    const crouched = play(new Tail(ROAD, [20], [{ ...CAR, z0: -4, z1: 1 }]), { x: 3, z: 8, speed: 0, crouched: true }, () => {}, 18);
    expect(crouched).toBe("nothing");
  });
  it("crowding him gives you away without him looking", () => {
    expect(play(new Tail(ROAD, [], []), { x: 0, z: 3, speed: 0 }, (t, you) => { you.z = t.z + CLOSE - 3; you.speed = 1.4; })).toBe("spotted");
  });
  it("hanging back too far loses him, and catching up in time doesn't", () => {
    expect(play(new Tail(ROAD, [], []), { x: 0, z: FAR, speed: 0 }, () => {})).toBe("lost");
    expect(play(new Tail(ROAD, [], []), { x: 0, z: FAR + 4, speed: 0 }, (t, you, dt) => { if (you.z - t.z > 20) you.z -= 4 * dt; you.speed = you.z - t.z > 20 ? 4 : 1.4; if (you.speed < 2) you.z = t.z + 20; })).toBe("arrived");
  });
});
