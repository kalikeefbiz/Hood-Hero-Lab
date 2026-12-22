import type { EncounterInstance, GameState } from "../core/GameState";
import { incidentPromise } from "../systems/Commitments";
import { encounterDefinition } from "../systems/Encounters";
import {
  ANGELS_TRIO,
  characterArt,
  defaultExpression,
  type Expression,
  type Illustration,
} from "../ui/characterArt";
import { flaccoExpression } from "../ui/flaccoExpression";
import { quannyExpression } from "../ui/quannyExpression";
import { playerText } from "./PlayerInformation";

export interface DialogueSpeaker {
  characterId: string;
  name: string;
  expression: Expression;
  portrait: Illustration | null;
}

export function dialogueSpeaker(
  state: GameState,
  characterId: string,
  expression = defaultExpression(characterId),
): DialogueSpeaker | null {
  if (!Object.hasOwn(state.characters, characterId)) return null;
  const portrait = characterArt(state, characterId, expression);
  return {
    characterId,
    name: state.characters[characterId].name,
    expression,
    portrait: portrait ? { ...portrait } : null,
  };
}

/** Resolve each beat from current campaign state. No portrait state is cached. */
export function encounterDialogue(
  state: GameState,
  encounter: EncounterInstance,
  definition = encounterDefinition(encounter),
  text = definition.dialogue(state, encounter),
) {
  const characterId =
    definition.speaker?.(state, encounter) ??
    encounter.participants.find((id) => id !== state.playerId);
  const promise = encounter.incidentId
    ? incidentPromise(state, encounter.incidentId)
    : undefined;
  const concerned =
    promise?.status === "broken" ||
    (!promise &&
      state.incidents[encounter.incidentId ?? ""]?.status === "active");
  const authored = definition.expression?.(state, encounter);
  let expression = authored;
  if (characterId === "quanny")
    expression ??= quannyExpression(state, encounter);
  if (characterId === "flacco")
    expression = flaccoExpression(
      state,
      encounter,
      authored ?? (concerned ? "concerned" : "neutral"),
    );
  if (characterId === "mega" && concerned) expression ??= "concerned";

  const raw = playerText(state, text);
  const line = ["flacco-six", "trio-aftermath", "joker-chains-deal", "street-reaction"].includes(
    definition.id,
  )
    ? raw
    : `“${raw}”`;
  return {
    line,
    speaker: characterId
      ? dialogueSpeaker(state, characterId, expression)
      : null,
    groupPortrait:
      ["trio-aftermath", "joker-chains-deal"].includes(definition.id) ? { ...ANGELS_TRIO } : null,
  };
}
