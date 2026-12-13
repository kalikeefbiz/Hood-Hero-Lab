import { Object3D, Quaternion, Vector3 } from "three";
import { clamp } from "./space";

// Angular spring on a joint with an identity rest rotation. Track the actual
// acceleration of the attachment (including stops, torso twists and impacts).
// Integrate in small steps so a slow render frame cannot inject energy.
const position = new Vector3(),
  velocity = new Vector3(),
  acceleration = new Vector3();
const axis = new Vector3(),
  parent = new Quaternion(),
  rotation = new Quaternion();
export class Inertia {
  private last = new Vector3();
  private speed = new Vector3();
  private flex = new Vector3();
  private spin = new Vector3();
  private valid = false;
  constructor(
    readonly joint: Object3D,
    private frequency: number,
    private coupling: number,
    private limit: number,
    private outward: number,
  ) {}
  reset() {
    this.valid = false;
    this.joint.quaternion.identity();
    this.speed.set(0, 0, 0);
    this.flex.set(0, 0, 0);
    this.spin.set(0, 0, 0);
  }
  update(dt: number, yaw: number, spent: number) {
    this.joint.getWorldPosition(position);
    if (!this.valid || position.distanceToSquared(this.last) > 0.81) {
      this.reset();
      this.valid = true;
      this.last.copy(position);
      return;
    }
    velocity.subVectors(position, this.last).multiplyScalar(1 / dt);
    this.last.copy(position);
    acceleration
      .subVectors(velocity, this.speed)
      .multiplyScalar((1 - Math.exp(-dt * 23)) / dt);
    this.speed.addScaledVector(acceleration, dt);
    const dx = Math.cos(yaw),
      dz = Math.sin(yaw),
      g = this.outward;
    const gain = this.coupling * (1 - clamp(spent * 0.87));
    const side = clamp(
      -(acceleration.x * dx - acceleration.z * dz) * gain,
      -133,
      133,
    );
    const lift = clamp(
      (acceleration.z * dx +
        acceleration.x * dz -
        g * Math.abs(acceleration.y) * 0.43) *
        gain,
      -144,
      144,
    );
    const k = this.frequency;
    const count = Math.ceil(dt * 160),
      h = dt / count;
    for (let n = 0; n < count; n++) {
      this.spin.x += h * (lift - k * k * this.flex.x - 1.04 * k * this.spin.x);
      this.spin.z += h * (side - k * k * this.flex.z - 1.04 * k * this.spin.z);
      this.flex.addScaledVector(this.spin, h);
      this.flex.clampLength(0, this.limit);
      if (g !== 0 && this.flex.x * g > this.limit * 0.19) {
        this.flex.x = g * this.limit * 0.19;
        this.spin.x *= 0.41;
      }
    }
    const q = this.flex;
    this.joint.parent!.getWorldQuaternion(parent);
    axis.set(q.x * dx + q.z * dz, 0, q.z * dx - q.x * dz);
    const length = axis.length();
    axis.normalize().applyQuaternion(parent.invert());
    this.joint.quaternion.copy(rotation.setFromAxisAngle(axis, length));
  }
}
export function accessories(bones: Map<string, Object3D>) {
  const all: Inertia[] = [];
  const add = (
    name: string,
    hz: number,
    gain: number,
    limit: number,
    free: number,
  ) => {
    const joint = bones.get(name);
    if (joint) all.push(new Inertia(joint, hz, gain, limit, free));
  };
  add("hoodFold", 21, 1.47, 0.18, -1);
  add("drawstring_l", 14, 3.6, 0.46, 1);
  add("drawstring_r", 17, 3.9, 0.4, 1);
  add("pendant", 18, 2.8, 0.28, 1);
  add("kerchief", 13, 2.8, 0.32, 1);
  add("ponytail", 16, 3.7, 0.46, -1);
  return all;
}
