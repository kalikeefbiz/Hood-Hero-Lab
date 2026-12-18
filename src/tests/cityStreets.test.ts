import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CENTRAL_WALLS,
  DOWNTOWN_STREETS,
  NAWF_STREETS,
  streetHeight,
} from "../strip/centralMap";
import { districtAt, planStreets } from "../strip/districts";
import { STREETS } from "../strip/layout";
import {
  blocked,
  moveCircle,
  resolveCircle,
  MAP_SOLIDS,
} from "../strip/player/collision";
import { DOORS, HOUSES, STOREFRONTS } from "../strip/cityMap";

function traverse(x: number, z: number, endX: number, endZ: number) {
  const steps = Math.ceil(Math.hypot(endX - x, endZ - z) / 0.25);
  const dx = (endX - x) / steps,
    dz = (endZ - z) / steps;
  let p = { x, z };
  for (let i = 0; i < steps; i++) {
    const n = moveCircle(p.x, p.z, dx, dz, 0.3, MAP_SOLIDS);
    if (Math.hypot(n.x - p.x - dx, n.z - p.z - dz) > 0.001)
      throw new Error(`Blocked at ${p.x}, ${p.z} heading for ${endX}, ${endZ}`);
    if (Math.abs(streetHeight(n.x, n.z) - streetHeight(p.x, p.z)) > 0.201)
      throw new Error(`Height discontinuity at ${p.x}, ${p.z}`);
    p = n;
  }
  return districtAt(p.x, p.z).id;
}

describe("Stixx City exterior routes", () => {
  it("joins the three existing districts to the north through walkable roads", () => {
    expect(traverse(106, 118, 106, -353)).toBe("nawf");
    expect(traverse(10.3, -86, 10.3, -344)).toBe("nawf");
    expect(traverse(260, -88, 260, -344)).toBe("nawf");
    expect(traverse(106, -140, 106, 116)).toBe("south");
    for (const z of [-344, -300, -252, -210, -162]) traverse(-75, z, 304, z);
  });
  it("supports climbing and descending the station and city hall steps", () => {
    traverse(66, -308.98, 98, -308.98);
    expect(streetHeight(96, -308.98)).toBeCloseTo(6.84);
    traverse(98, -308.98, 66, -308.98);
    traverse(83, 9, 83, -5);
    traverse(83, -5, 83, 9);
  });
  it("keeps indexed collision equivalent to the full list at every new footprint", () => {
    const full = { ...MAP_SOLIDS, rects: [...MAP_SOLIDS.rects] };
    for (const w of CENTRAL_WALLS) {
      for (const [x, z] of [
        [w.x0 - 0.14, w.z0 - 0.15],
        [w.x1 + 0.11, w.z1 + 0.16],
        [(w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2],
      ]) {
        expect(resolveCircle(x, z, 0.3, MAP_SOLIDS), w.id).toEqual(
          resolveCircle(x, z, 0.3, full),
        );
      }
    }
  });
  it("streams the right scenery at each arrival, keeping door lists unchanged", () => {
    const streets = [...DOWNTOWN_STREETS, ...NAWF_STREETS];
    for (const s of streets) {
      for (const a of s.assets)
        expect(existsSync("public/" + a.file), a.file).toBe(true);
    }
    for (const [x, z] of [
      [103, 24],
      [13.65, -201.5],
      [9, -207],
      [63.8, -303.2],
    ]) {
      expect(blocked(x, z, 0.3)).toBe(false);
      const { required, district } = planStreets(STREETS, { x, z });
      expect(district?.id).toBe(z < -118 ? "nawf" : "downtown");
      expect(required.length).toBeGreaterThan(0);
      expect(required.every((s) => streets.includes(s))).toBe(true);
    }
    for (const d of [...DOORS, ...HOUSES, ...STOREFRONTS])
      expect(["nawf", "downtown"]).not.toContain(districtAt(d.x, d.z).id);
    expect(new Set(CENTRAL_WALLS.map((w) => w.id)).size).toBe(
      CENTRAL_WALLS.length,
    );
  });
});
