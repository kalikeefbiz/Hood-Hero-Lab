import { Object3D, Quaternion, Vector3 } from "three";
import { clamp, damp } from "./space";

// Length and tempo are separate. A careful approach still has a rhythm.
// At full speed use the original run's length and flight interval.
const styles = {
  player: {
    tempo: 1,
    hip: 0.066,
    shoulder: 0.071,
    shift: 0.012,
    tilt: 0.033,
    bob: 0.002,
    arm: 0.015,
  },
  "lil-deuce": {
    tempo: 1.095,
    hip: 0.085,
    shoulder: 0.116,
    shift: 0.015,
    tilt: 0.055,
    bob: 0.01,
    arm: 0.071,
  },
  mookie: {
    tempo: 0.942,
    hip: 0.057,
    shoulder: 0.047,
    shift: 0.009,
    tilt: 0.024,
    bob: -0.005,
    arm: -0.039,
  },
};
const axis = new Vector3(),
  q = new Quaternion(),
  rot = new Quaternion();
function rotate(
  node: Object3D,
  x: number,
  y: number,
  z: number,
  angle: number,
) {
  node.parent!.getWorldQuaternion(q);
  axis.set(x, y, z).applyQuaternion(q.invert());
  node.quaternion.premultiply(rot.setFromAxisAngle(axis, angle));
}

export class Rhythm {
  private style;
  private turn = 0;
  private follow = 0;
  span = 1;
  constructor(
    private bones: Map<string, Object3D>,
    id: string,
  ) {
    this.style = styles[id as keyof typeof styles] ?? styles.player;
  }
  reset() {
    this.turn = this.follow = 0;
    this.span = 1;
  }
  length(speed: number, walkSpeed: number, run: number) {
    const ratio = clamp(speed / walkSpeed, 0, 1.25);
    const stride = clamp(Math.pow(ratio, 0.69) / this.style.tempo, 0.34, 1.065);
    this.span = stride + (1 - stride) * run;
    return this.span;
  }
  pose(
    dt: number,
    yaw: number,
    step: number,
    phase: number,
    move: number,
    run: number,
    free: number,
  ) {
    const { style: s, bones: b } = this;
    const wave = phase * 2 * Math.PI;
    const walk = move * free * (1 - run);
    const gait = move * free * (1 - 0.6 * run);
    // The head leads a change of direction, the pelvis catches up, then
    // the chest settles. Preserve turn inertia even when speed reaches zero.
    this.turn = damp(this.turn, clamp(step / dt, -6, 6), 14, dt);
    this.follow = damp(this.follow, this.turn, 7, dt);
    const lag = (this.turn * 0.046 - this.follow * 0.022) * free;
    if (gait < 0.001 && Math.abs(lag) < 0.001) return;
    const sx = Math.sin(yaw),
      sz = Math.cos(yaw);
    const pelvis = b.get("pelvis")!,
      spine = b.get("spine_01")!,
      chest = b.get("spine_03")!;
    const sway = Math.sin(wave - 0.28) * walk;
    const twist = Math.cos(wave) * gait;
    const hips = -twist * s.hip - lag * 0.72;
    const counter = Math.cos(wave - 0.37) * s.shoulder * gait + lag;
    axis.set(sz, 0, -sx).multiplyScalar(s.shift * sway);
    // Short steps need less knee flexion and less vertical excursion.
    const shorten = Math.max(0, 1 - this.span);
    axis.y =
      (0.062 * shorten -
        (s.bob - 0.032 * shorten) * Math.cos(2 * wave - 0.45)) *
      walk;
    pelvis.parent!.getWorldQuaternion(q);
    pelvis.position.add(axis.applyQuaternion(q.invert()));
    rotate(pelvis, 0, 1, 0, hips);
    rotate(pelvis, sx, 0, sz, s.tilt * sway);
    rotate(spine, sx, 0, sz, -s.tilt * sway * 1.46);
    rotate(spine, 0, 1, 0, (counter - hips) * 0.56);
    rotate(chest, 0, 1, 0, (counter - hips) * 0.44);
    rotate(b.get("neck_01")!, 0, 1, 0, -counter * 0.69);
    // Pull the arm swing in for short strides. Let the two sides lag
    // by different amounts, particularly on a sharp change of heading.
    for (const sign of [-1, 1]) {
      const extra = s.arm - 0.39 * (1 - this.span);
      const swing = sign * extra * Math.cos(wave - 0.23 + sign * 0.061) * walk;
      rotate(
        b.get(sign > 0 ? "upperarm_l" : "upperarm_r")!,
        sz,
        0,
        -sx,
        swing + sign * lag * 0.32,
      );
    }
  }
}
