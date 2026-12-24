// Passersby: people who fill the sidewalks around the player and nothing more (owner request 2026-12-24).
// They are scenery, like parked cars: no name, no gameplay, never in the simulation, a save or a location's
// presence. Everyone with a name is the simulation's (living.ts).
//
// The city never holds a whole population. A small set of people walks the streets around the player; one who is
// far behind or out of sight is moved to a street ahead, in other clothes when a new set is dealt. How many there
// are follows what the phone manages.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DISTRICT_FRAMES, inBounds } from "./cityGeography";
import { edgeBlocked, RESERVOIR_NAV_MAP, type NavNode } from "./navMap";
import { AstraAvatar, castSpec } from "./player/astraAvatar";
import type { Tints } from "./player/castModel";
import type { Motion } from "./player/controller";

/** Everyday colours. None is a gang's: a passerby must not read as somebody's. */
const TOPS = ["#e8e4da", "#8d9094", "#3b3d42", "#a39a86", "#6f7466", "#c9b79c", "#59616b", "#d9dcdf", "#7a5a48"];
const LEGS = ["#8b98a8", "#4a5058", "#2f3136", "#a59a82", "#6b7480", "#5a5348"];
const SHOES = ["#f1efe9", "#3a3a3c", "#a8a59d", "#6a4f3c"];
/** Baked bodies (scripts/bake-cast/people.mjs) and how each walks, in m/s. */
const BODIES: [id: string, body: string, walk: number][] = [
  ["walker-tee", "male-average", 1.32], ["walker-woman", "female-average", 1.3], ["walker-hoodie", "male-lean", 1.42],
  ["walker-lady", "female-heavy", 1.1], ["walker-zip", "male-athletic", 1.38], ["walker-girl", "female-young", 1.36],
  ["walker-older", "male-older", 1.0], ["walker-big", "male-heavy", 1.15],
];

/**
 * In metres from the player. People come in off camera from NEAREST, or on camera from SMALL, where they are a few
 * pixels tall. Someone LEFT_BEHIND off camera for UNSEEN seconds comes in again elsewhere; past GONE, everyone does.
 */
const NEAREST = 24, FARTHEST = 64, SMALL = 46, LEFT_BEHIND = 28, UNSEEN = 5, GONE = 74;
export const CROWD_MIN = 8, CROWD_START = 20, CROWD_MAX = 60;
const SCARED = 26;

interface Way { to: NavNode; side: number }
/** The sidewalk graph, without doors and porches, and without Downtown (reserved: no population, AGENTS.md 000). */
export function crowdWays(map = RESERVOIR_NAV_MAP) {
  const open = (n: NavNode) => !inBounds(DISTRICT_FRAMES.downtown.bounds, n.x, n.z);
  const node = new Map(map.nodes.map((n) => [n.id, n]));
  const ways = new Map<NavNode, Way[]>();
  const add = (a: NavNode, b: NavNode) => {
    const d = Math.hypot(b.x - a.x, b.z - a.z) || 1, rx = -(b.z - a.z) / d, rz = (b.x - a.x) / d;
    // Everyone keeps right as far as fences and walls allow, so two people pass without meeting.
    const side = [0.6, 0.35, 0].find((s) => !edgeBlocked(a.x + rx * s, a.z + rz * s, b.x + rx * s, b.z + rz * s, 0.32)) ?? 0;
    ways.set(a, [...(ways.get(a) ?? []), { to: b, side }]);
  };
  for (const e of map.edges) {
    const a = node.get(e.from)!, b = node.get(e.to)!;
    if (e.kind === "approach" || !open(a) || !open(b)) continue;
    add(a, b); add(b, a);
  }
  return ways;
}

interface Walker {
  avatar: AstraAvatar; walk: number;
  from: NavNode; way: Way;
  x: number; z: number; heading: number; speed: number;
  /** Seconds left running from a fight, standing around, and spent held up. */
  scared: number; pause: number; held: number;
  /** Seconds off camera. */
  unseen: number;
}
export interface Body { x: number; z: number }

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function startCrowd(scene: THREE.Scene, loader: GLTFLoader, url: (p: string) => string, fixed: number | null = null) {
  const ways = crowdWays(), nodes = [...ways.keys()];
  const walkers: Walker[] = [];
  let dealt = Math.floor(Math.random() * BODIES.length);
  let want = fixed ?? CROWD_START, wait = 0, frame = 1 / 60, judge = 4;

  const clear = (x: number, z: number, others: readonly Body[], r: number) => others.every((o) => Math.hypot(o.x - x, o.z - z) > r);
  /** Somewhere to come in: ahead rather than behind, and never where the player would see it happen. */
  function entrance(player: Body, seen: (x: number, z: number) => boolean, others: readonly Body[], opening: boolean) {
    const near = nodes.filter((n) => {
      const d = Math.hypot(n.x - player.x, n.z - player.z);
      return d < FARTHEST && d > (opening ? 7 : NEAREST);
    });
    // On camera first: that is where a street looks empty.
    for (const wantSeen of [true, false]) for (let tries = 0; tries < 12 && near.length; tries++) {
      const n = pick(near), on = seen(n.x, n.z);
      if (on !== wantSeen || (on && !opening && Math.hypot(n.x - player.x, n.z - player.z) < SMALL) || !clear(n.x, n.z, others, 2.5)) continue;
      return n;
    }
    return null;
  }
  /** Most people who come in are on their way past the player. */
  function put(w: Walker, n: NavNode, player: Body) {
    const all = ways.get(n)!, off = (o: Way) => Math.hypot(o.to.x - player.x, o.to.z - player.z);
    w.from = n; w.unseen = 0;
    w.way = Math.random() < 0.7 ? all.reduce((a, b) => (off(b) < off(a) ? b : a)) : pick(all);
    const d = Math.hypot(w.way.to.x - n.x, w.way.to.z - n.z) || 1, dx = (w.way.to.x - n.x) / d, dz = (w.way.to.z - n.z) / d;
    w.x = n.x - dz * w.way.side; w.z = n.z + dx * w.way.side;
    w.heading = Math.atan2(dx, dz); w.speed = w.walk; w.scared = w.pause = w.held = 0;
    w.avatar.place();
  }
  function enter(n: NavNode, player: Body) {
    const [id, body, walk] = BODIES[dealt++ % BODIES.length];
    const tints: Tints = { top: pick(TOPS), outer: pick(TOPS), legs: pick(LEGS), feet: pick(SHOES) };
    const avatar = new AstraAvatar(castSpec(id, body, { tints }), loader, url);
    avatar.root.name = "passerby";
    avatar.ready.catch(() => {});
    scene.add(avatar.root);
    const w: Walker = { avatar, walk: walk * (0.94 + Math.random() * 0.12), from: n, way: { to: n, side: 0 }, x: 0, z: 0, heading: 0, speed: 0, scared: 0, pause: 0, held: 0, unseen: 0 };
    put(w, n, player);
    walkers.push(w);
  }
  function leave(i: number) { walkers[i].avatar.dispose(); walkers.splice(i, 1); }

  /** The next stretch: on ahead when there is one, now and then round a corner; back only at a dead end. */
  function onward(w: Walker, danger: Body | null) {
    const at = w.way.to, back = w.from, all = ways.get(at)!;
    const options = all.filter((o) => o.to !== back);
    w.from = at;
    if (!options.length) { w.way = all.find((o) => o.to === back) ?? all[0]; return; }
    if (danger) {
      w.way = options.reduce((a, b) => (Math.hypot(b.to.x - danger.x, b.to.z - danger.z) > Math.hypot(a.to.x - danger.x, a.to.z - danger.z) ? b : a));
      return;
    }
    w.way = pick(options);
    if (Math.random() < 0.03) w.pause = 3 + Math.random() * 7;
  }

  function step(w: Walker, dt: number, others: readonly Body[], danger: Body | null) {
    if (danger && Math.hypot(danger.x - w.x, danger.z - w.z) < SCARED) {
      if (w.scared <= 0) {
        // Turn round if this way leads towards it.
        const toward = Math.hypot(w.way.to.x - danger.x, w.way.to.z - danger.z) < Math.hypot(w.from.x - danger.x, w.from.z - danger.z);
        if (toward) { const back = ways.get(w.way.to)!.find((o) => o.to === w.from); if (back) { w.from = w.way.to; w.way = back; } }
      }
      w.scared = 6; w.pause = 0;
    }
    w.scared = Math.max(0, w.scared - dt); w.pause = Math.max(0, w.pause - dt);
    const { to, side } = w.way, len = Math.hypot(to.x - w.from.x, to.z - w.from.z) || 1;
    const dx = (to.x - w.from.x) / len, dz = (to.z - w.from.z) / len;
    const along = (w.x - w.from.x) * dx + (w.z - w.from.z) * dz;
    if (along > len - 0.5) { onward(w, w.scared > 0 ? danger : null); return; }
    // Aim a little ahead on their own side of the sidewalk.
    const ahead = Math.min(len, along + 1.6);
    let tx = w.from.x + dx * ahead - dz * side - w.x, tz = w.from.z + dz * ahead + dx * side - w.z;
    let pace = w.pause > 0 ? 0 : w.scared > 0 ? 3 : w.walk;
    const fx = Math.sin(w.heading), fz = Math.cos(w.heading);
    let blocked = false;
    for (const o of others) {
      const ox = o.x - w.x, oz = o.z - w.z, d = Math.hypot(ox, oz);
      if (o === w || d > 1.7 || d < 1e-3) continue;
      const front = (ox * fx + oz * fz) / d;
      if (front < 0.3) continue;
      // Someone in the way: ease off, and lean to the side they are not on, staying on the pavement.
      const left = ox * fz - oz * fx > 0 ? -1 : 1, room = (1.7 - d) * 0.9;
      tx += fz * left * room; tz -= fx * left * room;
      if (d < 0.75) { pace = 0; blocked = true; } else pace = Math.min(pace, w.scared > 0 ? 2 : 0.8);
    }
    w.held = blocked ? w.held + dt : 0;
    if (w.held > 2.5) {
      const back = ways.get(to)?.find((o) => o.to === w.from);
      if (back) { w.from = to; w.way = back; }
      w.held = -2; pace = w.walk; // step off again before looking at who is close
    }
    if (w.held < 0) { w.held = Math.min(0, w.held + dt); pace = Math.max(pace, 0.7); }
    w.heading += turnTo(w.heading, Math.atan2(tx, tz)) * Math.min(1, dt * (w.speed > 0.1 ? 5 : 2.5));
    w.speed += (pace - w.speed) * Math.min(1, dt * 4);
    if (w.speed < 0.05 && pace === 0) w.speed = 0;
    w.x += Math.sin(w.heading) * w.speed * dt; w.z += Math.cos(w.heading) * w.speed * dt;
  }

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

  const bodies: Body[] = [];
  return {
    walkers,
    get want() { return want; },
    /** `people`: everyone else on the street. `busy`: 0..1, how full the hour makes the street. */
    update(dt: number, player: Body, people: readonly Body[], seen: (x: number, z: number) => boolean, busy: number, danger: Body | null) {
      adapt(dt);
      const target = fixed ?? Math.round(want * busy);
      bodies.length = 0;
      bodies.push(player, ...people, ...walkers);
      const opening = dt === 0;
      for (let i = walkers.length - 1; i >= 0; i--) {
        const w = walkers[i], d = Math.hypot(w.x - player.x, w.z - player.z);
        w.unseen = seen(w.x, w.z) ? 0 : w.unseen + dt;
        if (d < LEFT_BEHIND || (d < GONE && w.unseen < UNSEEN)) continue;
        const n = walkers.length > target ? null : entrance(player, seen, bodies, false);
        if (n) put(w, n, player); else if (walkers.length > target || d > GONE) leave(i);
      }
      wait -= dt;
      while (walkers.length < target && (opening || wait <= 0)) {
        const n = entrance(player, seen, bodies, opening);
        wait = 0.25;
        if (!n) break;
        enter(n, player);
        bodies.push(walkers[walkers.length - 1]);
        if (!opening) break;
      }
      for (const w of walkers) step(w, dt, bodies, danger);
    },
    view(w: Walker) {
      const motion: Motion = w.speed > 2.2 ? "run" : w.speed > 0.1 ? "walk" : "idle";
      return { x: w.x, z: w.z, heading: w.heading, speed: w.speed, motion, nearby: [] };
    },
    dispose() { while (walkers.length) leave(walkers.length - 1); },
  };
}
