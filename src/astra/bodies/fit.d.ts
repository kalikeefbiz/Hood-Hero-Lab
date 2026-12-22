import { Rig } from "../rig.js";
import type { BodyType } from "./types.js";
/** Astra's motion on another body type: copy the A01 rig each frame, then lay moves and stances on this one. */
export class BodyRig extends Rig {
  constructor(type: BodyType);
  follow(source: Rig): this;
  /** Swings an arm (1 left, -1 right) out until the hand passes beside this body's hips and stomach. */
  clear(s: number, side: ".L" | ".R"): void;
}
