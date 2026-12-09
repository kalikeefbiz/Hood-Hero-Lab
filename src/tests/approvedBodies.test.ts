import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

// The owner approved both base bodies on 2026-12-07. Their frozen copies are the fallback every
// character's likeness is duplicated from (AGENTS.md 00C), so they must never change.
const lock = JSON.parse(readFileSync("art/source/hood-hero/approved-bodies.lock.json", "utf8")) as {
  files: Record<string, { sha256: string; bytes: number }>;
};

describe("approved base bodies (frozen fallback copies)", () => {
  it("locks the male and female bodies' rig, game and runtime files", () => {
    const names = Object.keys(lock.files);
    for (const body of ["body-male-v1", "body-female-v1"])
      for (const ext of ["_rig.blend", "_game.blend", ".glb"])
        expect(names.some((n) => n.includes(`/${body}/approved/`) && n.endsWith(ext)), `${body} ${ext}`).toBe(true);
  });
  for (const [path, want] of Object.entries(lock.files)) {
    it(`${path} is unchanged`, () => {
      expect(existsSync(path), `${path} is missing`).toBe(true);
      const data = readFileSync(path);
      expect(data.length).toBe(want.bytes);
      expect(createHash("sha256").update(data).digest("hex")).toBe(want.sha256);
    });
  }
});
