// The combat test range drives CCJ through an isolated fixture: every decision is CCJ's, and the
// range never reads or writes storage.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CombatRange, RANGE_OPPONENTS } from "../strip/combatRange";

describe("combat range fixture (CCJ host adapter)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("never touches storage", () => {
    const touch = vi.fn();
    vi.stubGlobal("localStorage", { getItem: touch, setItem: touch, removeItem: touch, clear: touch, key: touch, length: 0 });
    const r = new CombatRange();
    r.equip("law-19"); r.draw(); r.reload(); r.startDrill("contact-blips"); r.fire("contact-blips");
    expect(touch).not.toHaveBeenCalled();
  });

  it("selects canonical weapons through setCombatCarry; switching puts the drawn one away (CCJ)", () => {
    const r = new CombatRange();
    expect(r.firearm.equipped).toBeNull();
    expect(r.equip("law-19-switch").ok).toBe(true);
    expect(r.firearm).toMatchObject({ equipped: "law-19-switch", capacity: 18, loaded: 0, reserve: 36 });
    expect(r.draw().ok).toBe(true);
    expect(r.equip("arp").ok).toBe(true);
    expect(r.firearm.drawn).toBe(false);
    expect(r.firearm.capacity).toBe(10);
  });

  it("fires only inside CCJ-authorized drills; ammo, reloads and hits are CCJ's", () => {
    const r = new CombatRange();
    r.equip("law-19"); r.draw();
    expect(r.reload().ok).toBe(true); // between encounters: prepareCombatFirearm
    expect(r.firearm).toMatchObject({ loaded: 6, reserve: 30 });
    expect(r.fire("contact-blips").ok).toBe(false); // no live authorization
    expect(r.firearm.loaded).toBe(6);
    const ap = r.state.ap;
    expect(r.startDrill("contact-muds").ok).toBe(true);
    expect(r.state.ap).toBe(ap - 1);
    expect(r.live).toBe(true);
    expect(r.fire("contact-blips").ok).toBe(false); // not in this encounter
    expect(r.firearm.loaded).toBe(6);
    const miss = r.fire(null);
    expect(miss.ok).toBe(true);
    expect(miss.hit).toBe(false);
    expect(r.firearm.loaded).toBe(5);
    expect(r.fire(null).ok).toBe(false); // CCJ's action spacing
    r.advance(500);
    expect(r.reload().ok).toBe(true); // in-encounter reload intent
    expect(r.firearm).toMatchObject({ loaded: 6, reserve: 29 });
    let hits = 0;
    for (let i = 0; i < 6 && r.live; i++) { r.advance(500); hits += Number(r.fire("contact-muds").hit); }
    if (hits < 4) expect(r.status("contact-muds")).toBe("active");
    else {
      expect(r.status("contact-muds")).not.toBe("active");
      expect(r.live).toBe(false);
      expect(r.standing()).not.toContain("contact-muds");
    }
  });

  it("drills expire on the campaign clock", () => {
    const r = new CombatRange();
    r.equip("law-19"); r.draw(); r.reload();
    r.startDrill(RANGE_OPPONENTS[0]);
    r.advance(31_000);
    expect(r.live).toBe(false);
    expect(r.fire(RANGE_OPPONENTS[0]).ok).toBe(false);
  });
});
