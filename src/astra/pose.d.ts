import type { Group } from "three";
import type { Rig } from "./rig.js";
export type Stance = "off" | "low" | "one" | "two";
/** Pistol stances layered over the live motion (apply after the tick, restore before the next). */
export class Pose {
  gun: Group;
  kind: Stance;
  saved: unknown;
  set(kind: Stance): void;
  apply(rig: Rig, dt: number, t: number, still?: boolean): void;
  restore(rig: Rig): void;
}
