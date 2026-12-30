// Character review fixture: `strip.html?sandbox&review=<character id>`. A registered character model
// walks a short loop next to the player so the owner can judge it on an iPhone: standing (idle), a walk
// lap, a run lap, corners (turning) and stops, at the simulation's own NPC speeds. It is an explicit,
// labelled preview fixture (AGENTS.md 00A): sandbox only, never in a real campaign or a save, never in
// the simulation's roster or Codex's presence. It decides nothing about anyone's behaviour.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Avatar, type AvatarSpec } from "./player/avatar";
import { AstraAvatar, ASTRA_CAST, castSpec } from "./player/astraAvatar";
import { PASSERSBY, sample } from "./crowdLooks";
import { CITY_CHARACTER_ASSETS, LIKENESS_CHARACTERS } from "./characterAssets";
import type { Motion } from "./player/controller";

/** The middle of the simulation's NPC speed range (src/sim/population.ts: walk 1.24-1.49, run 2.55-3.07). */
const WALK = 1.37, RUN = 2.8;
/** A 6 x 4 m loop: stand, walk two laps, run two laps, walk one, stand. Seconds per phase. */
const PROGRAMME: { speed: number; secs: number }[] = [
  { speed: 0, secs: 4 }, { speed: WALK, secs: 30 / WALK }, { speed: RUN, secs: 40 / RUN }, { speed: WALK, secs: 20 / WALK },
];

export interface ReviewFixture { root: THREE.Group; update(dt: number): void; avatar: Avatar | AstraAvatar; readonly phase: string }

export function startReviewFixture(
  id: string, at: { x: number; z: number; heading: number }, scene: THREE.Scene, loader: GLTFLoader,
  url: (p: string) => string,
): ReviewFixture | null {
  const e = CITY_CHARACTER_ASSETS[id];
  const astra = ASTRA_CAST[id];
  if (!astra && (!e?.clips.walk || !e.clips.run)) return null;
  const spec: AvatarSpec | null = astra || !e ? null : {
    model: e.modelUrl, clips: { idle: e.clips.idle, walk: e.clips.walk!, run: e.clips.run! },
    height: e.heightM ?? 1.8, clipSpeed: e.clipSpeedMps ?? { walk: 1.4, run: 3.6 }, phaseSync: LIKENESS_CHARACTERS.has(id),
  };
  const avatar = astra ? new AstraAvatar(astra, loader, url) : new Avatar(spec!, loader, url);
  avatar.root.name = `review:${id}`;
  scene.add(avatar.root);
  // The loop starts 3 m in front of the player and runs to their right, in the city's frame.
  const fx = Math.sin(at.heading), fz = Math.cos(at.heading), rx = fz, rz = -fx;
  const o = { x: at.x + fx * 3, z: at.z + fz * 3 };
  const W = 6, H = 4, P = 2 * (W + H);
  const along = (s: number) => {
    const d = ((s % P) + P) % P;
    const [a, b, dir] = d < W ? [d, 0, 0] : d < W + H ? [W, d - W, 1] : d < 2 * W + H ? [W - (d - W - H), H, 2] : [0, H - (d - 2 * W - H), 3];
    const dx = [rx, fx, -rx, -fx][dir], dz = [rz, fz, -rz, -fz][dir];
    return { x: o.x + rx * a + fx * b, z: o.z + rz * a + fz * b, heading: Math.atan2(dx, dz) };
  };
  let t = 0, s = 0, speed = 0;
  const total = PROGRAMME.reduce((n, p) => n + p.secs, 0);
  let phase = "idle";
  return {
    root: avatar.root, avatar,
    get phase() { return phase; },
    update(dt: number) {
      t = (t + dt) % total;
      let k = t, want = 0;
      for (const p of PROGRAMME) { if (k < p.secs) { want = p.speed; break; } k -= p.secs; }
      // The simulation's NPCs change speed the same way: quick to start, a short ease to stop.
      speed += (want - speed) * Math.min(1, dt * (want > speed ? 4 : 3));
      if (speed < 0.02 && want === 0) speed = 0;
      s += speed * dt;
      const p = along(s);
      const motion: Motion = speed < 0.15 ? "idle" : speed > RUN * 0.85 ? "run" : "walk";
      phase = motion;
      avatar.update(dt, { x: p.x, z: p.z, heading: p.heading, speed, motion, nearby: [] });
    },
  };
}

/**
 * `strip.html?sandbox&lineup=<id>,<id>,…` (or `lineup=blocc`): characters standing side by side in front of the player,
 * to look a whole group over on a phone. A preview fixture like the loop above.
 */
export const LINEUPS: Record<string, readonly string[]> = {
  people: Object.keys(PASSERSBY),
  blocc: ["big-riq", "dooda", "j-money", "bam", "trell", "boogie", "nook", "baby-reek", "tay-savage", "k3"],
};
/** Somebody with a name, or a passerby. */
const looksOf = (id: string) => ASTRA_CAST[id] ?? (PASSERSBY[id] && castSpec(id, PASSERSBY[id].body, { tints: sample(id).tints }));
export function startLineup(
  who: string, at: { x: number; z: number; heading: number }, scene: THREE.Scene, loader: GLTFLoader, url: (p: string) => string,
) {
  const ids = (LINEUPS[who] ?? who.split(",")).filter((id) => looksOf(id));
  const fx = Math.sin(at.heading), fz = Math.cos(at.heading), row = 5;
  const people = ids.map((id, i) => {
    const avatar = new AstraAvatar(looksOf(id)!, loader, url);
    avatar.root.name = `review:${id}`;
    scene.add(avatar.root);
    const inRow = Math.min(row, ids.length - Math.floor(i / row) * row);
    const side = ((i % row) - (inRow - 1) / 2) * 0.85, ahead = 3.4 + Math.floor(i / row) * 1.3;
    return { avatar, x: at.x + fx * ahead - fz * side, z: at.z + fz * ahead + fx * side };
  });
  return {
    people,
    update(dt: number) {
      for (const p of people) p.avatar.update(dt, { x: p.x, z: p.z, heading: at.heading + Math.PI, speed: 0, motion: "idle", nearby: [] });
    },
  };
}
