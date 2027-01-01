// Walking up on somebody who isn't in the story: what comes of showing love, cracking on them, pressing them or
// asking them something, and of the answer to "Where you from?". The words are in story/streetLines.ts.
import { player, type Character, type GameState } from "../core/GameState";
import { awardSkill, proficiency } from "./Skills";
import { CLAIM_RISK } from "./StreetHoods";
import type { Deed } from "./StreetName";
import type { StreetPersonKind } from "../sim/streetTypes";
import type { GeoDistrictId } from "../strip/cityGeography";

export type Play = "love" | "crack" | "press" | "ask";
export type Answer = "dont-bang" | "explain" | "claim" | "walk-off";
/** What somebody who stops you came to do, decided before you open your mouth. It can be read off them (streetLines READ). */
export type CameFor = "check" | "take" | "fight";
/** They want the bandana out of your back pocket: put it away and keep it, hand it over, or leave it where it is. */
export type Yield = "keep" | "give" | "refuse";
export interface Stranger { kind: StreetPersonKind; woman: boolean; /** Same person, same nerve. */ look: number }
export interface Standing { known: boolean; love: number; hard: number; foul: number }

/**
 * Women, teenagers and old folks beef, fight and get hurt like anybody. A grown man who goes looking for it with one of
 * them answers for it: StreetFights.ts. (Nobody on these streets is younger than a teenager.)
 */
export const lookedAfter = (p: Stranger) => p.kind === "elder" || p.kind === "youth" || p.woman;
export const crew = (p: Stranger) => ["blocks", "backstreet", "angels", "blips", "muds"].includes(p.kind);
/** Whether one of them makes the other's trouble their own: the same crew, or nobody in one. */
export const sameSide = (a: Stranger, b: Stranger) => (crew(a) ? a.kind === b.kind : !crew(b));
/** 0 to 1, the same for the same person. */
export const nerve = (p: Stranger) => Math.max(0, Math.min(1, ((p.look >>> 3) % 100) / 130 + (crew(p) ? 0.35 : p.kind === "hustler" ? 0.25 : p.kind === "youth" ? 0.1 : p.kind === "elder" ? -0.35 : 0)));

/** The Social skill (Skills.ts) in the player's mouth: 0 for how the MC starts out, 1 for a Power Broker. */
export const wayWithWords = (c: Character) => Math.max(0, Math.min(1, (proficiency(c, "social") - 45) / 55));

export interface Outcome {
  /** Which lines answer (story/streetLines.ts). */
  says: `${Play}-${string}` | `from-${string}` | `flag-${string}` | `fade-${string}` | `squash-${string}` | `owes-${string}`;
  deed?: Deed;
  /** talk: they are still there. leaves: done with you. squares: hands. steps-in: somebody else comes over about it. wants: the bandana. */
  then: "talk" | "leaves" | "squares" | "steps-in" | "wants";
}

export function approach(p: Stranger, play: Play, at: Standing, round: number, roll: () => number, words = 0): Outcome {
  const n = nerve(p);
  if (play === "love") return at.foul >= 3 ? { says: "love-cold", then: "leaves" } : round > 1 ? { says: "love-enough", then: "leaves" }
    : { says: at.love >= 3 ? "love-known" : crew(p) ? "love-crew" : "love-warm", deed: round ? undefined : "showed-love", then: "talk" };
  if (play === "ask") return round > 2 ? { says: "ask-enough", then: "leaves" } : at.foul >= 3 ? { says: "ask-cold", then: "leaves" } : { says: crew(p) ? "ask-crew" : p.kind === "elder" ? "ask-elder" : "ask-tip", then: "talk" };
  if (play === "crack") {
    if (p.kind === "elder") return { says: "crack-elder", then: "talk" };
    const r = roll();
    if (r < 0.45 + Math.min(0.2, at.love * 0.05) + 0.15 * words) return { says: "crack-laugh", deed: "jokes", then: "talk" };
    if (n < 0.3 && r > 0.8) return { says: "crack-flat", then: "leaves" };
    if (r < 0.8 || n < 0.5) return { says: "crack-back", then: "talk" };
    return { says: "crack-wrong", then: "squares" };
  }
  const deed = p.kind === "elder" || p.kind === "youth" ? "pressed-elder" : "pressed";
  const says = p.kind === "elder" ? "press-elder" : p.kind === "youth" ? "press-youth" : p.woman ? "press-woman" : null;
  if (says && roll() < 0.5) return { says, deed, then: "steps-in" };
  // The harder they have seen you be, the fewer want to find out.
  return n + roll() * 0.5 > 0.55 + Math.min(0.3, at.hard * 0.06) ? { says: "press-squares", then: "squares" } : { says: says ?? "press-folds", deed, then: "leaves" };
}

/** Whether somebody swung on puts their own hands up, or takes off. `hurt`: 0 to 1, how much of the last one they still feel. */
export const standsUp = (p: Stranger, hurt = 0) => p.kind !== "elder" && nerve(p) - hurt * 0.35 >= 0.2;
/** "Let me get a fade": one on one, if they want it. Somebody you have already been into it with mostly does. `beef`: that. */
export function fade(p: Stranger, roll: () => number, beef = false, hurt = 0): Outcome {
  if (p.kind === "elder") return { says: "fade-elder", then: "talk" };
  return nerve(p) + (beef ? 0.3 : 0) - hurt * 0.4 + roll() * 0.6 > 0.5 ? { says: beef ? "fade-again" : "fade-yes", then: "squares" } : { says: beef ? "fade-enough" : "fade-no", then: beef ? "leaves" : "talk" };
}
/** "Run my pack back", to somebody who robbed you and just got caught. Most hand it over. The ones with nerve make you take it. */
export function demand(p: Stranger, roll: () => number, hurt = 0): Outcome {
  return nerve(p) - hurt * 0.4 + roll() * 0.6 > 0.72 ? { says: "owes-no", then: "squares" } : { says: "owes-gives", then: "leaves" };
}
/** Letting it go. The one with more nerve is harder to talk down. */
export function squash(p: Stranger, roll: () => number, words = 0): Outcome {
  return roll() < 0.75 - 0.4 * nerve(p) + 0.3 * words ? { says: "squash-yes", then: "leaves" } : { says: "squash-no", then: "leaves" };
}

/**
 * How many in each hood know whose family the player is. The owner's canon (2026-12-30): the MC grew up in the Southside
 * and moved to the Westside not long ago, and Panic went to prison soon after. The Eastside doesn't know the player and
 * doesn't care to; they may know Mega's name, which earns neither of them any respect there.
 * The Nawf is the same: they are in a war, and don't care about the MC until they have a reason to.
 */
const KNOW_FAMILY: Record<GeoDistrictId, number> = { south: 0.8, southwest: 0.8, reservoir: 0.35, downtown: 0.1, nawf: 0, southeast: 0, rio: 0 };
export const knowsFamily = (p: Stranger, hood: GeoDistrictId) => ((p.look >>> 9) % 100) / 100 < KNOW_FAMILY[hood];

/** Most only want to know who you are. Some want something. A few came to do it whatever you say. */
export const cameFor = (r: number): CameFor => (r < 0.55 ? "check" : r < 0.82 ? "take" : "fight");
/** Never on the first time anybody asks: one in three who came to fight doesn't wait for an answer. */
export const wontListen = (came: CameFor, first: boolean, r: number) => came === "fight" && !first && r < 0.34;

/**
 * How often an answer ends in hands, by what they came for. The owner's rule: no answer is always safe. Saying you
 * don't bang is the safest most of the time, true or not; saying where you're from with your chest out always means more.
 */
export const RISK: Record<Answer, Record<CameFor, number>> = {
  "dont-bang": { check: 0, take: 0.15, fight: 0.45 },
  explain: { check: 0, take: 0.2, fight: 0.5 },
  claim: { check: 0.3, take: 0.6, fight: 1 },
  "walk-off": { check: 0.05, take: 0.35, fight: 0.6 },
};
/** The same for what you do about the bandana. Putting it away and keeping it is the third way. Handing it over always ends it. */
export const FLAG_RISK: Record<Yield, Record<CameFor, number>> = {
  keep: { check: 0.05, take: 0.3, fight: 0.55 },
  give: { check: 0, take: 0, fight: 0 },
  refuse: { check: 0.6, take: 0.85, fight: 1 },
};

/** Talking softens the answers that are talking. It never makes one safe, and pride, silence and refusing aren't talking. */
const eased = (risk: number, words: number) => risk * (1 - 0.4 * words);

/** Somebody from the block has stopped the player and asked. `flag`: the player's bandana is showing, and means something to them. `by`: whose block. */
export function answer(a: Answer, came: CameFor, flag: boolean, roll: () => number, words = 0, by: StreetPersonKind = "blocks"): Outcome {
  const deed = a === "claim" ? "claimed" : a === "walk-off" ? "kept-walking" : "gave-name";
  const risk = (a === "claim" && CLAIM_RISK[by]?.[came]) || RISK[a][came];
  if (roll() < (a === "dont-bang" || a === "explain" ? eased(risk, words) : risk)) return { says: a === "claim" ? "from-claim-wrong" : a === "walk-off" ? "from-walked-wrong" : "from-dont-believe", deed, then: "squares" };
  if (a === "walk-off") return { says: "from-walked", deed, then: "leaves" };
  if (flag) return { says: "flag-wants", deed, then: "wants" };
  return { says: a === "claim" ? "from-family" : a === "explain" ? "from-explained" : came === "check" ? "from-civilian" : "from-cold", deed, then: "leaves" };
}

/** They told the player to take the bandana off and give it here. */
export function yieldFlag(y: Yield, came: CameFor, roll: () => number, words = 0): Outcome {
  if (y === "give") return { says: "flag-taken", deed: "gave-it-up", then: "leaves" };
  if (roll() < (y === "keep" ? eased(FLAG_RISK[y][came], words) : FLAG_RISK[y][came])) return { says: "flag-squares", then: "squares" };
  return y === "keep" ? { says: "flag-respect", deed: "kept-it", then: "leaves" } : { says: "flag-heart", deed: "stood-ground", then: "leaves" };
}

/**
 * What an encounter teaches, on the same Social skill as everything else in the game: getting past somebody who came for
 * something by talking, and making people laugh or speaking to them. Once a day each, like the fights.
 */
export function learnTalking(s: GameState, o: Outcome, came: CameFor | null) {
  const me = player(s).id;
  if (o.deed === "showed-love" || o.deed === "jokes") awardSkill(s, me, "social", 25, `street-love:${s.day}`);
  else if (o.then === "leaves" && came && came !== "check" && (o.deed === "gave-name" || o.deed === "kept-it")) awardSkill(s, me, "social", 100, `street-talk:${s.day}`);
}

/** What a friend of whoever you are fighting does, once it has gone on a bit. Most people just watch. */
export type Friend = "jumps-in" | "holds-back" | "watches";
export function friendDoes(p: Stranger, at: Standing, r: number, targeted = false): Friend {
  // Going after somebody's sister, their little brother or their grandfather: people get in it.
  if (targeted) return r < 0.6 ? "jumps-in" : r < 0.85 ? "holds-back" : "watches";
  if (!crew(p)) return r < 0.3 ? "holds-back" : "watches";
  // People who like you don't let it turn into two on one.
  return r < (at.love >= 3 ? 0 : 0.3) ? "jumps-in" : r < (at.love >= 3 ? 0.55 : 0.5) ? "holds-back" : "watches";
}
