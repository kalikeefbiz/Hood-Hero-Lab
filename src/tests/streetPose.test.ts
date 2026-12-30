// The poses of people on the street (src/strip/player/streetPose.ts) on the real rig, and the benches they use.
import { describe, expect, it } from "vitest";
import { Motion } from "../astra/motion.js";
import { Pose } from "../astra/pose.js";
import { V } from "../astra/rig.js";
import { StreetCrowdSim } from "../sim";
import { BENCHES, SEATS, SEAT_FRONT, SEAT_HEIGHT, seatsNear } from "../strip/benches";
import { WALLS } from "../strip/cityMap";
import { StreetPose, type StreetAct } from "../strip/player/streetPose";

function run(act: (t: number) => StreetAct | null, seconds: number, each: (t: number, m: Motion, s: StreetPose) => void) {
  const m = new Motion(0, { id: 0, spawn: V(0, 0, 0), heading: 0, radius: 1e9, blocks: [], height: () => 0 }), pose = new Pose(), street = new StreetPose();
  for (let i = 0; i < seconds * 60; i++) {
    street.restore(m.rig);
    m.tick(1 / 60, { move: V(), speed: 0.01, heading: 0, strafe: false });
    street.apply(m.rig, pose, 1 / 60, i / 60, act(i / 60), 0, 1);
    each(i / 60, m, street);
  }
}

describe("street poses", () => {
  it.each([3, 4])("sits on the bench with both feet on the ground, and gets there without a jump (look %i)", (look) => {
    let last: Record<string, { x: number; y: number; z: number }> | null = null, most = 0;
    run((t) => (t > 1 && t < 5 ? { seat: SEAT_HEIGHT, look } : null), 7, (t, m, s) => {
      const b = m.rig.b, now = Object.fromEntries(["pelvis", "head", "hand.L", "hand.R", "foot.L", "foot.R", "shin.L"].map((n) => [n, b[n].p.clone()]));
      if (last && t > 0.5) for (const n in now) most = Math.max(most, Math.hypot(now[n].x - last[n].x, now[n].y - last[n].y, now[n].z - last[n].z));
      last = now;
      if (t < 3 || t > 4.9) return;
      expect(s.seated).toBe(1);
      expect(b.pelvis.p.y - SEAT_HEIGHT).toBeGreaterThan(0.08);
      expect(b.pelvis.p.y - SEAT_HEIGHT).toBeLessThan(0.16);
      for (const n of ["foot.L", "foot.R"]) { expect(b[n].p.y).toBeGreaterThan(0.07); expect(b[n].p.y).toBeLessThan(0.11); }
    });
    expect(most).toBeLessThan(0.05); // metres in one frame
  });

  it("brings the food to the mouth and takes it away again", () => {
    let near = 9, far = 0;
    run(() => ({ hold: "food", look: 0 }), 8, (t, m, s) => {
      if (t < 1) return;
      expect(s.prop.children.at(-1)!.visible).toBe(true);
      const head = m.rig.b.head, mouth = head.p.clone().add(V(0, 0.035, 0.115).applyQuaternion(head.q)), d = s.prop.children.at(-1)!.position.distanceTo(mouth);
      near = Math.min(near, d); far = Math.max(far, d);
    });
    expect(near).toBeLessThan(0.1);
    expect(far).toBeGreaterThan(0.2);
  });

  it("carries a bag by its handles, off the ground, and puts it away", () => {
    run((t) => (t < 3 ? { hold: "bag", look: 1 } : null), 5, (t, m, s) => {
      if (t > 1 && t < 3) {
        expect(s.prop.children.at(-1)!.position.distanceTo(m.rig.b["hand.R"].p)).toBeLessThan(0.12);
        expect(s.prop.children.at(-1)!.position.y - 0.46).toBeGreaterThan(0.1);
      }
      if (t > 4) expect(s.prop.children.at(-1)!.visible).toBe(false);
    });
  });
});

describe("street gestures", () => {
  it("keep the wrists within reach and never jerk them, coming, going and changing", () => {
    for (const kind of ["talk", "listen", "phone", "smoke", "lean", "sweep", "vend", "vigil", "warm", "dice", "watch", "backoff", "duck", "chess"] as const) for (const look of [0, 1, 2]) {
      let last: ReturnType<typeof V> | null = null, most = 0;
      run((t) => (t < 4 ? { does: { kind, speaks: t > 2 }, look } : null), 6, (_t, m) => {
        const hand = m.rig.b["hand.R"].p.clone().sub(m.rig.root);
        expect(Number.isFinite(hand.x + hand.y + hand.z), kind).toBe(true);
        if (last) most = Math.max(most, hand.distanceTo(last));
        last = hand;
      });
      expect(most, `${kind} ${look}: metres in one frame`).toBeLessThan(0.09);
    }
  });
});

describe("benches", () => {
  it("lists every bench that stands in the city, with room in front of each seat", () => {
    const solid = WALLS.filter((w) => /-bench-\d/.test(w.id)).map((w) => ({ x: (w.x0 + w.x1) / 2, z: (w.z0 + w.z1) / 2 }));
    for (const s of solid) expect(BENCHES.filter((b) => Math.hypot(b.x - s.x, b.z - s.z) < 0.2), `bench at ${s.x}, ${s.z}`).toHaveLength(1);
    expect(BENCHES.length).toBe(solid.length);
    for (const s of SEATS) {
      expect(Math.hypot(s.x - s.front.x, s.z - s.front.z)).toBeCloseTo(SEAT_FRONT);
      expect(seatsNear(s.front.x, s.front.z, 0.3)[0].id).toBe(s.id);
    }
  });

  it("only seats people at a real, free seat", () => {
    const sim = new StreetCrowdSim({ seed: 20261226 });
    const at = { player: { x: 218, z: 60 }, seen: () => true, targetCount: 50, hourOfDay: 14, danger: null };
    let sat = 0;
    for (let i = 0; i < 30 * 240; i++) {
      const people = sim.step(1 / 30, at).filter((p) => p.doing === "sit" && p.speed < 0.1);
      const seats = people.map((p) => seatsNear(p.x, p.z, 0.3)[0]?.id);
      if (i % 15 === 0) sat += seats.filter(Boolean).length;
      expect(new Set(seats.filter(Boolean)).size).toBe(seats.filter(Boolean).length);
    }
    expect(sat).toBeGreaterThan(60);
  }, 60_000);
});
