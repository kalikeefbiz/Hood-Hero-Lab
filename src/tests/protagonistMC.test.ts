// The playable MC asset carries every clip its avatar spec names, one skin and the 24-bone rig.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { protagonistMC, withModelUrl } from "../strip/player/avatar";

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
    for (const ref of Object.values(spec.actions ?? {})) expect(names).toContain(ref.split("#")[1]);
    for (const ref of Object.values(spec.armedClips ?? {})) expect(names).toContain(String(ref).split("#")[1]);
  });

  it("carries the Law-19 prop in the right hand, timed by every action that shows or hides it", () => {
    const nodes: { name?: string; mesh?: number; skin?: number; children?: number[] }[] = gltf.nodes;
    const i = nodes.findIndex((n) => n.name === spec.prop!.node);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(nodes[i].mesh).toBeDefined();
    expect(nodes[i].skin).toBeUndefined();
    expect(nodes.find((n) => n.children?.includes(i))?.name).toBe("RightHand");
    for (const n of [...Object.keys(spec.prop!.show), ...Object.keys(spec.prop!.hide)]) expect(spec.actions).toHaveProperty(n);
  });

  it("is one skinned character within budget", () => {
    expect(gltf.skins).toHaveLength(1);
    expect(gltf.skins[0].joints.length).toBe(24);
    expect(gltf.materials).toHaveLength(2); // the MC and the Law-19
    expect(readFileSync(`public/${spec.model}`).byteLength).toBeLessThan(8 * 1024 * 1024);
  });

  it("moves every clip reference with a hosted model URL (the combat preview artifact)", () => {
    const hosted = withModelUrl(spec, "/_blob/abc");
    const refs = [...Object.values(hosted.clips), ...Object.values(hosted.actions ?? {}), ...Object.values(hosted.armedClips ?? {})];
    expect(hosted.model).toBe("/_blob/abc");
    expect(refs.length).toBeGreaterThan(10);
    for (const ref of refs) expect(String(ref)).toMatch(/^\/_blob\/abc#/);
  });
});
