// What people staying put on the street do with their arms, heads and backs: talk with their hands, look at a phone,
// smoke, lean on a wall, warm up, sweep, play ball, film a fight or back away from one. Laid over the live motion by
// StreetPose, which also sits them down and puts the pose back before the next tick. Everything is in the rig's size.
import * as THREE from "three";
import type { Quaternion, Vector3 } from "three";
import type { FistMove, StreetActKind } from "../../sim/streetTypes";
import { fingers } from "../../astra/grip.js";
import type { Pose } from "../../astra/pose.js";
import { V, clamp, palm, rot, smooth, type Rig } from "../../astra/rig.js";

/** What the hands do while nothing is going on. */
export type Ease = "folded" | "pockets" | "belt" | "clasped" | "neck" | "wrist" | "tug";

export interface Doing {
  /** From the simulation, or one of the ways of standing around (standing.ts). */
  kind: StreetActKind | Ease;
  speaks?: boolean;
  /** In a game: the ball is theirs, and seconds into a shot, a throw or a kick. */
  has?: boolean;
  shot?: number;
  /** The ball from where they stand, in metres: to their left, up, and ahead. */
  ball?: { left: number; up: number; ahead: number };
  /** In a fistfight: the move, 0 to 1 through it (0.5 is where it lands), and which hand. */
  fist?: { move: FistMove; at: number; side: 1 | -1 };
  /** Something changing hands: 0 to 1 through it, and what is in this hand right now. */
  deal?: { at: number; shows: "goods" | "cash" | null };
}

const SIDES = [[1, ".L"], [-1, ".R"]] as const;
const UP = V(0, 1, 0);
const mat = (color: string, roughness = 0.7, glow = "#000000") => new THREE.MeshStandardMaterial({ color, roughness, emissive: glow });
type PropName = "phone" | "smoke" | "broom" | "deal";
let kit: Record<PropName, THREE.Group> | null = null;
/** Shared by everybody. Each stands on its origin where the hand holds it, its top towards +Y and its front +Z. */
function props() {
  if (kit) return kit;
  const phone = new THREE.Group(), smoke = new THREE.Group(), broom = new THREE.Group(), deal = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.148, 0.009), mat("#17181b", 0.35));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.136), mat("#0c1118", 0.3, "#7f93ad"));
  screen.position.z = 0.0052;
  phone.add(body, screen);
  const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.07, 6), mat("#efe9dc", 0.9));
  const ember = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 6, 5), mat("#3a1408", 0.9, "#ff5a1c"));
  paper.position.y = 0.035; ember.position.y = 0.071;
  smoke.add(paper, ember);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 1.32, 7), mat("#a9834f", 0.7));
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.15, 0.27, 4, 1), mat("#b99a55", 0.95));
  stick.position.y = -0.36; head.position.y = -1.1; head.scale.z = 0.35; head.rotation.y = Math.PI / 4;
  stick.castShadow = head.castShadow = true;
  broom.add(stick, head);
  // Both sides of a sale; deal() shows whichever this hand has. The bag is drawn a little big, to be seen from the camera.
  const goods = new THREE.Group(), bag = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.03), mat("#f39ac4", 0.25, "#5a1c3c")), seal = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.018, 0.012), mat("#ffffff", 0.4));
  seal.position.y = 0.058; goods.name = "goods"; goods.add(bag, seal);
  const cash = new THREE.Group(), bills = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.15, 0.01), mat("#6f9a6a", 0.85)), band = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.026, 0.012), mat("#e6e2cf", 0.8));
  cash.name = "cash"; cash.add(bills, band);
  deal.add(goods, cash);
  return (kit = { phone, smoke, broom, deal });
}
const PROP: Partial<Record<Doing["kind"], PropName>> = { phone: "phone", smoke: "smoke", sweep: "broom", deal: "deal" };
/** What they are holding for this, if anything. Some of those watching a fight film it. */
export const propOf = (d: Doing, who: number): PropName | null => (d.kind === "watch" && who % 3 === 0 ? "phone" : PROP[d.kind] ?? null);
export const propMesh = (name: PropName) => props()[name].clone();

export interface Body {
  rig: Rig; pose: Pose; prop: THREE.Object3D; t: number; who: number; w: number; size: number;
  f: Vector3; left: Vector3; face: Quaternion; seated: boolean;
}

/** One hand somewhere: from its shoulder, `out` to its own side, `up` and `ahead`, in arm's lengths of about 0.57 m. */
function hand(b: Body, s: 1 | -1, at: readonly [out: number, up: number, ahead: number], along: readonly [number, number, number], back: readonly [number, number, number], w: number, curl = 0.3, grip = 0, wide = 0.5) {
  if (w <= 0) return;
  const { rig, pose, f, left, face } = b, side = left.clone().multiplyScalar(s);
  const mix = ([o, u, a]: readonly [number, number, number]) => V().addScaledVector(side, o).addScaledVector(UP, u).addScaledVector(f, a);
  const goal = rig.b["upperArm" + (s > 0 ? ".L" : ".R")]!.p.clone().add(mix(at));
  const raised = clamp(0.5 + at[1] / 0.6, 0, 1);
  pose.arm(rig, s, goal, palm(s, mix(along).normalize(), mix(back).normalize()), side.clone().multiplyScalar(wide).addScaledVector(UP, -1).addScaledVector(f, -0.35),
    face.clone().multiply(rot(-0.5 - 0.7 * raised)).multiply(rot(0, 0, (-s * Math.PI) / 6)), w);
  const end = s > 0 ? ".L" : ".R", bones = rig.list.filter((x) => /^(thumb|index|middle|ring|little)/.test(x.name) && x.name.endsWith(end));
  const was = bones.map((x) => x.local.clone());
  fingers(rig, s, { curl, grip, radius: 0.02, time: b.t, opposition: grip || curl > 0.5 ? 0.6 : 0 });
  bones.forEach((x, i) => { const goalQ = x.local.clone(); x.local.copy(was[i]).slerp(goalQ, w); });
}
const turn = (b: Body, name: string, q: Quaternion) => b.rig.b[name]!.local.multiply(q);
/** Puts the prop in a hand: its middle a little out from the wrist, standing along `up` with its front to `front`. */
function hold(b: Body, s: 1 | -1, out: number, off: number, up: Vector3, front: Vector3) {
  const h = b.rig.b["hand" + (s > 0 ? ".L" : ".R")]!, x = new THREE.Vector3().crossVectors(up, front).normalize(), z = new THREE.Vector3().crossVectors(x, up).normalize();
  const grip = b.rig.b["middle1" + (s > 0 ? ".L" : ".R")] ?? b.rig.b["index1" + (s > 0 ? ".L" : ".R")];
  b.prop.position.copy(h.p);
  if (grip) b.prop.position.lerp(grip.p, out);
  b.prop.position.addScaledVector(front, off);
  b.prop.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up.clone().normalize(), z));
}

function crossed(b: Body, w: number) {
  hand(b, 1, [-0.24, -0.27, 0.27], [-1, 0.12, -0.12], [0, 0.25, 1], w, 0.35, 0, 1);
  hand(b, -1, [-0.22, -0.31, 0.21], [-1, 0.3, -0.05], [0, 0.2, 1], w, 0.5, 0, 1);
}
/** Both hands in the front of a hoodie, or thumbs in the pockets. */
function pocketed(b: Body, w: number) {
  const deep = b.who % 2 ? 0 : 0.04;
  for (const [s] of SIDES) hand(b, s, [-0.045 - deep, -0.46 - deep * 0.6, 0.19 - deep], [-0.75, -0.6, 0.1], [0.25, 0.1, 1], w, 0.45, 0, 1.1);
}
/** How somebody stands when nothing asks for their hands. */
function atEase(b: Body, w: number) {
  if (b.seated) return;
  const how = b.who % 5;
  if (how < 2) crossed(b, w);
  else if (how < 4) pocketed(b, w);
}

/** Standing around: a look up and down the street, and something for the hands. */
function ease(b: Body, kind: Ease) {
  const { t, w, who } = b, look = Math.sin(t * 0.33) * Math.cos(t * 0.13 + who);
  turn(b, "neck", rot(0, 0.14 * look * w)); turn(b, "head", rot(0, 0.24 * look * w));
  b.rig.fk();
  const sway = 0.006 * Math.sin(t * 1.3);
  switch (kind) {
    case "folded": crossed(b, w); break;
    case "pockets": pocketed(b, w); break;
    case "belt":
      // Thumbs hooked over the front of the duty belt.
      for (const [s] of SIDES) hand(b, s, [-0.03, -0.39 + sway, 0.19], [-0.8, -0.35, 0.3], [0.3, 0.35, 1], w, 0.55, 0, 1.3);
      break;
    case "clasped":
      hand(b, 1, [-0.17, -0.47 + sway, 0.2], [-0.75, -0.6, 0.1], [0.1, 0.1, 1], w, 0.4);
      hand(b, -1, [-0.18, -0.45 + sway, 0.245], [-0.85, -0.45, 0.05], [0.1, 0.2, 1], w, 0.5);
      break;
    case "neck": {
      // A hand up to the back of the neck, and a roll of the head under it.
      turn(b, "head", rot(0.1 * w, 0, 0.08 * Math.sin(t * 2.4) * w)); b.rig.fk();
      hand(b, -1, [-0.13, 0.13 + 0.012 * Math.sin(t * 4.8), 0.02], [-0.75, 0.35, -0.55], [0.5, 0.5, 0.7], w, 0.35, 0, 1.3);
      break;
    }
    case "wrist":
      turn(b, "neck", rot(0.14 * w)); turn(b, "head", rot(0.2 * w, 0.12 * w)); b.rig.fk();
      hand(b, 1, [-0.1, -0.2, 0.3], [-0.95, 0.15, 0.15], [0.05, 0.75, -0.6], w, 0.5);
      break;
    case "tug":
      // Straightens the front of the shirt.
      turn(b, "neck", rot(0.12 * w)); turn(b, "head", rot(0.14 * w)); b.rig.fk();
      for (const [s] of SIDES) hand(b, s, [-0.08, -0.38 + 0.03 * Math.sin(t * 5), 0.25], [-0.6, -0.45, 0.2], [0.3, 0.2, 1], w, 0.7);
      break;
  }
}

function talk(b: Body, d: Doing, speaking: number) {
  const { t, who, w } = b, u = t * (1 + 0.13 * (who % 4));
  // Their eyes go round the others; a listener nods.
  const nod = 0.05 * Math.max(0, Math.sin(u * 2.1)) * Math.max(0, Math.sin(u * 0.37 + who));
  turn(b, "neck", rot(0.02, 0.16 * Math.sin(u * 0.47) * w)); turn(b, "head", rot((nod + 0.04 * speaking * Math.sin(u * 3.1)) * w, 0.22 * Math.sin(u * 0.47 + 0.3) * w, 0.05 * speaking * Math.sin(u * 1.3) * w));
  turn(b, "chest", rot(0.02 * speaking * w, 0.07 * speaking * Math.sin(u * 0.9) * w));
  b.rig.fk();
  atEase(b, w * (1 - speaking));
  if (speaking <= 0) return;
  const one = who % 3 === 0 ? 1 : who % 3 === 1 ? -1 : 0;
  for (const [s] of SIDES) {
    // Open hands that beat time, rise on a point and drop again.
    const k = u * 2.6 + (s > 0 ? 0 : 0.9), beat = Math.sin(k) * 0.6 + Math.sin(k * 0.53 + 1) * 0.5, lift = smooth(-0.2, 0.9, Math.sin(u * 0.8 + s * 0.4));
    const mine = one && one !== s ? 0.25 : 1;
    hand(b, s, [0.05 + 0.05 * beat, -0.36 + 0.13 * lift * mine + 0.045 * beat, 0.27 + 0.05 * lift + 0.03 * Math.sin(k * 1.4)], [0.06 - 0.35 * (1 - lift), 0.3 * lift - 0.12, 1], [0.55, -0.85 * lift + 0.1, 0.1], w * speaking * (0.45 + 0.55 * mine), 0.22 + 0.1 * beat);
  }
}

function phone(b: Body, up = false) {
  const { t, w, f, who } = b;
  if (up) {
    // Held out sideways in both hands, filming.
    const drift = 0.012 * Math.sin(t * 0.9);
    hand(b, -1, [-0.1, -0.02 + drift, 0.4], [-0.55, 0.75, 0.2], [0.2, 0.1, 1], w, 0.5, 0.3);
    hand(b, 1, [-0.1, -0.02 + drift, 0.4], [-0.55, 0.75, 0.2], [0.2, 0.1, 1], w, 0.5, 0.3);
    b.rig.fk();
    const r = b.rig.b["hand.R"]!.p, l = b.rig.b["hand.L"]!.p;
    b.prop.position.copy(r).lerp(l, 0.5).addScaledVector(UP, 0.075).addScaledVector(f, 0.035);
    b.prop.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(UP.clone(), b.left.clone(), f.clone().negate()));
    return;
  }
  const scroll = 0.5 + 0.5 * Math.sin(t * 1.7), glance = smooth(0.82, 0.97, Math.sin(t * 0.33 + who));
  turn(b, "neck", rot(0.2 * w * (1 - glance), 0.1 * glance * w)); turn(b, "head", rot((0.24 * (1 - glance) + 0.015 * scroll) * w, (-0.07 + 0.35 * glance) * w));
  b.rig.fk();
  hand(b, -1, [-0.1, -0.24, 0.27], [-0.5, 0.75, 0.55], [0.12, -0.6, 0.85], w, 0.45, 0.35);
  if (who % 2) hand(b, 1, [-0.12, -0.27, 0.25], [-0.6, 0.5, 0.45], [0.1, -0.3, 0.95], w, 0.35 + 0.15 * scroll);
  else if (!b.seated) hand(b, 1, [-0.045, -0.46, 0.19], [-0.75, -0.6, 0.1], [0.25, 0.1, 1], w, 0.45, 0, 1.1);
  b.rig.fk();
  const rise = V().addScaledVector(UP, 0.8).addScaledVector(f, 0.6).normalize();
  hold(b, -1, 1.05, -0.012, rise, V().addScaledVector(UP, 0.6).addScaledVector(f, -0.8).normalize());
}

/** 0 to 1: how far the hand is up at the mouth. */
export const drag = (t: number) => { const k = (t % 7.4) / 7.4; return smooth(0.05, 0.17, k) * (1 - smooth(0.32, 0.45, k)); };
function smoking(b: Body) {
  const { t, w, f, left } = b, k = drag(t), away = smooth(0.45, 0.6, (t % 7.4) / 7.4) * (1 - smooth(0.8, 1, (t % 7.4) / 7.4));
  turn(b, "neck", rot(-0.05 * k * w, 0.2 * away * w)); turn(b, "head", rot((-0.05 * k - 0.1 * away) * w, 0.22 * away * w));
  b.rig.fk();
  const head = b.rig.b["head"]!, mouth = head.p.clone().addScaledVector(V(0, 0, 1).applyQuaternion(head.q), 0.11).addScaledVector(V(0, 1, 0).applyQuaternion(head.q), 0.03).sub(b.rig.b["upperArm.R"]!.p);
  const m = [-mouth.dot(left) + 0.045, mouth.dot(UP) - 0.075, mouth.dot(f) + 0.075] as const, low = [0.07, -0.42, 0.22] as const;
  hand(b, -1, [low[0] + (m[0] - low[0]) * k, low[1] + (m[1] - low[1]) * k, low[2] + (m[2] - low[2]) * k], [-0.35 * k, 0.9 * k - 0.25 * (1 - k), 0.9 - 0.75 * k], [0.8 - 0.3 * k, 0.1, 0.3 + 0.7 * k], w, 0.38);
  if (!b.seated) hand(b, 1, [-0.045, -0.46, 0.19], [-0.75, -0.6, 0.1], [0.25, 0.1, 1], w, 0.45, 0, 1.1);
  b.rig.fk();
  hold(b, -1, 1.35, 0.0, V().addScaledVector(f, 0.8 + 0.2 * k).addScaledVector(UP, 0.35 - 0.3 * k).addScaledVector(left, 0.2 * (1 - k)).normalize(), UP);
}

/** Shoulders on the wall behind, feet out from it, one of them maybe up against it. */
function lean(b: Body) {
  const { rig, w, who, face, t, f } = b, up = who % 3 !== 0;
  const feet = SIDES.map(([, sd]) => ({ p: rig.b["foot" + sd]!.p.clone(), q: rig.b["foot" + sd]!.q.clone() }));
  rig.root.addScaledVector(f, -0.05 * w); rig.root.y -= 0.035 * w;
  turn(b, "root", rot(-0.09 * w)); turn(b, "lumbar", rot(0.05 * w)); turn(b, "neck", rot(0.06 * w, 0.18 * Math.sin(t * 0.21) * w)); turn(b, "head", rot(0.04 * w, 0.25 * Math.sin(t * 0.21 + 0.4) * w));
  rig.fk();
  SIDES.forEach(([s, sd], i) => {
    const raised = up && (who % 2 ? 1 : -1) === s, goal = feet[i].p.clone();
    if (raised) goal.addScaledVector(f, -0.1 * w).addScaledVector(UP, 0.3 * w); else goal.addScaledVector(f, 0.13 * w);
    rig.solve("thigh" + sd, "shin" + sd, "foot" + sd, goal, V(s * 0.15, 0.1, 1).applyQuaternion(face), face.clone().multiply(rot(0, s * 0.12, 0)), 2.5, 0);
    rig.world("foot" + sd, raised ? feet[i].q.clone().multiply(rot(0.75 * w)) : feet[i].q);
  });
  rig.fk();
  if (who % 5 < 3) crossed(b, w); else pocketed(b, w);
}

function sweep(b: Body) {
  const { t, w, f, left } = b, k = Math.sin(t * 2.3);
  turn(b, "lumbar", rot(0.12 * w, 0.1 * k * w)); turn(b, "chest", rot(0.1 * w, 0.14 * k * w)); turn(b, "neck", rot(0.15 * w, -0.12 * k * w)); turn(b, "head", rot(0.15 * w));
  b.rig.fk();
  hand(b, 1, [-0.08 + 0.06 * k, -0.2, 0.32], [-0.9, 0.1, 0.3], [0.2, 0.1, 1], w, 0.95, 0.8);
  hand(b, -1, [-0.03 - 0.1 * k, -0.47, 0.3], [-0.9, -0.1, 0.3], [0.2, 0.1, 1], w, 0.95, 0.8);
  b.rig.fk();
  const a = b.rig.b["hand.L"]!.p.clone().addScaledVector(f, 0.05), c = b.rig.b["hand.R"]!.p.clone().addScaledVector(f, 0.05);
  const up = a.clone().sub(c).normalize().addScaledVector(left, -0.18 * k).normalize();
  b.prop.position.copy(a);
  const x = new THREE.Vector3().crossVectors(up, f).normalize(), z = new THREE.Vector3().crossVectors(x, up).normalize();
  b.prop.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, z));
}

function dice(b: Body) {
  const { t, w, who } = b, k = ((t + (who % 7) * 2.3) % 9) / 9, shake = smooth(0, 0.05, k) * (1 - smooth(0.24, 0.31, k)), cast = smooth(0.3, 0.36, k) * (1 - smooth(0.42, 0.56, k));
  turn(b, "neck", rot(0.16 * w, 0.1 * Math.sin(t * 0.7) * w)); turn(b, "head", rot((0.12 + 0.05 * cast) * w));
  b.rig.fk();
  const wob = shake * 0.035 * Math.sin(t * 19);
  hand(b, -1, [0.03 - 0.06 * cast, -0.33 - 0.05 * cast + wob + 0.12 * shake, 0.3 + 0.17 * cast], [-0.2, 0.2 - 0.5 * cast, 1], [0.6, 0.6, 0.1], w, 0.9 - 0.75 * cast);
  hand(b, 1, [-0.02, -0.38, 0.3], [-0.5, -0.4, 0.7], [0.5, 0.8, 0.2], w, 0.35);
}

function ball(b: Body, d: Doing) {
  const { w, size, t } = b;
  if (d.shot !== undefined) {
    // Up from the chest, over the head and off the fingers.
    const k = smooth(0, 0.42, d.shot), down = smooth(0.62, 0.95, d.shot), flick = smooth(0.44, 0.56, d.shot);
    const up = (-0.24 + 0.72 * k) * (1 - down) - 0.3 * down, ahead = 0.24 + 0.1 * flick;
    hand(b, -1, [-0.09 * (1 - down), up, ahead], [-0.2, 0.9 - 0.75 * flick, 0.25 + 0.8 * flick], [0.1, 0.1 + 0.8 * flick, -0.9 + 0.7 * flick], w, 0.2);
    hand(b, 1, [-0.06, up - 0.05 - 0.1 * flick, ahead - 0.02], [-0.35, 0.95, 0.1], [0.9, 0, 0.2], w, 0.2);
    return;
  }
  if (d.has && d.ball) {
    // The hand goes with the ball while it is up, and waits for it on top.
    const s = -1, sh = b.rig.b["upperArm.R"]!.p, floor = b.rig.root.y - 0.937, top = Math.max(d.ball.up / size + 0.13, 0.78) + floor;
    turn(b, "chest", rot(0.1 * w)); turn(b, "neck", rot(-0.06 * w)); b.rig.fk();
    const lat = sh.clone().sub(b.rig.root).dot(b.left);
    hand(b, s, [-(d.ball.left / size - lat), top - sh.y, d.ball.ahead / size - 0.09], [-0.05, -0.15, 1], [0, 1, 0.12], w, 0.18);
    hand(b, 1, [0.1, -0.33, 0.24], [-0.3, 0.1, 1], [0.7, 0.6, 0], w, 0.3);
    return;
  }
  const bob = 0.02 * Math.sin(t * 2.2);
  for (const [s] of SIDES) hand(b, s, [0.13, -0.36 + bob, 0.25], [-0.15, 0.1, 1], [0.8, -0.2, 0], w * 0.85, 0.25);
}

function kick(b: Body, d: Doing) {
  const { rig, face, f, w } = b;
  if (d.shot === undefined) return;
  // Back, then through.
  const k = smooth(0, 0.14, d.shot) * -0.28 + smooth(0.12, 0.3, d.shot) * 0.72 - smooth(0.34, 0.68, d.shot) * 0.44;
  const foot = rig.b["foot.R"]!, goal = foot.p.clone().addScaledVector(f, k * w).addScaledVector(UP, Math.abs(k) * 0.34 * w), q = foot.q.clone();
  turn(b, "chest", rot(0.05 * w, 0.25 * k * w));
  rig.fk();
  rig.solve("thigh.R", "shin.R", "foot.R", goal, V(-0.1, 0.1, 1).applyQuaternion(face), face, 2.5, 0);
  rig.world("foot.R", q.multiply(rot(0.35 * Math.max(0, k) * w)));
  rig.fk();
}

/** Hands up, and what comes off them. */
function fists(b: Body, d: Doing) {
  const { t, w } = b, { move, at, side } = d.fist ?? { move: "guard" as const, at: 0, side: 1 as const };
  const bob = Math.sin(t * 5.2);
  if (move === "done") {
    // Had enough: bent over, one hand on a knee and the other one out to say so.
    turn(b, "lumbar", rot(0.55 * w)); turn(b, "chest", rot((0.22 + 0.04 * Math.sin(t * 6)) * w)); turn(b, "neck", rot(-0.25 * w)); b.rig.fk();
    hand(b, 1, [-0.02, -0.52, 0.12], [-0.1, -0.9, 0.4], [0.5, 0.2, 0.8], w, 0.35);
    hand(b, -1, [0.05, 0.02, 0.44], [0, 0.95, 0.3], [0, 0.2, -1], w, 0.1);
    return;
  }
  // Wound back, out, and home again.
  const out = smooth(0.34, 0.5, at) * (1 - smooth(0.56, 0.95, at)), cock = smooth(0, 0.3, at) * (1 - smooth(0.34, 0.48, at));
  const swing = move === "swing" ? out : 0, back = move === "swing" ? cock : 0, push = move === "shove" ? out : 0;
  const slip = move === "slip" ? Math.sin(Math.PI * Math.min(1, at)) : 0, hit = move === "hit" ? 1 - smooth(0.15, 1, at) : 0;
  turn(b, "lumbar", rot((0.1 + 0.16 * slip + 0.1 * push - 0.16 * hit) * w, 0, 0.34 * slip * w));
  turn(b, "chest", rot((0.1 + 0.08 * swing + 0.14 * push - 0.2 * hit) * w, side * (0.42 * back - 0.62 * swing) * w, 0.2 * slip * w));
  turn(b, "neck", rot((0.1 - 0.4 * hit) * w, (-side * (0.25 * back - 0.4 * swing) + 0.35 * hit * side) * w));
  b.rig.fk();
  for (const [s] of SIDES) {
    const mine = s === side, reach = mine ? swing : 0, load = mine ? back : 0;
    hand(b, s, [-0.1 + 0.12 * load - 0.09 * reach - 0.04 * hit, 0.05 + 0.012 * bob * s - 0.1 * load + 0.06 * reach + 0.05 * hit - 0.06 * push, 0.27 - 0.17 * load + 0.29 * reach + 0.27 * push],
      [-0.25 * (1 - reach), 0.75 * (1 - reach) * (1 - push) + 0.9 * push, 0.5 + 0.5 * reach], push > 0.3 ? [0, 0.1, -1] : [0.7, 0.35 + 0.5 * reach, 0.5 * (1 - reach)], w, push > 0.3 ? 0.15 : 1);
  }
}

/** One hand out of the pocket, across to the other person, and back. */
function deal(b: Body, d: Doing) {
  const { w, f } = b, { at, shows } = d.deal ?? { at: 0, shows: null };
  const out = smooth(0.08, 0.34, at) * (1 - smooth(0.66, 0.95, at));
  // A look at it going over, and up again.
  turn(b, "chest", rot(0.06 * out * w, 0.14 * out * w)); turn(b, "neck", rot(0.14 * out * w)); turn(b, "head", rot(0.12 * out * w));
  b.rig.fk();
  hand(b, -1, [0.02 - 0.1 * out, -0.46 + 0.2 * out, 0.14 + 0.36 * out], [-0.15 * out, -0.7 * (1 - out) + 0.1, 0.2 + 0.8 * out], [0.6 - 0.3 * out, -0.5 * out, 0.3 * (1 - out)], w, 0.5, 0.35);
  hand(b, 1, [-0.045, -0.46, 0.19], [-0.75, -0.6, 0.1], [0.25, 0.1, 1], w, 0.45, 0, 1.1);
  b.rig.fk();
  for (const side of b.prop.children[0]?.children ?? []) side.visible = side.name === shows && out > 0.2;
  hold(b, -1, 1.5, 0.01, V().addScaledVector(UP, 0.9).addScaledVector(f, 0.45).normalize(), V().addScaledVector(f, -0.9).addScaledVector(UP, 0.45).normalize());
}

/** Lays what they are doing over the body, by `b.w`. `speaking` 0 to 1. */
export function gesture(b: Body, d: Doing, speaking: number) {
  const { t, w, who } = b;
  switch (d.kind) {
    case "talk": case "listen": case "sit": talk(b, d, speaking); break;
    case "phone": phone(b); break;
    case "smoke": smoking(b); break;
    case "lean": lean(b); break;
    case "sweep": sweep(b); break;
    case "dice": dice(b); break;
    case "ball": ball(b, d); break;
    case "kick": kick(b, d); break;
    case "warm":
      turn(b, "lumbar", rot(0.05 * w)); turn(b, "neck", rot(0.13 * w, 0.1 * Math.sin(t * 0.3) * w)); b.rig.fk();
      for (const [s] of SIDES) hand(b, s, [-0.03 + 0.03 * Math.sin(t * 0.8 + s), -0.24 + 0.02 * Math.sin(t * 1.1), 0.38], [-0.1, 0.65, 0.75], [0.05, 0.75, -0.65], w, 0.15);
      break;
    case "vigil":
      turn(b, "neck", rot(0.2 * w)); turn(b, "head", rot((0.2 + 0.02 * Math.sin(t * 0.4)) * w)); b.rig.fk();
      hand(b, 1, [-0.15, -0.47, 0.22], [-0.7, -0.7, 0.1], [0.1, 0.1, 1], w, 0.4);
      hand(b, -1, [-0.17, -0.45, 0.26], [-0.8, -0.5, 0.05], [0.1, 0.2, 1], w, 0.5);
      break;
    case "chess": {
      const reach = smooth(0.55, 0.9, Math.sin(t * 0.42 + who)) * w;
      turn(b, "lumbar", rot(0.14 * w)); turn(b, "neck", rot(0.16 * w)); turn(b, "head", rot(0.16 * w, 0.12 * Math.sin(t * 0.36) * w)); b.rig.fk();
      hand(b, 1, [-0.14, -0.14, 0.31], [-0.5, 0.85, 0.1], [0.3, -0.2, 0.9], w * (who % 2), 0.75);
      hand(b, -1, [-0.1, -0.24, 0.34 + 0.12 * reach], [-0.2, -0.45, 0.9], [0.1, 0.9, 0.3], reach, 0.5);
      break;
    }
    case "vend": {
      // Beside their counter, waving somebody over now and then.
      const wave = smooth(0.8, 0.95, Math.sin(t * 0.37 + who)) * w;
      turn(b, "neck", rot(0.03 * w, 0.25 * Math.sin(t * 0.29) * w)); turn(b, "head", rot(0.02 * w, 0.25 * Math.sin(t * 0.29 + 0.3) * w)); b.rig.fk();
      atEase(b, w - wave);
      hand(b, -1, [0.12, 0.02, 0.32], [0.05 + 0.3 * Math.sin(t * 7), 1, 0.15], [0.1, 0.1, -1], wave, 0.2);
      hand(b, 1, [-0.045, -0.46, 0.19], [-0.75, -0.6, 0.1], [0.25, 0.1, 1], wave, 0.45, 0, 1.1);
      break;
    }
    case "watch":
      if (who % 3 === 0) { phone(b, true); break; }
      turn(b, "head", rot(0, 0.05 * Math.sin(t * 1.3) * w)); b.rig.fk();
      if (who % 3 === 1) crossed(b, w);
      else {
        // One hand to the mouth.
        hand(b, -1, [-0.17, 0.09, 0.21], [-0.65, 0.75, -0.1], [0.3, 0.1, 0.95], w, 0.35);
        hand(b, 1, [-0.24, -0.27, 0.25], [-1, 0.12, -0.05], [0, 0.25, 1], w, 0.4, 0, 1);
      }
      break;
    case "backoff":
      turn(b, "chest", rot(-0.05 * w)); b.rig.fk();
      for (const [s] of SIDES) hand(b, s, [0.03, -0.12 + 0.015 * Math.sin(t * 5 + s), 0.33], [0.1, 1, 0.12], [0, 0.1, -1], w, 0.12);
      break;
    case "folded": case "pockets": case "belt": case "clasped": case "neck": case "wrist": case "tug": ease(b, d.kind); break;
    case "fists": fists(b, d); break;
    case "deal": deal(b, d); break;
    case "duck":
      turn(b, "lumbar", rot(0.25 * w)); turn(b, "neck", rot(0.3 * w)); b.rig.fk();
      for (const [s] of SIDES) hand(b, s, [-0.08, 0.2, 0.2], [-0.5, 0.75, -0.25], [0.4, 0.9, 0.1], w, 0.35);
      break;
  }
  b.rig.fk();
}
