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
  }
  reset() {
    this.last = -1;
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
