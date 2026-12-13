import { Hand } from "./hands";
import { Object3D, Quaternion, Vector3 } from "three";
import { direct } from "./acting";
import { clamp } from "./space";

type Rig = Map<string, Object3D>;
const shoulder = new Vector3(),
  elbow = new Vector3(),
  hand = new Vector3(),
  pole = new Vector3(),
  axis = new Vector3();
const oldRotation = new Quaternion(),
  parent = new Quaternion(),
  delta = new Quaternion();
const forward = new Vector3(),
  across = new Vector3(),
  goal = new Vector3(),
  marker = new Vector3(),
  elbowGuide = new Vector3(),
  chest = new Vector3();
const horizontal = new Vector3(),
  rightShoulder = new Vector3(),
  leftShoulder = new Vector3(),
  direction = new Vector3();
const up = new Vector3(0, 1, 0);

// Resolve a contact at the knuckle instead of the end of a bone. Solve for
// the wrist after orienting the palm, then recover the elbow from measured
// lengths. This also works for actors with different forearm proportions.
class Arm {
  clavicle: Object3D;
  upper: Object3D;
  lower: Object3D;
  wrist: Object3D;
  middle: Object3D;
  length: number;
  constructor(rig: Rig, side: string) {
    this.clavicle = rig.get("clavicle" + side)!;
    this.upper = rig.get("upperarm" + side)!;
    this.lower = rig.get("lowerarm" + side)!;
    this.wrist = rig.get("hand" + side)!;
    this.middle = rig.get("middle_01" + side)!;
    this.lower.getWorldPosition(elbow);
    this.length =
      this.upper.getWorldPosition(shoulder).distanceTo(elbow) +
      this.wrist.getWorldPosition(hand).distanceTo(elbow);
  }
  private previous = new Vector3();
  private tracking = false;
  // Rotation filtering alone cannot catch several joints accelerating
  // together. Bound the remaining excursion in the travelling root frame.
  trace(dt: number, root: Vector3, contact: number) {
    if (!dt) {
      this.tracking = false;
      return;
    }
    this.middle.getWorldPosition(goal).sub(root);
    const limit = dt * (4.9 + 4 * contact);
    if (
      this.tracking &&
      contact < 0.98 &&
      goal.distanceToSquared(this.previous) > limit * limit
    ) {
      goal.sub(this.previous).setLength(limit).add(this.previous).add(root);
      this.lower
        .getWorldPosition(elbowGuide)
        .sub(this.upper.getWorldPosition(shoulder))
        .normalize();
      this.contact(goal, elbowGuide, 1);
      this.middle.getWorldPosition(goal).sub(root);
    }
    this.previous.copy(goal);
    this.tracking = true;
  }
  shift(dx: number, dy: number, dz: number) {
    this.upper
      .getWorldPosition(goal)
      .addScaledVector(forward, dz)
      .addScaledVector(horizontal, dx);
    goal.y += dy;
    direct(this.clavicle, this.upper, goal, 1);
  }
  contact(point: Vector3, guide: Vector3, w: number, orient?: Vector3) {
    if (w < 0.001) return;
    this.upper.getWorldPosition(shoulder);
    this.lower.getWorldPosition(elbow);
    this.wrist.getWorldPosition(hand);
    this.wrist.getWorldQuaternion(oldRotation);
    const a = shoulder.distanceTo(elbow),
      b = elbow.distanceTo(hand);
    this.middle.getWorldPosition(marker).sub(hand);
    if (orient) {
      const len = marker.length();
      delta.setFromUnitVectors(marker.normalize(), orient.normalize());
      parent.identity().slerp(delta, w);
      oldRotation.premultiply(parent);
      marker.applyQuaternion(parent).multiplyScalar(len);
    }
    axis
      .subVectors(point, marker)
      .lerp(hand, 1 - w)
      .sub(shoulder);
    const r = clamp(axis.length(), Math.abs(a - b) + 0.048, a + b - 0.004);
    axis.normalize();
    pole.subVectors(elbow, shoulder).normalize().lerp(guide, 0.86);
    pole.addScaledVector(axis, -pole.dot(axis));
    if (pole.lengthSq() < 0.00001) return;
    const x = (r * r + a * a - b * b) / (2 * r);
    elbow
      .copy(shoulder)
      .addScaledVector(axis, x)
      .addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, a * a - x * x)));
    hand.copy(shoulder).addScaledVector(axis, r);
    direct(this.upper, this.lower, elbow, w);
    direct(this.lower, this.wrist, hand, w);
    this.wrist.parent!.getWorldQuaternion(parent);
    this.wrist.quaternion
      .copy(parent.invert())
      .multiply(oldRotation)
      .normalize();
  }
}

export class Reach {
  private left: Arm;
  private lh: Hand;
  private rh: Hand;
  private right: Arm;
  private hip: Object3D;
  private head: Object3D;
  private size: number;
  constructor(
    rig: Rig,
    private id: string,
  ) {
    this.lh = new Hand(rig, 1);
    this.rh = new Hand(rig, -1);
    this.left = new Arm(rig, "_l");
    this.right = new Arm(rig, "_r");
    this.hip = rig.get("thigh_r")!;
    this.head = rig.get("head")!;
    this.size = this.right.length / 0.562;
  }
  pose(
    yaw: number,
    hold: number,
    both: number,
    read: number,
    low: number,
    relax: number,
    beat: number,
    time: number,
    alert: number,
    kick: number,
    squeeze: number,
    phone: number,
    stow: number,
  ) {
    forward.set(Math.sin(yaw), 0, Math.cos(yaw));
    horizontal.set(forward.z, 0, -forward.x);
    const r = this.right,
      l = this.left,
      s = this.size;
    const breath = Math.sin(time * 2.29 + 0.31);
    const shrug = 0.005 * breath + 0.007 * alert;
    // The clavicles slide in opposition to the arms. A resting shoulder
    // settles away from the ear, the leading shoulder travels with a reach.
    r.shift(
      0,
      relax * (shrug - 0.022) + hold * (-0.026 + 0.022 * both),
      hold * 0.019 + relax * 0.009,
    );
    l.shift(
      0,
      relax * (shrug - 0.017) + hold * (0.011 - 0.013 * both),
      hold * (0.03 - 0.011 * both) + relax * 0.013,
    );
    r.upper.getWorldPosition(rightShoulder);
    l.upper.getWorldPosition(leftShoulder);
    chest.lerpVectors(rightShoulder, leftShoulder, 0.5);
    across.subVectors(leftShoulder, rightShoulder).normalize();
    if (relax > 0.001) {
      for (const arm of [l, r]) {
        const sign = arm === l ? 1 : -1;
        arm.middle
          .getWorldPosition(goal)
          .addScaledVector(forward, 0.07 + 0.016 * Math.sin(time * 1.7 + sign));
        goal.y += 0.012 + 0.006 * breath;
        elbowGuide
          .copy(horizontal)
          .multiplyScalar(sign * 0.41)
          .addScaledVector(forward, -0.61);
        elbowGuide.y = -1;
        arm.contact(goal, elbowGuide.normalize(), relax);
      }
    }
    if (Math.abs(squeeze) > 0.001) {
      const arm = squeeze > 0 ? l : r;
      const sign = Math.sign(squeeze);
      goal
        .copy(chest)
        .addScaledVector(horizontal, 0.154 * sign * s)
        .addScaledVector(forward, 0.21 * s);
      goal.y -= 0.288 * s;
      elbowGuide
        .copy(horizontal)
        .multiplyScalar(0.26 * sign)
        .addScaledVector(forward, -0.78);
      elbowGuide.y = -1;
      direction.copy(forward).addScaledVector(horizontal, -0.52 * sign);
      direction.y = -0.22;
      arm.contact(goal, elbowGuide, Math.abs(squeeze), direction);
    }
    if (phone > 0.001) {
      // Both thumbs converge on the same phone relative to the sternum.
      for (const arm of [l, r]) {
        const sign = arm === l ? 1 : -1;
        goal
          .copy(chest)
          .addScaledVector(forward, 0.36 * s)
          .addScaledVector(
            horizontal,
            (0.047 * sign - 0.023 + 0.006 * breath) * s,
          );
        goal.y -=
          0.128 +
          0.011 * sign -
          0.012 * breath +
          0.004 * Math.cos(time * 9 + sign);
        direction
          .copy(forward)
          .multiplyScalar(0.86)
          .addScaledVector(horizontal, -sign * 0.36);
        direction.y = 0.35;
        elbowGuide.copy(horizontal).multiplyScalar(0.37 * sign);
        elbowGuide.y = -1;
        if (arm === r) {
          this.hip
            .getWorldPosition(marker)
            .addScaledVector(horizontal, -0.093 * s)
            .addScaledVector(forward, 0.122 * s);
          marker.y += 0.021 * s;
          const arc = Math.sin(Math.PI * stow);
          goal
            .lerp(marker, stow)
            .addScaledVector(horizontal, -0.074 * arc)
            .addScaledVector(forward, 0.047 * arc);
          marker
            .copy(horizontal)
            .multiplyScalar(0.19)
            .addScaledVector(forward, 0.24);
          marker.y = -1;
          direction.lerp(marker, stow);
          elbowGuide.addScaledVector(forward, -0.58 * stow);
        }
        arm.contact(goal, elbowGuide, arm === r ? phone : read, direction);
      }
    }
    if (low > 0.001) {
      // Counter-swing stays outside the travelling thigh.
      goal
        .copy(rightShoulder)
        .addScaledVector(horizontal, -0.078 * s)
        .addScaledVector(forward, (-0.078 + 0.092 * beat) * s);
      goal.y -= 0.623 * s;
      direction.copy(forward).multiplyScalar(0.12 + 0.093 * beat);
      direction.y = -1;
      elbowGuide
        .copy(forward)
        .multiplyScalar(-0.86)
        .addScaledVector(horizontal, -0.21);
      elbowGuide.y = -1;
      r.contact(goal, elbowGuide, low, direction);
    }
    this.rh.pose(relax * (1 - phone), low, phone, 0, time);
    if (hold < 0.001) {
      this.lh.pose(relax, 0, read, 0, time);
      return;
    }
    const recoil = Math.sin(kick * 21) * Math.exp(-9 * kick);
    const swagger =
      this.id === "lil-deuce" ? 0.022 : this.id === "mookie" ? -0.014 : 0;
    goal
      .copy(rightShoulder)
      .addScaledVector(horizontal, (0.008 + 0.139 * both) * s)
      .addScaledVector(forward, (0.663 - 0.045 * both - 0.052 * recoil) * s);
    goal.y +=
      s * (0.025 + 0.049 * both + 0.0045 * breath + 0.042 * recoil + swagger);
    elbowGuide.copy(horizontal).multiplyScalar(-0.44 - 0.12 * both);
    elbowGuide.y = -1;
    direction.copy(forward);
    direction.y = -0.018 + 0.083 * recoil;
    r.contact(goal, elbowGuide, hold, direction);
    this.rh.pose(0, hold, 0, 0, time);
    // The other hand crosses the upper chest. Follow the moving shoulder
    // line through a torso twist and take a curved path into paired contact.
    const normal = direction.crossVectors(across, up).normalize();
    goal
      .copy(chest)
      .addScaledVector(across, -0.104 * s)
      .addScaledVector(normal, 0.163 * s);
    goal.y -= 0.023 - swagger;
    r.middle
      .getWorldPosition(marker)
      .addScaledVector(horizontal, 0.048 * s)
      .addScaledVector(forward, 0.015 * s);
    marker.y -= 0.037 * s;
    goal
      .lerp(marker, both)
      .addScaledVector(horizontal, 0.1 * Math.sin(Math.PI * both));
    goal.y -= 0.049 * Math.sin(Math.PI * both);
    direction.copy(across).multiplyScalar(-0.81).addScaledVector(forward, 0.12);
    direction.y = 0.63;
    marker.copy(forward).addScaledVector(horizontal, -0.52);
    marker.y = 0.12;
    direction.lerp(marker, both);
    elbowGuide.copy(horizontal).multiplyScalar(0.42 + 0.31 * both);
    elbowGuide.y = -1;
    l.contact(goal, elbowGuide, hold, direction);
    this.lh.pose(relax, hold, read, hold * both, time);
  }
  trace(dt: number, root: Vector3, contact: number) {
    this.left.trace(dt, root, contact);
    this.right.trace(dt, root, contact);
  }
  look(yaw: number, pitch: number, weight: number) {
    if (weight < 0.001) return;
    this.head.getWorldQuaternion(oldRotation);
    axis.set(0, 0, 1).applyQuaternion(oldRotation);
    direction.set(Math.sin(yaw), -pitch, Math.cos(yaw)).normalize();
    delta.setFromUnitVectors(axis, direction);
    parent.identity().slerp(delta, weight);
    oldRotation.premultiply(parent);
    this.head.parent!.getWorldQuaternion(parent);
    this.head.quaternion.copy(parent.invert()).multiply(oldRotation);
  }
}
