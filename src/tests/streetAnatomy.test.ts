import * as T from "three";
import { ground } from "../street/space";
import { beforeAll, expect, it, vi } from "vitest";
import { castBodies } from "./streetCast";
import type { Body } from "../street/body";

let actors: Body[];
beforeAll(async () => {
  actors = await castBodies();
}, 60000);
const vec = new T.Vector3(),
  other = new T.Vector3();
function surface(b: Body) {
  let face!: T.SkinnedMesh;
  b.model.traverse((o) => {
    if (o instanceof T.SkinnedMesh && o.geometry.getAttribute("_throat"))
      face = o;
  });
  return face;
}
function sectionArea(mesh: T.SkinnedMesh, ids: number[]) {
  const geometry = mesh.geometry;
  const marker = geometry.getAttribute("_landmark");
  const angle = (i: number) => Math.atan2(marker.getX(i), marker.getZ(i) - 18);
  ids.sort((a, b) => angle(a) - angle(b));
  const sum = new T.Vector3(),
    center = mesh.getVertexPosition(ids[0], new T.Vector3());
  for (let i = 1; i < ids.length - 1; i++) {
    mesh.getVertexPosition(ids[i], vec).sub(center);
    mesh.getVertexPosition(ids[i + 1], other).sub(center);
    sum.add(vec.cross(other));
  }
  return sum.length() * 0.5;
}
it("keeps both sides of every jaw edge welded, including across UV islands", () => {
  for (const b of actors) {
    const mesh = surface(b),
      g = mesh.geometry;
    const landmark = g.getAttribute("_landmark"),
      pos = g.getAttribute("position");
    const skin = g.getAttribute("skinIndex"),
      w = g.getAttribute("skinWeight");
    const fade = g.getAttribute("_throat");
    const indices = g.getIndex()!;
    const edges = new Map<string, number>();
    const verts = new Map<string, number>();
    const ids = Array.from({ length: pos.count }, (_, i) => {
      const key = vec
        .fromBufferAttribute(pos, i)
        .toArray()
        .map((x) => x.toFixed(6))
        .join();
      if (!verts.has(key)) verts.set(key, i);
      const first = verts.get(key)!;
      if (first !== i && fade.getX(i) > 0.98) {
        expect(
          new T.Vector3().fromBufferAttribute(g.getAttribute("normal"), first),
        ).toEqual(
          new T.Vector3().fromBufferAttribute(g.getAttribute("normal"), i),
        );
        for (const channel of [skin, w]) {
          for (let c = 0; c < 4; c++) {
            expect(channel.getComponent(first, c)).toBe(
              channel.getComponent(i, c),
            );
          }
        }
      }
      return first;
    });
    for (let i = 0; i < indices.count; i += 3)
      for (let j = 0; j < 3; j++) {
        const a = ids[indices.getX(i + j)],
          c = ids[indices.getX(i + ((j + 1) % 3))];
        if (
          a === c ||
          Math.min(fade.getX(a), fade.getX(c)) < 0.995 ||
          Math.min(landmark.getY(a), landmark.getY(c)) < -63
        )
          continue;
        const key = Math.min(a, c) + "," + Math.max(a, c);
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    expect(edges.size).toBeGreaterThan(2000);
    expect(
      [...edges].filter(([, n]) => n !== 2),
      b.id,
    ).toEqual([]);
  }
});
it("maintains neck volume through a look back, speech, a sprint, both stances and a fall", () => {
  const seed = vi.spyOn(Math, "random").mockReturnValue(0.31);
  try {
    for (const b of actors) {
      const mesh = surface(b),
        g = mesh.geometry;
      const joints = g.getAttribute("skinIndex"),
        w = g.getAttribute("skinWeight");
      const sections = new Map<string, number[]>();
      for (let i = 0; i < joints.count; i++) {
        const name = mesh.skeleton.bones[joints.getX(i)].name;
        if (!name.startsWith("cervical")) continue;
        const key = name + ":" + w.getX(i);
        if (!sections.has(key)) sections.set(key, []);
        sections.get(key)!.push(i);
      }
      const rows = [...sections.values()].map((ids) => ({
        ids,
        area: sectionArea(mesh, ids),
      }));
      expect(rows.length).toBeGreaterThanOrEqual(9);
      b.talking?.speak(1.2);
      b.expression?.say(1.2);
      let least = 1,
        most = 1,
        maxJump = 0;
      const prev = b.point("head");
      for (let frame = 0; frame < 322; frame++) {
        b.speed = frame > 67 && frame < 140 ? 4.17 : 0;
        b.focus = frame > 98 && frame < 245;
        b.sprinting = frame > 99 && frame < 140;
        b.twoHands = frame > 178;
        if (frame === 199) b.shoot();
        if (frame === 214) b.stagger();
        if (frame === 235) b.collapse();
        b.update(
          1 / 60,
          0.57,
          frame < 70 ? 0.57 + (frame < 35 ? -1.45 : 1.45) : 0.57,
        );
        const head = b.point("head");
        maxJump = Math.max(maxJump, head.distanceTo(prev));
        prev.copy(head);
        if (frame % 5) continue;
        b.root.updateMatrixWorld(true);
        for (const row of rows) {
          const area = sectionArea(mesh, row.ids);
          least = Math.min(least, area / row.area);
          most = Math.max(most, area / row.area);
        }
      }
      expect(least, b.id).toBeGreaterThan(0.94);
      expect(most, b.id).toBeLessThan(1.03);
      expect(maxJump, b.id).toBeLessThan(0.22);
    }
  } finally {
    seed.mockRestore();
  }
});

it("drives the garment bends independently and keeps paired contacts through recoil", () => {
  for (const b of actors) {
    b.place(0, 46, -0.3);
    const helpers = Array.from(b.bones.values()).filter(
      (j) => j.userData.bendFrom,
    );
    expect(helpers.length).toBe(24);
    const sleeves = (b.bones.get("BrushedCotton") as T.Mesh)
      .morphTargetInfluences!;
    const legs = (b.bones.get("Twill") as T.Mesh).morphTargetInfluences!;
    const length = () => b.point("lowerarm_l").distanceTo(b.point("hand_l"));
    const rest = length();
    let separate = 0,
      knee = 0,
      drift = 0,
      gap = 0;
    for (let frame = 0; frame < 140; frame++) {
      b.speed = frame < 44 ? 4.2 : 0;
      b.z += b.speed / 60;
      b.focus = frame >= 44;
      b.twoHands = frame >= 88;
      if (frame === 112) b.shoot();
      b.update(1 / 60, -0.3, -0.3);
      drift = Math.max(drift, Math.abs(length() - rest));
      if (frame < 44) knee = Math.max(knee, Math.abs(legs[0] - legs[1]));
      if (frame >= 80 && frame < 88)
        separate = Math.max(separate, sleeves[0] - sleeves[1]);
      if (frame > 109)
        gap = Math.max(
          gap,
          b.point("middle_01_l").distanceTo(b.point("middle_01_r")),
        );
    }
    expect(separate, b.id).toBeGreaterThan(0.5);
    expect(knee, b.id).toBeGreaterThan(0.23);
    expect(gap, b.id).toBeLessThan(0.095);
    expect(drift, b.id).toBeLessThan(0.001);
    for (const j of helpers) expect(j.quaternion.length()).toBeCloseTo(1, 4);
  }
});

it("transfers weight one foot at a time through both changes of stance", () => {
  for (const b of actors) {
    b.place(-19.8, 52.85, 2.6);
    b.twoHands = false;
    const tick = () => b.update(1 / 60, 2.6, 2.6);
    for (let i = 0; i < 26; i++) tick();
    b.focus = true;
    for (const paired of [false, true]) {
      b.twoHands = paired;
      const feet = () => [b.point("foot_l"), b.point("foot_r")];
      let base = feet(),
        last = feet(),
        slip = 0;
      const lift = [0, 0];
      for (let i = 0; i < 49; i++) {
        tick();
        const now = feet();
        slip = Math.max(
          slip,
          Math.min(...now.map((v, j) => v.distanceTo(last[j]))),
        );
        now.forEach((v, j) => (lift[j] = Math.max(lift[j], v.y - base[j].y)));
        last = now;
      }
      expect(slip, b.id).toBeLessThan(0.004);
      expect(Math.min(...lift), b.id).toBeGreaterThan(0.033);
      for (const [j, pos] of last.entries())
        expect(pos.y, b.id).toBeCloseTo(base[j].y, 2);
    }
  }
});

it("carries the direction of a lateral impact into the fall", () => {
  const random = vi.spyOn(Math, "random").mockReturnValue(0.51);
  try {
    const b = actors[0];
    for (const side of [-1, 1]) {
      b.place(0, 52, 0);
      b.update(1 / 60, 0, 0);
      b.stagger({ x: -side, z: 52 }, true);
      b.collapse();
      for (let i = 0; i < 75; i++) b.update(1 / 60, 0, 0);
      expect(b.side).toBe(side);
      expect(b.point("head").x * side).toBeGreaterThan(0.16);
    }
  } finally {
    random.mockRestore();
  }
});

it("yields the near shoulder, breaks eye contact and checks the curb", () => {
  const [b, other] = actors;
  b.place(0, 52, 0);
  b.speed = 1.5;
  other.place(0.71, 52.26, 0);
  const sense = b.awareness!;
  for (let i = 0; i < 25; i++) sense.sample(b, actors, 1 / 60);
  expect(sense.yieldSide).toBeGreaterThan(0.85);
  expect(sense.attention).toBeGreaterThan(0.8);
  for (let i = 0; i < 98; i++) sense.sample(b, actors, 1 / 60);
  expect(sense.attention).toBeLessThan(0.01);
  b.place(-12, 47.55, 0);
  b.speed = 1.5;
  for (let i = 0; i < 21; i++) sense.sample(b, [], 1 / 60);
  expect(sense.pitch).toBeGreaterThan(0.15);
});

it("keeps the deformed tread above the curb in both directions", () => {
  for (const b of actors) {
    const shoes = b.bones.get("Leather") as T.SkinnedMesh;
    const pos = shoes.geometry.getAttribute("position");
    const tread = Array.from({ length: pos.count }, (_, i) => i).filter(
      (i) => pos.getY(i) < 0.021,
    );
    expect(tread.length).toBeGreaterThan(100);
    for (const [start, yaw] of [
      [46.7, 0],
      [49, Math.PI],
      [46.82, 0.5],
    ]) {
      b.place(-11, start, yaw);
      let maxDepth = 0,
        air = 0;
      for (let i = 0; i < 92; i++) {
        b.speed = 1.6;
        b.x += (Math.sin(yaw) * b.speed) / 60;
        b.z += (Math.cos(yaw) * b.speed) / 60;
        b.update(1 / 60, yaw, yaw);
        if (Math.abs(b.z - 48) > 0.61) continue;
        b.root.updateMatrixWorld(true);
        let lowest = 1;
        for (const j of tread) {
          shoes.getVertexPosition(j, vec).applyMatrix4(shoes.matrixWorld);
          lowest = Math.min(lowest, vec.y - ground(vec));
        }
        air = Math.max(air, lowest);
        maxDepth = Math.max(maxDepth, -lowest);
      }
      expect(maxDepth, b.id + " facing " + yaw).toBeLessThan(0.012);
      expect(air, b.id + " facing " + yaw).toBeLessThan(0.043);
    }
  }
}, 15000);

it("shortens a careful walk, keeps the support toe still and sounds the landing", () => {
  const intervals = new Map<string, number>();
  for (const b of actors) {
    b.place(-12, 50, 0);
    const toe = b.bones.get("ball_l")!;
    let slip = 0,
      n = 0;
    const strikes: number[] = [];
    for (let i = 0; i < 242; i++) {
      b.speed = 0.74;
      b.z += b.speed / 60;
      const step = b.update(1 / 60, 0, 0);
      toe.getWorldPosition(vec);
      if (i > 40) {
        if (step) {
          strikes.push(i);
          const y = Math.min(
            ...["l", "r"].map((side) =>
              Math.min(
                b.point("foot_" + side).y - 0.065,
                b.point("ball_" + side).y - 0.007,
              ),
            ),
          );
          expect(y + 0.15).toBeLessThan(0.023);
        }
        if (b.phase > 0.17 && b.phase < 0.43) {
          slip = Math.max(slip, other.distanceTo(vec));
          n++;
        }
      }
      other.copy(vec);
    }
    expect(n).toBeGreaterThan(30);
    expect(slip, b.id).toBeLessThan(0.003);
    expect(strikes.length).toBeGreaterThanOrEqual(4);
    const avg =
      (strikes[strikes.length - 1] - strikes[0]) / (strikes.length - 1);
    expect(avg).toBeLessThan(46);
    intervals.set(b.id, avg);
  }
  expect(intervals.get("mookie")!).toBeGreaterThan(
    intervals.get("lil-deuce")! + 3,
  );
});

it("keeps a full-size phone in hand until the hip and releases it before the next action", () => {
  const b = actors[2];
  b.place(0, 46, 0);
  b.gesture("IdlePhone");
  const phone = b.model.getObjectByName("Handset")!;
  for (let i = 0; i < 35; i++) b.update(1 / 60, 0, 0);
  expect(phone.visible).toBe(true);
  const start = phone.getWorldPosition(new T.Vector3()).y;
  let last = start,
    maxStep = 0;
  const hand = b.point("middle_01_r");
  b.alertness = 0.76;
  for (let i = 0; i < 162; i++) {
    if (i === 119) b.focus = true;
    b.update(1 / 60, 0, 0);
    const p = b.point("middle_01_r");
    maxStep = Math.max(maxStep, p.distanceTo(hand));
    hand.copy(p);
    if (!phone.visible) continue;
    phone.getWorldPosition(vec);
    expect(phone.scale.y).toBe(1);
    expect(vec.distanceTo(p)).toBeLessThan(0.085);
    last = vec.y;
  }
  expect(start - last).toBeGreaterThan(0.3);
  expect(phone.visible).toBe(false);
  expect(maxStep).toBeLessThan(0.11);
});

it("lets Deuce extend, withdraw, then bring the gesture back to his chest", () => {
  const b = actors[1];
  b.place(0, 46, 0);
  b.alertness = 0.76;
  for (let i = 0; i < 36; i++) b.update(1 / 60, 0, 0);
  b.talking!.speak(2.4);
  const beats: T.Vector3[] = [];
  for (let i = 0; i <= 90; i++) {
    b.update(1 / 60, 0, 0);
    if (i === 29 || i === 60 || i === 90) beats.push(b.point("middle_01_r"));
  }
  const [out, low, back] = beats;
  expect(out.z - back.z).toBeGreaterThan(0.145);
  expect(out.y - low.y).toBeGreaterThan(0.16);
  expect(back.y - low.y).toBeGreaterThan(0.16);
});
