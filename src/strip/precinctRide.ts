import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { streetHeight } from "./centralMap";
import { transportPose } from "../sim/precinctRoute";
import { policeTime } from "../systems/PoliceState";
import type { GameState } from "../core/GameState";

/** The full quality cruiser Keith supplied, unreduced. `police-cruiser.glb` is the old board's low-detail car and
 * must not be used on the street. */
export const CRUISER = "assets/models/police-cruiser-214.glb";
const LAMPS: Record<string, number> = { SCPDRed: 0xff0610, SCPDBlue: 0x054aff };

/** A single model for the passenger's car. Both the camera and streaming focus
 * follow the campaign trip, including on the first frame after a reload. */
export function createPrecinctRide(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  loader: GLTFLoader,
  url: (path: string) => string,
  signal: AbortSignal,
) {
  const cruiser = new THREE.Group();
  cruiser.name = "Central Precinct transport";
  cruiser.visible = false;
  scene.add(cruiser);
  let loading = false,
    retryAt = 0;
  let yaw = 0;
  let last: { x: number; z: number } | undefined;
  /** Each axle turns about its own middle; the file says how big its tires are. */
  const axles: { node: THREE.Object3D; radius: number }[] = [];
  const lamps: THREE.MeshStandardMaterial[] = [];
  function prepare() {
    if (loading || performance.now() < retryAt) return;
    loading = true;
    void loader
      .loadAsync(url(CRUISER))
      .then(({ scene: model }) => {
        if (signal.aborted) {
          model.traverse((o) => {
            if (o instanceof THREE.Mesh) {
              o.geometry.dispose();
              o.material.map?.dispose();
              o.material.dispose();
            }
          });
          return;
        }
        const box = new THREE.Box3().setFromObject(model, true);
        const scale = 4.75 / (box.max.x - box.min.x);
        const centre = box.getCenter(new THREE.Vector3());
        model.scale.multiplyScalar(scale);
        model.position.set(-centre.x, -box.min.y, -centre.z).multiplyScalar(scale);
        model.traverse((o) => {
          if (o.userData.tireRadius) axles.push({ node: o, radius: o.userData.tireRadius * scale });
          if (!(o instanceof THREE.Mesh)) return;
          o.castShadow = !o.material.transparent;
          o.receiveShadow = true;
          if (o.material.alphaTest > 0 && o.material.map) {
            // The gold lettering is cut out hard in the file, which eats letters away at a distance. Blend it.
            Object.assign(o.material, { alphaTest: 0.02, transparent: true, depthWrite: false });
            o.material.map.anisotropy = 8;
            o.castShadow = false;
          }
          const glow = LAMPS[o.material.name];
          if (glow === undefined || lamps.includes(o.material)) return;
          o.material.emissive.setHex(glow);
          o.material.emissiveIntensity = 0;
          lamps.push(o.material);
        });
        cruiser.add(model);
      })
      .catch(() => {
        // Losing a phone signal must not trigger another network request every frame.
        retryAt = performance.now() + 5000;
        loading = false;
      });
  }
  return (s: GameState, dt: number) => {
    const contact = s.police?.calls.find((c) => c.contact && c.contact.phase !== "pending")?.contact;
    if (contact) prepare();
    const trip = contact?.trip;
    if (!trip) {
      cruiser.visible = false;
      last = undefined;
      return;
    }
    const pose = transportPose(trip, policeTime(s));
    const y = streetHeight(pose.x, pose.z);
    // The nose faces local -X, so rolling forward is a positive turn about Z.
    if (last) for (const a of axles) a.node.rotation.z += Math.hypot(pose.x - last.x, pose.z - last.z) / a.radius;
    last = { x: pose.x, z: pose.z };
    // Red and blue take turns, two quick flashes each, until the car arrives.
    const beat = Math.floor(performance.now() / 83) % 8;
    for (const m of lamps) {
      const b = m.name === "SCPDRed" ? beat : (beat + 4) % 8;
      m.emissiveIntensity = !trip.arrived && (b === 0 || b === 2) ? 2.5 : 0;
    }
    cruiser.position.set(pose.x, y + 0.025, pose.z);
    cruiser.rotation.y = pose.heading + Math.PI / 2;
    if (!cruiser.visible) yaw = pose.heading;
    cruiser.visible = true;
    const delta = pose.heading - yaw;
    yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-5 * dt));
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
      camera.position.set(pose.x + 0.4 * forwardZ, y + 1.3, pose.z - 0.4 * forwardX);
      camera.lookAt(pose.x + 10 * forwardX, y + 1, pose.z + 10 * forwardZ);
    }
    camera.updateMatrixWorld();
    return pose;
  };
}
