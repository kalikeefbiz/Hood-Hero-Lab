import { describe, expect, it } from "vitest";
import { carsAt, ROUND_TRIP, trackAt, trainAt } from "../strip/elTrain";

describe("the train on the El", () => {
  it("runs smoothly: no jumps, no jerks, never faster than it should", () => {
    const dt = 0.1;
    let last = trainAt(0).s, speed = 0;
    for (let t = dt; t < ROUND_TRIP * 2; t += dt) {
      const { s } = trainAt(t), v = (s - last) / dt;
      expect(Math.abs(v)).toBeLessThan(11.2);
      expect(Math.abs(v - speed) / dt, `at ${t.toFixed(1)}`).toBeLessThan(1.3);
      last = s; speed = v;
    }
  });
  it("stops at Kirkwood & Blocc Boy beside the platform, and at Nawf Ave", () => {
    const stops = new Set<number>();
    for (let t = 0; t < ROUND_TRIP; t += 0.5) { const n = trainAt(t); if (n.stopped) stops.add(n.s); }
    const at = [...stops].sort((a, b) => a - b).map(trackAt);
    expect(at).toHaveLength(3);
    expect(at[0]!.z).toBeCloseTo(42.6); expect(at[0]!.x).toBeCloseTo(12.285);
    expect(at[1]!.x).toBeCloseTo(89.3); expect(at[1]!.z).toBeCloseTo(-301.8);
  });
  it("keeps every car on the deck, all the way round", () => {
    // The deck is 8.86 m wide; its middle is x 10.3, z -300 and x 260 with 12 m corners.
    const off = (x: number, z: number) => {
      if (z > -288) return Math.abs(x < 135 ? x - 10.3 : x - 260);
      if (x > 22.3 && x < 248) return Math.abs(z + 300);
      return Math.abs(Math.hypot(x - (x < 135 ? 22.3 : 248), z + 288) - 12);
    };
    for (let t = 0; t < ROUND_TRIP; t += 0.5) for (const c of carsAt(trainAt(t).s)) for (const l of [-8.25, 0, 8.25]) for (const w of [-1.51, 1.51])
      expect(off(c.x + Math.sin(c.heading) * l + Math.cos(c.heading) * w, c.z + Math.cos(c.heading) * l - Math.sin(c.heading) * w)).toBeLessThan(4.4);
  });
  it("keeps the cars coupled and short of the shed and the buffers", () => {
    for (let t = 0; t < ROUND_TRIP; t += 0.5) {
      const cars = carsAt(trainAt(t).s);
      for (const [a, b] of [[cars[0]!, cars[1]!], [cars[1]!, cars[2]!]] as const) { const d = Math.hypot(a.x - b.x, a.z - b.z); expect(d).toBeGreaterThan(13.5); expect(d).toBeLessThan(17); }
      for (const c of cars) expect(c.z + 8.3).toBeLessThan(c.x < 135 ? 104 : -118.7);
    }
  });
});
