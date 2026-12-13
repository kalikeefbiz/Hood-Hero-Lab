import { type Bone, SkinnedMesh, Object3D, Quaternion, Vector3 } from "three";
import { clamp, damp, ground, smooth, wrap } from "./space";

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

// Compile contact samples from the actual tread in bind pose. The sole
// flexes across two joints, so a probe needs the same blend as the mesh.
class Outsole {
  private samples: { heel: Vector3; toe: Vector3; blend: number }[] = [];
  private target = new Vector3();
  constructor(
    private leg: Leg,
    mesh: SkinnedMesh,
  ) {
    const { foot, ball } = leg;
    const { bones, boneInverses } = mesh.skeleton;
    const pos = mesh.geometry.getAttribute("position");
    const joints = mesh.geometry.getAttribute("skinIndex"),
      weights = mesh.geometry.getAttribute("skinWeight");
    const fi = bones.indexOf(foot as Bone),
      bi = bones.indexOf(ball as Bone);
    const seen = new Set<string>();
    for (let i = 0; i < pos.count; i++) {
      const main = joints.getX(i);
      if ((main !== fi && main !== bi) || pos.getY(i) > 0.021) continue;
      const p = a.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix);
      const blend = main === bi ? weights.getX(i) : weights.getY(i);
      const key = [p.x, p.y, p.z, blend]
        .map((n) => Math.round(n * 1000))
        .join();
      if (seen.has(key)) continue;
      seen.add(key);
      this.samples.push({
        heel: p.clone().applyMatrix4(boneInverses[fi]),
        toe: p.clone().applyMatrix4(boneInverses[bi]),
        blend,
      });
    }
  }
  private depth() {
    const { foot, ball } = this.leg;
    ball.updateWorldMatrix(true, false);
    let penetration = 0;
    for (const s of this.samples) {
      a.copy(s.heel).applyMatrix4(foot.matrixWorld);
      if (s.blend)
        a.lerp(b.copy(s.toe).applyMatrix4(ball.matrixWorld), s.blend);
      penetration = Math.max(penetration, ground(a) - a.y);
    }
    return penetration;
  }
  seat(full: boolean) {
    const { foot, ball } = this.leg;
    const at = foot.getWorldPosition(this.target);
    // Broad phase for flat stretches, where the stride solver already
    // knows the surface and a probe would add no useful information.
    if (!full) {
      const y = ground(at);
      if (
        ground(a.set(at.x + 0.28, 0, at.z)) === y &&
        ground(a.set(at.x - 0.28, 0, at.z)) === y &&
        ground(a.set(at.x, 0, at.z + 0.28)) === y &&
        ground(a.set(at.x, 0, at.z - 0.28)) === y
      )
        return;
    }
    const depth = this.depth();
    if (depth < 0.002) return;
    axis.setFromMatrixPosition(ball.matrixWorld).sub(at).setY(0).normalize();
    bend.set(axis.z, 0, -axis.x);
    const slope = (direction: Vector3, lo: number, hi: number) =>
      clamp(
        (ground(a.copy(at).addScaledVector(direction, hi)) -
          ground(b.copy(at).addScaledVector(direction, lo))) /
          (hi - lo),
        -0.42,
        0.42,
      );
    const pitch = slope(axis, -0.075, 0.209);
    const roll = clamp(slope(bend, -0.062, 0.062), -0.24, 0.24);
    let rise = depth;
    if (Math.abs(pitch) + Math.abs(roll) > 0.005) {
      bend.multiplyScalar(-pitch).addScaledVector(axis, roll);
      const angle = bend.length() * smooth(depth / 0.036);
      foot.parent!.getWorldQuaternion(orientation);
      delta.setFromAxisAngle(bend.normalize(), angle);
      foot.quaternion.premultiply(
        delta.multiply(orientation).premultiply(orientation.invert()),
      );
      rise = this.depth();
    }
    if (rise > 0.0005) {
      at.y += rise;
      this.leg.solve(at);
    }
  }
}
export class Leg {
  readonly sole?: Outsole;
  hip: Object3D;
  shin: Object3D;
  foot: Object3D;
  ball: Object3D;
  private contact = new Vector3();
  private lifted = false;
  private planted = false;
  readonly footHeight: number;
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
    const mesh = bones.get("Leather");
    if (mesh instanceof SkinnedMesh) this.sole = new Outsole(this, mesh);
  }
  reset() {
    this.last = -1;
    this.planted = this.lifted = false;
  }
  // Hysteresis prevents duplicate sounds when rolling from heel to toe.
  touchdown(ankle: Vector3, toe: Vector3) {
    const gap = Math.min(
      ankle.y - ground(ankle) - this.footHeight,
      toe.y - ground(toe) - this.toeHeight,
    );
    if (gap > 0.022) this.lifted = true;
    if (!this.lifted || gap > 0.008) return false;
    this.lifted = false;
    return true;
  }
  // Anchor the ball through toe-off. Let the heel roll around it instead of
  // freezing the whole foot. Fore-aft motion comes from the source cycle.
  stride(
    cycle: number,
    running: number,
    movement: number,
    weight: number,
    span = 1,
    origin?: Vector3,
    yaw = 0,
  ) {
    const phase = (cycle + (this.sign === 1 ? 0 : 0.5)) % 1;
    this.ball.getWorldPosition(b);
    this.foot.getWorldPosition(a);
    // Compress the ankle path about the standing footprint without scaling
    // bones. Anchor the toe after warping so the stance leg stays fixed.
    let dx = 0,
      dz = 0,
      dy = 0;
    if (origin && span !== 1) {
      const sx = Math.sin(yaw),
        sz = Math.cos(yaw);
      const scale = (span - 1) * movement * weight;
      const advance = (a.x - origin.x) * sx + (a.z - origin.z) * sz;
      dx = sx * advance * scale;
      dz = sz * advance * scale;
      dy =
        Math.min(0, scale) *
        Math.max(0, a.y - origin.y - this.footHeight) *
        1.22;
      b.x += dx;
      b.z += dz;
      b.y += dy;
    }
    const clearance = Math.min(
      b.y - this.toeHeight - ground(b),
      a.y +
        dy -
        this.footHeight -
        ground(this.target.set(a.x + dx, 0, a.z + dz)),
    );
    const start = 0.061 + running * 0.053,
      end = 0.58 - 0.225 * running;
    const support =
      smooth((phase - start) / 0.065) * smooth((end - phase) / 0.062);
    if (weight < 0.05 || support === 0 || movement < 0.48) this.planted = false;
    else if (!this.planted) {
      this.contact.copy(b);
      this.planted = true;
    }
    const ideal = this.target.set(a.x + dx, a.y + dy, a.z + dz);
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
  // How far must the body descend to keep a straight leg within reach?
  drop(target: Vector3) {
    this.hip.getWorldPosition(this.h);
    this.shin.getWorldPosition(this.k);
    this.foot.getWorldPosition(this.f);
    const length =
      this.h.distanceTo(this.k) + this.k.distanceTo(this.f) - 0.002;
    const span = (this.h.x - target.x) ** 2 + (this.h.z - target.z) ** 2;
    return clamp(
      this.h.y - target.y - Math.sqrt(Math.max(0, length * length - span)),
      0,
      0.145,
    );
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
      this.last = -1;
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
    ideal.y = ground(ideal) + this.footHeight;
    const changed = this.last < 0 || phase < this.last;
    if (changed) {
      this.anchor.copy(ideal);
      if (this.last < 0) {
        this.foot.getWorldPosition(this.anchor);
        this.anchor.y = ground(this.anchor) + this.footHeight;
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

// World-space support during turns, gestures and changes of stance. The
// animation supplies desired placements. Only the travelling foot can
// follow them until it lands. Keep rotation as well as position planted.
class Print {
  start = new Vector3();
  position = new Vector3();
  desired = new Vector3();
  turn = new Quaternion();
  facing = new Quaternion();
  wanted = new Quaternion();
  constructor(readonly leg: Leg) {}
  sample() {
    this.leg.foot.getWorldPosition(this.desired);
    this.desired.y = ground(this.desired) + this.leg.footHeight - 0.002;
    this.leg.foot.getWorldQuaternion(this.wanted);
  }
  land() {
    this.position.copy(this.desired);
    this.facing.copy(this.wanted);
  }
  error() {
    return Math.max(
      this.position.distanceTo(this.desired) / 0.072,
      this.facing.angleTo(this.wanted) / 0.42,
    );
  }
  apply(weight: number) {
    const foot = this.leg.foot;
    foot.getWorldPosition(a).lerp(this.position, weight);
    this.leg.solve(this.desired.copy(a));
    foot.getWorldQuaternion(ankleQ).slerp(this.facing, weight);
    foot.parent!.getWorldQuaternion(orientation);
    foot.quaternion.copy(orientation.invert()).multiply(ankleQ);
  }
}

export class Support {
  private feet: Print[];
  private air = -1;
  private progress = 0;
  private duration = 0.2;
  private loaded = false;
  private dip = 0;
  private load = 0;
  constructor(
    legs: Leg[],
    private pelvis: Object3D,
  ) {
    this.feet = legs.map((l) => new Print(l));
  }
  reset() {
    this.air = -1;
    this.loaded = false;
    this.dip = this.load = 0;
  }
  update(
    dt: number,
    speed: number,
    yaw: number,
    shuffle: number,
    floor: number,
    accelerating: boolean,
  ) {
    const [l, r] = this.feet;
    const weight =
      (1 - smooth((speed - 0.08) / 0.61)) * (1 - smooth(shuffle / 0.7));
    let drop = 0,
      shift = 0;
    if (weight < 0.01) {
      this.air = -1;
      this.loaded = false;
      // Reach down over a curb, but only with the leg near touchdown.
      for (const f of this.feet) {
        f.leg.foot.getWorldPosition(a);
        const gap = a.y - floor - f.leg.footHeight;
        if (gap > 0.092 || ground(a) >= floor) continue;
        a.y = ground(a) + f.leg.footHeight;
        drop = Math.max(drop, f.leg.drop(a) * smooth(1 - gap / 0.092));
      }
    } else {
      l.sample();
      r.sample();
      if (!this.loaded || weight < 0.25) {
        l.land();
        r.land();
        this.loaded = true;
        this.air = -1;
      }
      if (this.air < 0) {
        const dl = l.error(),
          dr = r.error();
        if (Math.max(dl, dr) > 1) {
          this.air = dl > dr ? 0 : 1;
          const f = this.feet[this.air];
          f.start.copy(f.position);
          f.turn.copy(f.facing);
          this.duration = clamp(
            0.143 + 0.235 * f.position.distanceTo(f.desired),
            0.157,
            0.245,
          );
          this.progress = 0;
        }
      }
      if (this.air >= 0) {
        const f = this.feet[this.air];
        this.progress = clamp(this.progress + dt / this.duration);
        const t = smooth(this.progress),
          lift = Math.sin(Math.PI * t);
        f.position.lerpVectors(f.start, f.desired, t);
        f.position.y =
          Math.max(
            ground(f.position) + f.leg.footHeight - 0.002,
            f.position.y,
          ) +
          lift * (0.04 + 0.085 * Math.min(0.35, f.start.distanceTo(f.desired)));
        f.facing.slerpQuaternions(f.turn, f.wanted, t);
        shift =
          (this.air === 0 ? -1 : 1) *
          0.036 *
          Math.sin(Math.PI * Math.sqrt(this.progress)) *
          weight;
        if (this.progress >= 1) this.air = -1;
      }
      drop = Math.max(l.leg.drop(l.position), r.leg.drop(r.position)) * weight;
    }
    this.load = damp(this.load, shift, 25, dt);
    this.dip = damp(this.dip, drop, drop > this.dip ? 46 : 14, dt);
    a.set(
      Math.cos(yaw) * this.load,
      -this.dip - 0.33 * Math.abs(this.load),
      -Math.sin(yaw) * this.load,
    );
    this.pelvis.parent!.getWorldQuaternion(orientation);
    this.pelvis.position.add(a.applyQuaternion(orientation.invert()));
    if (weight >= 0.01) {
      l.apply(weight);
      r.apply(weight);
    }
    for (const f of this.feet)
      f.leg.sole?.seat(this.dip > 0.001 || accelerating);
  }
}
