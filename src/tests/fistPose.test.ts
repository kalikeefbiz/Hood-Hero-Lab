import { describe, expect, it } from "vitest";
import { BodyRig } from "../astra/bodies/fit.js";
import { typeOf } from "../astra/bodies/types.js";
import { Motion, type AstraEnvironment } from "../astra/motion.js";
import { Pose, STOUT, TRIM } from "../astra/pose.js";
import { V } from "../astra/rig.js";
import type { FistAct, Punch } from "../sim/streetTypes";
import { brawl } from "../strip/brawl";
import { FistPose } from "../strip/player/fistPose";
import { Falling, bellyOf } from "../strip/player/wounded";
import { fistOf, newFight, stepFight, throwMove } from "../systems/Fists";

const flat = (): AstraEnvironment => ({ id: 0, spawn: V(), heading: 0, radius: 1e9, blocks: [], height: () => 0 });
function standing(body: string) {
  const m = new Motion(0, flat()), type = typeOf(body), rig = new BodyRig(type);
  for (let i = 0; i < 30; i++) m.tick(1 / 60, { move: V(), speed: 0.01, heading: 0, strafe: false });
  rig.follow(m.rig);
  const still = rig.list.map((b) => b.local.clone()), root = rig.root.clone(), pose = new Pose(type.stout ? STOUT : TRIM), fists = new FistPose();
  const show = (act: FistAct, t: number, where = { x: 0, z: 0 }) => {
    rig.list.forEach((b, i) => b.local.copy(still[i]!)); rig.root.copy(root); rig.fk();
    fists.apply(rig, pose, 1 / 60, t, 3, act, 1, where, 1);
  };
  return { rig, type, show };
}
const at = (rig: BodyRig, name: string) => rig.b[name]!.p.clone();

describe("a fistfight on a body", () => {
  for (const body of ["male-athletic", "male-heavy", "nadine"]) for (const how of ["jab", "cross", "hook", "upper", "wild"] as Punch[])
    it(`${body}: a ${how} reaches their face where it lands, off both feet`, () => {
      const { rig, show } = standing(body), side = how === "jab" || how === "hook" ? 1 : -1, hand = side > 0 ? "hand.L" : "hand.R";
      for (let i = 0; i < 30; i++) show({ move: "guard", at: 0, side }, i / 60);
      const guard = at(rig, hand);
      let was = at(rig, "head"), jump = 0;
      // Only the other side throws the wild one, and theirs take twice as long.
      const frames = how === "wild" ? 56 : 26;
      for (let i = 0; i <= frames; i++) {
        show({ move: "swing", at: i / frames, side, how, far: 1.05 }, 0.5 + i / 60);
        const now = at(rig, "head"); jump = Math.max(jump, now.distanceTo(was)); was = now;
        if (i === frames / 2) {
          const fist = at(rig, hand);
          expect(fist.z - guard.z).toBeGreaterThan(0.2);
          expect(fist.z).toBeGreaterThan(0.58);
          expect(fist.y).toBeGreaterThan(1.25);
        }
        for (const f of ["foot.L", "foot.R"]) { expect(at(rig, f).y).toBeGreaterThan(0.05); expect(at(rig, f).y).toBeLessThan(0.3); }
      }
      expect(jump).toBeLessThan(0.12);
    });

  it("what lands moves them whatever they are doing, once each, and it wears off", () => {
    const { rig, show } = standing("male-athletic"), took = (n: number) => ({ n, how: "cross" as const, side: -1 as const, hard: 1 });
    for (let i = 0; i < 30; i++) show({ move: "guard", at: 0, side: 1, took: took(0) }, 1);
    const before = at(rig, "head");
    let most = 0;
    for (let i = 0; i < 20; i++) { show({ move: "guard", at: 0, side: 1, took: took(1) }, 1); most = Math.max(most, at(rig, "head").distanceTo(before)); }
    expect(most).toBeGreaterThan(0.06);
    for (let i = 0; i < 120; i++) show({ move: "guard", at: 0, side: 1, took: took(1) }, 1);
    expect(at(rig, "head").distanceTo(before)).toBeLessThan(0.01);
  });

  it("feet stay planted while the body drifts, and step when it has gone too far", () => {
    const { rig, show } = standing("male-athletic");
    for (let i = 0; i < 30; i++) show({ move: "guard", at: 0, side: 1 }, 1);
    // Drawn at the body's own origin: a planted foot moves back by as much as the body went on.
    const foot = at(rig, "foot.R").z;
    show({ move: "guard", at: 0, side: 1 }, 1, { x: 0, z: 0.03 });
    expect(at(rig, "foot.R").z - foot).toBeCloseTo(-0.03, 1);
    for (let i = 0; i < 60; i++) show({ move: "guard", at: 0, side: 1 }, 1, { x: 0, z: 0.5 });
    expect(Math.abs(at(rig, "foot.R").z - foot)).toBeLessThan(0.11);
  });

  for (const body of ["male-athletic", "male-heavy", "nadine"]) for (const mirror of [false, true])
    it(`${body} goes down from a punch and is back on their feet by the end${mirror ? ", other side" : ""}`, () => {
      const { rig, type } = standing(body), tall = at(rig, "head").y, f = new Falling(rig, "floored", 0, mirror, 0, bellyOf(type));
      let low = 9, jump = 0, was = at(rig, "pelvis");
      while (!f.still) { f.apply(rig, 1 / 60); low = Math.min(low, at(rig, "head").y); const now = at(rig, "pelvis"); jump = Math.max(jump, now.distanceTo(was)); was = now; for (const j of ["head", "pelvis", "hand.L", "hand.R", "foot.L", "foot.R"]) expect(at(rig, j).y, j).toBeGreaterThan(-0.01); }
      expect(low).toBeLessThan(0.4);
      expect(jump).toBeLessThan(0.1);
      expect(at(rig, "head").y).toBeGreaterThan(tall - 0.12);
    });
});

describe("who throws what", () => {
  it("the player's punches one after another are a combination, and start over after a rest", () => {
    const f = newFight(1000, 1), ways: string[] = [], swing = () => { f.you.wind = 100; throwMove(f, "swing"); ways.push(f.you.how); for (let i = 0; i < 30; i++) { f.next = 9; stepFight(f, 1 / 60, 1, () => 0.9); } };
    for (let i = 0; i < 4; i++) swing();
    for (let i = 0; i < 60; i++) { f.next = 9; stepFight(f, 1 / 60, 1, () => 0.9); }
    swing();
    expect(ways).toEqual(["jab", "cross", "hook", "upper", "jab"]);
    expect(f.them.took.n).toBe(5);
    expect(fistOf(f.them, "them", 1).took?.how).toBe("jab");
  });

  it("two people brawling agree on who hit who", () => {
    let hits = 0;
    for (let t = 0; t < 60; t += 1 / 30) {
      const a = brawl(t, 0, 1), b = brawl(t, 1, 1);
      expect([a.move, b.move].filter((m) => m === "swing" || m === "shove").length).toBeLessThan(2);
      if (a.move === "hit") { hits++; expect(["swing", "shove"]).toContain(b.move); }
      if (b.move === "hit") { hits++; expect(["swing", "shove"]).toContain(a.move); }
    }
    expect(hits).toBeGreaterThan(50);
  });
});
