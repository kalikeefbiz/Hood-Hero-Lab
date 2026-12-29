// The player's moves on Astra's rig, laid over her live motion the way pose.js lays weapon stances:
// applied after the motion's tick and undone before the next one, so her gait and smoothing never see
// it and src/astra stays an unchanged copy of BHLab. Walking and running are all hers (BHLab
// docs/VESPER-MOTION.md): nothing here touches them.
//
//   act     - a jump, vault or climb from moves.ts, solved onto the rig hand by hand and foot by foot
//   crouch  - folds the live squat into a low, ready crouch; in cover the near hand rests on it
//   carry   - a box held against the stomach, a flat hand on each side of it, the back a little arched
import type { Quaternion, Vector3 } from "three";
import { V, Q, rot, clamp, smooth, palm, type Rig } from "../../astra/rig.js";
import { fingers } from "../../astra/grip.js";
import type { MovePose } from "./moves";
import type { CarriedBox } from "./controller";

const Y = V(0, 1, 0);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Height of the pelvis over the rig's root bone (motion.js hips()). */
const PELVIS = 0.937;
/** Shoulder to wrist with the elbow just soft. */
const ARM = 0.555;
/** Fastest a free limb turns at each joint, in radians a second. */
const LIMB_SPEED = 19;
/** How far the wrist bends. */
const WRIST = 1.45;
const SIDES = [[1, ".L"], [-1, ".R"]] as const;

/** A move's pose and where its frame sits, in the rig's own space. */
export interface Act { pose: MovePose; origin: Vector3; yaw: number; hips: Vector3; weight: number; depth?: number }
export interface Ground {
  /** Under the hips, on the ground, in the rig's space. */
  at: Vector3;
  yaw: number;
  speed: number;
  time: number;
  /** 0 standing to 1 crouched. */
  crouch: number;
  /** Cover beside the player: the side it is on, how far its face is, its top, and how much to use it. */
  cover: { side: 1 | -1; gap: number; top: number; weight: number } | null;
  /** Hands are free (no gun out). */
  empty: boolean;
  strike?: number;
  radio?: boolean;
  /** A box in both hands, and how much of the way up it is. */
  carry?: { box: CarriedBox; weight: number } | null;
}

// Support points of the MC 03 palm, millimetres from hand.L in
// bind space. The other side mirrors X. Only evaluated during a hold.
// Project the top and edge planes into wrist space once per solve.
const PALM = new Int8Array([
  55, -64, 29, 54, -61, 31, 49, -52, 31, 22, 7, -2, 22, 7, 2, 34, -25, -28,
  57, -68, 1, 57, -68, 19, 52, -58, -29, 18, 15, 8, 54, -64, -20, 51, -57, -31,
  56, -64, -14, 57, -66, 13, 34, -26, 30, 16, 15, 13, 54, -63, 35, 19, 10, -10,
  15, 14, 17, 49, -56, -35, 16, 9, -17, 30, -22, -32, 26, -19, -34, 21, -44, 44,
  -1, 2, 33, 45, -67, 43, 48, -66, 42, 46, -63, 42, 51, -65, 40, 40, -58, 43,
  33, -51, 43, 35, -45, 41, 42, -69, 44, 23, -28, 40, 26, -27, 39, 24, -54, 44,
  38, -71, 44, 26, -24, 38, 2, 3, 33, 4, 5, 32, 8, 8, 29, 12, 8, 26,
  48, -58, 39, 28, -23, 36, 44, -48, 36, 30, -22, 33, 21, -59, 43, 34, -74, 42,
  -27, -1, -1, -26, 0, -9, -24, 1, -16, -3, -42, -25, -1, -41, -31, -4, -35, -31,
  1, -48, -27, -23, -8, 1, 5, -52, -30, 3, -51, -26, -2, -36, -33, 12, -61, -31,
  16, -67, -29, -23, 2, -18, 5, -49, -33, -23, -8, 7, -27, -1, 8, 20, -70, -32,
  21, -73, -28, 25, -79, -19, 4, -45, -35, 11, -57, -34, 28, -82, -6, 28, -83, 2,
  13, -64, 30, 28, -84, 11, 26, -81, 28, 23, -76, 31, 15, -66, 32, 17, -61, -36,
  -2, -31, -34, -25, 0, 15, 25, -76, 35, 18, -67, 36, -23, 1, 20, 29, -77, 38,
  20, -67, 38, 18, -64, 38, 21, -65, 40, 30, -73, 41, 23, -68, -36, 11, -51, -37,
  31, -68, -41, 9, -42, -39, 7, -36, -40, 4, -37, -38, 5, -33, -39, 34, -67, -42,
  3, -39, -37, 1, -35, -36, 1, -39, -35, -1, -30, -35, 0, -26, -36, 2, -25, -37,
  -7, -1, -29, -9, -2, -28, 11, -34, -41, 38, -56, -42, 21, -27, -40, 12, -27, -40,
  37, -62, -43, 41, -61, -42, 20, -23, -39, 5, -24, -38, 23, -26, -39, 1, 5, -30,
  -2, 3, -30, -4, 1, -30, 19, -16, -36, 44, -59, -41, 7, 6, -28, 27, -25, -37,
  20, -15, -35, 9, 7, -26, 46, -58, -40, 28, -23, -35, 48, -57, -38,
]);

function wristHeight(q: Quaternion, s: number, along: Vector3, z: number, width: number) {
  const inv = q.clone().invert();
  const down = V(0, -1, 0).applyQuaternion(inv);
  const axis = along.clone().applyQuaternion(inv);
  let pad = 0;
  for (let i = 0; i < PALM.length; i += 3) {
    const x = s * PALM[i], y = PALM[i+1], a = PALM[i+2];
    const d = z * 1000 + x * axis.x + y * axis.y + a * axis.z;
    // A soft edge avoids discontinuities as a sample crosses a lip.
    const outside = Math.max(0, -d, d - width * 1000);
    pad = Math.max(pad, x * down.x + y * down.y + a * down.z - 2.5 * outside);
  }
  return clamp(pad * 0.001, 0.012, 0.1);
}

/** Fit a freshly sampled world-space obstacle to a scaled skeleton.
 * The ground stays fixed. The working foot and rising pelvis take up the
 * rail's change of height gradually. Free jumps have no external target.
 * sampleMove creates fresh arrays, so authored keys remain identical. */
export function fitCrossing(p: MovePose, top: number, scale: number) {
  const resize = 1 / scale - 1;
  // Work in the body's units. Move the upper body as a whole on the
  // way up, preserving the forearms' paths relative to the shoulders.
  const load = Math.max(p.handL[3], p.handR[3]);
  const lift = top * resize * Math.max(smooth(0.96, 1.38, p.hip[1]), smooth(0.25, 0.97, load));
  const lead = p.handL[3] >= p.handR[3] ? p.handL : p.handR;
  const anchor = (lead[2] - p.hip[2]) * resize * smooth(0.25, 0.97, load);
  // Keep the pose relative to the controller's moving origin. An
  // anchored grip can pull the pelvis a few cm forward or back.
  const dz = anchor + p.hip[2]*resize;
  for (const hand of [p.handL, p.handR]) {
    const grip = smooth(0.65, 0.98, hand[3]);
    hand[1] += lift;
    hand[1] += (top / scale + 0.045 - hand[1]) * grip;
    hand[2] += dz;
  }
  for (const foot of [p.footL, p.footR]) {
    foot[1] += lift * smooth(0.09, 0.71, foot[1]);
    foot[2] += dz;
  }
  p.hip[1] += lift;
  p.hip[2] += dz;
  return p;
}

export class MoveLayer {
  /** Where each limb was last frame, for drag(). */
  private trail = new Map<string, { q: Quaternion; time: number }>();
  private saved: Quaternion[] | null = null;
  private savedRoot = V();

  /** fold: how far this body bends at the waist (1 = the athletic one). A big stomach gets in the way sooner. */
  constructor(private fold = 1) {}

  apply(rig: Rig, g: Ground, act: Act | null) {
    this.saved = rig.list.map((b) => b.local.clone());
    this.savedRoot.copy(rig.root);
    if (g.crouch > 0.01) this.crouch(rig, g);
    if (g.carry && g.carry.weight > 0.01) this.carry(rig, g, g.carry.box, g.carry.weight);
    if (g.radio) {
      const face = rot(0, g.yaw);
      const mic = V(0.12, 0.05, 0.18).applyQuaternion(face).add(rig.b["upperArm.R"].p);
      this.arm(rig, -1, mic, null, face, 1);
      fingers(rig, -1, {curl: 0.76, grip: 0, radius: 0.02, time: g.time});
      rig.fk();
    }
    if (g.strike !== undefined) this.exchange(rig, g, g.strike);
    if (act && act.weight > 0) this.act(rig, g, act);
  }

  /** Alternating jabs and a raised guard on the same rig as the walk. */
  private exchange(rig: Rig, g: Ground, side: number) {
    const phase = g.time * 4.8 + side * Math.PI;
    const jab = Math.max(0, Math.sin(phase)) ** 3;
    const recoil = Math.max(0, -Math.sin(phase)) ** 4;
    const face = rot(0, g.yaw);
    this.bend(rig, "spine", rot(0.12 - recoil * 0.22, 0.38 * jab - 0.14));
    this.bend(rig, "neck", rot(0.12 - recoil * 0.14, -0.2 * jab));
    rig.fk();
    for(const [s, suffix] of SIDES) {
      const reach = s === -1 ? jab : 0;
      const wrist = V(-s * (0.07 + reach * 0.08), 0.07, 0.25 + 0.4 * reach)
        .applyQuaternion(face).add(rig.b["upperArm" + suffix].p);
      this.arm(rig, s, wrist, null, face, 1);
      fingers(rig, s, { curl: 1, grip: 0, radius: 0.02, time: g.time, opposition: 0.7 });
    }
    rig.fk();
  }

  /** Middle of the carried box, in the rig's space. */
  readonly boxAt = V();
  private carry(rig: Rig, g: Ground, box: CarriedBox, w: number) {
    const face = rot(0, g.yaw);
    this.bend(rig, "lumbar", rot(-0.05 * w));
    this.bend(rig, "spine", rot(-0.05 * w));
    this.bend(rig, "neck", rot(0.06 * w));
    rig.fk();
    // Against the stomach; a tall box sits lower so he can see over it.
    const hips = rig.b["pelvis"].p, deep = Math.min(box.d, 0.5);
    this.boxAt.set(0, 0, 0.17 / this.fold ** 0.5 + deep / 2).applyQuaternion(face).add(hips);
    this.boxAt.y = hips.y + 0.1 - Math.max(0, box.h - 0.4) * 0.3;
    for (const [s] of SIDES) {
      const wrist = V(s * (Math.min(box.w, 0.62) / 2 + 0.015), -0.04, -0.07).applyQuaternion(face).add(this.boxAt);
      const out = V(s, 0, 0).applyQuaternion(face), along = V(0, -0.25, 1).applyQuaternion(face);
      this.arm(rig, s, wrist, palm(s, along, out), face, w, 1, 0.25);
      fingers(rig, s, { curl: 0.16, grip: 0, radius: 0.02, time: g.time, flat: 0.7 * w });
    }
    rig.fk();
  }

  restore(rig: Rig) {
    if (!this.saved) return;
    rig.list.forEach((b, i) => b.local.copy(this.saved![i]));
    rig.root.copy(this.savedRoot);
    rig.fk();
    this.saved = null;
  }

  private bend(rig: Rig, bone: string, q: Quaternion) { rig.b[bone].local.multiply(q); }

  private crouch(rig: Rig, g: Ground) {
    const w = g.crouch, cover = g.cover, f = w * this.fold;
    const tuck = cover?.weight ?? 0;
    // Hips stay where the squat put them; the back folds over the knees and the eyes stay up.
    this.bend(rig, "lumbar", rot((0.2 + 0.06 * tuck) * f));
    this.bend(rig, "spine", rot((0.2 + 0.08 * tuck) * f));
    this.bend(rig, "chest", rot(0.1 * f));
    this.bend(rig, "neck", rot(-0.24 * f));
    this.bend(rig, "head", rot(-0.16 * f));
    rig.fk();
    if (!g.empty) return;
    const face = rot(0, g.yaw);
    const put = (x: number, y: number, z: number) => V(x, 0, z).applyQuaternion(face).add(g.at).setY(g.at.y + y);
    for (const [s] of SIDES) {
      const sway = 0.09 * Math.min(1, g.speed) * Math.sin(g.time * 5.2) * s;
      this.arm(rig, s, put(0.27 * s, 0.6, 0.27 + sway + 0.05 * s), null, face, w);
      fingers(rig, s, { curl: 0.4, grip: 0, radius: 0.02, time: g.time, opposition: 0.3 });
      // The near hand on the cover, fingers up when it is taller than the shoulder.
      if (cover && cover.side === s && tuck > 0.01) {
        const across = V(s, 0, 0).applyQuaternion(face), ahead = V(0, 0, 1).applyQuaternion(face);
        const y = Math.min(cover.top - 0.16, 0.86);
        const wrist = put(s * (cover.gap - 0.05), y, 0.36);
        this.arm(rig, s, wrist, palm(s, Y.clone().addScaledVector(ahead, 0.7), across.negate()), face, w * tuck);
        fingers(rig, s, { curl: 0.12, grip: 0, radius: 0.02, time: g.time, flat: tuck });
      }
    }
    rig.fk();
  }

  private act(rig: Rig, g: Ground, { pose: p, origin, yaw, hips, weight, depth: railDepth }: Act) {
    const from = rig.list.map((b) => b.local.clone()), root = rig.root.clone();
    const face = rot(0, yaw);
    const at = (v: readonly number[]) => V(v[0], 0, v[2]).applyQuaternion(face).add(origin).setY(origin.y + v[1]);
    const body = face.clone().multiply(rot(p.turn[0], p.turn[1], p.turn[2]));
    const centre = V(p.hip[0], 0, 0).applyQuaternion(face).add(hips).setY(origin.y + p.hip[1]);
    rig.root.copy(centre).sub(V(0, PELVIS, 0).applyQuaternion(body));
    rig.local("root", body);
    rig.local("pelvis", Q());
    const [bend, twist, side] = [p.back[0] * this.fold, p.back[1], p.back[2]];
    rig.local("lumbar", rot(bend * 0.33, twist * 0.25, side * 0.3));
    rig.local("spine", rot(bend * 0.4, twist * 0.41, side * 0.4));
    rig.local("chest", rot(bend * 0.27, twist * 0.34, side * 0.3));
    rig.local("neck", rot(p.head[0] * 0.4, p.head[1] * 0.45));
    rig.local("head", rot(p.head[0] * 0.6, p.head[1] * 0.55));
    rig.fk();
    // At full contact the authored landmark is the wrist, 45 mm above
    // the top. Seat the pad of the sculpted palm. A hand rolling off a
    // narrow rail needs more wrist height as its fingers tip down.
    const axis = V(0, 0, 1).applyQuaternion(face);
    const seatHeight = (q: Quaternion, s: number, z: number) =>
      wristHeight(q, s, axis, z, railDepth ?? Math.max(0.05, 0.04 + 2 * z));
    const wrists = SIDES.map(([s, sd]) => {
      const hand = s > 0 ? p.handL : p.handR, goal = at(hand);
      const held = smooth(0.46, 0.98, hand[3]);
      if (held > 0) {
        this.arm(rig, s, goal, palm(s, V(0, 0, 1).applyQuaternion(face), Y), body, 1, clamp(hand[3]));
        const height = seatHeight(rig.b["hand" + sd].q, s, hand[2]);
        goal.y += held * (height - 0.045);
      }
      return goal;
    });
    // A planted hand carries the body: if the shoulder would drift out of its reach, the trunk follows it.
    for (let pass = 0; pass < 2; pass++) for (const [s, sd] of SIDES) {
      const hand = s > 0 ? p.handL : p.handR, hold = smooth(0.4, 0.95, hand[3]);
      if (!hold) continue;
      const pull = wrists[s > 0 ? 0 : 1].clone().sub(rig.b["upperArm" + sd].p);
      const length = pull.length(), over = length - clamp(length, 0.198, ARM);
      if (Math.abs(over) < 0.00001) continue;
      rig.root.addScaledVector(pull.normalize(), over * hold);
      rig.fk();
    }
    centre.copy(V(0, PELVIS, 0).applyQuaternion(body)).add(rig.root);
    for (const [s, sd] of SIDES) {
      const foot = s > 0 ? p.footL : p.footR, hand = s > 0 ? p.handL : p.handR;
      const pole = V(0.22 * s, 0.05, 1).applyQuaternion(body);
      const ref = body.clone().multiply(rot(0, 0.12 * s));
      // Ease into the leg's reach limit while the foot is in flight.
      // A hard limit near full extension made a short shin turn nearly
      // fifty degrees in one tick. Keep planted targets exact.
      const target = at(foot), hip = rig.b["thigh" + sd].p;
      const span = rig.b["shin" + sd].length + rig.b["foot" + sd].length;
      const depth = 0.072 * smooth(0.084, 0.113, foot[1]);
      const distance = hip.distanceTo(target);
      if (depth > 0 && distance > span - depth) {
        const reach = span - depth * Math.exp((span - depth - distance) / depth);
        target.lerp(hip, 1 - reach / distance);
      }
      rig.solve("thigh" + sd, "shin" + sd, "foot" + sd, target, pole, ref, 2.5, 0);
      this.drag(rig, ["thigh" + sd, "shin" + sd], g.time, 1 - smooth(0.12, 0.35, foot[1]));
      const ankle = rig.world("foot" + sd, face.clone().multiply(rot(foot[3], 0.1 * s)));
      const strain = ankle.local.angleTo(Q());
      if (strain > 0.95) { ankle.local.rotateTowards(Q(), strain - 0.95); rig.update(ankle); }
      // The local ankle limit has two solutions near half a turn.
      // Transport the previous angle instead of flipping between them.
      this.drag(rig, ["foot" + sd], g.time, 0);
      const sole = Math.min(ankle.p.y - origin.y - 0.084, rig.b["toe" + sd].p.y - origin.y - 0.028);
      if (sole < -0.0001) {
        const seat = ankle.p.clone().addScaledVector(Y, -sole), attitude = ankle.q.clone();
        rig.solve("thigh" + sd, "shin" + sd, "foot" + sd, seat, pole, ref, 2.5, 0);
        rig.world("foot" + sd, attitude);
      }
      // On the ball of the foot the toes stay down.
      const pitch = Math.asin(clamp(-V(0, 0, 1).applyQuaternion(ankle.q).y, -1, 1));
      const breakover = clamp(pitch, 0, 0.9) * (1 - smooth(0.03, 0.13, rig.b["toe" + sd].p.y - origin.y));
      rig.local("toe" + sd, rot(-Math.max(breakover, clamp(foot[3] - 0.35, 0, 0.6) * (1 - smooth(0.2, 0.4, foot[1])))));
      const hold = clamp(hand[3]);
      const flat = palm(s, V(0, 0, 1).applyQuaternion(face), Y);
      this.arm(rig, s, wrists[s > 0 ? 0 : 1], hold > 0 ? flat : null, body, 1, hold);
      this.drag(rig, ["upperArm" + sd, "forearm" + sd], g.time, smooth(0.5, 0.95, hold));
      this.drag(rig, ["twist" + sd, "hand" + sd], g.time, 0.23 * hold);
      // Seat the loaded palm after wrist rotation limits and angular
      // damping. Keep the elbow plane and orientation of the solved hand.
      const pressure = smooth(.64, .98, hold);
      if (pressure > 0) {
        const upper = rig.b["upperArm" + sd], elbow = rig.b["forearm" + sd];
        const end = rig.b["hand" + sd], attitude = end.q.clone();
        const desired = at(hand), rail = desired.y - 0.045;
        const height = seatHeight(attitude, s, axis.dot(end.p.clone().sub(origin)));
        const corrected = end.p.clone();
        corrected.y += pressure * (rail + height - end.p.y);
        const plane = elbow.p.clone().sub(upper.p);
        rig.solve("upperArm" + sd, "forearm" + sd, "twist" + sd,
          corrected, plane, upper.q.clone(), 2.5, 0);
        rig.world("hand" + sd, attitude);
      }
      fingers(rig, s, { curl: 0.45 - 0.15 * hold, grip: 0, radius: 0.02, time: g.time, flat: 0.35 * hold, opposition: 0.3 * (1 - hold) });
    }
    rig.fk();
    if (weight < 1) {
      rig.list.forEach((b, i) => { const goal = b.local.clone(); b.local.copy(from[i]).slerp(goal, weight); });
      rig.root.lerpVectors(root, rig.root.clone(), weight);
      // The root bone sits under the hips, so re-seat them rather than swinging the body round its feet.
      const hip = V(0, PELVIS, 0);
      const was = hip.clone().applyQuaternion(from[0]).add(root);
      rig.root.copy(was.lerp(centre, weight)).sub(hip.applyQuaternion(rig.b["root"].local));
      rig.fk();
    }
  }

  /** A free limb can only turn so fast, so it trails the body a little and an elbow or knee never snaps
   *  round in one frame. `held` 1: planted, and exactly where the move puts it. */
  private drag(rig: Rig, names: string[], time: number, held: number) {
    for (const n of names) {
      const b = rig.b[n], was = this.trail.get(n), dt = was ? time - was.time : 0;
      if (was && dt >= 0 && dt < 0.12) {
        const turn = was.q.angleTo(b.local), most = LIMB_SPEED * dt;
        if (turn > most) b.local.copy(was.q.clone().rotateTowards(b.local, most + (turn - most) * held));
      }
      this.trail.set(n, { q: b.local.clone(), time });
    }
    rig.fk();
  }

  /** One arm to a wrist position. A null `hand` lets the hand hang in line with the forearm. */
  private arm(rig: Rig, s: 1 | -1, wrist: Vector3, hand: Quaternion | null, body: Quaternion, weight: number, hold = 1, out = 0) {
    const sd = s > 0 ? ".L" : ".R", bones = ["upperArm", "forearm", "twist", "hand"].map((n) => rig.b[n + sd]);
    const keep = bones.map((b) => b.local.clone());
    const rest = rot(0, 0, (-s * Math.PI) / 6);
    // Elbows out and back; for a reach overhead the reference turns with the arm so it doesn't twist.
    const reach = clamp((wrist.y - bones[0].p.y + 0.2) / 0.5);
    const pole = V(s * (0.38 + out), -1 + 0.6 * out, -0.7 + 0.5 * reach).applyQuaternion(body);
    const ref = body.clone().multiply(rot(-1.1 - 1.4 * reach)).multiply(rest);
    rig.solve("upperArm" + sd, "forearm" + sd, "twist" + sd, wrist, pole, ref, 2.5, 0);
    const fore = rig.b["forearm" + sd].q;
    rig.local("twist" + sd, Q());
    // A planted palm, split into the forearm's roll and the wrist's bend. Each blends in on its own, and a
    // palm the arm can't hold (the body gone past it) eases off the rail: blending whole rotations or
    // clamping them passes through half a turn, and the wrist flips in one frame.
    let bend = Q();
    if (hand && hold > 0) {
      const axis = V(0.5 * s, -Math.sqrt(0.75), 0);
      const rel = fore.clone().invert().multiply(hand);
      const spin = wrap(2 * Math.atan2(rel.x * axis.x + rel.y * axis.y, rel.w));
      const swing = Q().setFromAxisAngle(axis, spin).invert().multiply(rel), angle = swing.angleTo(Q());
      const can = hold * (1 - smooth(1.9, 2.9, angle)) * (1 - smooth(1.9, 3.1, Math.abs(spin)));
      const roll = spin * can;
      bend = Q().rotateTowards(swing, Math.min(angle, WRIST) * can);
      rig.local("twist" + sd, Q().setFromAxisAngle(axis, 0.72 * roll));
      // The bend was measured after the whole roll, so the wrist takes the rest of the roll first.
      bend.premultiply(Q().setFromAxisAngle(axis, 0.28 * roll));
    }
    rig.local("hand" + sd, bend);
    if (weight < 1) bones.forEach((b, i) => { const g = b.local.clone(); b.local.copy(keep[i]).slerp(g, weight); });
    rig.fk();
  }
}
