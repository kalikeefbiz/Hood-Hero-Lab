// The playable MC asset carries every clip its avatar spec names, one skin and the 24-bone rig.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { protagonistMC } from "../strip/player/avatar";

const glbJson = (p: string) => {
  const b = readFileSync(p);
  expect(b.readUInt32LE(0)).toBe(0x46546c67); // "glTF"
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8"));
};

describe("playable protagonist (MC) asset", () => {
  const spec = protagonistMC();
  const gltf = glbJson(`public/${spec.model}`);

  it("has every clip the avatar spec asks for", () => {
    const names = gltf.animations.map((a: { name: string }) => a.name);
    for (const ref of Object.values(spec.clips)) expect(names).toContain(String(ref).split("#")[1]);
  });

  it("is one skinned character within budget", () => {
    expect(gltf.skins).toHaveLength(1);
    expect(gltf.skins[0].joints.length).toBe(24);
    expect(gltf.materials).toHaveLength(1);
    expect(readFileSync(`public/${spec.model}`).byteLength).toBeLessThan(8 * 1024 * 1024);
  });
});
