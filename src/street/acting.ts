import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { clamp, smooth } from "./space";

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

export class Conversation {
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
    group.add(phone, screen);
    group.visible = false;
    model.add(group);
  }
  speak(time: number) {
    this.seconds = 0;
    this.duration = time;
    this.variation = Math.random();
  }
  holdPhone(weight: number) {
    const device = this.device;
    if (!device) return;
    device.visible = weight > 0.18;
    if (!device.visible) return;
    // The take uses both thumbs. Only stay between them while reading:
    // during the interruption, let the phone follow the returning hand.
    const p = this.bones.get("middle_01_r")!.getWorldPosition(root);
    const l = this.bones.get("middle_01_l")!.getWorldPosition(tip);
    p.lerp(l, 0.53 * smooth((weight - 0.3) / 0.5));
    this.model.worldToLocal(p);
    device.position.copy(p);
    device.position.y += 0.014;
    device.position.z += 0.015;
    device.rotation.set(-0.43 * weight, Math.PI, 0.17 * (1 - weight), "YXZ");
    device.scale.setScalar(smooth((weight - 0.18) / 0.25));
  }
  pose(dt: number, yaw: number, free: number) {
    this.seconds += dt;
    const t = this.seconds,
      d = this.duration,
      fast = this.deuce;
    if (t >= d || free < 0.008) return;
    const beat = smooth(t / 0.271) * smooth((d - t) / 0.415) * free;
    const accent = Math.sin(t * 5.2 + 0.1) * 0.5 + 0.5;
    const sign = fast ? -1 : 1;
    const side = sign > 0 ? "_l" : "_r";
    const arm = this.bones.get("upperarm" + side)!;
    const forearm = this.bones.get("lowerarm" + side)!;
    const hand = this.bones.get("hand" + side)!;
    const knuckle = this.bones.get("middle_01" + side)!;
    this.bones.get("spine_03")!.rotateX(beat * (0.042 + accent * 0.061));
    this.bones
      .get("neck_02")!
      .rotateX(beat * (0.069 * Math.sin(t * 7.2) - 0.044));
    this.bones
      .get("head")!
      .rotateZ(sign * beat * (0.041 + this.variation * 0.043));
    arm.getWorldPosition(root);
    forearm.getWorldPosition(elbow);
    hand.getWorldPosition(tip);
    const a = root.distanceTo(elbow),
      b = elbow.distanceTo(tip);
    axis
      .set(
        sign * (fast ? 0.022 : -0.101) + sign * 0.073 * Math.sin(3 * t),
        -0.214 + 0.12 * accent,
        (fast ? 0.39 : 0.31) + 0.057 * accent + 0.04 * this.variation,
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
    tip.set(-sign * 0.54, 0.22 + accent * 0.45, 1).applyAxisAngle(up, yaw);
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
