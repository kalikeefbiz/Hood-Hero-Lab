// A fistfight on a body: squared up with a foot forward, punches that come off the back foot and through the hips, and
// getting hit. The whole body is posed here, feet included, over whatever the walk was doing.
//
// Three layers. Each move is a few full-body keys, in `at` (0 to 1, landing at 0.5). What a punch does to somebody is a
// push into springs on the head, back and hips, so it shows whatever else they are in the middle of, and two in a row add
// up. And the feet stay where they are planted until the body has gone far enough to need a step.
import type { FistAct, Punch } from "../../sim/streetTypes";
import { fingers } from "../../astra/grip.js";
import type { Pose } from "../../astra/pose.js";
import { V, clamp, palm, rot, smooth, type Rig } from "../../astra/rig.js";

type V3 = readonly [number, number, number];
/** Metres and radians in the way they face: left, up, ahead. Everybody leads with the left. */
interface Key {
  /** Hips: ahead, to the left, down. */
  hips: V3;
  /** Each: bent forward, turned to the left, tipped to the right. The head is on top of looking at the other one. */
  pelvis: V3; back: V3; head: V3;
  lead: Fist; rear: Fist;
  /** Left, ahead, toes turned to the left, heel off the ground (0 to 1). */
  feet: readonly [lead: readonly [number, number, number, number], rear: readonly [number, number, number, number]];
  /** 1 a fist, 0 an open hand. */
  closed: number;
}
/** A wrist from the chin, or with `aim` 1 from the other one's jaw; where the knuckles point; the back of the hand; elbow out. */
interface Fist { at: V3; along: V3; back: V3; out: number; aim: number }

const GUARD: Key = {
  hips: [0, 0, 0.05], pelvis: [0.06, -0.42, 0], back: [0.16, -0.16, 0], head: [0.1, 0, 0],
  lead: { at: [0.1, -0.1, 0.3], along: [-0.12, 0.75, 0.6], back: [0.55, -0.35, 0.65], out: 0.35, aim: 0 },
  rear: { at: [-0.09, -0.1, 0.15], along: [0.2, 0.85, 0.4], back: [-0.7, -0.15, 0.6], out: 0.35, aim: 0 },
  feet: [[0.1, 0.17, -0.15, 0], [-0.14, -0.2, -0.8, 0.35]], closed: 1,
};
type Change = { [K in keyof Omit<Key, "lead" | "rear">]?: Key[K] } & { lead?: Partial<Fist>; rear?: Partial<Fist> };
const key = (c: Change, from = GUARD): Key => ({ ...from, ...c, lead: { ...from.lead, ...c.lead }, rear: { ...from.rear, ...c.rear } }) as Key;
const FLAT = { back: [0, 1, 0.1] as V3 };

/** Wound up, landing, and carried on through. */
const PUNCHES: Record<Punch, readonly [Key, Key, Key]> = {
  jab: [
    key({ hips: [-0.03, 0, 0.09], back: [0.16, -0.08, 0], lead: { at: [0.1, -0.12, 0.22] } }),
    key({ hips: [0.12, 0.01, 0.09], pelvis: [0.08, -0.6, 0], back: [0.16, -0.4, 0.04], lead: { ...FLAT, at: [0.02, 0, 0], along: [-0.08, 0, 1], out: 0.5, aim: 1 }, feet: [[0.1, 0.32, -0.1, 0], [-0.14, -0.22, -0.7, 0.7]] }),
    key({ hips: [0.11, 0.01, 0.09], pelvis: [0.08, -0.6, 0], back: [0.16, -0.38, 0.04], lead: { ...FLAT, at: [0, 0, 0], along: [-0.08, 0, 1], out: 0.5, aim: 0.9 }, feet: [[0.1, 0.32, -0.1, 0], [-0.14, -0.22, -0.7, 0.7]] }),
  ],
  cross: [
    key({ hips: [-0.06, -0.03, 0.1], pelvis: [0.05, -0.6, 0], back: [0.14, -0.3, 0], rear: { at: [-0.14, -0.1, 0.06] } }),
    key({ hips: [0.16, 0.04, 0.12], pelvis: [0.12, 0.25, 0], back: [0.24, 0.42, -0.06], head: [0.05, 0, 0.05], lead: { at: [0.1, -0.06, 0.16] }, rear: { ...FLAT, at: [-0.01, 0, 0.02], along: [0.06, 0, 1], out: 0.5, aim: 1 }, feet: [[0.1, 0.3, -0.1, 0], [-0.12, -0.2, -0.1, 1]] }),
    key({ hips: [0.18, 0.05, 0.13], pelvis: [0.14, 0.32, 0], back: [0.3, 0.5, -0.08], lead: { at: [0.1, -0.06, 0.16] }, rear: { ...FLAT, at: [0.05, -0.03, 0.04], along: [0.15, -0.05, 1], out: 0.5, aim: 1 }, feet: [[0.1, 0.3, -0.1, 0], [-0.12, -0.18, 0, 1]] }),
  ],
  hook: [
    key({ hips: [0.02, 0.05, 0.13], pelvis: [0.08, -0.1, 0], back: [0.2, 0.22, -0.08], lead: { at: [0.3, -0.12, 0.1], along: [0.1, 0.2, 1], back: [0.8, 0.6, 0], out: 1.6 } }),
    key({ hips: [0.13, -0.03, 0.1], pelvis: [0.06, -0.85, 0], back: [0.14, -0.55, 0.1], lead: { at: [0.13, 0, 0.08], along: [-0.95, 0, 0.3], back: [0.1, 1, 0.3], out: 2.6, aim: 1 }, rear: { at: [-0.08, -0.06, 0.14] }, feet: [[0.1, 0.28, -0.9, 0.9], [-0.14, -0.22, -1, 0.1]] }),
    key({ hips: [0.12, -0.06, 0.09], pelvis: [0.06, -1.05, 0], back: [0.16, -0.75, 0.12], lead: { at: [-0.2, -0.02, 0.02], along: [-1, 0, -0.1], back: [-0.2, 0.9, 0.5], out: 2.4, aim: 1 }, rear: { at: [-0.08, -0.06, 0.14] }, feet: [[0.1, 0.28, -1.1, 1], [-0.14, -0.22, -1, 0.1]] }),
  ],
  upper: [
    key({ hips: [0.02, -0.06, 0.24], pelvis: [0.18, -0.5, 0.05], back: [0.34, -0.3, 0.16], rear: { at: [-0.16, -0.42, 0.14], along: [0.05, 0.1, 1], back: [-0.2, -1, 0.1], out: 0.4 } }),
    key({ hips: [0.17, 0.02, 0.05], pelvis: [-0.02, 0.2, 0], back: [-0.02, 0.36, -0.08], lead: { at: [0.11, -0.08, 0.16] }, rear: { at: [0, -0.13, 0.05], along: [0.05, 0.95, 0.35], back: [0, -0.35, 0.95], out: 0.3, aim: 1 }, feet: [[0.1, 0.3, -0.1, 0], [-0.12, -0.18, -0.2, 1]] }),
    key({ hips: [0.17, 0.03, 0.01], pelvis: [-0.06, 0.28, 0], back: [-0.1, 0.46, -0.1], lead: { at: [0.11, -0.08, 0.16] }, rear: { at: [0.06, 0.12, -0.08], along: [0.15, 1, 0], back: [0, 0, 1], out: 0.4, aim: 1 }, feet: [[0.1, 0.3, -0.1, 0], [-0.12, -0.16, -0.1, 1]] }),
  ],
  // The one everybody throws on the street: from way back, over the top, with everything behind it.
  wild: [
    key({ hips: [-0.12, -0.05, 0.08], pelvis: [-0.02, -0.85, 0], back: [0, -0.6, 0.12], lead: { at: [0.2, -0.14, 0.3] }, rear: { at: [-0.42, 0.02, -0.16], along: [-0.35, 0.75, -0.2], back: [-0.6, 0.1, -0.8], out: 2 }, feet: [[0.1, 0.24, -0.1, 0.2], [-0.16, -0.3, -1.1, 0]] }),
    key({ hips: [0.2, 0.05, 0.14], pelvis: [0.16, 0.3, 0], back: [0.32, 0.5, -0.1], lead: { at: [0.24, -0.26, 0.05], along: [0.1, 0.5, 0.8] }, rear: { at: [-0.1, 0.04, 0.05], along: [0.55, -0.15, 0.8], back: [-0.35, 0.9, 0.35], out: 2.2, aim: 1 }, feet: [[0.12, 0.34, 0, 0], [-0.16, -0.16, -0.1, 1]] }),
    key({ hips: [0.25, 0.1, 0.18], pelvis: [0.26, 0.55, 0], back: [0.5, 0.75, -0.16], lead: { at: [0.26, -0.3, -0.02], along: [0.1, 0.4, 0.8] }, rear: { at: [0.24, -0.24, 0.02], along: [0.9, -0.4, 0.4], back: [0.1, 0.8, 0.6], out: 2, aim: 1 }, feet: [[0.12, 0.34, 0, 0], [-0.2, 0.04, 0.1, 0.8]] }),
  ],
};
const PUSH: readonly [Key, Key, Key] = [
  key({ hips: [-0.05, 0, 0.13], pelvis: [0.05, -0.1, 0], back: [0.05, 0, 0], closed: 0.1, lead: { at: [0.13, -0.24, 0.16], along: [0, 0.9, 0.4], back: [0, 0.1, -1], out: 0.7 }, rear: { at: [-0.13, -0.24, 0.16], along: [0, 0.9, 0.4], back: [0, 0.1, -1], out: 0.7 } }),
  key({ hips: [0.22, 0, 0.14], pelvis: [0.22, 0, 0], back: [0.28, 0, 0], head: [-0.05, 0, 0], closed: 0, lead: { at: [0.13, -0.24, 0.02], along: [0.05, 0.9, 0.45], back: [0, 0.3, -1], out: 0.6, aim: 1 }, rear: { at: [-0.13, -0.24, 0.02], along: [-0.05, 0.9, 0.45], back: [0, 0.3, -1], out: 0.6, aim: 1 }, feet: [[0.1, 0.38, -0.05, 0], [-0.13, -0.22, -0.3, 1]] }),
  key({ hips: [0.24, 0, 0.13], pelvis: [0.24, 0, 0], back: [0.34, 0, 0], head: [-0.05, 0, 0], closed: 0, lead: { at: [0.14, -0.22, 0.12], along: [0.05, 0.75, 0.6], back: [0, 0.4, -1], out: 0.6, aim: 1 }, rear: { at: [-0.14, -0.22, 0.12], along: [-0.05, 0.75, 0.6], back: [0, 0.4, -1], out: 0.6, aim: 1 }, feet: [[0.1, 0.38, -0.05, 0], [-0.13, -0.2, -0.3, 1]] }),
];
/** Under it and out the other side. */
const SLIP: readonly [Key, Key] = [
  key({ hips: [0.02, -0.14, 0.2], pelvis: [0.12, -0.35, 0.1], back: [0.4, -0.1, 0.34], head: [-0.1, 0, 0], lead: { at: [0.1, -0.02, 0.2] }, rear: { at: [-0.1, -0.02, 0.15] } }),
  key({ hips: [0.06, 0.1, 0.17], pelvis: [0.1, -0.3, -0.08], back: [0.36, 0, -0.22], head: [-0.1, 0, 0], lead: { at: [0.1, -0.02, 0.2] }, rear: { at: [-0.1, -0.02, 0.15] } }),
];
const HIT = key({ back: [0.1, -0.2, 0], hips: [-0.04, 0, 0.1], lead: { at: [0.17, -0.18, 0.24] }, rear: { at: [-0.16, -0.16, 0.14] } });
/** Nothing left: hands on their knees. */
const DONE = key({
  hips: [-0.1, 0, 0.16], pelvis: [0.35, -0.1, 0], back: [0.75, -0.05, 0], head: [-0.35, 0, 0], closed: 0.15,
  lead: { at: [0.13, -0.62, -0.02], along: [0, -0.75, 0.55], back: [0.25, 0.6, 0.75], out: 1.2, aim: 0 }, rear: { at: [-0.13, -0.62, -0.06], along: [0, -0.75, 0.55], back: [-0.25, 0.6, 0.75], out: 1.2, aim: 0 },
  feet: [[0.16, 0.1, 0.15, 0], [-0.17, -0.06, -0.3, 0]],
});

// ---- as plain numbers, to blend
const flat = (k: Key): number[] => [...k.hips, ...k.pelvis, ...k.back, ...k.head, ...[k.lead, k.rear].flatMap((h) => [...h.at, ...h.along, ...h.back, h.out, h.aim]), ...k.feet[0], ...k.feet[1], k.closed];
const HIPS = 0, PELVIS = 3, BACK = 6, HEAD = 9, HANDS = 12, HAND = 11, FEET = 34, CLOSED = 42;
const N = { guard: flat(GUARD), slip: SLIP.map(flat), push: PUSH.map(flat), hit: flat(HIT), done: flat(DONE), punch: Object.fromEntries(Object.entries(PUNCHES).map(([k, v]) => [k, v.map(flat)])) as Record<Punch, number[][]> };
const blend = (a: readonly number[], b: readonly number[], k: number) => a.map((x, i) => x + (b[i]! - x) * k);
/** Back, out faster and faster, on through, and home. */
function thrown(keys: readonly number[][], at: number) {
  const [load, land, on] = keys as [number[], number[], number[]];
  if (at < 0.3) return blend(N.guard, load, smooth(0, 0.28, at));
  if (at < 0.5) return blend(load, land, ((at - 0.3) / 0.2) ** 1.7);
  if (at < 0.64) return blend(land, on, 1 - (1 - (at - 0.5) / 0.14) ** 2);
  return blend(on, N.guard, smooth(0.62, 1, at));
}

/** What each punch does to whoever it lands on: head (back, turned, tipped), back (the same), hips (ahead, left, down). Turned and tipped follow the hand. */
const LANDS: Record<Punch | "shove", readonly number[]> = {
  jab: [-15, 3, 0, -5, 0, 0, -1, 0, 0.3],
  cross: [-15, 12, -5, -9, 7, 0, -1.8, 0.6, 0.5],
  hook: [-2, 24, -13, 0, 13, -9, -0.5, 2, 0.9],
  upper: [-24, 4, 0, -11, 2, 0, -1.3, 0, -0.5],
  wild: [10, 20, -14, 12, 11, -10, -1, 2, 1.9],
  shove: [12, 0, 0, -13, 0, 0, -2.4, 0, 0.8],
};
const MOST = [0.85, 1.1, 0.6, 0.75, 0.75, 0.5, 0.24, 0.22, 0.18];
/** Thrown by somebody the fight's own rules don't say it for. */
const WAYS: readonly Punch[] = ["wild", "hook", "cross", "hook", "upper", "jab"];
/** Seconds a step takes, and how far the body goes before it needs one. */
const STEP = 0.17, NEEDS = 0.1;

interface Foot { x: number; z: number; from: { x: number; z: number }; t: number }

export class FistPose {
  private out = N.guard.slice();
  private off = N.guard.map(() => 0);
  private was = { move: "guard", at: 0 };
  private way: Punch = "jab";
  private threw = 0;
  private took = -1;
  private spring = new Array<number>(9).fill(0);
  private speed = new Array<number>(9).fill(0);
  /** Rocked: 1 to 0. */
  private daze = 0;
  private feet: [Foot, Foot] | null = null;
  private moved = { x: 0, z: 0 };
  private last: { x: number; z: number } | null = null;

  /** Out of it: the next time starts fresh. */
  rest() { this.feet = null; this.last = null; this.took = -1; this.daze = 0; this.spring.fill(0); this.speed.fill(0); this.off.fill(0); this.out = N.guard.slice(); this.was = { move: "guard", at: 0 }; }

  private struck(way: Punch | "shove", side: number, hard: number) {
    const k = LANDS[way];
    for (let i = 0; i < 9; i++) this.speed[i] += k[i]! * hard * (i === 1 || i === 2 || i === 4 || i === 5 || i === 7 ? side : 1);
    if (hard > 1.3) this.daze = 1;
  }

  /** `where`: the spot in the city they stand on, in the rig's size. `w`: how far into it they are. */
  apply(rig: Rig, pose: Pose, dt: number, t: number, who: number, act: FistAct, w: number, where: { x: number; z: number }, size: number) {
    const fresh = act.move !== this.was.move || act.at < this.was.at - 0.2;
    if (act.move === "swing" && fresh) this.way = act.how ?? WAYS[(who + this.threw++) % WAYS.length]!;
    // Somebody whose fight says what hit them, or a guess.
    if (act.took) { if (act.took.n !== this.took) { if (this.took >= 0 || act.took.n === 1) this.struck(act.took.how, act.took.side, act.took.hard); this.took = act.took.n; } }
    else if (act.move === "hit" && fresh) this.struck(WAYS[(who + this.threw++) % 4]!, act.side, 1);
    const tired = act.move === "done" ? 0 : act.tired ?? 0;
    const goal = act.move === "swing" ? thrown(N.punch[this.way], act.at) : act.move === "shove" ? thrown(N.push, act.at)
      : act.move === "slip" ? (act.at < 0.5 ? blend(N.guard, N.slip[0]!, smooth(0, 0.34, act.at)) : blend(blend(N.slip[0]!, N.slip[1]!, smooth(0.42, 0.7, act.at)), N.guard, smooth(0.72, 1, act.at)))
      : act.move === "hit" ? blend(N.hit, N.guard, smooth(0.5, 1, act.at)) : act.move === "done" ? N.done : N.guard;
    // A new move starts from wherever the body is, and the difference runs out.
    if (fresh) this.off = this.out.map((x, i) => x - goal[i]!);
    const keep = Math.exp(-dt * (act.move === "done" ? 5 : act.move === "swing" ? 22 : 13));
    this.out = goal.map((x, i) => x + (this.off[i]! *= keep));
    this.was = { move: act.move, at: act.at };
    const o = this.out, s = this.spring, v = this.speed;
    for (let left = Math.min(dt, 0.1); left > 1e-5; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      for (let i = 0; i < 9; i++) {
        const stiff = i < 3 ? 150 : 95;
        v[i]! += (-stiff * s[i]! - 2 * 0.5 * Math.sqrt(stiff) * v[i]!) * h;
        s[i] = clamp(s[i]! + v[i]! * h, -MOST[i]!, MOST[i]!);
      }
    }
    this.daze = Math.max(0, this.daze - dt / 1.1);
    const daze = smooth(0, 1, this.daze), breath = Math.sin(t * (4 + 2.5 * tired)) * (act.move === "done" ? 0.06 : 0.012 + 0.035 * tired), reel = Math.sin(t * 7) * daze;
    // Up on their toes: a little bounce, and the weight going from one foot to the other.
    const easy = act.move === "done" ? 0 : 1 - 0.7 * tired, bounce = Math.abs(Math.sin(t * 4.1)) * 0.016 * easy, sway = Math.sin(t * 2.05) * 0.022 * easy;

    const before = w < 1 ? rig.list.map((b) => b.local.clone()) : null, root = rig.root.clone();
    const b = rig.b, f = V(0, 0, 1).applyQuaternion(b["root"]!.q); f.y = 0; f.normalize();
    const left = V(f.z, 0, -f.x), yaw = Math.atan2(f.x, f.z), face = rot(0, yaw), up = V(0, 1, 0);
    const way = (l: number, u: number, a: number) => V().addScaledVector(left, l).addScaledVector(up, u).addScaledVector(f, a);
    // ---- hips and back
    const level = rot(0, yaw);
    rig.local("root", level);
    rig.root.copy(root).addScaledVector(f, o[HIPS]! + s[6]!).addScaledVector(left, o[HIPS + 1]! + s[7]! + sway + 0.03 * reel);
    rig.root.y = root.y - (o[HIPS + 2]! + Math.max(-0.03, s[8]!) + 0.05 * daze + 0.03 * tired - bounce);
    // The joint the hips turn about is over the root, so a turn doesn't move them.
    const pl = [o[PELVIS]! + 0.3 * s[3]!, o[PELVIS + 1]! + 0.3 * s[4]!, o[PELVIS + 2]! - 0.05 * reel] as const;
    rig.local("pelvis", rot(pl[0], pl[1], pl[2]));
    const bk = [o[BACK]! + s[3]! + 0.12 * tired + breath, o[BACK + 1]! + s[4]!, o[BACK + 2]! + s[5]! + 0.06 * reel] as const;
    for (const [name, k] of [["lumbar", 0.3], ["spine", 0.35], ["chest", 0.35]] as const) rig.local(name, rot(bk[0] * k, bk[1] * k, bk[2] * k));
    // Eyes on the other one, whatever the shoulders are doing.
    const look = [-(pl[0] + bk[0]) * 0.75 + o[HEAD]! + s[0]! + 0.1 * tired, -(o[PELVIS + 1]! + o[BACK + 1]!) * 0.92 + o[HEAD + 1]! + s[1]!, -(pl[2] + bk[2]) * 0.6 + o[HEAD + 2]! + s[2]! - 0.12 * reel] as const;
    rig.local("neck", rot(look[0] * 0.5, look[1] * 0.5, look[2] * 0.5)); rig.local("head", rot(look[0] * 0.5, look[1] * 0.5, look[2] * 0.5));
    rig.fk();

    // ---- feet
    const go = this.last ? { x: where.x - this.last.x, z: where.z - this.last.z } : { x: 0, z: 0 };
    this.last = { ...where };
    if (dt > 0) { const k = 1 - Math.exp(-dt * 12); this.moved.x += (go.x / dt - this.moved.x) * k; this.moved.z += (go.z / dt - this.moved.z) * k; }
    const spots = [0, 1].map((i) => {
      const p = way(o[FEET + i * 4]!, 0, o[FEET + i * 4 + 1]! + (i ? 0.5 : 0.35) * Math.min(0, s[6]!));
      // Ahead of a body that is on the move.
      return { x: where.x + p.x + clamp(this.moved.x * 0.14, -0.3, 0.3), z: where.z + p.z + clamp(this.moved.z * 0.14, -0.3, 0.3) };
    });
    const far = (i: number) => { const a = this.feet![i as 0 | 1], q = spots[i]!; return Math.hypot(a.x - q.x, a.z - q.z); };
    if (!this.feet || Math.hypot(go.x, go.z) > 0.8) this.feet = spots.map((p) => ({ ...p, from: { ...p }, t: 1 })) as [Foot, Foot];
    const quick = STEP / (1 + Math.min(1.2, Math.hypot(this.moved.x, this.moved.z) * 0.5));
    for (const i of [0, 1]) {
      const a = this.feet[i as 0 | 1], other = this.feet[i ? 0 : 1];
      if (a.t < 1) {
        a.t = Math.min(1, a.t + dt / quick);
        const k = smooth(0, 1, a.t);
        a.x = a.from.x + (spots[i]!.x - a.from.x) * k; a.z = a.from.z + (spots[i]!.z - a.from.z) * k;
      } else if (far(i) > NEEDS && (other.t >= 1 || far(i) > 0.4) && (far(i) >= far(i ? 0 : 1) || other.t < 1)) { a.from = { x: a.x, z: a.z }; a.t = 0; }
    }
    ([[1, ".L"], [-1, ".R"]] as const).forEach(([sd, end], i) => {
      const a = this.feet![i as 0 | 1], lift = a.t < 1 ? Math.sin(Math.PI * a.t) : 0, toes = o[FEET + i * 4 + 2]!, heel = clamp(o[FEET + i * 4 + 3]! + 0.5 * lift);
      const q = rot(0, yaw + toes).multiply(rot(0.62 * heel));
      // On the ball of the foot: the ankle goes up and over it.
      const ball = V(root.x + a.x - where.x, root.y + 0.03 + 0.07 * lift, root.z + a.z - where.z).addScaledVector(V(0, 0, 0.06).applyQuaternion(rot(0, yaw + toes)), 1);
      const ankle = ball.clone().add(V(-sd * 0.001, 0.056, -0.125).applyQuaternion(q));
      const knee = V(0, 0, 1).applyQuaternion(rot(0, yaw + toes * 0.7)).addScaledVector(left, sd * 0.12);
      rig.solve("thigh" + end, "shin" + end, "foot" + end, ankle, knee, rot(0, yaw + toes * 0.6), 2.5, 0);
      rig.world("foot" + end, q); rig.local("toe" + end, rot(-0.55 * heel));
    });
    rig.fk();

    // ---- hands
    const chin = b["neck"]!.p.clone().addScaledVector(up, 0.1);
    // Their jaw: as tall as this body squared up, as far off as they are, less the face and the fist.
    const jaw = V(root.x, root.y + 1.595 - 0.085, root.z).addScaledVector(f, clamp((act.far ?? 1.05) / size, 0.75, 1.3) - 0.31);
    const drop = -0.13 * tired - 0.14 * daze;
    ([[1, ".L"], [-1, ".R"]] as const).forEach(([sd, end], i) => {
      const at = HANDS + i * HAND, aim = o[at + 10]!, n = (k: number) => way(o[at + k]!, o[at + k + 1]!, o[at + k + 2]!);
      const goal = chin.clone().addScaledVector(up, drop + 0.01 * Math.sin(t * 4.1 + sd)).lerp(jaw, clamp(aim)).add(n(0));
      const out = o[at + 9]!, raised = clamp(0.9 + (goal.y - b["upperArm" + end]!.p.y) / 0.6);
      pose.arm(rig, sd, goal, palm(sd, n(3).normalize(), n(6).normalize()), left.clone().multiplyScalar(sd * out).addScaledVector(up, -1).addScaledVector(f, -0.35),
        face.clone().multiply(rot(-0.5 - 0.7 * raised)).multiply(rot(0, 0, (-sd * Math.PI) / 6)), 1);
      const shut = clamp(o[CLOSED]!);
      fingers(rig, sd, { curl: 0.15 + 0.85 * shut, grip: 0, radius: 0.02, time: t, opposition: 0.6 * shut });
    });
    if (before) { rig.list.forEach((x, i) => x.local.copy(before[i]!.slerp(x.local, w))); rig.root.copy(root.lerp(rig.root, w)); }
    rig.fk();
  }
}
