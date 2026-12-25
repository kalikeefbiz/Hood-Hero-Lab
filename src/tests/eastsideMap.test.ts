import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { locationById } from "../board/locations";
import {
  EAST_AVENUES, EAST_FENCES, EAST_GRID, EAST_HOMES, EAST_PLACES, EAST_STOREFRONTS, EAST_STREETS, EAST_WALLS,
} from "../strip/eastsideMap";
import { DOORS, STOREFRONTS, WALLS, WALK_BOUNDS } from "../strip/cityMap";
import { STREETS } from "../strip/layout";
import { anchorById } from "../strip/anchors";
import { RESERVOIR_NAV_MAP } from "../strip/navMap";
import { DEV_CONNECTORS, RESERVOIR_ASPHALT_END, RIO_ASPHALT_START } from "../strip/cityGeography";

const inside = (x: number, z: number, r: { x0: number; x1: number; z0: number; z1: number }) =>
  x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
const overlaps = (a: { x0: number; x1: number; z0: number; z1: number }, b: typeof a) =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

describe("Eastside map (generated from Gemini's public/assets/eastside/placement.json)", () => {
  it("is part of the city", () => {
    for (const s of EAST_STREETS) expect(STREETS).toContain(s);
    for (const w of EAST_WALLS) expect(WALLS).toContain(w);
    for (const s of EAST_STOREFRONTS) expect(STOREFRONTS).toContain(s);
  });
  it("stands Rio Gabriel's seven registry places at their doors, once each", () => {
    const ids = EAST_PLACES.map((d) => d.locationId!);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual(["rio.angels-mural", "rio.auto", "rio.bodega", "rio.courtyard", "rio.liquor", "rio.mission", "rio.taqueria"]);
    for (const id of ids) {
      expect(locationById(id)?.zone).toBe("rio");
      // A live door since the location API resolves rio.* (#150), under the same id.
      expect(DOORS.filter((d) => d.locationId === id)).toHaveLength(1);
      expect(anchorById(id)?.kind).toBe("place");
      expect(RESERVOIR_NAV_MAP.nodes.some((n) => n.id === `door:${id}`)).toBe(true);
    }
  });
  it("puts every door and porch where the player can stand", () => {
    for (const d of [...EAST_PLACES, ...EAST_STOREFRONTS, ...EAST_HOMES]) {
      expect(inside(d.x, d.z, WALK_BOUNDS)).toBe(true);
      for (const w of WALLS) expect(inside(d.x, d.z, w), `${d.label} inside ${w.id}`).toBe(false);
    }
  });
  it("keeps buildings apart, from the Reservoir and the Southside too, and every asset on disk", () => {
    const lot = (id: string) => id.match(/^east-lot-rio-[a-z]+/)?.[0]; // a lot's own fence corners and stalls may meet
    for (const a of EAST_WALLS)
      for (const b of WALLS) if (a !== b && !(lot(a.id) && lot(a.id) === lot(b.id))) expect(overlaps(a, b), `${a.id} overlaps ${b.id}`).toBe(false);
    for (const s of EAST_STREETS) for (const a of s.assets) expect(existsSync(`public/${a.file}`), a.file).toBe(true);
    expect(EAST_FENCES.length).toBeGreaterThan(0);
  });
  it("keeps every building off the roads and sidewalks", () => {
    for (const g of EAST_GRID) {
      const band = { x0: g.x0, x1: g.x1, z0: g.zn - 3.19, z1: g.zn + 12.59 }; // 1 cm slack: fronts sit on the sidewalk edge
      for (const w of EAST_WALLS) expect(overlaps(w, band), `${w.id} on ${g.street}`).toBe(false);
    }
    for (const a of EAST_AVENUES) {
      const band = { x0: a.x0 - 3.19, x1: a.x1 + 3.19, z0: -116, z1: 114 };
      for (const w of EAST_WALLS) expect(overlaps(w, band), `${w.id} on ${a.street}`).toBe(false);
    }
  });
  it("lines its streets up with the Reservoir's; a temporary connector across Downtown joins three", () => {
    const res = new Map(STREETS.slice(0, 5).map((s) => [s.z, s.name]));
    for (const s of EAST_STREETS) expect(res.get(s.z), s.name).toBeDefined();
    for (const g of EAST_GRID) expect(g.x0).toBe(RIO_ASPHALT_START); // its west edge, east of Downtown
    for (const c of DEV_CONNECTORS) {
      const g = EAST_GRID.find((e) => e.street === c.east)!;
      const w = STREETS.find((s) => s.name === c.west)!;
      expect(g.zn, c.id).toBe(c.zn);
      expect(Math.abs(w.z - (c.zn + 4.7)), c.id).toBeLessThan(0.1);
      expect([c.x0, c.x1]).toEqual([RESERVOIR_ASPHALT_END, g.x0]);
    }
  });
  it("is reachable on foot for NPCs from the Reservoir", () => {
    const M = RESERVOIR_NAV_MAP;
    const adj = new Map<string, string[]>();
    for (const e of M.edges) for (const [a, b] of [[e.from, e.to], [e.to, e.from]]) adj.set(a, [...(adj.get(a) ?? []), b]);
    const seen = new Set(["door:reservoir.lil-jays"]);
    const q = [...seen];
    while (q.length) for (const n of adj.get(q.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); }
    for (const d of [...EAST_PLACES.map((p) => p.locationId!), ...EAST_STOREFRONTS.map((s) => s.id)]) expect(seen.has(`door:${d}`), d).toBe(true);
    expect(M.missingConnections.filter((m) => /east|rio/i.test(m) && !/portals/.test(m))).toEqual([]);
  });
});
