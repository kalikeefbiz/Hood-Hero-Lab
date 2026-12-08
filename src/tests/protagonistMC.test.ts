// The playable MC (the likeness MC on the canonical skeleton) carries every clip its avatar spec
// names, its gun on the weapon socket and a wardrobe whose garments and covered skin all exist.
// The 5 December MC, kept for comparison, keeps its own checks (one skin, the 24-bone rig).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { dressMC, protagonistMC, protagonistMCDec5, withModelUrl } from "../strip/player/avatar";

const glbJson = (p: string) => {
  const b = readFileSync(p);
  expect(b.readUInt32LE(0)).toBe(0x46546c67); // "glTF"
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8"));
};

describe("playable protagonist (MC) asset", () => {
  const spec = protagonistMC();
  const gltf = glbJson(`public/${spec.model}`);
  const names = gltf.animations.map((a: { name: string }) => a.name);
  const nodes: { name?: string; mesh?: number; skin?: number; children?: number[] }[] = gltf.nodes;

  it("has every clip the avatar spec asks for", () => {
    for (const ref of [...Object.values(spec.clips), ...Object.values(spec.actions ?? {}), ...Object.values(spec.armedClips ?? {})])
      expect(names).toContain(String(ref).split("#")[1]);
    for (const f of spec.fidgets ?? []) expect(spec.actions).toHaveProperty(f);
  });

  it("hangs the Law-19 from the weapon socket, timed by every action that shows or hides it", () => {
    const i = nodes.findIndex((n) => n.name === spec.prop!.node);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(nodes[i].mesh).toBeDefined();
    expect(nodes.find((n) => n.children?.includes(i))?.name).toBe("prop_weapon_r");
    for (const n of [...Object.keys(spec.prop!.show), ...Object.keys(spec.prop!.hide)]) expect(spec.actions).toHaveProperty(n);
  });

  it("has a wardrobe whose garments and covered body regions all exist, and dresses from it", () => {
    const w = JSON.parse(gltf.scenes[0].extras.mc_wardrobe);
    const names = new Set(nodes.map((n) => n.name));
    for (const m of Object.values(w.meshes) as string[]) expect(names).toContain(m);
    for (const r of Object.values(w.covers).flat() as string[]) expect(names).toContain(`Body_${r}`);
    // dressMC on a stand-in scene: the worn garments show and the skin they cover is hidden
    const scene = new THREE.Group(); scene.userData.mc_wardrobe = gltf.scenes[0].extras.mc_wardrobe;
    for (const n of names) if (n && (n.startsWith("Body_") || n.startsWith("MC_"))) scene.add(Object.assign(new THREE.Object3D(), { name: n }));
    expect(dressMC(scene, ["tee"])).toEqual(["tee"]);
    expect(scene.getObjectByName("MC_Tee")!.visible).toBe(true);
    expect(scene.getObjectByName("MC_Puffer")!.visible).toBe(false);
    expect(scene.getObjectByName("Body_torso")!.visible).toBe(false);
    expect(scene.getObjectByName("Body_upperarm_l")!.visible).toBe(true);
  });

  it("is one skeleton (every garment's skin uses the same joints) within its budget", () => {
    const joints = JSON.stringify(gltf.skins[0].joints);
    for (const sk of gltf.skins) expect(JSON.stringify(sk.joints)).toBe(joints);
    expect(gltf.skins[0].joints.length).toBe(83); // 82 core bones and the weapon socket
    // 82k triangles; each garment keeps its own textures so clothes stay swappable (likeness README)
    expect(readFileSync(`public/${spec.model}`).byteLength).toBeLessThan(12.5 * 1024 * 1024);
  });
});

describe("the 5 December MC (kept for comparison)", () => {
  const spec = protagonistMCDec5();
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
