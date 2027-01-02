import type { Group, Quaternion, Vector3 } from "three";
import type { Rig } from "./rig.js";
export type Stance = "off" | "low" | "one" | "two";
export const STOUT: object;
export const TRIM: object;
export const GRIP: { along: number; palm: number; up: number; rake: number; radius: number };
/** Pistol stances layered over the live motion (apply after the tick, restore before the next). */
export class Pose {
  /** fit: STOUT for a heavy body, TRIM (default) for the rest. */
  constructor(fit?: object);
  gun: Group;
  kind: Stance;
  saved: unknown;
  set(kind: Stance): void;
  apply(rig: Rig, dt: number, t: number, still?: boolean): void;
  /** Places one arm (s: 1 left, -1 right): wrist, hand rotation, elbow direction, twist reference, weight. */
  arm(rig: Rig, s: number, goal: Vector3, orientation: Quaternion, pole: Vector3, reference: Quaternion, weight: number): void;
  restore(rig: Rig): void;
}
