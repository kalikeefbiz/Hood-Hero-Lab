import { describe, expect, it } from "vitest";
import { newGame, registerReservoirResidents } from "../core/Simulation";
import { GAME_SAVE_VERSION, player, type GameState } from "../core/GameState";
import { advanceDay, worldTime } from "../core/TimeSystem";
import { character } from "../content/characters";
import { characterClassification } from "../content/characterInteractions";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { queryGangWorld } from "../systems/gang";
import {
  representative,
  promotionRequirements,
} from "../systems/gang/Authority";
import { connect, introductionCandidates } from "../systems/Relationships";
import { suppliers } from "../systems/StreetEconomy";
import {
  currentEncounter,
  dismissEncounter,
  openCrewConversation,
} from "../systems/EncounterLifecycle";
import {
  executeStreetConversationAction,
  queryStreetConversation,
  type StreetPresenceObservation,
  type StreetConversationCommand,
} from "../city/StreetInteractions";
import {
  executeLocationAction,
  queryLocation,
} from "../city/LocationInteractions";
import { at } from "./robberyFixtures";

const fresh = () =>
  newGame("Production", "reservoir", 2026, { openCity: true });
const court = "reservoir.lot-court";
const market = "reservoir.lil-jays";
const observe = (
  s: GameState,
  id: string,
  locationId?: string,
): StreetPresenceObservation => ({
  time: worldTime(s),
  zone: "reservoir",
  playerPresent: true,
  nearbyCharacterIds: [id],
  locationId,
});
const view = (s: GameState, id: string, locationId?: string) =>
  queryStreetConversation(s, observe(s, id, locationId), id);
const act = (
  s: GameState,
  type: StreetConversationCommand["type"],
  targetId = "ty-ty",
) => {
  const result = executeStreetConversationAction(s, observe(s, targetId), {
    type,
    targetId,
  } as StreetConversationCommand);
  expect(result.error).toBeNull();
  return result.state;
};

describe("canonical identity and disposable saves", () => {
  it("projects exactly the provisional eight Heroes independently of roles and preserves ordinary identities", () => {
    const s = fresh();
    expect(
      queryGangWorld(s)
        .characters.filter((c) => c.classification === "hero")
        .map((c) => c.id)
        .sort(),
    ).toEqual(
      [
        "mega",
        "flacco",
        "quanny",
        "mr-lewis",
        "pablo",
        "dizzy",
        "babycanon",
        "joker",
      ].sort(),
    );
    const ty = s.characters["ty-ty"];
    ty.authority = 100;
    ty.affiliation = "angels";
    ty.goals.push("stability");
    s.crew.members.push(ty.id);
    expect(queryGangWorld(s, [ty.id]).characters[0]).toMatchObject({
      classification: "ordinary",
      affiliation: "angels",
      rank: null,
    });
    for (const id of [
      "justice",
      "loco",
      "mookie",
      "unc-ray",
      "unregistered-future-character",
    ])
      expect(characterClassification(id)).toBe("ordinary");
    expect(s.factions.blocks.leaders).toEqual([]);
  });

  it("starts Reservoir players acquainted with Ty Ty and seeds only a limited Quanny tie", () => {
    const s = fresh();
    expect(s.characters["contact-blocks"]).toBeUndefined();
    expect(player(s).connections).toContain("ty-ty");
    expect(s.characters["ty-ty"].connections).toContain(s.playerId);
    expect(s.characters.quanny.connections).toContain("ty-ty");
    for (const [a, b] of [
      ["quanny", "ty-ty"],
      ["ty-ty", "quanny"],
    ]) {
      expect(s.characters[a].relationships[b]).toMatchObject({
        trust: 18,
        affection: 0,
        grievance: 0,
        history: [],
      });
    }
    const south = newGame("Visitor", "south", 2026, { openCity: true });
    expect(player(south).connections).not.toContain("ty-ty");
    expect(introductionCandidates(s, s.playerId, "ty-ty")).toContain("quanny");
    s.characters["ty-ty"].relationships.player.trust = 43;
    s.characters["ty-ty"].relationships.player.grievance = 12;
    const before = structuredClone(s);
    registerReservoirResidents(s);
    expect(s).toEqual(before);
    expect(deserialize(serialize(s))).toEqual(before);
  });

  it("keeps Quanny and Mega as suppliers, defers Mookie, and excludes a retired actor from projections", () => {
    const s = fresh();
    const supply = suppliers(s).map((c) => c.id);
    expect(supply).toContain("quanny");
    expect(supply).toContain("mega");
    expect(supply).not.toContain("ty-ty");
    expect(supply).not.toContain("mookie");
    expect(
      suppliers(s)
        .filter((c) => c.home === "reservoir")
        .map((c) => c.id),
    ).toEqual(["quanny"]);
    s.characters["contact-blocks"] = character(
      "contact-blocks",
      "Retired",
      "reservoir",
      "blocks",
      "Obsolete test actor",
    );
    expect(queryGangWorld(s, ["contact-blocks"]).characters).toEqual([]);
    expect(view(s, "contact-blocks").present).toBe(false);
  });

  it("rejects pre-cutoff saves and preserves the supported post-opening entry", () => {
    const s = fresh();
    expect(s.version).toBe(14);
    const old = JSON.parse(serialize(s));
    old.version = 13;
    old.state.version = 13;
    expect(() => deserialize(JSON.stringify(old))).toThrow(
      `version ${GAME_SAVE_VERSION}`,
    );
    expect(s.streetLife?.legacy).toBe(true);
    expect(s.streetLife?.lesson).toBe("complete");
    expect(Object.values(s.incidents)).toEqual([]);
    expect(deserialize(serialize(s)).streetLife).toEqual(s.streetLife);
  });
});

describe("shared authoritative character interaction contract", () => {
  it("makes greeting and opening queries free, repeatable and unable to establish a stranger relationship", () => {
    const s = fresh();
    const id = "miss-pat";
    at(s, court);
    const before = structuredClone(s);
    const street = view(s, id);
    expect(street.preferredPrompt).toBe("greet");
    expect(
      street.actions.find((a) => a.command.type === "contact")?.error,
    ).toMatch(/learn who|never met/);
    const context = {
      actorId: s.playerId,
      locationId: court,
      peopleHere: [id],
      time: worldTime(s),
    };
    expect(queryLocation(s, context).characters[0].preferredPrompt).toBe(
      "greet",
    );
    for (let count = 0; count < 3; count++) {
      expect(
        executeStreetConversationAction(s, observe(s, id), {
          type: "greet",
          targetId: id,
        }),
      ).toMatchObject({ state: s, error: null, eventIds: [] });
      expect(
        executeLocationAction(s, context, { type: "greet", targetId: id })
          .state,
      ).toBe(s);
    }
    expect(s).toEqual(before);
  });

  it("lets an ordinary contact build directed trust, make introductions, earn sponsorship and represent the organization", () => {
    let s = fresh();
    s = act(s, "introduce");
    expect(player(s).connections).toContain("big-riq");
    expect(player(s).connections).toContain("quanny");
    for (let count = 0; count < 5; count++) {
      if (s.ap < 1) {
        s = advanceDay(s);
        while (currentEncounter(s))
          s = dismissEncounter(s, currentEncounter(s)!.id);
      }
      s = act(s, "standing");
    }
    if (s.ap < 1) {
      s = advanceDay(s);
      while (currentEncounter(s))
        s = dismissEncounter(s, currentEncounter(s)!.id);
    }
    expect(
      s.characters["ty-ty"].relationships.player.trust,
    ).toBeGreaterThanOrEqual(35);
    expect(
      view(s, "ty-ty").actions.find((a) => a.command.type === "affiliate")
        ?.error,
    ).toBeNull();
    s = act(s, "affiliate");
    expect(player(s).affiliation).toBe("blocks");
    expect(representative(s, "reservoir")).toBe("ty-ty");
    expect(
      s.danger.recognition.some(
        (r) => r.source === "sponsorship" && r.observer === "ty-ty",
      ),
    ).toBe(true);
    expect(s.characters["ty-ty"].memories.length).toBeGreaterThan(0);
    expect(characterClassification("ty-ty")).toBe("ordinary");
    // Existing promotion gates still use this trusted, non-leader contact.
    s.day += 7;
    s.strategic.lastPromotionDay = s.day - 7;
    expect(promotionRequirements(s).missing).not.toContain(
      "The trust of whoever vouched for you",
    );
    expect(deserialize(serialize(s)).characters["ty-ty"]).toEqual(
      s.characters["ty-ty"],
    );
  });

  it("keeps ordinary residents eligible for the Set and existing authored cooperation", () => {
    let s = fresh();
    const id = "miss-pat";
    connect(s, s.playerId, id);
    s.characters[id].relationships.player.trust = 70;
    s.crew.capacity = 2;
    s = act(s, "recruit", id);
    expect(s.crew.members).toContain(id);
    expect(
      view(s, id).actions.some((a) => a.command.type === "socialize"),
    ).toBe(true);
    s = openCrewConversation(s, id);
    at(s, court);
    const current = view(s, id, court);
    expect(current.target?.classification).toBe("ordinary");
    expect(current.preferredPrompt).toBe("encounter");
    expect(current.error).toBeNull();
    const beforeQuery = structuredClone(s);
    const encounterAction = current.prompts.find((p) => p.kind === "encounter")!
      .actions[0];
    (encounterAction.interaction!.characterIds as string[]).length = 0;
    expect(s).toEqual(beforeQuery);
    const leave = current.actions.find(
      (a) =>
        a.command.type === "location" &&
        a.command.command.responseId === "leave",
    )!;
    expect(leave.error).toBeNull();
    const result = executeStreetConversationAction(
      s,
      observe(s, id, court),
      leave.command,
    );
    expect(result.error).toBeNull();
    expect(currentEncounter(result.state)).toBeUndefined();
  });

  it("uses registration for deeper topics, retains social validation, and rejects a forged ordinary menu action", () => {
    const s = fresh();
    const ordinary = view(s, "ty-ty");
    expect(ordinary.prompts.some((p) => p.kind === "conversation")).toBe(false);
    expect(ordinary.actions.some((a) => a.command.type === "socialize")).toBe(
      false,
    );
    const forged = executeStreetConversationAction(s, observe(s, "ty-ty"), {
      type: "socialize",
      targetId: "ty-ty",
    });
    expect(forged.state).toBe(s);
    expect(forged.error).toMatch(/isn’t a street/);
    const pablo = view(s, "pablo");
    expect(pablo.target?.classification).toBe("hero");
    expect(pablo.prompts.find((p) => p.kind === "conversation")).toMatchObject({
      available: false,
      error: expect.stringMatching(/Pablo/),
    });
    const original = s.characters["ty-ty"].relationships.player.trust;
    const next = act(s, "contact");
    expect(next.ap).toBe(s.ap - 1);
    expect(worldTime(next).minuteOfDay).toBe(worldTime(s).minuteOfDay + 15);
    expect(next.characters["ty-ty"].relationships.player.trust).toBeGreaterThan(
      original,
    );
  });

  it("reuses mapped business and authored scene commands with verified place and participants", () => {
    const s = fresh();
    at(s, market);
    const lewis = view(s, "mr-lewis", market);
    const delivery = lewis.actions.find(
      (a) =>
        a.command.type === "location" &&
        a.command.command.type === "lewisDelivery",
    )!;
    expect(delivery).toMatchObject({
      cost: { ap: 1 },
      timing: { durationMinutes: 60 },
      error: null,
    });
    expect(
      view(s, "mr-lewis", court).actions.some(
        (a) => a.interaction?.kind === "business",
      ),
    ).toBe(false);
    expect(
      executeStreetConversationAction(
        s,
        observe(s, "mr-lewis", court),
        delivery.command,
      ).error,
    ).not.toBeNull();
    const paid = executeStreetConversationAction(
      s,
      observe(s, "mr-lewis", market),
      delivery.command,
    );
    expect(paid.error).toBeNull();
    expect(
      paid.state.characters.player.wallet.clean - player(s).wallet.clean,
    ).toBe(38);
    expect(paid.state.ap).toBe(s.ap - 1);
    const meet = view(s, "quanny", market).actions.find(
      (a) =>
        a.command.type === "location" &&
        a.command.command.type === "meetQuanny",
    )!;
    const met = executeStreetConversationAction(
      s,
      observe(s, "quanny", market),
      meet.command,
    );
    expect(met.error).toBeNull();
    expect(met.state.ap).toBe(s.ap);
    expect(view(met.state, "quanny", market).preferredPrompt).toBe("encounter");
    expect(
      view(met.state, "unc-ray", market).actions.some(
        (a) => a.interaction?.kind === "business",
      ),
    ).toBe(false);
  });

  it("revalidates presence, time, status, directed unwillingness and locks on action execution", () => {
    const s = fresh();
    const id = "ty-ty";
    const observation = observe(s, id);
    const command = { type: "contact", targetId: id } as const;
    for (const bad of [
      { ...observation, nearbyCharacterIds: [] },
      { ...observation, playerPresent: false },
      { ...observation, time: { day: 0, minuteOfDay: 360 } },
    ]) {
      expect(executeStreetConversationAction(s, bad, command).state).toBe(s);
      expect(
        executeStreetConversationAction(s, bad, command).error,
      ).not.toBeNull();
    }
    for (const status of ["dead", "arrested", "laying-low"] as const) {
      const unavailable = structuredClone(s);
      unavailable.characters[id].status = status;
      expect(view(unavailable, id).preferredPrompt).toBeNull();
    }
    const angry = structuredClone(s);
    angry.characters[id].relationships.player.grievance = 80;
    expect(view(angry, id).error).toMatch(/don’t want/);
    expect(
      executeStreetConversationAction(angry, observe(angry, id), {
        type: "greet",
        targetId: id,
      }).state,
    ).toBe(angry);
    const locked = openCrewConversation(s, "flacco");
    expect(view(locked, id).error).toMatch(/active encounter/);
  });
});
