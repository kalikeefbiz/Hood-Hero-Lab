import { performAction } from "../core/ActionEngine";
import {
  type DayEndDecision,
  type TimedActionResult,
} from "../core/ActionTiming";
import { type GameState, type ZoneId } from "../core/GameState";
import { isRetiredCharacter } from "../content/characterInteractions";
import { dialogueSpeaker } from "../presentation/Dialogue";
import {
  conversationMessage,
  interactionFeedback,
  interruptedConversation,
  interruptedRapportEvent,
  type ConversationBoundary,
} from "./InteractionFeedback";
import { resolveReservoirLocation } from "./reservoirLocations";
import { isCurrentPresenceTime, type PresenceTime } from "./Presence";
import { brushOff } from "../systems/Chains";
import {
  characterInteractionError,
  characterInteractionView,
  queryCharacterSocialActions,
  type CharacterAction,
  type CharacterSocialAction,
} from "./CharacterInteractions";
import {
  executeLocationAction,
  queryLocation,
  type LocationCommand,
} from "./LocationInteractions";

export { isCurrentPresenceTime, type PresenceTime } from "./Presence";
export { STREET_SOCIAL_ACTIONS } from "./CharacterInteractions";

export interface StreetPresenceObservation {
  time: PresenceTime;
  zone: ZoneId;
  /** Omit for a physical street position with no mapped gameplay location. */
  locationId?: string;
  playerPresent: boolean;
  nearbyCharacterIds: readonly string[];
  /** Terminal result from this open card. A new approach starts without it. */
  conversation?: ConversationBoundary | null;
}

export type StreetConversationCommand =
  | { targetId: string; type: "greet" | CharacterSocialAction }
  | { targetId: string; type: "location"; command: LocationCommand };

/** Host verifies physical proximity. Gameplay owns classification, prompts and consequences. */
export function queryStreetConversation(
  state: GameState,
  observation: StreetPresenceObservation,
  targetId: string,
) {
  const { time, zone, locationId, playerPresent, nearbyCharacterIds } =
    observation;
  const actions: CharacterAction<StreetConversationCommand>[] = [];
  const absent = (error: string) => ({
    error,
    present: false,
    target: null,
    speaker: null,
    authoredContent: null,
    actions,
    prompts: [],
    preferredPrompt: null,
    conversation: null as ConversationBoundary | null,
  });
  if (
    !Object.hasOwn(state.characters, targetId) ||
    targetId === state.playerId ||
    isRetiredCharacter(targetId)
  )
    return absent("Choose a canonical NPC.");
  if (
    !Object.hasOwn(state.zones, zone) ||
    (locationId !== undefined &&
      resolveReservoirLocation(locationId)?.zone !== zone)
  )
    return absent("Unknown street location.");
  if (!isCurrentPresenceTime(state, time))
    return absent("That observation is out of date.");
  if (
    playerPresent !== true ||
    !Array.isArray(nearbyCharacterIds) ||
    !nearbyCharacterIds.includes(targetId)
  )
    return absent("That person isn’t here.");
  if (observation.conversation?.targetId === targetId)
    return {
      ...absent(conversationMessage(observation.conversation.phase)),
      present: true,
      conversation: observation.conversation,
    };
  const speaker = dialogueSpeaker(state, targetId);
  const brush = brushOff(state, targetId);
  if (!brush)
    actions.push(...queryCharacterSocialActions(state, state.playerId, targetId).map(
      (action) => ({ ...action, speaker }),
    ));
  if (locationId) {
    const mapped = queryLocation(state, {
      actorId: state.playerId,
      locationId,
      peopleHere: nearbyCharacterIds,
      time,
    });
    // Reuse the existing mapped validators and commands for services and authored scenes.
    for (const action of mapped.actions) {
      if (
        !action.interaction?.characterIds.includes(targetId) ||
        (!["business", "encounter"].includes(action.interaction.kind) &&
          action.command.type !== "meetQuanny")
      )
        continue;
      actions.push({
        ...action,
        command: { type: "location", targetId, command: action.command },
      });
    }
  }
  if (brush && !actions.length) return { ...absent(brush), present: true, speaker };
  const view = characterInteractionView(state, targetId, actions);
  return {
    ...view,
    conversation: null,
    present: true,
    error: view.preferredPrompt
      ? null
      : characterInteractionError(state, state.playerId, targetId),
    actions,
  };
}

export type StreetConversationView = ReturnType<typeof queryStreetConversation>;
export interface StreetConversationResult extends TimedActionResult {
  eventIds: string[];
  feedback?: ReturnType<typeof interactionFeedback>;
  conversation?: ConversationBoundary | null;
}

export function executeStreetConversationAction(
  state: GameState,
  observation: StreetPresenceObservation,
  command: StreetConversationCommand,
  decision?: DayEndDecision,
): StreetConversationResult {
  const view = queryStreetConversation(state, observation, command.targetId);
  const action = view.actions.find(
    ({ command: offered }) =>
      offered.type === command.type &&
      offered.targetId === command.targetId &&
      (offered.type !== "location" ||
        (command.type === "location" &&
          offered.command.type === command.command.type &&
          offered.command.targetId === command.command.targetId &&
          offered.command.responseId === command.command.responseId &&
          offered.command.cursor === command.command.cursor)),
  );
  if (!action || action.error)
    return {
      state,
      error:
        action?.error ??
        view.error ??
        "That isn’t a street conversation action.",
      eventIds: [],
      feedback: [],
      conversation: view.conversation,
    };
  if (decision === "cancel" || command.type === "greet")
    return { state, error: null, eventIds: [], feedback: [], conversation: null };
  if (command.type === "location") {
    const result = executeLocationAction(
      state,
      {
        actorId: state.playerId,
        locationId: observation.locationId!,
        time: observation.time,
        peopleHere: observation.nearbyCharacterIds,
      },
      command.command,
      decision,
    );
    return { ...result, eventIds: result.changes.eventIds };
  }
  const result = performAction(
    state,
    { actor: state.playerId, target: command.targetId, type: command.type },
    {
      decision,
      observedSocialContext: {
        zone: observation.zone,
        locationId: observation.locationId,
        peopleHere: observation.nearbyCharacterIds,
      },
    },
  );
  const conversation = interruptedConversation(state, result.state, command.targetId);
  const omittedEventId = interruptedRapportEvent(command.type, conversation, result.event);
  const feedback = interactionFeedback(state, result.state, omittedEventId);
  return {
    ...result,
    ...(omittedEventId ? { event: undefined } : {}),
    feedback,
    conversation,
    eventIds: feedback.map(event => event.id),
  };
}
