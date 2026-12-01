/** Canonical identity facts are independent of directed emotional scores, memories and availability. */
export const CHARACTER_FAMILY_TIES = [
  { members: ["quanny", "ty-ty"], relation: "twin-brother" },
] as const;

/** One symmetric authored edge, projected separately for each character; never changes trust. */
export function characterFamilyRelations(characterId: string) {
  return CHARACTER_FAMILY_TIES.flatMap(({ members, relation }) =>
    (members as readonly string[]).includes(characterId)
      ? members
          .filter((id) => id !== characterId)
          .map((id) => ({ characterId: id, relation }))
      : [],
  );
}
