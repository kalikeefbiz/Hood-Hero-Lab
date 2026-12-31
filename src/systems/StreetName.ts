// What a hood has seen the player do on foot, and what it makes of them for it. No meter: people bring it up
// (story/street.ts), greet them differently, and stop asking where they are from once they know.
import { z } from "zod";
import { record } from "../core/EventLog";
import { CYCLE_MS } from "../content/worldClock";
import { cash, player, type GameState } from "../core/GameState";
import type { GeoDistrictId } from "../strip/cityGeography";
import { expense } from "./Economy";

export const DEEDS = ["showed-love", "jokes", "pressed", "pressed-elder", "won-fight", "lost-fight", "ran", "broken-up", "stood-ground", "gave-name", "kept-walking"] as const;
export type Deed = (typeof DEEDS)[number];
const KEPT = 24;

export const streetNameSchema = z.object({
  /** Newest last. `at`: campaign time, in played milliseconds. `told`: how many times somebody has brought it up. */
  deeds: z.array(z.object({ deed: z.enum(DEEDS), hood: z.string(), at: z.number().nonnegative(), told: z.number().int().min(0) })).max(KEPT),
  /** Hoods that have asked where the player is from, and know. */
  known: z.array(z.string()),
});
export type StreetName = z.infer<typeof streetNameSchema>;

const clock = (s: GameState) => s.day * CYCLE_MS + s.cycleElapsedMs;
export const streetName = (s: GameState): StreetName => s.neighbors?.street ?? { deeds: [], known: [] };
const own = (s: GameState) => ((s.neighbors ??= {}).street ??= { deeds: [], known: [] });

/** How a hood feels, from the last things it saw. Each runs from 0. */
export function standing(s: GameState, hood: GeoDistrictId) {
  const seen = streetName(s).deeds.filter((d) => d.hood === hood).slice(-10), of = (...which: Deed[]) => seen.filter((d) => which.includes(d.deed)).length;
  return {
    known: streetName(s).known.includes(hood),
    love: of("showed-love", "jokes"),
    /** Can hold their own. */
    hard: of("won-fight", "stood-ground") * 2 + of("lost-fight", "broken-up"),
    /** Bothers people who did nothing. */
    foul: of("pressed") + of("pressed-elder") * 3,
  };
}

/** Lost pocket money, never more than this. */
export const TAKEN = 20;
const NOTE: Partial<Record<Deed, string>> = {
  "won-fight": "You put hands on somebody on the block, and won. People saw it.",
  "lost-fight": "Somebody on the block put hands on you. People saw it.",
  ran: "You ran from a fight on the block. People saw it.",
  "pressed-elder": "You pressed somebody’s grandparent in front of the whole block.",
};
/** Something the block saw. Returns what it cost in cash. */
export function seenDoing(s: GameState, deed: Deed, hood: GeoDistrictId): number {
  const name = own(s);
  name.deeds.push({ deed, hood, at: clock(s), told: 0 });
  if (name.deeds.length > KEPT) name.deeds.splice(0, name.deeds.length - KEPT);
  const text = NOTE[deed];
  if (text) record(s, "social", text, [s.playerId], [s.playerId], { title: "The block", importance: "personal" });
  if (deed !== "lost-fight") return 0;
  const took = Math.min(TAKEN, Math.floor(cash(player(s))));
  if (took <= 0 || !expense(s, player(s), took, "Taken off you after a fight")) return 0;
  return took;
}
export function knownIn(s: GameState, hood: GeoDistrictId) { const n = own(s); if (!n.known.includes(hood)) n.known.push(hood); }

/** How long before word gets round, in played time, and how often a thing is brought up before it is old. */
export const WORD = 45_000, OLD = CYCLE_MS * 3, TWICE = 2;
const WORTH: readonly Deed[] = ["pressed-elder", "won-fight", "lost-fight", "ran", "broken-up", "stood-ground", "jokes", "showed-love"];
/** What the block would bring up now: the loudest thing it hasn't worn out. */
export function talkOf(s: GameState, hood: GeoDistrictId): { deed: Deed; index: number } | null {
  const now = clock(s), all = streetName(s).deeds;
  for (const deed of WORTH) for (let i = all.length - 1; i >= 0; i--) {
    const d = all[i];
    if (d.deed === deed && d.hood === hood && d.told < TWICE && now - d.at >= WORD && now - d.at < OLD) return { deed, index: i };
  }
  return null;
}
export function broughtUp(s: GameState, index: number) { const d = own(s).deeds[index]; if (d) d.told++; }
