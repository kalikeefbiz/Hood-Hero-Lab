/** Gameplay classification is authored by stable identity, never inferred from a role or model. */
export type CharacterClassification = "hero" | "ordinary";
export type CharacterDialogueAction =
  "socialize" | "inquire" | "offer" | "transfer";
interface CharacterInteractionContent {
  classification?: CharacterClassification;
  dialogueActions?: readonly CharacterDialogueAction[];
}

// Provisional production baseline. Loco and Justice remain ordinary pending owner review.
// Dialogue registration is independent: changing classification alone unlocks no actions.
const establishedTopics = [
  "socialize",
  "inquire",
  "offer",
  "transfer",
] as const;
export const CHARACTER_INTERACTIONS: Readonly<
  Record<string, CharacterInteractionContent>
> = Object.freeze({
  mega: { classification: "hero", dialogueActions: establishedTopics },
  flacco: { classification: "hero", dialogueActions: establishedTopics },
  quanny: { classification: "hero", dialogueActions: establishedTopics },
  "mr-lewis": { classification: "hero", dialogueActions: establishedTopics },
  pablo: { classification: "hero", dialogueActions: establishedTopics },
  dizzy: { classification: "hero", dialogueActions: establishedTopics },
  babycanon: { classification: "hero", dialogueActions: establishedTopics },
  joker: { classification: "hero", dialogueActions: establishedTopics },
});

export function characterInteractionContent(
  id: string,
): CharacterInteractionContent {
  return Object.hasOwn(CHARACTER_INTERACTIONS, id)
    ? CHARACTER_INTERACTIONS[id]
    : {};
}
export const characterClassification = (id: string): CharacterClassification =>
  characterInteractionContent(id).classification ?? "ordinary";

/** Retired identities never enter a live population or a new interaction. No historical rekeying. */
export const isRetiredCharacter = (id: string) => id === "contact-blocks";

export const CHARACTER_LOCATION_INTERACTIONS = [
  {
    characterId: "quanny",
    locationId: "reservoir.lil-jays",
    type: "meetQuanny",
    kind: "conversation",
  },
  {
    characterId: "quanny",
    locationId: "reservoir.lil-jays",
    type: "quanny",
    kind: "business",
  },
  {
    characterId: "mr-lewis",
    locationId: "reservoir.lil-jays",
    type: "lewisDelivery",
    kind: "business",
  },
] as const;
