import { describe, expect, it } from "vitest";
import { newCampaign } from "../core/Simulation";
import { performAction } from "../core/ActionEngine";
import { player, type GameState } from "../core/GameState";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { arrange, cellsOf, gain, inventoryOf, keepLayout, receivePhysical, removePhysical, syncCarried } from "../systems/Inventory";
import { useItem, useLabel, type UseResult } from "../systems/InventoryUse";
import { skillsOf } from "../systems/Skills";
import { PreviewSession } from "../strip/previewSession";
import type { PhysicalItemId } from "../content/inventory";

const carrying = (...items: [PhysicalItemId, number][]) => {
  const s = newCampaign("Bag", 7, { openCity: true });
  for (const [id, n] of items) expect(receivePhysical(s, s.playerId, gain(id, n))).toBeNull();
  keepLayout(inventoryOf(s));
  return s;
};
const stack = (s: GameState, id: string) => inventoryOf(s).slots.find((x) => x.itemId === id)!;
const at = (s: GameState, id: string) => cellsOf(inventoryOf(s)).findIndex((x) => x?.itemId === id);
const used = (r: UseResult) => { if (!r.ok) throw new Error(r.reason); return r; };
const shooter = (s: GameState) => Object.assign(skillsOf(player(s)), { xp: { ...skillsOf(player(s)).xp, combat: 1500 }, milestones: { certified: 1, violentSuccess: 12 } });

describe("the bag's grid", () => {
  it("puts new things in the backpack and keeps them where the player puts them", () => {
    let s = carrying(["smokes", 1], ["necessities", 1], ["booze", 1]);
    expect([at(s, "smokes"), at(s, "necessities"), at(s, "booze")]).toEqual([5, 6, 7]);
    s = arrange(s, stack(s, "necessities").id, 1);
    expect(at(s, "necessities")).toBe(1);
    // Onto something else, they swap.
    s = arrange(s, stack(s, "smokes").id, 1);
    expect([at(s, "smokes"), at(s, "necessities")]).toEqual([1, 5]);
    // Using one thing up shuffles nothing, and the next thing takes the first free backpack cell.
    removePhysical(inventoryOf(s), stack(s, "necessities").id, 1);
    syncCarried(player(s));
    expect([at(s, "smokes"), at(s, "booze")]).toEqual([1, 7]);
    receivePhysical(s, s.playerId, gain("phone"));
    expect([at(s, "phone"), at(s, "booze")]).toEqual([5, 7]);
    expect(at(deserialize(serialize(s)), "smokes")).toBe(1);
  });
  it("opens a save from before the grid with everything in it", () => {
    const s = carrying(["smokes", 2], ["mask", 1]);
    delete inventoryOf(s).layout;
    const old = deserialize(serialize(s));
    expect(cellsOf(inventoryOf(old)).filter(Boolean)).toHaveLength(2);
  });
  it("ignores a move to nowhere", () => {
    const s = carrying(["smokes", 1]), id = stack(s, "smokes").id;
    for (const cell of [-1, 99, 1.5, 5]) expect(arrange(s, id, cell)).toBe(s);
    expect(arrange(s, "nothing", 2)).toBe(s);
  });
  it("joins stacks dropped on each other and splits them again", () => {
    const p = new PreviewSession({ peopleAt: () => [] }, { mode: "sandbox", seed: 7, openCity: true });
    p.devApply((s) => void receivePhysical(s, s.playerId, gain("smokes", 4)));
    expect(p.splitStack(stack(p.state, "smokes").id, 1)).toBeNull();
    const [a, b] = inventoryOf(p.state).slots;
    expect([a.quantity, b.quantity]).toEqual([3, 1]);
    p.moveStack(b.id, cellsOf(inventoryOf(p.state)).findIndex((x) => x?.id === a.id), a.id);
    expect(inventoryOf(p.state).slots.map((x) => x.quantity)).toEqual([4]);
    expect(p.throwAway(a.id, 4)).toBeNull();
    expect(inventoryOf(p.state).slots).toEqual([]);
    expect(deserialize(serialize(p.state)).day).toBe(p.state.day);
  });
});

describe("using something", () => {
  it("food, smokes and booze are gone one at a time, and the relief comes then and not in the shop", () => {
    let s = newCampaign("Bag", 7, { openCity: true });
    player(s).stress = 50;
    s = performAction(s, { actor: s.playerId, type: "buy", item: "necessities" }).state;
    expect(stack(s, "necessities").quantity).toBe(1);
    expect(player(s).stress).toBe(50);
    const r = used(useItem(s, stack(s, "necessities").id, "one"));
    expect(r.did).toBe("eat");
    expect(player(r.state).stress).toBe(41);
    expect(stack(r.state, "necessities")).toBeUndefined();
    expect(player(r.state).possessions).not.toContain("necessities");
    expect(deserialize(serialize(r.state)).characters.player.stress).toBe(41);
    for (const [id, did] of [["smokes", "smoke"], ["booze", "drink"]] as const) {
      const n = carrying([id, 2]), out = used(useItem(n, stack(n, id).id, "x"));
      expect(out.did).toBe(did);
      expect(stack(out.state, id).quantity).toBe(1);
    }
  });
  it("a gun comes out, and the same press puts it away", () => {
    const s = carrying(["law-19", 1]);
    expect(useItem(s, stack(s, "law-19").id, "x")).toMatchObject({ ok: false });
    shooter(s);
    const out = used(useItem(s, stack(s, "law-19").id, "x"));
    expect(out.did).toBe("draw");
    expect(useLabel(out.state, stack(out.state, "law-19"))).toBe("Put away");
    expect(player(out.state).equipment?.drawnSlot).toBe(stack(s, "law-19").id);
    const away = used(useItem(out.state, stack(s, "law-19").id, "y"));
    expect(away.did).toBe("holster");
    expect(player(away.state).equipment?.drawnSlot).toBeUndefined();
    expect(() => deserialize(serialize(out.state))).not.toThrow();
  });
  it("ammunition loads the gun in hand, and only that", () => {
    const s = carrying(["law-19", 1], ["combat-ammo", 10]);
    shooter(s);
    expect(useItem(s, stack(s, "combat-ammo").id, "x")).toMatchObject({ ok: false, reason: "Pull a gun out first." });
    const out = used(useItem(s, stack(s, "law-19").id, "a")).state;
    const full = used(useItem(out, stack(s, "combat-ammo").id, "b")).state;
    expect(stack(full, "law-19")).toMatchObject({ loaded: 6 });
    expect(stack(full, "combat-ammo").quantity).toBe(4);
    expect(useItem(full, stack(full, "combat-ammo").id, "c")).toMatchObject({ ok: false, reason: "It’s already full." });
  });
  it("eats with somebody across town still waiting on an answer", () => {
    const s = carrying(["necessities", 2]);
    s.danger.scenes.push({ id: "scene-x", status: "open" } as never);
    expect(useItem(s, stack(s, "necessities").id, "x").ok).toBe(true);
    player(s).status = "arrested";
    expect(useItem(s, stack(s, "necessities").id, "y").ok).toBe(false);
  });
  it("leaves goods and keepsakes alone", () => {
    const s = carrying(["phone", 1]);
    expect(useLabel(s, stack(s, "phone"))).toBeNull();
    expect(useItem(s, stack(s, "phone").id, "x")).toMatchObject({ ok: false });
  });
});
