import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { beforeAll, it, expect } from "vitest";
import { Leg } from "../street/feet";
import { ground, visible, walk } from "../street/space";

const rig = new Map<string, T.Object3D>();
let model: T.Group, mix: T.AnimationMixer;
let clips: T.AnimationClip[];
beforeAll(async () => {
  const bytes = await readFile(
    "public/assets/models/characters/anim-walk-idle-v2.glb",
  );
  const gl = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      "",
    );
  model = gl.scene;
  clips = gl.animations;
  model.traverse((o) => {
    rig.set(o.name, o);
  });
  mix = new T.AnimationMixer(model);
  mix.clipAction(gl.animations.find((t) => t.name === "AimOneHand")!).play();
});

it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2])(
  "keeps loaded feet planted moving at %s radians",
  (angle) => {
    const velocity = new T.Vector3(
      Math.sin(angle) * 1.5,
      0,
      Math.cos(angle) * 1.5,
    );
    const leg = new Leg(rig, 1);
    const previous = new T.Vector3();
    let maxSlip = 0,
      maxMove = 0,
      lowest = 1,
      observations = 0;
    for (let i = 0; i < 120; i++) {
      // AnimationMixer skips identical bindings, so explicitly reset solved joints.
      const take = i % 2 ? 0.88 : 0.91;
      mix.setTime(take);
      model.position.copy(velocity).multiplyScalar(i / 60);
      model.rotation.y = 0.45;
      rig.get("pelvis")!.position.z -= 0.06;
      const phase = (i % 42) / 42;
      const { x, z } = model.position;
      leg.step(x, z, 0.45, velocity.x, velocity.z, phase, 1, true);
      const ankle = leg.foot.getWorldPosition(new T.Vector3());
      const change = ankle.distanceTo(previous);
      if (i > 42 && phase > 0.04 && phase < 0.46) {
        maxSlip = Math.max(maxSlip, change);
        observations++;
      }
      if (i > 42) maxMove = Math.max(maxMove, change);
      lowest = Math.min(lowest, ankle.y);
      previous.copy(ankle);
    }

    expect(observations).toBeGreaterThan(20);
    expect(maxSlip).toBeLessThan(0.01);
    expect(maxMove).toBeLessThan(0.095);
    expect(lowest).toBeGreaterThan(0.05);
  },
);
it("the opening composition has clear sight, a walkable path and a curb", () => {
  const p = { x: -19.8, z: 52.85 },
    q = { x: -14.4, z: 46.2 };
  expect(visible(p, q)).toBe(true);
  expect(visible({ x: -21, z: 52 }, { x: -21, z: 46 })).toBe(false);
  expect(ground(p)).toBe(-0.15);
  expect(ground(q)).toBeCloseTo(0);
  expect(walk(p, q.x - p.x, q.z - p.z, []).x).toBeCloseTo(q.x, 1);
});
it.each([
  ["Walk", 1.6],
  ["Run", 4.2],
] as const)(
  "preserves toe contact through consecutive %s cycles",
  (name, speed) => {
    mix.stopAllAction();
    model.position.set(0, 0, 0);
    model.rotation.y = 0;
    const clip = clips.find((c) => c.name === name)!;
    mix.clipAction(clip).play();
    const leg = new Leg(rig, 1),
      prev = new T.Vector3(),
      pos = new T.Vector3();
    let slip = 0,
      min = 10,
      n = 0;
    const run = name === "Run";
    for (let frame = 0; frame < 210; frame++) {
      const time = frame / 60,
        phase = (time / clip.duration) % 1;
      mix.setTime(time);
      model.position.z = time * speed;
      leg.stride(phase, Number(run), 1, 1);
      leg.ball.getWorldPosition(pos);
      if (phase > (run ? 0.21 : 0.15) && phase < (run ? 0.28 : 0.45)) {
        slip = Math.max(slip, Math.hypot(pos.x - prev.x, pos.z - prev.z));
        n++;
      }
      min = Math.min(min, pos.y);
      prev.copy(pos);
    }
    expect(n).toBeGreaterThan(8);
    expect(min).toBeGreaterThan(-0.01);
    expect(slip).toBeLessThan(0.012);
  },
);
