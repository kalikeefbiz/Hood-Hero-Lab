import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import type { GameState } from "../core/GameState";
import { record } from "../core/EventLog";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { prepareCombatFirearm, setCombatCarry } from "../systems/Combat";
import { COMBAT_AMMO, firearmState, grantEquipment } from "../systems/Equipment";
import { gain, receivePhysical } from "../systems/Inventory";
import { skillsOf } from "../systems/Skills";
import { atGunpoint, carrying, newGunfight, pulledGun, settleGunfight, shootAt, shootsBack, shotAt, type Gunfight } from "../systems/StreetGuns";
import { standing } from "../systems/StreetName";
import type { Stranger } from "../systems/StreetTalk";
import { REPLIES } from "../strip/story/streetLines";

const dice = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const people = (kind: Stranger["kind"]) => Array.from({ length: 400 }, (_, i): Stranger => ({ kind, woman: false, look: i * 7919 * 13 + 5 }));
const calm = { came: null, backed: 0, hurt: 0, watched: false };

function strapped(): GameState {
  let s = newGame("Cousin", "south");
  const sk = skillsOf(s.characters[s.playerId]);
  sk.milestones.certified = 1; sk.xp.combat = 220;
  const e = record(s, "risk", "loadout", [s.playerId]);
  grantEquipment(s, s.playerId, "law-19", e.id);
  receivePhysical(s, s.playerId, gain(COMBAT_AMMO, 30, e.id));
  for (const r of [(x: GameState) => setCombatCarry(x, x.playerId, { equip: "law-19" }), (x: GameState) => setCombatCarry(x, x.playerId, "draw"), (x: GameState) => prepareCombatFirearm(x, x.playerId, "t")]) { const o = r(s); if (!o.ok) throw new Error(o.reason); s = o.state; }
  return s;
}
/** Empties the gun at them from close up. */
function empty(s: GameState, g: Gunfight) { for (let t = 0; !g.over && shootAt(s, g, t, { clear: true, distance: 3, zone: "body" }); t += 1000); }

describe("a gun in somebody's face", () => {
  it("gets a different answer from different people, and the same one always has theirs or never", () => {
    const roll = dice(3), does = (kind: Stranger["kind"], about = calm) => people(kind).map((p) => atGunpoint(p, about, roll));
    const all = new Set([...does("resident"), ...does("blocks")]);
    expect([...all].sort()).toEqual(["folds", "reaches", "runs", "stands"]);
    for (const d of all) expect(REPLIES).toHaveProperty(`gun-${d}`);
    const share = (l: string[], w: string) => l.filter((d) => d === w).length / l.length;
    expect(share(does("blocks"), "reaches")).toBeGreaterThan(share(does("resident"), "reaches") + 0.1);
    expect(share(does("resident"), "runs")).toBeGreaterThan(0.2);
    // Nobody goes for theirs with the police looking, and friends make people braver.
    expect(share(does("blocks", { ...calm, watched: true }), "reaches")).toBe(0);
    expect(share(does("blocks", { ...calm, backed: 3 }), "folds")).toBeLessThan(share(does("blocks"), "folds"));
    for (const p of people("resident")) if (!carrying(p)) expect(shootsBack(p, () => 1)).toBe(false);
  });
  it("one round to the body never ends it, and every round is a real one out of the magazine", () => {
    const s = strapped(), g = newGunfight(people("blocks")[0], "reservoir", pulledGun(s, "reservoir")), had = firearmState(s.characters[s.playerId]).loaded;
    expect(had).toBeGreaterThan(5);
    empty(s, g);
    expect(g.yours.length).toBeGreaterThan(3);
    expect(firearmState(s.characters[s.playerId]).loaded).toBe(had - g.yours.length);
    const wall = newGunfight(people("blocks")[0], "reservoir", pulledGun(s, "reservoir"));
    shootAt(s, wall, 0, { clear: false, distance: 3, zone: "body" });
    expect(wall.them).toBe(100);
    // Holstered or empty fires nothing.
    expect(shootAt(newGame("Cousin", "south"), wall, 0, { clear: true, distance: 3, zone: "body" })).toBeNull();
  });
  it("shooting somebody follows you: the police, the hood, and their people for good", () => {
    let grudges = 0, died = 0;
    for (let i = 0; i < 60; i++) {
      const s = strapped();
      s.danger.rng = 1 + i * 7919;
      const g = newGunfight(people("blocks")[i], "reservoir", pulledGun(s, "reservoir"));
      expect(s.events.at(-1)!.world!.kind).toBe("crime");
      empty(s, g);
      if (!g.over) continue;
      if (g.over === "they-died") died++;
      const { grudge } = settleGunfight(s, g, () => 0);
      expect(s.events.some((e) => e.world?.kind === "violence" && e.actors[0] === s.playerId)).toBe(true);
      expect(standing(s, "reservoir").foul).toBeGreaterThanOrEqual(3);
      if (s.danger.conflicts.some((c) => c.lethal && c.participants.includes(grudge!) && c.participants.includes(s.playerId))) grudges++;
      deserialize(serialize(s));
    }
    expect(grudges).toBeGreaterThan(20);
    expect(died).toBeLessThan(grudges / 2);
  });
  it("they can put you down, and Survival decides it as it does in any shootout", () => {
    const s = strapped(), g = newGunfight(people("blocks")[3], "reservoir", pulledGun(s, "reservoir"));
    let first = 0;
    for (let t = 0; !g.over && t < 200_000; t += 1500) { g.rounds = 12; const r = shotAt(s, g, t, { clear: true, distance: 6 }); if (r?.hit && !first) first = g.you; }
    expect(first).toBeGreaterThan(0);
    expect(g.over).toBe("you-dropped");
    expect(["laying-low", "dead"]).toContain(s.characters[s.playerId].status);
    settleGunfight(s, g, () => 0);
    deserialize(serialize(s));
  });
});
