import type { Vector3, Quaternion } from "three";
export const V: (x?: number, y?: number, z?: number) => Vector3;
export const names: string[];
export interface RigBone { name: string; q: Quaternion; p: Vector3; local: Quaternion }
export class Rig {
  list: RigBone[];
  b: Record<string, RigBone>;
  root: Vector3;
  morph: Float32Array;
  palette: Float32Array;
  fk(): void;
  skin(): Float32Array;
}
