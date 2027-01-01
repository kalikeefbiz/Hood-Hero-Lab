import { describe, expect, it } from "vitest";
import { StreetCrowdSim } from "../sim/streetCrowd";
import type { StreetCrowdContext } from "../sim/streetTypes";

// Claude's review of Stage 5 (#325, #326): the live simulation, not the ledger by itself.

const NAWF = { x: 79, z: -219 };
const at = (over: Partial<StreetCrowdContext> = {}): StreetCrowdContext =>
  ({ player: NAWF, seen: () => true, targetCount: 45, hourOfDay: 19, danger: null, day: 2, minuteOfDay: 19 * 60, ...over });

/** Runs until a situation is in this phase. */
function until(crowd: StreetCrowdSim, phase: string, dt = 1 / 30) {
  for (let i = 0; i < 300 / dt; i++) {
    crowd.step(dt, at());
    const s = crowd.getActiveSituation();
    if (s?.phase === phase) return s;
  }
  throw new Error(`no situation got to ${phase}`);
}

describe("stage 5 in the running street", () => {
  it("carries word on from the people who saw it", () => {
    const crowd = new StreetCrowdSim({ seed: 1 });
    for (let i = 0; i < 30 * 240; i++) crowd.step(1 / 30, at());
    const packets = crowd.wordLedger.getPackets().filter((p) => p.cause !== "gunfire");
    expect(packets.length).toBeGreaterThan(0);
    expect(packets.reduce((n, p) => n + p.hopCount, 0)).toBeGreaterThan(5);
  }, 60_000);

  it("lets everybody go when the player takes one of the two, and nobody jumps or stays in a fighting stance", () => {
    for (const seed of [1, 2, 3, 4]) {
      const crowd = new StreetCrowdSim({ seed });
      const sit = until(crowd, "escalating");
      for (let i = 0; i < 20; i++) crowd.step(1 / 60, at());
      const others = [sit.targetId, ...(crowd.getActiveSituation()?.peacemakerIds ?? []), ...(crowd.getActiveSituation()?.backerIds ?? [])];
      const me = crowd.getStreetPeople().find((p) => p.id === sit.instigatorId)!;
      expect(crowd.hold(me.id, { x: me.x, z: me.z, heading: 0 } as never)).toBe(true);
      expect(crowd.getActiveSituation()).toBeNull();
      const was = new Map(crowd.getStreetPeople().map((p) => [p.id, [p.x, p.z] as const]));
      for (let i = 0; i < 60 * 8; i++) {
        for (const p of crowd.step(1 / 60, at())) {
          const o = was.get(p.id);
          if (o) expect(Math.hypot(p.x - o[0], p.z - o[1]), `${p.id} jumped`).toBeLessThan(0.15);
          was.set(p.id, [p.x, p.z]);
        }
      }
      if (crowd.getActiveSituation()) continue;
      for (const p of crowd.getStreetPeople()) if (others.includes(p.id)) expect(p.act?.kind, `${p.id} is stuck`).not.toBe("fists");
    }
  }, 120_000);

  it("ends an argument at the first shot", () => {
    const crowd = new StreetCrowdSim({ seed: 2 });
    const sit = until(crowd, "escalating");
    crowd.step(1 / 60, at({ danger: { x: sit.x + 3, z: sit.z } }));
    expect(crowd.getActiveSituation()).toBeNull();
    for (let i = 0; i < 60; i++) crowd.step(1 / 60, at({ danger: { x: sit.x + 3, z: sit.z } }));
    const two = crowd.getStreetPeople().filter((p) => p.id === sit.instigatorId || p.id === sit.targetId);
    for (const p of two) expect(p.act?.kind).not.toBe("fists");
  }, 60_000);

  it("never gives two situations, or two shootings, the same number across a reload", () => {
    const a = new StreetCrowdSim({ seed: 5 });
    for (let i = 0; i < 30 * 200; i++) a.step(1 / 30, at());
    const last = a.getSituationRecords().at(-1)!;
    const records = Array.from({ length: 32 }, (_, i) => ({ ...last, id: `sit:2:${i + 20}` }));
    a.step(1 / 30, at({ danger: { x: 79, z: -212 } }));
    const b = new StreetCrowdSim({ seed: 6 });
    b.restoreSituationRecords(records);
    b.wordLedger.restore(a.wordLedger.serialize());
    expect(b.wordLedger.hasSeen("shots:2:1")).toBe(true);
    expect(b.wordLedger.hasSeen("shots:2:2")).toBe(false);
    for (let i = 0; i < 30 * 240; i++) b.step(1 / 30, at({ day: 4 }));
    const ids = b.getSituationRecords().map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.some((id) => Number(id.split(":")[2]) > 51)).toBe(true);
    b.step(1 / 30, at({ danger: { x: 79, z: -212 } }));
    expect(b.wordLedger.hasSeen("shots:2:2")).toBe(true);
  }, 90_000);

  it("only counts a named person as a witness when they could see it", () => {
    const crowd = new StreetCrowdSim({ seed: 1 });
    const sit = until(crowd, "escalating");
    const away = { id: "quanny", kind: "named" as const, x: sit.x + 8, z: sit.z, heading: Math.PI / 2 };
    for (let i = 0; i < 30 * 40 && crowd.getActiveSituation(); i++) crowd.step(1 / 30, at({ extraBodies: [away] }));
    const r = crowd.getSituationRecords().at(-1)!;
    expect(r.presentIds).toContain("quanny");
    expect(r.witnesses.map((w) => w.id)).not.toContain("quanny");
  }, 60_000);
});
