import type { Group } from "three";
import type { Rig } from "./rig.js";
export type Stance = "off" | "low" | "one" | "two";
export const STOUT: object;
export const TRIM: object;
/** Pistol stances layered over the live motion (apply after the tick, restore before the next). */
export class Pose {
  /** fit: STOUT for a heavy body, TRIM (default) for the rest. */
  constructor(fit?: object);
  gun: Group;
  kind: Stance;
  saved: unknown;
  set(kind: Stance): void;
  apply(rig: Rig, dt: number, t: number, still?: boolean): void;
  restore(rig: Rig): void;
}
