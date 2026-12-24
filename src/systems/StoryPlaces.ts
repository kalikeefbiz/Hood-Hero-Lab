// Where the Season 1 story puts people in the city, from campaign state alone. The board, the rules
// that need somebody "in person" and the walkable city all read this, so they agree on who is where.
import { worldTime } from "../core/TimeSystem";
import type { GameState } from "../core/GameState";
import { TRIO } from "./StreetAccess";
import { megaWaiting } from "./Chains";
import { movePaid } from "./MovingJob";

export const TOWERS = "south.towers";
export const COURT = "south.court";
export const LOT = "south.the-lot";
/** Where Joker, Dizzy and Baby Canon hang. */
export const TRIO_SPOT = "rio.courtyard";

/** Mega's ordinary day once the story isn't holding him anywhere. Minutes of the day. */
export const MEGA_LOT_HOURS = { from: 780, to: 1140 };

export function storyPlace(s: GameState, id: string): string | null {
  if (TRIO.includes(id)) return TRIO_SPOT;
  const life = s.streetLife;
  if (!life || life.legacy) return null;
  const chains = s.incidents["the-chains"];
  // Flacco meets you at the Lot with work, loads his uncle's truck down the block, then goes back to the Court.
  if (id === "flacco") return chains && !movePaid(s) ? LOT : COURT;
  if (id !== "mega" || !chains) return null;
  // The lesson is at the Lot, once you have honest work to go with it.
  if (movePaid(s) && life.workEvent && life.lesson !== "complete") return LOT;
  if (chains.status === "active" && life.decision !== "promise") return TOWERS;
  if (megaWaiting(s)) return COURT;
  if (s.encounters.some((e) => e.definitionId === "chains-reaction" && ["active", "pending"].includes(e.status))) return TOWERS;
  const now = worldTime(s).minuteOfDay;
  return now >= MEGA_LOT_HOURS.from && now < MEGA_LOT_HOURS.to ? LOT : TOWERS;
}
