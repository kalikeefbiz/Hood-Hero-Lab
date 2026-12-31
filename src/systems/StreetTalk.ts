// Walking up on somebody who isn't in the story: what comes of showing love, cracking on them, pressing them or
// asking them something, and of the answer to "Where you from?". The words are in story/streetLines.ts.
import type { Deed } from "./StreetName";
import type { StreetPersonKind } from "../sim/streetTypes";

export type Play = "love" | "crack" | "press" | "ask";
export type Answer = "from-here" | "dont-bang" | "whos-asking" | "walk-off";
export interface Stranger { kind: StreetPersonKind; woman: boolean; /** Same person, same nerve. */ look: number }
export interface Standing { known: boolean; love: number; hard: number; foul: number }

/** Who will never square up with the player, and never be swung on. */
export const offLimits = (p: Stranger) => p.kind === "elder" || p.kind === "youth" || p.woman;
export const crew = (p: Stranger) => ["blocks", "backstreet", "angels", "blips", "muds"].includes(p.kind);
/** 0 to 1, the same for the same person. */
export const nerve = (p: Stranger) => Math.min(1, ((p.look >>> 3) % 100) / 130 + (crew(p) ? 0.35 : p.kind === "hustler" ? 0.25 : 0));

export interface Outcome {
  /** Which lines answer (story/streetLines.ts). */
  says: `${Play}-${string}` | `from-${string}`;
  deed?: Deed;
  /** talk: they are still there. leaves: done with you. squares: hands. steps-in: somebody else comes over about it. */
  then: "talk" | "leaves" | "squares" | "steps-in";
}

export function approach(p: Stranger, play: Play, at: Standing, round: number, roll: () => number): Outcome {
  const n = nerve(p);
  if (play === "love") return at.foul >= 3 ? { says: "love-cold", then: "leaves" } : round > 1 ? { says: "love-enough", then: "leaves" }
    : { says: at.love >= 3 ? "love-known" : crew(p) ? "love-crew" : "love-warm", deed: round ? undefined : "showed-love", then: "talk" };
  if (play === "ask") return round > 2 ? { says: "ask-enough", then: "leaves" } : at.foul >= 3 ? { says: "ask-cold", then: "leaves" } : { says: crew(p) ? "ask-crew" : p.kind === "elder" ? "ask-elder" : "ask-tip", then: "talk" };
  if (play === "crack") {
    if (p.kind === "elder") return { says: "crack-elder", then: "talk" };
    if (offLimits(p)) return roll() < 0.6 ? { says: "crack-back", deed: "jokes", then: "talk" } : { says: "crack-flat", then: "leaves" };
    const r = roll();
    if (r < 0.45 + Math.min(0.2, at.love * 0.05)) return { says: "crack-laugh", deed: "jokes", then: "talk" };
    if (r < 0.8 || n < 0.5) return { says: "crack-back", then: "talk" };
    return { says: "crack-wrong", then: "squares" };
  }
  if (p.kind === "elder") return { says: "press-elder", deed: "pressed-elder", then: "steps-in" };
  if (p.kind === "youth") return { says: "press-youth", deed: "pressed-elder", then: "steps-in" };
  if (p.woman) return { says: "press-woman", deed: "pressed", then: "leaves" };
  // The harder they have seen you be, the fewer want to find out.
  return n + roll() * 0.5 > 0.55 + Math.min(0.3, at.hard * 0.06) ? { says: "press-squares", then: "squares" } : { says: "press-folds", deed: "pressed", then: "leaves" };
}

/** Somebody from the block has stopped the player and asked. */
export function answer(p: Stranger, a: Answer, roll: () => number): Outcome {
  if (a === "from-here") return { says: "from-family", deed: "gave-name", then: "leaves" };
  if (a === "dont-bang") return { says: "from-civilian", deed: "gave-name", then: "leaves" };
  if (a === "walk-off") return { says: "from-walked", deed: "kept-walking", then: "leaves" };
  return offLimits(p) || roll() < 0.5 ? { says: "from-respect", deed: "stood-ground", then: "leaves" } : { says: "from-squares", then: "squares" };
}
