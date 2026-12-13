import { smooth } from "./space";
import { Object3D, Mesh, Vector3, Quaternion } from "three";

// Split the measured rotation into short arcs before the GPU blends
// matrices. A deep bend used to blend two very different bone transforms,
// pinching the fabric. Helpers follow IK, conversation and falls equally.
type Arc = {
  from: Object3D;
  to: Object3D;
  bind: Quaternion;
  sections: { joint: Object3D; blend: number }[];
};
const relative = new Quaternion(),
  end = new Quaternion(),
  identity = new Quaternion();
const proximal = new Vector3(),
  center = new Vector3(),
  distal = new Vector3();
export class Bends {
  private folds: {
    proximal: Object3D;
    center: Object3D;
    distal: Object3D;
    amounts: number[];
    index: number;
    arm: boolean;
  }[] = [];
  private arcs: Arc[] = [];
  constructor(rig: Map<string, Object3D>) {
    for (const [name, arm] of [
      ["BrushedCotton", true],
      ["Twill", false],
    ] as const) {
      const mesh = rig.get(name) as Mesh;
      if (!mesh?.morphTargetInfluences) continue;
      for (const [index, side] of ["_l", "_r"].entries())
        this.folds.push({
          proximal: rig.get((arm ? "upperarm" : "thigh") + side)!,
          center: rig.get((arm ? "lowerarm" : "calf") + side)!,
          distal: rig.get((arm ? "hand" : "foot") + side)!,
          amounts: mesh.morphTargetInfluences,
          index,
          arm,
        });
    }
    for (const joint of rig.values()) {
      const { bendFrom, blend } = joint.userData;
      if (!bendFrom) continue;
      const from = rig.get(bendFrom)!,
        to = joint.parent!;
      let arc = this.arcs.find((a) => a.to === to);
      if (!arc) {
        const bind = from
          .getWorldQuaternion(new Quaternion())
          .invert()
          .multiply(to.getWorldQuaternion(end));
        arc = { from, to, bind, sections: [] };
        this.arcs.push(arc);
      }
      arc.sections.push({ joint, blend });
    }
  }
  solve() {
    for (const f of this.folds) {
      f.center.getWorldPosition(center);
      f.proximal.getWorldPosition(proximal).sub(center).normalize();
      f.distal.getWorldPosition(distal).sub(center).normalize();
      const cosine = proximal.dot(distal);
      f.amounts[f.index] = smooth((cosine + (f.arm ? 0.89 : 0.96)) / 1.24);
    }
    for (const { from, to, bind, sections } of this.arcs) {
      to.getWorldQuaternion(end);
      from
        .getWorldQuaternion(relative)
        .premultiply(end.invert())
        .multiply(bind)
        .normalize();
      for (const { joint, blend } of sections)
        joint.quaternion.slerpQuaternions(relative, identity, blend);
    }
  }
}
