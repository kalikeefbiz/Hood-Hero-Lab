// What a hood has seen the player do on foot, and what it makes of them for it. No meter: people bring it up
// (story/street.ts), greet them differently, and stop asking where they are from once they know.
import { z } from "zod";
import { record } from "../core/EventLog";
import { CYCLE_MS } from "../content/worldClock";
import type { GameState } from "../core/GameState";
import type { GeoDistrictId } from "../strip/cityGeography";

export const DEEDS = ["showed-love", "jokes", "pressed", "pressed-elder", "won-fight", "lost-fight", "ran", "broken-up", "stood-ground", "gave-name", "kept-walking", "claimed", "gave-it-up", "kept-it", "jumped", "tired-out", "targeted", "pulled-gun", "shot-at", "shot-somebody", "got-shot", "brought-set"] as const;
export type Deed = (typeof DEEDS)[number];
const KEPT = 24;

export const streetNameSchema = z.object({
  /** Newest last. `at`: campaign time, in played milliseconds. `told`: how many times somebody has brought it up. */
  deeds: z.array(z.object({ deed: z.enum(DEEDS), hood: z.string(), at: z.number().nonnegative(), told: z.number().int().min(0) })).max(KEPT),
  /** Hoods that have asked where the player is from, and know. */
  known: z.array(z.string()),
  /** The white bandana in the player's back pocket. Nothing on the Southside, where they grew up; on a Blocc Boy block, white is Angels. Missing: still showing. */
  flag: z.enum(["worn", "put-up", "gone"]).optional(),
});
export type StreetName = z.infer<typeof streetNameSchema>;

const clock = (s: GameState) => s.day * CYCLE_MS + s.cycleElapsedMs;
export const streetName = (s: GameState): StreetName => s.neighbors?.street ?? { deeds: [], known: [] };
const own = (s: GameState) => ((s.neighbors ??= {}).street ??= { deeds: [], known: [] });

export const flagOf = (s: GameState) => streetName(s).flag ?? "worn";

/** How a hood feels, from the last things it saw. Each runs from 0. */
export function standing(s: GameState, hood: GeoDistrictId) {
  const seen = streetName(s).deeds.filter((d) => d.hood === hood).slice(-10), of = (...which: Deed[]) => seen.filter((d) => which.includes(d.deed)).length;
  return {
    known: streetName(s).known.includes(hood),
    love: of("showed-love", "jokes"),
    /** Can hold their own. */
    hard: of("won-fight", "stood-ground", "shot-somebody") * 2 + of("brought-set") + of("got-shot", "shot-at", "pulled-gun") + of("lost-fight", "broken-up", "kept-it", "jumped", "tired-out"),
    /** Bothers people who did nothing. */
    foul: of("pressed", "pulled-gun", "shot-at", "brought-set") + of("shot-somebody") * 2 + of("pressed-elder", "targeted") * 3,
  };
}

const NOTE: Partial<Record<Deed, string>> = {
  "won-fight": "You put hands on somebody on the block, and won. People saw it.",
  "lost-fight": "Somebody on the block put hands on you. People saw it.",
  targeted: "You put hands on somebody the block looks after.",
  jumped: "Two of them got you on the block. People saw it.",
  claimed: "You told somebody on the block where you’re from. They’ll remember.",
  "gave-it-up": "You gave up your bandana because somebody told you to.",
  "kept-it": "You put your bandana away, and kept it.",
  ran: "You ran from a fight on the block. People saw it.",
  "shot-somebody": "You shot somebody on the block. People saw it.",
  "brought-set": "You brought your people to jump somebody. People saw all of you.",
  "got-shot": "You got shot on the block.",
  "pressed-elder": "You pressed somebody’s grandparent in front of the whole block.",
};
/** Something the block saw. */
export function seenDoing(s: GameState, deed: Deed, hood: GeoDistrictId) {
  const name = own(s);
  name.deeds.push({ deed, hood, at: clock(s), told: 0 });
  if (name.deeds.length > KEPT) name.deeds.splice(0, name.deeds.length - KEPT);
  const text = NOTE[deed];
  if (text) record(s, "social", text, [s.playerId], [s.playerId], { title: "The block", importance: "personal" });
  if (deed === "kept-it") name.flag = "put-up";
  if (deed === "gave-it-up") name.flag = "gone";
}
/** Somebody took it off the player. */
export function loseFlag(s: GameState) { own(s).flag = "gone"; }
export function knownIn(s: GameState, hood: GeoDistrictId) { const n = own(s); if (!n.known.includes(hood)) n.known.push(hood); }

/**
 * How long before word gets round, in played time, and how often a thing is brought up before it is old. The next day the
 * story has been through a few people and has grown, so it gets told again (streetLines TALK).
 */
export const WORD = 45_000, GROWN = CYCLE_MS, OLD = CYCLE_MS * 3, TWICE = 2;
const WORTH: readonly Deed[] = ["targeted", "shot-somebody", "got-shot", "brought-set", "shot-at", "pulled-gun", "pressed-elder", "jumped", "won-fight", "lost-fight", "gave-it-up", "ran", "kept-it", "claimed", "tired-out", "broken-up", "stood-ground", "jokes", "showed-love"];
/** What the block would bring up now: the loudest thing it hasn't worn out. */
export function talkOf(s: GameState, hood: GeoDistrictId): { deed: Deed; index: number; grown: boolean } | null {
  const now = clock(s), all = streetName(s).deeds;
  for (const deed of WORTH) for (let i = all.length - 1; i >= 0; i--) {
    const d = all[i], age = now - d.at, grown = age >= GROWN;
    if (d.deed === deed && d.hood === hood && d.told < (grown ? TWICE * 2 : TWICE) && age >= WORD && age < OLD) return { deed, index: i, grown };
  }
  return null;
}
export function broughtUp(s: GameState, index: number) { const d = own(s).deeds[index]; if (d) d.told++; }

/** What people start calling you: other people pick it, off whatever you keep doing. The words are streetLines NICKNAMES. */
export type Nickname = "winner" | "runner" | "funny";
export function nickname(s: GameState, hood: GeoDistrictId): Nickname | null {
  const seen = streetName(s).deeds.filter((d) => d.hood === hood).map((d) => d.deed);
  const last = (deed: Deed, times: number) => (seen.filter((d) => d === deed).length >= times ? seen.lastIndexOf(deed) : -1);
  const all: [Nickname, number][] = [["winner", last("won-fight", 2)], ["runner", last("ran", 2)], ["funny", last("jokes", 3)]];
  const [name, at] = all.reduce((a, b) => (b[1] > a[1] ? b : a));
  return at < 0 ? null : name;
}

/**
 * Some things somebody comes to see you about once word has got round: saying where you're from always means more, and so
 * does putting hands on somebody people look after. Done once you have answered for it.
 */
export const HEARD = 4 * 60_000;
export function answerFor(s: GameState, hood: GeoDistrictId): "claimed" | "targeted" | null {
  const all = streetName(s).deeds.filter((d) => d.hood === hood);
  const due = (deed: Deed, ...answered: Deed[]) => {
    const i = all.map((d) => d.deed).lastIndexOf(deed);
    return i >= 0 && clock(s) - all[i].at >= HEARD && !all.slice(i + 1).some((d) => answered.includes(d.deed));
  };
  if (due("targeted", "won-fight", "lost-fight", "jumped", "ran", "tired-out", "broken-up", "kept-walking")) return "targeted";
  return due("claimed", "gave-name", "kept-walking") ? "claimed" : null;
}
