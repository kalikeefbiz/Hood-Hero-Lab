import { describe, expect, it } from "vitest";
import { HOME_TARGETS } from "../board/BoardRenderer";
import { ROBBERY_TARGETS } from "../content/robberyCareer";

describe("board home blocks", () => {
  it("preserves target IDs on the legacy board and resolves Rio targets at Rio Gabriel Homes", () => {
    const homes = ROBBERY_TARGETS.filter((t) => t.kind === "home");
    expect(HOME_TARGETS.map((h) => h.target).sort()).toEqual(homes.map((t) => t.id).sort());
    for (const h of HOME_TARGETS.filter(({ place }) => place !== "rio.courtyard"))
      expect(homes.find((t) => t.id === h.target)?.location).toBe(h.place);

    const legacyRioTargets = HOME_TARGETS.filter(({ place }) => place === "rio.courtyard");
    expect(legacyRioTargets.map(({ target }) => target)).toEqual([
      "home.rio.1", "home.rio.2", "home.rio.3",
    ]);
    for (const { target } of legacyRioTargets)
      expect(homes.find((t) => t.id === target)?.location).toBe("rio.homes");
  });
});
