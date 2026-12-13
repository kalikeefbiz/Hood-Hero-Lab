import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from "three";
import { clamp } from "./space";

const delta = new Matrix4(),
  parent = new Matrix4(),
  worldToBind = new Matrix4();
const aim = new Quaternion(),
  offset = new Vector3(),
  angles = new Euler(0, 0, 0, "YXZ");
const bend = new Quaternion(),
  position = new Vector3(),
  scale = new Vector3();

// A pose may come from a different rig, a look target, or the fall solver.
// Recover the rotation of the skull relative to the chest in bind coordinates.
// The original high chest joint is too low to serve as a pivot for a nod.
// Re-seat the head at the atlas, then distribute the turn across five short
// skinning joints to keep cross sections round even in a large head turn.
export class Neck {
  private chest: Object3D;
  private head: Object3D;
  private headBind: Matrix4;
  private inverseHead: Matrix4;
  private chestBind: Matrix4;
  private inverseChest: Matrix4;
  private chestRest: Quaternion;
  private neutral: Quaternion;
  private pivot: Vector3;
  private joints: { joint: Object3D; origin: Vector3; t: number }[] = [];

  constructor(rig: Map<string, Object3D>) {
    this.chest = rig.get("spine_03")!;
    this.head = rig.get("head")!;
    this.head.updateWorldMatrix(true, false);
    this.headBind = this.head.matrixWorld.clone();
    this.inverseHead = this.headBind.clone().invert();
    this.chestBind = this.chest.matrixWorld.clone();
    this.inverseChest = this.chestBind.clone().invert();
    this.chestRest = this.chest.getWorldQuaternion(new Quaternion());
    this.neutral = this.chestRest.clone().invert();
    for (let i = 1; i < 6; i++) {
      const joint = rig.get("cervical" + i)!;
      this.joints.push({
        joint,
        origin: joint.getWorldPosition(new Vector3()),
        t: i / 6,
      });
    }
    this.pivot = new Vector3().lerpVectors(
      this.joints[0].origin,
      this.joints[4].origin,
      1.25,
    );
  }

  solve() {
    this.head.updateWorldMatrix(true, false);
    worldToBind
      .copy(this.chest.matrixWorld)
      .invert()
      .premultiply(this.chestBind);
    delta
      .multiplyMatrices(worldToBind, this.head.matrixWorld)
      .multiply(this.inverseHead);
    offset.copy(this.pivot).applyMatrix4(delta).sub(this.pivot);
    angles.setFromRotationMatrix(delta, "YXZ");
    angles.x = clamp(angles.x, -0.5, 0.62);
    angles.y = clamp(angles.y, -1.31, 1.31);
    angles.z = clamp(angles.z, -0.43, 0.43);
    aim.setFromEuler(angles);
    offset.set(
      clamp(offset.x * 0.28 - 0.027 * angles.z, -0.024, 0.024),
      -0.024 +
        clamp(offset.y * 0.25, -0.007, 0.004) -
        0.012 * (angles.x ** 2 + angles.z ** 2),
      clamp(offset.z * 0.22 + 0.026 * angles.x, -0.012, 0.024),
    );

    // Solve in parent space after every other layer, including an impact.
    // No pose history is integrated here, so changes of time step do not
    // induce twist drift or a frame of lag at the jaw.
    parent
      .multiplyMatrices(worldToBind, this.head.parent!.matrixWorld)
      .invert();
    position
      .copy(this.pivot)
      .applyQuaternion(aim)
      .negate()
      .add(this.pivot)
      .add(offset);
    delta
      .makeRotationFromQuaternion(aim)
      .setPosition(position)
      .multiply(this.headBind)
      .premultiply(parent);
    delta.decompose(this.head.position, this.head.quaternion, scale);
    for (const { joint, origin, t } of this.joints) {
      bend.identity().slerp(aim, t);
      joint.quaternion
        .copy(this.neutral)
        .multiply(bend)
        .multiply(this.chestRest);
      joint.position
        .copy(origin)
        .addScaledVector(offset, t)
        .applyMatrix4(this.inverseChest);
    }
  }
}
