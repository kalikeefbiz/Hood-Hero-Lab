import { Object3D, Quaternion, Vector3 } from "three";
import { clamp, ground, smooth, wrap } from "./space";

// A bend-plane two-link solve. The GameRig has twist helpers in the chain, so
// measure the joint centres in world space instead of assuming parent lengths.
const a = new Vector3(),
  b = new Vector3(),
  axis = new Vector3(),
  bend = new Vector3(),
  knee = new Vector3();
const delta = new Quaternion(),
  orientation = new Quaternion(),
  ankleQ = new Quaternion();
function turnJoint(joint: Object3D, from: Vector3, to: Vector3) {
  delta.setFromUnitVectors(from.normalize(), to.normalize());
  joint.parent!.getWorldQuaternion(orientation);
  joint.quaternion.premultiply(
    delta.multiply(orientation).premultiply(orientation.invert()),
  );
}
export class Leg {
  hip: Object3D;
  shin: Object3D;
  foot: Object3D;
  ball: Object3D;
  private contact = new Vector3();
  private planted = false;
  private footHeight: number;
  private toeHeight: number;
  private h = new Vector3();
  private k = new Vector3();
  private f = new Vector3();
  private target = new Vector3();
  private anchor = new Vector3();
  private pivot = 0;
  private last = -1;
  constructor(
    bones: Map<string, Object3D>,
    private sign: number,
  ) {
    const side = sign === 1 ? "_l" : "_r";
    this.hip = bones.get("thigh" + side)!;
    this.shin = bones.get("calf" + side)!;
    this.foot = bones.get("foot" + side)!;
    this.ball = bones.get("ball" + side)!;
    this.footHeight = this.foot.getWorldPosition(a).y;
    this.toeHeight = this.ball.getWorldPosition(a).y;
  }
  reset() {
    this.last = -1;
  }
  // Anchor the ball through toe-off. Let the heel roll around it instead of
  // freezing the whole foot. Fore-aft motion comes from the source cycle.
  stride(cycle: number, running: number, movement: number, weight: number) {
    const phase = (cycle + (this.sign === 1 ? 0 : 0.5)) % 1;
    this.ball.getWorldPosition(b);
    this.foot.getWorldPosition(a);
    const floor = ground(b);
    const clearance =
      Math.min(b.y - this.toeHeight, a.y - this.footHeight) - floor;
    const start = 0.061 + running * 0.053,
      end = 0.58 - 0.225 * running;
    const support =
      smooth((phase - start) / 0.065) * smooth((end - phase) / 0.062);
    if (weight < 0.05 || support === 0 || movement < 0.48) this.planted = false;
    else if (!this.planted) {
      this.contact.copy(b);
      this.planted = true;
    }
    const ideal = this.target.copy(a);
    if (this.planted) {
      const rigid = support * movement * weight;
      const dx = this.contact.x - b.x,
        dz = this.contact.z - b.z;
      const lag = Math.max(0, 1 - 0.107 / Math.max(0.001, Math.hypot(dx, dz)));
      this.contact.x -= dx * lag;
      this.contact.z -= dz * lag;
      ideal.x += dx * (1 - lag) * rigid;
      ideal.z += dz * (1 - lag) * rigid;
    }
    const influence = Math.max(1 - movement, support);
    const sink = clearance < 0 ? 1 : influence;
    ideal.y -= clamp(clearance + 0.003, -0.16, 0.158) * sink * weight;
    if (ideal.distanceToSquared(a) > 1e-7) this.solve(ideal);
  }
  solve(target: Vector3) {
    const { h, k, f, hip, shin, foot } = this;
    hip.getWorldPosition(h);
    shin.getWorldPosition(k);
    foot.getWorldPosition(f);
    foot.getWorldQuaternion(ankleQ);
    const upper = h.distanceTo(k),
      lower = k.distanceTo(f);
    axis.subVectors(target, h);
    const dist = clamp(axis.length(), 0.05, upper + lower - 0.0001);
    axis.normalize();
    const along = (upper * upper - lower * lower + dist * dist) / (2 * dist);
    const height = Math.sqrt(Math.max(0, upper * upper - along * along));
    // Retain the authored pole, including each leg's outward rotation.
    bend.subVectors(k, h);
    a.subVectors(f, h).normalize();
    bend.addScaledVector(a, -a.dot(bend));
    if (bend.lengthSq() < 1e-8) return;
    bend.addScaledVector(axis, -axis.dot(bend)).normalize();
    knee.copy(h).addScaledVector(axis, along).addScaledVector(bend, height);
    turnJoint(hip, a.subVectors(k, h), b.subVectors(knee, h));
    shin.getWorldPosition(k);
    foot.getWorldPosition(f);
    turnJoint(shin, a.subVectors(f, k), b.subVectors(target, k));
    foot.parent!.getWorldQuaternion(orientation);
    foot.quaternion.copy(orientation.invert()).multiply(ankleQ);
  }
  // Alternate actual planted contacts and lifted travel in the world. Unlike
  // playing a forward walk under a rotated chest this works in reverse too.
  step(
    x: number,
    z: number,
    yaw: number,
    vx: number,
    vz: number,
    cycle: number,
    weight: number,
    wide: boolean,
  ) {
    if (weight < 0.005) {
      this.reset();
      return;
    }
    const phase = (cycle + (this.sign === 1 ? 0 : 0.5)) % 1;
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    const lateral = this.sign * (wide ? 0.237 : 0.191),
      forward = this.sign * (wide ? -0.113 : 0.082);
    const lead = Math.min(0.26, Math.hypot(vx, vz) * 0.154);
    const speed = Math.max(0.01, Math.hypot(vx, vz));
    const ideal = this.target.set(
      x + dz * lateral + dx * forward + (vx / speed) * lead,
      0,
      z - dx * lateral + dz * forward + (vz / speed) * lead,
    );
    ideal.y = ground(ideal) + 0.076;
    const changed = this.last < 0 || phase < this.last;
    if (changed) {
      this.anchor.copy(ideal);
      if (this.last < 0) {
        this.foot.getWorldPosition(this.anchor);
        this.anchor.y = ground(this.anchor) + 0.076;
      }
      this.pivot = yaw;
    }
    this.last = phase;
    const drift = Math.hypot(this.anchor.x - x, this.anchor.z - z);
    if (
      phase < 0.5 &&
      (drift > 0.61 || Math.abs(wrap(yaw - this.pivot)) > 1.1)
    ) {
      this.anchor.lerp(ideal, 0.08);
      this.pivot = yaw;
    }
    const swing = clamp((phase - 0.49) / 0.51);
    ideal.lerp(this.anchor, 1 - smooth(swing));
    ideal.y += Math.sin(Math.PI * swing) * 0.108;
    this.foot.getWorldPosition(a);
    ideal.lerp(a, 1 - weight);
    this.solve(ideal);
  }
}
