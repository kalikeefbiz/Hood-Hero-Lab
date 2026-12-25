import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { cityEdge, EDGE_STREETS } from "../strip/cityEdge";
import { WALLS } from "../strip/cityMap";

describe("the city's edge", () => {
  const { group } = cityEdge();
  const meshes = group.children as THREE.Mesh[];

  it("stays light: few draws in view, few triangles, one piece per material and stretch", () => {
    const triangles = meshes.reduce((n, m) => n + m.geometry.getAttribute("position").count / 3, 0);
    expect(meshes.length).toBeLessThanOrEqual(80);
    expect(triangles).toBeLessThan(150_000);
  });

  it("stands only behind the walls that end the walkable city", () => {
    const solid = WALLS.filter((w) => /^edge-/.test(w.id));
    expect(solid).toHaveLength(5);
    const p = new THREE.Vector3();
    for (const m of meshes.filter((m) => /Houses|Windows/.test((m.material as THREE.Material).name))) {
      const at = m.geometry.getAttribute("position");
      for (let i = 0; i < at.count; i++) {
        p.fromBufferAttribute(at, i);
        expect(p.x < -83 || p.x > 311 || Math.abs(p.z) > 378).toBe(true);
      }
    }
  });

  it("is the same every time it is built", () => {
    const again = cityEdge().group.children as THREE.Mesh[];
    expect([...again[2].geometry.getAttribute("position").array]).toEqual([...meshes[2].geometry.getAttribute("position").array]);
    expect(EDGE_STREETS.length).toBeGreaterThan(0);
  });
});
