import { describe, expect, it } from "vitest";
import { nearestStand, stickSpeed } from "../strip/noclip";
import { blocked } from "../strip/player/collision";
import { WALLS } from "../strip/cityMap";

describe("noclip", () => {
  it("lands where you stop when there is room", () => {
    expect(nearestStand(3, 4, () => false)).toEqual({ x: 3, z: 4 });
  });
  it("lands beside any building you stop over, with room to stand", () => {
    for (const w of WALLS) {
      const at = nearestStand((w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2, (x, z) => blocked(x, z, 0.3));
      expect(at, w.id).not.toBeNull();
      expect(blocked(at!.x, at!.z, 0.3), w.id).toBe(false);
    }
  });
  it("gives up rather than standing you in something", () => {
    expect(nearestStand(0, 0, () => true)).toBeNull();
  });
  it("creeps near the middle of the stick and outruns a sprint at the edge", () => {
    expect(stickSpeed(0.05)).toBe(0);
    expect(stickSpeed(0.3)).toBeLessThan(8);
    expect(stickSpeed(1)).toBe(70);
  });
});
