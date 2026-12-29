import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { STORY_CAST } from "../sim/storyCast";
import { BYSTANDERS } from "../strip/living";
import { OFFICER_LOOKS } from "../systems/PoliceState";
import { NEIGHBOR_LINES, neighborNews } from "../strip/story/neighborLines";

describe("people on the street", () => {
  it("everybody who only has a name tag has something to say, and nobody says the same thing", () => {
    const quiet = BYSTANDERS.filter((b) => !(b.id in STORY_CAST) && !NEIGHBOR_LINES[b.id]).map((b) => b.id);
    expect(quiet).toEqual([]);
    const all = Object.values(NEIGHBOR_LINES).flat();
    expect(new Set(all).size).toBe(all.length);
    for (const id of Object.keys(NEIGHBOR_LINES)) expect(BYSTANDERS.some((b) => b.id === id) || (OFFICER_LOOKS as readonly string[]).includes(id), id).toBe(true);
    for (const l of all) expect(l, l).toMatch(/^“.{2,130}”$/);
  });
  it("Sy has heard about the chain, and knows when you haven't seen Mega", () => {
    expect(neighborNews(newGame("Cousin", "south"), "sy")).toContain("You talk to him yet?");
    expect(neighborNews(newGame("Cousin", "south"), "walt")).toBeNull();
  });
});
