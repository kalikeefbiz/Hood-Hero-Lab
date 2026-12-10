import { afterEach, describe, expect, it, vi } from "vitest";
import { record } from "../core/EventLog";
import * as Random from "../core/Random";
import { advanceDay, recoverInHospital, serveSentence } from "../core/TimeSystem";
import { hospitalize, introductoryShooting, violence } from "../systems/Danger";
import { arrest } from "../systems/Incarceration";
import { injuryChip, playerCondition, releaseNotice } from "../strip/playerCondition";
import { newGame } from "./legacyGame";

// C4: the city's view of the player's own condition, built from D2's contracts
// (docs/PLAYER_STATE_CONTRACTS.md). It only repeats what the engine told the player.
afterEach(() => vi.restoreAllMocks());

const leaks = (v: unknown) => JSON.stringify(v);

describe("player condition in the city", () => {
  it("is null for a free player", () => {
    expect(playerCondition(newGame("Morgan", "south"))).toBeNull();
  });

  it("shows custody with the engine's arrest notice and release day, then the release notice", () => {
    const s = newGame("Morgan", "south");
    arrest(s, s.playerId, "witnessed incident", 2);
    const held = s.street.custody.find((r) => r.character === s.playerId)!;
    const v = playerCondition(s)!;
    expect(v.kind).toBe("custody");
    expect(v.told).toContain(`Release is set for day ${held.releaseDay}`);
    expect(v.status).toContain(`Release on day ${held.releaseDay}`);
    expect(v.action).toEqual({ kind: "serve", label: "Serve the time" });
    // Private sentencing inputs and ids never reach the view.
    expect(leaks(v)).not.toMatch(/custody-\d|prior|police|severity|evt|"id"/);

    const from = s.events.length;
    const out = serveSentence(s);
    expect(playerCondition(out)).toBeNull();
    expect(releaseNotice(out, "serve", from)).toContain("was released");
  });

  it("shows a hospital stay with the admission notice (days and bill), then the discharge notice", () => {
    const s = newGame("Morgan", "south");
    const cause = record(s, "risk", "Assault", [s.playerId]);
    hospitalize(s, "assault", cause.id);
    const v = playerCondition(s)!;
    expect(v.kind).toBe("hospital");
    expect(v.told).toContain("$180");
    expect(v.status).toContain(`Discharge on day ${s.day + 2}`);
    expect(v.action?.kind).toBe("recover");

    const from = s.events.length;
    const out = recoverInHospital(advanceDay(s));
    expect(playerCondition(out)).toBeNull();
    expect(releaseNotice(out, "recover", from)).toContain("out of the hospital");
  });

  it("shows a death as the end of this life, with no way through but the menu", () => {
    vi.spyOn(Random, "random").mockReturnValue(0);
    const s = newGame("Morgan", "south");
    violence(s, s.characters.flacco, undefined, true);
    const v = playerCondition(s)!;
    expect(v.kind).toBe("dead");
    expect(v.told).toContain("life ended");
    expect(v.action).toBeNull();
  });

  it("keeps a minor injury on the street, as a reminder of the AP it costs and until when", () => {
    vi.spyOn(Random, "random").mockReturnValue(0.5);
    const s = newGame("Morgan", "south");
    const e = record(s, "risk", "Gunfire", [s.playerId, "flacco"]);
    expect(introductoryShooting(s, s.characters.flacco, e.id)).toBe("minor");
    expect(playerCondition(s)).toBeNull();
    const until = s.danger.injuries[0].releaseDay;
    expect(injuryChip(s)?.text).toBe(`Hurt · 1 less AP a day until day ${until}`);
    // The engine told the player the same end day when it happened.
    expect(s.events.some((ev) => ev.observedBy.includes(s.playerId) && ev.text.includes(`${until}`))).toBe(true);
    const healed = advanceDay(advanceDay(s));
    expect(injuryChip(healed)).toBeNull();
  });
});
