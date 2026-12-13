import { Object3D, Quaternion, Vector3 } from "three";

import { clamp } from "./space";

const long = new Vector3(),
  edge = new Vector3(),
  inward = new Vector3(),
  up = new Vector3(),
  cross = new Vector3();
const palm = new Vector3(),
  point = new Vector3(),
  goal = new Vector3(),
  axis = new Vector3();
const parent = new Quaternion(),
  turn = new Quaternion();
// Propagate a digit from its knuckle. Rewalking the whole spine for every
// phalanx several times per frame is expensive on a phone.
const local = new Quaternion(),
  blend = new Quaternion();
function flex(joints: Object3D[], i: number, weight: number) {
  const joint = joints[i];
  if (i === 0) joint.parent!.getWorldQuaternion(parent);
  goal.applyQuaternion(local.copy(parent).invert()).normalize();
  axis
    .copy(joints[i + 1].position)
    .normalize()
    .applyQuaternion(joint.quaternion);
  turn.setFromUnitVectors(axis, goal);
  joint.quaternion.premultiply(blend.identity().slerp(turn, weight));
  parent.multiply(joint.quaternion);
}
const names = ["index", "middle", "ring", "pinky", "thumb"];

// Describe a hand by its own moving palm frame. Finger directions are
// cumulative flexion angles, so changing the hand roll or the arm target
// never causes a fingertip to fold backwards through the palm.
export class Hand {
  private wrist: Object3D;
  private digits: Object3D[][] = [];
  constructor(
    rig: Map<string, Object3D>,
    private sign: number,
  ) {
    const side = sign > 0 ? "_l" : "_r";
    this.wrist = rig.get("hand" + side)!;
    for (const name of names) {
      const nodes = [1, 2, 3].map((i) => rig.get(name + "_0" + i + side)!);
      const last = nodes[2];
      const end = new Object3D();
      nodes[1].getWorldPosition(point);
      last.getWorldPosition(goal);
      end.position.copy(
        last.worldToLocal(
          goal.addScaledVector(axis.subVectors(goal, point), 0.71),
        ),
      );
      last.add(end);
      this.digits.push([...nodes, end]);
    }
  }
  private roll(amount: number) {
    // Rotate about the middle knuckle so the established hand contact stays put.
    const a = this.digits[0][0].getWorldPosition(edge);
    a.sub(this.digits[3][0].getWorldPosition(point));
    edge.addScaledVector(long, -edge.dot(long)).normalize();
    if (amount > 0.001) {
      up.set(0, 1, 0).addScaledVector(long, -long.y).normalize();
      const angle = Math.atan2(
        cross.crossVectors(edge, up).dot(long),
        edge.dot(up),
      );
      this.wrist.parent!.getWorldQuaternion(parent);
      turn.setFromAxisAngle(long, angle * amount);
      edge.applyQuaternion(turn);
      turn.multiply(parent).premultiply(parent.invert());
      this.wrist.quaternion.premultiply(turn);
    }
    inward.crossVectors(long, edge).multiplyScalar(this.sign).normalize();
  }
  pose(
    relaxed: number,
    closed: number,
    phone: number,
    paired: number,
    phase: number,
  ) {
    const active = clamp(relaxed + closed + phone);
    if (active < 0.001) return;
    this.wrist.getWorldPosition(palm);
    this.digits[1][0].getWorldPosition(long).sub(palm).normalize();
    this.roll(clamp(phone + paired));
    for (let i = 0; i < 4; i++) {
      const joints = this.digits[i];
      const loose =
        0.16 + 0.108 * i + 0.067 * Math.sin(phase * 1.63 + i * 0.25);
      const curl = 1.42 + 0.11 * i;
      const grasp = 0.98 + 0.077 * i;
      const amount = active;
      for (let j = 0; j < 3; j++) {
        const spread = (1.5 - i) * 0.047 * relaxed;
        const rest = loose + j * (0.28 + i * 0.025);
        const angle =
          (rest * relaxed +
            (curl + j * 1.27) * closed +
            (grasp + j * 0.508) * phone) /
          Math.max(0.001, relaxed + closed + phone);
        goal.set(0, 0, 0);
        goal
          .addScaledVector(long, Math.cos(angle))
          .addScaledVector(inward, Math.sin(angle))
          .addScaledVector(edge, spread);
        flex(joints, j, amount);
      }
    }
    const thumb = this.digits[4];
    if (phone > 0.001 || paired > 0.001) {
      const w = clamp(phone + paired);
      for (let j = 0; j < 3; j++) {
        goal.set(0, 0, 0);
        goal
          .addScaledVector(long, 0.8 - j * 0.15)
          .addScaledVector(inward, 0.17 + 0.33 * j)
          .addScaledVector(
            edge,
            0.46 - 0.18 * j + 0.13 * Math.sin(phase * 9 + this.sign),
          );
        flex(thumb, j, w);
      }
    }
  }
}
