import type { Vector3, Quaternion } from "three";
export const V: (x?: number, y?: number, z?: number) => Vector3;
export const Q: () => Quaternion;
export const rot: (x?: number, y?: number, z?: number) => Quaternion;
export const clamp: (n: number, a?: number, b?: number) => number;
export const smooth: (a: number, b: number, n: number) => number;
/** Hand rotation with the fingers along `along` and the back of the hand towards `out`. */
export const palm: (s: number, along: Vector3, out: Vector3) => Quaternion;
export const names: string[];
export interface RigBone { name: string; q: Quaternion; p: Vector3; local: Quaternion; length: number; offset: Vector3; par?: RigBone }
export class Rig {
  list: RigBone[];
  b: Record<string, RigBone>;
  root: Vector3;
  morph: Float32Array;
  palette: Float32Array;
  fk(): void;
  update(b: RigBone): RigBone;
  local(name: string, q: Quaternion): RigBone;
  world(name: string, q: Quaternion): RigBone;
  solve(a: string, b: string, end: string, goal: Vector3, pole: Vector3, reference: Quaternion, maxBend?: number, stepLimit?: number): number;
  skin(): Float32Array;
}
