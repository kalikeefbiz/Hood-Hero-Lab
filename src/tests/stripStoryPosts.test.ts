// Hero autonomy must not empty the places where authored gameplay happens: a new player meets
// Quanny outside Lil Jay's, and Mr. Lewis's work is in his market during his hours.
import { describe, expect, it } from "vitest";
import { newCampaign } from "../core/Simulation";
import { reconcileSimFromCampaign } from "../sim";
import { RESERVOIR_NAV_MAP } from "../strip/navMap";
import { worldTime } from "../core/TimeSystem";
import { isStoryCast } from "../sim/storyCast";
import { storyPostObligations } from "../strip/storyPosts";

describe("authored meeting places under Hero autonomy", () => {
  it("turns only authored schedule slots at Codex-registered places into obligations", () => {
    const { sim } = reconcileSimFromCampaign(newCampaign("Test", 2026), { navMap: RESERVOIR_NAV_MAP });
    // The Southside story cast keep their own routine (storyCast.test.ts); these are the Reservoir's.
    const posts = storyPostObligations(sim.profiles).filter((o) => !isStoryCast(o.characterId));
    expect(posts.map((o) => `${o.characterId}@${o.startMinute}-${o.endMinute}`)).toEqual([
      "quanny@0-570", "quanny@690-870", "quanny@1020-1320", "mr-lewis@330-1140",
    ]);
    // He keeps a shop you walk into, so he is behind the counter all day (interiors/registry.ts).
    expect(posts.find((o) => o.characterId === "mr-lewis")!.targetNodeId).toBe("spot:mr-lewis");
    expect(posts.every((o) => o.destinationId === "reservoir.lil-jays")).toBe(true);
  });

  it("has Quanny outside Lil Jay's at dawn on day 1 of a fresh campaign", () => {
    const s = newCampaign("Test", 2026);
    const { sim } = reconcileSimFromCampaign(s, { navMap: RESERVOIR_NAV_MAP });
    const posts = storyPostObligations(sim.profiles);
    sim.setNarrativeObligations(posts);
    for (const id of new Set(posts.map((o) => o.characterId))) sim.evaluateNpcAgencyNow(id);
    for (let i = 0; i < 8; i++) sim.updateWithClock(0.25, worldTime(s));
    expect(sim.peopleHere("reservoir.lil-jays").map((p) => p.characterId)).toContain("quanny");
  });
});
