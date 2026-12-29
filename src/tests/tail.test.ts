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

/** Lets go of the stick this long after he starts to slow down, the way a thumb does. */
const slowThumb = (late: number) => {
  let since = 0;
  return (t: Tail, you: Follower, dt: number) => {
    since = t.doing === "walking" ? 0 : since + dt;
    const go = since < late && you.z - t.z > 14;
    you.speed = go ? 1.6 : 0;
    if (go) you.z -= 1.6 * dt;
  };
};

describe("following somebody", () => {
  it("doing what the screen says is always safe: stop when he slows, and he never gets sure", () => {
    const looks = [20, 28, 36, 44, 52, 60, 68, 76, 84, 92, 100];
    for (const gap of [8, 11, 16, 24]) {
      const t = new Tail(ROAD, looks, []);
      let most = 0;
      expect(play(t, { x: 0, z: gap, speed: 0 }, (a, b, dt) => { walkBehind(gap, true)(a, b, dt); most = Math.max(most, a.suspicion); })).toBe("arrived");
      expect(t.called).toBe(false);
      expect(most).toBeLessThan(0.75);
    }
  });
  it("stopping two and a half seconds late still gets you there", () => {
    const t = new Tail(ROAD, [34, 62, 90, 122, 141], []);
    expect(play(t, { x: 0, z: 14, speed: 0 }, slowThumb(2.5))).toBe("arrived");
    expect(t.called).toBe(false);
  });
  it("he calls you out once before it is over", () => {
    const t = new Tail(ROAD, [], []), heard: string[] = [], you = { x: 0, z: 3, speed: 1.4 };
    for (let i = 0; i < 400 && t.doing !== "over"; i++) { you.z = t.z + 3; const e = t.update(0.05, you); if (e) heard.push(e); }
    expect(heard).toEqual(["called", "spotted"]);
  });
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
    const t = new Tail(ROAD, [30, 60], []);
    expect(play(t, { x: 0, z: 24, speed: 1.42 }, (_, you, dt) => { you.z -= 1.42 * dt; })).toBe("spotted");
    expect(t.along).toBeGreaterThan(55); // The first look only gets you called out.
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
