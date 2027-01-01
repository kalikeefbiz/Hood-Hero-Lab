// What using something from the bag does (a number key, a tap on a quick slot, or Use in the bag). One rule for all
// three. Guns go through the combat rules, food and the rest through the relief they already had in the shops.
import { ITEMS, type ItemId } from "../content/economy";
import { type GameState, clamp, player } from "../core/GameState";
import { prepareCombatFirearm, setCombatCarry } from "./Combat";
import { COMBAT_AMMO, type EquipmentId } from "./Equipment";
import {
  inventoryOf,
  logInventory,
  pocketError,
  removePhysical,
  syncCarried,
  type ItemStack,
} from "./Inventory";

export type Used = "eat" | "smoke" | "drink" | "draw" | "holster" | "load";
export type UseResult =
  | { ok: true; state: GameState; did: Used; text: string }
  | { ok: false; reason: string };

const consumable = (id: string) => {
  const item = ITEMS[id as ItemId];
  return item && "use" in item ? item : null;
};
/** What the button for this stack says, or null when there is nothing to do with it by yourself. */
export function useLabel(s: GameState, x: ItemStack): string | null {
  if (x.kind === "equipment") return isDrawn(s, x) ? "Put away" : "Pull out";
  if (x.itemId === COMBAT_AMMO) return "Load";
  return consumable(x.itemId)?.use ?? null;
}
export const isDrawn = (s: GameState, x: ItemStack) =>
  player(s).equipment?.drawnSlot === x.id && player(s).equipment?.equipped === x.itemId;

export function useItem(s: GameState, slotId: string, operationId: string): UseResult {
  const x = inventoryOf(s).slots.find((y) => y.id === slotId);
  if (!x) return { ok: false, reason: "You don’t have that on you." };
  if (x.kind === "equipment") {
    if (isDrawn(s, x)) {
      const r = setCombatCarry(s, s.playerId, "holster");
      return r.ok ? { ok: true, state: r.state, did: "holster", text: "Put away." } : r;
    }
    const held = setCombatCarry(s, s.playerId, { equip: x.itemId as EquipmentId });
    if (!held.ok) return held;
    const r = setCombatCarry(held.state, s.playerId, "draw");
    if (!r.ok) return r;
    // The one they picked, when they carry two of the same.
    player(r.state).equipment!.drawnSlot = x.id;
    return { ok: true, state: r.state, did: "draw", text: "Pulled out." };
  }
  if (x.itemId === COMBAT_AMMO) {
    const gun = player(s).equipment;
    if (!gun?.drawnSlot) return { ok: false, reason: "Pull a gun out first." };
    const r = prepareCombatFirearm(s, s.playerId, operationId);
    return r.ok ? { ok: true, state: r.state, did: "load", text: "Loaded." } : { ok: false, reason: "It’s already full." };
  }
  const item = consumable(x.itemId);
  if (!item) return { ok: false, reason: x.kind === "merchandise" ? "That’s for selling." : "Nothing to do with that right now." };
  const blocked = pocketError(s);
  if (blocked) return { ok: false, reason: blocked };
  const n = structuredClone(s), p = player(n);
  const did = item.use.toLowerCase() as "eat" | "smoke" | "drink";
  logInventory(n, { eat: "eaten", smoke: "smoked", drink: "drunk" }[did], n.playerId, "used", { ...x, quantity: 1 }, operationId);
  removePhysical(inventoryOf(n), slotId, 1);
  syncCarried(p);
  const calmer = p.stress > 0;
  p.stress = clamp(p.stress - item.relief);
  const text = { eat: "You ate.", smoke: "You had a smoke.", drink: "You had a drink." }[did];
  return { ok: true, state: n, did, text: calmer ? `${text} Some of the stress is off you.` : text };
}
