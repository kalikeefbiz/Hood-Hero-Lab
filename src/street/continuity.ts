import { Object3D, Quaternion, Vector3 } from "three";
import { smooth } from "./space";

const error = new Quaternion(),
  offset = new Vector3(),
  slope = new Vector3();

// Integrate a critically damped spring in the tangent space of each local
// rotation. A change of take can replace the goal but not erase the velocity
// already in the arm. The analytical step also works at uneven frame times.
class FollowThrough {
  private current = new Quaternion();
  private velocity = new Vector3();
  constructor(
    private joint: Object3D,
    private rate: number,
  ) {}
  solve(dt: number, weight: number) {
    const target = this.joint.quaternion;
    if (weight < 0.001) {
      this.current.copy(target);
      this.velocity.set(0, 0, 0);
      return;
    }
    error
      .copy(this.current)
      .multiply(errorInverse.copy(target).invert())
      .normalize();
    if (error.w < 0) error.set(-error.x, -error.y, -error.z, -error.w);
    offset.set(error.x, error.y, error.z);
    const length = offset.length();
    if (length > 1e-7)
      offset.multiplyScalar((2 * Math.atan2(length, error.w)) / length);
    const k = this.rate,
      decay = Math.exp(-k * dt);
    slope.copy(this.velocity).addScaledVector(offset, k);
    offset.addScaledVector(slope, dt).multiplyScalar(decay * weight);
    this.velocity
      .addScaledVector(slope, -k * dt)
      .multiplyScalar(decay * weight)
      .clampLength(0, 11);
    const angle = offset.length();
    if (angle > 1e-7)
      target.premultiply(
        error.setFromAxisAngle(offset.multiplyScalar(1 / angle), angle),
      );
    this.current.copy(target);
  }
}
const errorInverse = new Quaternion();
export class Continuity {
  private parts: FollowThrough[] = [];
  private age = 0;
  constructor(rig: Map<string, Object3D>) {
    for (const side of ["_l", "_r"]) {
      for (const [name, rate] of [
        ["clavicle", 48],
        ["upperarm", 38],
        ["lowerarm", 31],
        ["hand", 27],
      ] as const)
        this.parts.push(new FollowThrough(rig.get(name + side)!, rate));
    }
  }
  reset() {
    this.age = 0;
  }
  apply(dt: number, contact: number, down: number) {
    // Release the filter for hard hand contacts or the physics takeover.
    const weight =
      smooth(this.age / 0.09) *
      (1 - smooth(contact)) *
      (1 - smooth(down / 0.18));
    for (const part of this.parts) part.solve(dt, weight);
    this.age += dt;
  }
}
