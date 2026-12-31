// A fistfight between the player and one person on the street. Hands, not guns: nobody dies and nobody goes to the
// hospital. It is over when somebody has had enough, runs, or gets pulled off. The city shows it (story/street.ts)
// and says where everybody stands; what lands, what it does and who quits is decided here.
//
// Every number is a first guess to be tuned by playing it.
import type { FistMove } from "../sim/streetTypes";

export type FightMove = "swing" | "slip" | "shove";
export type FightEnd = "won" | "lost" | "ran" | "broken-up";
/** What just happened, for the city to show and sound. `by` is who did it. */
export interface FightBeat { what: "land" | "clean" | "block" | "miss" | "slipped" | "shoved" | "tell" | "tired"; by: "you" | "them" }

interface Fighter {
  /** 0 fresh to 100 had enough. */
  hurt: number;
  /** 100 fresh to 0 can't lift their arms. */
  wind: number;
  move: FistMove;
  /** Seconds into the move. */
  t: number;
  /** The punch of this move has been thrown already. */
  thrown: boolean;
  /** Off balance: seconds left in which the other one's punch lands clean. */
  open: number;
  side: 1 | -1;
}
export interface Fight {
  you: Fighter; them: Fighter;
  time: number;
  /** How much this one takes before they quit, 60 to 100, and how hard they hit. */
  heart: number; heavy: number;
  /** Seconds until they come at you again. */
  next: number;
  /** Punches the player has thrown in a row: they cover up more with each, until something changes it. */
  wild: number;
  end: FightEnd | null;
}

/** Seconds: how long each move lasts and when it lands. Theirs is slower to start, so it can be seen coming. */
export const TIMING = {
  you: { swing: { lands: 0.2, lasts: 0.44 }, shove: { lands: 0.2, lasts: 0.55 } },
  them: { swing: { lands: 0.62, lasts: 0.95 } },
  slip: 0.55, hit: 0.34,
};
export const REACH = 1.35, RAN = 7, PULLED_OFF = 45;
const COST = { swing: 13, slip: 7, shove: 18 }, REST = 17, OPEN = 0.95;
const CLEAN = 2.3, TIRED = 0.45;

const fresh = (): Fighter => ({ hurt: 0, wind: 100, move: "guard", t: 0, thrown: false, open: 0, side: -1 });
export const newFight = (heart: number, heavy: number): Fight => ({ you: fresh(), them: fresh(), time: 0, heart, heavy, next: 1.1, wild: 0, end: null });

function go(f: Fighter, move: FistMove) {
  f.move = move; f.t = 0; f.thrown = false;
  if (move === "swing") f.side = f.side === 1 ? -1 : 1;
}
/** Whether the player's hands are free for something new. */
export const ready = (f: Fight) => !f.end && f.you.move === "guard";

/** The player's button. False when their hands are busy or they are too tired. */
export function throwMove(f: Fight, move: FightMove): boolean {
  if (!ready(f) || f.you.wind < COST[move] * 0.5) return false;
  f.you.wind = Math.max(0, f.you.wind - COST[move]);
  f.wild = move === "swing" ? f.wild + 1 : 0;
  go(f.you, move);
  return true;
}
/** How far through a move somebody is, 0 to 1, with 0.5 where it lands. */
export function progress(f: Fight, who: "you" | "them") {
  const m = f[who], spec = m.move === "swing" ? TIMING[who].swing : m.move === "shove" ? TIMING.you.shove : null;
  if (!spec) return Math.min(1, m.t / (m.move === "slip" ? TIMING.slip : m.move === "hit" ? TIMING.hit : 1));
  return m.t < spec.lands ? (0.5 * m.t) / spec.lands : Math.min(1, 0.5 + (0.5 * (m.t - spec.lands)) / (spec.lasts - spec.lands));
}

/** `gap`: metres between them. `roll`: 0 to 1, from whoever keeps the dice. */
export function stepFight(f: Fight, dt: number, gap: number, roll: () => number): FightBeat[] {
  const beats: FightBeat[] = [];
  if (f.end) return beats;
  const { you, them } = f;
  f.time += dt;
  for (const m of [you, them]) { m.t += dt; m.open = Math.max(0, m.open - dt); m.wind = Math.min(100, m.wind + REST * dt); }

  if (you.move === "swing" && !you.thrown && you.t >= TIMING.you.swing.lands) {
    you.thrown = true;
    const weak = you.wind <= 1 ? TIRED : 1;
    if (gap > REACH) beats.push({ what: "miss", by: "you" });
    else if (them.open <= 0 && them.move === "guard" && roll() < Math.min(0.65, 0.1 + 0.1 * f.wild)) { them.hurt += 1; beats.push({ what: "block", by: "you" }); }
    else {
      const clean = them.open > 0;
      them.hurt += (3.6 + 2 * roll()) * weak * (clean ? CLEAN : 1);
      // A punch already on its way keeps coming unless it was a clean one that caught them.
      if (clean || them.move === "guard") go(them, "hit");
      beats.push({ what: clean ? "clean" : weak < 1 ? "tired" : "land", by: "you" });
    }
  }
  if (you.move === "shove" && !you.thrown && you.t >= TIMING.you.shove.lands) {
    you.thrown = true;
    if (gap > REACH + 0.15) beats.push({ what: "miss", by: "you" });
    else { them.hurt += 3; them.open = OPEN * 0.8; go(them, "hit"); f.next = Math.max(f.next, 0.9); beats.push({ what: "shoved", by: "you" }); }
  }
  if (them.move === "swing" && !them.thrown && them.t >= TIMING.them.swing.lands) {
    them.thrown = true;
    if (you.move === "slip" && you.t <= TIMING.slip) { them.open = OPEN; beats.push({ what: "slipped", by: "you" }); }
    else if (gap > REACH + 0.1) { them.open = OPEN * 0.6; beats.push({ what: "miss", by: "them" }); }
    else { you.hurt += (9 + 5 * roll()) * f.heavy * (you.move === "swing" ? 1.35 : 1); go(you, "hit"); f.wild = 0; beats.push({ what: "land", by: "them" }); }
  }

  const over = (m: Fighter, who: "you" | "them") => m.t >= (m.move === "swing" ? TIMING[who].swing.lasts : m.move === "shove" ? TIMING.you.shove.lasts : m.move === "slip" ? TIMING.slip : TIMING.hit);
  if (you.move !== "guard" && over(you, "you")) go(you, "guard");
  if (them.move !== "guard" && over(them, "them")) go(them, "guard");

  f.next -= dt;
  if (f.next <= 0 && (them.move === "guard" || them.move === "hit") && them.open <= 0 && gap <= REACH) {
    go(them, "swing");
    beats.push({ what: "tell", by: "them" });
    f.next = 1.2 + roll() * 0.8 + (them.hurt / 100) * 0.5;
  }

  if (them.hurt >= f.heart) { f.end = "won"; go(them, "done"); go(you, "guard"); }
  else if (you.hurt >= 100) { f.end = "lost"; go(you, "done"); go(them, "guard"); }
  else if (gap > RAN) f.end = "ran";
  else if (f.time > PULLED_OFF) f.end = "broken-up";
  return beats;
}
