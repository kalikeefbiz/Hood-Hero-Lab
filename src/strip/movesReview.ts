// ?sandbox&moves: a place to try the player's moves on a phone (docs/PLAYER_CONTROLLER.md). Stands the
// player on Lil Bit Lane between a yard fence to vault, the vacant lot's tall fence to climb, and a
// parked car to take cover behind. The car is a review prop: it isn't in the city or its map.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Rect } from "./cityMap";

export const MOVES_START = { x: -26, z: 9.2, heading: -Math.PI / 2, pitch: 0.24 };
const CAR = { x: -31, z: 4.05, length: 5.1 };
export const MOVES_SOLIDS: Rect[] = [
  { id: "review-car", top: 1.32, x0: CAR.x - CAR.length / 2, x1: CAR.x + CAR.length / 2, z0: CAR.z - 0.92, z1: CAR.z + 0.92 },
];

export async function addReviewCar(scene: THREE.Scene, loader: GLTFLoader, url: (p: string) => string) {
  const car = (await loader.loadAsync(url("assets/models/lowrider.glb"))).scene;
  const box = new THREE.Box3().setFromObject(car), size = box.getSize(new THREE.Vector3());
  car.scale.multiplyScalar(CAR.length / size.x);
  car.position.set(CAR.x, 0, CAR.z);
  car.updateMatrixWorld(true);
  car.position.y = -new THREE.Box3().setFromObject(car).min.y;
  car.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  scene.add(car);
}
