import * as T from "three";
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
