// G5: the opening's Southside people are physically in the live simulation, and nobody else is added.
import { describe, expect, it } from "vitest";
import { newCampaign } from "../core/Simulation";
import { advanceWorldTime, worldTime } from "../core/TimeSystem";
import { currentEncounter, respondEncounter } from "../systems/Encounters";
import { extractSimSnapshot, reconcileSimFromCampaign } from "../sim";
import { isStoryCast, storyPlacement } from "../sim/storyCast";
import { withSimulationSnapshot } from "../persistence/SimulationSnapshot";
import { RESERVOIR_NAV_MAP } from "../strip/navMap";
import { storyPostObligations } from "../strip/storyPosts";

const boot = (s: ReturnType<typeof newCampaign>) => {
  const { sim } = reconcileSimFromCampaign(s, { navMap: RESERVOIR_NAV_MAP });
  const posts = storyPostObligations(sim.profiles, s);
  sim.setNarrativeObligations(posts);
  for (const id of new Set(posts.map((o) => o.characterId))) sim.evaluateNpcAgencyNow(id);
  for (let i = 0; i < 8; i++) sim.updateWithClock(0.25, worldTime(s));
  return sim;
};
const megaIsHome = (sim: ReturnType<typeof boot>) =>
  sim.peopleHere("south.towers").some((p) => p.characterId === "mega");

describe("story cast outside the Reservoir", () => {
  it("adds only the named story people to the Reservoir's roster", () => {
    const s = newCampaign("Test", 2026);
    const sim = boot(s);
    const outsiders = sim.getNpcs().map((n) => n.id).filter((id) => s.characters[id]?.home !== "reservoir");
    expect(outsiders).toContain("mega");
    expect(outsiders.every(isStoryCast)).toBe(true);
  });

  it("keeps Mega at Southside Towers, day and night, until The Chains is settled", () => {
    let s = newCampaign("Test", 2026);
    const sim = boot(s);
    expect(megaIsHome(sim)).toBe(true);
    for (let h = 2; h <= 26; h += 2) {
      s = advanceWorldTime(s, 120);
      sim.setNarrativeObligations(storyPostObligations(sim.profiles, s));
      for (let i = 0; i < 8; i++) sim.updateWithClock(0.25, worldTime(s));
      expect(megaIsHome(sim), `${h} h in`).toBe(true);
    }
    // And after a save and a reload.
    const saved = withSimulationSnapshot(s, extractSimSnapshot(sim));
    expect(megaIsHome(boot(saved))).toBe(true);
  });

  it("walks him to the Court once he has the player's word, and posts the three on the East Side", () => {
    let s = newCampaign("Test", 2026);
    s = respondEncounter(s, currentEncounter(s)!.id, "promise").state;
    const sim = boot(s);
    for (let i = 0; i < 320; i++) sim.updateWithClock(0.25, worldTime(s));
    expect(sim.peopleHere("south.court").map((p) => p.characterId)).toContain("mega");
    expect(sim.peopleHere("rio.courtyard").map((p) => p.characterId)).toEqual(expect.arrayContaining(["joker", "dizzy", "babycanon"]));
  });

  it("gives him his ordinary routine when there is no opening", () => {
    const s = newCampaign("Test", 2026, { openCity: true });
    const { sim } = reconcileSimFromCampaign(s, { navMap: RESERVOIR_NAV_MAP });
    const mine = storyPostObligations(sim.profiles, s).filter((o) => o.characterId === "mega");
    expect(mine.map((o) => o.destinationId)).toEqual(["south.towers", "south.the-lot", "south.towers"]);
  });

  it("places nobody on a map without their doors", () => {
    expect(storyPlacement("mega", { ...RESERVOIR_NAV_MAP, nodes: [] })).toBeNull();
    expect(storyPlacement("quanny", RESERVOIR_NAV_MAP)).toBeNull();
  });
});
