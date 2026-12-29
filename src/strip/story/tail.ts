// Following somebody without being seen. Pure: a person walks a route, stops now and then to look behind them,
// and this keeps track of how sure they are that you are following and how close you are to losing them.
import type { Rect } from "../cityMap";
import { firstWallHit } from "../player/collision";
import { away, dist, turned, type Point } from "./route";

/** Closer than CLOSE they feel you there; past FAR they are getting away. Metres. */
export const CLOSE = 7, FAR = 32;
const PACE = 1.42, TURN = 5;
/** Slowing down is the warning; then they turn round. Seconds. */
export const WARNING = 2.2, LOOK = 2.3;
/** Seconds into the look before moving counts: time to let go of the stick. */
const REACT = 0.7;
/** Seconds in full view, moving, before they are sure. Standing still like you live there makes them wonder, never sure. */
const SURE = 1.2, STILL = 4.5, WONDERING = 0.5, CROWDING = 3.2, HEARD = 2.2, LETS_GO = 14, GONE = 8;
const SIGHT = 48, CONE = 1.15;

export interface Follower extends Point { speed: number; crouched?: boolean }
export type TailEvent = "warning" | "looking" | "called" | "spotted" | "lost" | "arrived";

const tall = (r: Rect) => r.top === undefined || r.top > 1.6;
const low = (r: Rect) => r.top !== undefined && r.top >= 0.75 && r.top <= 1.6;
/** Whether somebody standing at `from` can see a person at `to`: walls hide anyone, a parked car hides who is down behind it. */
export function inSight(from: Point, to: Point & { crouched?: boolean }, solids: readonly Rect[]) {
  if (firstWallHit(from.x, from.z, to.x, to.z, solids.filter(tall)) !== 1) return false;
  return !to.crouched || firstWallHit(from.x, from.z, to.x, to.z, solids.filter(low)) === 1;
}

export class Tail {
  x: number; z: number; heading: number; speed = 0;
  /** 0 to 1: how sure they are that you are following, and how far gone they are. */
  suspicion = 0; slipping = 0;
  /** You are in plain view of them this moment. */
  seen = false;
  doing: "walking" | "slowing" | "looking" | "arrived" | "over" = "walking";
  /** They have called you out once already. The next time they are sure, it is over. */
  called = false;
  private t = 0;
  private walked = 0;
  private next = 0;
  /** How far they have come, in metres. */
  get along() { return this.walked; }
  private way: Point[];
  constructor(route: readonly Point[], private looks: readonly number[], private solids: readonly Rect[]) {
    this.x = route[0].x; this.z = route[0].z;
    this.way = route.slice(1);
    this.heading = away(route[0], route[1]);
  }

  update(dt: number, you: Follower): TailEvent | null {
    if (this.doing === "arrived" || this.doing === "over" || dt <= 0) return null;
    const d = dist(this, you);
    this.t += dt;
    let event: TailEvent | null = null;
    if (this.doing === "walking") {
      this.speed = PACE;
      this.walk(PACE * dt);
      if (!this.way.length) { this.doing = "arrived"; this.speed = 0; this.seen = false; return "arrived"; }
      if (this.walked >= (this.looks[this.next] ?? Infinity)) { this.next++; this.t = 0; this.doing = "slowing"; event = "warning"; }
    } else if (this.doing === "slowing") {
      this.speed = this.t < WARNING * 0.4 ? 0.7 : 0;
      this.walk(this.speed * dt);
      if (this.t >= WARNING) { this.t = 0; this.doing = "looking"; event = "looking"; }
    } else {
      // Back the way they came, sweeping a little to each side.
      this.speed = 0;
      const back = this.way[0] ? away(this.way[0], this) : this.heading;
      this.heading = turned(this.heading, back + Math.sin(this.t * 2.6) * 0.45, dt * 7);
      if (this.t >= LOOK) { this.t = 0; this.doing = "walking"; }
    }
    const bearing = Math.atan2(Math.sin(away(this, you) - this.heading), Math.cos(away(this, you) - this.heading));
    this.seen = this.doing === "looking" && this.t > REACT && d < SIGHT && Math.abs(bearing) < CONE && inSight(this, you, this.solids);
    let sure = -1 / LETS_GO;
    if (this.seen && you.speed < 0.3 && d > CLOSE) sure = this.suspicion < WONDERING ? 1 / STILL : 0;
    else if (this.seen) sure = 1 / SURE;
    else if (d < CLOSE) sure = 1 / CROWDING;
    else if (you.speed > 2.4 && d < CLOSE * 2) sure = 1 / HEARD;
    this.suspicion = Math.min(1, Math.max(0, this.suspicion + sure * dt));
    this.slipping = Math.min(1, Math.max(0, this.slipping + (d > FAR ? 1 / GONE : -1 / 3) * dt));
    if (this.suspicion >= 1 && !this.called) {
      // Benefit of the doubt, once: they say something, and go back to walking.
      this.called = true; this.suspicion = WONDERING;
      if (this.doing !== "walking") { this.doing = "walking"; this.t = 0; }
      return "called";
    }
    if (this.suspicion >= 1) { this.doing = "over"; this.speed = 0; return "spotted"; }
    if (this.slipping >= 1) { this.doing = "over"; return "lost"; }
    return event;
  }

  private walk(step: number) {
    while (step > 0 && this.way.length) {
      const to = this.way[0], d = dist(this, to), go = Math.min(d, step);
      if (d > 1e-4) {
        this.heading = turned(this.heading, away(this, to), step * TURN);
        this.x += ((to.x - this.x) / d) * go; this.z += ((to.z - this.z) / d) * go;
      }
      this.walked += go; step -= go;
      if (d - go < 0.02) this.way.shift(); else break;
    }
  }
}
