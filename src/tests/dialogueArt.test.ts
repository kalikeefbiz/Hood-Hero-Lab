import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { queryLocation } from "../city/LocationInteractions";
import {
  executeStreetConversationAction,
  queryStreetConversation,
} from "../city/StreetInteractions";
import type { EncounterInstance, GameState } from "../core/GameState";
import { newGame } from "../core/Simulation";
import { worldTime } from "../core/TimeSystem";
import { at } from "./robberyFixtures";
import { encounterDialogue } from "../presentation/Dialogue";
import {
  ANGELS_TRIO,
  CHARACTER_ART,
  characterArt,
  defaultExpression,
} from "../ui/characterArt";

const market = "reservoir.lil-jays";
const fresh = () => newGame("Playtest", "reservoir", 42, { openCity: true });
const observe = (state: GameState, nearbyCharacterIds: string[]) => ({
  time: worldTime(state),
  zone: "reservoir" as const,
  locationId: market,
  playerPresent: true,
  nearbyCharacterIds,
});

describe("live dialogue art data", () => {
  it("registers the approved shipped artwork by canonical character and supplies each default", () => {
    const state = fresh();
    const registry = Object.values(CHARACTER_ART).flatMap((entry) =>
      "path" in entry
        ? [entry.path]
        : Object.values(entry).map((art) => art.path),
    );
    const files = readdirSync("public/assets/characters", { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".webp"))
      .map((file) => `assets/characters/${file}`);
    expect([...registry, ANGELS_TRIO.path].sort()).toEqual(files.sort());

    for (const id of Object.keys(CHARACTER_ART)) {
      const view = queryStreetConversation(state, observe(state, [id]), id);
      expect(view.speaker).toMatchObject({
        characterId: id,
        expression: defaultExpression(id),
        portrait: characterArt(state, id),
      });
      expect(view.speaker?.portrait).toBeTruthy();
    }
    expect(characterArt(state, "quanny", "pleased")).toEqual(
      CHARACTER_ART.quanny.neutral,
    );
  });

  it("uses the current Quanny beat in both street and location views after a response", () => {
    let state = fresh();
    at(state, market);
    const street = () =>
      queryStreetConversation(state, observe(state, ["quanny"]), "quanny");
    const run = (
      command: ReturnType<typeof street>["actions"][number]["command"],
    ) => {
      const result = executeStreetConversationAction(
        state,
        observe(state, ["quanny"]),
        command,
      );
      expect(result.error).toBeNull();
      state = result.state;
    };
    run(
      street().actions.find(
        ({ command }) =>
          command.type === "location" && command.command.type === "meetQuanny",
      )!.command,
    );
    const before = street().actions.find(
      ({ command }) =>
        command.type === "location" &&
        command.command.responseId === "claim:unaffiliated",
    )!;
    expect(before.speaker?.portrait).toEqual(CHARACTER_ART.quanny.neutral);
    run(before.command);
    const prompt = street().prompts.find(({ kind }) => kind === "encounter")!;
    const location = queryLocation(state, {
      actorId: state.playerId,
      locationId: market,
      peopleHere: ["quanny"],
      time: worldTime(state),
    });
    expect(prompt.speaker?.portrait).toEqual(CHARACTER_ART.quanny.proposing);
    expect(prompt.speaker).toEqual(
      location.characters[0].prompts.find(({ kind }) => kind === "encounter")
        ?.speaker,
    );
    expect(prompt.actions[0].line).not.toBe(before.line);
  });

  it("switches speakers and clears portraits for an unillustrated contact or a departed speaker", () => {
    const state = fresh();
    const who = (id: string, people = ["quanny", "mr-lewis", "flacco"]) =>
      queryStreetConversation(state, observe(state, people), id);
    expect(who("quanny").speaker?.portrait).toEqual(
      CHARACTER_ART.quanny.neutral,
    );
    expect(who("mr-lewis").speaker).toMatchObject({
      characterId: "mr-lewis",
      portrait: null,
    });
    expect(
      who("mr-lewis").actions.find(({ label }) =>
        label.includes("Deliver groceries"),
      )?.speaker?.portrait,
    ).toBeNull();
    expect(who("flacco").speaker?.portrait).toEqual(
      CHARACTER_ART.flacco.neutral,
    );
    expect(who("flacco", []).speaker).toBeNull();
  });

  it.each([
    ["hostile", "dizzy"],
    ["discount", "joker"],
    ["buster", "babycanon"],
    ["nonfactor", "dizzy"],
  ] as const)(
    "keeps %s group art distinct from the actual speaker",
    (aftermath, id) => {
      const state = fresh();
      state.streetLife!.aftermath = aftermath;
      const talk = encounterDialogue(state, {
        definitionId: "trio-aftermath",
        participants: ["babycanon", "dizzy", "joker"],
      } as EncounterInstance);
      expect(talk.speaker).toMatchObject({
        characterId: id,
        portrait: CHARACTER_ART[id],
      });
      expect(talk.groupPortrait).toEqual(ANGELS_TRIO);
    },
  );

  it("keeps Mega's chain continuity when resolving authored close-ups", () => {
    const state = newGame("Playtest", "reservoir");
    const talk = () =>
      encounterDialogue(state, {
        definitionId: "life-reliable",
        participants: ["mega"],
      } as EncounterInstance);
    expect(talk().speaker?.portrait).toEqual(CHARACTER_ART.mega.missing);
    state.properties.chains.possession = { kind: "character", id: "mega" };
    expect(talk().speaker?.portrait).toEqual(CHARACTER_ART.mega.pleased);
  });
});
