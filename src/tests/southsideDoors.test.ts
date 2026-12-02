import { describe, expect, it } from "vitest";
import { queryLocation, resolveReservoirLocation } from "../city/LocationInteractions";
import { DOORS } from "../strip/cityMap";
import { SOUTH_DOORS } from "../strip/southsideMap";
import { anchorById, CITY_ANCHORS, isInteractive } from "../strip/anchors";
import { newGame } from "./legacyGame";
import { at } from "./robberyFixtures";

// The Southside's doors in the city: each is in the map's DOORS, has an interactive anchor, and
// asking Codex's location API at the door answers without an error.
describe("Southside doors in the city", () => {
  it("are city doors with anchors that the location API resolves", () => {
    for (const d of SOUTH_DOORS) {
      expect(DOORS).toContain(d);
      const anchor = CITY_ANCHORS.find((a) => isInteractive(a) && a.locationId === d.locationId);
      expect(anchor, d.locationId!).toBeDefined();
      expect(anchorById(anchor!.id)).toBe(anchor);
      expect(resolveReservoirLocation(d.locationId!), d.locationId!).not.toBeNull();
    }
  });
  it("answer with the place's actions when the player stands at the door", () => {
    const report: Record<string, string[]> = {};
    for (const d of SOUTH_DOORS) {
      const s = newGame("Southside", "south", 42);
      s.encounters.forEach((e) => (e.status = "closed"));
      at(s, d.locationId!);
      const view = queryLocation(s, { actorId: "player", locationId: d.locationId! });
      expect(view.error, d.locationId!).toBeNull();
      report[d.locationId!] = view.actions.map((a) => `${a.command.type}:${"targetId" in a.command ? a.command.targetId : ""}`);
    }
    // Shops and the block's own places offer something to do; the church, community center and gym
    // have no gameplay links in the registry yet (#105), so they open with an empty card.
    for (const id of ["south.food-mart", "south.liquor", "south.auto-repair"]) expect(report[id].length, id).toBeGreaterThan(0);
  });
});
