import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CRUISER } from "../strip/precinctRide";

describe("the city's police cruiser", () => {
  // Owner, 2026-12-30: the full quality cruiser goes in the game, never a baked-down copy. The same file is
  // on show in BHLab's Vehicle Lab. Only a version the owner has approved may replace this fingerprint.
  it("is the full quality file the owner supplied, unchanged", () => {
    const file = readFileSync(`public/${CRUISER}`);
    expect(createHash("sha256").update(file).digest("hex")).toBe(
      "4f4e8bf6b619c2cd79dad82c6faab0090140c468233489e4c4c3a8efbbad04ea",
    );
  });

  it("leaves the frozen board model unchanged", () => {
    const file = readFileSync("public/assets/models/police-cruiser.glb");
    expect(createHash("sha256").update(file).digest("hex")).toBe(
      "fdaa4482fa03af3a13ff284aeb9d63b539047b18bd18759da7d8ed6950022223",
    );
  });
});
