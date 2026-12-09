import { afterEach, describe, expect, it, vi } from "vitest";
import { moveTo } from "../board/presence";
import { BALANCE } from "../content/balance";
import { validateAction } from "../core/ActionEngine";
import { record } from "../core/EventLog";
import { player, type GameState } from "../core/GameState";
import * as Random from "../core/Random";
import { advanceDay, recoverInHospital, serveSentence } from "../core/TimeSystem";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { eventView } from "../presentation/PlayerInformation";
import { worldCharacterStatus } from "../systems/CharacterAvailability";
import { hospitalize, hospitalStay, introductoryShooting, violence } from "../systems/Danger";
import { arrest } from "../systems/Incarceration";
import { newGame } from "./legacyGame";

const gig = (s: GameState) => validateAction(s, { actor: s.playerId, type: "gig" });

afterEach(() => vi.restoreAllMocks());

describe("player consequences", () => {
  it("holds through the day before release, saves the sentence, and releases through normal dawn processing", () => {
    const s = newGame("Morgan", "south");
    const cause = record(s, "risk", "Witnessed incident", [s.playerId]);
    arrest(s, s.playerId, "witnessed incident", 2, cause.id);
    arrest(s, s.playerId, "duplicate");
    const playerCustody = s.street.custody.filter((r) => r.character === s.playerId);
    expect(playerCustody).toHaveLength(1);
    const [held] = playerCustody;
    expect(held).toMatchObject({ status: "held", arrestDay: s.day, releaseDay: s.day + 3 });
    expect(worldCharacterStatus(s, player(s))).toBe("incarcerated");
    expect(s.end).toBeNull();
    expect(gig(s)).toBe("Actor is not active");
    expect(moveTo(s, "nawf.deli")).toBe(s);
    const arrestEvent = s.events.find((e) => e.id === held.eventId)!;
    expect(arrestEvent.world).toMatchObject({ transition: "custody-start", sourceEventId: cause.id });
    const projected = eventView(s, arrestEvent);
    expect(projected?.text).toContain(`Release is set for day ${held.releaseDay}`);
    expect(projected).not.toHaveProperty("world");

    const firstDawn = advanceDay(deserialize(serialize(s)));
    expect(player(firstDawn).status).toBe("arrested");
    expect(eventView(firstDawn, firstDawn.events.at(-1)!)?.text).toContain("still in custody");
    const beforeRelease = advanceDay(firstDawn);
    expect(beforeRelease.street.custody.find((r) => r.id === held.id)?.status).toBe("held");

    const released = serveSentence(beforeRelease);
    expect(released.day).toBe(held.releaseDay);
    expect(released.street.custody.find((r) => r.id === held.id)?.status).toBe("released");
    expect(player(released).status).toBe("active");
    expect(released.ledger.filter((entry) => entry.reason === "Daily living expenses")).toHaveLength(3);
    const releaseEvent = released.events.find((e) => e.world?.transition === "custody-end")!;
    expect(releaseEvent.world?.sourceEventId).toBe(held.eventId);
    expect(eventView(released, releaseEvent)?.text).toContain("was released");
    expect(serveSentence(released)).toBe(released);
  });

  it("recovers from a minor injury at dawn without hospital admission", () => {
    vi.spyOn(Random, "random").mockReturnValue(0.5);
    const s = newGame("Morgan", "south");
    const npc = s.characters.flacco;
    const event = record(s, "risk", "Gunfire", [s.playerId, npc.id]);
    expect(introductoryShooting(s, npc, event.id)).toBe("minor");
    expect(hospitalStay(s)).toBeUndefined();
    expect(worldCharacterStatus(s, player(s))).toBe("active");
    expect(s.ap).toBe(BALANCE.dailyAP - 1);
    expect(s.danger.injuries[0]).toMatchObject({ severity: "minor", bill: 0, discharged: false });
    expect(recoverInHospital(s)).toBe(s);
    const recovering = advanceDay(s);
    expect(recovering.ap).toBe(BALANCE.dailyAP - 1);
    expect(recovering.danger.injuries[0].discharged).toBe(false);
    const recovered = advanceDay(recovering);
    expect(recovered.ap).toBe(BALANCE.dailyAP);
    expect(recovered.danger.injuries[0].discharged).toBe(true);
  });

  it("projects observed hospital admission and discharge and restores ordinary availability", () => {
    const s = newGame("Morgan", "south");
    const cause = record(s, "risk", "Assault", [s.playerId]);
    hospitalize(s, "assault", cause.id);
    hospitalize(s, "shooting", cause.id);
    expect(s.danger.injuries).toHaveLength(1);
    const stay = hospitalStay(s)!;
    expect(stay).toMatchObject({ releaseDay: s.day + 2, bill: 180, paid: 125 });
    expect(worldCharacterStatus(s, player(s))).toBe("hospitalized");
    expect(gig(s)).toContain("still in the hospital");
    expect(moveTo(s, "nawf.deli")).toBe(s);
    const admission = s.events.find((e) => e.world?.transition === "hospital-admission")!;
    expect(eventView(s, admission)?.text).toContain("$180");

    const next = advanceDay(s);
    expect(next.ap).toBe(0);
    expect(hospitalStay(next)).toBeDefined();
    const recovered = recoverInHospital(next);
    expect(recovered.day).toBe(stay.releaseDay);
    expect(worldCharacterStatus(recovered, player(recovered))).toBe("active");
    expect(hospitalStay(recovered)).toBeUndefined();
    const discharge = recovered.events.find((e) => e.world?.transition === "hospital-discharge")!;
    expect(eventView(recovered, discharge)?.text).toContain("out of the hospital");
  });

  it("finalizes fatal violence and preserves the terminal state across a save", () => {
    vi.spyOn(Random, "random").mockReturnValue(0);
    const s = newGame("Morgan", "south");
    violence(s, s.characters.flacco, undefined, true);
    expect(player(s).status).toBe("dead");
    expect(s.ap).toBe(0);
    expect(s.end).toBe("killed");
    expect(s.strategic.ending).toMatchObject({ kind: "killed", day: s.day });
    const loaded = deserialize(serialize(s));
    expect(worldCharacterStatus(loaded, player(loaded))).toBe("dead");
    const ending = loaded.events.find((e) => e.id === loaded.strategic.ending!.eventId)!;
    expect(eventView(loaded, ending)?.text).toContain("life ended");
    expect(advanceDay(loaded).day).toBe(loaded.day);
    expect(gig(loaded)).toBe("This story has ended");
    expect(moveTo(loaded, "nawf.deli")).toBe(loaded);
  });
});
