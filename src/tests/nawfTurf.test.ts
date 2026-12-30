// The Nawf's blocks in the game (src/sim/nawfTurf.ts) against Vesper's register (docs/handoff/nawf/blocks.csv).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BlockDangerField } from "../sim/blockDanger";
import { NAWF_TURF } from "../sim/nawfTurf";
import { NORTH_BLOCKS } from "../strip/northDoors";

const rows = readFileSync("docs/handoff/nawf/blocks.csv", "utf8").trim().split("\n").slice(1)
  .map((line) => line.split(",")).map(([block, , label, , controller, rival, x0, x1, z0, z1, id, , vibe]) => ({
    block, label, controller, rival: rival || null, bounds: { x0: +x0, x1: +x1, z0: +z0, z1: +z1 }, id, vibe,
  }));

describe("the Nawf's territory", () => {
  it("is the map's, block for block", () => {
    expect(NAWF_TURF.map((b) => ({ id: b.id, label: b.label, controller: b.controller, rival: b.contestedWith, bounds: b.bounds, vibe: b.vibe })))
      .toEqual(rows.map(({ block: _, ...r }) => r));
    expect(NAWF_TURF).toHaveLength(48);
  });
  it("covers each block that stands in the city", () => {
    const field = new BlockDangerField();
    for (const r of rows) {
      const b = NORTH_BLOCKS.find((n) => n.id === r.block)!;
      expect(field.getBlockAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2).id, r.block).toBe(r.id);
    }
  });
  it("lets a crew stand on its own and contested blocks only", () => {
    for (const b of NAWF_TURF) for (const crew of ["blips", "muds"] as const)
      expect((b.kindBias![crew] ?? 0) > 0, `${crew} on ${b.id}`).toBe(b.controller === crew || b.contestedWith === crew);
  });
});
