import type { GameState } from "../core/GameState";
import { eventView } from "../presentation/PlayerInformation";

export interface ConversationBoundary {
  targetId: string;
  phase: "ended";
}

export const endedConversationMessage = "That conversation is over.";

export function interactionFeedback(before: GameState, after: GameState) {
  return after.events
    .slice(before.events.length)
    .map(event => eventView(after, event))
    .filter(event => event !== null);
}
