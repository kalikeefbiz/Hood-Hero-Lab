import { describe, expect, it } from "vitest";
import { BodyRig } from "../astra/bodies/fit.js";
import { typeOf } from "../astra/bodies/types.js";
import { Pose, STOUT, TRIM } from "../astra/pose.js";
import { Motion, type AstraEnvironment } from "../astra/motion.js";
import { V } from "../astra/rig.js";
import { FALL_TIME, Falling, Wounded, bellyOf, fallFor, type Fall } from "../strip/player/wounded";

const flat = (): AstraEnvironment => ({ id: 0, spawn: V(), heading: 0, radius: 1e9, blocks: [], height: () => 0 });
function standing(body: string) {
  const m = new Motion(0, flat()), type = typeOf(body), rig = new BodyRig(type);
  for (let i = 0; i < 30; i++) m.tick(1 / 60, { move: V(), speed: 0.01, heading: 0, strafe: false });
  rig.follow(m.rig);
  return { rig, type };
}
const JOINTS = ["pelvis", "chest", "head", "hand.L", "hand.R", "shin.L", "shin.R", "foot.L", "foot.R"];

describe("shot and going down", () => {
  for (const body of ["male-athletic", "male-heavy", "nadine"]) for (const kind of Object.keys(FALL_TIME) as Fall[]) for (const mirror of [false, true])
    it(`${body} ends up lying on the ground, not in it or over it: ${kind}${mirror ? ", other side" : ""}`, () => {
      const { rig, type } = standing(body), f = new Falling(rig, kind, 0, mirror, 0, bellyOf(type));
      let was = rig.b["pelvis"]!.p.clone(), jump = 0;
      while (!f.still) {
        f.apply(rig, 1 / 60);
        const now = rig.b["pelvis"]!.p;
        jump = Math.max(jump, now.distanceTo(was)); was = now.clone();
      }
      // Nobody teleports on the way: 6 m/s is faster than anything falls from standing.
      expect(jump).toBeLessThan(0.1);
      for (const j of JOINTS) {
        const y = rig.b[j]!.p.y;
        expect(y, j).toBeGreaterThan(0);
        expect(y, j).toBeLessThan(0.62);
        expect(Number.isFinite(y)).toBe(true);
      }
      expect(rig.b["head"]!.p.y).toBeLessThan(0.4);
      expect(f.done).toBe(kind !== "curl");
    });

  it("goes the way the round pushed, and somebody who lives goes down holding it", () => {
    expect(fallFor(true, false, { x: 0, z: -1 }, 0)).toBe("back");
    expect(fallFor(true, false, { x: 0, z: 1 }, 0)).toBe("front");
    expect(fallFor(true, true, { x: 0, z: 1 }, 0)).toBe("crumple");
    expect(fallFor(false, true, { x: 0, z: 1 }, 0)).toBe("curl");
  });

  it("the limp leaves the feet where the walk put them, and comes off without a trace", () => {
    for (const body of ["male-athletic", "male-heavy"]) {
      const { rig, type } = standing(body), pose = new Pose(type.stout ? STOUT : TRIM), w = new Wounded(type, 1);
      const before = rig.list.map((b) => b.q.clone()), foot = rig.b["foot.L"]!.p.clone(), head = rig.b["head"]!.p.y;
      w.hurt = 0.8;
      for (let i = 0; i < 60; i++) { w.apply(rig, pose, 1 / 60, i / 60, 0, 0); if (i < 59) w.restore(rig); }
      expect(rig.b["foot.L"]!.p.distanceTo(foot)).toBeLessThan(0.01);
      expect(rig.b["head"]!.p.y).toBeLessThan(head - 0.03);
      w.restore(rig);
      rig.list.forEach((b, i) => expect(b.q.angleTo(before[i]!)).toBeLessThan(1e-3));
    }
  });
});
