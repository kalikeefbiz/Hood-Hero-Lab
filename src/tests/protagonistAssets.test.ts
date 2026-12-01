// The city's published protagonist files are byte-identical copies of the approved deliveries.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WARDROBE_CATALOG } from "../systems/Wardrobe";
import { PROTAGONIST_MALE_HEADS } from "../strip/player/avatar";

const PUB = "public/assets/models/characters/protagonist-male";
const BODY = "art/incoming/protagonist-male-rework";
const WARD = "art/incoming/protagonist-male-wardrobe";
const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");

describe("published protagonist assets", () => {
  it("use the frozen Round 5 body the wardrobe masks were made for", () => {
    const masks = JSON.parse(readFileSync(`${PUB}/wardrobe/body-masks.json`, "utf8"));
    expect(sha(`${PUB}/protagonist-male.glb`)).toBe(sha(`${BODY}/protagonist-male-rework.glb`));
    expect(sha(`${PUB}/protagonist-male.glb`)).toBe(masks.bodySha256);
    expect(sha(`${PUB}/wardrobe/body-masks.json`)).toBe(sha(`${WARD}/body-masks.json`));
  });

  it("ship every head, complexion and wardrobe item unchanged", () => {
    for (const h of PROTAGONIST_MALE_HEADS) {
      expect(sha(`${PUB}/heads/${h}.glb`), h).toBe(sha(`${BODY}/heads/${h}.glb`));
      const c = h.replace("face", "complexion");
      expect(sha(`${PUB}/complexions/${c}.ktx2`), c).toBe(sha(`${BODY}/complexions/${c}.ktx2`));
    }
    for (const [id, item] of Object.entries(WARDROBE_CATALOG)) {
      expect(sha(`${PUB}/wardrobe/${item.file}`), id).toBe(sha(`${WARD}/${item.file}`));
    }
    expect(readdirSync(`${PUB}/heads`).sort()).toEqual(PROTAGONIST_MALE_HEADS.map((h) => `${h}.glb`));
  });
});
