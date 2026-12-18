import type { Vector3 } from "three";
import type { Rig } from "./rig.js";
export interface AstraEnvironment {
  id: number; spawn: Vector3; heading: number; radius: number;
  blocks: unknown[]; height(x: number, z: number): number;
}
export interface AstraInput { move?: Vector3; speed?: number; heading?: number; strafe?: boolean; look?: number; elevation?: number }
export class Motion {
  constructor(id?: number, environment?: AstraEnvironment);
  rig: Rig; pos: Vector3; yaw: number; speed: number; bound: number; world: AstraEnvironment;
  tick(dt: number, input?: AstraInput): void;
  do(key: string): void;
  setOrigin(x: number, z: number, yaw?: number): void;
}
