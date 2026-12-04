import type { Character, GameState } from "./GameState";

export function hasActionBudget(s: GameState, actor: Character, ap: number) {
  return actor.id === s.playerId
    ? s.ap >= ap
    : actor.availableDay <= s.day && actor.lastActionDay < s.day;
}

/** Commit only after validation, on the owned campaign snapshot. */
export function commitActionBudget(s: GameState, actor: Character, ap: number) {
  if (actor.id === s.playerId) s.ap -= ap;
  else actor.lastActionDay = s.day;
}
