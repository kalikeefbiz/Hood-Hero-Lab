import { readdirSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { uproot } from "../strip/trees";

const gltf = (file: string) => { const b = readFileSync(file); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };

describe("street trees", () => {
  it("takes an older street's trees out and remembers where each trunk stood", () => {
    const street = new THREE.Group(), bark = new THREE.MeshBasicMaterial({ name: "SS_Bark" }), leaves = new THREE.MeshBasicMaterial({ name: "SS_Leaves" });
    for (const x of [-10, 12]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3), bark), crown = new THREE.Mesh(new THREE.SphereGeometry(2), leaves);
      trunk.position.set(x, 1.5, 4); crown.position.set(x, 4, 4);
      street.add(trunk, crown);
    }
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ name: "S_Kerb" }));
    street.add(kerb);
    expect(uproot(street).map(([x, z]) => [Math.round(x), Math.round(z)])).toEqual([[-10, 4], [12, 4]]);
    expect(street.children).toEqual([kerb]);
  });
  it("still has a place for every tree of the Nawf and Downtown after packing", () => {
    for (const hood of ["nawf", "downtown"]) {
      const files = readdirSync(`public/assets/${hood}`).filter((f) => f.endsWith(".glb"));
      const spots = files.flatMap((f) => gltf(`public/assets/${hood}/${f}`).materials.flatMap((m: { extras?: { trees?: number[][] } }) => m.extras?.trees ?? []));
      expect(spots.length, hood).toBeGreaterThan(10);
      for (const s of spots) expect(s.length === 4 && s.every(Number.isFinite) && s[2] > 3 && s[2] < 11, `${hood} ${s}`).toBe(true);
    }
  });
  it("keeps each tree light enough to stand in rows", () => {
    const g = gltf("public/assets/trees.glb");
    expect(g.meshes.length).toBe(3);
    for (const m of g.meshes) expect(g.accessors[m.primitives[0].indices].count / 3, m.name).toBeLessThan(1200);
  });
});
