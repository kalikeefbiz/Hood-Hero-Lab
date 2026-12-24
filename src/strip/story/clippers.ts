// Lining somebody up: how far the blade has gone at each step along the line. Pure, in the picture's pixels.
import type { Pt } from "./chairHeads";

/** Half the blade's width, and how far off the line it still counts as this line's. */
export const BLADE = 33;
const STEP = 6, REACH = 78;
/** A steady hand near the line is helped onto it. */
const HELP = 11, PULL = 0.7;
/** Faster than STEADY (pixels a second) the blade starts to bite past where you hold it, up to BITE. */
export const STEADY = 340;
const BITE = 30, WILD = 900;
/** What nobody would notice, short of the line and past it. */
const SHORT = 6, PAST = 6;

export interface Spot { x: number; y: number; /** Towards the hair. */ nx: number; ny: number; /** How far the blade has gone past the line here; below zero, not there yet. */ depth: number }
export interface Edge { x: number; y: number; nx: number; ny: number }

export class Lineup {
  readonly spots: Spot[] = [];
  constructor(lines: readonly { points: readonly Pt[]; side: 1 | -1 }[], private grown: number) {
    for (const { points, side } of lines) {
      const raw: Spot[] = [];
      let left = 0;
      for (let i = 1; i < points.length; i++) {
        const [ax, ay] = points[i - 1], [bx, by] = points[i], len = Math.hypot(bx - ax, by - ay);
        for (; left <= len; left += STEP) raw.push({ x: ax + ((bx - ax) * left) / len, y: ay + ((by - ay) * left) / len, nx: ((by - ay) / len) * side, ny: (-(bx - ax) / len) * side, depth: -grown });
        left -= len;
      }
      // Ease the way it faces round the corners, so the clippers turn instead of flipping.
      this.spots.push(...raw.map((s, i) => {
        let nx = 0, ny = 0;
        for (const o of raw.slice(Math.max(0, i - 6), i + 7)) { nx += o.nx; ny += o.ny; }
        const n = Math.hypot(nx, ny) || 1;
        return { ...s, nx: nx / n, ny: ny / n };
      }));
    }
  }
  private near(x: number, y: number) {
    let best = this.spots[0], d = Infinity;
    for (const s of this.spots) { const far = Math.hypot(s.x - x, s.y - y); if (far < d) { d = far; best = s; } }
    return { spot: best, d };
  }
  /** Where the blade's edge is for a hand held here and moving this fast. */
  edge(x: number, y: number, speed: number): Edge {
    const { spot: s, d } = this.near(x, y);
    let past = (x - s.x) * s.nx + (y - s.y) * s.ny;
    const ax = x - past * s.nx, ay = y - past * s.ny;
    if (d < 60 && Math.abs(past) < HELP && speed < STEADY) past *= 1 - PULL;
    past += Math.min(1, Math.max(0, speed - STEADY) / WILD) * BITE;
    return { x: ax + past * s.nx, y: ay + past * s.ny, nx: s.nx, ny: s.ny };
  }
  /** Cut with the edge here. Returns how much further it went anywhere, to know there is hair falling. */
  cut(e: Edge): number {
    let fell = 0;
    for (const s of this.spots) {
      const dx = e.x - s.x, dy = e.y - s.y, along = dx * -s.ny + dy * s.nx, past = Math.min(REACH, dx * s.nx + dy * s.ny);
      if (Math.abs(along) > BLADE || past < -this.grown || s.nx * e.nx + s.ny * e.ny < 0.5 || Math.hypot(dx, dy) > REACH + BLADE) continue;
      if (past > s.depth) { fell += past - s.depth; s.depth = past; }
    }
    return fell;
  }
  /** How much of the line has been cut to, 0 to 1. */
  get done() { return this.spots.filter((s) => s.depth > -SHORT * 1.6).length / this.spots.length; }
  /** The furthest anywhere has been pushed back. */
  get worst() { return Math.max(0, ...this.spots.map((s) => s.depth)); }
  /** 0 to 100. One deep notch shows as much as a line that wanders all the way. */
  get score() {
    const off = this.spots.reduce((sum, s) => sum + Math.min(1, Math.max(0, -s.depth - SHORT) / 30 + Math.max(0, s.depth - PAST) / 22), 0) / this.spots.length;
    return Math.max(0, Math.round(100 * (1 - off) - 48 * Math.min(1, Math.max(0, this.worst - PAST - 2) / 30)));
  }
}
