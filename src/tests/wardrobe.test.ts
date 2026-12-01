import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "../../art/incoming/protagonist-male-wardrobe/manifest.json";
import masks from "../../art/incoming/protagonist-male-wardrobe/body-masks.json";
import { newGame } from "../core/Simulation";
import { deserialize, serialize } from "../persistence/SaveSystem";
import {
  equipWardrobeItem,
  grantWardrobeItem,
  STARTER_OUTFIT,
  WARDROBE_CATALOG,
  WARDROBE_SLOTS,
  wardrobeOf,
  wardrobeSchema,
} from "../systems/Wardrobe";

describe("Round 5 wardrobe", () => {
  it("matches the frozen body and has an asset and mask for every item and slot", () => {
    const base = "art/incoming/protagonist-male-wardrobe";
    const body = readFileSync(manifest.fittingAuthority);
    const hash = createHash("sha256").update(body).digest("hex");
    expect(hash).toBe(manifest.bodySha256);
    expect(hash).toBe(masks.bodySha256);
    expect(Object.keys(WARDROBE_CATALOG)).toHaveLength(18);
    expect(Object.keys(masks.wearables).sort()).toEqual(
      Object.keys(WARDROBE_CATALOG).sort(),
    );
    expect(
      new Set(Object.values(WARDROBE_CATALOG).map(({ slot }) => slot)),
    ).toEqual(new Set(WARDROBE_SLOTS));
    for (const item of Object.values(WARDROBE_CATALOG)) {
      const glb = readFileSync(`${base}/${item.file}`);
      expect(glb.toString("ascii", 0, 4)).toBe("glTF");
      expect(glb.length).toBe(item.bytes);
      expect(item.bodyVersion).toBe(manifest.bodyVersion);
      expect(item.skeletonVersion).toBe(manifest.skeletonVersion);
    }
  });

  it.each([false, true])(
    "starts clothed and loads existing saves (open city = %s)",
    (openCity) => {
      const state = newGame("Test", "reservoir", 42, { openCity });
      expect(wardrobeOf(state).equipped).toEqual({
        top: "tee-white",
        bottom: "jeans-denim-standard",
        footwear: "court-sneakers-white",
        outerwear: null,
      });
      expect(wardrobeSchema.safeParse(state.wardrobe).success).toBe(true);
      delete state.wardrobe;
      const restored = deserialize(serialize(state));
      expect(restored).toEqual({ ...state, wardrobe: wardrobeOf(state) });
    },
  );

  it("checks ownership and slots, prevents duplicate grants and round-trips equipped clothing", () => {
    const state = newGame("Test", "reservoir");
    expect(equipWardrobeItem(state, "outerwear", "hoodie-gray-down")).toMatch(
      /own/,
    );
    expect(grantWardrobeItem(state, "hoodie-gray-down")).toBe(true);
    expect(grantWardrobeItem(state, "hoodie-gray-down")).toBe(false);
    expect(grantWardrobeItem(state, "constructor")).toBe(false);
    expect(equipWardrobeItem(state, "top", "hoodie-gray-down")).toMatch(
      /another slot/,
    );
    expect(
      equipWardrobeItem(state, "outerwear", "hoodie-gray-down"),
    ).toBeNull();
    const restored = deserialize(serialize(state));
    expect(wardrobeOf(restored)).toEqual(wardrobeOf(state));
    expect(equipWardrobeItem(restored, "outerwear", null)).toBeNull();
    expect(wardrobeOf(deserialize(serialize(restored))).equipped).toEqual(
      STARTER_OUTFIT,
    );
    expect(wardrobeOf(restored).owned).toContain("hoodie-gray-down");

    state.wardrobe!.equipped.top = "jeans-denim-standard";
    expect(() => deserialize(serialize(state))).toThrow(/damaged save/);
    state.wardrobe!.equipped.top = "tank-white";
    expect(() => deserialize(serialize(state))).toThrow(/damaged save/);
  });
});
