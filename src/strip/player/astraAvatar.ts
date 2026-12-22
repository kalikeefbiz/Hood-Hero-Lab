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
import type { Closet } from "../../astra/wardrobe/wear.js";
import type { PlayerView } from "./controller";
import { MoveLayer, type Act } from "./moveLayer";
import { sampleMove } from "./moves";
import type { CombatPose } from "./avatar";
import type { Outfit } from "./wardrobe";

export interface AstraSpec {
  /** GLB on Astra's skeleton (BHLab tools/mc-likeness output). */
  model: string;
  /** Body type (src/astra/bodies/types.js) when it isn't the athletic one: the motion is refitted to it live. */
  body?: string;
  /** Clothes and jewelry from the wardrobe (src/astra/wardrobe/items.js OUTFITS), put on over the model. */
  outfit?: string;
  /** Uses the action moves by himself: goes over fences in his way in a fight, ducks into cover and to reload (npcMoves.ts). */
  hero?: boolean;
  /** A neighbor on the plain body with a blank face: the shared base reshaped to `body`, in these colours. */
  plain?: { skin: string; jacket?: string; tee: string; pants: string };
}

const ASTRA_DIR = "assets/models/characters/astra";
const neighbor = (body: string, plain: AstraSpec["plain"]): AstraSpec => ({ model: `${ASTRA_DIR}/neighbor.glb`, body, plain });
/** The MC: likeness head with scanned curls on Astra's body (BHLab hero/MC-scan.glb). */
export const astraMC = (): AstraSpec => ({ model: `${ASTRA_DIR}/mc.glb` });
/** Characters rebuilt on Astra's body. The living city draws these ids with AstraAvatar. */
export const ASTRA_CAST: Record<string, AstraSpec> = {
  quanny: { model: `${ASTRA_DIR}/quanny.glb` },
  // Mega (approved by Keith 2026-12-22, BHLab 64c1dbf): heavy body, own outfit, removable chain. A new head is a new
  // mega.glb; the clothes and chain refit themselves.
  mega: { model: `${ASTRA_DIR}/mega.glb`, body: "male-heavy", outfit: "mega", hero: true },
  // The three Angels from The Chains, with BHLab's heads. Joker's is the rebuilt one (BHLab #28); Dizzy's neck is
  // still being fixed: replace dizzy.glb when it lands (src/astra/README.md has the command).
  joker: { model: `${ASTRA_DIR}/joker.glb`, outfit: "joker" },
  dizzy: { model: `${ASTRA_DIR}/dizzy.glb`, outfit: "dizzy" },
  babycanon: { model: `${ASTRA_DIR}/babycanon.glb`, outfit: "babycanon" },
  // The Southside's neighbors: stand-ins on BHLab's approved body types until somebody gives them faces.
  "dre-towers": neighbor("male-average", { skin: "#b98a6a", jacket: "#4a5a78", tee: "#d9dde2", pants: "#5a606c" }),
  "miss-rochelle": neighbor("female-older", { skin: "#a87450", jacket: "#7d3f58", tee: "#ece6d3", pants: "#6a6470" }),
  "pops-leonard": neighbor("male-older", { skin: "#94643f", jacket: "#7a6a4c", tee: "#cfc9b8", pants: "#6f665c" }),
  "tre-court": neighbor("male-lean", { skin: "#8a5a3a", tee: "#c23b32", pants: "#33363e" }),
  nique: neighbor("female-average", { skin: "#a06c48", tee: "#e0a83c", pants: "#7f93b4" }),
  "miss-viv": neighbor("female-heavy", { skin: "#8f5f3e", jacket: "#2f7f7b", tee: "#e2f0ee", pants: "#5b6478" }),
  smoke: neighbor("male-short", { skin: "#7a4e33", jacket: "#2e3b33", tee: "#8c8f94", pants: "#3a3c42" }),
  "hector-auto": neighbor("male-average", { skin: "#c39a76", tee: "#4f6f94", pants: "#40506a" }),
};

/** The city is flat where people walk: one level floor with no edge. */
const street = (): AstraEnvironment => ({ id: 0, spawn: V(0, 0, 0), heading: 0, radius: 1e9, blocks: [], height: () => 0 });
const STEP = 1 / 60;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Past this many metres small jewelry can't be seen, so it isn't drawn. */
const JEWEL_RANGE = 22;
const STONE_LIGHT = 0.14;
/** Muzzle tip in the gun's own frame (pose.js builds the gun with its barrel along -Z). */
const MUZZLE = new THREE.Vector3(0, 0.062, -0.14);

/** The shared base's own skin, linear. */
const BASE_SKIN = [0.33, 0.16, 0.085] as const;
/** Reshapes a mesh of the shared base to the neighbor's body type and colours it (BHLab bodies/crew.js). */
async function plainBody(spec: AstraSpec) {
  const { reshape, clothOf } = await import("../../astra/bodies/shape.js");
  const type = typeOf(spec.body!), wear = spec.plain!;
  return (mesh: THREE.Mesh, skin: THREE.SkinnedMesh) => {
    const g = mesh.geometry, joints = g.attributes.skinIndex, weights = g.attributes.skinWeight;
    const garment = [skin.name, skin.parent?.name].find((n) => n && /^(Hoodie|Crewneck|Denim|LowTops|Base|Hands|Head)/.test(n)) ?? skin.name;
    const flat = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => Float32Array.from({ length: a.count * 3 }, (_, i) => a.getComponent(Math.floor(i / 3), i % 3));
    const shaped = reshape(type, flat(g.attributes.position), flat(g.attributes.normal),
      (i) => [0, 1, 2, 3].map((k) => [names[joints.getComponent(i, k)], weights.getComponent(i, k)]), clothOf(garment));
    g.setAttribute("position", new THREE.BufferAttribute(shaped.position, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(shaped.normal, 3));
    const m = mesh.material as THREE.MeshStandardMaterial;
    const hoodie = garment.startsWith("Hoodie");
    if (hoodie && !wear.jacket) mesh.visible = false;
    if (/^skin$/i.test(m.name)) {
      // The head is one flat colour; the hands are a photograph of that same tone, so they take the difference.
      const skin = new THREE.Color(wear.skin);
      if (m.map) m.color.setRGB(skin.r / BASE_SKIN[0], skin.g / BASE_SKIN[1], skin.b / BASE_SKIN[2]);
      else m.color.copy(skin);
    }
    const tint = hoodie && !/silver/.test(m.name) ? wear.jacket
      : garment.startsWith("Crewneck") ? wear.tee
      : garment.startsWith("Denim") ? wear.pants : undefined;
    if (tint) m.color.multiply(new THREE.Color(tint)).multiplyScalar(hoodie ? 3 : garment.startsWith("Denim") ? 1.8 : 1.1);
  };
}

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
  private closet: Closet | null = null;
  private hidden = new Set<string>();
  private near = true;
  /** Jumps, vaults, climbs, crouch and cover (moveLayer.ts), under the weapon stance. */
  private moves: MoveLayer;
  private crouch = 0;
  private cover: { side: 1 | -1; gap: number; top: number; weight: number } | null = null;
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
    if (type && spec.plain) this.size = type.scale;
    this.rig = this.fitted ?? this.m.rig;
    this.pose = new Pose(type?.stout ? STOUT : TRIM);
    this.moves = new MoveLayer(type?.stout ? 0.6 : 1);
    this.ready = this.load(loader, url);
  }

  private async load(loader: GLTFLoader, url: (p: string) => string) {
    const model = (await loader.loadAsync(url(this.spec.model))).scene;
    const skins: THREE.SkinnedMesh[] = [];
    model.traverse((n) => { if ((n as THREE.SkinnedMesh).isSkinnedMesh) skins.push(n as THREE.SkinnedMesh); });
    const draw = (skin: THREE.SkinnedMesh) => adapt(skin, this.rig, this.palette, this.follow);
    const plain = this.spec.plain && await plainBody(this.spec);
    this.surfaces = skins.map((skin) => {
      const mesh = draw(skin);
      mesh.name = skin.name;
      plain?.(mesh, skin);
      skin.parent!.add(mesh);
      skin.removeFromParent();
      return mesh;
    });
    if (this.spec.outfit) {
      // The wardrobe is only fetched for people who wear it.
      const [{ Closet }, { OUTFITS }, { fitTo }] = await Promise.all([
        import("../../astra/wardrobe/wear.js"), import("../../astra/wardrobe/items.js"), import("../../astra/wardrobe/fit.js"),
      ]);
      const closet = new Closet(model, draw, { fit: fitTo(this.spec.body ?? "male-athletic") });
      await closet.outfit(OUTFITS[this.spec.outfit]);
      this.closet = closet;
      // Leaning over, a flat pendant mirrors the dark ground of its own reflection map: a little light of
      // their own keeps the stones reading as stones.
      for (const mesh of closet.meshes) {
        const m = mesh.material as THREE.MeshStandardMaterial;
        if (m.name === "jewel-ice") { m.emissive.set(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = STONE_LIGHT; }
      }
      for (const id of this.hidden) closet.show(id, false);
    }
    model.scale.setScalar(this.size);
    model.add(this.pose.gun);
    this.root.add(model);
    this.model = model;
    this.loaded = true;
  }

  /** Take a worn piece off or put it back (Mega's chain, stolen and returned). It stays loaded, so neither hitches. */
  setWorn(piece: string, on: boolean) {
    if (on !== this.hidden.has(piece)) return;
    if (on) this.hidden.delete(piece); else this.hidden.add(piece);
    this.closet?.show(piece, on);
    this.near = true;
  }
  /** How far the viewer is, in metres: leaves out what is too small to see. */
  setDistance(d: number) {
    const near = d < JEWEL_RANGE;
    if (near === this.near || !this.closet) return;
    this.near = near;
    for (const [piece, meshes] of this.closet.worn) for (const m of meshes) if (m.name.startsWith("Jewel_")) m.visible = near && !this.hidden.has(piece);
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
  /** No recoil layer on this body yet: the shot's flash and sound carry it. From a crouch, he comes up to shoot. */
  triggerRecoil() { this.peek = 1.1; }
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
    if (!this.drawn || p.action) return "off"; // both hands for a climb; it comes back out on landing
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
    this.pose.set(this.stance(p));
    const m = this.m;
    const moving = p.speed > 0.05;
    // World direction and speed from the controller; standing still, turn in place to its heading.
    const input = moving
      ? { move: V(Math.sin(p.heading), 0, Math.cos(p.heading)), speed: p.speed }
      : { move: V(), speed: 0.01, heading: p.heading, strafe: Math.abs(wrap(p.heading - m.yaw)) > 0.35 };
    // Backing off or sidestepping while facing someone.
    if (moving && p.travel !== undefined && Math.abs(wrap(p.travel - p.heading)) > 0.5)
      Object.assign(input, { move: V(Math.sin(p.travel), 0, Math.cos(p.travel)), heading: p.heading, strafe: true });
    this.peek = Math.max(0, this.peek - dt);
    m.low = Boolean(p.crouched) && !this.peek;
    this.debt += Math.min(dt, 0.1);
    this.pose.restore(this.rig);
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
    this.pose.apply(rig, dt, this.time, !moving && this.crouch < 0.3);
    (this.palette.image as unknown as { data: Float32Array }).data = rig.skin();
    this.palette.needsUpdate = true;
    this.closet?.tick(dt, rig);
    for (const mesh of this.surfaces) (mesh.userData.weights as { value: Float32Array }).value.set(rig.morph);
    if (this.closet) for (const mesh of this.closet.meshes) (mesh.userData.weights as { value: Float32Array }).value.set(rig.morph);
    // Motion keeps its own world position; draw it where the controller says the character is.
    this.model.position.copy(m.pos).multiplyScalar(-this.size);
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
    const at = m.pos.clone().setY(0);
    let act: Act | null = null;
    if (p.action) {
      const { move, t, over } = p.action;
      const weight = smooth(0, move.blendIn, t) * smooth(move.duration, move.duration - move.blendOut, t);
      act = {
        pose: sampleMove(move, t), weight, hips: at,
        // The rig draws the player at m.pos, so city points sit at their offset from the player.
        origin: over ? V(over.x - p.x, 0, over.z - p.z).add(at) : at,
        yaw: over ? Math.atan2(over.nx, over.nz) : m.yaw,
      };
    }
    this.moves.apply(this.rig, { at, yaw: m.yaw, speed: p.speed, stride: m.gait.wave, time: this.time, crouch: this.crouch, cover: this.cover, empty: !this.drawn }, act);
  }

  /** Where a hand or foot is in the city: for the contact checks. */
  boneWorld(name: string) {
    const q = this.rig.b[name]!.p.clone().sub(this.m.pos);
    return { x: q.x + this.root.position.x, y: q.y, z: q.z + this.root.position.z };
  }

  /** Where the balls of the feet are in the city (left, right): for the foot-slip checks. */
  feetWorld() {
    return ["toe.L", "toe.R"].map((n) => {
      const q = this.rig.b[n]!.p.clone().sub(this.m.pos);
      return { x: q.x + this.root.position.x, y: q.y, z: q.z + this.root.position.z };
    });
  }

  get state() { return this.motionName; }
  get oneShot() { return this.shot?.name ?? null; }
  get oneShotTime() { return this.shot?.t ?? null; }
  get actionDone() { return !!this.shot && this.shot.t >= 0.6; }
  get armed() { return this.drawn; }
}
