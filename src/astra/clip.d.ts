import type { Quaternion, Vector3 } from "three";
/** One animation from BHLab's library: every joint's own turn, in rig order, and the path of the hips. */
export class Clip {
  constructor(data: unknown);
  duration: number;
  sample(t: number, out?: { hips: Vector3; q: Quaternion[] }): { hips: Vector3; q: Quaternion[] };
}
