import { Body } from "./body";
import {
  clamp,
  damp,
  distance,
  toward,
  visible,
  waypoint,
  walk,
  wrap,
  type Point,
} from "./space";
import type { Rival } from "./block";
export type Stage =
  "routine" | "watch" | "warn" | "commit" | "fight" | "retreat" | "down";
export const routes: number[][][] = [
  [
    [-14.4, 46.2],
    [-11.8, 46.85],
    [-17.9, 46.65],
    [-14.8, 46.1],
  ],
  [
    [0.5, 46.3],
    [4.6, 47],
    [5.4, 59],
    [-5.6, 59],
    [5, 59],
    [4.8, 46.9],
  ],
  [
    [-21, 46.7],
    [4.7, 46.7],
    [4.7, 58.7],
    [-27, 58.7],
    [-27, 46.6],
  ],
  [
    [-10, 59],
    [-39, 59],
    [-39, 46.2],
    [-11, 46.3],
    [-10, 59],
  ],
  [
    [-26, 58.4],
    [-6, 58.4],
    [4, 58.4],
    [-6, 58.4],
  ],
  [
    [-3.8, 46.1],
    [-18, 46.1],
    [-26, 46.6],
    [-26, 59],
    [4.8, 59],
    [4.8, 46.2],
  ],
];
export class Resident {
  stage: Stage = "routine";
  wait = 0;
  timer = 0;
  pressure = 0;
  cooldown = 0;
  fireIn = 0;
  reaction = 0;
  index = 1;
  stepGoal?: Point;
  turn = 0;
  private nextPath = 0;
  private path?: Point;
  private lastGoal?: Point;
  private seed = 0;
  witnessed = false;
  approaches = 0;
  get patience() {
    return 0.86 + this.seed * 0.31;
  }
  seek(goal: Point, people: Body[], dt: number) {
    const b = this.body;
    this.nextPath -= dt;
    if (
      !this.path ||
      this.nextPath <= 0 ||
      !this.lastGoal ||
      distance(goal, this.lastGoal) > 0.6 ||
      distance(this.path, b) < 0.29
    ) {
      this.path = waypoint(b, goal);
      this.lastGoal = { x: goal.x, z: goal.z };
      this.nextPath = 0.27;
    }
    const target = this.path;
    const direction = toward(b, target),
      dx = Math.sin(direction),
      dz = Math.cos(direction);
    let deflect = 0;
    for (const other of people) {
      if (other === b) continue;
      const x = other.x - b.x,
        z = other.z - b.z,
        forward = dx * x + dz * z,
        side = dz * x - dx * z;
      if (forward > 0 && forward < 1.5 && Math.abs(side) < 0.78) {
        deflect +=
          (side > 0.08 ? -1 : 1) *
          (1 - Math.abs(side) / 0.8) *
          clamp((1.6 - forward) * 1.8);
      }
    }
    return direction + clamp(deflect, -1.15, 1.15);
  }
  warned = false;
  readonly rival?: Rival;
  get name() {
    return this.rival === "lil-deuce" ? "Lil Deuce" : "Mookie";
  }
  get deuce() {
    return this.rival === "lil-deuce";
  }
  constructor(
    public body: Body,
    public route: number[][],
  ) {
    if (!body.bystander) this.rival = body.id as Rival;
    this.reset();
  }
  reset() {
    const [x, z] = this.route[0];
    this.body.place(
      x,
      z,
      this.rival
        ? this.deuce
          ? -0.73
          : Math.PI
        : (Math.sign(this.route[1][0] - x) * Math.PI) / 2,
    );
    this.stage = "routine";
    this.timer =
      this.pressure =
      this.cooldown =
      this.reaction =
      this.approaches =
        0;
    this.seed = Math.random();
    this.path = this.lastGoal = undefined;
    this.witnessed = false;
    this.index = 1;
    this.stepGoal = undefined;
    this.warned = false;
    this.wait = this.rival ? 1.4 + Math.random() * 3 : 0;
    this.turn = Math.random() < 0.5 ? -1 : 1;
    if (this.rival)
      this.body.gesture(this.deuce ? "IdleLookAround" : "IdlePhone");
  }
  set(stage: Stage) {
    this.stage = stage;
    this.path = undefined;
    if (stage === "warn") this.approaches++;
    this.timer = 0;
    this.stepGoal = undefined;
  }
  routine(dt: number) {
    const b = this.body;
    if (this.wait > 0) {
      this.wait -= dt;
      return b;
    }
    const [x, z] = this.route[this.index];
    if (distance(b, { x, z }) < 0.35) {
      this.index = (this.index + 1) % this.route.length;
      if (this.rival || Math.random() < 0.25) {
        this.wait = 2 + Math.random() * 5;
        this.body.gesture(
          Math.random() < 0.5 ? "IdleLookAround" : "IdlePockets",
        );
      }
      return b;
    }
    return { x, z };
  }
  // Commit to a destination for several steps, including across changes of gaze.
  shift(p: Body, dt: number) {
    const b = this.body;
    this.wait -= dt;
    if (this.wait <= 0 || !this.stepGoal || distance(b, this.stepGoal) < 0.3) {
      this.wait = 0.9 + Math.random() * 1.4;
      const angle = toward(b, p),
        forward = clamp(distance(b, p) - (this.deuce ? 5 : 10), -3, 3);
      if (Math.random() < 0.43) this.turn *= -1;
      const side = this.turn * (1.8 + Math.random() * 2.7);
      this.stepGoal = {
        x: clamp(
          b.x + Math.sin(angle) * forward + Math.cos(angle) * side,
          -39,
          15,
        ),
        z: clamp(
          b.z + Math.cos(angle) * forward - Math.sin(angle) * side,
          46,
          60,
        ),
      };
      if (!visible(b, this.stepGoal)) {
        this.turn *= -1;
        this.stepGoal = {
          x: clamp(b.x - Math.cos(angle) * side, -39, 15),
          z: clamp(b.z + Math.sin(angle) * side, 46, 60),
        };
      }
    }
    return this.stepGoal;
  }
  flee(from: Body) {
    const b = this.body;
    if (!this.stepGoal || distance(this.stepGoal, b) < 0.4) {
      const side = b.z < 52 ? 46.4 : 59;
      this.stepGoal = { x: b.x < from.x ? -40 : 16, z: side };
    }
    return this.stepGoal;
  }
}
export function travel(
  b: Body,
  dt: number,
  angle: number,
  speed: number,
  people: Body[],
  face?: number,
) {
  if (b.down) {
    b.speed = 0;
    return b.yaw;
  }
  const delta = wrap(angle - b.yaw);
  const heading = face ?? (speed > 0.03 ? angle : b.yaw);
  // Weight over the supporting foot before a reversal.
  const advance =
    face === undefined ? b.yaw + clamp(delta, -dt * 8, dt * 8) : angle;
  const desired =
    speed *
    (face === undefined ? clamp(1.5 - Math.abs(delta) * 0.5, 0.1, 1) : 1);
  const v = damp(b.speed, desired, desired > b.speed ? 6 : 10, dt);
  const pos = walk(
    b,
    Math.sin(advance) * v * dt,
    Math.cos(advance) * v * dt,
    people,
  );
  b.speed = Math.min(v, distance(b, pos) / dt);
  b.x = pos.x;
  b.z = pos.z;
  b.awareness?.sample(b, people, dt);
  return heading;
}
