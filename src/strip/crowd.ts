// Passersby: draws the unnamed people of Gemini's street simulation (src/sim/streetCrowd.ts, G6). The simulation says who
// is out, where they are and what they are doing; this file picks a body and clothes for each of them and how many there
// can be, which follows what the phone manages. They have no name and are never in a save or a location's presence.
// Everyone with a name is drawn by living.ts.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { StreetCrowdContext, StreetPerson, StreetPersonKind } from "../sim/streetTypes";
import { AstraAvatar, castSpec } from "./player/astraAvatar";
import type { Tints } from "./player/castModel";
import type { Motion } from "./player/controller";

/** Everyday colours. None is a gang's: an ordinary passerby must not read as somebody's. */
const TOPS = ["#e8e4da", "#8d9094", "#3b3d42", "#a39a86", "#6f7466", "#c9b79c", "#59616b", "#d9dcdf", "#7a5a48"];
const LEGS = ["#8b98a8", "#4a5058", "#2f3136", "#a59a82", "#6b7480", "#5a5348"];
const SHOES = ["#f1efe9", "#3a3a3c", "#a8a59d", "#6a4f3c"];
/**
 * Crew colours as cloth: the canon hood colours (docs/design/GOAL_002_IMPLEMENTATION_SPEC.md), darkened because the
 * originals glow on fabric. Two shades each, so a crew doesn't look like a team in uniform.
 */
const CREW: Partial<Record<StreetPersonKind, readonly string[]>> = {
  blocks: ["#2f5aa3", "#274b8f"], angels: ["#d6ab35", "#ece2c4"], blips: ["#70409f", "#5b3685"],
  muds: ["#b5652b", "#80513c"], backstreet: ["#a8333b", "#8a2a31"],
};
/** What goes with a crew colour, and what someone sleeping outside or working a corner has on. */
const DARK = ["#2f3136", "#3b3d42", "#4a5058", "#e8e4da"], WORN = ["#5a5348", "#6f6a5c", "#4b4d49", "#6b5a49", "#59564f"];
/** Baked bodies (scripts/bake-cast/people.mjs): file and body type. */
const BODIES = {
  tee: ["walker-tee", "male-average"], woman: ["walker-woman", "female-average"], hoodie: ["walker-hoodie", "male-lean"],
  lady: ["walker-lady", "female-heavy"], zip: ["walker-zip", "male-athletic"], girl: ["walker-girl", "female-young"],
  older: ["walker-older", "male-older"], big: ["walker-big", "male-heavy"],
} as const;
type Build = keyof typeof BODIES;
const ANYONE: readonly Build[] = ["tee", "woman", "hoodie", "lady", "zip", "girl", "big"];
/** Who can be what. A kind that isn't here is drawn as anyone. */
const BUILDS: Partial<Record<StreetPersonKind, readonly Build[]>> = {
  elder: ["older", "older", "lady"], youth: ["girl", "hoodie", "tee"], worker: ["zip", "big", "tee", "woman"],
  hustler: ["hoodie", "zip", "tee"], unhoused: ["older", "hoodie", "big", "zip"],
  blocks: ["hoodie", "zip", "tee", "big"], angels: ["hoodie", "zip", "tee", "big"], blips: ["hoodie", "zip", "tee", "big"],
  muds: ["hoodie", "zip", "tee", "big"], backstreet: ["hoodie", "zip", "tee", "big"],
};

export const CROWD_MIN = 8, CROWD_START = 20, CROWD_MAX = 60;
/** People off camera are only given a body this near, in metres: close enough to throw a shadow into the picture. */
const BESIDE = 14;

/** The same person always gets the same body and clothes. */
export function dress(kind: StreetPersonKind, look: number): { build: Build; tints: Tints } {
  let n = look >>> 0;
  const pick = <T>(list: readonly T[]): T => {
    n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) >>> 0; n = (n ^ (n >>> 13)) >>> 0;
    return list[n % list.length];
  };
  const crew = CREW[kind];
  if (crew) {
    // The colour is on the piece you see most: the open hoodie on "zip", the top on the others. A few keep it to the shoes.
    const build = pick(BUILDS[kind]!), colour = pick(crew), quiet = pick([0, 0, 0, 0, 1]) === 1, plain = pick(DARK);
    const over = build === "zip";
    return { build, tints: { top: over || quiet ? plain : colour, outer: over && !quiet ? colour : plain, legs: pick(DARK.slice(0, 3)), feet: quiet ? colour : pick(SHOES) } };
  }
  if (kind === "unhoused") return { build: pick(BUILDS[kind]!), tints: { top: pick(WORN), outer: pick(WORN), legs: pick(WORN), feet: pick(WORN) } };
  return { build: pick(BUILDS[kind] ?? ANYONE), tints: { top: pick(TOPS), outer: pick(TOPS), legs: pick(LEGS), feet: pick(SHOES) } };
}

export interface Body { x: number; z: number }
interface Walker { avatar: AstraAvatar; look: number; x: number; z: number; heading: number; speed: number }
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** `step`: the street simulation (LivingBlockSim.stepStreetCrowd). `fixed`: a set number of people, or null to follow the phone. */
export function startCrowd(
  scene: THREE.Scene, loader: GLTFLoader, url: (p: string) => string,
  step: (dt: number, at: StreetCrowdContext) => readonly StreetPerson[], fixed: number | null = null,
) {
  /** Those with a body, by their id on the street. */
  const drawn = new Map<string, Walker>(), walkers: Walker[] = [];
  let want = fixed ?? CROWD_START, frame = 1 / 60, judge = 4;

  function enter(p: StreetPerson): Walker {
    const { build, tints } = dress(p.kind, p.look), [id, body] = BODIES[build];
    const avatar = new AstraAvatar(castSpec(id, body, { tints }), loader, url);
    avatar.root.name = "passerby";
    avatar.ready.catch(() => {});
    scene.add(avatar.root);
    avatar.place();
    const w = { avatar, look: p.look, x: p.x, z: p.z, heading: p.heading, speed: p.speed };
    drawn.set(p.id, w);
    return w;
  }
  function leave(id: string) { drawn.get(id)!.avatar.dispose(); drawn.delete(id); }

  /** More people while the phone keeps up, fewer when it doesn't. Slow to add, quick to give back. */
  function adapt(dt: number) {
    if (fixed !== null || dt <= 0) return;
    frame += (dt - frame) * 0.04;
    judge -= dt;
    if (judge > 0) return;
    judge = 2;
    // A phone in Low Power Mode draws 30 frames however little there is to do: that is not a reason to empty the street.
    if (frame > 1 / 26) want = Math.max(CROWD_MIN, want - 4);
    else if (frame < 1 / 52) want = Math.min(CROWD_MAX, want + 2);
  }

  const out = new Set<string>();
  return {
    /** Everyone with a body this frame. */
    walkers,
    get want() { return want; },
    /** `people`: anyone on the street the simulation doesn't have. The simulation thins the street out by the hour. */
    update(dt: number, player: Body, people: readonly Body[], seen: (x: number, z: number) => boolean, hourOfDay: number, danger: Body | null) {
      adapt(dt);
      out.clear(); walkers.length = 0;
      for (const p of step(dt, { player, seen, targetCount: fixed ?? want, hourOfDay, danger, extraBodies: people })) {
        out.add(p.id);
        let w = drawn.get(p.id);
        if (w && w.look !== p.look) { leave(p.id); w = undefined; }
        if (!w) {
          if (!seen(p.x, p.z) && Math.hypot(p.x - player.x, p.z - player.z) > BESIDE) continue;
          w = enter(p);
        }
        w.x = p.x; w.z = p.z; w.speed = p.speed;
        w.avatar.strike = p.strike;
        w.heading += turnTo(w.heading, p.heading) * (dt > 0 ? 1 - Math.exp(-dt * 12) : 1);
        walkers.push(w);
      }
      for (const id of drawn.keys()) if (!out.has(id)) leave(id);
    },
    view(w: Walker) {
      const motion: Motion = w.speed > 2.2 ? "run" : w.speed > 0.1 ? "walk" : "idle";
      return { x: w.x, z: w.z, heading: w.heading, speed: w.speed, motion, nearby: [] };
    },
    dispose() { for (const id of drawn.keys()) leave(id); walkers.length = 0; },
  };
}
