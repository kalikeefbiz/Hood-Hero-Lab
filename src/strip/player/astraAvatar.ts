// A character on Astra's body (BHLab Motion Lab III): the 68-joint skeleton, live motion, dual-quaternion
// skinning and corrective shapes, exactly as in the BHLab fitting room (hero/studio.js). This is the new
// standard body: the MC and the characters rebuilt on it (Quanny first) use this instead of the canonical
// skeleton and its clip library. Same public surface as Avatar, so the walk, combat and living-city hosts
// drive either one.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Motion, type AstraEnvironment } from "../../astra/motion.js";
import { names, smooth, V, type Rig } from "../../astra/rig.js";
import { adapt } from "../../astra/deform.js";
import { Pose, STOUT, TRIM, type Stance } from "../../astra/pose.js";
import { BodyRig } from "../../astra/bodies/fit.js";
import { typeOf } from "../../astra/bodies/types.js";
import { RelaxedStand } from "./relaxedStand";
import { numberOf } from "./standing";
import { Eyes } from "./eyes";
import { StreetPose } from "./streetPose";
import { GunDraw } from "./gunDraw";
import { CastModel, type Tints } from "./castModel";
import type { CarriedBox, PlayerView } from "./controller";
import { MoveLayer, fitCrossing, type Act } from "./moveLayer";
import { sampleMove } from "./moves";
import type { CombatPose } from "./avatar";
import type { Outfit } from "./wardrobe";
import { Falling, Wounded, bellyOf, type Down } from "./wounded";

export interface AstraSpec {
  /** The player's GLB on Astra's skeleton (BHLab tools/mc-likeness output), or for `cast` a one-piece person from scripts/bake-cast.mjs. */
  model: string;
  /** Body type or named figure (src/astra/bodies/types.js) when it isn't the athletic one: the motion is refitted to it live. */
  body?: string;
  /** Body, face and clothes baked into one light mesh with distance versions (castModel.ts). Everyone but the player. */
  cast?: boolean;
  /** Uses the action moves by himself: goes over fences in his way in a fight, ducks into cover and to reload (npcMoves.ts). */
  hero?: boolean;
  /** Which of the ways of standing easy is theirs (relaxedStand.ts). From the model's name when left out. */
  stand?: number;
  /** Colours for a passerby's clothes; the file has them pale. */
  tints?: Tints;
}

const DIR = "assets/models/characters";
/** The MC: likeness head with scanned curls on Astra's body (BHLab hero/MC-scan.glb). */
export const astraMC = (): AstraSpec => ({ model: `${DIR}/astra/mc.glb` });
/** Someone baked from BHLab; `body` is the body type or figure they were baked on. */
export const castSpec = (id: string, body = id, more: Partial<AstraSpec> = {}): AstraSpec => ({ model: `${DIR}/cast/${id}.glb`, body, cast: true, ...more });
/**
 * Characters on Astra's body. The living city draws these ids with AstraAvatar. A changed face, body or outfit in
 * BHLab reaches the city by baking that one person again (scripts/bake-cast.mjs); nothing here changes.
 */
export const ASTRA_CAST: Record<string, AstraSpec> = {
  quanny: castSpec("quanny", "male-athletic"),
  mega: castSpec("mega", "male-heavy", { hero: true, stand: 0 }),
  // Mega's girlfriend (Keith approved her look 2026-12-23). No gameplay character yet: living.ts BYSTANDERS.
  sy: castSpec("sy"),
  // The three Angels from The Chains.
  joker: castSpec("joker"),
  dizzy: castSpec("dizzy", "male-athletic"),
  babycanon: castSpec("babycanon", "male-athletic"),
  // The ten Blocc Boys (Keith approved their looks 2026-12-23).
  ...Object.fromEntries(["big-riq", "dooda", "j-money", "bam", "trell", "boogie", "nook", "baby-reek", "tay-savage", "k3"].map((id) => [id, castSpec(id)])),
  // Approved 2026-12-24 too. Loco and Panic are in prison when the game opens, so nobody meets them on the street yet.
  "keisha-reservoir": castSpec("keisha"),
  pablo: castSpec("pablo"),
  loco: castSpec("loco"),
  panic: castSpec("panic"),
  "contact-angels": castSpec("marisol"),
  "contact-blips": castSpec("zaire"),
  "contact-muds": castSpec("imani"),
  // The Southside's neighbors with their own faces (Keith approved their looks 2026-12-24).
  ...Object.fromEntries(["tre-court", "smoke", "nique", "dre-towers"].map((id) => [id, castSpec(id)])),
  // Back Street and four more Angels (Keith approved the batch 2026-12-25). No gameplay characters yet: living.ts BYSTANDERS.
  ...Object.fromEntries(["lil-vell", "peso", "deuce-nine", "marty", "junebug", "scoot", "big-ro", "catfish", "ga-nico", "ga-rafa", "ga-beto", "ga-tomas"].map((id) => [id, castSpec(id)])),
  // Eight men for the Nawf and thirteen neighbors on remixed heads (Keith approved them 2026-12-26). Also BYSTANDERS.
  ...Object.fromEntries(["blips-keel", "blips-dice", "blips-wood", "blips-vern", "muds-rell", "muds-flick", "muds-banks", "muds-sway"].map((id) => [id, castSpec(id)])),
  ...Object.fromEntries(["walt", "cliff", "corey", "vince", "lamont", "nadine", "bianca", "tasha", "tone", "lex", "otis", "rico", "junie"].map((id) => [id, castSpec(id)])),
  // Rebuilt on the newer heads (Keith approved them 2026-12-28, with the police below).
  justice: castSpec("justice"),
  mookie: castSpec("mookie"),
  "lil-deuce": castSpec("lil-deuce"),
  // Stixx City Police. Which officer wears which is in src/systems/PoliceState.ts.
  ...Object.fromEntries(["police-patrol", "police-patrol-2", "police-patrol-3", "police-patrol-4", "police-tactical", "police-tactical-2", "police-narcotics", "police-narcotics-2", "police-detective", "police-detective-2"].map((id) => [id, castSpec(id)])),
  // Neighbors on the heads Gemini made for them, put together here (scripts/bake-cast/crowd/people.mjs).
  "miss-rochelle": castSpec("miss-rochelle", "nadine"),
  "miss-viv": castSpec("miss-viv", "female-heavy"),
  "miss-denise": castSpec("miss-denise", "police-patrol-4"),
  "miss-pat": castSpec("miss-pat", "nadine"),
  "ms-tonya": castSpec("ms-tonya", "bianca"),
  "shay-reservoir": castSpec("shay-reservoir", "tasha"),
  "pops-leonard": castSpec("pops-leonard", "walt"),
  "mr-harris": castSpec("mr-harris", "otis"),
  "unc-ray": castSpec("unc-ray", "vince"),
  "nell-price": castSpec("nell-price", "loco"),
  "hector-auto": castSpec("hector-auto", "male-average"),
  "reggie-auto": castSpec("reggie-auto", "lamont"),
  "ty-ty": castSpec("ty-ty", "lil-vell"),
  "resident-reservoir": castSpec("resident-reservoir", "police-narcotics"),
  // Flacco's Uncle Jaybo, in the week 1 move (story/moving.ts). No gameplay character.
  "flacco-unc": castSpec("flacco-unc", "mrlewis"),
  // Rio Gabriel's mechanic, on cruise night (story/cruise.ts). No gameplay character.
  ramirez: castSpec("ramirez", "male-heavy"),
};

/** The city is flat where people walk: one level floor with no edge. */
const street = (): AstraEnvironment => ({ id: 0, spawn: V(0, 0, 0), heading: 0, radius: 1e9, blocks: [], height: () => 0 });
const STEP = 1 / 60;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** The right back pocket from the thigh joint. */
const POCKET = V(-0.03, -0.03, -0.135);
/** Muzzle tip in the gun's own frame (pose.js builds the gun with its barrel along -Z). */
const MUZZLE = new THREE.Vector3(0, 0.062, -0.14);

export class AstraAvatar {
  readonly root = new THREE.Group();
  ready: Promise<void>;
  loaded = false;
  private m = new Motion(0, street());
  /** The rig that is drawn and posed: the motion's own, or this body type's copy of it. */
  private rig: Rig;
  private fitted: BodyRig | null = null;
  /** Drawn size against the rig's, for body types shorter than Astra's. */
  private size = 1;
  private pose: Pose;
  private cast: CastModel | null = null;
  private placed = false;
  /** Jumps, vaults, climbs, crouch and cover (moveLayer.ts), under the weapon stance. */
  private moves: MoveLayer;
  private relaxed: RelaxedStand | null;
  /** Pulling it from the waist (gunDraw.ts): between the gun being asked for and the stance that holds it. */
  private pull: GunDraw;
  private had = false;
  /** Shot: the jolt and the limp while they are on their feet, and the fall once they aren't (wounded.ts). */
  private wound: Wounded;
  private falling: Falling | null = null;
  /** Built the first time they sit, eat or carry something. */
  private street: StreetPose | null = null;
  private eyes: Eyes | null = null;
  radio = false;
  private crouch = 0;
  private cover: { side: 1 | -1; gap: number; top: number; weight: number } | null = null;
  /** What the character carries in both hands (PlayerView.carrying): put a mesh in here, its middle at the origin. */
  readonly held = new THREE.Group();
  /** How far down they are drawn, for somebody in a seat with a cape over the rest of them. */
  sunk = 0;
  private hat: THREE.Object3D | null = null;
  private lifted: { box: CarriedBox; weight: number } | null = null;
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
  /** Up out of cover to shoot, seconds left. */
  private peek = 0;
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
    const type = spec.body ? typeOf(spec.body) : null;
    this.fitted = type && new BodyRig(type);
    if (type && spec.cast) this.size = type.scale;
    this.rig = this.fitted ?? this.m.rig;
    this.pose = new Pose(type?.stout ? STOUT : TRIM);
    this.relaxed = spec.cast ? new RelaxedStand(spec.stand ?? numberOf(spec.model)) : null;
    this.moves = new MoveLayer(type?.stout ? 0.6 : 1);
    this.pull = new GunDraw(type);
    this.wound = new Wounded(type, numberOf(spec.model) % 2 ? 1 : -1);
    this.type = type;
    this.ready = this.load(loader, url);
  }

  private async load(loader: GLTFLoader, url: (p: string) => string) {
    if (this.spec.cast) {
      const cast = (this.cast = new CastModel(loader, url(this.spec.model), this.palette, this.spec.tints));
      await cast.ready;
      if (this.gone) return;
      cast.group.add(this.pose.gun, this.held);
      cast.group.scale.setScalar(this.size);
      this.root.add(cast.group);
      this.model = cast.group;
      this.loaded = true;
      return;
    }
    const model = (await loader.loadAsync(url(this.spec.model))).scene;
    const skins: THREE.SkinnedMesh[] = [];
    model.traverse((n) => { if ((n as THREE.SkinnedMesh).isSkinnedMesh) skins.push(n as THREE.SkinnedMesh); });
    this.surfaces = skins.map((skin) => {
      const mesh = adapt(skin, this.rig, this.palette, this.follow);
      mesh.name = skin.name;
      skin.parent!.add(mesh);
      skin.removeFromParent();
      return mesh;
    });
    model.add(this.pose.gun, this.held);
    this.root.add(model);
    this.model = model;
    this.loaded = true;
  }

  /** Take a worn piece off or put it back (Mega's chain, stolen and returned). It stays loaded, so neither hitches. */
  setWorn(piece: string, on: boolean) { this.cast?.show(piece, on); }
  /** Put something on their head, or take it off with null. Its own middle sits at the head joint, facing +Z. */
  wear(hat: THREE.Object3D | null) {
    if (hat === this.hat) return;
    this.hat?.removeFromParent();
    this.hat = hat;
    if (hat) this.model?.add(hat);
  }
  /** Something hanging out of the right back pocket, or null for nothing. */
  pocket(cloth: THREE.Object3D | null) {
    if (cloth === this.hanging) return;
    this.hanging?.removeFromParent();
    this.hanging = cloth;
    if (cloth) this.model?.add(cloth);
  }
  private hanging: THREE.Object3D | null = null;
  /** Which version of a baked person to draw (0 close, 1 middle, 2 far), and whether they throw a shadow. */
  setLevel(lod: number, shadow = true) { this.cast?.setLevel(lod, shadow); }
  /** 0 on their feet to 1 sitting on a bench. */
  get seated() { return this.street?.seated ?? 0; }
  get level() { return this.cast?.level ?? 0; }
  /** Unposed since they were last seen: the next pose starts from where they face instead of turning there. */
  place() { this.placed = false; }
  /** Frees this person's part of the graphics memory; the file's own goes when nobody else is drawn from it. */
  dispose() {
    this.gone = true;
    this.root.removeFromParent();
    this.cast?.dispose();
    this.palette.dispose();
    this.pose.gun.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const x of [m.material].flat()) x.dispose();
    });
  }
  private gone = false;
  private type: ReturnType<typeof typeOf> | null = null;

  /** A round went in. `push`: the way it was travelling. */
  takeHit(push: { x: number; z: number }, head: boolean, big = 1) { this.wound.hit(push, this.m.yaw, head, big); }
  /** How badly they are hurt, 0 to 1: they hold it and limp until it is 0 again. */
  setHurt(hurt: number) { this.wound.hurt = hurt; }
  get hurt() { return this.wound.hurt; }
  /** Down where they stand, from whatever they were doing. They stay down until getUp(). */
  goDown(fall: Down, mirror = false) { this.falling ??= new Falling(this.rig, fall, this.m.yaw, mirror, 0, bellyOf(this.type)); }
  getUp() {
    if (!this.falling) return;
    this.falling = null;
    this.laid = false;
    this.wound.hurt = 0;
    this.place();
  }
  /** The way they are really turned this frame. */
  get facing() { return this.m.yaw; }
  get down() { return this.falling?.kind ?? null; }
  /** Down, and lying the way they will stay. */
  get settled() { return Boolean(this.falling?.done); }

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
  /** No recoil layer on this body yet: the shot's flash and sound carry it. From a crouch, he comes up to shoot. */
  triggerRecoil() { this.peek = 1.1; this.pull.hurry(); }
  /** The gun comes down to the low carry while reloading. */
  triggerReload() { this.reloadT = 0.65; }

  muzzleWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    const gun = this.pose.gun;
    const rising = this.peek > 0 && this.crouch > 0.3; // the shot leaves from where he is coming up to
    if (this.loaded && gun.visible && !rising) {
      gun.updateWorldMatrix(true, false);
      return out.copy(MUZZLE).applyMatrix4(gun.matrixWorld);
    }
    const h = this.m.yaw;
    return out.set(this.root.position.x + Math.sin(h) * 0.45, 1.32, this.root.position.z + Math.cos(h) * 0.45);
  }

  private stance(p: PlayerView): Stance {
    if (!this.drawn || p.action || p.carrying) return "off"; // both hands for a climb; it comes back out on landing
    if (this.reloadT > 0 || (p.crouched && !this.peek)) return "low";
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
    this.root.position.set(p.x, -this.sunk, p.z);
    if (!this.model) { this.motionName = p.motion; return; }
    // The run-out: Astra's own deceleration from a run, named like the clip it replaces.
    if (this.motionName !== p.motion && p.motion !== "run" && this.lastSpeed > 2 && p.speed < this.lastSpeed) this.shot ??= { name: "stop", t: 0, hold: false };
    // Knocked down isn't out: they get themselves up.
    if (this.falling?.kind === "floored" && this.falling.still) this.getUp();
    if (this.falling) { this.lie(dt); return; }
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
    // Everybody pulls it the same way. Someone who already has it out when they come into view just has it out.
    const free = !p.action && !p.carrying;
    if (this.drawn && !this.had && this.placed && free) this.pull.start();
    else if (!this.drawn || !free) this.pull.hurry();
    this.had = this.drawn;
    const stance = this.stance(p);
    this.pose.set(this.pull.busy ? "off" : stance);
    const m = this.m;
    if (!this.placed && this.spec.cast) m.yaw = p.heading;
    const fresh = !this.placed;
    this.placed = true;
    const moving = p.speed > 0.05;
    // World direction and speed from the controller; standing still, turn in place to its heading.
    const input = moving
      ? { move: V(Math.sin(p.heading), 0, Math.cos(p.heading)), speed: p.speed / this.size }
      : { move: V(), speed: 0.01, heading: p.heading, strafe: Math.abs(wrap(p.heading - m.yaw)) > 0.35 };
    // Backing off or sidestepping while facing someone.
    if (moving && p.travel !== undefined && Math.abs(wrap(p.travel - p.heading)) > 0.5)
      Object.assign(input, { move: V(Math.sin(p.travel), 0, Math.cos(p.travel)), heading: p.heading, strafe: true });
    this.peek = Math.max(0, this.peek - dt);
    m.low = Boolean(p.crouched) && !this.peek;
    this.debt += Math.min(dt, 0.2); // far people are posed every few frames
    this.pose.restore(this.rig);
    this.pull.restore(this.rig);
    this.wound.restore(this.rig);
    this.eyes?.restore(this.rig);
    this.street?.restore(this.rig);
    this.relaxed?.restore(this.rig);
    this.moves.restore(this.rig);
    while (this.debt >= STEP) {
      this.time += STEP;
      this.debt -= STEP;
      m.tick(STEP, input);
      this.secondary();
    }
    const rig = this.rig;
    this.fitted?.follow(m.rig);
    this.layMoves(dt, p);
    this.relaxed?.apply(rig, this.pose, dt, this.time, !moving && !this.drawn && !p.action && !this.lifted && !this.cover && this.crouch < 0.05 && !this.sunk && !this.wound.busy);
    const does = this.wound.hurt > 0 && !p.street?.seat && p.street?.does?.kind !== "fists" ? null : p.street; // nobody is on their phone with a bullet in them
    if (does && !this.street) { this.street = new StreetPose(); this.model.add(this.street.prop); }
    this.street?.apply(rig, this.pose, fresh ? 1 : dt, this.time, does ?? null, p.speed, this.size, p);
    if (p.eyes && !this.eyes) this.eyes = new Eyes();
    this.eyes?.apply(rig, dt, p, p.eyes ?? null);
    this.wound.apply(rig, this.pose, dt, this.time, p.speed, (m.gait.feet[0].swing ? 1 : 0) | (m.gait.feet[1].swing ? 2 : 0));
    this.pull.apply(rig, this.pose, dt, stance === "one" || stance === "two");
    this.pose.apply(rig, dt, this.time, !moving && this.crouch < 0.3);
    this.pull.place(rig, this.pose.gun, this.drawn);
    this.draw();
  }

  /** The body the fall left them in. Once it is lying still there is nothing more to work out. */
  private lie(dt: number) {
    const f = this.falling!;
    this.motionName = "down";
    if (f.done && f.t > 0 && this.laid) return;
    f.apply(this.rig, Math.min(dt, 0.1));
    this.laid = f.done;
    f.drop(this.pose.gun, this.size);
    this.carryAlong();
    this.held.visible = false;
    this.draw(1 - f.lying);
  }
  private laid = false;

  /** The pose, to the graphics card. `soles`: how much of the shoes' thickness they are standing on. */
  private draw(soles = 1) {
    const { rig, m } = this;
    (this.palette.image as unknown as { data: Float32Array }).data = rig.skin();
    this.palette.needsUpdate = true;
    for (const mesh of this.surfaces) (mesh.userData.weights as { value: Float32Array }).value.set(rig.morph);
    this.cast?.weights.value.set(rig.morph);
    // Motion keeps its own world position; draw it where the controller says the character is.
    this.model!.position.copy(m.pos).multiplyScalar(-this.size);
    if (this.cast) this.model!.position.y += this.cast.raise * this.size * soles;
  }

  private layMoves(dt: number, p: PlayerView) {
    const m = this.m;
    this.crouch += (Number(m.low) - this.crouch) * Math.min(1, dt * 7);
    const near = p.cover?.side ? p.cover : null;
    // Changing sides lets go of the cover first.
    const keep = near && (!this.cover || this.cover.side === near.side || this.cover.weight < 0.02);
    if (keep) this.cover = { side: near.side as 1 | -1, gap: near.gap, top: near.top, weight: this.cover?.weight ?? 0 };
    if (this.cover) {
      this.cover.weight += ((keep ? 1 : 0) - this.cover.weight) * Math.min(1, dt * 8);
      if (!keep && this.cover.weight < 0.01) this.cover = null;
    }
    if (p.carrying) this.lifted = { box: p.carrying, weight: this.lifted?.weight ?? 0 };
    if (this.lifted) {
      this.lifted.weight += (Number(Boolean(p.carrying)) - this.lifted.weight) * Math.min(1, dt * 10);
      if (!p.carrying && this.lifted.weight < 0.02) this.lifted = null;
    }
    const at = m.pos.clone().setY(0);
    let act: Act | null = null;
    if (p.action) {
      const { move, t, over } = p.action;
      const weight = smooth(0, move.blendIn, t) * smooth(move.duration, move.duration - move.blendOut, t);
      const pose = sampleMove(move, t);
      const hips = at.clone();
      if (over) {
        const travel = pose.hip[2] / this.size;
        fitCrossing(pose, over.top, this.size);
        hips.addScaledVector(V(over.nx, 0, over.nz), pose.hip[2] - travel);
      }
      act = {
        pose, weight, hips, depth: over ? over.depth / this.size : undefined,
        // The rig draws the player at m.pos, so city points sit at their offset from the player.
        origin: over ? V(over.x - p.x, 0, over.z - p.z).divideScalar(this.size).add(at) : at,
        yaw: over ? Math.atan2(over.nx, over.nz) : m.yaw,
      };
    }
    this.moves.apply(this.rig, { at, yaw: m.yaw, speed: p.speed, time: this.time, crouch: this.crouch, cover: this.cover, empty: !this.drawn, carry: this.lifted, radio: this.radio }, act);
    this.carryAlong();
    this.held.visible = Boolean(p.carrying);
    if (this.lifted) { this.held.position.copy(this.moves.boxAt); this.held.rotation.y = m.yaw; }
  }
  /** What hangs on them goes where they go. */
  private carryAlong() {
    if (this.hat) {
      if (!this.hat.parent) this.model!.add(this.hat);
      const head = this.rig.b["head"]!;
      this.hat.position.copy(head.p); this.hat.quaternion.copy(head.q);
    }
    if (this.hanging) {
      if (!this.hanging.parent) this.model!.add(this.hanging);
      const leg = this.rig.b["thigh.R"]!;
      this.hanging.quaternion.copy(leg.q);
      this.hanging.position.copy(POCKET).applyQuaternion(leg.q).add(leg.p);
    }
  }

  /** Where the middle of a carried box is, in the city, and which way it faces: for a box that is not in `held`. */
  heldBox(out: THREE.Object3D) {
    this.held.updateWorldMatrix(true, false);
    this.held.matrixWorld.decompose(out.position, out.quaternion, new THREE.Vector3());
    return out;
  }

  /** Where a hand or foot is in the city: for the contact checks. */
  boneWorld(name: string) {
    const q = this.rig.b[name]!.p.clone().sub(this.m.pos).multiplyScalar(this.size);
    return { x: q.x + this.root.position.x, y: q.y, z: q.z + this.root.position.z };
  }

  /** Where the balls of the feet are in the city (left, right): for the foot-slip checks. */
  feetWorld() {
    return ["toe.L", "toe.R"].map((n) => {
      const q = this.rig.b[n]!.p.clone().sub(this.m.pos).multiplyScalar(this.size);
      return { x: q.x + this.root.position.x, y: q.y, z: q.z + this.root.position.z };
    });
  }

  get state() { return this.motionName; }
  /** One bit per shoe that's off the ground on the walking rig. */
  get raisedFeet() {
    const feet = this.m.gait.feet;
    return (feet[0].swing ? 1 : 0) | (feet[1].swing ? 2 : 0);
  }
  get oneShot() { return this.shot?.name ?? null; }
  get oneShotTime() { return this.shot?.t ?? null; }
  get actionDone() { return !!this.shot && this.shot.t >= 0.6; }
  get armed() { return this.drawn; }
}
