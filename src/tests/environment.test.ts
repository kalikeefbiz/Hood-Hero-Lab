// Environment checks that need no renderer (HH-ENV-01, docs/environment/STANDARD.md). The checks
// that read the rendered geometry are in tests/strip-environment.spec.ts (src/strip/envAudit.ts).
import { describe, expect, test } from "vitest";
import * as THREE from "three";
import { WALLS, FENCES, DOORS, STOREFRONTS, HOUSES, GATHERING_SPOTS, type Rect, type Segment } from "../strip/cityMap";
import { STREETS } from "../strip/layout";
import { applyPlacement } from "../strip/placement";
import LIL_BIT_LANE from "../strip/generated/lilBitLane.json";

const PLAYER_RADIUS = 0.35;
const segDist = (x: number, z: number, s: Segment) => {
  const vx = s.bx - s.ax, vz = s.bz - s.az, l2 = vx * vx + vz * vz || 1;
  const t = Math.min(1, Math.max(0, ((x - s.ax) * vx + (z - s.az) * vz) / l2));
  return Math.hypot(x - (s.ax + vx * t), z - (s.az + vz * t));
};
const rectDist = (x: number, z: number, r: Rect) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

describe("placement", () => {
  test("a clone of a building turned 180° can be placed facing the other way", () => {
    // The loader clones the first copy of a GLB for every later copy (city.ts loadScene).
    const source = new THREE.Group();
    applyPlacement(source, { file: "x.glb", x: 0, z: 0, rotY: Math.PI });
    const clone = applyPlacement(source.clone(), { file: "x.glb", x: 5, z: 0 });
    clone.updateMatrixWorld(true);
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(clone.quaternion);
    expect(forward.z).toBeCloseTo(1, 6);
  });
  test("a placement can leave a named part out on that copy only", () => {
    const source = new THREE.Group();
    const garage = new THREE.Object3D(); garage.name = "Garage_tan"; source.add(garage);
    const kept = applyPlacement(source.clone(), { file: "x.glb", x: 0, z: 0 });
    const trimmed = applyPlacement(source.clone(), { file: "x.glb", x: 0, z: 0, omit: ["Garage_tan"] });
    expect(kept.getObjectByName("Garage_tan")!.visible).toBe(true);
    expect(trimmed.getObjectByName("Garage_tan")!.visible).toBe(false);
  });
  test("every turned placement is square to the street grid", () => {
    for (const a of STREETS.flatMap((s) => s.assets)) {
      const q = ((a.rotY ?? 0) / (Math.PI / 2));
      expect(Math.abs(q - Math.round(q)), `${a.file} at ${a.x},${a.z}`).toBeLessThan(1e-9);
    }
  });
});

describe("collision", () => {
  test("Lil Bit Lane's drawn fences and solid props are all solid (one source, street.py)", () => {
    for (const f of LIL_BIT_LANE.fences) expect(FENCES.some((g) => g.id === f.id && g.ax === f.ax && g.bz === f.bz), f.id).toBe(true);
    for (const s of LIL_BIT_LANE.solids) expect(WALLS.some((w) => w.id === s.id), s.id).toBe(true);
  });
  test("ids of walls and fences are unique within Lil Bit Lane's generated set", () => {
    const ids = [...LIL_BIT_LANE.fences, ...LIL_BIT_LANE.solids].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  test("every door, home, storefront and gathering spot can be stood on", () => {
    for (const a of [...DOORS, ...STOREFRONTS, ...HOUSES, ...GATHERING_SPOTS] as { x: number; z: number; label: string }[]) {
      const wall = WALLS.find((w) => rectDist(a.x, a.z, w) < PLAYER_RADIUS);
      const fence = FENCES.find((s) => segDist(a.x, a.z, s) < PLAYER_RADIUS);
      expect(wall?.id ?? fence?.id ?? null, a.label).toBeNull();
    }
  });
  test("Lil Bit Lane: each house's door anchor stands on its own porch steps' walk and gate", () => {
    // The walk, the gate and the anchor line up on the steps (street.py NORTH_STEPS / SOUTH_LOTS).
    const steps: Record<string, number> = { "res-home-01": -10.5, "res-home-02": -19.5, "res-home-03": -27.6,
      "res-home-04": -2.5, "res-home-05": -14.4, "res-home-06": -25.5, "res-home-07": 22.0 };
    for (const [id, x] of Object.entries(steps)) expect(HOUSES.find((h) => h.id === id)!.x, id).toBe(x);
  });
});
