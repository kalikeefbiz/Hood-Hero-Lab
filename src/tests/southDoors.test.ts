import { describe, expect, it } from "vitest";
import { buildNavGraphIndex, DEFAULT_CITY_PLACE_INDEX, isPointWalkable, NPC_COLLISION_RADIUS, StreetCrowdSim, touchesStreetObstacle } from "../sim";
import { streetHeight } from "../strip/centralMap";
import { DISTRICT_FRAMES, inBounds } from "../strip/cityGeography";
import { DOORS, WALLS } from "../strip/cityMap";
import { PASSERSBY_NAV_MAP } from "../strip/navMap";
import { SOUTH_NPC_DOORS, SOUTH_NPC_SPOTS } from "../strip/southDoors";

const nav = buildNavGraphIndex(PASSERSBY_NAV_MAP);
const all = [
  ...SOUTH_NPC_DOORS.map((d) => ({ ...d, node: `sdoor:${d.id}` })),
  ...SOUTH_NPC_SPOTS.map((s) => ({ ...s, node: `sspot:${s.id}` })),
];

describe("doors and hangouts of the south side", () => {
  it("cover all three hoods with homes, and give Rio Gabriel hangouts", () => {
    for (const hood of ["south", "southwest", "southeast"])
      expect(SOUTH_NPC_DOORS.filter((d) => d.hood === hood && d.kind === "home").length, hood).toBeGreaterThan(15);
    for (const hood of ["south", "southwest", "southeast", "rio"])
      expect(SOUTH_NPC_SPOTS.filter((s) => s.hood === hood).length, hood).toBeGreaterThan(1);
    expect(new Set(all.map((a) => a.node)).size).toBe(all.length);
  });

  it("stand in their own hood, on clear level ground, joined to the city's sidewalks", () => {
    const street = nav.componentByNodeId.get("door:south.church");
    for (const a of all) {
      expect(inBounds(DISTRICT_FRAMES[a.hood].bounds, a.x, a.z), a.node).toBe(true);
      expect(streetHeight(a.x, a.z), a.node).toBe(0);
      expect(isPointWalkable(a.x, a.z, PASSERSBY_NAV_MAP, NPC_COLLISION_RADIUS), a.node).toBe(true);
      expect(nav.componentByNodeId.get(a.node), a.node).toBe(street);
    }
  });

  it("give the player no new doors, and leave boarded-up buildings empty", () => {
    const player = DOORS.filter((d) => SOUTH_NPC_DOORS.some((s) => Math.hypot(d.x - s.x, d.z - s.z) < 1.5));
    expect(player).toEqual([]);
    for (const d of SOUTH_NPC_DOORS)
      expect(DEFAULT_CITY_PLACE_INDEX.byId.has(`sdoor:${d.id}`), d.id).toBe(d.kind !== "vacant");
  });

  it("are used: people go in and come back out in each hood, and never walk through anything", () => {
    for (const [name, x, z] of [["Southside", 60, 204], ["South-West", -30, 204], ["South-East", 225, 204]] as const) {
      const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 7 });
      const at = { player: { x, z }, seen: () => true, targetCount: 45, hourOfDay: 14, danger: null };
      const inside = new Set<string>(), back = new Set<string>();
      let hits = 0;
      crowd.step(0, at);
      for (let t = 0; t < 15 * 300; t++) {
        const out = crowd.step(1 / 15, at);
        for (const p of out) {
          if (inside.has(p.id)) back.add(p.id);
          if (t % 5 === 0 && (touchesStreetObstacle(p.x, p.z, 0.22) || WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1))) hits++;
        }
        for (const p of crowd.getIndoorWalkers()) if (p.placeId.startsWith("sdoor:")) inside.add(p.id);
      }
      expect(hits, `${name} walked through something`).toBe(0);
      expect(inside.size, `${name} went in`).toBeGreaterThan(5);
      expect(back.size, `${name} came out`).toBeGreaterThan(1);
    }
  }, 60_000);
});
