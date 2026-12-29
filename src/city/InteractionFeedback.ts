import type { GameEvent, GameState } from "../core/GameState";
import { CUZZO_PACK, EAST_SIDE_WORD, FLACCO_LINK } from "../systems/Chains";
import { eventView } from "../presentation/PlayerInformation";

export interface ConversationBoundary {
  targetId: string;
  phase: "ended" | "interrupted";
}

export function conversationMessage(phase: ConversationBoundary["phase"]) {
  return phase === "interrupted" ? "The conversation was interrupted." : "That conversation is over.";
}

/** News that comes another way: texts on the phone, the word about the three in passing, and what the objective says. */
const ELSEWHERE: ReadonlySet<string | undefined> = new Set([FLACCO_LINK, CUZZO_PACK, EAST_SIDE_WORD, "guide:honest-work"]);

export function interactionFeedback(before: GameState, after: GameState, omitEventId?: string) {
  return after.events
    .slice(before.events.length)
    .filter(event => event.id !== omitEventId && !ELSEWHERE.has(event.presentationKey))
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
