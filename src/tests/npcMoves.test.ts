// A hero NPC going over fences by himself (npcMoves.ts), and Mega's place in the cast.
import { existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ASTRA_CAST } from "../strip/player/astraAvatar";
import type { Solids } from "../strip/player/collision";
import { NpcMoves } from "../strip/player/npcMoves";

const DT = 1 / 60;
const yard = (id: string): Solids => ({
  rects: [], circles: [], segments: [{ id, ax: -4, az: 0, bx: 4, bz: 0 }],
  bounds: { x0: -50, x1: 50, z0: -50, z1: 50 },
});
const land = (m: NpcMoves) => {
  let last = null as ReturnType<NpcMoves["advance"]>;
  for (let t = 0; m.busy && t < 6; t += DT) last = m.advance(DT) ?? last;
  return last;
};

describe("a hero NPC's own moves", () => {
  it.each([["vaults", "lil-bit-fence-1"], ["climbs", "lil-bit-fence-10"]])("%s a real fence between them and where they are going", (_, id) => {
    const m = new NpcMoves(yard(id));
    expect(m.tryOver({ x: 0, z: -0.9 }, { x: 0, z: 6 }, 3)).toBe(true);
    const end = land(m)!;
    expect(m.busy).toBe(false);
    expect(end.z).toBeGreaterThan(0.42);
    expect(m.astray).toBe(true);
  });

  it("leaves a fence alone when they are not going past it, or it is too high", () => {
    expect(new NpcMoves(yard("lil-bit-fence-1")).tryOver({ x: 0, z: -0.9 }, { x: 0, z: -0.2 }, 1.4)).toBe(false);
    expect(new NpcMoves(yard("lil-bit-fence-1")).tryOver({ x: 0, z: -0.9 }, { x: 0, z: -8 }, 1.4)).toBe(false);
    expect(new NpcMoves(yard("lot-court-back")).tryOver({ x: 0, z: -0.9 }, { x: 0, z: 6 }, 3)).toBe(false);
  });

  it("rests between fences, then can come back over", () => {
    const m = new NpcMoves(yard("lil-bit-fence-1"));
    m.tryOver({ x: 0, z: -0.9 }, { x: 0, z: 6 }, 3);
    land(m);
    expect(m.tryOver({ x: 0, z: 0.9 }, { x: 0, z: -6 }, 1.4)).toBe(false);
    for (let t = 0; t < 3.1; t += DT) m.advance(DT);
    expect(m.tryOver({ x: 0, z: 0.9 }, { x: 0, z: -6 }, 1.4)).toBe(true);
    expect(land(m)!.z).toBeLessThan(-0.42);
  });

  it("gets down to reload only while fighting, and only for as long as it takes", () => {
    const m = new NpcMoves(yard("lil-bit-fence-1"));
    m.down(1);
    expect(m.low({ x: 0, z: 9 }, 0, true).crouched).toBe(true);
    expect(m.low({ x: 0, z: 9 }, 0, false).crouched).toBeFalsy();
    for (let t = 0; t < 1.1; t += DT) m.advance(DT);
    expect(m.low({ x: 0, z: 9 }, 0, true).crouched).toBe(false);
  });
});

describe("Mega in the city", () => {
  it("is a hero on the heavy body, in his own outfit, light enough for a phone", () => {
    expect(ASTRA_CAST.mega).toMatchObject({ body: "male-heavy", outfit: "mega", hero: true });
    const file = "public/assets/models/characters/astra/mega.glb";
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).size).toBeLessThan(3_000_000);
  });
});
