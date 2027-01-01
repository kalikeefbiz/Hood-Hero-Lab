import { describe, expect, it } from "vitest";
import { streetEvents, type StreetActivity } from "../strip/sound/activity";
import { blockAt, type Listener } from "../strip/sound/block";

const at: Listener = { x: 6, z: 2, rightX: 1, rightZ: 0, night: false, scene: "street", room: null };
const world: StreetActivity = { minute: 599, riders: 7, balls: [] };
const source = { amount: 1, point: at };
const all = { ...blockAt(at, []), train: source, church: source, grill: source,
  garage: source, port: source, working: true, cooking: true };

describe("street events are independent of the record", () => {
  it("gives each site a fresh phase across runs, with no opening burst", () => {
    const runs = [0, 0.35, 0.8].map(r => {
      const sample = streetEvents(() => r);
      const first = new Map<string, number>();
      for (let i = 0; i < 800; i++) {
        const event = sample(at, all, i/10, i < 40 ? world : { ...world, riders: 8, minute: 600 }, true);
        for (const [name, audible] of Object.entries(event)) if (audible && !first.has(name)) first.set(name, i);
      }
      return first;
    });
    for (const event of ["train", "bell", "grill", "garage", "port"]) {
      const times = runs.map(run => run.get(event) ?? 0);
      expect(Math.min(...times)).toBeGreaterThan(20);
      expect(new Set(times).size).toBe(3);
    }
  });

  it("does not invent rides, chimes, workers or pickup games, or bank muted events", () => {
    const sample = streetEvents(() => 0);
    const empty = { ...all, working: false, cooking: false, port: null };
    for (let i = 0; i < 400; i++) {
      const w = i < 100 ? world : { ...world, riders: 8, minute: 600 };
      const e = sample(at, empty, i / 10, w, i !== 100);
      expect(Object.values(e).some(Boolean)).toBe(false);
    }
    expect(sample(at, all, 40, world, true).garage).toBe(false);
  });

  it("plays one bounce at a real local low point and forgets an absent ball", () => {
    const sample = streetEvents();
    const hits = [0.84, 0.48, 0.16, 0.45, 0.8, 0.18, null, 0.7].map((y, i) =>
      sample(at, all, i/10, { ...world, balls: y === null ? [] :
        [{ x: 10, z: 3, kind: "ball", id: "pickup", y }] }, true).bounce);
    expect(hits.filter(Boolean)).toHaveLength(1);
    expect(hits[3]?.point.x).toBe(10);
  });

  it("uses bodies by the fixture and stops work when they leave", () => {
    const shop = { ...at, x: 246, z: 2 };
    const site = blockAt(shop, []).garage!.point;
    const busy = blockAt(shop, [site]), empty = blockAt(shop, []);
    expect(busy.working).toBe(true);
    expect(empty.working).toBe(false);
    const sample = streetEvents(() => 0);
    for (let i = 0; i < 40; i++) sample(shop, busy, i/10, world, true);
    expect(sample(shop, empty, 4, world, true).garage).toBe(false);
    expect(sample(shop, busy, 4.5, world, true).garage).toBe(false);
  });
});
