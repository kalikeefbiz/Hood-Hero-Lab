import { describe, expect, it } from "vitest";
import { CYCLE_MS } from "../content/worldClock";
import { record } from "../core/EventLog";
import { random } from "../core/Random";
import { advanceActiveTime, advanceDay } from "../core/TimeSystem";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { worldCharacterStatus } from "../systems/CharacterAvailability";
import {
  buyCombatAmmo,
  combatTime,
  firearmState,
  observeCombat,
  prepareCombatFirearm,
  queryCombat,
  setCombatCarry,
  startCombat,
  submitCombatIntent,
  type CombatResult,
  type CombatStart,
} from "../systems/Combat";
import { addGrievance, hospitalStay } from "../systems/Danger";
import { gain, receivePhysical } from "../systems/Inventory";
import { skillsOf } from "../systems/Skills";
import { base } from "./robberyFixtures";

const player = "player",
  npc = "quanny",
  seller = "dizzy";

function ok(result: CombatResult) {
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function frame(s: ReturnType<typeof base>, present = [player, npc]) {
  return { at: combatTime(s), zone: "reservoir" as const, present };
}

function setup() {
  const s = base();
  for (const id of [player, npc])
    skillsOf(s.characters[id]).milestones.certified = 1;
  const event = record(s, "risk", "Fixture conflict", [player, npc]);
  addGrievance(s, player, npc, "Fixture conflict", event.id, 85, true);
  s.ap = 2;
  return s;
}

function armed(s: ReturnType<typeof setup>, actor: string, rounds = 0) {
  expect(receivePhysical(s, actor, gain("law-19"))).toBeNull();
  if (rounds)
    expect(receivePhysical(s, actor, gain("combat-ammo", rounds))).toBeNull();
  s = ok(setCombatCarry(s, actor, { equip: "law-19" }));
  return ok(setCombatCarry(s, actor, "draw"));
}

const attack: CombatStart = {
  requestId: "offense",
  mode: "offensive",
  attackers: [player],
  defenders: [npc],
};
const defend: CombatStart = {
  requestId: "ambush",
  mode: "defensive",
  attackers: [npc],
  defenders: [player],
};

const start = (s: ReturnType<typeof setup>, request = attack) => {
  const result = startCombat(s, player, request, {
    ...frame(s),
    ...(request.mode === "defensive"
      ? { ambush: { attackerId: npc, defenderId: player } }
      : {}),
  });
  return { state: ok(result), id: result.ok ? result.encounterId! : "" };
};

function intent(
  s: ReturnType<typeof setup>,
  encounterId: string,
  actorId: string,
  id: string,
  kind: "fire" | "reload",
  targetId: string | null = null,
) {
  return submitCombatIntent(s, actorId, { kind, id, encounterId }, frame(s), {
    actorId,
    targetId,
    quality: 1,
  });
}

/** Everybody already shot up in this encounter, so the next round to the body puts them down. */
function hurt(s: ReturnType<typeof setup>, encounterId: string, on: string, by: string) {
  const e = s.combat!.encounters.find((x) => x.id === encounterId)!;
  const event = record(s, "risk", "Fixture hit", [by, on], [], { world: { kind: "violence", sourceEventId: e.id } });
  e.actions.push({ id: "fixture-hit", actorId: by, kind: "fire", at: e.startedAt, eventId: event.id, hit: { on, zone: "head", damage: 90 } });
  s.cycleElapsedMs += 400;
  return s;
}

/** Pick saved Danger state so the first roll hits and the second hospitals/kills. */
function fixedHit(s: ReturnType<typeof setup>, fatal = false) {
  for (let seed = 0; ; seed++) {
    const stream = { rng: seed };
    if (
      random(stream) < 0.6 &&
      (fatal ? random(stream) < 0.03 : random(stream) > 0.12)
    ) {
      s.danger.rng = seed;
      return;
    }
  }
}

describe("CCJ-01A combat authority", () => {
  it("commits AP once and persists start deduplication", () => {
    const s = setup();
    const { state, id } = start(s);
    expect(s.ap).toBe(2);
    expect(state.ap).toBe(1);
    expect(queryCombat(state, id)?.active).toBe(true);
    const restored = deserialize(serialize(state));
    const replay = startCombat(restored, player, attack, frame(restored));
    expect(replay).toMatchObject({ ok: false, state: { ap: 1 } });
    expect(replay.state).toBe(restored);
  });

  it("rejects unsupported crime, spoofed source, missing presence, stale frames and insufficient AP", () => {
    const s = setup();
    expect(startCombat(s, npc, attack, frame(s)).ok).toBe(false);
    expect(startCombat(s, player, attack, frame(s, [player])).ok).toBe(false);
    expect(startCombat(s, player, attack, { ...frame(s), at: 0 }).ok).toBe(
      false,
    );
    s.danger.conflicts = [];
    expect(startCombat(s, player, attack, frame(s)).ok).toBe(false);
    const noAP = setup();
    noAP.ap = 0;
    expect(startCombat(noAP, player, attack, frame(noAP)).ok).toBe(false);
  });

  it("opens a defensive ambush with zero defender AP and permits ordinary escape", () => {
    let s = armed(armed(setup(), player), npc, 6);
    s = ok(prepareCombatFirearm(s, npc, "prepare"));
    s.ap = 0;
    const { state, id } = start(s, defend);
    expect(state.ap).toBe(0);
    expect(state.characters[npc].lastActionDay).toBe(state.day);
    expect(firearmState(state.characters[player]).drawn).toBe(false);
    const escaped = ok(
      observeCombat(state, id, {
        ...frame(state, [npc]),
        departed: [player],
      }),
    );
    expect(queryCombat(escaped, id)?.encounter.outcome).toMatchObject({
      reason: "separated",
      achieved: true,
    });
  });

  it("rejects an ambush without a verified threat and allows an unarmed defender to escape", () => {
    const s = ok(prepareCombatFirearm(armed(setup(), npc, 1), npc, "prepare"));
    s.ap = 0;
    expect(startCombat(s, player, defend, frame(s)).ok).toBe(false);
    const { state, id } = start(s, defend);
    expect(intent(state, id, player, "unarmed", "fire", npc).ok).toBe(false);
    const escaped = ok(
      observeCombat(state, id, {
        ...frame(state, [npc]),
        departed: [player],
      }),
    );
    expect(queryCombat(escaped, id)?.encounter.outcome?.achieved).toBe(true);
  });

  it("can achieve the offensive objective while another opposing participant remains active", () => {
    const s = ok(
      prepareCombatFirearm(armed(setup(), player, 1), player, "prepare"),
    );
    const ally = "baby-reek";
    fixedHit(s);
    const opened = startCombat(
      s,
      player,
      { ...attack, defenders: [npc, ally] },
      frame(s, [player, npc, ally]),
    );
    const state = ok(opened);
    const id = opened.ok ? opened.encounterId! : "";
    hurt(state, id, npc, player);
    const outcome = ok(
      intent(state, id, player, "objective-shot", "fire", npc),
    );
    expect(queryCombat(outcome, id)?.encounter.outcome?.achieved).toBe(true);
    expect(worldCharacterStatus(outcome, outcome.characters[ally])).toBe(
      "active",
    );
  });

  it("keeps carrying and loading separate from authorization", () => {
    let s = armed(setup(), player, 2);
    s = ok(prepareCombatFirearm(s, player, "load"));
    expect(firearmState(s.characters[player])).toMatchObject({
      drawn: true,
      loaded: 2,
      reserve: 0,
    });
    expect(intent(s, "none", player, "unauthorized", "fire", npc).ok).toBe(
      false,
    );
    expect(prepareCombatFirearm(s, player, "load").ok).toBe(false);
  });

  it.each([player, npc])(
    "enforces weapon and ammunition rules for %s",
    (actor) => {
      const initial = start(setup());
      expect(intent(initial.state, initial.id, actor, "bare", "fire").ok).toBe(
        false,
      );
      let { state, id } = start(armed(setup(), actor, 1));
      expect(intent(state, id, actor, "empty", "fire").ok).toBe(false);
      state = ok(intent(state, id, actor, "reload", "reload"));
      expect(firearmState(state.characters[actor])).toMatchObject({
        loaded: 1,
        reserve: 0,
      });
      state = advanceActiveTime(state, 400);
      expect(intent(state, id, actor, "no-reserve", "reload").ok).toBe(false);
      state = ok(intent(state, id, actor, "shot", "fire"));
      expect(firearmState(state.characters[actor]).loaded).toBe(0);
      state = deserialize(serialize(advanceActiveTime(state, 400)));
      expect(intent(state, id, actor, "empty-again", "fire").ok).toBe(false);
      expect(intent(state, id, actor, "shot", "fire")).toMatchObject({
        ok: false,
        reason: "Invalid or duplicate combat action.",
      });
    },
  );

  it("expires through the world clock with survivors and an incomplete objective", () => {
    const { state, id } = start(armed(setup(), player, 2), {
      ...attack,
      durationMs: 10_000,
    });
    const before = advanceActiveTime(state, 9999);
    expect(queryCombat(before, id)?.active).toBe(true);
    const after = advanceActiveTime(before, 1);
    expect(queryCombat(after, id)?.encounter.outcome).toMatchObject({
      reason: "expired",
      achieved: false,
    });
    expect(queryCombat(state, id)?.active).toBe(true);
    expect(intent(after, id, player, "late", "fire").ok).toBe(false);
    expect(["player", npc].map((x) => after.characters[x].status)).toEqual([
      "active",
      "active",
    ]);
  });

  it("ends at the configured offset when the window crosses dawn", () => {
    const s = setup();
    s.cycleElapsedMs = CYCLE_MS - 500;
    const { state, id } = start(s);
    expect(queryCombat(advanceActiveTime(state, 29_999), id)?.active).toBe(
      true,
    );
    const after = advanceActiveTime(state, 30_000);
    expect(after.day).toBe(s.day + 1);
    expect(queryCombat(after, id)?.encounter.outcome?.reason).toBe("expired");
  });

  it("persists an NPC admission, the objective and remaining ammo, then recovers through dawn", () => {
    let s = armed(setup(), player, 9);
    s = ok(prepareCombatFirearm(s, player, "prepare"));
    fixedHit(s);
    const { state, id } = start(s);
    hurt(state, id, npc, player);
    const shot = ok(intent(state, id, player, "injury", "fire", npc));
    const restored = deserialize(serialize(shot));
    expect(queryCombat(restored, id)?.encounter.outcome).toMatchObject({
      reason: "objective",
      achieved: true,
    });
    expect(firearmState(restored.characters[player])).toMatchObject({
      drawn: true,
      loaded: 5,
      reserve: 3,
    });
    expect(worldCharacterStatus(restored, restored.characters[npc])).toBe(
      "hospitalized",
    );
    expect(intent(restored, id, player, "injury", "fire", npc).state).toBe(
      restored,
    );
    let recovered = restored;
    for (let i = 0; i < 5; i++) recovered = advanceDay(recovered);
    expect(recovered.characters[npc].hospitalizationEventId).toBeUndefined();
  });

  it("uses existing player admission and campaign death paths", () => {
    for (const fatal of [false, true]) {
      const s = ok(
        prepareCombatFirearm(armed(setup(), npc, 1), npc, "prepare"),
      );
      fixedHit(s, fatal);
      const { state, id } = start(s, defend);
      hurt(state, id, player, npc);
      const shot = deserialize(
        serialize(ok(intent(state, id, npc, "injury", "fire", player))),
      );
      expect(worldCharacterStatus(shot, shot.characters[player])).toBe(
        fatal ? "dead" : "hospitalized",
      );
      expect(shot.ap).toBe(0);
      if (fatal) expect(shot.end).toBe("killed");
      else expect(hospitalStay(shot)?.kind).toBe("shooting");
    }
  });

  it("purchases reserve through an existing contact and rejects duplicate charges", () => {
    const s = armed(setup(), player);
    const purchase = (state: typeof s) =>
      buyCombatAmmo(
        state,
        player,
        seller,
        8,
        "purchase",
        frame(state, [player, seller]),
      );
    const state = ok(purchase(s));
    expect(state.characters[player].wallet.clean).toBe(
      s.characters[player].wallet.clean - 24,
    );
    expect(firearmState(state.characters[player]).reserve).toBe(8);
    const restored = deserialize(serialize(state));
    expect(purchase(restored).state).toBe(restored);
  });
});
