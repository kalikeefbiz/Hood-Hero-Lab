// The switches on Reggie's lowrider, without a car or a sound in it: what to hit and when, how close each hit was,
// and how high it puts the front end. cruise.ts draws it; systems/CruiseNight.ts says what it was worth.

export const BPM = 92, BEAT = 60 / BPM, BAR = 4 * BEAT;
export type Switch = "front" | "back" | "side";
export const SWITCHES: readonly Switch[] = ["front", "back", "side"];
/** Seconds either side of the beat. Wide enough for a phone and wireless headphones. */
export const CLEAN = 0.085, CLOSE = 0.17;
/** This many wrong ones without a right one in between, and the car comes down hard. Letting the beat go by only counts while she is up. */
const STRAIN = 3, UP = 0.35;
/** Ramirez's best on each of his turns, in inches. */
export const RAMIREZ = [34, 47] as const;

export interface Note { t: number; kind: Switch }
/** Whose car is up. Your turn starts from the ground again. */
export interface Turn { who: "you" | "ramirez"; from: number; to: number; inches?: number }
export interface Round { title: string; length: number; notes: Note[]; turns: Turn[] }

/** Bars as text, eight steps to a bar: f, b and s are the switches, a dot is nothing. */
function chart(bars: string[], from: number): Note[] {
  const kinds: Record<string, Switch> = { f: "front", b: "back", s: "side" };
  return bars.flatMap((bar, n) => [...bar].flatMap((c, i) => (kinds[c] ? [{ t: from + n * BAR + (i * BEAT) / 2, kind: kinds[c] }] : [])));
}
const FIRST = ["f...f...", "f...f...", "f...b...", "f...b...", "f.f.b...", "f.f.b...", "f.f.f.f.", "b.b.f.f."];
const SECOND = ["s...s...", "s.s.s...", "s.s.f...", "s.s.b...", "s.s.f.b.", "s.s.f.b.", "f.f.s.s.", "f.b.fff."];
const HOP = [["f.f.f.f.", "f.f.f.f.", "f.f.f.f.", "f.f.f.f."], ["f.f.f.f.", "f.f.f.f.", "f.f.b.f.", "f.f.fff."]];

function show(title: string, bars: string[]): Round {
  const to = BAR * (1 + bars.length);
  return { title, length: to + BEAT, notes: chart(bars, BAR), turns: [{ who: "you", from: BAR, to }] };
}
function hopOff(): Round {
  const turns: Turn[] = [], notes: Note[] = [];
  let t = BAR;
  HOP.forEach((bars, i) => {
    turns.push({ who: "ramirez", from: t, to: t + 2 * BAR, inches: RAMIREZ[i] });
    // A bar to breathe and find the beat before yours.
    t += 3 * BAR;
    notes.push(...chart(bars, t));
    turns.push({ who: "you", from: t, to: t + bars.length * BAR });
    t += bars.length * BAR;
    if (i === 0) t += BAR;
  });
  return { title: "The hop-off", length: t + BEAT, notes, turns };
}
export const SHOW: readonly Round[] = [show("Front and back", FIRST), show("Side to side", SECOND), hopOff()];

export const inchesOf = (power: number) => Math.round(10 + 46 * power);
export type Hit = "clean" | "close" | "stray" | "slam";

export class Hitter {
  /** 0 to 1: how much bounce the car has built up. */
  power = 0.1;
  clean = 0; close = 0; missed = 0; stray = 0; slams = 0;
  /** The highest the front end went, in inches. */
  best = 0;
  private strain = 0;
  private turn: Turn | undefined;
  private state: ("due" | "hit" | "gone")[];
  constructor(readonly round: Round) { this.state = round.notes.map(() => "due"); }

  due(i: number) { return this.state[i] === "due"; }
  /** A new turn starts from the ground. */
  private begin(t: number) {
    const turn = this.round.turns.find((x) => x.who === "you" && t >= x.from - CLOSE && t < x.to);
    if (turn && turn !== this.turn && turn.from > (this.turn?.from ?? -1)) { this.turn = turn; this.power = 0.1; this.strain = 0; }
  }
  /** Somebody threw a switch at `t`. */
  press(kind: Switch, t: number): Hit {
    this.begin(t);
    let found = -1, off = CLOSE;
    this.round.notes.forEach((n, i) => { const d = Math.abs(n.t - t); if (this.due(i) && n.kind === kind && d <= off) { found = i; off = d; } });
    if (found < 0) { this.stray++; this.power = Math.max(0.05, this.power - 0.06); return this.wrong() ? "slam" : "stray"; }
    this.state[found] = "hit";
    this.strain = Math.max(0, this.strain - 1);
    const good = off <= CLEAN;
    if (good) this.clean++; else this.close++;
    this.power = Math.min(1, this.power + (good ? 0.085 : 0.045));
    if (kind === "front") this.best = Math.max(this.best, inchesOf(this.power));
    return good ? "clean" : "close";
  }
  /** Time has moved on: whatever went by unhit is missed. */
  tick(t: number): { missed: number; slam: boolean } {
    this.begin(t);
    let missed = 0, slam = false;
    this.round.notes.forEach((n, i) => {
      if (!this.due(i) || t <= n.t + CLOSE) return;
      this.state[i] = "gone"; this.missed++; missed++;
      if (this.power > UP) slam = this.wrong() || slam;
      this.power = Math.max(0.05, this.power - 0.14);
    });
    return { missed, slam };
  }
  private wrong() {
    if (++this.strain < STRAIN) return false;
    this.strain = 0; this.power = 0.05; this.slams++;
    return true;
  }
  get score() {
    const n = this.round.notes.length;
    return Math.round(Math.max(0, Math.min(100, (100 * (this.clean + 0.65 * this.close - 0.35 * this.stray)) / n)));
  }
  get won() { return this.best > RAMIREZ[RAMIREZ.length - 1]; }
}
