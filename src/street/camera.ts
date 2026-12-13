import * as T from "three";
import { firstWallHit } from "../strip/player/collision";
import {
  clamp,
  damp,
  distance,
  ground,
  toward,
  walls,
  wrap,
  type Point,
} from "./space";
import type { Body } from "./body";

export class Follow {
  yaw = Math.PI;
  pitch = 0.13;
  zoom = 0;
  kick = 0;
  shock = 0;
  private height = 0;
  private swing = 0;
  private arm = 4;
  private manual = 0;
  constructor(public cam: T.PerspectiveCamera) {}
  drag(x: number, y: number) {
    this.yaw -= x * (3.1 - 1.87 * this.zoom);
    this.pitch = clamp(this.pitch - y * 1.4, -0.35, 0.74);
    this.manual = 0.75;
  }
  track() {
    this.manual = 0;
  }
  center(p: Point, q: Point) {
    this.yaw = toward(p, q);
    this.pitch = 0.12;
    this.manual = 0;
  }
  update(dt: number, p: Body, target?: Body) {
    this.manual -= dt;
    const finish =
      target?.down && this.manual <= 0 ? clamp((1.47 - target.down) / 0.61) : 0;
    this.zoom = damp(
      this.zoom,
      p.focus && !p.sprinting ? 1 : 0.85 * finish,
      finish ? 5.2 : 9,
      dt,
    );
    this.kick = damp(this.kick, 0, 12, dt);
    this.shock = damp(this.shock, 0, 4, dt);
    const c = this.cam,
      f = this.zoom,
      a = clamp((1.4 - c.aspect) / 0.91);
    const len = 3.68 + 0.66 * a - f * (1.67 + 0.17 * a);
    const shoulder = 0.24 + (0.24 - 0.175 * a) * f + 0.14 * finish;
    if (
      target &&
      !p.sprinting &&
      this.manual <= 0 &&
      (p.focus || finish > 0 || p.speed < 0.2)
    ) {
      const d = distance(p, target);
      const angle =
        toward(p, target) +
        Math.asin(clamp(shoulder / d, 0, 0.74)) +
        (1 - f) * 0.105;
      this.yaw +=
        wrap(angle - this.yaw) * (1 - Math.exp(-dt * (p.focus ? 11 : 4)));
      this.pitch = damp(
        this.pitch,
        finish > 0
          ? Math.atan2(
              0.63 + clamp(target.down) * 0.91 + ground(p) - ground(target),
              d + len,
            )
          : p.focus
            ? Math.atan2(0.56 + ground(p) - ground(target), d + len)
            : 0.14,
        8,
        dt,
      );
    } else if ((!p.focus || p.sprinting) && this.manual <= 0)
      this.pitch = damp(this.pitch, 0.165, 1.2, dt);
    const dx = Math.sin(this.yaw),
      dz = Math.cos(this.yaw);
    const bx = -len * dx - dz * shoulder,
      bz = -len * dz + dx * shoulder;
    const wall = firstWallHit(p.x, p.z, p.x + bx, p.z + bz, walls);
    const reach = Math.max(0.21, wall < 1 ? wall - 0.11 : 1);
    this.arm = Math.min(reach, damp(this.arm, reach, 6, dt));
    const step = p.phase * 2 * Math.PI;
    this.swing = damp(this.swing, Math.min(1, p.speed * 0.3), 9, dt);
    this.height = damp(this.height, ground(p), 15, dt);
    const bounce = Math.sin(2 * step) * 0.026 * this.swing;
    const rise = clamp(this.pitch - 0.12, -0.6, 0.6) * len * this.arm;
    const level =
      this.height + 2.03 - 0.35 * f + rise + bounce - 0.34 * clamp(p.down);
    c.position.set(
      p.x + bx * this.arm,
      Math.max(0.72, level),
      p.z + bz * this.arm,
    );
    const pitch = this.pitch - this.kick * 0.052 + clamp(p.down) * 0.22;
    c.rotation.set(
      -pitch,
      this.yaw + Math.PI,
      -0.008 * this.swing * Math.sin(step) +
        this.kick * 0.014 +
        this.shock * 0.025,
      "YXZ",
    );
    c.fov = 53 + 9 * a - 10 * f + this.swing * 3;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    p.model.visible = this.arm * len > 0.62;
  }
  screen(q: Point, height: number) {
    const v = new T.Vector3(q.x, ground(q) + height, q.z).project(this.cam);
    return { x: v.x, y: v.y, front: v.z < 1 && v.z > 0 };
  }
}
