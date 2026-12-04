/** Gameplay classification is authored by stable identity, never inferred from a role or model. */
export type CharacterClassification = "hero" | "steward" | "ordinary";
interface CharacterInteractionContent {
  classification?: CharacterClassification;
  /** Existing authored definitions; registration never creates a scene or bypasses its gates. */
  authoredEncounterIds?: readonly string[];
}

// Authored capabilities are registered separately from the owner-approved Hero roster.
// Do not substitute generic social verbs for a character whose dialogue is still unwritten.
export const CHARACTER_INTERACTIONS: Readonly<
  Record<string, CharacterInteractionContent>
> = Object.freeze({
  mega: {
    classification: "hero",
    authoredEncounterIds: [
      "mega-chains-request",
      "chains-reaction",
      "life-family",
      "life-lesson",
      "life-loss",
      "life-reliable",
      "life-pressure",
    ],
  },
  flacco: {
    classification: "hero",
    authoredEncounterIds: [
      "flacco-six",
      "life-flacco-follow",
      "life-flacco-set",
    ],
  },
  quanny: {
    classification: "hero",
    authoredEncounterIds: ["quanny", "life-quanny-continuity"],
  },
  "ty-ty": { classification: "hero" },
  mookie: { classification: "hero" },
  "miss-denise": { classification: "steward" },
  "unc-ray": { classification: "steward" },
  "ms-tonya": { classification: "steward" },
  "nell-price": { classification: "steward" },
  "mr-harris": { classification: "steward" },
  "reggie-auto": { classification: "steward" },
  "mr-lewis": {
    classification: "hero",
    authoredEncounterIds: ["life-lewis-neighbors"],
  },
  // Pablo's Chains settlement remains an existing response in Mega's scene.
  // Standalone dialogue for Pablo, Loco and Justice has not been authored.
  pablo: { classification: "hero" },
  loco: { classification: "hero" },
  justice: { classification: "hero" },
  dizzy: { classification: "hero", authoredEncounterIds: ["trio-aftermath"] },
  babycanon: {
    classification: "hero",
    authoredEncounterIds: ["trio-aftermath"],
  },
  joker: { classification: "hero", authoredEncounterIds: ["trio-aftermath"] },
  // Ordinary classification never disqualifies an existing authored interaction.
  "contact-angels": { authoredEncounterIds: ["life-rio-business"] },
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

/** Detached content inventory, not an eligibility decision or a list of executable commands. */
export function characterAuthoredContent(id: string) {
  const encounterIds = [
    ...(characterInteractionContent(id).authoredEncounterIds ?? []),
  ];
  return {
    dialogueStatus: encounterIds.length
      ? ("authored" as const)
      : ("pending" as const),
    encounterIds,
    locationInteractions: CHARACTER_LOCATION_INTERACTIONS.filter(
      ({ characterId }) => characterId === id,
    ).map((entry) => ({ ...entry })),
  };
}
