// What people on the street do with their bodies besides walking: sit on a bench, eat, carry shopping and look over a
// stall. Laid over the live motion like relaxedStand.ts, and undone before its next tick. Everything is in the rig's
// own size; AstraAvatar draws the rig smaller or bigger for the body type.
import * as THREE from "three";
import type { Quaternion, Vector3 } from "three";
import { fingers } from "../../astra/grip.js";
import type { Pose } from "../../astra/pose.js";
import { FistPose } from "./fistPose";
import { gesture, propMesh, propOf, type Doing } from "./streetGesture";
import { Q, V, clamp, palm, rot, smooth, type Rig } from "../../astra/rig.js";

export interface StreetAct {
  /** In a seat this high above the ground, in metres; null on their feet. */
  seat?: number | null;
  hold?: "food" | "drink" | "bag" | null;
  browse?: boolean;
  /** How high their feet rest while they sit: the step below. */
  foot?: number;
  /** What else they are doing (streetGesture.ts). */
  does?: Doing | null;
  /** Same person, same way of sitting and same bag. */
  look?: number;
}

const SIDES = [[1, ".L"], [-1, ".R"]] as const;
const UP = V(0, 1, 0);
/** Pelvis over the rig's root bone, and over what they sit on. */
const PELVIS = 0.937, CUSHION = 0.115;

const cloth = (color: string, roughness = 0.75) => new THREE.MeshStandardMaterial({ color, roughness });
let shop: { bags: THREE.Mesh[]; food: THREE.Group; drink: THREE.Group } | null = null;
/** Shared by everybody: two bags and something in a wrapper. Built the first time somebody holds one. */
function props() {
  if (shop) return shop;
  // Hangs from its origin: two handles in the fist, the bag under it, fuller at the bottom.
  const bag = (color: string, w: number, h: number, d: number, rough: number) => {
    const g = new THREE.SphereGeometry(1, 14, 10), p = g.attributes.position;
    const square = (n: number, by: number) => Math.sign(n) * Math.abs(n) ** by;
    for (let i = 0; i < p.count; i++) {
      // A ball pressed square, gathered at the top and creased a little.
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], t = clamp(0.5 - 0.5 * square(y, 0.45));
      const round = Math.hypot(x, z) || 1, fill = Math.min(1, round * 1.7), crease = 1 + 0.05 * Math.sin(Math.atan2(z, x) * 5 + t * 6);
      p.setXYZ(i, square(x / round, 0.45) * fill * crease * w * (0.36 + 0.13 * smooth(0, 0.7, t)), -t * h - 0.11, square(z / round, 0.6) * fill * crease * d * (0.16 + 0.34 * smooth(0, 0.6, t)));
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, cloth(color, rough));
    for (const s of [-1, 1]) {
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.007, 4, 10, Math.PI), m.material);
      handle.scale.y = 2; handle.position.set(0, -0.115, s * 0.012);
      m.add(handle);
    }
    return m;
  };
  const food = new THREE.Group();
  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.027, 0.1, 9), cloth("#e9e4d6", 0.6));
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.031, 9, 6), cloth("#b9803f", 0.85));
  wrap.position.y = -0.01; top.position.y = 0.04; top.scale.y = 0.85;
  food.add(wrap, top);
  // A bottle in a paper bag, held round the bag.
  const drink = new THREE.Group();
  const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.031, 0.15, 9), cloth("#a8835a", 0.95));
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.02, 0.07, 9), cloth("#5a3a1c", 0.25));
  neck.position.y = 0.105;
  drink.add(paper, neck);
  return (shop = { bags: [bag("#e4e6e4", 0.27, 0.33, 0.16, 0.45), bag("#a8835a", 0.25, 0.32, 0.15, 0.9), bag("#26282b", 0.28, 0.35, 0.17, 0.4)], food, drink });
}

/** Closes a hand by `w`, so the fingers don't snap to it. */
function grasp(rig: Rig, s: 1 | -1, w: number, how: Parameters<typeof fingers>[2]) {
  const side = s > 0 ? ".L" : ".R", bones = rig.list.filter((b) => /^(thumb|index|middle|ring|little)/.test(b.name) && b.name.endsWith(side));
  const was = bones.map((b) => b.local.clone());
  fingers(rig, s, how);
  bones.forEach((b, i) => { const goal = b.local.clone(); b.local.copy(was[i]).slerp(goal, w); });
}

export class StreetPose {
  /** What they are holding. AstraAvatar puts it beside the body, in the rig's space. */
  readonly prop = new THREE.Group();
  private sit = 0;
  private hands = 0;
  private look = 0;
  private held: "food" | "drink" | "bag" | null = null;
  private sack: THREE.Object3D | null = null;
  private seat = 0;
  /** Whose pose it is, remembered while they get up again. */
  private who = 0;
  private foot = 0;
  /** What they are doing with their hands, how far into it, and how much they are the one talking. */
  private does: Doing | null = null;
  private doing = 0;
  private speaking = 0;
  private toy = new THREE.Group();
  private hit: FistPose | null = null;
  constructor() { this.prop.add(this.toy); }
  private saved: { locals: Quaternion[]; root: Vector3 } | null = null;

  /** 0 on their feet to 1 sitting. */
  get seated() { return smooth(0, 1, this.sit); }

  /** `size`: how big the rig is drawn. `where`: the spot in the city they are on. */
  apply(rig: Rig, pose: Pose, dt: number, t: number, act: StreetAct | null, speed: number, size: number, where: { x: number; z: number } = { x: 0, z: 0 }) {
    const step = (v: number, on: boolean, up: number, down = up) => clamp(v + (on ? dt / up : -dt / down));
    const who = (this.who = act?.look ?? this.who);
    if (act?.seat) { this.seat = act.seat; this.foot = act.foot ?? 0; }
    this.sit = step(this.sit, Boolean(act?.seat), 0.95, 0.8);
    this.look = step(this.look, Boolean(act?.browse), 0.6);
    // Empty the hands of one thing before the other is in them.
    const want = act?.hold ?? null;
    if (this.held !== want && this.hands <= 0) this.take(want, who);
    this.hands = step(this.hands, want !== null && this.held === want, 0.6, 0.35);
    const next = act?.does ?? null, same = next !== null && this.does?.kind === next.kind;
    if (same) this.does = next;
    else if (this.doing <= 0) {
      this.does = next;
      const thing = next && propOf(next, who);
      this.toy.clear();
      if (thing) this.toy.add(propMesh(thing));
    }
    const quick = next?.kind === "backoff" || next?.kind === "ball" || next?.kind === "fists" || next?.kind === "deal" ? 0.22 : next?.kind === "duck" ? 0.35 : 0.55;
    this.doing = step(this.doing, this.does !== null && (same || this.does === next), quick, 0.4);
    this.speaking = step(this.speaking, Boolean(this.does?.speaks), 0.5);
    this.toy.visible = this.doing > 0.4;
    if (this.sack) this.sack.visible = this.held !== null && this.hands > 0.35;
    if (this.sit <= 0 && this.hands <= 0 && this.look <= 0 && this.doing <= 0) return;
    this.saved = { locals: rig.list.map((b) => b.local.clone()), root: rig.root.clone() };
    const f = V(0, 0, 1).applyQuaternion(rig.b["root"]!.q); f.y = 0; f.normalize();
    const left = V(f.z, 0, -f.x), face = rot(0, Math.atan2(f.x, f.z), 0);
    if (this.sit > 0) this.sitDown(rig, pose, t + (who % 97), who, face, size);
    if (this.look > 0) this.browse(rig, pose, t + (who % 89), f, left, face);
    if (this.does?.kind !== "fists" || this.doing <= 0) this.hit?.rest();
    else (this.hit ??= new FistPose()).apply(rig, pose, dt, t + (who % 83), who, this.does.fist ?? { move: "guard", at: 0, side: 1 }, smooth(0, 1, this.doing), { x: where.x / size, z: where.z / size }, size);
    if (this.doing > 0 && this.does && this.does.kind !== "fists") gesture({ rig, pose, prop: this.toy, t: t + (who % 83), who, w: smooth(0, 1, this.doing), size, f, left, face, seated: this.sit > 0.5 }, this.does, smooth(0, 1, this.speaking));
    if (this.hands > 0 && (this.held === "food" || this.held === "drink")) this.eat(rig, pose, t + (who % 61), f, left, face);
    if (this.hands > 0 && this.held === "bag") this.carry(rig, pose, t, f, left, face, speed);
  }

  private take(what: "food" | "drink" | "bag" | null, look: number) {
    this.sack?.removeFromParent();
    this.sack = null;
    this.held = what;
    if (!what) return;
    const { bags, food, drink } = props();
    this.sack = (what === "food" ? food : what === "drink" ? drink : bags[look % bags.length]).clone();
    this.prop.add(this.sack);
    // Shadows cost a draw each, and nobody misses a sandwich's.
    if (what === "bag") this.sack.castShadow = true;
  }

  private sitDown(rig: Rig, pose: Pose, t: number, look: number, face: Quaternion, size: number) {
    const b = rig.b, w = smooth(0, 1, this.sit), before = rig.list.map((x) => x.local.clone()), root = rig.root.clone();
    const ground = root.y, at = (x: number, y: number, z: number) => V(x, 0, z).applyQuaternion(face).add(root).setY(ground + y);
    // Back against the bench, or forward with the elbows on the knees.
    const forward = look % 3 === 0 ? 1 : 0, breath = 0.012 * Math.sin(t * 1.3);
    // The body tips forward on the way down and up, as anybody's does.
    const tip = Math.sin(Math.PI * this.sit) * 0.5;
    const add = (name: string, q: Quaternion) => b[name]!.local.multiply(q);
    add("lumbar", rot(-0.1 + 0.42 * forward + tip * 0.6)); add("spine", rot(0.06 + 0.26 * forward + breath + tip * 0.4));
    add("chest", rot(0.05 + 0.08 * forward)); add("neck", rot(-0.02 - 0.26 * forward, 0.12 * Math.sin(t * 0.23)));
    add("head", rot(0.03 - 0.12 * forward + 0.05 * Math.sin(t * 0.31), 0.3 * Math.sin(t * 0.23) * Math.cos(t * 0.11)));
    const lean = b["root"]!.local.clone();
    // Hips onto the seat. The drawn person is moved back over it by crowd.ts at the same pace.
    const hip = this.seat / size + CUSHION;
    rig.root.y = ground + (hip - PELVIS) * w;
    rig.list.forEach((x, i) => { const goal = x.local.clone(); x.local.copy(before[i]).slerp(goal, w); });
    b["root"]!.local.copy(lean);
    rig.fk();
    const wide = 0.13 + 0.05 * forward + 0.02 * (look % 2);
    for (const [s, sd] of SIDES) {
      const was = b["foot" + sd]!, stood = was.p.clone(), out = s === 1 ? 0.03 : -0.02;
      // The feet stay about where they stood while the hips go back over the seat.
      const step = this.foot / size, goal = at(s * wide, 0.088 + step, 0.41 + out).lerp(stood.setY(Math.max(0.088 + ground + step * w, root.y + 0.088)), 1 - w);
      rig.solve("thigh" + sd, "shin" + sd, "foot" + sd, goal, V(s * 0.16, 0.35, 1).applyQuaternion(face), face.clone().multiply(rot(0, s * 0.12, 0)), 2.5, 0);
      rig.world("foot" + sd, face.clone().multiply(rot(0, s * 0.14, 0)));
      rig.local("toe" + sd, Q());
    }
    rig.fk();
    for (const [s, sd] of SIDES) {
      const knee = b["shin" + sd]!.p.clone(), top = b["thigh" + sd]!.p.clone();
      const goal = forward
        ? knee.clone().lerp(b["shin" + (s > 0 ? ".R" : ".L")]!.p, 0.42).add(V(0, 0.05, 0.1).applyQuaternion(face))
        : top.lerp(knee, 0.62).addScaledVector(UP, 0.1);
      const along = V(-s * (forward ? 0.5 : 0.22), forward ? -0.55 : -0.16, 1).normalize().applyQuaternion(face);
      const back = V(s * (forward ? 0.8 : 0.15), 1, 0.1).normalize().applyQuaternion(face);
      pose.arm(rig, s, goal, palm(s, along, back), V(s * 0.75, -0.6, -0.45).applyQuaternion(face), face.clone().multiply(rot(-1)).multiply(rot(0, 0, -s * Math.PI / 6)), w);
      grasp(rig, s, w, { curl: 0.32, grip: 0, radius: 0.02, time: t });
    }
    rig.fk();
  }

  private browse(rig: Rig, pose: Pose, t: number, f: Vector3, left: Vector3, face: Quaternion) {
    const w = smooth(0, 1, this.look), b = rig.b, sweep = Math.sin(t * 0.55) + 0.4 * Math.sin(t * 1.3);
    const add = (name: string, q: Quaternion) => b[name]!.local.multiply(q);
    add("lumbar", rot(0.09 * w)); add("chest", rot(0.06 * w, 0.09 * sweep * w));
    add("neck", rot(0.16 * w, 0.14 * sweep * w)); add("head", rot(0.16 * w, 0.18 * sweep * w));
    rig.fk();
    // Now and then a hand goes out to something on the table.
    const reach = smooth(0.35, 0.85, Math.sin(t * 0.7)) * w;
    if (reach <= 0 || this.hands > 0) return;
    const goal = b["upperArm.R"]!.p.clone().addScaledVector(f, 0.4).addScaledVector(UP, -0.3).addScaledVector(left, 0.05 + 0.1 * sweep);
    const along = f.clone().addScaledVector(UP, -0.35).normalize();
    pose.arm(rig, -1, goal, palm(-1, along, UP.clone()), left.clone().multiplyScalar(-0.5).addScaledVector(UP, -1), face.clone().multiply(rot(-1.1)).multiply(rot(0, 0, Math.PI / 6)), reach);
    grasp(rig, -1, reach, { curl: 0.25, grip: 0, radius: 0.02, time: t });
    rig.fk();
  }

  private eat(rig: Rig, pose: Pose, t: number, f: Vector3, left: Vector3, face: Quaternion) {
    const b = rig.b, w = smooth(0, 1, this.hands), beat = (t % 6.2) / 6.2;
    // Up, a bite, down again, then a while of chewing.
    const bite = smooth(0.04, 0.17, beat) * (1 - smooth(0.27, 0.4, beat)), chew = beat > 0.27 && beat < 0.85 ? Math.sin(t * 9) : 0;
    b["neck"]!.local.multiply(rot(0.1 * bite * w)); b["head"]!.local.multiply(rot((0.08 * bite + 0.012 * chew) * w));
    rig.fk();
    const up = V(0, 1, 0).applyQuaternion(b["head"]!.q), ahead = V(0, 0, 1).applyQuaternion(b["head"]!.q);
    const mouth = b["head"]!.p.clone().addScaledVector(up, 0.035).addScaledVector(ahead, 0.115);
    const chest = b["upperArm.R"]!.p.clone().addScaledVector(left, 0.12).addScaledVector(UP, -0.17).addScaledVector(f, 0.3);
    // The fist wraps the wrapper with the thumb up: the hand points across the body, its back away from them.
    const along = left.clone().addScaledVector(f, 0.25).addScaledVector(UP, 0.35).normalize(), out = f.clone().addScaledVector(left, -0.35).normalize();
    const inHand = along.clone().multiplyScalar(0.082).addScaledVector(out, -0.036);
    const tip = V(0, 1, 0).addScaledVector(f, -0.45 * bite).normalize();
    const goal = chest.lerp(mouth.addScaledVector(tip, -0.062), bite).sub(inHand);
    pose.arm(rig, -1, goal, palm(-1, along, out), left.clone().multiplyScalar(-0.55).addScaledVector(UP, -1).addScaledVector(f, -0.1), face.clone().multiply(rot(-1.2)).multiply(rot(0, 0, Math.PI / 6)), w);
    grasp(rig, -1, w, { curl: 0.62, grip: 1, radius: 0.03, time: t, opposition: 0.7 });
    rig.fk();
    const hand = b["hand.R"]!;
    const turn = hand.q.clone().multiply(palm(-1, along, out).invert());
    this.sack!.position.copy(hand.p).add(inHand.applyQuaternion(turn));
    this.sack!.quaternion.copy(turn.multiply(new THREE.Quaternion().setFromUnitVectors(UP, tip)));
  }

  private carry(rig: Rig, pose: Pose, t: number, f: Vector3, left: Vector3, face: Quaternion, speed: number) {
    const b = rig.b, w = smooth(0, 1, this.hands), sd = ".R", out = left.clone().negate();
    const shoulder = b["upperArm" + sd]!.p, was = b["hand" + sd]!.p.clone().sub(shoulder);
    const reach = b["forearm" + sd]!.length + b["twist" + sd]!.length + b["hand" + sd]!.length;
    // The arm hangs under the weight and swings a third as far as an empty one.
    const swing = was.dot(f) * 0.33;
    const goal = shoulder.clone().addScaledVector(out, 0.1).addScaledVector(f, 0.03 + swing).addScaledVector(UP, -reach * 0.965);
    const along = UP.clone().negate().addScaledVector(f, 0.05).normalize();
    pose.arm(rig, -1, goal, palm(-1, along, out), out.clone().multiplyScalar(0.4).addScaledVector(f, -1), face, w);
    grasp(rig, -1, w, { curl: 1, grip: 0, radius: 0.02, time: t, opposition: 0.6 });
    rig.fk();
    const hand = b["hand" + sd]!;
    this.sack!.position.copy(hand.p).addScaledVector(UP, -0.085).addScaledVector(out, 0.012);
    const sway = 0.05 * Math.min(1, speed) * Math.sin(t * 5.1);
    this.sack!.quaternion.copy(face).multiply(rot(-swing * 0.5 + sway, Math.PI / 2, 0));
  }

  restore(rig: Rig) {
    if (!this.saved) return;
    this.saved.locals.forEach((q, i) => rig.list[i].local.copy(q));
    rig.root.copy(this.saved.root);
    rig.fk();
    this.saved = null;
  }
}
