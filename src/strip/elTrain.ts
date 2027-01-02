// The train on the El. One train of three cars runs between Kirkwood & Blocc Boy, Nawf Ave and the end of the line by
// Freeman Boulevard, stops, and comes back. It is only something to see and hear: nobody rides it (G6's riders go in and
// out of the stations by themselves, src/sim/streetCrowd.ts), and nothing on the street can touch it.
import * as THREE from "three";

/** Where the track runs, on the deck art/streets/{kirkwood_el,nawf}.py builds: up Kirkwood St, east, and down again. */
const WEST = 10.3, NORTH = -300, EAST = 260, CORNER = 12;
/** Each of the two tracks is this far off the middle of the deck. */
const OFF = 1.985;
/** The outer one, a hand's width further in than its rails: in the corners the ends of a carriage swing out over the railing. */
const OUT = 1.8;
const SOUTH = 100;
/** The corners are too tight for the inner track: a carriage would hang over the railing. So it takes the outer one. */
const R = CORNER + OUT, ARC = (Math.PI / 2) * R;
const UP = SOUTH - (NORTH + CORNER), ACROSS = EAST - WEST - CORNER * 2;
const CAR = 16.9, CARS = 3, BOGIE = 5.8;

/** Middle of the train at each stop, in metres along the track. Kirkwood's platform is on its other side. */
const KIRKWOOD = SOUTH - 42.6, NAWF = UP + ARC + (89.3 - WEST - CORNER), END = UP + ARC + ACROSS + ARC + (-148 - (NORTH + CORNER));
const STOPS = [KIRKWOOD, NAWF, END] as const;
const LENGTH = (CAR * CARS) / 2;

export interface OnTrack { x: number; z: number }
/** A spot on the track, `s` metres from its south end on Kirkwood. */
export function trackAt(s: number): OnTrack {
  if (s < UP) {
    // Beside the platform at Kirkwood & Blocc Boy, then over to the outer track.
    const k = THREE.MathUtils.smoothstep(s, KIRKWOOD + LENGTH + 10, KIRKWOOD + LENGTH + 60);
    return { x: WEST + OFF - (OFF + OUT) * k, z: SOUTH - s };
  }
  s -= UP;
  if (s < ARC) { const a = s / R; return { x: WEST + CORNER - Math.cos(a) * R, z: NORTH + CORNER - Math.sin(a) * R }; }
  s -= ARC;
  if (s < ACROSS) return { x: WEST + CORNER + s, z: NORTH - OUT };
  s -= ACROSS;
  if (s < ARC) { const a = s / R; return { x: EAST - CORNER + Math.sin(a) * R, z: NORTH + CORNER - Math.cos(a) * R }; }
  return { x: EAST + OUT, z: NORTH + CORNER + (s - ARC) };
}

const FAST = 11, SLOW = 5.5, PULL = 1.05;
const WAIT = { platform: 17, end: 24 };
/** Seconds from one stop to the next, metre by metre: slow while any of it is in a corner, and no harder on the brakes than off them. */
function run(from: number, to: number) {
  const n = Math.ceil(to - from), step = (to - from) / n, v: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = from + i * step, curve = (a: number) => s + LENGTH > a && s - LENGTH < a + ARC;
    v.push(Math.min(curve(UP) || curve(UP + ARC + ACROSS) ? SLOW : FAST, Math.sqrt(2 * PULL * Math.min(s - from, to - s))));
  }
  for (let i = 1; i <= n; i++) v[i] = Math.min(v[i]!, Math.sqrt(v[i - 1]! ** 2 + 2 * PULL * step));
  for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i]!, Math.sqrt(v[i + 1]! ** 2 + 2 * PULL * step));
  const at = [0];
  for (let i = 1; i <= n; i++) at.push(at[i - 1]! + (2 * step) / (v[i - 1]! + v[i]!));
  return { at, v, step };
}
const LEGS = [run(KIRKWOOD, NAWF), run(NAWF, END)] as const;
/** There and back: where it waits, and which leg it runs next. */
const PLAN = [
  { stop: 0, wait: WAIT.end, leg: 0, back: false }, { stop: 1, wait: WAIT.platform, leg: 1, back: false },
  { stop: 2, wait: WAIT.end, leg: 1, back: true }, { stop: 1, wait: WAIT.platform, leg: 0, back: true },
] as const;
const long = (leg: number) => LEGS[leg]!.at.at(-1)!;
export const ROUND_TRIP = PLAN.reduce((t, p) => t + p.wait + long(p.leg), 0);

/** Where the middle of the train is, `t` seconds after it pulled in at Kirkwood & Blocc Boy. */
export function trainAt(t: number): { s: number; stopped: boolean } {
  t = ((t % ROUND_TRIP) + ROUND_TRIP) % ROUND_TRIP;
  for (const p of PLAN) {
    if (t < p.wait) return { s: STOPS[p.stop], stopped: true };
    t -= p.wait;
    const { at, v, step } = LEGS[p.leg]!, all = long(p.leg);
    if (t < all) {
      const time = p.back ? all - t : t;
      let lo = 0, hi = at.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (at[mid]! <= time) lo = mid; else hi = mid; }
      const since = time - at[lo]!, pull = (v[hi]! ** 2 - v[lo]! ** 2) / (2 * step);
      return { s: STOPS[p.leg]! + lo * step + v[lo]! * since + (pull * since ** 2) / 2, stopped: false };
    }
    t -= all;
  }
  return { s: KIRKWOOD, stopped: true };
}

/** Each car stands on its two bogies, so it turns into a corner the way a real one does. */
export function carsAt(s: number): { x: number; z: number; heading: number }[] {
  return Array.from({ length: CARS }, (_, i) => {
    const mid = s + (i - (CARS - 1) / 2) * CAR, a = trackAt(mid - BOGIE), b = trackAt(mid + BOGIE);
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, heading: Math.atan2(b.x - a.x, b.z - a.z) };
  });
}

/** Shown from this far off; past it there is only haze. */
const SEEN = 175, NEAR = 32, GONE = 70;
/** A new game opens near Kirkwood: the train is on its way in. */
const START = -14;

export function startElTrain(scene: THREE.Object3D, load: () => Promise<THREE.Object3D>) {
  const group = new THREE.Group();
  group.name = "el-train"; group.visible = false;
  scene.add(group);
  let clock = START, asked = false, close = false, passes = 0;
  return {
    group,
    /** How many times it has come by the player. The rumble goes with this. */
    get passes() { return passes; },
    update(dt: number, player: OnTrack) {
      clock += dt;
      const now = trainAt(clock), cars = carsAt(now.s), d = Math.min(...cars.map((c) => Math.hypot(c.x - player.x, c.z - player.z)));
      if (!close && d < NEAR && !now.stopped) { close = true; passes++; } else if (d > GONE) close = false;
      if (d < SEEN && !asked) {
        asked = true;
        load().then((car) => { for (let i = 0; i < CARS; i++) group.add(i ? car.clone() : car); }, (e) => { console.error("The train didn't load", e); });
      }
      group.visible = d < SEEN && group.children.length > 0;
      if (!group.visible) return;
      cars.forEach((c, i) => { const o = group.children[i]!; o.position.set(c.x, 0, c.z); o.rotation.y = c.heading; });
    },
  };
}
