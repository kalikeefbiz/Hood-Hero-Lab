// What the walkable city says about The Chains (src/strip/story/chains.ts), played through the same
// session the city uses: every ending is reached with the engine's own responses, never forced.
import { describe, expect, it } from "vitest";
import { SOUTHSIDE_RESIDENTS } from "../content/southsideResidents";
import { cash } from "../core/GameState";
import { anchorById } from "../strip/anchors";
import { clearScenes, doTheMove } from "./chainsFixtures";
import { MOVING_ITEMS, finishMove, handleItem } from "../systems/MovingJob";
import { PreviewSession } from "../strip/previewSession";
import { chainsEnding, chainsOpen, openingMessage, openingObjective, storyWord } from "../strip/story/chains";

const TOWERS = "south.towers";

function start(seed = 2026) {
  let people = ["mega"], place = TOWERS, person = "mega";
  const session = new PreviewSession({ peopleAt: () => people }, { mode: "sandbox", seed });
  session.arrive(anchorById(TOWERS)!);
  const look = () => session.observe(people, place, person);
  const press = (match: (command: { type: string; responseId?: string }) => boolean) => {
    const offered = session.talk(look(), person).actions.find(
      ({ command, error }) => !error && command.type === "location" && match(command.command),
    );
    if (!offered) return false;
    const result = session.say(look(), offered.command);
    if (result.error) throw new Error(result.error);
    session.resetConversation();
    return true;
  };
  /** Choose one of Mega's responses, face to face, or of whoever you walked up to with `meet`, continuing the conversation if it was put down. */
  const say = (responseId: string) => {
    const choose = () => press((c) => c.type === "respondEncounter" && c.responseId === responseId);
    if (choose()) return;
    press((c) => c.type === "openEncounter");
    if (!choose()) throw new Error(`${person} doesn't offer "${responseId}"`);
  };
  const nextDay = () => session.nextDay();
  /** Walk up to somebody else. Chance encounters on the way are put aside. */
  const meet = (id: string, where: string) => {
    person = id; place = where; people = [id];
    session.arrive(anchorById(where)!);
    session.devApply((s) => { Object.assign(s, clearScenes(s)); });
  };
  const objective = () => openingObjective(session.state);
  return { session, say, press, nextDay, meet, objective };
}

describe("The Chains in the walkable city", () => {
  it("opens with Mega's own message and sends the player to find him", () => {
    const { session } = start();
    expect(openingMessage(session.state)).toContain("$1,250");
    expect(openingMessage(session.state)).not.toMatch(/[“”]/);
    expect(openingObjective(session.state)).toMatchObject({ key: "find", characterId: "mega", anchorId: TOWERS });
    expect(chainsEnding(session.state)).toBeNull();
  });

  it("always lets Mega make his request first, on every seed", () => {
    for (let seed = 1; seed <= 60; seed++) start(seed).say("promise");
  });

  it("says nothing in an open city, which has no opening", () => {
    const { state } = new PreviewSession({ peopleAt: () => [] }, { mode: "sandbox", openCity: true });
    expect(chainsOpen(state)).toBe(false);
    expect(openingMessage(state)).toBeNull();
    expect(openingObjective(state)).toBeNull();
    expect(chainsEnding(state)).toBeNull();
  });

  it("fills Day 1 with asking around, and says nothing until the player has given their word", () => {
    const { session, say, press, meet, objective } = start();
    expect(storyWord(session.state)).toEqual([]);
    say("promise");
    const word = storyWord(session.state);
    expect(word.map((w) => w.kind)).toEqual(["notice", "text"]);
    expect(word[0].text).toMatch(/Dizzy, Baby Canon and Joker are from the East Side/);
    expect(word[1].text).toMatch(/Link with me tomorrow/);
    expect(objective()).toMatchObject({ key: "ask", rest: true });
    expect(objective()!.detail).not.toContain("courtyard");
    const nique = SOUTHSIDE_RESIDENTS.find((r) => r.word === "spot")!;
    meet(nique.id, nique.place);
    expect(press((c) => c.type === "askAround")).toBe(true);
    expect(objective()).toMatchObject({ key: "free:work", rest: true, anchorId: "south.food-mart" });
    expect(objective()!.detail).toContain("courtyard apartments");
  });

  it("follows Flacco on Day 2, then the money, then Joker, then the chain home", () => {
    const { session, say, nextDay, meet, objective } = start();
    say("promise");
    nextDay();
    expect(objective()).toMatchObject({ key: "flacco", characterId: "flacco", anchorId: "south.the-lot" });
    meet("flacco", "south.the-lot");
    say("work");
    expect(objective()).toMatchObject({ key: "move", title: "Load Unc’s truck: 0 of 12" });
    session.devApply((s) => { handleItem(s, "tv", "flacco", "tossed"); });
    expect(objective()).toMatchObject({ title: "Load Unc’s truck: 1 of 12", detail: "1 broken. You’re both down to $110." });
    session.devApply((s) => { for (const { id } of MOVING_ITEMS) handleItem(s, id, "player", "placed"); });
    expect(objective()).toMatchObject({ key: "move:pay", detail: "$110 each, after $10 for what broke." });
    session.devApply((s) => finishMove(s));
    expect(objective()).toMatchObject({ key: "restock", characterId: "mega" });
    session.devApply((s) => { s.streetLife!.lesson = "complete"; });
    expect(objective()).toMatchObject({ key: "meet", characterId: "joker", anchorId: "rio.courtyard" });
    meet("joker", "rio.courtyard");
    say("negotiate");
    const asked = session.state.incidents["the-chains"].demand;
    session.devApply((s) => { s.characters[s.playerId].wallet = { clean: asked - 40, illicit: 0 }; });
    expect(objective()).toMatchObject({ key: "earn", title: "Come up with $40 more" });
    session.devApply((s) => { s.characters[s.playerId].wallet.clean = asked; });
    expect(objective()).toMatchObject({ key: "settle", characterId: "joker" });
    say("buyback");
    expect(cash(session.player)).toBe(0);
    expect(objective()).toMatchObject({ key: "deliver", characterId: "mega", anchorId: "south.court" });
    expect(chainsEnding(session.state)).toBeNull();
    meet("mega", "south.court");
    say("acknowledge");
    const end = chainsEnding(session.state)!;
    expect(end.tone).toBe("kept");
    expect(end.facts).toContain(asked < 1250 ? "You paid $900, down from $1,250" : "You paid $1,250");
    expect(end.facts).toContain("You kept your word");
    expect(objective()).toBeNull();
  });

  it("carries on after a refusal: Mega handles it, and Flacco still brings the work", () => {
    const { session, say, nextDay, meet, objective } = start();
    say("decline");
    expect(objective()).toMatchObject({ key: "outcome", title: "Hear Cuzzo out" });
    say("acknowledge");
    const end = chainsEnding(session.state)!;
    expect(end).toMatchObject({ tone: "lost", title: "Cuzzo’s on his own" });
    expect(end.facts).toContain("You turned Cuzzo down");
    expect(storyWord(session.state).map((w) => w.kind)).toEqual(["text"]);
    expect(objective()).toMatchObject({ key: "free:work", rest: true });
    nextDay();
    expect(objective()?.key).toBe("flacco");
    meet("flacco", "south.the-lot");
    say("work");
    session.devApply((s) => { Object.assign(s, doTheMove(s)); });
    expect(objective()?.key).toBe("restock");
  });

  it("is lost with a broken word when the days run out", () => {
    const { session, say, nextDay } = start();
    say("promise");
    for (let d = 0; d < 8; d++) nextDay();
    say("acknowledge");
    const end = chainsEnding(session.state)!;
    expect(end.tone).toBe("lost");
    expect(end.facts).toContain("You broke your word");
    expect(end.facts.some((f) => f.startsWith("You paid"))).toBe(false);
  });
});
