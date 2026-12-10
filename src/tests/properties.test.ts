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
  it("keep all nine residential robbery targets, each at exactly one house", () => {
    const targets = HOUSES.flatMap((h) => (h.targetId ? [h.targetId] : [])).sort();
    expect(targets).toEqual([
      "home.reservoir.1", "home.reservoir.2", "home.reservoir.3",
      "home.rio.1", "home.rio.2", "home.rio.3",
      "home.south.1", "home.south.2", "home.south.3",
    ]);
    for (const h of HOUSES.filter((x) => x.targetId)) {
      const zone = h.locationId!.startsWith("south") ? "south" : h.locationId!.startsWith("rio") ? "rio" : "reservoir";
      const s = newGame("T", zone, 42);
      s.encounters.forEach((e) => (e.status = "closed"));
      at(s, h.locationId!);
      const view = queryLocation(s, { actorId: "player", locationId: h.locationId!, propertyId: h.id, peopleHere: [] });
      expect(view.error, h.id).toBeNull();
      expect(view.actions.map((a) => a.command), h.id).toContainEqual({ type: "caseTarget", targetId: h.targetId });
    }
  });
  it("keep each rowhouse unit id at its own entrance with its own robbery target (pinned in placement.json)", () => {
    // Reconciled with gameplay (#108): these ids, doors and targets must never move.
    const pinned = { "south-row-01": [21.1, "home.south.3"], "south-row-02": [28.9, "home.south.1"], "south-row-03": [31.1, "home.south.2"], "south-row-04": [38.9, null] } as const;
    for (const [id, [x, target]] of Object.entries(pinned)) {
      const h = HOUSES.find((u) => u.id === id)!;
      expect(h, id).toBeDefined();
      expect([h.x, h.z, h.locationId, h.targetId], id).toEqual([x, 195.4, "south.rowhouses", target]);
    }
  });
  it("attach no robbery target to the named residents' private homes", () => {
    for (const hh of HOUSEHOLDS.filter((x) => x.kind === "owner-occupied" || x.kind === "family"))
      expect(HOUSES.find((h) => h.id === hh.propertyId)?.targetId, hh.id).toBeNull();
  });
});
