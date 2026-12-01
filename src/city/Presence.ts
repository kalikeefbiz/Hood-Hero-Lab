import type { GameState } from "../core/GameState";
import { worldTime, type WorldTime } from "../core/TimeSystem";

export type PresenceTime = Pick<WorldTime, "day" | "minuteOfDay">;
export function isCurrentPresenceTime(
  state: GameState,
  observation: PresenceTime | null | undefined,
) {
  const now = worldTime(state);
  return (
    now.day === observation?.day && now.minuteOfDay === observation.minuteOfDay
  );
}
