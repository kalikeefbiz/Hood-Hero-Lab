import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { fitCruiser } from "./cruiser";
import { motorPool } from "./interiors/central";
import { uiRoot } from "./uiRoot";
import { streetHeight } from "./centralMap";
import { transportPose } from "../sim/precinctRoute";
import { policeTime } from "../systems/PoliceState";
import type { GameState } from "../core/GameState";

/** The owner's cruiser, lightened by art/scpd/lighten.mjs with no visible drop. */
export const CRUISER = "assets/models/police-cruiser-214.glb";

/** A single model for the passenger's car. Both the camera and streaming focus
 * follow the campaign trip, including on the first frame after a reload. */
export function createPrecinctRide(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  loader: GLTFLoader,
  url: (path: string) => string,
  signal: AbortSignal,
  player: () => { x: number; z: number },
  parking: (present: boolean) => void,
) {
  const cruiser = new THREE.Group();
  cruiser.name = "Central Precinct transport";
  cruiser.visible = false;
  scene.add(cruiser);
  let active: ReturnType<typeof fitCruiser> | undefined;
  let parked: ReturnType<typeof fitCruiser> | undefined;
  let source: THREE.Group | undefined;
  let kit: THREE.Group | undefined;
  let loading = false,
    retryAt = 0,
    yaw = 0,
    equipped = false,
    checkUntil = 0;
  const button = document.createElement("button");
  button.className = "roof-kit walk-only";
  button.hidden = true;
  const label = () => {
    button.textContent = equipped ? "Remove roof lights" : "Equip roof lights";
  };
  label();
  button.onclick = () => {
    equipped = !equipped;
    active?.equip(equipped);
    parked?.equip(equipped);
    checkUntil = equipped ? performance.now() + 1600 : 0;
    parked?.flash(0, equipped);
    label();
  };
  uiRoot().append(button);
  function disposeSource(model: THREE.Group) {
    model.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        for (const v of Object.values(o.material)) if (v instanceof THREE.Texture) v.dispose();
        o.material.dispose();
      }
    });
  }
  signal.addEventListener(
    "abort",
    () => {
      button.remove();
      parking(false);
      parked?.dispose();
      active?.dispose();
      if (source) disposeSource(source);
      if (kit) disposeSource(kit);
      cruiser.removeFromParent();
    },
    { once: true },
  );
  function prepare() {
    if (loading || performance.now() < retryAt) return;
    loading = true;
    void loader
      .loadAsync(url(CRUISER))
      .then(({ scene: model, scenes }) => {
        const accessory = scenes[1];
        if (signal.aborted) {
          disposeSource(model);
          if (accessory) disposeSource(accessory);
          return;
        }
        source = model;
        kit = accessory;
        active = fitCruiser(model.clone(), kit);
        active.equip(equipped);
        cruiser.add(active.model);
      })
      .catch(() => {
        // Losing a phone signal must not trigger another network request every frame.
        retryAt = performance.now() + 5000;
        loading = false;
      });
  }
  return (s: GameState, dt: number) => {
    const call = s.police?.calls.find(
      (c) => c.contact && c.contact.phase !== "pending",
    );
    const trip = call?.contact?.trip;
    const p = player();
    const distance = Math.hypot(p.x - motorPool.x, p.z - motorPool.z);
    if (call || distance < 65) prepare();
    if (source && distance < 60 && !parked) {
      parked = fitCruiser(source.clone(), kit);
      parked.equip(equipped);
      parked.model.position.x += motorPool.x;
      parked.model.position.z += motorPool.z;
      parked.model.position.y += streetHeight(motorPool.x, motorPool.z) + 0.025;
      parked.model.name = "Central motor pool";
      scene.add(parked.model);
      parking(true);
    } else if (distance > 75 && parked) {
      parking(false);
      parked.dispose();
      parked = undefined;
    }
    // A quick equipment check at the motor pool ends automatically.
    if (parked && checkUntil) {
      const now = performance.now();
      parked.flash(now / 1000, now < checkUntil);
      if (now >= checkUntil) checkUntil = 0;
    }
    button.hidden =
      !parked ||
      !kit ||
      distance > 3.45 ||
      !!call ||
      s.characters[s.playerId]?.status !== "active";
    if (active && trip) {
      active.identify(
        s.police?.officers.find((o) => o.id === call?.primary)?.unit ?? "218",
      );
      active.flash(policeTime(s), !trip.arrived);
    }
    if (!trip) {
      active?.roll();
      cruiser.visible = false;
      return;
    }
    const pose = transportPose(trip, policeTime(s));
    active?.roll(pose);
    const y = streetHeight(pose.x, pose.z);
    cruiser.position.set(pose.x, y + 0.025, pose.z);
    cruiser.rotation.y = pose.heading + Math.PI / 2;
    if (!cruiser.visible) yaw = pose.heading;
    cruiser.visible = true;
    const delta = pose.heading - yaw;
    yaw +=
      Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-5 * dt));
    const forwardX = Math.sin(yaw),
      forwardZ = Math.cos(yaw);
    if (cruiser.children.length) {
      camera.position.set(
        pose.x - 7.5 * forwardX + 1.6 * forwardZ,
        y + 4.1,
        pose.z - 7.5 * forwardZ - 1.6 * forwardX,
      );
      camera.lookAt(pose.x + 1.5 * forwardX, y + 1, pose.z + 1.5 * forwardZ);
    } else {
      // On a slow or offline load, show the road from the passenger seat until the car is ready.
      camera.position.set(
        pose.x + 0.4 * forwardZ,
        y + 1.3,
        pose.z - 0.4 * forwardX,
      );
      camera.lookAt(pose.x + 10 * forwardX, y + 1, pose.z + 10 * forwardZ);
    }
    camera.updateMatrixWorld();
    return pose;
  };
}
