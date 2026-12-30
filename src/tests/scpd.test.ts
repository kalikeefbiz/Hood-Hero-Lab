import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { fitCruiser } from "../strip/cruiser";
import {
  booking,
  cellAssignments,
  cells,
  stationPosts,
} from "../strip/interiors/central";
import { NORTH_DOORS } from "../strip/northDoors";
import { blocked, MAP_SOLIDS, moveCircle } from "../strip/player/collision";
import { precinct } from "../sim/precinctRoute";
import type { GameState } from "../core/GameState";

function state() {
  return {
    playerId: "me",
    street: {
      custody: [
        { character: "me", status: "held" },
        { character: "one", status: "held" },
        { character: "two", status: "released" },
        { character: "three", status: "held" },
      ],
    },
  } as unknown as GameState;
}

describe("Central Precinct", () => {
  it("keeps both approaches open straight through the threshold", () => {
    const doors = NORTH_DOORS.filter(
      (d) => d.locationId === "downtown.precinct",
    );
    expect(doors.map((d) => [d.x, d.z])).toEqual([
      [130.45, 19.72],
      [127.55, 19.72],
    ]);
    expect(precinct).toBe(doors[0]);
    for (const { x } of doors) {
      const p = moveCircle(x, 17, 0, 8, 0.32, MAP_SOLIDS);
      expect(p.x).toBeCloseTo(x);
      expect(p.z).toBeCloseTo(25);
      expect(moveCircle(p.x, p.z, 0, -8, 0.32, MAP_SOLIDS).z).toBeCloseTo(17);
    }
  });
  it("connects the lobby to every work area, never through a locked cell", () => {
    const seen = new Set<number>(),
      queue = [[129, 23]];
    // Halves of a metre. Include the perimeter, so an opening out back fails.
    while (queue.length) {
      const [x, z] = queue.pop()!;
      const key = x * 1000 + z;
      if (seen.has(key) || z < 21 || blocked(x, z, 0.32)) continue;
      expect(x).toBeGreaterThan(116);
      expect(x).toBeLessThan(142);
      expect(z).toBeLessThan(41);
      seen.add(key);
      queue.push([x + 0.5, z], [x - 0.5, z], [x, z + 0.5], [x, z - 0.5]);
    }
    for (const [x, z] of [
      [119, 24],
      [137.5, 24],
      [137.5, 30],
      [139, 38],
      [126, 25],
      [132, 25],
      [120, 31],
      [126, 35],
    ]) {
      expect(seen.has(x * 1000 + z), String([x, z])).toBe(true);
    }
    for (const z of [24, 30]) expect(blocked(139, z, 0.32)).toBe(true); // interview tables
    expect(blocked(booking.x, booking.z, 0.32)).toBe(false);
    for (const { x, z } of cells) {
      expect(blocked(x, z, 0.32)).toBe(false);
      expect(seen.has(x * 1000 + 38.5)).toBe(false);
      expect(moveCircle(x, z, 0, -5, 0.32, MAP_SOLIDS).z).toBeGreaterThan(36);
    }
  });
  it("only houses held people and retires their figures on release", () => {
    const s = state();
    expect(cellAssignments(s).map((p) => p.id)).toEqual(["one", "three"]);
    expect(stationPosts(s, 0, 0, 0)).toEqual([]);
    const posts = stationPosts(s, 125, 34, 3);
    expect(posts.find((p) => p.key === "central:guard")?.motion).toBe("walk");
    expect(posts.filter((p) => p.key.includes("held"))).toHaveLength(2);
    s.street.custody = [];
    expect(
      stationPosts(s, 125, 34, 9).some((p) => p.key.includes("held")),
    ).toBe(false);
  });
});

describe("SCPD SUV", () => {
  it("provides a one-primitive exterior for the board's instanced loader", () => {
    const b = readFileSync("public/assets/models/police-cruiser.glb");
    const gltf = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
    expect(gltf.meshes).toHaveLength(1);
    expect(gltf.meshes[0].primitives).toHaveLength(1);
    expect(gltf.materials).toHaveLength(1);
    expect(
      gltf.materials[0].pbrMetallicRoughness.baseColorTexture,
    ).toBeDefined();
    expect(
      gltf.accessors[gltf.meshes[0].primitives[0].indices].count / 3,
    ).toBeLessThan(12000);
  });
  it("ships separate interior lenses and unit panels in the game GLB", () => {
    const b = readFileSync("public/assets/models/police-cruiser-214.glb");
    const gltf = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
    expect(gltf.materials.map((m: { name: string }) => m.name)).toEqual(
      expect.arrayContaining(["SCPDRed", "SCPDBlue", "Unit", "Gold leaf"]),
    );
    expect(gltf.scenes).toHaveLength(2);
    expect(gltf.nodes[gltf.scenes[1].nodes[0]].name).toBe(
      "Exterior emergency lights",
    );
    expect(gltf.nodes[0].children).not.toContain(gltf.scenes[1].nodes[0]);
    expect(gltf.nodes[0].extras.modules).toEqual(
      expect.arrayContaining([
        "Hood",
        "Front wing L",
        "Rear door R",
        "Liftgate",
        "Roof panel",
        "Rear bumper",
        "Front bumper",
        "Front wheel housing L",
        "Prisoner partition",
        "Push bumper",
        "Concealed light packs",
      ]),
    );
    for (const name of ["SCPDRed", "SCPDBlue"]) {
      const mesh = gltf.meshes.find((m: { name: string }) => m.name === name);
      const bounds = gltf.accessors[mesh.primitives[0].attributes.POSITION];
      expect(bounds.min[0]).toBeLessThan(-0.6);
      expect(bounds.max[0]).toBeGreaterThan(2);
      expect(bounds.min[1]).toBeGreaterThan(1.2);
    }
  });
  it("isolates the signals and attaches and removes a bar without rescaling", () => {
    const source = new THREE.Group();
    for (const name of ["SCPDRed", "SCPDBlue"]) {
      const m = new THREE.MeshStandardMaterial();
      m.name = name;
      source.add(new THREE.Mesh(new THREE.BoxGeometry(5, 2, 2), m));
    }
    const slot = new THREE.Group(),
      axle = new THREE.Group();
    slot.name = "SCPD_RoofSocket";
    axle.name = "Front axle";
    axle.userData.tireRadius = 0.45;
    source.add(slot, axle);
    const kit = new THREE.Group();
    kit.add(source.children[0].clone());
    const a = fitCruiser(source.clone(), kit),
      b = fitCruiser(source.clone(), kit);
    a.roll({ x: 2, z: 3 });
    a.roll({ x: 2, z: 4 });
    expect(a.model.getObjectByName("Front axle")!.rotation.z).toBeCloseTo(
      1 / (0.45 * 0.95),
    );
    expect(b.model.getObjectByName("Front axle")!.rotation.z).toBeCloseTo(0);
    const light = (o: typeof a, n: number) =>
      (
        o.model.children[n] as THREE.Mesh<
          THREE.BoxGeometry,
          THREE.MeshStandardMaterial
        >
      ).material.emissiveIntensity;
    expect(a.model.getObjectByName("Removable light bar")).toBeUndefined();
    const size = new THREE.Box3().setFromObject(a.model);
    expect(size.min.y).toBeCloseTo(0);
    expect(size.max.x - size.min.x).toBeCloseTo(4.75);
    a.equip(true);
    a.equip(true);
    a.flash(0, true);
    expect(a.model.getObjectByName("SCPD_RoofSocket")?.children).toHaveLength(
      1,
    );
    expect(light(a, 0)).toBeGreaterThan(0);
    expect(light(b, 0)).toBe(0);
    a.flash(0.34, true);
    expect(light(a, 0)).toBe(0);
    expect(light(a, 1)).toBeGreaterThan(0);
    a.equip(false);
    a.flash(0.34, false);
    expect(light(a, 1)).toBe(0);
    expect(new THREE.Box3().setFromObject(a.model).equals(size)).toBe(true);
    a.dispose();
    b.dispose();
  });
});
