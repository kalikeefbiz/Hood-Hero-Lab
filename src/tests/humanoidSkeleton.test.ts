// The Hood Hero humanoid skeleton standard (docs/character-foundation/HUMANOID_SKELETON_STANDARD.md):
// the checker accepts what the standard allows and rejects what it forbids, and the retarget rule
// plays canonical clips on other compliant bodies.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { glbJson, readSkeleton, checkSkeleton, type SkeletonSpec, type Quat } from "../strip/skeleton/humanoidSkeleton";
import { retargetClip, bodyScale, type RestPose } from "../strip/skeleton/humanoidRetarget";
import specJson from "../strip/skeleton/humanoid_v1.json";

const spec = specJson as unknown as SkeletonSpec;
const REF = glbJson(new Uint8Array(readFileSync("public/assets/models/characters/body-male-v1/body_male_v1.glb")));
const copy = () => { const g = structuredClone(REF); delete g.animations; return g; };
const node = (g: any, name: string) => g.nodes.find((n: any) => n.name === name);
const idx = (g: any, name: string) => g.nodes.findIndex((n: any) => n.name === name);
const check = (g: any, variant?: any) => checkSkeleton(readSkeleton(g), spec, variant);
function addBone(g: any, name: string, parent: string, between?: string) {
  const i = g.nodes.length; const p = idx(g, parent);
  g.nodes.push({ name, translation: [0, 0.05, 0] });
  if (between) {                                            // re-parent `between` under the new bone
    const b = idx(g, between);
    g.nodes[p].children = g.nodes[p].children.filter((c: number) => c !== b);
    g.nodes[i].children = [b];
  }
  g.nodes[p].children = [...(g.nodes[p].children ?? []), i];
  g.skins[0].joints.push(i);
}
const rotX = (deg: number): Quat => [Math.sin((deg * Math.PI) / 360), 0, 0, Math.cos((deg * Math.PI) / 360)];

describe("humanoid skeleton standard: checker", () => {
  it("the spec is Body V1's 82-bone GameRig, and Body V1 passes with its clips", () => {
    expect(spec.bones).toHaveLength(82);
    const r = checkSkeleton(readSkeleton(REF), spec);
    expect(r.errors).toEqual([]);
    expect(r.maxRestDeg).toBeLessThan(0.01);
  });

  it("allows anatomical proportion differences (shorter, longer legs, broader shoulders)", () => {
    const g = copy();
    for (const n of ["thigh_twist_l", "thigh_twist_r", "calf_l", "calf_r", "calf_twist_l", "calf_twist_r", "foot_l", "foot_r"])
      node(g, n).translation = node(g, n).translation.map((v: number) => v * 1.08);
    node(g, "pelvis").translation[2] += 0.08 * (0.219 * 2 + 0.242 * 2);   // longer legs stand the hips higher
    for (const n of ["clavicle_l", "clavicle_r"]) node(g, n).translation[0] *= 1.3;
    for (const n of ["spine_01", "spine_02", "spine_03", "neck_01", "neck_02", "head"])
      node(g, n).translation = node(g, n).translation.map((v: number) => v * 0.9);
    expect(check(g).errors).toEqual([]);
  });

  it("allows justified auxiliary bones under a core bone, and flags unprefixed ones", () => {
    const g = copy(); addBone(g, "hair_01", "head"); addBone(g, "prop_hand_r", "hand_r"); addBone(g, "ponytail", "head");
    const r = check(g);
    expect(r.errors).toEqual([]);
    expect(r.warnings.join()).toContain("ponytail");
  });

  it("rejects an auxiliary bone inserted between core bones", () => {
    const g = copy(); addBone(g, "aux_neck_extra", "spine_03", "neck_01");
    expect(check(g).errors.join()).toMatch(/aux_neck_extra: auxiliary bone inserted above core bones|neck_01: parent is aux_neck_extra/);
  });

  it("rejects renamed and re-parented core bones", () => {
    const g = copy(); node(g, "spine_02").name = "Spine2";
    expect(check(g).errors.join()).toContain("missing core bones");
    const h = copy(); const n = idx(h, "head"), from = idx(h, "neck_02"), to = idx(h, "neck_01");
    h.nodes[from].children = h.nodes[from].children.filter((c: number) => c !== n); h.nodes[to].children.push(n);
    expect(check(h).errors.join()).toContain("head: parent is neck_01");
  });

  it("rejects a different rest pose (a bone turned past tolerance)", () => {
    const g = copy(); node(g, "upperarm_l").rotation = rotX(40);
    expect(check(g).errors.join()).toContain("upperarm_l: rest orientation differs");
  });

  it("a reduced variant drops only whole droppable subtrees, and only with a justification", () => {
    const fingers = ["metacarpal_01_l", "metacarpal_02_l", "metacarpal_03_l", "metacarpal_04_l"];
    const g = copy();
    for (const m of fingers) {
      const i = idx(g, m), p = idx(g, "hand_l");
      g.nodes[p].children = g.nodes[p].children.filter((c: number) => c !== i);
      const gone = new Set<number>(); const walk = (k: number) => { gone.add(k); (g.nodes[k].children ?? []).forEach(walk); }; walk(i);
      g.skins[0].joints = g.skins[0].joints.filter((j: number) => !gone.has(j));
    }
    expect(check(g).errors.join()).toContain("missing core bones");
    const justification = "Crowd LOD: hands are under 12 px on an iPhone at street distance, so finger bones are dropped.";
    expect(check(g, { variant: "crowd-lod", justification, dropped: fingers }).errors).toEqual([]);
    expect(check(g, { variant: "crowd-lod", justification: "", dropped: fingers }).errors.join()).toContain("justification");
    expect(check(g, { variant: "x", justification, dropped: ["lowerarm_twist_l"] }).errors.join()).toContain("not a droppable");
  });

  it("the likeness MC passes (the playable MC since 2026-12-08)", () => {
    const g = glbJson(new Uint8Array(readFileSync("public/assets/models/characters/protagonist-mc/protagonist-mc.glb")));
    expect(check(g).errors).toEqual([]);
  });

  it("legacy skeletons fail (the 5 December MC, Round 5, Quanny)", () => {
    for (const f of ["protagonist-mc/protagonist-mc-2026-12-05.glb", "protagonist-male/protagonist-male.glb", "quanny.glb"]) {
      const g = glbJson(new Uint8Array(readFileSync(`public/assets/models/characters/${f}`)));
      expect(check(g).ok, f).toBe(false);
    }
  });
});

describe("humanoid skeleton standard: animation contract (retarget)", () => {
  const canonRest = () => new Map<string, RestPose>(spec.bones.map((b) => [b.name, { t: [...b.restTranslation], q: [...b.restRotation] }]));
  const clip = () => new THREE.AnimationClip("T", 1, [
    new THREE.VectorKeyframeTrack("pelvis.position", [0, 1], [...spec.bones[1].restTranslation, 0, 0.1, 0.8]),
    new THREE.VectorKeyframeTrack("clavicle_l.position", [0, 1], ((r) => [...r, r[0], r[1] + 0.027, r[2]])(spec.bones.find((b) => b.name === "clavicle_l")!.restTranslation)),
    new THREE.QuaternionKeyframeTrack("upperarm_l.quaternion", [0, 1], [...spec.bones.find((b) => b.name === "upperarm_l")!.restRotation, ...rotX(30)]),
    new THREE.VectorKeyframeTrack("index_03_l.scale", [0, 1], [1, 1, 1, 1, 1, 1]),
    new THREE.QuaternionKeyframeTrack("hair_01.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
  ]);

  it("leaves a clip unchanged on the canonical body", () => {
    const out = retargetClip(clip(), canonRest(), spec);
    for (const [a, b] of out.tracks.map((t, i) => [t, clip().tracks[i]] as const))
      expect(Array.from(a.values).map((v) => +v.toFixed(5))).toEqual(Array.from(b.values).map((v) => +v.toFixed(5)));
  });

  it("keeps the target's bone lengths, scales pelvis motion by body size, drops bones it lacks", () => {
    const rest = canonRest();
    const pel = spec.bones[1].restTranslation;
    rest.set("pelvis", { t: [pel[0] * 0.9, pel[1] * 0.9, pel[2] * 0.9], q: rest.get("pelvis")!.q });
    rest.set("clavicle_l", { t: [0.03, 0.25, 0.09], q: rest.get("clavicle_l")!.q });
    expect(bodyScale(rest, spec)).toBeCloseTo(0.9, 5);
    const out = retargetClip(clip(), rest, spec);
    const t = (n: string) => Array.from(out.tracks.find((x) => x.name === n)!.values);
    t("pelvis.position").slice(0, 3).forEach((v, i) => expect(v).toBeCloseTo(rest.get("pelvis")!.t[i], 6));
    expect(t("pelvis.position")[5]).toBeCloseTo(rest.get("pelvis")!.t[2] + (0.8 - pel[2]) * 0.9, 5);
    expect(t("clavicle_l.position")[1]).toBeCloseTo(0.25, 5);            // rest length kept
    expect(t("clavicle_l.position")[4]).toBeCloseTo(0.25 + 0.027, 5);     // the shrug offset carried over
    expect(out.tracks.some((x) => x.name.startsWith("hair_01"))).toBe(false);
  });

  it("transfers rotation as the change from rest when the target's rest differs slightly", () => {
    const rest = canonRest();
    const rc = new THREE.Quaternion().fromArray(rest.get("upperarm_l")!.q);
    const off = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.1);
    const rt = rc.clone().premultiply(off);
    rest.set("upperarm_l", { t: rest.get("upperarm_l")!.t, q: rt.toArray() as Quat });
    const out = retargetClip(clip(), rest, spec);
    const v = Array.from(out.tracks.find((x) => x.name === "upperarm_l.quaternion")!.values);
    expect(new THREE.Quaternion().fromArray(v, 0).angleTo(rt)).toBeLessThan(2e-3);   // rest frame lands on the target's rest (float32, 6-decimal spec)
    const want = new THREE.Quaternion().fromArray(rotX(30)).multiply(rc.clone().invert()).multiply(rt);
    expect(new THREE.Quaternion().fromArray(v, 4).angleTo(want)).toBeLessThan(2e-3);
  });
});
