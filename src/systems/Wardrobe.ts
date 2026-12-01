import { z } from "zod";
import manifest from "../../art/incoming/protagonist-male-wardrobe/manifest.json" with { type: "json" };
import type { GameState } from "../core/GameState";

/** Cosmetic wardrobe IDs come from the fitted asset manifest. */
export const WARDROBE_CATALOG = manifest.modular.wearables;
export type WardrobeItemId = keyof typeof WARDROBE_CATALOG;
export const WARDROBE_SLOTS = [
  "top",
  "bottom",
  "footwear",
  "outerwear",
] as const;
export type WardrobeSlot = (typeof WARDROBE_SLOTS)[number];

const { top, bottom, footwear } = manifest.starterOutfit;
export const STARTER_OUTFIT = Object.freeze({
  top: top as WardrobeItemId,
  bottom: bottom as WardrobeItemId,
  footwear: footwear as WardrobeItemId,
  outerwear: null,
});

function isWardrobeItem(id: unknown): id is WardrobeItemId {
  return typeof id === "string" && Object.hasOwn(WARDROBE_CATALOG, id);
}

const item = z.custom<WardrobeItemId>(isWardrobeItem);
export const wardrobeSchema = z
  .object({
    owned: z.array(item).refine((ids) => new Set(ids).size === ids.length),
    equipped: z.object({
      top: item.nullable(),
      bottom: item.nullable(),
      footwear: item.nullable(),
      outerwear: item.nullable(),
    }),
  })
  .refine(({ owned, equipped }) =>
    WARDROBE_SLOTS.every((slot) => {
      const id = equipped[slot];
      return (
        id === null ||
        (owned.includes(id) && WARDROBE_CATALOG[id].slot === slot)
      );
    }),
  );

export type Wardrobe = z.infer<typeof wardrobeSchema>;

export function newWardrobe(): Wardrobe {
  return {
    owned: [STARTER_OUTFIT.top, STARTER_OUTFIT.bottom, STARTER_OUTFIT.footwear],
    equipped: { ...STARTER_OUTFIT },
  };
}

/** Read the campaign's outfit, with starter defaults for existing campaign objects. */
export function wardrobeOf(state: GameState): Readonly<{
  owned: readonly WardrobeItemId[];
  equipped: Readonly<Wardrobe["equipped"]>;
}> {
  return state.wardrobe ?? newWardrobe();
}

/** Grant an approved cosmetic from an authorized gameplay outcome. Repeated grants are safe. */
export function grantWardrobeItem(state: GameState, id: string): boolean {
  if (!isWardrobeItem(id)) return false;
  const wardrobe = (state.wardrobe ??= newWardrobe());
  if (wardrobe.owned.includes(id)) return false;
  wardrobe.owned.push(id);
  return true;
}

/** Change a cosmetic slot after checking ownership and fit slot. */
export function equipWardrobeItem(
  state: GameState,
  slot: WardrobeSlot,
  id: string | null,
): string | null {
  if (!WARDROBE_SLOTS.includes(slot)) return "Unknown wardrobe slot.";
  if (id !== null) {
    if (!isWardrobeItem(id) || !wardrobeOf(state).owned.includes(id))
      return "You don’t own that clothing.";
    if (WARDROBE_CATALOG[id].slot !== slot)
      return "That clothing goes in another slot.";
  }
  (state.wardrobe ??= newWardrobe()).equipped[slot] = id;
  return null;
}
