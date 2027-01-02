// Pulling a gun from the waist, the same way for everybody: the left hand comes to the stomach, the right joins it, the
// gun comes out there, and the stance asked for (low by the leg, or an aim) takes over. The owner started it in Blender
// and approved it as the one for every gun (2027-01-01). The animation is BHLab's library/gun-draw; only the arms and the
// glance down are played, over whatever the legs are doing, so it works standing, walking and running.
import type { Group, Quaternion } from "three";
import { Matrix4, Vector3 } from "three";
import { Clip } from "../../astra/clip.js";
import { shaper } from "../../astra/bodies/shape.js";
import type { BodyType } from "../../astra/bodies/types.js";
import { GRIP, type Pose } from "../../astra/pose.js";
import { Q, V, names, rot, smooth, type Rig } from "../../astra/rig.js";
import GUN_DRAW from "../../astra/moves/gun-draw.json";

/** Seconds into the animation: the hand closes on it, it is out in front, and it is on its way down to the leg. */
export const GRAB = 0.5, OUT = 0.64, DOWN = 0.8;
const IN = 0.14, FADE = 0.35;
const ARMS = names.map((n, i) => ({ n, i })).filter(({ n }) => /^(upperArm|forearm|twist|hand|index|middle|ring|little|thumb)/.test(n));
const HEAD = names.indexOf("head");
const SIDES = [[1, ".L"], [-1, ".R"]] as const;
let shared: Clip | null = null;
const clip = () => (shared ??= new Clip(GUN_DRAW));

export class GunDraw {
  /** Seconds in, or null when nobody is drawing. */
  t: number | null = null;
  private leaving: number | null = null;
  private saved: Quaternion[] | null = null;
  private held = false;
  private sample = { hips: V(), q: names.map(() => Q()) };
  private head = clip().sample(0).q[HEAD]!.clone().invert();
  /** How much further out this body's stomach is than the one it was posed on, in metres. */
  private belly: number;

  constructor(type: BodyType | null) {
    this.belly = type ? Math.max(0, shaper(type)([0, 1.1, 0.1], [["lumbar", 0.8], ["spine", 0.2]], "tee")[2] - 0.1) : 0;
  }
  start() { this.t = 0; this.leaving = null; }
  /** The stance takes over from here: it is out, they are shooting already, or it went away again. */
  hurry() { if (this.t !== null) this.leaving ??= 0; }
  stop() { this.t = null; this.leaving = null; }
  /** The stance under this has to wait: the gun isn't out yet. */
  get busy() { return this.t !== null && this.leaving === null; }

  /** Over the live motion and under the gun stances. `aiming`: they want it up, so it goes up from the stomach. */
  apply(rig: Rig, pose: Pose, dt: number, aiming: boolean) {
    if (this.t === null) return;
    this.t += dt;
    if (this.leaving !== null) this.leaving += dt;
    else if (this.t >= (aiming ? OUT : DOWN)) this.leaving = 0;
    if (this.leaving !== null && this.leaving >= FADE) return this.stop();
    const w = smooth(0, IN, this.t) * (1 - smooth(0, FADE, this.leaving ?? 0));
    if (this.saved) rig.list.forEach((b, i) => this.saved![i]!.copy(b.local));
    else this.saved = rig.list.map((b) => b.local.clone());
    this.held = true;
    const now = clip().sample(this.t, this.sample);
    for (const { i } of ARMS) rig.list[i]!.local.slerp(now.q[i]!, w);
    rig.list[HEAD]!.local.multiply(Q().slerp(this.head.clone().multiply(now.q[HEAD]!), w));
    rig.fk();
    if (this.belly > 0.004) this.clear(rig, pose, w);
  }
  /** A bigger stomach: both hands work that much further out. */
  private clear(rig: Rig, pose: Pose, w: number) {
    const chest = rig.b["chest"]!, f = V(0, 0, 1).applyQuaternion(chest.q), left = V(1).applyQuaternion(chest.q);
    f.y = 0; f.normalize();
    const face = rot(0, Math.atan2(f.x, f.z), 0);
    for (const [s, sd] of SIDES) {
      const hand = rig.b["hand" + sd]!, side = hand.p.clone().sub(chest.p).dot(left) * s;
      const near = (1 - smooth(0.17, 0.35, side)) * w;
      if (near < 0.01) continue;
      const goal = hand.p.clone().addScaledVector(f, this.belly);
      pose.arm(rig, s, goal, hand.q.clone(), left.clone().multiplyScalar(s * 0.75).addScaledVector(f, -0.45).addScaledVector(V(0, -1), 0.5), face.clone().multiply(rot(0, 0, (-s * Math.PI) / 6)), near);
    }
  }
  /** After the stances: nothing in the hand until it closes on the gun, then the gun goes wherever the hand does. */
  place(rig: Rig, gun: Group, out: boolean) {
    if (this.t === null) return;
    gun.visible = out && (this.t >= GRAB || this.leaving !== null);
    if (gun.visible) gunInHand(rig, gun);
  }
  /** Before the motion's next tick. */
  restore(rig: Rig) {
    if (!this.held) return;
    this.held = false;
    rig.list.forEach((b, i) => b.local.copy(this.saved![i]!));
    rig.fk();
  }
}

const X = new Vector3(), Y = new Vector3(), Z = new Vector3(), M = new Matrix4();
/** The gun in the right fist, as pose.js holds it: the same grip worked out from the hand instead of from the aim. */
export function gunInHand(rig: Rig, gun: Group) {
  const hand = rig.b["hand.R"]!;
  M.makeRotationFromQuaternion(hand.q.clone().multiply(rot(0, 0, -Math.PI / 6))).extractBasis(X, Y, Z);
  const side = X.negate(), along = Y.negate(), grip = along.clone().cross(side), c = Math.cos(GRIP.rake), r = Math.sin(GRIP.rake);
  const up = grip.clone().multiplyScalar(-c).addScaledVector(along, -r), muzzle = along.clone().multiplyScalar(c).addScaledVector(grip, -r);
  gun.position.copy(hand.p).addScaledVector(along, GRIP.along).addScaledVector(side, -GRIP.palm).addScaledVector(up, GRIP.up);
  gun.quaternion.setFromRotationMatrix(M.makeBasis(side, up, muzzle.negate()));
}
