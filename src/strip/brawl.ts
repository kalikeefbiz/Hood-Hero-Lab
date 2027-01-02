// Two people on the street going at it with nobody keeping score: who swings when, and what it does to the other one.
// Worked out from the clock alone, so both sides of it always agree.
import type { FistAct, Punch } from "../sim/streetTypes";

const BEAT = 1.15, SWING = 0.85;
const WAYS: readonly Punch[] = ["wild", "hook", "cross", "wild", "upper", "jab"];
const roll = (n: number, of: number) => { const x = Math.sin(n * 127.1 + of * 311.7) * 43758.5453; return x - Math.floor(x); };
function beat(n: number) {
  const by = roll(n, 1) < 0.5 ? 0 : 1, how = WAYS[Math.floor(roll(n, 2) * WAYS.length)]!, goes = roll(n, 3);
  return { by, how, side: (how === "jab" || how === "hook" ? 1 : -1) as 1 | -1, does: goes < 0.14 ? "shove" as const : "swing" as const, slipped: goes > 0.74 };
}
/** What `side` (0 or 1) is doing at `t` seconds, `far` metres from the other one. */
export function brawl(t: number, side: number, far: number): FistAct {
  const n = Math.floor(t / BEAT), at = Math.min(1, (t - n * BEAT) / SWING), b = beat(n), mine = b.by === side;
  // The last thing that landed on this one.
  let took: FistAct["took"];
  for (let i = n; i > n - 12 && !took; i--) {
    const x = beat(i);
    if (x.by !== side && !(x.slipped && x.does === "swing") && (i < n || at >= 0.5)) took = { n: i + 2, how: x.does === "shove" ? "shove" : x.how, side: x.side, hard: roll(i, 4) < 0.25 ? 1.6 : 1 };
  }
  const tired = Math.min(0.7, 0.25 + 0.3 * roll(side, 5));
  const on = { side: b.side, how: b.how, took: took ?? { n: 0, how: "jab" as const, side: 1 as const, hard: 0 }, tired, far };
  if (at >= 1) return { ...on, move: "guard", at: 0 };
  if (mine) return { ...on, move: b.does, at };
  if (b.does === "swing" && b.slipped) return at > 0.34 && at < 0.9 ? { ...on, move: "slip", at: (at - 0.34) / 0.56 } : { ...on, move: "guard", at: 0 };
  return at >= 0.5 ? { ...on, move: "hit", at: (at - 0.5) / 0.5 } : { ...on, move: "guard", at: 0 };
}
