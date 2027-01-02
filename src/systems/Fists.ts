// A fistfight between the player and one person on the street. Hands, not guns: nobody dies and nobody goes to the
// hospital. It is over when somebody has had enough, runs, or gets pulled off. The city shows it (story/street.ts)
// and says where everybody stands; what lands, what it does and who quits is decided here.
//
// Every number is a first guess to be tuned by playing it.
import type { FistAct, FistMove, Punch } from "../sim/streetTypes";

export type FightMove = "swing" | "slip" | "shove";
/** tired-out: neither could finish it and both have nothing left. */
/** bolted: they never fought back, they took off. */
export type FightEnd = "won" | "lost" | "ran" | "broken-up" | "tired-out" | "bolted";
/** What just happened, for the city to show and sound. `by` is who did it. */
export interface FightBeat { what: "land" | "clean" | "block" | "miss" | "slipped" | "shoved" | "tell" | "tired"; by: Side }
/** "friend": whoever jumped in on their side. "ally": one of the player's. */
export type Side = "you" | "them" | "friend" | "ally";

interface Fighter {
  /** 0 fresh to 100 had enough. */
  hurt: number;
  /** 100 fresh to 0 can't lift their arms. */
  wind: number;
  /** 100 to 0 over the whole fight, and it doesn't come back. */
  gas: number;
  move: FistMove;
  /** Seconds into the move. */
  t: number;
  /** The punch of this move has been thrown already. */
  thrown: boolean;
  /** Off balance: seconds left in which the other one's punch lands clean. */
  open: number;
  /** 1 the lead hand, -1 the other. */
  side: 1 | -1;
  how: Punch;
  /** Punches in this flurry, and the last thing that landed on them. Only for the eye: they change nothing here. */
  run: number;
  took: NonNullable<FistAct["took"]>;
}
export interface Fight {
  you: Fighter; them: Fighter; friend: Fighter | null;
  /** The player's own people in it with them. */
  allies: Fighter[]; allyNext: number;
  time: number;
  /** How much this one takes before they quit, 60 to 100, and how hard they hit. */
  heart: number; heavy: number;
  /** The player's own skill: how much their punches do, and how much of everybody else's gets through. 1 is nobody special. */
  hits: number; takes: number;
  /** Seconds until they come at you again. */
  next: number; friendNext: number;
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
export const REACH = 1.35, RAN = 7, TOO_LONG = 45;
const COST = { swing: 13, slip: 7, shove: 18 }, REST = 17, OPEN = 0.95;
/** What each thing takes out of the tank, theirs per swing. */
const GAS = { swing: 2.6, slip: 1, shove: 4 }, THEIR_GAS = 5.5;
/** A friend hits lighter and less often than whoever you are fighting. */
const FRIEND = 0.6;
const CLEAN = 2.3, TIRED = 0.45;

const fresh = (): Fighter => ({ hurt: 0, wind: 100, gas: 100, move: "guard", t: 0, thrown: false, open: 0, side: -1, how: "jab", run: -1, took: { n: 0, how: "jab", side: 1, hard: 0 } });
export const newFight = (heart: number, heavy: number, hits = 1, takes = 1): Fight => ({ hits, takes, you: fresh(), them: fresh(), friend: null, allies: [], allyNext: 0.5, time: 0, heart, heavy, next: 1.1, friendNext: 0, wild: 0, end: null });
/** The player swings first on somebody whose hands are down: that one lands clean. */
export function swingFirst(f: Fight) { f.them.open = 0.6; throwMove(f, "swing"); }
/** Both of them still feel the last one: how hurt each was, and how many seconds ago. Two and a half minutes and it is gone. */
export function carryOver(f: Fight, you: number, them: number, ago: number) {
  const left = Math.max(0, 0.75 - ago / 200);
  f.you.hurt = Math.min(70, you * left);
  f.them.hurt = Math.min(f.heart * 0.7, them * left);
}
/** Two on one. */
export function jumpIn(f: Fight) { if (!f.end && !f.friend) { f.friend = fresh(); f.friendNext = 1; } }

/** One of the player's own gets in it. Two at most. */
export function joinIn(f: Fight) { if (!f.end && f.allies.length < 2) f.allies.push(fresh()); }

function go(f: Fighter, move: FistMove, ways = THEIRS) {
  if (move === "swing") {
    f.run = ways === YOURS && f.move === "guard" && f.t > 0.8 ? 0 : f.run + 1;
    f.how = ways[f.run % ways.length]!;
    f.side = f.how === "jab" || f.how === "hook" ? 1 : -1;
  }
  f.move = move; f.t = 0; f.thrown = false;
}
/** Lands on somebody, for the eye. */
function land(on: Fighter, by: Fighter, hard: number, how: Punch | "shove" = by.how) { on.took = { n: on.took.n + 1, how, side: by.side, hard }; }
/** One after another is a combination. Everybody else on the street throws wider, and not in the same order every time. */
const YOURS: readonly Punch[] = ["jab", "cross", "hook", "upper"], THEIRS: readonly Punch[] = ["wild", "hook", "cross", "wild", "upper", "hook"];
/** Everything a body needs to show somebody in it. */
export function fistOf(m: Fighter, who: Side, far: number): FistAct {
  return { move: m.move, at: progressOf(m, who), side: m.side, how: m.how, took: m.took, tired: Math.min(1, Math.max(0, 1 - m.gas / 55, 0.8 - m.wind / 45)), far };
}
/** Whether the player's hands are free for something new. */
export const ready = (f: Fight) => !f.end && f.you.move === "guard";

/** The player's button. False when their hands are busy or they are too tired. */
export function throwMove(f: Fight, move: FightMove): boolean {
  if (!ready(f) || f.you.wind < COST[move] * 0.5) return false;
  f.you.wind = Math.max(0, f.you.wind - COST[move]);
  f.you.gas = Math.max(0, f.you.gas - GAS[move]);
  f.wild = move === "swing" ? f.wild + 1 : 0;
  go(f.you, move, YOURS);
  return true;
}
/** How far through a move somebody is, 0 to 1, with 0.5 where it lands. */
export function progress(f: Fight, who: Exclude<Side, "ally">) {
  const m = f[who];
  return m ? progressOf(m, who) : 0;
}
export function progressOf(m: Fight["you"], who: Side) {
  const spec = m.move === "swing" ? TIMING[who === "you" ? "you" : "them"].swing : m.move === "shove" ? TIMING.you.shove : null;
  if (!spec) return Math.min(1, m.t / (m.move === "slip" ? TIMING.slip : m.move === "hit" ? TIMING.hit : 1));
  return m.t < spec.lands ? (0.5 * m.t) / spec.lands : Math.min(1, 0.5 + (0.5 * (m.t - spec.lands)) / (spec.lasts - spec.lands));
}

/** `gap`, `friendGap`: metres to each of them. `roll`: 0 to 1, from whoever keeps the dice. */
export function stepFight(f: Fight, dt: number, gap: number, roll: () => number, friendGap = gap): FightBeat[] {
  const beats: FightBeat[] = [];
  if (f.end) return beats;
  const { you, them, friend } = f;
  f.time += dt;
  for (const m of [you, them, ...(friend ? [friend] : []), ...f.allies]) { m.t += dt; m.open = Math.max(0, m.open - dt); m.wind = Math.min(100, m.wind + REST * dt); }

  if (you.move === "swing" && !you.thrown && you.t >= TIMING.you.swing.lands) {
    you.thrown = true;
    const weak = you.wind <= 1 || you.gas <= 0 ? TIRED : 1;
    if (gap > REACH) beats.push({ what: "miss", by: "you" });
    else if (them.open <= 0 && them.move === "guard" && roll() < Math.min(0.65, 0.1 + 0.1 * f.wild)) { them.hurt += 1; land(them, you, 0.35); beats.push({ what: "block", by: "you" }); }
    else {
      const clean = them.open > 0;
      them.hurt += (3.6 + 2 * roll()) * f.hits * weak * (clean ? CLEAN : 1);
      // A punch already on its way keeps coming unless it was a clean one that caught them.
      land(them, you, clean ? 1.7 : weak < 1 ? 0.5 : 1);
      if (clean || them.move === "guard") go(them, "hit");
      beats.push({ what: clean ? "clean" : weak < 1 ? "tired" : "land", by: "you" });
    }
  }
  if (you.move === "shove" && !you.thrown && you.t >= TIMING.you.shove.lands) {
    you.thrown = true;
    if (gap > REACH + 0.15) beats.push({ what: "miss", by: "you" });
    else { them.hurt += 3; them.open = OPEN * 0.8; land(them, you, 1, "shove"); go(them, "hit"); f.next = Math.max(f.next, 0.9); beats.push({ what: "shoved", by: "you" }); }
  }
  for (const [m, by, far, heavy] of [[them, "them", gap, f.heavy], [friend, "friend", friendGap, f.heavy * FRIEND]] as const) {
    if (!m || m.move !== "swing" || m.thrown || m.t < TIMING.them.swing.lands) continue;
    m.thrown = true;
    m.gas = Math.max(0, m.gas - THEIR_GAS);
    if (you.move === "slip" && you.t <= TIMING.slip) { m.open = OPEN; beats.push({ what: "slipped", by: "you" }); }
    else if (far > REACH + 0.1) { m.open = OPEN * 0.6; beats.push({ what: "miss", by }); }
    else { you.hurt += (9 + 5 * roll()) * heavy * f.takes * (you.move === "swing" ? 1.35 : 1) * (m.gas <= 0 ? TIRED : 1); land(you, m, m.gas <= 0 ? 0.6 : you.move === "swing" ? 1.5 : 1.1); go(you, "hit"); f.wild = 0; beats.push({ what: "land", by }); }
  }

  // The player's people: slower and lighter than the player, one at a time, and it adds up.
  for (const m of f.allies) if (m.move === "swing" && !m.thrown && m.t >= TIMING.them.swing.lands) {
    m.thrown = true;
    them.hurt += 4 + 3 * roll();
    land(them, m, 0.9);
    if (them.move === "guard" || (them.move === "swing" && !them.thrown && roll() < 0.4)) go(them, "hit");
    beats.push({ what: "land", by: "ally" });
  }

  const over = (m: Fighter, who: "you" | "them") => m.t >= (m.move === "swing" ? TIMING[who].swing.lasts : m.move === "shove" ? TIMING.you.shove.lasts : m.move === "slip" ? TIMING.slip : TIMING.hit);
  if (you.move !== "guard" && over(you, "you")) go(you, "guard");
  if (them.move !== "guard" && over(them, "them")) go(them, "guard");
  if (friend && friend.move !== "guard" && over(friend, "them")) go(friend, "guard");

  for (const m of f.allies) if (m.move !== "guard" && over(m, "them")) go(m, "guard");
  if (f.allies.length && (f.allyNext -= dt) <= 0) {
    const m = f.allies.find((a) => a.move === "guard" && a.t > 0.3);
    if (m) { go(m, "swing"); f.allyNext = 1.5 / f.allies.length + roll() * 0.5; }
  }

  f.next -= dt;
  if (f.next <= 0 && (them.move === "guard" || them.move === "hit") && them.open <= 0 && gap <= REACH) {
    go(them, "swing");
    beats.push({ what: "tell", by: "them" });
    f.next = 1.2 + roll() * 0.8 + (them.hurt / 100) * 0.5 + (1 - them.gas / 100) * 0.8;
  }
  // Never on top of the other one's punch, so one slip is one slip.
  if (friend && (f.friendNext -= dt) <= 0 && friend.move === "guard" && friend.open <= 0 && friendGap <= REACH && them.move !== "swing") {
    go(friend, "swing");
    beats.push({ what: "tell", by: "friend" });
    f.friendNext = 2 + roll() * 1.2;
    f.next = Math.max(f.next, 0.8);
  }

  if (them.hurt >= f.heart) { f.end = "won"; go(them, "done"); go(you, "guard"); }
  else if (you.hurt >= 100) { f.end = "lost"; go(you, "done"); go(them, "guard"); }
  else if (gap > RAN) f.end = "ran";
  else if ((them.gas <= 0 && you.gas <= 40) || f.time > TOO_LONG) f.end = "tired-out";
  return beats;
}
