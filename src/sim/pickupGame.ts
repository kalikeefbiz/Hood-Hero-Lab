// A ball and the people round it: a shootaround at one hoop, or a kickabout. It says where the ball is and where each
// player wants to be; streetCrowd.ts walks them there. Seeded, like everything in src/sim.
import type { SeededRng } from "./rng";
import type { StreetAct, StreetBall } from "./streetTypes";

export interface Player {
  id: string;
  x: number;
  z: number;
  heading: number;
  speed: number;
  act: StreetAct;
}
/** Where a player is going, how fast, and which way they look once there. */
export interface Move { x: number; z: number; speed: number; faceX: number; faceZ: number }

const RIM = 3.05, RELEASE = 2.15, RADIUS = 0.12, WINDUP = 0.5, G = 9.8;
export const DRIBBLE_SEC = 0.62;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class PickupGame {
  readonly ball: StreetBall;
  private phase: "held" | "windup" | "flight" | "loose" = "held";
  private holder: string | null = null;
  private to: string | null = null;
  private t = 0;
  private wait = 1;
  private from = { x: 0, y: 1, z: 0 };
  private goal = { x: 0, y: 0, z: 0 };
  private flight = 1;
  private made = false;
  private spots = new Map<string, { x: number; z: number; sec: number }>();
  private clock = 0;

  constructor(id: string, readonly kind: "ball" | "kick", private at: { x: number; z: number; dir: 1 | -1 }, private rng: SeededRng) {
    this.ball = { id, kind, x: at.x + at.dir * 3, y: RADIUS, z: at.z };
  }

  /** Somewhere to be: round the hoop, or round the circle. */
  private spot(i: number, n: number) {
    if (this.kind === "kick") {
      const a = ((i + this.rng.range(-0.18, 0.18)) / n) * Math.PI * 2, r = this.rng.range(3.4, 5);
      return { x: this.at.x + Math.sin(a) * r, z: this.at.z + Math.cos(a) * r, sec: this.rng.range(5, 12) };
    }
    const a = ((i + 0.5 + this.rng.range(-0.3, 0.3)) / n - 0.5) * 2.5, r = this.rng.range(2.4, 5.6);
    return { x: this.at.x + this.at.dir * Math.max(0.8, Math.cos(a) * r), z: this.at.z + clamp(Math.sin(a) * r, -5.5, 5.5), sec: this.rng.range(4, 9) };
  }

  /** `players`: whoever is on the court now. Fills in their acts, moves the ball and returns where each should go. */
  step(dt: number, players: readonly Player[], moves: Map<string, Move>): void {
    moves.clear();
    const n = players.length;
    if (!n) { this.holder = null; this.phase = "loose"; this.t = 9; this.ball.y = RADIUS; return; }
    this.clock += dt;
    this.t += dt;
    const { ball } = this;
    const by = (id: string | null) => players.find((p) => p.id === id);
    players.forEach((p, i) => {
      p.act.has = false; p.act.shot = undefined;
      let s = this.spots.get(p.id);
      if (!s) this.spots.set(p.id, (s = { x: p.x, z: p.z, sec: this.rng.range(1, 4) }));
      s.sec -= dt;
      if (s.sec <= 0) this.spots.set(p.id, (s = this.spot(i, n)));
      moves.set(p.id, { x: s.x, z: s.z, speed: 1.5, faceX: ball.x, faceZ: ball.z });
    });
    for (const id of this.spots.keys()) if (!by(id)) this.spots.delete(id);

    let holder = by(this.holder);
    if ((this.phase === "held" || this.phase === "windup") && !holder) this.drop();

    if (this.phase === "held" && holder) {
      const s = this.spots.get(holder.id)!, there = Math.hypot(s.x - holder.x, s.z - holder.z) < 0.35;
      holder.act.has = true;
      s.sec = Math.max(s.sec, 0.5);
      this.wait -= dt;
      this.carry(holder);
      if (this.kind === "ball") {
        moves.set(holder.id, { x: s.x, z: s.z, speed: 2.1, faceX: this.at.x, faceZ: this.at.z });
        if (this.wait <= 0 && (there || this.wait < -3)) {
          const mate = n > 1 && this.rng.next() < 0.3 ? this.other(players, holder.id) : null;
          this.to = mate;
          this.phase = "windup"; this.t = 0;
        }
      } else {
        const mate = this.to ? by(this.to) : undefined;
        if (!mate) this.to = this.other(players, holder.id);
        moves.set(holder.id, { x: holder.x, z: holder.z, speed: 0.8, faceX: mate?.x ?? this.at.x, faceZ: mate?.z ?? this.at.z });
        if (this.wait <= 0) { this.phase = "windup"; this.t = 0; }
      }
    } else if (this.phase === "windup" && holder) {
      holder.act.has = true;
      holder.act.shot = this.t;
      const mate = by(this.to), aim = mate ?? this.at;
      moves.set(holder.id, { x: holder.x, z: holder.z, speed: 0, faceX: aim.x, faceZ: aim.z });
      if (this.kind === "kick") this.carry(holder);
      else {
        // From the chest up over the head, or straight out from the chest for a pass.
        const k = clamp(this.t / WINDUP, 0, 1), up = mate ? 1.25 : 1.15 + (RELEASE - 1.15) * k * k * (3 - 2 * k);
        ball.x = holder.x + Math.sin(holder.heading) * (mate ? 0.3 + 0.2 * k : 0.28); ball.z = holder.z + Math.cos(holder.heading) * (mate ? 0.3 + 0.2 * k : 0.28); ball.y = up;
      }
      if (this.t >= (this.kind === "kick" ? 0.26 : WINDUP)) this.launch(holder, mate);
    } else if (this.phase === "flight") {
      const k = clamp(this.t / this.flight, 0, 1), { from, goal } = this;
      ball.x = from.x + (goal.x - from.x) * k;
      ball.z = from.z + (goal.z - from.z) * k;
      const T = this.flight, v = (goal.y - from.y) / T + (this.kind === "kick" ? 0 : 0.5 * G * T);
      ball.y = this.kind === "kick" ? RADIUS : from.y + v * this.t - 0.5 * G * this.t * this.t;
      const shooter = by(this.holder);
      if (shooter && this.t < 0.45) shooter.act.shot = WINDUP + this.t;
      const mate = by(this.to);
      if (mate) moves.set(mate.id, { x: goal.x, z: goal.z, speed: 1.8, faceX: from.x, faceZ: from.z });
      if (this.t >= this.flight) {
        if (mate && Math.hypot(mate.x - ball.x, mate.z - ball.z) < 1.3) this.take(mate.id, players);
        else {
          // Through the net and down, or off the rim and out.
          const a = this.rng.range(-1.2, 1.2), far = this.to ? 0.8 : this.made ? this.rng.range(0.4, 1.2) : this.rng.range(1.8, 3.6);
          this.from = { x: ball.x, y: ball.y, z: ball.z };
          this.goal = { x: ball.x + (this.kind === "kick" ? Math.sin(a) * 0.8 : this.at.dir * Math.cos(a) * far), y: RADIUS, z: ball.z + Math.sin(a) * far };
          this.phase = "loose"; this.t = 0; this.to = null;
        }
      }
    }
    if (this.phase === "loose") {
      const fall = Math.sqrt((2 * Math.max(0, this.from.y - RADIUS)) / G), k = clamp(this.t / (fall + 1.1), 0, 1), e = 1 - (1 - k) * (1 - k);
      ball.x = this.from.x + (this.goal.x - this.from.x) * e;
      ball.z = this.from.z + (this.goal.z - this.from.z) * e;
      // A drop, then lower and lower bounces.
      let t = this.t - fall, high = Math.max(0, this.from.y - RADIUS) * 0.5;
      if (t < 0) ball.y = this.from.y - 0.5 * G * this.t * this.t;
      else {
        ball.y = RADIUS;
        for (let i = 0; i < 5 && high > 0.03; i++) {
          const v = Math.sqrt(2 * G * high), T = (2 * v) / G;
          if (t < T) { ball.y = RADIUS + v * t - 0.5 * G * t * t; break; }
          t -= T; high *= 0.42;
        }
      }
      let near: Player | null = null, d = Infinity;
      for (const p of players) { const e2 = Math.hypot(p.x - ball.x, p.z - ball.z); if (e2 < d) { d = e2; near = p; } }
      if (near) {
        moves.set(near.id, { x: this.goal.x, z: this.goal.z, speed: this.kind === "kick" ? 2 : 2.6, faceX: ball.x, faceZ: ball.z });
        if (d < 0.6 && ball.y < 1.6 && this.t > 0.3) this.take(near.id, players);
      }
    }
    holder = by(this.holder);
    ball.y = Math.max(RADIUS, ball.y);
  }

  /** The ball beside whoever has it: on the bounce, or at their feet. */
  private carry(p: Player) {
    const f = this.kind === "kick" ? 0.42 : 0.3, side = this.kind === "kick" ? 0.08 : 0.3, s = Math.sin(p.heading), c = Math.cos(p.heading);
    this.ball.x = p.x + s * f - c * side;
    this.ball.z = p.z + c * f + s * side;
    // The hand meets it at the top (streetPose.ts reads the same beat off the ball's height).
    const k = (this.clock / DRIBBLE_SEC) % 1, down = 1 - Math.abs(2 * k - 1);
    this.ball.y = this.kind === "kick" ? RADIUS : RADIUS + 0.72 * (1 - down * down);
  }
  private other(players: readonly Player[], id: string) {
    const rest = players.filter((p) => p.id !== id);
    return rest.length ? this.rng.pick(rest).id : null;
  }
  private take(id: string, players: readonly Player[]) {
    this.holder = id; this.phase = "held"; this.t = 0;
    this.to = this.kind === "kick" ? this.other(players, id) : null;
    this.wait = this.kind === "kick" ? this.rng.range(0.7, 1.9) : this.rng.range(1, 3);
    this.spots.set(id, { ...this.spot(this.rng.int(0, players.length - 1), players.length), sec: 9 });
  }
  private launch(p: Player, mate: Player | undefined) {
    this.from = { x: this.ball.x, y: this.ball.y, z: this.ball.z };
    this.made = false;
    if (mate) {
      const d = Math.hypot(mate.x - p.x, mate.z - p.z) || 1, stop = this.kind === "kick" ? 0.45 : 0.35;
      this.goal = { x: mate.x + ((p.x - mate.x) / d) * stop, y: this.kind === "kick" ? RADIUS : 1.2, z: mate.z + ((p.z - mate.z) / d) * stop };
      this.flight = this.kind === "kick" ? d / 6.5 : 0.25 + d / 11;
    } else {
      this.made = this.rng.next() < 0.45;
      const off = this.made ? 0 : this.rng.range(0.16, 0.26) * (this.rng.next() < 0.5 ? -1 : 1);
      this.goal = { x: this.at.x + off * 0.5, y: RIM + 0.05, z: this.at.z + off };
      this.flight = 0.85 + 0.07 * Math.hypot(this.at.x - p.x, this.at.z - p.z);
    }
    this.phase = "flight"; this.t = 0;
  }
  private drop() {
    this.from = { x: this.ball.x, y: this.ball.y, z: this.ball.z };
    this.goal = { x: this.ball.x, y: RADIUS, z: this.ball.z };
    this.phase = "loose"; this.t = 0; this.to = null; this.holder = null;
  }
}
