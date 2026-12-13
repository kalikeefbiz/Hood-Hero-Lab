import {
  clamp,
  damp,
  ground,
  smooth,
  solid,
  visible,
  wrap,
  type Point,
} from "./space";

type Actor = Point & {
  yaw: number;
  speed: number;
  down: number;
  focus: boolean;
};

// A short prediction in the direction of travel. A shoulder can yield to
// a passerby without turning the whole root and fighting player steering.
export class Awareness {
  yieldSide = 0;
  glance = 0;
  attention = 0;
  pitch = 0;
  private target?: Actor;
  private seconds = 0;
  reset() {
    this.attention =
      this.pitch =
      this.glance =
      this.yieldSide =
      this.seconds =
        0;
    this.target = undefined;
  }
  sample(b: Actor, people: Actor[], dt: number) {
    const sx = Math.sin(b.yaw),
      sz = Math.cos(b.yaw);
    const lead = clamp(0.18 * b.speed, 0, 0.64);
    const x = b.x + sx * lead,
      z = b.z + sz * lead;
    let nearest = 3.15,
      interest: Actor | undefined,
      pressure = 0;
    const avoid = (dx: number, dz: number, r: number) => {
      const d = Math.hypot(dx, dz) - r;
      if (d > 0.81) return;
      const lateral = dx * sz - dz * sx;
      const amount = smooth((0.81 - d) / 0.46) * clamp(lateral / 0.32, -1, 1);
      if (Math.abs(amount) > Math.abs(pressure)) pressure = amount;
    };
    for (const w of solid)
      avoid(clamp(x, w.x0, w.x1) - x, clamp(z, w.z0, w.z1) - z, 0);
    for (const other of people) {
      if (b === other) continue;
      const dx = other.x - b.x,
        dz = other.z - b.z;
      if (dx * dx + dz * dz > 14) continue;
      avoid(other.x - x, other.z - z, 0.33);
      const d = Math.hypot(dx, dz);
      if (dx * sx + dz * sz < -0.06 * d) continue;
      const score =
        d -
        (other === this.target ? 0.48 : 0) -
        (other.down || other.focus ? 0.45 : 0);
      if (score < nearest && visible(b, other)) {
        interest = other;
        nearest = score;
      }
    }
    if (interest !== this.target) {
      this.target = interest;
      this.seconds = 0;
    }
    this.seconds += dt;
    const offset = interest
      ? wrap(Math.atan2(interest.x - b.x, interest.z - b.z) - b.yaw)
      : 0;
    // Break eye contact after a passing glance. Briefly check a change of level.
    const watching = interest
      ? smooth(this.seconds * 7) * smooth((1.34 - this.seconds) * 3.6)
      : 0;
    const edge = ground({ x: x + 0.39 * sx, z: z + 0.39 * sz }) - ground(b);
    const check = smooth(Math.abs(edge) / 0.125) * smooth(b.speed / 0.7);
    this.attention = damp(this.attention, watching, 9, dt);
    this.glance = damp(this.glance, clamp(offset, -1, 1), 12, dt);
    this.pitch = damp(
      this.pitch,
      Math.max(0.21 * check, interest?.down ? 0.46 * watching : 0),
      10,
      dt,
    );
    this.yieldSide = damp(
      this.yieldSide,
      pressure * smooth(b.speed / 0.69),
      pressure ? 12 : 6,
      dt,
    );
  }
}
