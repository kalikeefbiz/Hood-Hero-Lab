import { gain, gainError, receivePhysical } from "./Inventory";
import { z } from "zod";
import type { ItemStack } from "./InventoryTypes";
import type { Character } from "../core/GameState";
import { skillRank } from "./Skills";
export const EQUIPMENT = {
  "law-19": {
    name: "Law-19",
    type: "Semi-automatic handgun",
    capacity: 6,
    attack: 2,
    defense: 1,
    rank: 2,
  },
  "law-19-switch": {
    name: "Law-19 Switch",
    type: "Fully automatic handgun",
    attack: 5,
    capacity: 18,
    defense: 5,
    rank: 3,
  },
  arp: {
    name: "ARP",
    type: "Semi-automatic AR",
    attack: 5,
    capacity: 10,
    defense: 6,
    rank: 4,
  },
} as const;
export type EquipmentId = keyof typeof EQUIPMENT;
const item = z.enum(["law-19", "law-19-switch", "arp"]);
export const equipmentSchema = z
  .object({
    owned: z.array(item).refine((v) => new Set(v).size === v.length),
    equipped: item.nullable(),
    drawnSlot: z.string().min(1).optional(),
  })
  .refine((v) => v.equipped === null || v.owned.includes(v.equipped));
export type Equipment = z.infer<typeof equipmentSchema>;
export const equipmentOf = (c: Character) =>
  (c.equipment ??= { owned: [], equipped: null });
export function equipError(c: Character, id: EquipmentId | null) {
  if (id === null) return null;
  if (
    !Object.hasOwn(EQUIPMENT, id) ||
    !(c.inventory
      ? c.inventory.slots.some((x) => x.kind === "equipment" && x.itemId === id)
      : c.equipment?.owned.includes(id))
  )
    return "You don’t have that.";
  if (!c.skillProgress || skillRank(c, "combat") < EQUIPMENT[id].rank)
    return "You need more fighting experience to use this.";
  return null;
}
export function equip(c: Character, id: EquipmentId | null) {
  const error = equipError(c, id);
  if (!error) {
    const equipment = equipmentOf(c);
    if (equipment.equipped !== id) delete equipment.drawnSlot;
    equipment.equipped = id;
  }
  return error;
}
export function equipmentBonus(c: Character) {
  const id = equipmentOf(c).equipped;
  return id && !equipError(c, id) ? EQUIPMENT[id] : { attack: 0, defense: 0 };
}

/** Retryable story-reward preflight; a rejected grant does not consume its source event. */
export function grantEquipmentError(
  s: import("../core/GameState").GameState,
  actor: string,
  id: EquipmentId,
  sourceEventId: string,
) {
  if (
    !s.characters[actor] ||
    !Object.hasOwn(EQUIPMENT, id) ||
    !s.events.some((e) => e.id === sourceEventId && e.actors.includes(actor))
  )
    return "That isn’t yours to take.";
  if (
    s.inventory?.operations.includes(
      `equipment:${actor}:${id}:${sourceEventId}`,
    )
  )
    return "You already got this.";
  if (equipmentOf(s.characters[actor]).owned.includes(id))
    return "You already have this on you.";
  return gainError(s, actor, gain(id, 1, sourceEventId));
}
/** Integration hook for an authored story/contact outcome; never a store purchase. */
export function grantEquipment(
  s: import("../core/GameState").GameState,
  actor: string,
  id: EquipmentId,
  sourceEventId: string,
) {
  if (grantEquipmentError(s, actor, id, sourceEventId)) return false;
  receivePhysical(s, actor, gain(id, 1, sourceEventId));
  (s.inventory ??= {
    overflow: {},
    history: [],
    operations: [],
  }).operations.push(`equipment:${actor}:${id}:${sourceEventId}`);
  return true;
}

export const COMBAT_AMMO = "combat-ammo";
export const AMMO_UNIT_PRICE = 3;

export function equippedFirearm(c: Character) {
  const id = c.equipment?.equipped;
  if (!id || equipError(c, id)) return undefined;
  const slots = c.inventory?.slots.filter(
    (x): x is Extract<ItemStack, { kind: "equipment" }> =>
      x.kind === "equipment" && x.itemId === id,
  );
  return slots?.find((x) => x.id === c.equipment?.drawnSlot) ??
    slots?.sort((a, b) => a.id.localeCompare(b.id))[0];
}

/** Detached projection for presentation and agency. */
export function firearmState(c: Character) {
  const weapon = equippedFirearm(c);
  return {
    equipped: c.equipment?.equipped ?? null,
    drawn: !!weapon && weapon.id === c.equipment?.drawnSlot,
    loaded: weapon?.loaded ?? 0,
    capacity: weapon ? EQUIPMENT[weapon.itemId as EquipmentId].capacity : 0,
    reserve: c.inventory?.slots.reduce(
      (n, x) => n + (x.itemId === COMBAT_AMMO ? x.quantity : 0), 0,
    ) ?? 0,
  };
}
