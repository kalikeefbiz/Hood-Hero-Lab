// Where somebody on the street is looking: the neck and the head turn to it over whatever the body is doing, as far as
// a neck goes, and a nod on top when they know you. Undone before the motion's next tick, like relaxedStand.ts.
import type { Quaternion } from "three";
import { V, clamp, rot, type Rig } from "../../astra/rig.js";

export interface Gaze {
  x: number;
  z: number;
  /** 0 to 1 through a nod: the chin comes up and back down. */
  nod?: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** As far round as they look without turning their feet, and how fast the head gets there. */
const REACH = 1.2, QUICK = 4.5;

export class Eyes {
  private on = 0;
  private turn = 0;
  private saved: { neck: Quaternion; head: Quaternion } | null = null;
  private held = false;

  apply(rig: Rig, dt: number, from: { x: number; z: number; heading: number }, to: Gaze | null) {
    this.on = clamp(this.on + (to ? dt : -dt) / 0.45);
    if (this.on <= 0) { this.turn = 0; return; }
    const neck = rig.b["neck"]!, head = rig.b["head"]!;
    const f = V(0, 0, 1).applyQuaternion(head.q), now = wrap(Math.atan2(f.x, f.z) - from.heading);
    if (to) {
      const want = clamp(wrap(Math.atan2(to.x - from.x, to.z - from.z) - from.heading), -REACH, REACH);
      this.turn += (want - this.turn) * (1 - Math.exp(-dt * QUICK));
    }
    const w = this.on * this.on * (3 - 2 * this.on), yaw = wrap(this.turn - now) * w, up = to?.nod ? Math.sin(Math.PI * to.nod) * 0.2 : 0;
    if (this.saved) { this.saved.neck.copy(neck.local); this.saved.head.copy(head.local); }
    else this.saved = { neck: neck.local.clone(), head: head.local.clone() };
    this.held = true;
    neck.local.multiply(rot(-up * 0.4, yaw * 0.4, 0));
    head.local.multiply(rot(-up, yaw * 0.6, 0));
    rig.fk();
  }

  restore(rig: Rig) {
    if (!this.held || !this.saved) return;
    rig.b["neck"]!.local.copy(this.saved.neck);
    rig.b["head"]!.local.copy(this.saved.head);
    this.held = false;
  }
}
