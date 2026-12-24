import { describe, expect, it } from "vitest";
import { createSharpness } from "../strip/sharpness";

/** Run for some seconds on a phone whose frame time depends on the sharpness. */
function run(phone: (ratio: number) => number, seconds: number, full = 2) {
  const seen: number[] = [];
  const s = createSharpness(full, (r) => seen.push(r));
  for (let t = 0; t < seconds;) { const dt = phone(s.ratio); t += dt; s.frame(dt); }
  return { s, seen };
}

describe("sharpness", () => {
  it("stays full on a phone that keeps up", () => {
    expect(run(() => 1 / 60, 60).seen).toEqual([]);
  });
  it("comes down a step at a time where fewer pixels help", () => {
    expect(run((r) => 0.036 * (r / 2) ** 2 + 0.003, 30).seen).toEqual([1.75, 1.5]);
  });
  it("takes a step back that didn't help, and leaves it a minute", () => {
    expect(run(() => 1 / 30, 50).seen).toEqual([1.75, 2]);
  });
  it("goes back up once the phone runs smoothly", () => {
    let load = 0.036;
    const seen: number[] = [], s = createSharpness(2, (r) => seen.push(r));
    for (let t = 0; t < 120;) { if (t > 30) load = 0.01; const dt = Math.max(1 / 60, load * (s.ratio / 2) ** 2); t += dt; s.frame(dt); }
    expect(seen).toEqual([1.75, 1.5, 1.75, 2]);
  });
  it("doesn't keep switching on a phone at the edge", () => {
    const { seen } = run((r) => (r > 1.8 ? 1 / 40 : 1 / 60), 600);
    expect(seen.length).toBeLessThan(12);
  });
  it("ignores pauses, and screens with no pixels to spare", () => {
    expect(run(() => 0.5, 60).seen).toEqual([]);
    expect(run(() => 0.05, 60, 1).seen).toEqual([]);
  });
});
