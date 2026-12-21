// What the walkable city says about The Chains (src/strip/story/chains.ts), played through the same
// session the city uses: every ending is reached with the engine's own responses, never forced.
import { describe, expect, it } from "vitest";
import { cash } from "../core/GameState";
import { anchorById } from "../strip/anchors";
import { PreviewSession } from "../strip/previewSession";
import { chainsEnding, chainsOpen, openingMessage, openingObjective } from "../strip/story/chains";

const TOWERS = "south.towers";

function start(seed = 2026) {
  const people = ["mega"];
  const session = new PreviewSession({ peopleAt: () => people }, { mode: "sandbox", seed });
  session.arrive(anchorById(TOWERS)!);
  const look = () => session.observe(people, TOWERS, "mega");
  const press = (match: (command: { type: string; responseId?: string }) => boolean) => {
    const offered = session.talk(look(), "mega").actions.find(
      ({ command, error }) => !error && command.type === "location" && match(command.command),
    );
    if (!offered) return false;
    const result = session.say(look(), offered.command);
    if (result.error) throw new Error(result.error);
    session.resetConversation();
    return true;
  };
  /** Choose one of Mega's responses, face to face, continuing the conversation if it was put down. */
  const say = (responseId: string) => {
    const choose = () => press((c) => c.type === "respondEncounter" && c.responseId === responseId);
    if (choose()) return;
    press((c) => c.type === "openEncounter");
    if (!choose()) throw new Error(`Mega doesn't offer "${responseId}"`);
  };
  const nextDay = () => session.nextDay();
  return { session, say, nextDay };
}

describe("The Chains in the walkable city", () => {
  it("opens with Mega's own message and sends the player to find him", () => {
    const { session } = start();
    expect(openingMessage(session.state)).toContain("Three young Angels took my chains.");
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

  it("keeps the job open without a promise when the player declines", () => {
    const { session, say } = start();
    say("decline");
    expect(openingObjective(session.state)?.key).toBe("undecided");
  });

  it("points at honest work once the price is final and the player is short", () => {
    const { session, say } = start();
    say("promise");
    expect(openingObjective(session.state)?.key).toBe("settle");
    say("negotiate");
    const i = session.state.incidents["the-chains"];
    const short = i.demand - cash(session.player);
    const objective = openingObjective(session.state)!;
    if (short > 0) {
      expect(objective).toMatchObject({ key: "earn", characterId: "mr-lewis" });
      expect(objective.title).toContain(`$${short}`);
    } else expect(objective.key).toBe("settle");
  });

  it("ends kept when the player pays and Mega has had his say", () => {
    const { session, say } = start();
    say("promise");
    session.devApply((s) => { s.characters[s.playerId].wallet.clean = 200; });
    say("buyback");
    expect(openingObjective(session.state)?.key).toBe("outcome");
    expect(chainsEnding(session.state)).toBeNull();
    say("acknowledge");
    const end = chainsEnding(session.state)!;
    expect(end.tone).toBe("kept");
    expect(end.facts).toContain("You paid $150");
    expect(end.facts).toContain("You kept your word");
    expect(end.lines[0]).toContain("has his chains again");
    expect(openingObjective(session.state)).toBeNull();
  });

  it("ends in Pablo's hands, or lost with a broken word, when the days run out", () => {
    // Pablo usually steps in before the deadline; take a campaign where he doesn't.
    const played = Array.from({ length: 80 }, (_, k) => k + 1).map((seed) => {
      const game = start(seed);
      game.say("promise");
      for (let d = 0; d < 8; d++) game.nextDay();
      return game;
    });
    const settled = played.find((g) => g.session.state.incidents["the-chains"].resolution === "settlement")!;
    settled.say("acknowledge");
    expect(chainsEnding(settled.session.state)).toMatchObject({ tone: "home" });
    expect(chainsEnding(settled.session.state)!.facts).toContain("Pablo handled his own people");

    const { session, say } = played.find((g) => g.session.state.incidents["the-chains"].resolution === "sold")!;
    say("acknowledge");
    const end = chainsEnding(session.state)!;
    expect(end.tone).toBe("lost");
    expect(end.facts).toContain("You broke your word");
    expect(end.facts.some((f) => f.startsWith("You paid"))).toBe(false);
  });
});
