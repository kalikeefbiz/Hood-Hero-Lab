import { describe, expect, it } from "vitest";
import { anchorById } from "../strip/anchors";
import { homePromptText, propertyStatus } from "../strip/placePanel";
import { PreviewSession } from "../strip/previewSession";
import type { GameState } from "../core/GameState";

// Door prompts and card lines for houses come from gameplay's property view (#108); the city only
// words them. These run the real location API through the host session.
const session = () => {
  const s = new PreviewSession({ peopleAt: () => [] }, { mode: "sandbox" });
  s.devApply((st) => { for (const e of st.encounters) e.status = "closed"; });
  return s;
};
const prompt = (s: PreviewSession, id: string) => {
  const a = anchorById(id)!;
  s.arrive(a);
  return homePromptText(s.query(a).property, a.label.split(" · ").pop()!);
};
const own = (st: GameState, id: string) => {
  st.housing.acquisitions[id] = { kind: "sale", holderId: st.playerId, paid: { clean: 1, illicit: 0 }, eventId: "test" };
  st.housing.residencePropertyId = id;
};

describe("house door prompts", () => {
  it("offer the approved sale houses, and only look at private homes, scenery and robbery leads", () => {
    const s = session();
    expect(prompt(s, "res-home-07")).toMatch(/^For sale · /);
    expect(prompt(s, "res-home-10")).toMatch(/^For sale · /);
    for (const id of ["res-home-04", "res-home-16", "res-home-13", "res-home-01", "res-home-02", "south-row-04", "south-row-02"])
      expect(prompt(s, id), id).toMatch(/ · look$/);
  });
  it("keep a bando closed to an outsider and open to its own crew, with the two crews kept apart", () => {
    const s = session();
    expect(prompt(s, "res-home-05")).toMatch(/ · look$/);
    expect(prompt(s, "res-home-03")).toMatch(/ · look$/);
    s.devApply((st) => { st.characters[st.playerId].affiliation = "blocks"; });
    expect(prompt(s, "res-home-05")).toMatch(/^Go in · /);
    expect(prompt(s, "res-home-15")).toMatch(/^Go in · /);
    expect(prompt(s, "res-home-03"), "Blocc Boys standing alone does not open Splash Gang's bando").toMatch(/ · look$/);
  });
  it("say Go in · Home at the player's residence, where entry and rest are offered", () => {
    const s = session();
    s.devApply((st) => own(st, "res-home-07"));
    expect(prompt(s, "res-home-07")).toBe("Go in · Home");
    const q = s.query(anchorById("res-home-07")!);
    expect(propertyStatus(q.property!)).toBe("Your home");
    const types = q.actions.map((a) => a.command.type);
    expect(types).toContain("enterProperty");
    expect(types).toContain("rest");
    expect(q.actions.find((a) => a.command.type === "enterProperty")!.error).toBeNull();
    const entered = s.run(anchorById("res-home-07")!, { type: "enterProperty", targetId: "res-home-07" });
    expect(entered.error).toBeNull();
    expect(entered.propertyEntry?.propertyId).toBe("res-home-07");
  });
});

describe("Southside Towers lobby", () => {
  it("lists only the apartment on the market, not the whole building", () => {
    const s = session();
    const lobby = anchorById("south.towers")!;
    s.arrive(lobby);
    const units = s.query(lobby).units;
    expect(units.map((u) => u.id)).toEqual(["south-tower-a-0201"]);
    expect(propertyStatus(units[0])).toMatch(/^For rent · /);
    // Choosing it asks gameplay about that apartment at the same lobby door.
    const q = s.query({ ...lobby, propertyId: "south-tower-a-0201" });
    expect(q.property?.id).toBe("south-tower-a-0201");
    expect(q.actions.map((a) => a.command.type)).toContain("rentProperty");
  });
});
