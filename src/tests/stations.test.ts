import { describe, expect, it } from "vitest";
import { StreetCrowdSim } from "../sim/streetCrowd";
import { STATIONS, STATION_HOUSES, stationOf } from "../strip/stations";
import { WALLS } from "../strip/cityMap";

const HOODS = ["nawf", "reservoir", "downtown", "rio", "south", "southwest", "southeast"];

describe("train stops", () => {
  it("gives every hood one", () => {
    expect(STATIONS.map((s) => s.hood).sort()).toEqual([...HOODS].sort());
    for (const s of STATIONS) expect(stationOf(s.placeId)).toBe(s);
  });

  it("keeps the ground in front of the doors clear", () => {
    for (const s of STATION_HOUSES) {
      const [x, z] = s.front;
      expect(WALLS.filter((w) => x > w.x0 - 0.3 && x < w.x1 + 0.3 && z > w.z0 - 0.3 && z < w.z1 + 0.3).map((w) => w.id), s.id).toEqual([]);
    }
  });

  it("lets people off at every station house, out of its doors", () => {
    for (const s of STATION_HOUSES) {
      const sim = new StreetCrowdSim({ seed: 3 }), known = new Set<string | number>();
      let off = 0;
      for (let i = 0; i < 30 * 90; i++) {
        for (const p of sim.step(1 / 30, { player: { x: s.door[0], z: s.door[1] + 6 }, seen: () => true, targetCount: 30, hourOfDay: 8, danger: null })) {
          if (known.has(p.id)) continue;
          known.add(p.id);
          if (p.provenance?.originLabel?.startsWith("the train from")) {
            off++;
            expect(Math.hypot(p.x - s.door[0], p.z - s.door[1]), s.id).toBeLessThan(2);
          }
        }
      }
      expect(off, s.id).toBeGreaterThan(2);
    }
  }, 60_000);

  it("brings somebody who boarded at one stop out of another", () => {
    const sim = new StreetCrowdSim({ seed: 3 });
    const at = (id: string) => { const s = STATIONS.find((o) => o.id === id)!; return { player: { x: s.x, z: s.z + 8 }, seen: () => true, targetCount: 40, hourOfDay: 8, danger: null }; };
    for (let i = 0; i < 30 * 240; i++) sim.step(1 / 30, at("southwest"));
    const riders = (sim as unknown as { riders: { look: number; to: string }[] }).riders;
    const rider = riders.find((r) => r.to !== "nawf");
    expect(rider).toBeDefined();
    let met = false;
    for (let i = 0; i < 30 * 150 && !met; i++) met = sim.step(1 / 30, at(rider!.to)).some((p) => p.look === rider!.look);
    expect(met).toBe(true);
  }, 60_000);
});
