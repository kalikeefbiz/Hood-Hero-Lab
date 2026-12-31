import { describe, expect, it } from "vitest";
import { record } from "../core/EventLog";
import { advanceActiveTime } from "../core/TimeSystem";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { FULL, GUNS, burst, damage, steadiness } from "../systems/Ballistics";
import { combatTime, prepareCombatFirearm, queryCombat, setCombatCarry, startCombat, submitCombatIntent } from "../systems/Combat";
import { healthIn } from "../systems/CombatState";
import { addGrievance } from "../systems/Danger";
import { EQUIPMENT, type EquipmentId } from "../systems/Equipment";
import { gain, receivePhysical } from "../systems/Inventory";
import { skillsOf } from "../systems/Skills";
import { zoneAt } from "../strip/combat";
import { DISTRICT_FRAMES } from "../strip/cityGeography";
import { base } from "./robberyFixtures";

const player = "player", npc = "quanny";
/** The player with this gun, loaded, in a shootout with Quanny. */
function shootout(gun: EquipmentId, seed: number) {
  let s = base();
  for (const id of [player, npc]) skillsOf(s.characters[id]).milestones.certified = 1;
  const p = skillsOf(s.characters[player]);
  p.xp.combat = 6000; p.milestones.violentSuccess = 12;
  addGrievance(s, player, npc, "Fixture", record(s, "risk", "Fixture", [player, npc]).id, 85, true);
  s.ap = 2;
  s.danger.rng = seed;
  receivePhysical(s, player, gain(gun)); receivePhysical(s, player, gain("combat-ammo", EQUIPMENT[gun].capacity));
  for (const how of [{ equip: gun }, "draw"] as const) { const r = setCombatCarry(s, player, how); if (!r.ok) throw new Error(r.reason); s = r.state; }
  const r = prepareCombatFirearm(s, player, "load"); if (!r.ok) throw new Error(r.reason); s = r.state;
  const frame = { at: combatTime(s), zone: "reservoir" as const, present: [player, npc] };
  const go = startCombat(s, player, { requestId: "x", mode: "offensive", attackers: [player], defenders: [npc] }, frame);
  if (!go.ok) throw new Error(go.reason);
  return { state: go.state, id: go.encounterId! };
}
function empty(gun: EquipmentId, seed: number, zone: "body" | "head", distance = 7) {
  let { state, id } = shootout(gun, seed);
  let landed = 0, fired = 0, down = false;
  while (!down && fired < EQUIPMENT[gun].capacity) {
    const r = submitCombatIntent(state, player, { kind: "fire", id: `s${fired}`, encounterId: id }, { at: combatTime(state), zone: "reservoir", present: [player, npc] }, { actorId: player, targetId: npc, quality: 1, zone, distance });
    if (!r.ok) throw new Error(r.reason);
    fired++; if (r.shot) { landed++; down = r.shot.down; }
    state = down ? r.state : advanceActiveTime(r.state, GUNS[gun].every);
  }
  return { state, id, landed, fired, down };
}
const seeds = Array.from({ length: 60 }, (_, i) => i * 101 + 7), guns = Object.keys(GUNS) as EquipmentId[];

describe("guns", () => {
  it("nobody goes down to one round in the body, from anything", () => {
    for (const gun of guns) {
      expect(damage(GUNS[gun], "body", 0)).toBeLessThan(FULL / 2);
      expect(damage(GUNS[gun], "head", 0)).toBeGreaterThan(damage(GUNS[gun], "body", 0) * 2);
      for (const seed of seeds) { const r = empty(gun, seed, "body"); if (r.down) expect(r.landed).toBeGreaterThan(2); }
    }
  });
  it("each one is its own gun: the switch is fast and wild, the ARP hits hardest and reaches", () => {
    const { "law-19": law, "law-19-switch": auto, arp } = GUNS;
    expect(auto.body).toBe(law.body);
    expect(auto.every).toBeLessThan(law.every / 3);
    expect(steadiness(auto, 8, 6, "body")).toBeLessThan(steadiness(law, 8, 6, "body") / 2);
    expect(arp.body).toBeGreaterThan(law.body);
    expect(steadiness(arp, 24, 0, "body")).toBeGreaterThan(steadiness(law, 24, 0, "body"));
    expect(burst([0, 100, 200, 2000, 2100], 2200)).toBe(2);
  });
  it("aiming at the head misses more and takes fewer", () => {
    const run = (zone: "body" | "head") => seeds.map((s) => empty("law-19-switch", s, zone)), sum = (r: ReturnType<typeof run>, k: "landed" | "fired") => r.reduce((n, x) => n + x[k], 0);
    const head = run("head"), body = run("body");
    expect(sum(head, "landed") / sum(head, "fired")).toBeLessThan(sum(body, "landed") / sum(body, "fired"));
    for (const r of head) if (r.down) expect(r.landed).toBe(2);
  });
  it("never kills anybody with a name, and keeps what they had left through a save", () => {
    let downs = 0;
    for (const seed of seeds) {
      const r = empty("arp", seed, "body");
      expect(r.state.characters[npc].status).not.toBe("dead");
      if (!r.down) continue;
      downs++;
      const e = queryCombat(deserialize(serialize(r.state)), r.id)!.encounter;
      expect(healthIn(e, npc)).toBe(0);
      expect(e.outcome).toMatchObject({ reason: "objective", achieved: true });
    }
    expect(downs).toBeGreaterThan(20);
  });
  it("files a shootout in the hood it happened in", () => {
    const middle = (id: keyof typeof DISTRICT_FRAMES) => { const b = DISTRICT_FRAMES[id].bounds; return zoneAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); };
    for (const id of ["reservoir", "nawf", "rio", "downtown", "south"] as const) expect(middle(id)).toBe(id);
    expect(middle("southwest")).toBe("south");
  });
});
