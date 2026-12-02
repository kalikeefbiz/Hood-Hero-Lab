import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { locationById } from "../board/locations";
import { SOUTH_DOORS, SOUTH_FENCES, SOUTH_STREETS, SOUTH_WALLS } from "../strip/southsideMap";
import { WALLS, WALK_BOUNDS } from "../strip/cityMap";

const inside = (x: number, z: number, r: { x0: number; x1: number; z0: number; z1: number }) =>
  x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

describe("Southside map (generated from art/southside/placement.json)", () => {
  it("opens only real Southside places, one door each", () => {
    const ids = SOUTH_DOORS.map((d) => d.locationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(locationById(id!)?.zone).toBe("south");
  });
  it("puts every door where the player can stand", () => {
    for (const d of SOUTH_DOORS) {
      expect(inside(d.x, d.z, WALK_BOUNDS)).toBe(true);
      for (const w of WALLS) expect(inside(d.x, d.z, w), `${d.locationId} inside ${w.id}`).toBe(false);
    }
  });
  it("keeps buildings apart and every asset on disk", () => {
    SOUTH_WALLS.forEach((a, i) =>
      SOUTH_WALLS.slice(i + 1).forEach((b) =>
        expect(a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1, `${a.id} overlaps ${b.id}`).toBe(false)));
    for (const s of SOUTH_STREETS) for (const a of s.assets) expect(existsSync(`public/${a.file}`), a.file).toBe(true);
    expect(SOUTH_FENCES.length).toBeGreaterThan(0);
  });
  it("keeps every building off the roads and sidewalks", () => {
    // street z is the road centre; road 9.4 m plus a 3.2 m sidewalk each side
    for (const s of SOUTH_STREETS) {
      const band = { x0: 14, x1: 176, z0: s.z - 7.9, z1: s.z + 7.9 };
      for (const w of SOUTH_WALLS)
        expect(w.x0 < band.x1 && band.x0 < w.x1 && w.z0 < band.z1 && band.z0 < w.z1, `${w.id} on ${s.name}`).toBe(false);
    }
  });
});
