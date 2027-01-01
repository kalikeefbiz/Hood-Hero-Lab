import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { GameState } from "../core/GameState";
import { createPrecinctRide } from "../strip/precinctRide";
import { motorPool } from "../strip/interiors/central";
import { transportPose } from "../sim/precinctRoute";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const abort = new AbortController();
  const button = { remove: vi.fn(), onclick: () => {}, hidden: true };
  const root = { append: vi.fn() };
  vi.stubGlobal("document", {
    querySelector: () => root,
    createElement: () => button,
  });
  const loader = new GLTFLoader();
  const load = vi.spyOn(loader, "loadAsync");
  const player = { x: 0, z: 0 };
  const obstacle = vi.fn();
  const update = createPrecinctRide(
    scene,
    camera,
    loader,
    (path) => path,
    abort.signal,
    () => player,
    obstacle,
  );
  const contact = {
    phase: "transport",
    trip: { start: { x: 10.3, z: -21 }, started: 0, arrived: false },
  };
  const s = {
    day: 1,
    cycleElapsedMs: 4000,
    playerId: "mc",
    characters: { mc: { status: "active" } },
    police: {
      officers: [{ id: "p", unit: "214" }],
      calls: [{ primary: "p", contact }],
    },
  } as unknown as GameState;
  const car = scene.getObjectByName("Central Precinct transport")!;
  const step = () => update(s, 0.04);
  return {
    s,
    player,
    step,
    car,
    contact,
    abort,
    load,
    camera,
    button,
    obstacle,
    scene,
  };
}

describe("Central transport presentation", () => {
  it("follows a restored passenger before the SUV arrives, turns and grounds the shipped model once", async () => {
    // Parse the real GLB. The browser tests cover texture decoding.
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal("createImageBitmap", async () => ({ width: 1, height: 1 }));
    const glb = readFileSync("public/assets/models/police-cruiser-214.glb");
    const model = await new GLTFLoader().parseAsync(
      Uint8Array.from(glb).buffer,
      "",
    );
    const {
      s,
      player,
      car,
      camera,
      step,
      contact,
      scene,
      load,
      abort,
      button,
      obstacle,
    } = setup();
    load.mockResolvedValue(model);
    const onRoad = step()!;
    expect(onRoad).toEqual(transportPose(contact.trip, 4));
    expect(car.visible).toBe(true);
    expect(car.children).toHaveLength(0);
    expect(camera.position.y - car.position.y).toBeCloseTo(1.275);
    await Promise.resolve();
    expect(car.children).toHaveLength(1);
    step();
    expect(camera.position.y - car.position.y).toBeCloseTo(4.075);
    const kit = "Removable light bar";
    expect(car.getObjectByName(kit)).toBeUndefined();
    expect(car.getObjectByName("SCPD_RoofSocket")).toBeDefined();
    const wheel = car.getObjectByName("Front_axle")!;
    const start = wheel.rotation.z;
    const forward = new THREE.Vector3(-1, 0, 0).applyQuaternion(car.quaternion);
    expect(forward.z).toBeCloseTo(1);
    s.cycleElapsedMs = 11000;
    step();
    expect(car.rotation.y).not.toBeCloseTo(onRoad.heading + Math.PI / 2);
    expect(wheel.rotation.z).not.toBeCloseTo(start);
    expect(load).toHaveBeenCalledTimes(1);
    Object.assign(player, motorPool);
    // The parked unit has its own lens state.
    s.cycleElapsedMs = 11350;
    step();
    const parked = scene.getObjectByName("Central motor pool")!;
    const lens = (root: THREE.Object3D) =>
      (
        root.getObjectByName("SCPDRed") as THREE.Mesh<
          THREE.BufferGeometry,
          THREE.MeshStandardMaterial
        >
      ).material;
    expect(lens(parked)).not.toBe(lens(car));
    expect(lens(parked).emissiveIntensity).toBe(0);
    expect(lens(car).emissiveIntensity).toBeGreaterThan(0);
    expect(obstacle).toHaveBeenCalledWith(true);
    contact.trip.arrived = true;
    s.cycleElapsedMs = 45000;
    expect(step()?.arrived).toBe(true);
    expect(lens(car).emissiveIntensity).toBe(0);
    s.police!.calls.length = 0;
    step();
    expect(car.visible).toBe(false);
    expect(button.hidden).toBe(false);
    button.onclick();
    expect(parked.getObjectByName(kit)).toBeDefined();
    expect(car.getObjectByName(kit)).toBeDefined();
    button.onclick();
    expect(parked.getObjectByName(kit)).toBeUndefined();
    expect(car.getObjectByName(kit)).toBeUndefined();
    abort.abort();
    expect(scene.children).toHaveLength(0);
    expect(obstacle).toHaveBeenLastCalledWith(false);
    expect(button.remove).toHaveBeenCalledOnce();
  }, 30000);

  it("backs off on lost signal and releases a late model after leaving the city", async () => {
    const { step, load, abort, car, scene } = setup();
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    const model = new THREE.Group(),
      kit = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial(),
    );
    const cleanup = vi.spyOn(mesh.geometry, "dispose");
    kit.add(mesh);
    load
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ scene: model, scenes: [model, kit] } as Awaited<
        ReturnType<GLTFLoader["loadAsync"]>
      >);
    step();
    await Promise.resolve();
    await Promise.resolve();
    now.mockReturnValue(5999);
    step();
    expect(load).toHaveBeenCalledOnce();
    now.mockReturnValue(6000);
    step();
    expect(load).toHaveBeenCalledTimes(2);
    abort.abort();
    await Promise.resolve();
    expect(cleanup).toHaveBeenCalledOnce();
    expect(car.children).toHaveLength(0);
    expect(scene.children).toHaveLength(0);
  });
});
