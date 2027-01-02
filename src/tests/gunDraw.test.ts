import { Group } from "three";
import { describe, expect, it } from "vitest";
import { BodyRig } from "../astra/bodies/fit.js";
import { typeOf } from "../astra/bodies/types.js";
import { Motion } from "../astra/motion.js";
import { Pose } from "../astra/pose.js";
import { V, type Rig } from "../astra/rig.js";
import { GunDraw, gunInHand } from "../strip/player/gunDraw";

const DT = 1 / 60;
/** One person through a draw; `each` sees every frame. */
function draw(body: string | null, aiming: boolean, speed: number, each: (rig: Rig, t: number, pull: GunDraw, pose: Pose) => void) {
  const type = body ? typeOf(body) : null, m = new Motion(0), fitted = type && new BodyRig(type), rig: Rig = fitted ?? m.rig;
  m.world.radius = m.bound = 1e6;
  const pull = new GunDraw(type), pose = new Pose();
  pull.start();
  for (let t = DT; t < 1.5; t += DT) {
    pose.set(pull.busy ? "off" : aiming ? "one" : "low");
    pose.restore(rig); pull.restore(rig);
    m.tick(DT, { move: V(0, 0, speed ? 1 : 0), speed: speed || 0.01 });
    fitted?.follow(m.rig);
    pull.apply(rig, pose, DT, aiming);
    pose.apply(rig, DT, t, !speed);
    pull.place(rig, pose.gun, true);
    each(rig, t, pull, pose);
  }
}

describe("pulling a gun from the waist", () => {
  it("brings both hands to the stomach, and the gun only exists once the hand is on it", () => {
    draw(null, false, 0, (rig, t, _pull, pose) => {
      const chest = rig.b["chest"]!.p;
      if (Math.abs(t - 0.5) < DT / 2) for (const s of [".L", ".R"]) {
        const h = rig.b["hand" + s]!.p.clone().sub(chest);
        expect(Math.abs(h.x)).toBeLessThan(0.17);
        expect(h.z).toBeGreaterThan(0.1);
      }
      if (Math.abs(t - 0.5) > DT) expect(pose.gun.visible).toBe(t > 0.5);
    });
  });
  it("works further out on a bigger stomach", () => {
    const reach = (body: string) => {
      let z = 0;
      draw(body, false, 0, (rig, t) => { if (Math.abs(t - 0.5) < DT / 2) z = Math.min(...[".L", ".R"].map((s) => rig.b["hand" + s]!.p.z - rig.b["chest"]!.p.z)); });
      return z;
    };
    expect(reach("male-heavy") - reach("male-athletic")).toBeGreaterThan(0.1);
  });
  it.each([["male-athletic", false, 0], ["male-heavy", false, 0], ["female-heavy", true, 0], ["male-athletic", true, 4.4], ["male-short", false, 1.4]] as const)("moves without a snap on %s (aim %s, %s m/s) and hands over to the stance", (body, aiming, speed) => {
    const last = { ".L": V(), ".R": V() }; let worst = 0, first = true, done = false, turn = 0;
    const gun = V(), q = new Group().quaternion; let seen = false;
    draw(body, aiming, speed, (rig, _t, pull, pose) => {
      const root = rig.b["pelvis"]!.p;
      for (const s of [".L", ".R"] as const) {
        const at = rig.b["hand" + s]!.p.clone().sub(root);
        if (!first) worst = Math.max(worst, at.distanceTo(last[s]));
        last[s].copy(at);
      }
      first = false;
      if (pose.gun.visible) { if (seen) turn = Math.max(turn, pose.gun.quaternion.angleTo(q), pose.gun.position.clone().sub(root).distanceTo(gun) * 3); q.copy(pose.gun.quaternion); gun.copy(pose.gun.position).sub(root); seen = true; }
      done = pull.t === null;
    });
    expect(done).toBe(true);
    expect(worst).toBeLessThan(0.11);
    expect(turn).toBeLessThan(0.4);
  });
  it("holds the gun exactly as the stances do", () => {
    for (const kind of ["low", "one", "two"] as const) {
      const m = new Motion(0), pose = new Pose(), mine = new Group();
      pose.set(kind);
      for (let i = 0; i < 60; i++) { pose.restore(m.rig); m.tick(DT, { move: V(), speed: 0.01 }); pose.apply(m.rig, DT, i * DT); }
      gunInHand(m.rig, mine);
      expect(mine.position.distanceTo(pose.gun.position)).toBeLessThan(0.02);
      expect(mine.quaternion.angleTo(pose.gun.quaternion)).toBeLessThan(0.05);
    }
  });
});
