// A character on Astra's body (BHLab Motion Lab III): the 68-joint skeleton, live motion, dual-quaternion
// skinning and corrective shapes, exactly as in the BHLab fitting room (hero/studio.js). This is the new
// standard body: the MC and the characters rebuilt on it (Quanny first) use this instead of the canonical
// skeleton and its clip library. Same public surface as Avatar, so the walk, combat and living-city hosts
// drive either one.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Motion, type AstraEnvironment } from "../../astra/motion.js";
import { names, V } from "../../astra/rig.js";
import { adapt } from "../../astra/deform.js";
import { Pose, type Stance } from "../../astra/pose.js";
import type { PlayerView } from "./controller";
import type { CombatPose } from "./avatar";
import type { Outfit } from "./wardrobe";

export interface AstraSpec {
  /** GLB on Astra's skeleton (BHLab tools/mc-likeness output). */
  model: string;
}

const ASTRA_DIR = "assets/models/characters/astra";
/** The MC: likeness head with scanned curls on Astra's body (BHLab hero/MC-scan.glb). */
export const astraMC = (): AstraSpec => ({ model: `${ASTRA_DIR}/mc.glb` });
/** Characters rebuilt on Astra's body. The living city draws these ids with AstraAvatar. */
export const ASTRA_CAST: Record<string, AstraSpec> = {
  quanny: { model: `${ASTRA_DIR}/quanny.glb` },
};

/** The city is flat where people walk: one level floor with no edge. */
const street = (): AstraEnvironment => ({ id: 0, spawn: V(0, 0, 0), heading: 0, radius: 1e9, blocks: [], height: () => 0 });
const STEP = 1 / 60;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Muzzle tip in the gun's own frame (pose.js builds the gun with its barrel along -Z). */
const MUZZLE = new THREE.Vector3(0, 0.062, -0.14);

export class AstraAvatar {
  readonly root = new THREE.Group();
  ready: Promise<void>;
  loaded = false;
  private m = new Motion(0, street());
  private pose = new Pose();
  private palette = new THREE.DataTexture(new Float32Array(names.length * 8), 2 * names.length, 1, THREE.RGBAFormat, THREE.FloatType);
  private model: THREE.Object3D | null = null;
  private surfaces: THREE.Mesh[] = [];
  private debt = 0;
  private time = 0;
  private motionName = "idle";
  private drawn = false;
  private combatPose: CombatPose = "none";
  private hand: "one" | "two" = "one";
  private reloadT = 0;
  /** Named moments for hosts and tests (draws, holsters, the run-out); a held one lasts until released. */
  private shot: { name: string; t: number; hold: boolean } | null = null;
  private lastSpeed = 0;
  private hostDrawn = false;
  // hair follow-through, as in the fitting room
  private follow = new THREE.Vector2();
  private velocity = new THREE.Vector2();
  private previous = V();

  constructor(private spec: AstraSpec, loader: GLTFLoader, url: (p: string) => string) {
    this.root.name = "player-avatar";
    this.ready = this.load(loader, url);
  }

  private async load(loader: GLTFLoader, url: (p: string) => string) {
    const model = (await loader.loadAsync(url(this.spec.model))).scene;
    const skins: THREE.SkinnedMesh[] = [];
    model.traverse((n) => { if ((n as THREE.SkinnedMesh).isSkinnedMesh) skins.push(n as THREE.SkinnedMesh); });
    this.surfaces = skins.map((skin) => {
      const mesh = adapt(skin, this.m.rig, this.palette, this.follow);
      mesh.name = skin.name;
      skin.parent!.add(mesh);
      skin.removeFromParent();
      return mesh;
    });
    model.add(this.pose.gun);
    this.root.add(model);
    this.model = model;
    this.loaded = true;
  }

  /** Clothes are part of each character's build on this body for now; gameplay's outfit is not applied. */
  get outfit(): Partial<Outfit> { return {}; }
  dress(_outfit: Outfit): Promise<void> { return Promise.resolve(); }

  /** Draw ("drawOneHand", "drawTwoHand") and holster requests; other actions have no Astra version yet. */
  perform(name: string, hold = false, _opts: { fromEnd?: number } = {}) {
    if (name === "drawOneHand" || name === "drawTwoHand") {
      this.drawn = true;
      this.hand = name === "drawTwoHand" ? "two" : "one";
      if (hold) this.combatPose = "aim";
    } else if (name === "holster" || name === "holsterTwoHand") {
      this.drawn = false;
    } else return false;
    this.shot = { name: `act:${name}`, t: 0, hold };
    return true;
  }
  /** Let a held draw go: the gun stays out (carried low) until a holster puts it away. */
  release() {
    if (!this.shot?.hold) return;
    this.shot = null;
    this.combatPose = this.drawn ? "carry" : "none";
  }
  setArmed(on: boolean) { this.drawn = on; }
  setPropShown(on: boolean) { this.drawn = on; }
  /** Host reconciliation (combat's drawn flag). Standing, the change shows as a draw or a holster. */
  setWeaponDrawn(drawn: boolean) {
    if (drawn === this.hostDrawn) return;
    this.hostDrawn = drawn;
    this.drawn = drawn;
    if (this.lastSpeed < 0.4) this.shot = { name: drawn ? "act:drawOneHand" : "act:holster", t: 0, hold: false };
  }
  setCombatPose(pose: CombatPose) { this.combatPose = pose; }
  /** No recoil layer on this body yet: the shot's flash and sound carry it. */
  triggerRecoil() {}
  /** The gun comes down to the low carry while reloading. */
  triggerReload() { this.reloadT = 0.65; }

  muzzleWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    const gun = this.pose.gun;
    if (this.loaded && gun.visible) {
      gun.updateWorldMatrix(true, false);
      return out.copy(MUZZLE).applyMatrix4(gun.matrixWorld);
    }
    const h = this.m.yaw;
    return out.set(this.root.position.x + Math.sin(h) * 0.45, 1.32, this.root.position.z + Math.cos(h) * 0.45);
  }

  private stance(): Stance {
    if (!this.drawn) return "off";
    if (this.reloadT > 0) return "low";
    return this.combatPose === "aim" ? this.hand : "low";
  }

  /** Swing of the hair from the head's motion (hero/studio.js secondary()). */
  private secondary() {
    const b = this.m.rig.b["head"]!;
    const tie = V(0, 0.095, -0.114).applyQuaternion(b.q).add(b.p).sub(this.m.pos);
    if (this.time < 0.025) { this.previous.copy(tie); this.follow.set(0, 0); this.velocity.set(0, 0); }
    const drift = this.previous.clone().sub(tie).multiplyScalar(1 / STEP).applyQuaternion(b.q.clone().invert());
    this.previous.copy(tie);
    const desired = new THREE.Vector2(drift.x * 0.38, -drift.z * 0.24 + drift.y * 0.12).clampLength(0, 0.19);
    this.velocity.addScaledVector(desired.sub(this.follow), 2).multiplyScalar(0.82);
    this.follow.addScaledVector(this.velocity, STEP);
  }

  update(dt: number, p: PlayerView) {
    this.root.position.set(p.x, 0, p.z);
    if (!this.model) { this.motionName = p.motion; return; }
    // The run-out: Astra's own deceleration from a run, named like the clip it replaces.
    if (this.motionName !== p.motion && p.motion !== "run" && this.lastSpeed > 2 && p.speed < this.lastSpeed) this.shot ??= { name: "stop", t: 0, hold: false };
    this.motionName = p.motion;
    this.lastSpeed = p.speed;
    // Standing with the aim asked for: the draw's end pose is held as the aim (as on the old MC).
    if (!this.shot && this.drawn && this.combatPose === "aim" && p.speed < 0.4) this.shot = { name: "act:drawOneHand", t: 0, hold: false };
    const sh = this.shot;
    if (sh) {
      sh.t += dt;
      const aimHeld = sh.name === "act:drawOneHand" && this.drawn && this.combatPose === "aim";
      if ((!sh.hold && !aimHeld && sh.t > 0.6) || (sh.name.startsWith("act:") && p.speed > 0.4)) this.shot = null;
    }
    this.reloadT = Math.max(0, this.reloadT - dt);
    this.pose.set(this.stance());
    const m = this.m;
    const moving = p.speed > 0.05;
    // World direction and speed from the controller; standing still, turn in place to its heading.
    const input = moving
      ? { move: V(Math.sin(p.heading), 0, Math.cos(p.heading)), speed: p.speed }
      : { move: V(), speed: 0.01, heading: p.heading, strafe: Math.abs(wrap(p.heading - m.yaw)) > 0.35 };
    this.debt += Math.min(dt, 0.1);
    if (this.debt >= STEP) this.pose.restore(m.rig);
    while (this.debt >= STEP) {
      this.time += STEP;
      this.debt -= STEP;
      m.tick(STEP, input);
      this.secondary();
    }
    if (!this.pose.saved) this.pose.apply(m.rig, dt, this.time, !moving);
    (this.palette.image as unknown as { data: Float32Array }).data = m.rig.skin();
    this.palette.needsUpdate = true;
    for (const mesh of this.surfaces) (mesh.userData.weights as { value: Float32Array }).value.set(m.rig.morph);
    // Motion keeps its own world position; draw it where the controller says the character is.
    this.model.position.copy(m.pos).negate();
  }

  /** Where the balls of the feet are in the city (left, right): for the foot-slip checks. */
  feetWorld() {
    return ["toe.L", "toe.R"].map((n) => {
      const q = this.m.rig.b[n]!.p.clone().sub(this.m.pos);
      return { x: q.x + this.root.position.x, y: q.y, z: q.z + this.root.position.z };
    });
  }

  get state() { return this.motionName; }
  get oneShot() { return this.shot?.name ?? null; }
  get oneShotTime() { return this.shot?.t ?? null; }
  get actionDone() { return !!this.shot && this.shot.t >= 0.6; }
  get armed() { return this.drawn; }
}
