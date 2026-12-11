import { characterFamilyRelations } from "../content/characterFamilies";
import {
  ACTIONS,
  actionExecutionError,
  type ActionType,
} from "../core/ActionEngine";
import {
  INSTANT_ACTION,
  dayEndWarning,
  type ActionTiming,
  type DayEndWarning,
} from "../core/ActionTiming";
import { player, type GameState } from "../core/GameState";
import {
  characterClassification,
  characterAuthoredContent,
  isRetiredCharacter,
} from "../content/characterInteractions";
import { dialogueSpeaker, type DialogueSpeaker } from "../presentation/Dialogue";
import type { Illustration } from "../ui/characterArt";
import { worldCharacterStatus } from "../systems/CharacterAvailability";
import { combatEngaged } from "../systems/CombatState";
import { streetConversation } from "../systems/Danger";
import { currentEncounter, isChainsConversation } from "../systems/EncounterLifecycle";
import { quannyConversation } from "../systems/QuannyState";
import { contactError, introductionCandidates } from "../systems/Relationships";

export const STREET_SOCIAL_ACTIONS = [
  "contact",
  "socialize",
  "inquire",
  "introduce",
  "offer",
  "transfer",
  "standing",
  "affiliate",
  "recruit",
] as const satisfies readonly ActionType[];
export type CharacterSocialAction = (typeof STREET_SOCIAL_ACTIONS)[number];
export type CharacterInteractionKind =
  "greet" | "contextual" | "conversation" | "business" | "encounter";
export interface CharacterInteractionTag {
  kind: CharacterInteractionKind;
  characterIds: readonly string[];
}
export interface CharacterAction<C> {
  command: C;
  label: string;
  cost: { ap: number; cash?: number };
  timing: ActionTiming;
  confirmation: DayEndWarning | null;
  error: string | null;
  interaction?: CharacterInteractionTag;
  speaker?: DialogueSpeaker | null;
  line?: string;
  groupPortrait?: Illustration | null;
}

/** Scene opening and greetings use no AP; availability and foreground locks still apply. */
export function characterInteractionError(
  state: GameState,
  actorId: string,
  targetId: string,
): string | null {
  const actor = state.characters[actorId];
  const target = state.characters[targetId];
  if (
    !Object.hasOwn(state.characters, targetId) ||
    !target ||
    targetId === actorId ||
    isRetiredCharacter(targetId)
  )
    return "Choose a canonical NPC.";
  if (state.end) return "This story has ended.";
  const foreground = currentEncounter(state);
  // Mega's request and aftermath are heard in person. A queued Chains scene
  // must leave nearby people available for ordinary interaction.
  if (
    (foreground && (!isChainsConversation(foreground) || foreground.participants.includes(targetId))) ||
    streetConversation(state) ||
    quannyConversation(state)
  )
    return "Finish the active encounter first.";
  if (combatEngaged(state, actorId) || combatEngaged(state, targetId))
    return "Finish the active combat encounter first.";
  if (state.activeRobbery && state.activeRobbery.status !== "ended")
    return "Finish the job you’re on first.";
  if (state.activeSession && state.activeSession.status !== "ended")
    return "Wrap up trapping first.";
  if (!actor || worldCharacterStatus(state, actor) !== "active")
    return "You’re unavailable right now.";
  const status = worldCharacterStatus(state, target);
  if (status === "hospitalized") return "They’re in the hospital.";
  if (status === "temporarily-unavailable")
    return `They’re busy until day ${target.availableDay}.`;
  if (status !== "active") return "They’re unavailable right now.";
  const tie = target.relationships[actorId];
  if ((tie?.trust ?? 0) < -10 || (tie?.grievance ?? 0) > 55)
    return "They don’t want to talk to you right now.";
  return null;
}

/** Contextual actions follow existing roles; Hero classification grants no generic dialogue verbs. */
export function characterSocialActions(
  state: GameState,
  actorId: string,
  targetId: string,
) {
  if (
    !Object.hasOwn(state.characters, targetId) ||
    isRetiredCharacter(targetId)
  )
    return [];
  const target = state.characters[targetId];
  const types: {
    type: CharacterSocialAction;
    kind: CharacterInteractionKind;
  }[] = [{ type: "contact", kind: "contextual" }];
  if (introductionCandidates(state, actorId, targetId).length)
    types.push({ type: "introduce", kind: "contextual" });
  if (target.affiliation) {
    types.push({ type: "standing", kind: "contextual" });
    if (actorId === state.playerId && !player(state).affiliation)
      types.push({ type: "affiliate", kind: "contextual" });
  }
  if (actorId === state.playerId && !state.crew.members.includes(targetId))
    types.push({ type: "recruit", kind: "contextual" });
  // Ordinary Set members keep existing support and social cooperation, independent of class.
  if (actorId === state.playerId && state.crew.members.includes(targetId))
    for (const type of ["socialize", "inquire", "offer", "transfer"] as const)
      if (!types.some((entry) => entry.type === type))
        types.push({ type, kind: "contextual" });
  return types;
}

export function queryCharacterSocialActions(
  state: GameState,
  actorId: string,
  targetId: string,
) {
  const blocked = characterInteractionError(state, actorId, targetId);
  const socialError = blocked ?? contactError(state, actorId, targetId);
  const greeting: CharacterAction<{
    type: "greet" | CharacterSocialAction;
    targetId: string;
  }> = {
    command: { type: "greet", targetId },
    label: "Greet",
    cost: { ap: 0 },
    timing: { ...INSTANT_ACTION },
    confirmation: null,
    error: blocked,
    interaction: { kind: "greet", characterIds: [targetId] },
  };
  return [
    greeting,
    ...characterSocialActions(state, actorId, targetId).map(
      ({ type, kind }) => {
        const { ap, label, durationMinutes, endsDay } = ACTIONS[type];
        const timing = { durationMinutes, endsDay };
        const error =
          socialError ??
          actionExecutionError(state, {
            type,
            actor: actorId,
            target: targetId,
          });
        return {
          command: { type, targetId },
          label,
          cost: {
            ap: actorId === state.playerId ? ap : 0,
            ...(type === "offer" || type === "transfer"
              ? { cash: ACTIONS[type].amount }
              : {}),
          },
          timing,
          confirmation:
            error || actorId !== state.playerId
              ? null
              : dayEndWarning(state, ap, timing),
          error,
          interaction: { kind, characterIds: [targetId] },
        };
      },
    ),
  ];
}

const promptOrder: readonly CharacterInteractionKind[] = [
  "encounter",
  "business",
  "conversation",
  "contextual",
  "greet",
];
const labels: Record<CharacterInteractionKind, string> = {
  greet: "Greet",
  contextual: "Interact",
  conversation: "Talk",
  business: "Talk business",
  encounter: "Continue conversation",
};

/** Both street and mapped callers use these exact prompt categories and priority. */
export function characterInteractionView<C>(
  state: GameState,
  targetId: string,
  actions: readonly CharacterAction<C>[],
) {
  const target = state.characters[targetId];
  const speaker = dialogueSpeaker(state, targetId);
  const prompts = promptOrder.flatMap((kind) => {
    const choices = actions.filter(
      (action) =>
        action.interaction?.kind === kind &&
        action.interaction.characterIds.includes(targetId),
    );
    if (!choices.length) return [];
    const available = choices.some(({ error }) => !error);
    const authored = choices.find((choice) => choice.line !== undefined);
    return [
      {
        kind,
        label: labels[kind],
        available,
        error: available ? null : choices[0].error,
        speaker: authored ? authored.speaker ?? null : speaker,
        actions: choices,
      },
    ];
  });
  return {
    target: {
      id: targetId,
      name: target.name,
      alias: target.alias,
      status: worldCharacterStatus(state, target),
      classification: characterClassification(targetId),
      familyRelations: characterFamilyRelations(targetId),
    },
    speaker,
    authoredContent: characterAuthoredContent(targetId),
    prompts,
    preferredPrompt: prompts.find(({ available }) => available)?.kind ?? null,
  };
}
