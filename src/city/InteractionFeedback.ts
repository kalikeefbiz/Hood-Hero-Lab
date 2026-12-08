import type { GameEvent, GameState } from "../core/GameState";
import { eventView } from "../presentation/PlayerInformation";

export interface ConversationBoundary {
  targetId: string;
  phase: "ended" | "interrupted";
}

export function conversationMessage(phase: ConversationBoundary["phase"]) {
  return phase === "interrupted" ? "The conversation was interrupted." : "That conversation is over.";
}

export function interactionFeedback(before: GameState, after: GameState, omitEventId?: string) {
  return after.events
    .slice(before.events.length)
    .filter(event => event.id !== omitEventId)
    .map(event => eventView(after, event))
    .filter(event => event !== null);
}


export function interruptedConversation(
  before: GameState,
  after: GameState,
  targetId: string | undefined,
): ConversationBoundary | null {
  if (!targetId) return null;
  const harm = after.events.slice(before.events.length).some(event =>
    event.world?.subjectId === after.playerId &&
    (event.world.kind === "violence" || event.world.kind === "death") &&
    event.observedBy.includes(after.playerId),
  );
  return harm ? { targetId, phase: "interrupted" } : null;
}

export function interruptedRapportEvent(
  type: string,
  conversation: ConversationBoundary | null,
  event: GameEvent | undefined,
) {
  return conversation?.phase === "interrupted" && (type === "contact" || type === "socialize")
    ? event?.id
    : undefined;
}
