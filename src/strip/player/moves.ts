// The player's authored moves: jump, fence vault, fence climb. Pure numbers with no renderer, so the
// controller (where the body travels) and the avatar (what the body does) read the same keys and a
// planted hand stays on the rail while the body goes over it.
//
// A move is a short table of whole-body poses at given times. Positions are metres in the obstacle's
// frame: `side` + is the character's left, `up` from the ground, `along` the way across with 0 at the
// near face. Jumps have no obstacle: `along` is measured from the body. Angles are radians; a positive
// pitch leans or points down and forward. To rework a move from reference footage, read the pose at
// each beat of the clip and change the row for that beat.

type Triple = readonly [side: number, up: number, along: number];
export interface MoveKey {
  t: number;
  hip: Triple;
  /** Pelvis pitch, yaw, roll. */
  turn: Triple;
  /** Extra bend of the back: pitch, yaw, roll. */
  back: Triple;
  /** Chin: pitch, yaw. */
  head: readonly [number, number];
  /** Wrists. `hold` 1 is a palm planted on the obstacle, 0 a free hand. */
  handL: readonly [...Triple, hold: number];
  handR: readonly [...Triple, hold: number];
  /** Ankles, with the foot's pitch. */
  footL: readonly [...Triple, pitch: number];
  footR: readonly [...Triple, pitch: number];
}
export type MoveKind = "jump" | "leap" | "vault" | "climb";
export interface Move {
  kind: MoveKind;
  keys: readonly MoveKey[];
  duration: number;
  /** Seconds to ease from the live gait into the first pose, and back to it at the end. */
  blendIn: number;
  blendOut: number;
}

/** Height of the ankle joint over the sole, and of the hips when standing. */
const SOLE = 0.084, HIP = 0.92;
const PALM = 0.045;
const G = 9.81;

const move = (kind: MoveKind, blendIn: number, blendOut: number, keys: MoveKey[]): Move =>
  ({ kind, keys, duration: keys[keys.length - 1].t, blendIn, blendOut });

/**
 * One-hand side vault over something up to chest high (a 1.2 m yard fence, a bench, a barrier), from
 * Keith's jump/mantle clip (2026-12-21): the right palm plants and stays while the left arm flies up
 * for balance, the left leg swings up and out, the right pushes off and follows it, and the body rolls
 * over the arm, drops off the far side and stands into the walk.
 * `from` is where the hips are at takeoff (negative: before the near face). `flip` leads with the left palm.
 */
export function vaultMove(top: number, depth: number, from: number, speed: number, flip = false): Move {
  const h = top, d = depth, rail = h + PALM;
  const peak = Math.max(h + 0.41, 1.02);
  const quick = speed > 2.4, pace = quick ? 0.74 : 1; // at a run the same vault, quicker, and never stopping
  const near = Math.max(from + 0.02, -0.42), palm = [-0.26, rail, d * 0.5 - 0.02] as const;
  // Positive roll tips the body over the planted right arm: head and shoulders to that side, legs trailing
  // out to the other in line with the spine. The hips stay between the two, never out past the hand.
  const keys: MoveKey[] = [
    { t: 0, hip: [0, HIP - 0.02, from], turn: [0.08, 0, 0], back: [0.12, 0, 0], head: [-0.05, 0],
      handL: [0.26, 0.98, from + 0.16, 0], handR: [-0.26, 1.14, from + 0.34, 0],
      footL: [0.1, SOLE + 0.04, from - 0.2, 0.4], footR: [-0.1, SOLE, from + 0.14, 0] },
    // Load: sink onto the right leg, palm down.
    { t: 0.17, hip: [0, HIP - 0.17, quick ? -0.52 : near], turn: [0.3, -0.08, 0.05], back: [0.36, -0.1, 0.05], head: [-0.25, 0],
      handL: [0.34, 0.86, near - 0.02, 0], handR: [...palm, 0.9],
      footL: [0.14, 0.22, near - 0.36, 0.8], footR: [-0.08, SOLE, near + 0.02, 0.1] },
    // Pop: the free arm throws up, the left leg kicks out.
    { t: 0.32, hip: [0.08, HIP + 0.08, quick ? -0.34 : near + 0.08], turn: [0.26, -0.05, 0.3], back: [0.22, -0.1, 0.12], head: [-0.2, 0],
      handL: [0.56, 1.72, near + 0.2, 0], handR: [...palm, 1],
      footL: [0.6, 0.6, near - 0.1, 0.6], footR: [0, SOLE + 0.08, near - 0.04, 0.8] },
    { t: 0.44, hip: [0.2, peak - 0.08, quick ? -0.19 : -0.22], turn: [0.3, 0, 0.72], back: [0.18, -0.06, 0.14], head: [-0.2, 0.05],
      handL: [0.5, h + 1.18, -0.08, 0], handR: [...palm, 1],
      footL: [0.98, h + 0.08, -0.16, 0.5], footR: [0.52, h - 0.42, -0.36, 1.0] },
    // Hang: stacked over the arm, both legs out.
    { t: 0.58, hip: [0.25, peak + 0.02, d * 0.5 - 0.03], turn: [0.3, 0.06, 0.95], back: [0.16, 0, 0.1], head: [-0.15, 0.1],
      handL: [0.42, h + 1.2, d * 0.5 + 0.06, 0], handR: [...palm, 1],
      footL: [1.02, h + 0.36, d * 0.5 + 0.14, 0.5], footR: [0.9, h + 0.19, d * 0.5 - 0.08, 0.8] },
    { t: 0.72, hip: [0.21, peak - 0.03, d + 0.19], turn: [0.16, 0.14, 0.72], back: [0.2, 0.05, 0.1], head: [-0.05, 0.05],
      handL: [0.58, h + 1.04, d + 0.16, 0], handR: [...palm, 1],
      footL: [0.72, h + 0.02, d + 0.5, 0.35], footR: [0.66, h + 0.16, d + 0.38, 0.5] },
    { t: 0.88, hip: [0.1, HIP + 0.12, d + 0.42], turn: [0.06, 0.08, 0.3], back: [0.22, 0, 0.05], head: [0.1, 0],
      handL: [0.7, 1.52, d + 0.38, 0], handR: [-0.26, rail, d * 0.5, 0.75],
      footL: [0.2, 0.3, d + 0.68, 0.2], footR: [0.02, 0.44, d + 0.58, 0.4] },
    // Land: a deep, soft catch on the left foot, arms late.
    { t: 1.02, hip: [0.02, HIP - 0.24, d + 0.66], turn: [0.34, 0, 0.03], back: [0.4, 0, 0], head: [-0.2, 0],
      handL: [0.54, 1.02, d + 0.6, 0], handR: [-0.44, 1.02, d + 0.42, 0],
      footL: [0.12, SOLE, d + 0.74, 0.02], footR: [-0.1, 0.16, d + 0.76, 0.3] },
    { t: 1.15, hip: [0, HIP - 0.17, d + (quick ? 0.88 : 0.93)], turn: [0.26, 0, 0], back: [0.28, 0, 0], head: [-0.12, 0],
      handL: [0.36, 0.82, d + 0.76, 0], handR: [-0.34, 0.92, d + 1.02, 0],
      footL: [0.1, SOLE, d + 0.74, 0.1], footR: [-0.1, SOLE + 0.03, d + 1.12, -0.05] },
    { t: 1.36, hip: [0, HIP - 0.04, d + 1.28], turn: [0.1, 0, 0], back: [0.12, 0, 0], head: [0, 0],
      handL: [0.27, 0.9, d + 1.42, 0], handR: [-0.27, 0.88, d + 1.2, 0],
      footL: [0.1, SOLE + 0.09, d + 0.92, 0.6], footR: [-0.1, SOLE, d + 1.34, 0] },
  ];
  return move("vault", 0.1, 0.2, keys.map((k) => ({ ...(flip ? mirrored(k) : k), t: k.t * pace })));
}

/** The same pose with left and right swapped. */
function mirrored(k: MoveKey): MoveKey {
  const limb = (v: readonly [...Triple, number]) => [-v[0], v[1], v[2], v[3]] as const;
  const angles = (v: Triple): Triple => [v[0], -v[1], -v[2]];
  return { t: k.t, hip: [-k.hip[0], k.hip[1], k.hip[2]], turn: angles(k.turn), back: angles(k.back), head: [k.head[0], -k.head[1]],
    handL: limb(k.handR), handR: limb(k.handL), footL: limb(k.footR), footR: limb(k.footL) };
}

/**
 * Up and over a fence too high to vault (1.35 to 2.05 m): grab the top, a foot on the mesh, press up
 * until the hips clear, swing one leg over, then the other, and drop.
 */
export function climbMove(top: number, depth: number, from: number): Move {
  const h = top, d = depth, rail = h + PALM;
  const mesh = -0.2; // ankles this side of the wire, toes on it
  return move("climb", 0.14, 0.24, [
    { t: 0, hip: [0, HIP - 0.02, from], turn: [0.05, 0, 0], back: [0.05, 0, 0], head: [-0.2, 0],
      handL: [0.24, 1.2, from + 0.28, 0], handR: [-0.24, 1.2, from + 0.28, 0],
      footL: [0.11, SOLE, from + 0.04, 0], footR: [-0.11, SOLE, from - 0.08, 0] },
    { t: 0.2, hip: [0, HIP - 0.2, -0.42], turn: [0.24, 0, 0], back: [0.12, 0, 0], head: [-0.5, 0],
      handL: [0.25, Math.min(rail, 1.55), -0.14, 0.3], handR: [-0.25, Math.min(rail, 1.55), -0.14, 0.3],
      footL: [0.11, SOLE, -0.38, 0], footR: [-0.11, SOLE, -0.5, 0.1] },
    { t: 0.42, hip: [0, Math.max(h - 0.72, HIP), -0.36], turn: [0.06, 0, 0], back: [0.05, 0, 0], head: [-0.4, 0],
      handL: [0.25, rail, -0.04, 1], handR: [-0.25, rail, -0.04, 1],
      footL: [0.13, h - 1.42 + 0.2, mesh - 0.06, -0.35], footR: [-0.12, Math.max(SOLE + 0.1, h - 1.7), -0.42, 0.7] },
    { t: 0.72, hip: [0, h - 0.24, -0.27], turn: [0.3, 0, 0], back: [0.28, 0, 0], head: [-0.4, 0],
      handL: [0.25, rail, -0.04, 1], handR: [-0.25, rail, -0.04, 1],
      footL: [0.13, h - 1.03, mesh, -0.2], footR: [-0.16, h - 0.88, mesh - 0.06, 0.1] },
    { t: 0.98, hip: [0.03, h + 0.15, -0.14], turn: [0.72, 0.12, -0.12], back: [0.42, 0, 0], head: [-0.45, 0],
      handL: [0.27, rail, -0.03, 1], handR: [-0.2, rail, -0.03, 1],
      footL: [0.13, h - 0.62, mesh, 0.3], footR: [-0.46, h + 0.02, -0.24, 0.7] },
    { t: 1.18, hip: [0.02, h + 0.25, d * 0.5], turn: [0.7, 0.4, -0.16], back: [0.42, 0, 0], head: [-0.4, -0.2],
      handL: [0.27, rail, -0.02, 1], handR: [-0.13, rail, 0, 1],
      footL: [0.2, h - 0.38, -0.36, 0.9], footR: [-0.34, h - 0.2, d + 0.26, 0.5] },
    { t: 1.4, hip: [0.04, h + 0.14, d + 0.2], turn: [0.55, 0.35, 0.1], back: [0.35, 0, 0], head: [-0.2, -0.1],
      handL: [0.27, rail, 0, 1], handR: [-0.2, rail + 0.03, 0.02, 0.6],
      footL: [0.34, h + 0.12, d + 0.02, 0.6], footR: [-0.16, h - 0.62, d + 0.28, 0.5] },
    { t: 1.58, hip: [0.02, Math.max(h - 0.3, HIP), d + 0.42], turn: [0.25, 0.12, 0], back: [0.2, 0, 0], head: [0.15, 0],
      handL: [0.28, rail + 0.02, d + 0.02, 0.8], handR: [-0.3, h + 0.12, d + 0.4, 0],
      footL: [0.14, Math.max(SOLE, h - 1.05), d + 0.44, 0.45], footR: [-0.12, Math.max(SOLE, h - 1.14), d + 0.4, 0.45] },
    { t: 1.76, hip: [0, HIP - 0.24, d + 0.56], turn: [0.36, 0, 0], back: [0.36, 0, 0], head: [-0.1, 0],
      handL: [0.62, 1.04, d + 0.5, 0], handR: [-0.6, 0.98, d + 0.62, 0], // arms out wide: straight down, they'd fold past the shoulder
      footL: [0.13, SOLE, d + 0.62, 0], footR: [-0.13, SOLE, d + 0.52, 0] },
    { t: 2.02, hip: [0, HIP - 0.03, d + 0.72], turn: [0.08, 0, 0], back: [0.08, 0, 0], head: [0, 0],
      handL: [0.27, 0.86, d + 0.86, 0], handR: [-0.27, 0.86, d + 0.84, 0],
      footL: [0.12, SOLE, d + 0.66, 0], footR: [-0.12, SOLE, d + 0.76, 0] },
  ]);
}

/** Take-off speed (m/s, up) of both jumps, and so how high and how long they are. */
const JUMP_UP = 2.95;
const flight = (2 * JUMP_UP) / G;
const rise = (u: number) => JUMP_UP * u - (G / 2) * u * u;

/** A jump on the spot: a dip, arms thrown up, knees drawn in, a soft two-footed landing. */
export function jumpMove(): Move {
  const load = 0.17, at = (f: number) => load + flight * f, y = (f: number) => rise(flight * f);
  const end = load + flight;
  return move("jump", 0.08, 0.2, [
    { t: 0, hip: [0, HIP - 0.03, 0], turn: [0.06, 0, 0], back: [0.06, 0, 0], head: [0, 0],
      handL: [0.27, 0.84, 0.06, 0], handR: [-0.27, 0.84, 0.06, 0], footL: [0.12, SOLE, 0.04, 0], footR: [-0.12, SOLE, -0.03, 0] },
    { t: load * 0.7, hip: [0, HIP - 0.25, -0.08], turn: [0.42, 0, 0], back: [0.3, 0, 0], head: [-0.35, 0],
      handL: [0.32, 0.72, -0.28, 0], handR: [-0.32, 0.72, -0.28, 0], footL: [0.12, SOLE, 0.04, 0], footR: [-0.12, SOLE, -0.03, 0] },
    { t: load, hip: [0, HIP + 0.02, 0], turn: [0.08, 0, 0], back: [0.02, 0, 0], head: [-0.2, 0],
      handL: [0.28, 1.35, 0.4, 0], handR: [-0.28, 1.35, 0.4, 0], footL: [0.12, SOLE + 0.09, 0, 0.8], footR: [-0.12, SOLE + 0.09, -0.06, 0.8] },
    { t: at(0.35), hip: [0, HIP + y(0.35), 0.03], turn: [0.1, 0, 0], back: [0.1, 0, 0], head: [-0.05, 0],
      handL: [0.34, HIP + y(0.35) + 0.68, 0.32, 0], handR: [-0.34, HIP + y(0.35) + 0.68, 0.32, 0],
      footL: [0.13, y(0.35) + 0.32, -0.1, 0.65], footR: [-0.13, y(0.35) + 0.27, -0.18, 0.75] },
    { t: at(0.62), hip: [0, HIP + y(0.62), 0.03], turn: [0.16, 0, 0], back: [0.16, 0, 0], head: [0.1, 0],
      handL: [0.42, HIP + y(0.62) + 0.4, 0.3, 0], handR: [-0.42, HIP + y(0.62) + 0.4, 0.3, 0],
      footL: [0.13, y(0.62) + 0.24, 0.06, 0.3], footR: [-0.13, y(0.62) + 0.2, 0, 0.35] },
    { t: end, hip: [0, HIP - 0.03, 0], turn: [0.12, 0, 0], back: [0.14, 0, 0], head: [0.1, 0],
      handL: [0.4, 1.12, 0.26, 0], handR: [-0.4, 1.12, 0.26, 0], footL: [0.13, SOLE, 0.08, 0.05], footR: [-0.13, SOLE, 0, 0.05] },
    { t: end + 0.11, hip: [0, HIP - 0.22, -0.06], turn: [0.36, 0, 0], back: [0.3, 0, 0], head: [-0.2, 0],
      handL: [0.34, 0.8, 0.2, 0], handR: [-0.34, 0.8, 0.2, 0], footL: [0.13, SOLE, 0.08, 0], footR: [-0.13, SOLE, 0, 0] },
    { t: end + 0.34, hip: [0, HIP - 0.02, 0], turn: [0.06, 0, 0], back: [0.06, 0, 0], head: [0, 0],
      handL: [0.27, 0.84, 0.08, 0], handR: [-0.27, 0.84, 0.08, 0], footL: [0.12, SOLE, 0.06, 0], footR: [-0.12, SOLE, -0.01, 0] },
  ]);
}

/** A running jump: off the right foot, left knee driving, a split in the air, down on the left into the run. */
export function leapMove(): Move {
  const load = 0.07, at = (f: number) => load + flight * f, y = (f: number) => rise(flight * f);
  const end = load + flight;
  return move("leap", 0.07, 0.16, [
    { t: 0, hip: [0, HIP - 0.08, 0], turn: [0.16, 0.06, 0], back: [0.16, 0, 0], head: [-0.1, 0],
      handL: [0.28, 0.98, -0.12, 0], handR: [-0.26, 1.14, 0.3, 0], footL: [0.09, 0.42, -0.26, 0.9], footR: [-0.09, SOLE, 0.1, 0] },
    { t: load, hip: [0, HIP, 0], turn: [0.12, 0.1, 0], back: [0.08, -0.1, 0], head: [-0.12, 0],
      handL: [0.28, 1.05, -0.06, 0], handR: [-0.26, 1.24, 0.34, 0], footL: [0.09, 0.45, 0.16, 0.4], footR: [-0.09, SOLE + 0.08, -0.36, 0.85] },
    { t: at(0.3), hip: [0, HIP + y(0.3), 0], turn: [0.14, 0.14, 0], back: [0.08, -0.2, 0], head: [-0.08, 0],
      handL: [0.36, HIP + y(0.3) + 0.24, -0.26, 0], handR: [-0.25, HIP + y(0.3) + 0.5, 0.38, 0],
      footL: [0.1, y(0.3) + 0.42, 0.4, 0.05], footR: [-0.1, y(0.3) + 0.34, -0.56, 1.2] },
    { t: at(0.65), hip: [0, HIP + y(0.65), 0], turn: [0.14, 0.08, 0], back: [0.12, -0.12, 0], head: [0, 0],
      handL: [0.42, HIP + y(0.65) + 0.28, -0.1, 0], handR: [-0.38, HIP + y(0.65) + 0.38, 0.32, 0],
      footL: [0.1, y(0.65) + 0.17, 0.42, -0.12], footR: [-0.1, y(0.65) + 0.42, -0.4, 1.2] },
    { t: end, hip: [0, HIP - 0.04, 0], turn: [0.16, 0, 0], back: [0.16, 0, 0], head: [0, 0],
      handL: [0.38, 1.08, 0.06, 0], handR: [-0.38, 1.12, 0.2, 0],
      footL: [0.09, SOLE + 0.01, 0.3, -0.08], footR: [-0.1, 0.44, -0.26, 1.0] },
    { t: end + 0.1, hip: [0, HIP - 0.15, 0], turn: [0.24, 0, 0], back: [0.24, 0, 0], head: [-0.12, 0],
      handL: [0.32, 1.0, 0.24, 0], handR: [-0.32, 0.92, 0, 0],
      footL: [0.09, SOLE, -0.06, 0.05], footR: [-0.1, 0.4, 0.02, 0.7] },
    { t: end + 0.2, hip: [0, HIP - 0.07, 0], turn: [0.18, 0, 0], back: [0.16, 0, 0], head: [-0.08, 0],
      handL: [0.28, 1.08, 0.32, 0], handR: [-0.3, 0.94, -0.12, 0],
      footL: [0.09, SOLE + 0.07, -0.42, 0.7], footR: [-0.09, 0.3, 0.28, 0.1] },
  ]);
}

const PARTS = ["hip", "turn", "back", "head", "handL", "handR", "footL", "footR"] as const;
export type MovePose = Omit<{ -readonly [K in keyof MoveKey]: number[] }, "t">;

/** Smooth pass through the keys that never overshoots one (monotone cubic), one number at a time. */
function curve(keys: readonly MoveKey[], read: (k: MoveKey) => number, i: number, t: number) {
  const slope = (j: number) => (read(keys[j + 1]) - read(keys[j])) / (keys[j + 1].t - keys[j].t);
  const tangent = (j: number) => {
    if (j === 0) return slope(0);
    if (j === keys.length - 1) return slope(j - 1);
    const a = slope(j - 1), b = slope(j);
    if (a * b <= 0) return 0;
    const ha = keys[j].t - keys[j - 1].t, hb = keys[j + 1].t - keys[j].t;
    const wa = 2 * hb + ha, wb = hb + 2 * ha;
    return (wa + wb) / (wa / a + wb / b);
  };
  const h = keys[i + 1].t - keys[i].t, u = Math.min(1, Math.max(0, (t - keys[i].t) / h)), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * read(keys[i]) + (u3 - 2 * u2 + u) * h * tangent(i)
    + (3 * u2 - 2 * u3) * read(keys[i + 1]) + (u3 - u2) * h * tangent(i + 1);
}
const span = (m: Move, t: number) => {
  let i = 0;
  while (i < m.keys.length - 2 && t >= m.keys[i + 1].t) i++;
  return i;
};

/** The whole body at time t. */
export function sampleMove(m: Move, t: number): MovePose {
  const i = span(m, t);
  return Object.fromEntries(PARTS.map((p) => [p, m.keys[0][p].map((_, k) => curve(m.keys, (key) => key[p][k], i, t))])) as unknown as MovePose;
}
/** How far across the hips are at time t: the path the controller walks the player along. */
export const travelAt = (m: Move, t: number) => curve(m.keys, (k) => k.hip[2], span(m, t), t);
