// Jump, fence vault, fence climb, crouch and cover: where they can happen on the real map, where they
// land, and that hands and feet meet what they touch on Astra's rig.
import type { Quaternion } from "three";
import { describe, expect, it } from "vitest";
import { FENCES } from "../strip/cityMap";
import fenceTops from "../strip/generated/fenceTops.json";
import { PlayerController } from "../strip/player/controller";
import { MAP_SOLIDS, blocked, type Solids } from "../strip/player/collision";
import { climbMove, jumpMove, leapMove, sampleMove, vaultMove } from "../strip/player/moves";
import { BodyRig } from "../astra/bodies/fit.js";
import { typeOf } from "../astra/bodies/types.js";
import { MoveLayer, fitCrossing } from "../strip/player/moveLayer";
import { findCrossing, landing } from "../strip/player/traverse";
import { Motion } from "../astra/motion.js";
import { smooth, V } from "../astra/rig.js";

const DT = 1 / 60;
const idle = { x: 0, y: 0, cameraYaw: 0 }, forward = { x: 0, y: 1, cameraYaw: 0 };
const open = (o: Partial<Solids> = {}): Solids => ({ rects: [], segments: [], circles: [], bounds: { x0: -50, x1: 50, z0: -50, z1: 50 }, ...o });
/** A fence across the player's path at z = 0, with the height of a real one. */
const fence = (id: string) => ({ id, ax: -4, az: 0, bx: 4, bz: 0 });
const LOW = "lil-bit-fence-1", TALL = "lil-bit-fence-10", COURT = "lot-court-back";
const player = (solids: Solids, z = -1) => new PlayerController({ x: 0, z, heading: 0, solids });
const play = (p: PlayerController, input = idle, limit = 4) => {
  for (let t = 0; p.busy && t < limit; t += DT) p.update(DT, input);
  return p;
};

/** Walking from here, there is either a lot of open ground or something else to go over: never a trap. */
const free = new Set<string>();
function wayOut(x0: number, z0: number) {
  const step = 0.4, key = (i: number, j: number) => `${i},${j}`;
  const i0 = Math.round(x0 / step), j0 = Math.round(z0 / step), seen = new Set([key(i0, j0)]), queue = [[i0, j0]];
  let out = false;
  while (queue.length && !out) {
    const [i, j] = queue.shift()!, x = i * step, z = j * step;
    out = free.has(key(i, j)) || seen.size > 4000 || [0, 1, 2, 3].some((q) => findCrossing(x, z, (q * Math.PI) / 2, 0.3, MAP_SOLIDS));
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (seen.has(key(a, b)) || blocked(a * step, b * step, 0.3)) continue;
      seen.add(key(a, b)); queue.push([a, b]);
    }
  }
  if (out) for (const k of seen) free.add(k);
  return out;
}

describe("going over things", () => {
  it("knows how high every fence in the city is drawn", () => {
    const tops = fenceTops as Record<string, number>;
    expect(FENCES.filter((f) => !tops[f.id]).map((f) => f.id)).toEqual([]);
  });

  it("vaults a yard fence and climbs a tall one, landing on the far side", () => {
    for (const [id, kind] of [[LOW, "vault"], [TALL, "climb"]] as const) {
      const p = player(open({ segments: [fence(id)] }));
      expect(p.crossing()?.kind).toBe(kind);
      expect(p.jump()).toBe(true);
      expect(p.jump()).toBe(false); // committed
      play(p);
      expect(p.busy).toBe(false);
      expect(p.z).toBeGreaterThan(0.6);
    }
  });

  it("keeps the run going through a vault", () => {
    const p = player(open({ segments: [fence(LOW)] }), -6);
    while (p.z < -1.3) p.update(DT, forward);
    p.jump();
    let t = 0;
    for (; p.busy; t += DT) p.update(DT, forward);
    expect(t).toBeLessThan(1.3);
    expect(p.speed).toBeGreaterThan(1.8);
  });

  it("only jumps at a fence that is too high, and never through a wall behind a low one", () => {
    const high = player(open({ segments: [fence(COURT)] }));
    expect(high.crossing()).toBeNull();
    high.jump(); play(high, forward);
    expect(high.z).toBeLessThan(0);
    const wall = player(open({ segments: [fence(LOW)], rects: [{ id: "house", x0: -4, x1: 4, z0: 1, z1: 6 }] }));
    expect(wall.crossing()).toBeNull();
  });

  it("does not go over something it is not facing", () => {
    const p = player(open({ segments: [fence(LOW)] }));
    p.heading = Math.PI;
    expect(p.crossing()).toBeNull();
  });

  it("lands clear of every wall and fence, from both sides of every fence in the city", () => {
    let crossings = 0;
    const stuck: string[] = [];
    for (const f of FENCES) {
      const len = Math.hypot(f.bx - f.ax, f.bz - f.az), ux = (f.bx - f.ax) / len, uz = (f.bz - f.az) / len;
      for (let s = 0.5; s < len; s += 1.5) for (const side of [1, -1]) {
        const nx = -uz * side, nz = ux * side;
        const x = f.ax + ux * s - nx * 0.7, z = f.az + uz * s - nz * 0.7;
        if (blocked(x, z, 0.3)) continue;
        const c = findCrossing(x, z, Math.atan2(nx, nz), 0.3, MAP_SOLIDS);
        if (!c) continue;
        crossings++;
        const [lx, lz] = landing(c);
        expect(blocked(lx, lz, 0.3), `${f.id} at ${s}`).toBe(false);
        if (!wayOut(lx, lz)) stuck.push(`${f.id} at ${s}`);
      }
    }
    expect(stuck).toEqual([]);
    expect(crossings).toBeGreaterThan(400);
  });
});

describe("jumping", () => {
  it("jumps on the spot from standing and carries the run from running", () => {
    const still = player(open());
    still.jump(); play(still);
    expect(Math.hypot(still.x, still.z + 1)).toBeLessThan(0.01);
    const run = player(open(), -20);
    for (let i = 0; i < 60; i++) run.update(DT, forward);
    const from = run.z;
    run.jump(); play(run);
    expect(run.z - from).toBeGreaterThan(2.5);
    expect(run.motion).toBe("run");
  });

  it("stops at a wall in mid-air", () => {
    const p = player(open({ rects: [{ id: "wall", x0: -5, x1: 5, z0: 0, z1: 1 }] }), -9);
    while (p.z < -1.5) p.update(DT, forward);
    p.jump(); play(p, forward);
    expect(p.z).toBeLessThanOrEqual(-0.299);
  });
});

describe("crouch and cover", () => {
  const car = open({ rects: [{ id: "car", top: 1.3, x0: -2.5, x1: 2.5, z0: 0, z1: 1.8 }] });
  it("crouches slowly and stands back up", () => {
    const p = player(open());
    p.crouch();
    for (let i = 0; i < 60; i++) p.update(DT, forward);
    expect(p.crouched).toBe(true);
    expect(p.speed).toBeLessThan(1.6);
    p.crouch();
    for (let i = 0; i < 60; i++) p.update(DT, forward);
    expect(p.speed).toBeGreaterThan(4);
  });

  it("settles against a car, moves along it, stops at its end and leaves when pulled away", () => {
    const p = player(car, -0.8);
    p.crouch();
    for (let i = 0; i < 60; i++) p.update(DT, idle);
    expect(p.cover?.gap).toBeCloseTo(0.4, 1);
    expect(p.cover?.side).not.toBe(0);
    for (let i = 0; i < 400; i++) p.update(DT, { x: -1, y: 0, cameraYaw: 0 });
    expect(p.cover).not.toBeNull();
    expect(p.x).toBeCloseTo(2.3, 1);
    for (let i = 0; i < 20; i++) p.update(DT, { x: 0, y: -1, cameraYaw: 0 });
    expect(p.cover).toBeNull();
    expect(p.crouched).toBe(true);
  });

  it("is not offered by a chain-link fence", () => {
    expect(player(open({ segments: [fence(LOW)] }), -0.5).coverHere()).toBeNull();
  });
});

describe("on the rig", () => {
  const street = { id: 0, spawn: V(), heading: 0, radius: 1e9, blocks: [], height: () => 0 };
  const cases = [["vault", vaultMove(1.2, 0.05, -0.74, 4.2), 1.2], ["standing vault", vaultMove(0.9, 0.5, -0.4, 0), 0.9], ["left-hand vault", vaultMove(1.2, 0.05, -0.74, 1, true), 1.2],
    ["climb", climbMove(1.8, 0.05, -0.5), 1.8], ["low climb", climbMove(1.5, 0.05, -0.5), 1.5],
    ["jump", jumpMove(), 0], ["leap", leapMove(), 0]] as const;
  it.each([
    ["female-heavy", climbMove(1.8, 0.05, -0.5), 1.8],
    ["male-short", vaultMove(1.2, 0.05, -0.74, 1, true), 1.2],
    ["male-heavy", vaultMove(1.2, 0.05, -0.74, 4.2), 1.2],
    ["female-short", climbMove(1.5, 0.05, -0.5), 1.5],
  ] as const)("%s: fit the rail to the body without ankle or wrist flips", (id, move, top) => {
    const type = typeOf(id), rig = new BodyRig(type), m = new Motion(0, street);
    const layer = new MoveLayer(type.stout ? 0.6 : 1), previous = new Map<string, Quaternion>();
    let contacts = 0, worst = 0, low = Infinity, miss = 0;
    for (let i = 0; i <= Math.floor(move.duration / DT); i++) {
      const t = i * DT, pose = fitCrossing(sampleMove(move, t), top, type.scale);
      const hips = V(0, 0, pose.hip[2]);
      rig.follow(m.rig);
      layer.apply(rig, { at: hips, yaw: 0, speed: 0, time: t, crouch: 0, cover: null, empty: true },
        { pose, origin: V(), yaw: 0, hips, weight: 1, depth: 0.05 / type.scale });
      for (const b of rig.list) {
        worst = Math.max(worst, previous.get(b.name)?.angleTo(b.local) ?? 0);
        previous.set(b.name, b.local.clone());
      }
      for (const [sd, hand] of [[".L", pose.handL], [".R", pose.handR]] as const) {
        low = Math.min(low, rig.b["foot" + sd].p.y - 0.084, rig.b["toe" + sd].p.y - 0.028);
        if (hand[3] <= 0.98) continue;
        contacts++;
        // The wrist rides up as the palm rolls over the edge.
        const wrist = rig.b["hand" + sd].p;
        miss = Math.max(miss, wrist.distanceTo(V(hand[0], top / type.scale + 0.045, hand[2])));
      }
      layer.restore(rig);
    }
    expect(contacts).toBeGreaterThan(0);
    expect(miss).toBeLessThan(0.055);
    expect(low).toBeGreaterThan(-0.001);
    expect(worst).toBeLessThan(Math.PI / 4);
  });

  it.each(cases)("%s: planted hands stay on the top and feet stay out of the ground", (_name, move, top) => {
    const m = new Motion(0, street), layer = new MoveLayer();
    let miss = 0, missAt = 0, low = 1, lowAt = 0;
    for (let t = 0; t <= move.duration; t += DT) {
      const pose = sampleMove(move, t);
      const hips = V(0, 0, pose.hip[2]);
      layer.apply(m.rig, { at: hips, yaw: 0, speed: 0, time: t, crouch: 0, cover: null, empty: true }, { pose, origin: V(), yaw: 0, hips, weight: 1 });
      for (const [s, hand] of [[".L", pose.handL], [".R", pose.handR]] as const) {
        const foot = m.rig.b["foot" + s].p, toe = m.rig.b["toe" + s].p, wrist = m.rig.b["hand" + s].p;
        // Ankle and ball of the foot, each less the height it has standing flat.
        const sole = Math.min(foot.y - 0.084, toe.y - 0.02);
        if (sole < low) { low = sole; lowAt = t; }
        const off = hand[3] > 0.98 ? wrist.distanceTo(V(hand[0], top + 0.045, hand[2])) : 0;
        if (off > miss) { miss = off; missAt = t; }
      }
      layer.restore(m.rig);
    }
    expect(miss, `a planted hand is off the top at ${missAt.toFixed(2)} s`).toBeLessThan(0.08);
    expect(low, `a foot is in the ground at ${lowAt.toFixed(2)} s`).toBeGreaterThan(-0.035);
  });

  it("a running jump takes over from any point of the stride without an arm snapping", () => {
    let worst = 0;
    for (let start = 240; start < 284; start += 4) {
      const m = new Motion(0, street), layer = new MoveLayer(), move = leapMove(), was = new Map<string, Quaternion>();
      for (let i = 0; i < start + 20; i++) {
        layer.restore(m.rig);
        m.tick(DT, { move: V(0, 0, 1), speed: 4.2 });
        const t = (i - start) * DT, at = m.pos.clone().setY(0);
        layer.apply(m.rig, { at, yaw: 0, speed: 4.2, time: i * DT, crouch: 0, cover: null, empty: true },
          t < 0 ? null : { pose: sampleMove(move, t), weight: smooth(0, move.blendIn, t), hips: at, origin: at, yaw: 0 });
        for (const n of ["upperArm.L", "upperArm.R", "forearm.L", "forearm.R", "hand.L", "hand.R"]) {
          const q = m.rig.b[n].q.clone();
          if (t > 0) worst = Math.max(worst, (q.angleTo(was.get(n)!) * 180) / Math.PI);
          was.set(n, q);
        }
      }
    }
    expect(worst).toBeLessThan(32);
  });

  it.each([[false, 1], [true, -1]])("a vault tips the body over the planted arm, legs out the other way (left hand: %s)", (flip, legs) => {
    const m = new Motion(0, street), layer = new MoveLayer();
    for (const [top, depth] of [[1.2, 0.05], [0.75, 0.2], [1.33, 0.7]]) {
      const move = vaultMove(top, depth, -0.44, 1, flip);
      const pose = sampleMove(move, 0.58), hips = V(0, 0, pose.hip[2]);
      layer.apply(m.rig, { at: hips, yaw: 0, speed: 0, time: 0, crouch: 0, cover: null, empty: true }, { pose, origin: V(), yaw: 0, hips, weight: 1 });
      const side = (n: string) => (m.rig.b[n].p.x - m.rig.b["pelvis"].p.x) * legs;
      expect(side("head")).toBeLessThan(-0.3);
      expect(side("foot.L")).toBeGreaterThan(0.4);
      expect(side("foot.R")).toBeGreaterThan(0.4);
      layer.restore(m.rig);
    }
  });

  const all = [...cases, ["deep vault", vaultMove(1.33, 0.7, -0.44, 1), 1.33], ["left-hand run vault", vaultMove(1.2, 0.05, -0.74, 4.2, true), 1.2]] as const;
  it.each(all)("%s: no joint snaps round between two frames, and no elbow folds shut", (_name, move) => {
    const m = new Motion(0, street), layer = new MoveLayer(), was = new Map<string, Quaternion>();
    const snaps: string[] = [];
    for (let t = 0; t <= move.duration; t += DT) {
      const pose = sampleMove(move, t), hips = V(0, 0, pose.hip[2]);
      layer.apply(m.rig, { at: hips, yaw: 0, speed: 0, time: t, crouch: 0, cover: null, empty: true }, { pose, origin: V(), yaw: 0, hips, weight: 1 });
      for (const b of m.rig.list) {
        const turn = ((was.get(b.name)?.angleTo(b.local) ?? 0) * 180) / Math.PI;
        if (turn > 45) snaps.push(`${b.name} ${turn.toFixed(0)} degrees at ${t.toFixed(2)} s`);
        was.set(b.name, b.local.clone());
      }
      for (const s of [".L", ".R"]) {
        const at = (n: string) => m.rig.b[n + s].p.clone(), elbow = at("forearm");
        const fold = (elbow.clone().sub(at("upperArm")).angleTo(at("twist").sub(elbow)) * 180) / Math.PI;
        if (fold > 150) snaps.push(`elbow${s} folded ${fold.toFixed(0)} degrees at ${t.toFixed(2)} s`);
      }
      layer.restore(m.rig);
    }
    expect(snaps).toEqual([]);
  });
});
