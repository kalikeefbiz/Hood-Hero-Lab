// What a bullet does to somebody, on the same body they were standing in: a jolt the way the round pushed them, a limp with
// a hand on it for as long as it hurts, and going down. Nobody is swapped for a stand-in. The jolt and the limp are laid
// over the live motion; going down takes the body over from whatever it was doing, joint by joint, and lets it lie.
//
// The falls are authored here as a few poses each. What makes them land on any body is the ground: the lowest part of the
// trunk or a leg always rests on it, whatever is touching the ground doesn't slide, and loose arms and legs are laid down on it.
import { Matrix4, type Group, type Quaternion, type Vector3 } from "three";
import { shaper } from "../../astra/bodies/shape.js";
import type { BodyType } from "../../astra/bodies/types.js";
import { fingers } from "../../astra/grip.js";
import { GRIP, type Pose } from "../../astra/pose.js";
import { Q, V, clamp, rot, smooth, type Rig } from "../../astra/rig.js";

/** back and front: dropped by a body shot from that side. crumple: the legs just go (a head shot). curl: down, alive, holding it. */
export type Fall = "back" | "front" | "crumple" | "curl";
/** Seconds until each is lying still. */
export const FALL_TIME: Record<Fall, number> = { back: 1.3, front: 1.55, crumple: 1.25, curl: 1.9 };

type Dir = readonly [number, number, number];
type Limb = readonly [Dir, Dir];
/** Directions are in the chest's own space for arms and the pelvis's for legs: x to their left, y up the body, z ahead. */
interface Key { t: number; tilt: Dir; back: Dir; head: Dir; armL: Limb; armR: Limb; legL: Limb; legR: Limb }
const side = ([a, b]: Limb): Limb => [[-a[0], a[1], a[2]], [-b[0], b[1], b[2]]];
const HOLD_L: Limb = [[0.45, -0.85, 0.28], [-0.72, -0.2, 0.62]], HOLD_R: Limb = [[-0.42, -0.9, 0.2], [0.78, -0.05, 0.58]];
const HANG: Limb = [[0.22, -1, 0.05], [0.05, -1, 0.3]];
const STAND: Limb = [[0.1, -1, 0.06], [0.04, -1, -0.06]];

const FALLS: Record<Fall, readonly Key[]> = {
  back: [
    { t: 0.14, tilt: [-0.12, 0.1, 0], back: [-0.22, 0.2, 0], head: [0.3, 0, 0], armL: [[0.55, -0.6, 0.6], [0.2, 0.1, 1]], armR: [[-0.6, -0.7, 0.4], [-0.3, -0.1, 1]], legL: [[0.1, -1, 0.3], [0, -1, -0.2]], legR: [[-0.1, -1, 0], [0, -1, -0.2]] },
    { t: 0.42, tilt: [-0.45, 0.15, 0.06], back: [0.12, 0.15, 0], head: [0.25, 0, 0], armL: [[0.8, 0, 0.6], [0.45, 0.4, 0.8]], armR: [[-0.8, -0.2, 0.6], [-0.5, 0.3, 0.8]], legL: [[0.16, -0.75, 0.66], [0, -0.85, -0.5]], legR: [[-0.16, -0.85, 0.45], [0, -0.75, -0.65]] },
    { t: 0.72, tilt: [-1.2, 0.18, 0.08], back: [0.16, 0.1, 0], head: [0.35, 0.1, 0], armL: [[0.95, 0.2, 0.3], [0.7, 0.6, 0.35]], armR: [[-0.9, -0.2, 0.4], [-0.8, 0.2, 0.5]], legL: [[0.2, -0.7, 0.7], [0.05, -0.9, -0.4]], legR: [[-0.2, -0.85, 0.5], [0, -0.95, -0.3]] },
    { t: 0.9, tilt: [-1.55, 0.2, 0.04], back: [0, 0.05, 0], head: [-0.1, 0.25, 0], armL: [[1, 0.15, 0.05], [0.75, 0.7, 0.15]], armR: [[-0.9, -0.45, 0.05], [-0.95, -0.1, 0.1]], legL: [[0.25, -0.8, 0.5], [0.1, -0.95, -0.35]], legR: [[-0.18, -0.98, 0.14], [-0.05, -1, -0.05]] },
    { t: 1.3, tilt: [-1.57, 0.2, 0], back: [-0.03, 0.04, 0], head: [-0.05, 0.75, 0.08], armL: [[1, 0.1, -0.1], [0.7, 0.75, 0]], armR: [[-0.85, -0.55, -0.1], [-0.9, -0.4, 0]], legL: [[0.45, -0.85, 0.2], [-0.25, -0.95, -0.12]], legR: [[-0.16, -1, 0], [-0.1, -1, 0]] },
  ],
  front: [
    { t: 0.14, tilt: [0.1, 0, 0], back: [-0.32, -0.15, 0], head: [-0.35, 0, 0], armL: [[0.7, -0.6, -0.4], [0.5, -0.4, 0.7]], armR: [[-0.7, -0.6, -0.4], [-0.5, -0.4, 0.7]], legL: [[0.08, -1, 0.15], [0, -1, -0.15]], legR: [[-0.08, -1, -0.15], [0, -1, -0.3]] },
    { t: 0.55, tilt: [0.02, -0.1, 0.03], back: [0.12, -0.1, 0], head: [0.25, 0, 0], armL: HANG, armR: side(HANG), legL: [[0.12, -0.98, 0.14], [0, -0.2, -1]], legR: [[-0.12, -1, 0], [0, -0.08, -1]] },
    { t: 0.72, tilt: [0.14, -0.1, 0.05], back: [0.3, -0.1, 0], head: [0.45, 0, 0], armL: HANG, armR: side(HANG), legL: [[0.12, -1, 0.08], [0, -0.15, -1]], legR: [[-0.12, -1, 0], [0, -0.08, -1]] },
    { t: 1.05, tilt: [1.1, -0.15, 0.1], back: [0.1, -0.1, 0], head: [-0.15, 0.3, 0], armL: [[0.85, 0.1, 0.5], [0.3, 0.8, 0.5]], armR: [[-0.5, -0.85, 0.1], [-0.2, -1, 0.1]], legL: [[0.12, -1, -0.1], [0, -0.6, -0.8]], legR: [[-0.12, -1, -0.1], [0, -0.5, -0.9]] },
    { t: 1.25, tilt: [1.56, -0.18, 0.04], back: [-0.06, -0.06, 0], head: [-0.1, 0.9, 0], armL: [[0.95, 0.3, 0.1], [0.05, 1, 0.1]], armR: [[-0.5, -0.9, 0], [-0.15, -1, 0]], legL: [[0.2, -1, 0], [0.1, -0.9, -0.45]], legR: [[-0.14, -1, 0], [0, -0.85, -0.55]] },
    { t: 1.55, tilt: [1.57, -0.18, 0], back: [0, -0.04, 0], head: [0, 1.2, 0], armL: [[0.95, 0.35, 0.05], [0.1, 1, 0]], armR: [[-0.5, -0.9, 0], [-0.2, -1, 0]], legL: [[0.35, -0.95, 0], [-0.1, -1, -0.02]], legR: [[-0.14, -1, 0], [-0.05, -1, -0.02]] },
  ],
  crumple: [
    { t: 0.1, tilt: [-0.05, 0, 0], back: [-0.06, 0, 0], head: [-0.55, 0.2, 0.1], armL: HANG, armR: side(HANG), legL: STAND, legR: side(STAND) },
    { t: 0.42, tilt: [0.05, 0.2, 0.18], back: [0.32, 0.1, 0.1], head: [0.5, 0.1, 0.25], armL: HANG, armR: side(HANG), legL: [[0.2, -0.55, 0.85], [-0.05, -0.62, -0.78]], legR: [[-0.1, -0.5, 0.9], [0, -0.6, -0.8]] },
    { t: 0.68, tilt: [-0.25, 0.35, 0.75], back: [0.4, 0.15, 0.1], head: [0.4, 0, 0.35], armL: [[0.5, -0.8, 0.5], [0, -0.7, 0.7]], armR: [[-0.7, -0.6, 0.4], [-0.5, -0.5, 0.7]], legL: [[0, -0.35, 0.95], [0, -0.55, -0.85]], legR: [[-0.2, -0.3, 0.95], [0, -0.5, -0.85]] },
    { t: 0.92, tilt: [-0.95, 0.45, 1.15], back: [0.2, 0.25, 0.05], head: [0.1, 0.2, 0.2], armL: [[0.5, -0.4, 0.75], [-0.1, 0.1, 1]], armR: [[-0.9, 0.3, 0.3], [-0.5, 0.8, 0.3]], legL: [[-0.1, -0.6, 0.8], [-0.1, -0.7, -0.7]], legR: [[-0.3, -0.5, 0.8], [-0.1, -0.6, -0.8]] },
    { t: 1.25, tilt: [-1.3, 0.5, 0.75], back: [0.08, 0.4, 0], head: [0, 0.5, 0.15], armL: [[0.75, -0.55, 0.35], [-0.35, -0.5, 0.75]], armR: [[-1, 0.25, 0.1], [-0.45, 0.9, 0.1]], legL: [[-0.15, -0.72, 0.68], [-0.1, -0.8, -0.6]], legR: [[-0.45, -0.7, 0.55], [0, -0.7, -0.7]] },
  ],
  curl: [
    { t: 0.16, tilt: [0.06, 0, 0], back: [0.4, 0.1, 0], head: [0.3, 0, 0], armL: HOLD_L, armR: HOLD_R, legL: [[0.1, -1, 0.25], [0, -1, -0.3]], legR: [[-0.1, -1, 0.15], [0, -1, -0.35]] },
    { t: 0.45, tilt: [0.1, 0.05, 0.04], back: [0.62, 0.1, 0], head: [0.1, 0, 0], armL: HOLD_L, armR: HOLD_R, legL: [[0.14, -0.9, 0.5], [0, -0.8, -0.6]], legR: [[-0.12, -0.95, 0.3], [0, -0.55, -0.85]] },
    { t: 0.8, tilt: [0.12, 0.08, 0.08], back: [0.7, 0.1, 0], head: [0.2, 0, 0], armL: HOLD_L, armR: HOLD_R, legL: [[0.14, -0.96, 0.25], [0, -0.2, -1]], legR: [[-0.14, -0.98, 0.15], [0, -0.1, -1]] },
    { t: 1.2, tilt: [0.15, 0.2, 0.9], back: [0.7, 0.05, 0.1], head: [0.1, 0, -0.2], armL: HOLD_L, armR: HOLD_R, legL: [[0.06, -0.8, 0.6], [0, -0.3, -0.95]], legR: [[-0.06, -0.75, 0.65], [0, -0.3, -0.95]] },
    { t: 1.45, tilt: [0, 0.3, 1.5], back: [0.6, 0, 0.1], head: [0.15, 0, 0.18], armL: HOLD_L, armR: HOLD_R, legL: [[0, -0.62, 0.78], [0, -0.55, -0.85]], legR: [[-0.02, -0.5, 0.86], [0, -0.45, -0.9]] },
    { t: 1.9, tilt: [-0.04, 0.3, 1.5], back: [0.66, 0, 0.06], head: [0.22, 0, 0.2], armL: HOLD_L, armR: HOLD_R, legL: [[0, -0.5, 0.86], [0, -0.5, -0.87]], legR: [[-0.02, -0.66, 0.75], [0, -0.6, -0.8]] },
  ],
};

/** Put down by a punch: out flat, over onto a side, a knee, and back up holding it. */
const UP_AGAIN = 5.4, FLAT = 1.3, ROLLS = 2.5;
const FLOORED: readonly Key[] = [
  ...FALLS.back, { ...FALLS.back.at(-1)!, t: ROLLS, head: [0.1, -0.3, 0] },
  { ...FALLS.curl[4]!, t: 3.3, armL: [[0.3, -0.7, 0.7], [-0.5, -0.5, 0.75]], armR: [[-0.4, -0.5, 0.8], [0.2, -0.9, 0.4]] },
  { ...FALLS.curl[2]!, t: 4.2, armR: [[-0.3, -0.9, 0.5], [0, -1, 0.3]] }, { ...FALLS.curl[1]!, t: 4.75, head: [-0.2, 0, 0] },
  { t: UP_AGAIN, tilt: [0.02, 0, 0], back: [0.16, 0, 0], head: [0.05, 0, 0], armL: HANG, armR: side(HANG), legL: STAND, legR: side(STAND) },
];
/** The ways down the host can ask for, and how long each takes. */
export type Down = Fall | "floored";
const lasts = (kind: Down) => (kind === "floored" ? UP_AGAIN : FALL_TIME[kind]);

/** The pelvis over the rig's root joint. */
const PELVIS = V(0, 0.937, 0);
/** What can rest on the ground, as balls in a joint's own space. Front and back of the trunk grow with the body. */
type Ball = readonly [bone: string, x: number, y: number, z: number, r: number];
const TRUNK: readonly Ball[] = [["pelvis", 0, 0, -0.03, 0.11], ["pelvis", 0.09, -0.03, 0, 0.09], ["pelvis", -0.09, -0.03, 0, 0.09], ["spine", 0, 0, 0, 0.11], ["chest", 0.07, 0.03, 0.02, 0.11], ["chest", -0.07, 0.03, 0.02, 0.11], ["upperArm.L", -0.02, 0, 0, 0.06], ["upperArm.R", 0.02, 0, 0, 0.06]];
const SKULL: Ball = ["head", 0, 0.09, 0.02, 0.1];
const LEGS: readonly Ball[] = [["shin.L", 0, 0, 0.01, 0.055], ["shin.R", 0, 0, 0.01, 0.055], ["foot.L", 0, 0, -0.03, 0.08], ["foot.R", 0, 0, -0.03, 0.08], ["toe.L", 0, 0, 0, 0.028], ["toe.R", 0, 0, 0, 0.028], ["tip.L", 0, 0, 0, 0.02], ["tip.R", 0, 0, 0, 0.02]];
/** Each link of a limb, the joint at its end and how thick that is. */
const LINKS = [".L", ".R"].flatMap((sd) => [["thigh", "shin", 0.055], ["shin", "foot", 0.06], ["foot", "tip", 0.03], ["upperArm", "forearm", 0.045], ["forearm", "hand", 0.035], ["hand", "middle2", 0.018]].map(([a, b, r]) => [`${a}${sd}`, `${b}${sd}`, r] as [string, string, number]));

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const unit = (d: Dir) => V(d[0], d[1], d[2]).normalize();
const lerp3 = (a: Dir, b: Dir, k: number): Dir => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const limb = (a: Limb, b: Limb, k: number): Limb => [lerp3(a[0], b[0], k), lerp3(a[1], b[1], k)];
function keyAt(fall: Down, t: number): Key {
  const keys = fall === "floored" ? FLOORED : FALLS[fall], n = keys.findIndex((k) => k.t >= t);
  if (n <= 0) return n ? keys.at(-1)! : keys[0]!;
  const a = keys[n - 1]!, b = keys[n]!, x = (t - a.t) / (b.t - a.t);
  // Falling picks up speed; the last of it, where everything goes slack, runs out slowly.
  const k = fall === "floored" && t > FLAT ? smooth(0, 1, x) : fall === "floored" ? (n === 4 ? 1 - (1 - x) ** 2 : x) : n === keys.length - 1 ? 1 - (1 - x) ** 2 : n === keys.length - 2 ? x ** 1.35 : x;
  return { t, tilt: lerp3(a.tilt, b.tilt, k), back: lerp3(a.back, b.back, k), head: lerp3(a.head, b.head, k), armL: limb(a.armL, b.armL, k), armR: limb(a.armR, b.armR, k), legL: limb(a.legL, b.legL, k), legR: limb(a.legR, b.legR, k) };
}
/** The same pose the other way round. */
const flip = (k: Key): Key => ({ t: k.t, tilt: [k.tilt[0], -k.tilt[1], -k.tilt[2]], back: [k.back[0], -k.back[1], -k.back[2]], head: [k.head[0], -k.head[1], -k.head[2]], armL: side(k.armR), armR: side(k.armL), legL: side(k.legR), legR: side(k.legL) });

/** Turn a joint so the one at its end points along `dir`, twisted the way `like` is. */
function point(rig: Rig, bone: string, end: string, dir: Vector3, like: Quaternion) {
  const rest = rig.b[end]!.offset.clone().normalize().applyQuaternion(like);
  rig.world(bone, Q().setFromUnitVectors(rest, dir).multiply(like));
}

/** Somebody on their way down, or lying there. */
export class Falling {
  t = 0;
  private from: Quaternion[];
  private root: Vector3;
  private gun: { from: Vector3; q: Quaternion; to: Vector3; lay: Quaternion } | null = null;
  /** What is holding them up, and where it was: it stays put. */
  private touch: { x: number; z: number; ball: Ball } | null = null;
  private middle: Vector3;

  /** `yaw`: the way they face, in the rig's space. `belly`: how far this body's stomach sticks out past the athletic one's. */
  constructor(rig: Rig, readonly kind: Down, private yaw: number, private mirror: boolean, private floor: number, private belly = 0, already = false) {
    this.from = rig.list.map((b) => b.local.clone());
    this.root = rig.root.clone();
    this.middle = rig.b["pelvis"]!.p.clone();
    if (already) this.t = lasts(kind);
  }
  /** 0 on their feet to 1 lying down. */
  get lying() { return this.kind === "floored" ? smooth(0.7, FLAT, this.t) * (1 - smooth(ROLLS, 3.5, this.t)) : smooth(0.55, 1, this.t / lasts(this.kind)); }
  get alive() { return this.kind === "curl" || this.kind === "floored"; }
  get still() { return this.t >= lasts(this.kind); }
  /** Nothing about them will change again. */
  get done() { return this.still && !this.alive; }

  apply(rig: Rig, dt: number) {
    this.t += dt;
    const key = this.mirror ? flip(keyAt(this.kind, this.t)) : keyAt(this.kind, this.t), t = this.t;
    const own = smooth(0, 0.16, t), lying = this.lying;
    // Alive: breathing hard, and never quite still.
    const out = this.kind === "floored", ache = this.alive ? lying * (out ? 0.3 : 1) : 0, breath = Math.sin(t * 2.6) * ache, writhe = Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1) * ache;
    const body = rot(0, this.yaw).multiply(rot(key.tilt[0], key.tilt[1], key.tilt[2]));
    rig.list.forEach((b, i) => b.local.copy(this.from[i]!));
    const put = (bone: string, q: Quaternion) => rig.b[bone]!.local.copy(q);
    put("root", body); put("pelvis", Q());
    const [fold, twist, lean] = key.back, f = fold + 0.03 * breath + 0.09 * writhe;
    put("lumbar", rot(f * 0.33, twist * 0.3, lean * 0.3)); put("spine", rot(f * 0.38, twist * 0.35, lean * 0.4)); put("chest", rot(f * 0.29, twist * 0.35, lean * 0.3));
    put("neck", rot(key.head[0] * 0.45, key.head[1] * 0.5, key.head[2] * 0.5)); put("head", rot(key.head[0] * 0.55 + 0.12 * writhe, key.head[1] * 0.5, key.head[2] * 0.5));
    put("clavicle.L", Q()); put("clavicle.R", Q());
    rig.root.copy(this.middle).sub(PELVIS.clone().applyQuaternion(body));
    rig.fk();
    const pelvis = rig.b["pelvis"]!.q, chest = rig.b["chest"]!.q;
    for (const [s, sd, arm, leg] of [[1, ".L", key.armL, key.legL], [-1, ".R", key.armR, key.legR]] as const) {
      const shift = 0.16 * writhe * s;
      const knee = pelvis.clone();
      point(rig, "thigh" + sd, "shin" + sd, unit([leg[0][0], leg[0][1], leg[0][2] + shift]).applyQuaternion(pelvis), knee);
      point(rig, "shin" + sd, "foot" + sd, unit([leg[1][0], leg[1][1], leg[1][2] - shift]).applyQuaternion(pelvis), rig.b["thigh" + sd]!.q.clone());
      // Ankles go slack as the weight comes off them.
      rig.local("foot" + sd, rot(0.55 * lying, s * 0.35 * lying)); rig.local("toe" + sd, Q());
      point(rig, "upperArm" + sd, "forearm" + sd, unit(arm[0]).applyQuaternion(chest), chest.clone());
      point(rig, "forearm" + sd, "twist" + sd, unit(arm[1]).applyQuaternion(chest), rig.b["upperArm" + sd]!.q.clone());
      rig.local("twist" + sd, Q()); rig.local("hand" + sd, rot(0, 0, s * 0.12));
      fingers(rig, s, { curl: this.alive ? 0.42 : 0.3, grip: 0, radius: GRIP.radius, time: 0 });
    }
    // Out of whatever they were doing and into the fall.
    if (own < 1) rig.list.forEach((b, i) => { const q = b.local.clone(); b.local.copy(this.from[i]!).slerp(q, own); });
    rig.fk();
    if (own < 1) {
      const want = this.middle.clone().lerpVectors(this.root.clone().add(PELVIS), this.middle, own);
      rig.root.add(want.sub(rig.b["pelvis"]!.p));
      rig.fk();
    }
    this.rest(rig, lying);
    this.middle.copy(rig.b["pelvis"]!.p);
    this.lay(rig, lying);
  }

  private at(rig: Rig, [bone, x, y, z]: Ball) { const b = rig.b[bone]!; return V(x, y, z).applyQuaternion(b.q).add(b.p); }
  /** Down onto the ground, on whatever is lowest, which then stays where it is. */
  private rest(rig: Rig, lying: number) {
    let low = Infinity, on: Ball | null = null;
    const belly: Ball = ["lumbar", 0, 0.06, 0.02, 0.1 + this.belly];
    // Lying, the legs and the head follow the trunk down instead of propping it up.
    for (const [balls, slack] of [[[...TRUNK, belly], 0], [[SKULL], lying], [LEGS, lying]] as const) for (const ball of balls) {
      const y = this.at(rig, ball).y - ball[4] + slack * 0.5;
      if (y < low) { low = y; on = ball; }
    }
    rig.root.y += this.floor - low;
    if (on && this.touch && this.touch.ball[0] === on[0]) {
      const now = this.at(rig, on);
      rig.root.x += this.touch.x - now.x; rig.root.z += this.touch.z - now.z;
    }
    rig.fk();
    if (on) { const now = this.at(rig, on); this.touch = { x: now.x, z: now.z, ball: on }; }
  }
  /** No limb through the ground, and a slack one lies on it. */
  private lay(rig: Rig, lying: number) {
    const skull = this.at(rig, SKULL);
    // The head comes to rest too, from the neck.
    const drop = skull.y - SKULL[4] - this.floor, want = drop < 0 ? -drop : -drop * lying * (this.alive ? 0.8 : 1);
    if (Math.abs(want) > 0.002) {
      const neck = rig.b["neck"]!, arm = skull.clone().sub(neck.p), to = arm.clone().setY(arm.y + want).normalize();
      neck.local.copy(neck.par!.q.clone().invert().multiply(Q().setFromUnitVectors(arm.normalize(), to)).multiply(neck.q));
      rig.fk();
    }
    for (const [bone, end, r] of LINKS) {
      const a = rig.b[bone]!, e = rig.b[end]!, way = e.p.clone().sub(a.p), long = way.length(), limbIsArm = /^(upperArm|forearm|hand)/.test(bone);
      const ground = this.floor + r, slack = this.kind === "curl" ? 0 : lying * (limbIsArm ? 1 : 0.9);
      const y = Math.max(ground, mix(e.p.y, ground, slack));
      if (Math.abs(y - e.p.y) < 0.002) continue;
      const rise = clamp((y - a.p.y) / long, -1, 1), flat = Math.hypot(way.x, way.z) || 1e-4, out = Math.sqrt(1 - rise * rise);
      const to = V((way.x / flat) * out, rise, (way.z / flat) * out);
      rig.world(bone, Q().setFromUnitVectors(way.divideScalar(long), to).multiply(a.q));
      rig.fk();
    }
  }

  /** Whatever they were holding leaves the hand and ends up on the ground beside them. */
  drop(gun: Group, size: number) {
    if (!gun.visible) return;
    if (!this.gun) {
      const from = gun.position.clone(), away = rot(0, this.yaw + (this.mirror ? 1.15 : -1.15)), to = V(0, 0, 0.62).applyQuaternion(away).add(from).setY(this.floor + 0.022 / size);
      const lay = Q().setFromRotationMatrix(new Matrix4().makeBasis(V(0, 1, 0), V(1, 0, 0), V(0, 0, -1)));
      this.gun = { from, q: gun.quaternion.clone(), to, lay: rot(0, this.yaw + 2.1).multiply(lay) };
    }
    const g = this.gun, k = clamp((this.t - 0.12) / 0.42);
    gun.position.lerpVectors(g.from, g.to, k).setY(mix(g.from.y, g.to.y, k * k));
    gun.quaternion.slerpQuaternions(g.q, g.lay, smooth(0, 1, k));
  }
}

/** On their feet and hit: the jolt of each round, and what it leaves them with. */
export class Wounded {
  /** How badly they are hurt, 0 to 1, and how much of that shows yet. */
  hurt = 0;
  private shown = 0;
  private jolt: { t: number; fwd: number; across: number; head: boolean; big: number } | null = null;
  private saved: { locals: Quaternion[]; root: Vector3 } | null = null;
  private held = false;
  private dip = 0;
  private belly: number;
  /** `sd`: the side it is on. */
  constructor(type: BodyType | null, private s: 1 | -1) {
    this.belly = bellyOf(type);
  }
  get busy() { return this.jolt !== null || this.hurt > 0 || this.shown > 0.01; }
  /** A round went in. `push`: the way it was travelling, in the city. `heading`: the way they face. */
  hit(push: { x: number; z: number }, heading: number, head: boolean, big = 1) {
    const d = Math.hypot(push.x, push.z) || 1, x = push.x / d, z = push.z / d, sin = Math.sin(heading), cos = Math.cos(heading);
    this.jolt = { t: 0, fwd: x * sin + z * cos, across: x * cos - z * sin, head, big };
  }

  /** Over the live motion, under anything to do with a gun. `swing`: 1 for the right foot in the air, 2 for the left. */
  apply(rig: Rig, pose: Pose, dt: number, time: number, speed: number, swing: number) {
    this.shown += (this.hurt - this.shown) * Math.min(1, dt * 5);
    const j = this.jolt;
    if (j && (j.t += dt) > 0.6) this.jolt = null;
    if (!this.busy) return;
    const w = smooth(0, 0.45, this.shown), b = rig.b, s = this.s;
    if (this.saved) { this.saved.root.copy(rig.root); rig.list.forEach((x, i) => this.saved!.locals[i]!.copy(x.local)); }
    else this.saved = { locals: rig.list.map((x) => x.local.clone()), root: rig.root.clone() };
    this.held = true;
    const f = V(0, 0, 1).applyQuaternion(b["root"]!.q); f.y = 0; f.normalize();
    const left = V(f.z, 0, -f.x), face = rot(0, Math.atan2(f.x, f.z));
    const feet = ([[1, ".L"], [-1, ".R"]] as const).map(([side, sd]) => ({ side, sd, p: b["foot" + sd]!.p.clone(), q: b["foot" + sd]!.q.clone() }));
    const add = (name: string, q: Quaternion) => b[name]!.local.multiply(q);
    // All the weight on the bad leg for as short a time as they can manage: the body drops over it, then hurries off.
    const bad = s > 0 ? 2 : 1, onBad = speed > 0.15 && !(swing & bad) && (swing & (3 - bad)) ? 1 : 0;
    this.dip += (onBad - this.dip) * Math.min(1, dt * 13);
    const deep = this.shown, still = 1 - Math.min(1, speed), sway = Math.sin(time * 1.9) * still;
    rig.root.y -= (0.022 + 0.035 * deep + 0.055 * this.dip) * w;
    rig.root.addScaledVector(left, s * (0.045 * this.dip - 0.03 * still + 0.01 * sway) * w);
    add("pelvis", rot(0.04 * w, 0, s * (0.05 - 0.13 * this.dip) * w));
    add("lumbar", rot((0.1 + 0.1 * deep + 0.07 * this.dip) * w, 0, -s * 0.07 * w)); add("spine", rot((0.12 + 0.12 * deep + 0.015 * sway) * w, s * 0.08 * w, -s * 0.08 * w));
    add("chest", rot(0.06 * w, 0, -s * 0.05 * w)); add("neck", rot(-0.12 * w, 0, s * 0.05 * w)); add("head", rot((-0.1 + 0.09 * this.dip) * w, 0.06 * sway * w, s * 0.05 * w));
    if (j) {
      // In over two frames or three, out slowly.
      const k = smooth(0, 0.07, j.t) * (1 - smooth(0.1, 0.6, j.t)) * j.big;
      add("lumbar", rot(0.1 * j.fwd * k, 0, -0.1 * j.across * k)); add("spine", rot(0.22 * j.fwd * k, -0.3 * s * k, -0.16 * j.across * k));
      add("chest", rot(0.2 * j.fwd * k, -0.25 * s * k, -0.12 * j.across * k));
      add("neck", rot((j.head ? 0.45 * j.fwd : -0.2 * j.fwd) * k, 0, (j.head ? -0.25 : 0.1) * j.across * k)); add("head", rot((j.head ? 0.5 * j.fwd : -0.2 * j.fwd) * k, 0.2 * s * k * Number(j.head), 0));
      add("clavicle.L", rot(0, 0, 0.14 * k)); add("clavicle.R", rot(0, 0, -0.14 * k));
      rig.root.addScaledVector(f, 0.07 * j.fwd * k).addScaledVector(left, 0.07 * j.across * k); rig.root.y -= 0.045 * k;
    }
    rig.fk();
    for (const { side: o, sd, p, q } of feet) {
      const knee = f.clone().addScaledVector(left, o * 0.22);
      rig.solve("thigh" + sd, "shin" + sd, "foot" + sd, p, knee, face.clone().multiply(rot(0, o * 0.15, 0)), 2.5, 0);
      rig.world("foot" + sd, q);
    }
    rig.fk();
    if (w > 0.01) {
      // The hand on that side presses on it, low on the ribs.
      const sd = s > 0 ? ".L" : ".R", chest = b["spine"]!, out = V(s, 0, 0).applyQuaternion(chest.q), ahead = V(0, 0, 1).applyQuaternion(chest.q), up = V(0, 1, 0).applyQuaternion(chest.q);
      const goal = chest.p.clone().addScaledVector(out, 0.15 + this.belly * 0.3).addScaledVector(ahead, 0.178 + this.belly).addScaledVector(up, -0.045);
      const along = out.clone().multiplyScalar(-0.85).addScaledVector(ahead, 0.25).addScaledVector(up, -0.3).normalize();
      pose.arm(rig, s, goal, press(s, along, ahead.clone().addScaledVector(out, 0.35).normalize()), out.clone().multiplyScalar(0.9).addScaledVector(ahead, -0.75).addScaledVector(up, -0.2), face.clone().multiply(rot(0, 0, (-s * Math.PI) / 6)), w);
      fingers(rig, s, { curl: 0.24, grip: 0, radius: GRIP.radius, time });
      // And the other one hangs off a dropped shoulder.
      add("clavicle" + (sd === ".L" ? ".R" : ".L"), rot(0, 0, s * 0.1 * w));
      rig.fk();
    }
  }
  restore(rig: Rig) {
    if (!this.held || !this.saved) return;
    this.saved.locals.forEach((q, i) => rig.list[i]!.local.copy(q));
    rig.root.copy(this.saved.root);
    rig.fk();
    this.held = false;
  }
}

/** A hand laid flat: fingers along `along`, its back to `out`. */
function press(s: number, along: Vector3, out: Vector3) {
  const y = along.clone().negate(), z = V().crossVectors(out, y).normalize().multiplyScalar(s), x = V().crossVectors(y, z);
  return Q().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)).multiply(rot(0, 0, (-s * Math.PI) / 6));
}
/** How much further out this body's stomach is than the athletic one's, in metres. */
export const bellyOf = (type: BodyType | null) => (type ? Math.max(0, shaper(type)([0, 1.1, 0.1], [["lumbar", 0.8], ["spine", 0.2]], "tee")[2] - 0.1) : 0);

/** The way somebody goes down. `push`: the way the round was travelling. */
export function fallFor(died: boolean, head: boolean, push: { x: number; z: number }, heading: number): Fall {
  if (!died) return "curl";
  if (head) return "crumple";
  return push.x * Math.sin(heading) + push.z * Math.cos(heading) > 0.2 ? "front" : "back";
}
