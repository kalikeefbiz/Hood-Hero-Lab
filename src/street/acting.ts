import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { clamp, damp, smooth } from "./space";

const origin = new T.Vector3(),
  from = new T.Vector3(),
  to = new T.Vector3();
const q = new T.Quaternion(),
  parent = new T.Quaternion(),
  neutral = new T.Quaternion();
const root = new T.Vector3(),
  elbow = new T.Vector3(),
  tip = new T.Vector3();
const axis = new T.Vector3(),
  pole = new T.Vector3(),
  target = new T.Vector3();
const up = new T.Vector3(0, 1, 0);

// Swing a joint to a world-space vector. Use the current character pose as
// the neutral rotation so the gesture inherits the turn and the moving torso.
export function direct(
  joint: T.Object3D,
  child: T.Object3D,
  goal: T.Vector3,
  alpha: number,
) {
  joint.getWorldPosition(origin);
  child.getWorldPosition(from);
  from.sub(origin).normalize();
  to.subVectors(goal, origin).normalize();
  q.setFromUnitVectors(from, to);
  joint.parent!.getWorldQuaternion(parent);
  q.multiply(parent).premultiply(parent.invert());
  joint.quaternion.premultiply(neutral.identity().slerp(q, alpha));
}

// Progress through a spoken phrase, including preparation and release.
function accent(t: number, begin: number, peak: number, end: number) {
  return (
    smooth((t - begin) / (peak - begin)) * smooth((end - t) / (end - peak))
  );
}
export class Conversation {
  private attitude = 0;
  private purpose: "challenge" | "dismiss" | "commit" = "challenge";
  private address = 0;
  private claim = 0;
  private sweep = 0;
  private strength = 0;
  private seconds = 0;
  private duration = 0;
  private variation = 0;
  private device?: T.Group;
  private fingers = new Map<T.Object3D, T.Quaternion>();
  constructor(
    private bones: Map<string, T.Object3D>,
    private deuce: boolean,
    private model: T.Group,
  ) {
    for (const [name, o] of bones)
      if (/^(index|middle|ring|pinky)_0[23]/.test(name))
        this.fingers.set(o, o.quaternion.clone());
    if (deuce) return;
    const group = (this.device = new T.Group());
    const phone = new T.Mesh(
      new RoundedBoxGeometry(0.076, 0.149, 0.012, 2, 0.0058),
      new T.MeshStandardMaterial({
        color: 0x18181f,
        roughness: 0.31,
        metalness: 0.38,
      }),
    );
    const screen = new T.Mesh(
      new T.PlaneGeometry(0.065, 0.132),
      new T.MeshBasicMaterial({ color: 0x798c98 }),
    );
    screen.position.z = 0.0061;
    group.name = "Handset";
    group.add(phone, screen);
    group.visible = false;
    model.add(group);
  }
  speak(
    time: number,
    purpose: "challenge" | "dismiss" | "commit" = "challenge",
  ) {
    this.purpose = purpose;
    if (!time)
      this.attitude =
        this.address =
        this.claim =
        this.sweep =
        this.strength =
          0;
    this.seconds = 0;
    this.duration = time;
    this.variation = Math.random();
  }
  holdPhone(weight: number, stow = 0) {
    const device = this.device;
    if (!device) return;
    device.visible = weight > 0.45 && stow < 0.994;
    if (!device.visible) return;
    // The take uses both thumbs. Only stay between them while reading:
    // during the interruption, let the phone follow the returning hand.
    const p = this.bones.get("middle_01_r")!.getWorldPosition(root);
    const l = this.bones.get("middle_01_l")!.getWorldPosition(tip);
    p.lerp(l, 0.53 * smooth((weight - 0.3) / 0.5) * smooth(1 - stow * 3));
    this.model.worldToLocal(p);
    device.position.copy(p);
    device.position.y += 0.014 - 0.061 * stow;
    device.position.z -= 0.007;
    device.rotation.set(
      0.33 * (1 - stow),
      Math.PI - 0.91 * stow,
      0.13 * stow,
      "YXZ",
    );
  }
  // Shift weight before the hands arrive. Deuce starts with an outward
  // challenge and draws it back to himself. Mookie waits and opens a palm.
  prepare(dt: number, alert: number, free: number, moving: number) {
    this.seconds += dt;
    const t = this.duration > 0 ? this.seconds / this.duration : 1;
    const timing = 0.05 * (this.variation - 0.5);
    const fast = this.deuce;
    const dismiss = this.purpose === "dismiss";
    const challenge = this.purpose === "challenge";
    this.address = challenge
      ? accent(t, 0, (fast ? 0.17 : 0.35) + timing, fast ? 0.52 : 0.76)
      : 0;
    this.claim = challenge
      ? accent(t, fast ? 0.35 : 0.56, (fast ? 0.61 : 0.74) + timing, 1)
      : 0;
    this.sweep = dismiss ? accent(t, 0, 0.38, 0.94) : 0;
    this.strength = free * clamp(this.address + this.claim + this.sweep);
    this.attitude = damp(
      this.attitude,
      free * alert,
      alert > 0.25 ? 6 : 3.8,
      dt,
    );
    const sign = fast ? -1 : 1;
    const weight =
      sign *
      (this.attitude * 0.036 + this.strength * 0.024) *
      (1 - moving) *
      free;
    const pelvis = this.bones.get("pelvis")!;
    pelvis.position.x += weight;
    pelvis.position.z -= Math.abs(weight) * 0.34;
    const nod = accent(t, 0.04, 0.19, 0.39) + 0.6 * accent(t, 0.47, 0.63, 0.93);
    this.bones.get("spine_01")!.rotateZ(weight * 1.1);
    this.bones
      .get("spine_03")!
      .rotateX(
        free * this.attitude * (fast ? 0.097 : 0.041) +
          this.strength * (fast ? 0.062 : 0.035),
      );
    this.bones
      .get("neck_02")!
      .rotateX(free * (0.092 * nod - 0.065 * this.attitude));
    this.bones
      .get("head")!
      .rotateZ(sign * free * (this.attitude * 0.062 + this.strength * 0.052));
    return sign * free * (this.attitude * 0.125 + this.strength * 0.145);
  }
  pose(yaw: number) {
    const fast = this.deuce,
      sign = fast ? -1 : 1;
    const amount = this.strength;
    if (amount < 0.001) return;
    const forward = this.address,
      claim = this.claim,
      away = this.sweep;
    const beat = smooth(amount * 1.43);
    const side = sign > 0 ? "_l" : "_r";
    const arm = this.bones.get("upperarm" + side)!;
    const forearm = this.bones.get("lowerarm" + side)!;
    const hand = this.bones.get("hand" + side)!;
    const knuckle = this.bones.get("middle_01" + side)!;
    arm.getWorldPosition(root);
    forearm.getWorldPosition(elbow);
    hand.getWorldPosition(tip);
    const a = root.distanceTo(elbow),
      b = elbow.distanceTo(tip);
    axis
      .set(
        sign * (0.035 - 0.16 * claim + 0.219 * away - 0.072 * forward),
        -0.325 + (fast ? 0.22 : 0.124) * forward + 0.243 * claim + 0.164 * away,
        0.222 +
          (fast ? 0.254 : 0.141) * forward +
          0.038 * claim +
          0.068 * away +
          0.018 * this.variation,
      )
      .applyAxisAngle(up, yaw);
    const reach = clamp(axis.length(), 0.08, a + b - 0.011);
    axis.normalize();
    target.copy(root).addScaledVector(axis, reach);
    pole.set(sign * (fast ? 0.63 : 0.89), -1, 0.15).applyAxisAngle(up, yaw);
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    const along = (a * a - b * b + reach * reach) / (2 * reach);
    elbow
      .copy(root)
      .addScaledVector(axis, along)
      .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
    direct(arm, forearm, elbow, beat);
    direct(forearm, hand, target, beat);
    tip
      .set(
        -sign * (0.48 + 0.26 * claim - 0.79 * away),
        0.1 + forward * 0.32 + claim * 0.62,
        0.94 - 0.57 * claim,
      )
      .applyAxisAngle(up, yaw);
    hand.getWorldPosition(target);
    target.add(tip);
    direct(hand, knuckle, target, beat * 0.79);
    // Relax the curl into an open palm, then return to the walking fingers.
    for (const digit of ["index", "middle", "ring", "pinky"]) {
      for (const joint of ["02", "03"]) {
        const finger = this.bones.get(digit + "_" + joint + side)!;
        finger.quaternion.slerp(this.fingers.get(finger)!, beat * 0.72);
      }
    }
  }
}
