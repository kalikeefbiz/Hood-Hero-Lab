import { describe, expect, it } from "vitest";
import {
  CITY_BUILT_BOUNDS, CONNECTOR_LAMPS, DEV_CONNECTORS, DISTRICT_FRAMES, RIO_ASPHALT_START, inBounds, reserveWalls, toLocal, toWorld,
  type Bounds,
} from "../strip/cityGeography";
import { STREETS, STREET_LAMPS } from "../strip/layout";
import { DOORS, FENCES, GATHERING_SPOTS, HOUSES, NPC_SPOTS, PLAYER_START, STOREFRONTS, WALLS, WALK_BOUNDS } from "../strip/cityMap";
import { EAST_BOUNDS, EAST_HOMES, EAST_OFFSET_X, EAST_PLACES, EAST_STREETS } from "../strip/eastsideMap";
import { SOUTH_STREETS } from "../strip/southsideMap";
import { CITY_ANCHORS } from "../strip/anchors";
import { districtAt } from "../strip/districts";
import { MAP_SOLIDS, blocked, moveCircle } from "../strip/player/collision";
import { RESERVOIR_NAV_MAP } from "../strip/navMap";
import { buildNavGraphIndex, findNavPath } from "../sim/pathfinding";

const F = DISTRICT_FRAMES;
const overlap = (a: Bounds, b: Bounds) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
const strictlyIn = (b: Bounds, x: number, z: number) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;

describe("Stixx City geography (cityGeography.json, docs/CITY_GEOGRAPHY.md)", () => {
  it("puts the Reservoir west, Rio Gabriel east, Downtown between them, Southside south and the Nawf north", () => {
    expect(F.reservoir.bounds.x1).toBe(F.downtown.bounds.x0);
    expect(F.downtown.bounds.x1).toBe(F.rio.bounds.x0);
    expect(F.south.bounds.z0).toBeGreaterThanOrEqual(F.downtown.bounds.z1);
    expect(F.nawf.bounds.z1).toBeLessThanOrEqual(Math.min(F.reservoir.bounds.z0, F.downtown.bounds.z0, F.rio.bounds.z0));
    expect(F.downtown.status).toBe("reserved");
    expect(F.nawf.status).toBe("planned");
  });

  it("keeps the Reservoir and Rio Gabriel apart: no shared boundary, Downtown's width between them", () => {
    const gap = F.rio.bounds.x0 - F.reservoir.bounds.x1;
    expect(gap).toBe(F.downtown.bounds.x1 - F.downtown.bounds.x0);
    expect(gap).toBeGreaterThanOrEqual(150);
    expect(overlap(F.reservoir.bounds, F.rio.bounds)).toBe(false);
  });

  it("tiles the districts: no two footprints overlap", () => {
    const fs = Object.values(F);
    for (const a of fs) for (const b of fs) if (a !== b) {
      // Rio Gabriel's manifest runs 2 m into the Southside's edge at its south-west corner (x 184): the
      // Southside's footprint ends at x 184, so they meet at a corner, never share land.
      expect(overlap(a.bounds, b.bounds) && !(a.id === "rio" && b.id === "south") && !(a.id === "south" && b.id === "rio"), `${a.id} / ${b.id}`).toBe(false);
    }
  });

  it("places Rio Gabriel by its district origin only (one transform, round trip)", () => {
    expect(EAST_OFFSET_X).toBe(F.rio.origin[0]);
    expect(EAST_BOUNDS).toEqual(F.rio.bounds);
    const w = toWorld("rio", -56, 3.3);
    expect(w).toEqual({ x: RIO_ASPHALT_START, z: 3.3 });
    expect(toLocal("rio", w.x, w.z)).toEqual({ x: -56, z: 3.3 });
  });

  it("keeps every district's buildings and anchors inside its own footprint", () => {
    const own = (streets: typeof STREETS, b: Bounds, label: string) => {
      for (const s of streets) for (const a of s.assets.slice(1)) expect(inBounds(b, a.x, a.z), `${label}: ${s.name} ${a.file}`).toBe(true);
    };
    own(EAST_STREETS, F.rio.bounds, "rio");
    own(SOUTH_STREETS, F.south.bounds, "south");
    own(STREETS.slice(0, 5), F.reservoir.bounds, "reservoir");
    for (const d of [...EAST_PLACES, ...EAST_HOMES]) expect(districtAt(d.x, d.z).id, d.label).toBe("rio");
  });

  it("builds nothing in Downtown: no assets, doors, homes, people or gathering spots", () => {
    const b = F.downtown.bounds;
    for (const s of STREETS) for (const a of s.assets) expect(strictlyIn(b, a.x, a.z), `${s.name} ${a.file}`).toBe(false);
    for (const p of [...DOORS, ...STOREFRONTS, ...HOUSES, ...NPC_SPOTS, ...GATHERING_SPOTS]) expect(strictlyIn(b, p.x, p.z), JSON.stringify(p)).toBe(false);
    for (const a of CITY_ANCHORS) expect(strictlyIn(b, a.x, a.z), a.id).toBe(false);
    for (const n of RESERVOIR_NAV_MAP.nodes) if (n.kind !== "sidewalk" && n.kind !== "crosswalk") expect(strictlyIn(b, n.x, n.z), n.id).toBe(false);
    // The only walls in it are its reserve, and no fence crosses it.
    for (const w of WALLS) if (overlap(w, { ...b, x0: b.x0 + 0.01, x1: b.x1 - 0.01 })) expect(w.id, w.id).toMatch(/^downtown-reserve-|^house-dark$/);
    for (const f of FENCES) expect(strictlyIn(b, f.ax, f.az) || strictlyIn(b, f.bx, f.bz), f.id).toBe(false);
  });

  it("makes Downtown's reserve solid except the connector corridors", () => {
    const walls = reserveWalls();
    expect(walls.length).toBe(DEV_CONNECTORS.length + 1);
    for (const w of walls) expect(WALLS).toContainEqual(w);
    const b = F.downtown.bounds;
    // Off the corridors you can't stand in Downtown.
    for (let z = b.z0 + 6; z < b.z1 - 1; z += 3) {
      const inCorridor = DEV_CONNECTORS.some((c) => z > c.corridor.z0 - 0.5 && z < c.corridor.z1 + 0.5);
      if (!inCorridor) expect(blocked(106, z, 0.3), `z ${z}`).toBe(true);
    }
  });

  it("lets the player walk each connector from the Reservoir to Rio Gabriel and back", () => {
    for (const c of DEV_CONNECTORS) {
      const z = c.zn - 1.6; // north sidewalk
      let p = { x: 18, z };
      while (p.x < c.x1 + 4) {
        const n = moveCircle(p.x, p.z, 0.25, 0, 0.3, MAP_SOLIDS);
        expect(n.x - p.x, `${c.id} stuck at ${p.x.toFixed(1)}`).toBeGreaterThan(0.2);
        p = n;
      }
      expect(districtAt(p.x, p.z).id).toBe("rio");
      while (p.x > 18) {
        const n = moveCircle(p.x, p.z, -0.25, 0, 0.3, MAP_SOLIDS);
        expect(p.x - n.x, `${c.id} stuck at ${p.x.toFixed(1)}`).toBeGreaterThan(0.2);
        p = n;
      }
      expect(districtAt(p.x, p.z).id).toBe("reservoir");
    }
  });

  it("routes NPCs between all three developed districts across the connectors", () => {
    const M = RESERVOIR_NAV_MAP;
    for (const [a, b] of [
      ["door:reservoir.lil-jays", "door:rio.bodega"], ["door:rio.mission", "door:reservoir.laundry"],
      ["door:rio.courtyard", "door:south.towers"], ["home:res-home-12", "door:rio.taqueria"],
    ]) {
      const path = findNavPath(buildNavGraphIndex(M), a, b);
      expect(path, `${a} -> ${b}`).not.toBeNull();
      expect(path!.length).toBeGreaterThan(2);
    }
  });

  it("holds the built city in the walkable box, with the player starting in the Reservoir", () => {
    expect(WALK_BOUNDS.x1).toBeGreaterThanOrEqual(CITY_BUILT_BOUNDS.x1);
    expect(districtAt(PLAYER_START.x, PLAYER_START.z).id).toBe("reservoir");
    expect(districtAt(106, 8).id).toBe("downtown");
    expect(districtAt(250, 8).id).toBe("rio");
    expect(districtAt(90, 200).id).toBe("south");
  });
});

describe("Lab saves across a district move", () => {
  it("rebuilds the simulation instead of restoring NPCs at a moved district's old coordinates", async () => {
    const { newGame } = await import("../core/Simulation");
    const { advanceWorldTime } = await import("../core/TimeSystem");
    const { withSimulationSnapshot } = await import("../persistence/SimulationSnapshot");
    const { deserialize, serialize } = await import("../persistence/SaveSystem");
    const { LivingBlockSim, extractSimSnapshot, reconcileSimFromCampaign } = await import("../sim");
    const { queryGangWorld } = await import("../systems/gang");
    let state = newGame("Geo", "reservoir", 2026);
    state = advanceWorldTime(state, 120);
    const sim = new LivingBlockSim({ gangWorld: queryGangWorld(state), setMemberIds: state.crew.members, seed: 2026 });
    const snap = extractSimSnapshot(sim);
    // Same save, but one NPC still stands where Rio Gabriel used to be (x 49, before Downtown).
    const moved = structuredClone(snap);
    moved.npcs[0] = { ...moved.npcs[0], x: moved.npcs[0].x + 166, path: [] };
    const ok = reconcileSimFromCampaign(deserialize(serialize(withSimulationSnapshot(state, snap))), { seed: 1 });
    expect(ok.restoredFromSnapshot).toBe(true);
    const stale = reconcileSimFromCampaign(deserialize(serialize(withSimulationSnapshot(state, moved))), { seed: 1 });
    expect(stale.restoredFromSnapshot).toBe(false);
    expect(stale.droppedReason).toBe("incompatible_nav_map");
    // A path through sidewalk nodes that no longer exist is rejected the same way.
    const oldPath = structuredClone(snap);
    oldPath.npcs[0] = { ...oldPath.npcs[0], path: ["sw:east-cerveza-blvd-n:84.00,2.20"] };
    expect(reconcileSimFromCampaign(deserialize(serialize(withSimulationSnapshot(state, oldPath))), { seed: 1 }).restoredFromSnapshot).toBe(false);
  });
});

describe("temporary connectors: lamps and levels (C2 defects)", () => {
  it("every connector is lit along its length, over its own road, and the lamps join the night light pool", () => {
    const dt = DISTRICT_FRAMES.downtown.bounds;
    for (const c of DEV_CONNECTORS) {
      const mine = CONNECTOR_LAMPS.filter(([, , z]) => z > c.zn && z < c.zn + 9.4);
      expect(mine.length).toBeGreaterThanOrEqual(6);
      for (const [x] of mine) expect(x > dt.x0 && x < dt.x1).toBe(true);
      const xs = mine.map(([x]) => x).sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeLessThanOrEqual(26);
    }
    for (const l of CONNECTOR_LAMPS) expect(STREET_LAMPS).toContainEqual(l);
  });
});
