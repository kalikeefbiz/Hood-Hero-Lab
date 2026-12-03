import { describe, expect, it } from "vitest";
import { queryLocation } from "../city/LocationInteractions";
import { HOUSEHOLDS, HOUSES, PROPERTIES } from "../strip/cityMap";
import { anchorById } from "../strip/anchors";
import { newGame } from "./legacyGame";
import { at } from "./robberyFixtures";

// BHWE Property & Residence, physical registration (Claude). Roles, ownership and access are
// gameplay state (Codex); these tests only pin identity, reachability and the existing targets.
describe("city properties", () => {
  it("each have a stable unique id and a real anchor to reach them by", () => {
    const ids = PROPERTIES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PROPERTIES) expect(anchorById(p.anchorId), p.id).toBeDefined();
  });
  it("register Southside Towers as individual apartments, not one residence", () => {
    const units = PROPERTIES.filter((p) => p.locationId === "south.towers");
    expect(units.length).toBe(14 * 4 + 12 * 4);
    expect(units.every((u) => u.kind === "apartment" && u.floor! >= 2 && u.unit)).toBe(true);
    expect(units.map((u) => u.id)).toContain("south-tower-a-0201");
  });
  it("keep all six residential robbery targets, each at exactly one house", () => {
    const targets = HOUSES.flatMap((h) => (h.targetId ? [h.targetId] : [])).sort();
    expect(targets).toEqual(["home.reservoir.1", "home.reservoir.2", "home.reservoir.3", "home.south.1", "home.south.2", "home.south.3"]);
    for (const h of HOUSES.filter((x) => x.targetId)) {
      const s = newGame("T", h.locationId!.startsWith("south") ? "south" : "reservoir", 42);
      s.encounters.forEach((e) => (e.status = "closed"));
      at(s, h.locationId!);
      const view = queryLocation(s, { actorId: "player", locationId: h.locationId!, propertyId: h.id, peopleHere: [] });
      expect(view.error, h.id).toBeNull();
      expect(view.actions.map((a) => a.command), h.id).toContainEqual({ type: "caseTarget", targetId: h.targetId });
    }
  });
  it("attach no robbery target to the named residents' private homes", () => {
    for (const hh of HOUSEHOLDS.filter((x) => x.kind === "owner-occupied" || x.kind === "family"))
      expect(HOUSES.find((h) => h.id === hh.propertyId)?.targetId, hh.id).toBeNull();
  });
});
