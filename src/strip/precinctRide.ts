import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { streetHeight } from "./centralMap";
import { transportPose } from "../sim/precinctRoute";
import { policeTime } from "../systems/PoliceState";
import type { GameState } from "../core/GameState";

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
  function prepare() {
    if (loading || performance.now() < retryAt) return;
    loading = true;
    void loader
      .loadAsync(url("assets/models/police-cruiser.glb"))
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
          if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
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
      return;
    }
    const pose = transportPose(trip, policeTime(s));
    const y = streetHeight(pose.x, pose.z);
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
