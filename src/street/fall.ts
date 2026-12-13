import { Matrix4, Object3D, Quaternion, Vector3 } from "three";
import { clamp, ground, solid } from "./space";
import { direct } from "./acting";

type Rig = Map<string, Object3D>;
class Point {
  p = new Vector3();
  previous = new Vector3();

  constructor(
    readonly bone: Object3D,
    readonly radius: number,
    readonly inverseMass: number,
    velocity: Vector3,
  ) {
    bone.getWorldPosition(this.p);

    this.previous.copy(this.p).addScaledVector(velocity, -interval);
  }
}
type Link = { a: Point; b: Point; min: number; max: number; stiffness: number };
const interval = 1 / 90;
const diff = new Vector3(),
  temp = new Vector3(),
  aim = new Vector3();
const x = new Vector3(),
  y = new Vector3(),
  z = new Vector3(),
  basis = new Matrix4();
const orientation = new Quaternion(),
  local = new Quaternion(),
  blend = new Quaternion();
function orientationOf(l: Point, r: Point, base: Point, top: Point) {
  x.subVectors(l.p, r.p).normalize();
  y.subVectors(top.p, base.p).normalize();
  z.crossVectors(x, y).normalize();
  y.crossVectors(z, x);
  return orientation.setFromRotationMatrix(basis.makeBasis(x, y, z));
}
function applyTurn(node: Object3D, rotation: Quaternion, initial: Quaternion) {
  node.parent!.getWorldQuaternion(local);
  node.quaternion
    .copy(local.invert())
    .multiply(rotation)
    .multiply(initial)
    .normalize();
}

// A short, local position-based dynamics solve. Capture the living pose at
// loss of balance, including individual proportions. The same skinned actor
// stays in the scene. Endpoints are fitted back onto rotations, never scaled.
export class Fall {
  private points: Point[] = [];
  private links: Link[] = [];

  private extremities: Point[][] = [];
  private snapshots: {
    joint: Object3D;
    position: Vector3;
    rotation: Quaternion;
  }[] = [];
  private rest = new Map<Object3D, Quaternion>();
  private hipBase: Quaternion;
  private ribBase: Quaternion;
  private hipDelta = new Quaternion();
  private ribDelta = new Quaternion();
  private accumulator = 0;
  private elapsed = 0;
  private readonly bounds: typeof solid;
  private pelvis: Point;
  private lumbar: Point;
  private chest: Point;
  private neck: Point;
  private head: Point;
  impulse = 0;
  constructor(
    rig: Rig,
    yaw: number,
    side: number,
    vx: number,
    vz: number,
    forward: number,
  ) {
    const sx = Math.sin(yaw),
      sz = Math.cos(yaw);
    const velocity = new Vector3(vx, 0, vz).clampLength(0, 2.35);
    const point = (
      name: string,
      r: number,
      mass: number,
      tilt: number,
      vy: number,
    ) => {
      const initial = velocity.clone().multiplyScalar(0.27 + 0.48 * tilt);
      initial.x += tilt * (1.26 * side * sz + forward * sx);
      initial.z += tilt * (-1.26 * side * sx + forward * sz);
      initial.y = vy;
      const p = new Point(rig.get(name)!, r, 1 / mass, initial);
      this.points.push(p);
      return p;
    };
    this.pelvis = point("pelvis", 0.126, 12, 0.29, -1.73);
    this.lumbar = point("spine_01", 0.135, 8, 0.46, -1.56);
    this.chest = point("spine_03", 0.152, 13, 0.75, -1.22);
    this.neck = point("neck_02", 0.098, 4, 1.16, -0.97);
    this.head = point("head", 0.135, 5, 1.21, -0.83);
    this.bounds = solid.filter((b) => {
      const p = this.pelvis.p;
      return (
        p.x > b.x0 - 3 && p.x < b.x1 + 3 && p.z > b.z0 - 3 && p.z < b.z1 + 3
      );
    });

    for (const hand of ["_l", "_r"]) {
      const objects = [
        point("thigh" + hand, 0.115, 5, 0.37, -1.58),
        point("calf" + hand, 0.087, 3, 0.16, -0.63),
        point("foot" + hand, 0.069, 1.3, 0.1, 0),
        point("ball" + hand, 0.036, 0.75, 0, 0),
        point("upperarm" + hand, 0.099, 3, 1.08, -1.04),
        point("lowerarm" + hand, 0.077, 2, 0.73, -0.95),
        point("hand" + hand, 0.045, 1, 0.47, -0.73),
        point("middle_01" + hand, 0.042, 0.61, 0.31, -0.97),
      ];
      this.extremities.push(objects);
    }
    this.connect();
    this.hipBase = this.hips().clone().invert();
    this.ribBase = this.ribs().clone().invert();
    const snapshot = (joint: Object3D) => {
      const world = joint.getWorldQuaternion(new Quaternion());
      this.rest.set(joint, world);
      this.snapshots.push({
        joint,
        position: joint.position.clone(),
        rotation: joint.quaternion.clone(),
      });
    };
    rig.get("pelvis")!.traverse(snapshot);
  }
  private hips() {
    const [l, r] = this.extremities;
    return orientationOf(l[0], r[0], this.pelvis, this.chest);
  }
  private ribs() {
    const [l, r] = this.extremities;
    return orientationOf(l[4], r[4], this.chest, this.neck);
  }
  private connect() {
    const link = (a: Point, b: Point, k = 1, min?: number, max?: number) => {
      const d = a.p.distanceTo(b.p);
      this.links.push({ a, b, min: min ?? d, max: max ?? d, stiffness: k });
    };
    const brace = (particles: Point[], k: number) => {
      for (let i = 1; i < particles.length; i++)
        for (let j = 0; j < i; j++) link(particles[i], particles[j], k);
    };
    const [l, r] = this.extremities;
    brace([this.pelvis, this.lumbar, l[0], r[0]], 1);
    brace([this.chest, this.neck, l[4], r[4]], 0.94);
    link(this.lumbar, this.chest);
    link(this.chest, this.pelvis, 0.8);
    link(this.neck, this.head);
    link(this.chest, this.head, 0.62, 0.303, 0.441);
    link(this.neck, this.lumbar, 0.12);
    for (const [leg, knee, ankle, toe, shoulder, elbow, wrist, fingers] of this
      .extremities) {
      link(leg, knee);
      link(knee, ankle);
      link(ankle, toe);
      link(shoulder, elbow);
      link(elbow, wrist);
      link(wrist, fingers);
      link(knee, toe, 0.41, 0.386, 0.596);
      link(fingers, elbow, 0.55, 0.278, 0.408);
      link(leg, ankle, 0.51, 0.231, 0.927);
      link(shoulder, wrist, 0.58, 0.165, 0.578);
      link(this.chest, leg, 0.37);
      link(this.lumbar, shoulder, 0.28);
      link(this.head, shoulder, 0.5, 0.205, 0.377);
      // Retain a little flexion, with much less resistance at the extremities.
      link(this.chest, knee, 0.01);
      link(shoulder, leg, 0.125);
      link(elbow, this.pelvis, 0.012);
      link(knee, shoulder, 0.004);
      link(ankle, this.lumbar, 0.0017);
      for (const site of [this.pelvis, this.lumbar, this.chest, this.head]) {
        for (const part of [knee, elbow, fingers, wrist, ankle]) {
          link(site, part, 0.72, site.radius + part.radius, Infinity);
        }
      }
    }
    // Prevent the torso folding across its axis, and the knees exchanging sides.
    for (const [a, b] of [
      [l, r],
      [r, l],
    ]) {
      link(a[4], b[0], 0.19);
      link(a[4], b[4], 0.98);
      link(a[0], b[1], 0.034);
      link(a[5], b[4], 0.015);
    }
    for (const i of [1, 2, 3, 5, 6, 7])
      link(l[i], r[i], 0.9, l[i].radius + r[i].radius, Infinity);
  }

  private collide(p: Point) {
    const q = p.p,
      r = p.radius;
    for (const box of this.bounds) {
      if (
        q.x < box.x0 - r ||
        q.x > box.x1 + r ||
        q.z < box.z0 - r ||
        q.z > box.z1 + r
      )
        continue;
      if (box.id === "car" && q.y > 1.18 + r) continue;
      const dx = q.x - clamp(q.x, box.x0, box.x1),
        dz = q.z - clamp(q.z, box.z0, box.z1);
      const d = Math.hypot(dx, dz);
      if (d < r && d > 0.00001) {
        q.x += dx * (r / d - 1);
        q.z += dz * (r / d - 1);
      } else if (d <= 0.00001) {
        const edge = Math.min(
          q.x - box.x0,
          box.x1 - q.x,
          q.z - box.z0,
          box.z1 - q.z,
        );
        if (edge === q.x - box.x0) q.x = box.x0 - r;
        else if (edge === box.x1 - q.x) q.x = box.x1 + r;
        else if (edge === q.z - box.z0) q.z = box.z0 - r;
        else q.z = box.z1 + r;
      }
    }
    const level = ground(q) + r;
    if (q.y < level) {
      const speed = (p.previous.y - q.y) / interval;
      if (r > 0.095) this.impulse = Math.max(this.impulse, speed);
      q.y = level;
    }
  }
  // Keep the knees on the outside of the hip-to-ankle line. The bend plane
  // follows the pelvis as the actor rolls, allowing the feet to come together.
  private knees() {
    const [l, r] = this.extremities;
    x.subVectors(l[0].p, r[0].p).normalize();
    for (const leg of this.extremities) {
      const [hip, knee, ankle] = leg;
      const side = leg === l ? 1 : -1;
      temp.lerpVectors(hip.p, ankle.p, 0.5);
      const offset = diff.subVectors(knee.p, temp).dot(x) * side;
      if (offset < 0.018) {
        const correction = (0.018 - offset) * 0.32 * side;
        knee.p.addScaledVector(x, correction);
        ankle.p.addScaledVector(x, -correction * 0.74);
      }
    }
  }
  private simulate() {
    this.elapsed += interval;
    for (const p of this.points) {
      const onGround = p.p.y - ground(p.p) - p.radius < 0.006;
      diff
        .subVectors(p.p, p.previous)
        .multiplyScalar(onGround ? 0.48 : this.elapsed < 0.21 ? 0.996 : 0.986);
      diff.clampLength(0, interval * 7.6);
      p.previous.copy(p.p);
      p.p.add(diff);
      p.p.y -= 9.81 * interval * interval;
    }
    for (let pass = 0; pass < 10; pass++) {
      for (const { a, b, min, max, stiffness } of this.links) {
        diff.subVectors(b.p, a.p);
        const d = diff.length();
        if ((d >= min && d <= max) || d < 1e-8) continue;
        const strength =
          stiffness < 0.05
            ? stiffness * (1 - 0.6 * clamp(this.elapsed * 1.6))
            : stiffness;
        diff.multiplyScalar(
          (strength * (d - clamp(d, min, max))) /
            d /
            (a.inverseMass + b.inverseMass),
        );
        a.p.addScaledVector(diff, a.inverseMass);
        b.p.addScaledVector(diff, -b.inverseMass);
      }
      this.knees();
      for (const p of this.points) this.collide(p);
    }
  }
  private mapSegment(a: Point, b: Point, alpha = 1) {
    a.bone.getWorldPosition(aim);
    aim.add(temp.subVectors(b.p, a.p)).lerp(b.p, 0.71);
    aim.y = Math.max(aim.y, b.radius + ground(aim));
    direct(a.bone, b.bone, aim, alpha);
  }
  update(dt: number) {
    this.accumulator += dt;
    this.impulse = 0;
    while (this.accumulator >= interval && this.elapsed < 1.94) {
      this.simulate();
      this.accumulator -= interval;
    }
    for (const { joint, position, rotation } of this.snapshots) {
      joint.position.copy(position);
      joint.quaternion.copy(rotation);
    }
    const pelvis = this.pelvis.bone;
    this.hipDelta.copy(this.hips()).multiply(this.hipBase);
    this.ribDelta.copy(this.ribs()).multiply(this.ribBase);
    pelvis.position.copy(pelvis.parent!.worldToLocal(temp.copy(this.pelvis.p)));
    const turn = (p: Point, delta: Quaternion) =>
      applyTurn(p.bone, delta, this.rest.get(p.bone)!);
    turn(this.pelvis, this.hipDelta);
    turn(this.lumbar, blend.copy(this.hipDelta).slerp(this.ribDelta, 0.53));
    turn(this.chest, this.ribDelta);
    direct(this.chest.bone, this.neck.bone, this.neck.p, 0.75);
    this.mapSegment(this.neck, this.head, 0.97);
    for (const [hip, knee, ankle, toe, shoulder, elbow, wrist, fingers] of this
      .extremities) {
      this.mapSegment(hip, knee);
      this.mapSegment(knee, ankle);
      this.mapSegment(ankle, toe, 0.85);
      this.mapSegment(shoulder, elbow);
      this.mapSegment(elbow, wrist);
      this.mapSegment(wrist, fingers, 0.86);
    }
  }
  get center() {
    return this.chest.p;
  }
}
