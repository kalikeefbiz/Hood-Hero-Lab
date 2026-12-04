/** Canonical identity facts are independent of directed emotional scores, memories and availability. */
export const CHARACTER_FAMILY_TIES = [
  { members: ["quanny", "ty-ty"], relation: "twin-brother" },
] as const;

/** Story identity for a person outside the starting live population. */
export const PANIC_FAMILY_RECORD = {
  name: "Panic",
  relationship: "protagonist's older brother",
  statusAtCampaignStart: "incarcerated",
  eventuallyReleased: true,
} as const;

/** Symmetric authored edges are projected per character without changing trust. */
export function characterFamilyRelations(characterId: string) {
  return CHARACTER_FAMILY_TIES.flatMap(({ members, relation }) =>
    (members as readonly string[]).includes(characterId)
      ? members
          .filter((id) => id !== characterId)
          .map((id) => ({ characterId: id, relation }))
      : [],
  );
}
