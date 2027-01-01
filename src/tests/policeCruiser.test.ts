import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CRUISER } from "../strip/precinctRide";

describe("the city's police cruiser", () => {
  // Owner, 2026-12-30: never a baked-down copy. Owner, 2027-01-01: lighten it a bit for the iPhone. This is the
  // owner's file (BHLab, public/vehicle/police-cruiser.glb) through art/scpd/lighten.mjs, which was compared
  // with the original side by side, close up too. Replace the fingerprint only after doing the same again.
  it("is the owner's cruiser, lightened with no visible drop", () => {
    const file = readFileSync(`public/${CRUISER}`);
    expect(createHash("sha256").update(file).digest("hex")).toBe(
      "1000da5290f53d720c0dd693a7fdd4c2ba493b4573509fa94ba1a099660c8c67",
    );
  });

  it("leaves the frozen board model unchanged", () => {
    const file = readFileSync("public/assets/models/police-cruiser.glb");
    expect(createHash("sha256").update(file).digest("hex")).toBe(
      "fdaa4482fa03af3a13ff284aeb9d63b539047b18bd18759da7d8ed6950022223",
    );
  });
});
