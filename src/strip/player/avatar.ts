// Draws the player: a rigged model plus idle / walk / run clips, blended by the controller's
// motion and with foot speed matched to ground speed. Swap the character by passing a different
// AvatarSpec; nothing else changes.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { CarriedBox, PlayerView } from "./controller";
import { restPoseOf, retargetClip, bodyScale } from "../skeleton/humanoidRetarget";
import humanoidSpec from "../skeleton/humanoid_v1.json";
import type { SkeletonSpec } from "../skeleton/humanoidSkeleton";
import { Wardrobe, WARDROBE_SLOTS, bindToBody, firstSkinned, type BodyMasks, type Outfit } from "./wardrobe";
import { createHandgunMesh } from "../weaponVisuals";

/** The combat host's stance request: gun away, carried, or aimed (CCJ-01). */
export type CombatPose = "none" | "carry" | "aim";

export interface AvatarSpec {
  /** Rigged model (GLB). */
  model: string;
  /** In-place clips on the same skeleton. `idle` may be the model's own first clip. */
  clips: { idle?: string; walk: string; run: string; stop?: string; turnL?: string; turnR?: string };
  /** Standing height in metres; the model is scaled to it. */
  height: number;
  /** Ground speed (m/s) each clip was authored at, to match feet to movement. */
  clipSpeed: { walk: number; run: number };
  /**
   * Walk and run loops start on the same foot (left foot forward at t = 0), so they share one phase
   * and blend by speed without the feet popping. Leave off for clips without that guarantee.
   */
  phaseSync?: boolean;
  /**
   * Named standing actions ("x.glb#Clip"), played on request with `Avatar.perform`. Presentation
   * only: whoever decides that the action happens (combat, an encounter result) calls perform.
   */
  actions?: Record<string, string>;
  /**
   * A hand prop inside the model (a node name), hidden until an action reaches the moment it comes
   * out (`show`: action name -> seconds into that clip) and hidden again when one puts it away
   * (`hide`). Moving off mid-action keeps whatever state the hand had reached. Presentation only:
   * whether the player owns or carries the item is gameplay's call, made before perform.
   */
  prop?: { node: string; show: Record<string, number>; hide: Record<string, number> };
  /**
   * Locomotion while the prop is out (same lengths and phase as `clips`): the gun carried low at
   * the side. Idle, walk and run crossfade to these while armed; the stop and turn one-shots,
   * which swing the gun arm, are skipped.
   */
  armedClips?: { idle?: string; walk?: string; run?: string };
  /**
   * Standing fidgets: names from `actions`. After the player has stood still for a while, one plays
   * (never the same twice running) and crossfades back to idle; moving off ends it at once.
   */
  fidgets?: string[];
  /** Replace every material with this colour: marks a stand-in so nobody mistakes it for final art. */
  mannequin?: number;
  /** Extra yaw if the model's forward isn't +Z. */
  yawOffset?: number;
  /**
   * The clips were authored on the canonical skeleton (Body V1). Retarget each onto this model's own
   * proportions when it loads, and scale `clipSpeed` (given for Body V1) by the body's size, so any
   * compliant body plays the one shared library with its feet on the ground.
   */
  retarget?: boolean;
  /** Modular character: a head GLB on the same skeleton, bound to the model's bones by name. */
  head?: string;
  /** Modular character: a KTX2 base-colour texture that replaces the body's. */
  skin?: string;
  /** Clothes on the same skeleton: where each item's file is, its sole offset, and the body masks. */
  wardrobe?: { masks: string; file(id: string): string | null; groundOffset(id: string): number };
}

const PROTAGONIST_DIR = "assets/models/characters/protagonist-male";
/** Heads delivered for the male protagonist (Round 5), each paired with its body complexion. */
export const PROTAGONIST_MALE_HEADS = ["face-01", "face-02", "face-03", "face-04", "face-05"] as const;
export type ProtagonistHead = (typeof PROTAGONIST_MALE_HEADS)[number];

/**
 * The male protagonist, Round 5 (art/incoming/protagonist-male-rework, the owner-adopted frozen
 * body, AGENTS.md 00C): one headless body with the rig and Idle/Walk/Run, a swappable head with its
 * matching complexion, and clothes from the Round 5 wardrobe (art/incoming/protagonist-male-wardrobe).
 * Which clothes are worn is gameplay's wardrobe state; `catalog` is its asset manifest. Speeds are
 * the manifest's measured ground speeds.
 */
export function protagonistMale(
  head: ProtagonistHead = "face-01",
  catalog: Record<string, { file: string; groundOffsetMeters?: number }> = {},
): AvatarSpec {
  const model = `${PROTAGONIST_DIR}/protagonist-male.glb`;
  return {
    model,
    clips: { idle: `${model}#Idle`, walk: `${model}#Walk`, run: `${model}#Run` },
    height: 1.78,
    clipSpeed: { walk: 1.08, run: 3.3 },
    head: `${PROTAGONIST_DIR}/heads/${head}.glb`,
    skin: `${PROTAGONIST_DIR}/complexions/${head.replace("face", "complexion")}.ktx2`,
    wardrobe: {
      masks: `${PROTAGONIST_DIR}/wardrobe/body-masks.json`,
      file: (id) => (catalog[id] ? `${PROTAGONIST_DIR}/wardrobe/${catalog[id].file}` : null),
      groundOffset: (id) => catalog[id]?.groundOffsetMeters ?? 0,
    },
  };
}

const BODIES_DIR = "assets/models/characters";
const WALK_IDLE_V2 = `${BODIES_DIR}/anim-walk-idle-v2.glb`;
const MC_DIR = "assets/models/characters/protagonist-mc";

/**
 * The playable MC: the likeness MC (art/source/hood-hero/protagonist-mc/likeness-v1/), built on the
 * approved male base body and its canonical skeleton (AGENTS.md 00C), in the game copy (82k
 * triangles, c9_game_lod.py). Outfit: puffer, white tee, chain, dark jeans, white sneakers, each its
 * own mesh (`mc_wardrobe` in the GLB; see `dressMC`). Clips are the shared library's (Idle, Walk at
 * 1.58 m/s, Run at 4.2 m/s, both starting on the left heel strike; step turns; standing fidgets), a
 * Stop run-out (run into walk into the idle stance, c12_combat.py) plus
 * the combat set authored on the canonical skeleton (c12_combat.py) with the 5 December MC's timing:
 * draws and holsters, armed loops, aims, recoils and reload. The Law-19 hangs from the
 * `prop_weapon_r` socket and comes out and goes away at the same moments as before.
 */
const MC_FIDGETS = ["IdleLookAround", "IdleRubHead", "IdlePhone", "IdlePockets"] as const;
export function protagonistMC(): AvatarSpec {
  const model = `${MC_DIR}/protagonist-mc.glb`;
  const at = (n: string) => `${model}#${n}`;
  return {
    model,
    clips: { idle: at("Idle"), walk: at("Walk"), run: at("Run"), stop: at("Stop"), turnL: at("TurnLeft"), turnR: at("TurnRight") },
    height: 1.848,
    clipSpeed: { walk: 1.58, run: 4.2 },
    phaseSync: true,
    actions: {
      drawOneHand: at("DrawOneHand"), drawTwoHand: at("DrawTwoHand"),
      holster: at("Holster"), holsterTwoHand: at("HolsterTwoHand"),
      aimOneHand: at("AimOneHand"), aimRaised: at("AimRaised"),
      recoilOneHand: at("RecoilOneHand"), recoilRaised: at("RecoilRaised"), reload: at("Reload"),
      ...Object.fromEntries(MC_FIDGETS.map((n) => [n, at(n)])),
    },
    fidgets: [...MC_FIDGETS],
    armedClips: { idle: at("IdleArmed"), walk: at("WalkArmed"), run: at("RunArmed") },
    prop: {
      node: "Law19",
      show: { drawOneHand: 1.033, drawTwoHand: 0.467 },
      hide: { holster: 1.067, holsterTwoHand: 2.867 },
    },
  };
}

/**
 * Dresses a model that carries its own wardrobe (`mc_wardrobe` in the GLB's scene extras: which
 * mesh each garment is and which body regions it covers). Worn garments are drawn and the skin
 * they cover is hidden, so it can't show through; everything else is hidden. Default: all of them.
 * Returns the garments worn, or null when the model has no wardrobe.
 */
export function dressMC(model: THREE.Object3D, worn?: string[]): string[] | null {
  const raw = model.userData?.mc_wardrobe;
  if (!raw) return null;
  const w = (typeof raw === "string" ? JSON.parse(raw) : raw) as { covers: Record<string, string[]>; meshes: Record<string, string> };
  const on = worn ?? Object.keys(w.meshes);
  const covered = new Set(on.flatMap((g) => w.covers[g] ?? []));
  for (const [g, node] of Object.entries(w.meshes)) {
    const o = model.getObjectByName(node);
    if (o) o.visible = on.includes(g);
  }
  model.traverse((o) => {
    if (o.name.startsWith("Body_")) o.visible = !covered.has(o.name.slice(5));
  });
  return on;
}

/**
 * The 5 December MC (owner brief 2026-12-05), the player avatar until the likeness MC replaced it;
 * kept for comparison (strip.html?avatar=mc-dec5):
 * one complete character in the approved outfit (black zip hoodie, white tee, chain, dark denim,
 * white sneakers), built from the approved A-pose (art/source/hood-hero/protagonist-mc/). Meshy
 * humanoid rig. Clips, all in place: Idle, Walk and Run (both loops start on the left foot), Stop
 * (run-out to a planted stance) and TurnL / TurnR (step turns with the yaw removed; the controller
 * turns him). Speeds come from the build's measurements (build-report.json). The outfit is part of
 * the model: gameplay's wardrobe state is unchanged but not drawn on him yet
 * (docs/questions/MC_OUTFIT_SYSTEM.md).
 */
export function protagonistMCDec5(): AvatarSpec {
  const model = `${MC_DIR}/protagonist-mc-2026-12-05.glb`;
  return {
    model,
    clips: {
      idle: `${model}#Idle`, walk: `${model}#Walk`, run: `${model}#Run`,
      stop: `${model}#Stop`, turnL: `${model}#TurnL`, turnR: `${model}#TurnR`,
    },
    height: 1.83,
    clipSpeed: { walk: 1.45, run: 4.18 },
    phaseSync: true,
    actions: {
      drawOneHand: `${model}#DrawOneHand`, drawTwoHand: `${model}#DrawTwoHand`,
      holster: `${model}#Holster`, holsterTwoHand: `${model}#HolsterTwoHand`,
    },
    // The Law-19 (Meshy) in the right hand: out when the hand leaves the waistband, away when it
    // gets back there (build-report.json "waistband").
    armedClips: { idle: `${model}#IdleArmed`, walk: `${model}#WalkArmed`, run: `${model}#RunArmed` },
    prop: {
      node: "Law19",
      show: { drawOneHand: 1.033, drawTwoHand: 0.467 },
      hide: { holster: 1.067, holsterTwoHand: 2.867 },
    },
  };
}

/**
 * The male foundation body v1 (docs/character-foundation/BODY_MALE_V1.md): untextured base body on
 * the 82-bone game skeleton, for checking scale and movement in the real city. Developer
 * comparison only (strip.html?avatar=body-v1); not an approved player avatar. Walk is the confident
 * urban walk from the owner's video reference, authored at 1.58 m/s (the city's walk is 1.6 m/s);
 * Run is hand-keyed. Both start on the left heel strike. Idle and the standing fidgets are Meshy
 * text-to-motion retargeted onto this body (step3g_meshy_motion.py). Height is its own (1.85 m at rest).
 */
const BODY_V1_FIDGETS = ["IdleLookAround", "IdleRubHead", "IdlePhone", "IdlePockets"] as const;
export function bodyMaleV1(): AvatarSpec {
  const model = `${BODIES_DIR}/body-male-v1/body_male_v1.glb`;
  return {
    model,
    clips: { idle: `${model}#Idle`, walk: `${model}#Walk`, run: `${model}#Run`, turnL: `${model}#TurnLeft`, turnR: `${model}#TurnRight` },
    actions: Object.fromEntries(BODY_V1_FIDGETS.map((n) => [n, `${model}#${n}`])),
    fidgets: [...BODY_V1_FIDGETS],
    height: 1.852,
    clipSpeed: { walk: 1.58, run: 4.2 },
    phaseSync: true,
  };
}

/**
 * A body from the NPC library (docs/character-foundation/NPC_BODY_LIBRARY.md), untextured, on the
 * shared clips: Walk and Idle v2 (art/incoming/anim-walk-idle-v2), Run and the step turns from Body V1.
 * Developer comparison (strip.html?avatar=body-<id>); the bodies are not dressed or cast yet.
 */
export const LIBRARY_BODIES: Readonly<Record<string, number>> = {
  "male-adult-average": 1.778, "male-adult-lean": 1.799, "male-adult-heavy": 1.778,
  "male-older-average": 1.743, "male-older-heavy": 1.737, "male-young-lean": 1.802,
  "male-young-athletic": 1.841, "female-young": 1.663, "female-adult-heavy": 1.662, "female-older": 1.614,
};
export function libraryBody(key: string): AvatarSpec | null {
  const height = LIBRARY_BODIES[key];
  if (!height) return null;
  const base = `${BODIES_DIR}/body-male-v1/body_male_v1.glb`;
  return {
    model: `${BODIES_DIR}/library/body-${key}-v1.glb`,
    clips: { idle: `${WALK_IDLE_V2}#Idle`, walk: `${WALK_IDLE_V2}#Walk`, run: `${base}#Run`, turnL: `${base}#TurnLeft`, turnR: `${base}#TurnRight` },
    height,
    clipSpeed: { walk: 1.6, run: 4.2 },
    phaseSync: true,
    retarget: true,
  };
}

/**
 * The same spec loading its model from another URL (a hosted copy of the GLB): every clip, action
 * and armed-clip reference that points into the model is moved with it.
 */
export function withModelUrl(spec: AvatarSpec, model: string): AvatarSpec {
  const swap = <T extends Record<string, string | undefined>>(refs: T | undefined) =>
    refs && (Object.fromEntries(Object.entries(refs).map(([k, v]) => [k, v?.replace(spec.model, model)])) as T);
  return { ...spec, model, clips: swap(spec.clips)!, actions: swap(spec.actions), armedClips: swap(spec.armedClips) };
}

/**
 * Former stand-in player avatar, kept for comparisons: the approved Mega rig and its walk/run
 * clips, recoloured as a plain mannequin so it doesn't read as Mega.
 */
export const TEMP_AVATAR: AvatarSpec = {
  model: "assets/models/characters/mega.glb",
  clips: { walk: "assets/models/characters/mega-walk.glb", run: "assets/models/characters/mega-run.glb" },
  height: 1.78,
  clipSpeed: { walk: 1.4, run: 4.0 },
  mannequin: 0x8a8f9c,
};

type Loco = "idle" | "walk" | "run";
type Shot = "stop" | "turnL" | "turnR";
/** One-shot name: a locomotion one-shot or a named action from `AvatarSpec.actions`. */
type ShotName = Shot | `act:${string}`;
const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Avatar {
  readonly root = new THREE.Group();
  /** Inside root: carries the lean into turns, so root's yaw stays the plain heading. */
  private readonly tilt = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Partial<Record<Loco | ShotName, THREE.AnimationAction>> = {};
  private current: Loco | null = null;
  // Animation controller state (presentation only; the PlayerController owns position and heading).
  private weights: Record<Loco, number> = { idle: 1, walk: 0, run: 0 };
  private phase = 0;
  private idleTime = 0;
  private prop: THREE.Object3D | null = null;
  private armedActions: Partial<Record<Loco, THREE.AnimationAction>> = {};
  private armedW = 0;
  private armedFlag = false;
  private propShown = true;
  private shot: { name: ShotName; t: number; rate: number; w: number; out: boolean; hold: boolean } | null = null;
  private yaw: number | null = null;
  private lean = 0;
  private lastSpeed = 0;
  private sinceRun = Infinity;
  private standingFor = 0;
  private nextFidget = 8 + Math.random() * 6;
  private lastFidget = "";
  /** What they carry in both hands (PlayerView.carrying): put a mesh in here, its middle at the origin. */
  readonly held = new THREE.Group();
  private carry: { box: CarriedBox; weight: number } | null = null;
  private arms: { s: 1 | -1; upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D }[] | null = null;
  ready: Promise<void>;
  loaded = false;
  private wardrobe: Wardrobe | null = null;
  private garments = new Map<string, Promise<THREE.Object3D | null>>();
  private wanted: Outfit | null = null;
  private dressing = Promise.resolve();
  private lift = 0;
  /** How far down they are drawn, for somebody in a seat with a cape over the rest of them. */
  sunk = 0;
  private units = 1;
  // Combat hooks (CCJ-01 host). Gameplay's firearm state decides whether the gun is out; these only
  // show it, with the model's own draw, holster and armed clips where it has them.
  private weaponDrawn = false;
  private combatPose: CombatPose = "none";
  /** The hook started the held aim (so it may release it; a dev-key hold is left alone). */
  private aimHeld = false;
  /**
   * Gameplay's drawn flag changed: settle the gun to it once no draw or holster is carrying it
   * (one cut short by moving off). Only after a change, so a dev or test draw is left alone.
   */
  private gunDue: boolean | null = null;
  private recoilT = 0;
  private reloadT = 0;
  private arm: { upper: THREE.Object3D | null; fore: THREE.Object3D | null; hand: THREE.Object3D | null } = { upper: null, fore: null, hand: null };
  /** The prop's mesh and its local bounds, for the muzzle end. */
  private gun: { mesh: THREE.Mesh; box: THREE.Box3; axis: "x" | "y" | "z" } | null = null;
  /** A procedural Law-19 in the hand, only for a model without its own gun (spec.prop). */
  private fallbackGun: THREE.Group | null = null;

  constructor(private spec: AvatarSpec, private loader: GLTFLoader, private url: (p: string) => string) {
    this.root.name = "player-avatar";
    this.root.add(this.held);
    this.ready = this.load(loader, url);
  }

  /** What the avatar is wearing now, by slot (for tests and the debug readout). */
  get outfit() { return this.wardrobe?.equipped ?? {}; }

  /**
   * Wear this outfit (gameplay's equipped slots). Garments download once; the latest call wins.
   * Resolves when the avatar shows it.
   */
  dress(outfit: Outfit) {
    this.wanted = outfit;
    this.dressing = this.dressing.then(() => this.applyOutfit());
    return this.dressing;
  }

  private garment(id: string) {
    const file = this.spec.wardrobe?.file(id);
    if (!file) return Promise.resolve(null);
    if (!this.garments.has(id)) {
      this.garments.set(id, this.loader.loadAsync(this.url(file)).then((g) => g.scene as THREE.Object3D).catch(() => null));
    }
    return this.garments.get(id)!;
  }

  private async applyOutfit() {
    await this.ready;
    const w = this.wardrobe, want = this.wanted, spec = this.spec.wardrobe;
    if (!w || !want || !spec) return;
    const scenes = await Promise.all(WARDROBE_SLOTS.map((slot) => (want[slot] ? this.garment(want[slot]!) : null)));
    if (want !== this.wanted) return; // a newer outfit arrived while loading
    WARDROBE_SLOTS.forEach((slot, i) => {
      const id = want[slot];
      if (!id) { if (w.equipped[slot]) w.remove(slot); return; }
      if (w.equipped[slot] === id) return;
      if (scenes[i]) w.equip(id, scenes[i]!);
    });
    // Open footwear raises the barefoot ground plane by its sole.
    this.lift = (want.footwear ? spec.groundOffset(want.footwear) : 0) * this.units;
  }

  private async load(loader: GLTFLoader, url: (p: string) => string) {
    const s = this.spec;
    // A clip is either its own file ("x-walk.glb", first animation) or a named animation inside
    // a file ("x.glb#Walk", as the Blender skills route exports). Each file downloads once.
    type Loaded = { animations: THREE.AnimationClip[]; scene: THREE.Group };
    const files = new Map<string, Promise<Loaded>>();
    const file = (path: string) => {
      if (!files.has(path)) files.set(path, loader.loadAsync(url(path)) as Promise<Loaded>);
      return files.get(path)!;
    };
    const pick = async (ref: string | undefined) => {
      if (!ref) return null;
      const [path, name] = ref.split("#");
      const gl = await file(path);
      return { animations: name ? gl.animations.filter((a) => a.name === name) : gl.animations.slice(0, 1) };
    };
    const ktx2 = (loader as GLTFLoader & { ktx2Loader?: { loadAsync(u: string): Promise<THREE.Texture> } }).ktx2Loader;
    const [g, walk, run, idle, stop, turnL, turnR, headFile, skinTex, masks] = await Promise.all([
      file(s.model), pick(s.clips.walk), pick(s.clips.run), pick(s.clips.idle),
      pick(s.clips.stop), pick(s.clips.turnL), pick(s.clips.turnR),
      s.head ? file(s.head) : null,
      s.skin && ktx2 ? ktx2.loadAsync(url(s.skin)).catch(() => null) : null,
      s.wardrobe ? fetch(url(s.wardrobe.masks)).then((r) => r.json() as Promise<BodyMasks>).catch(() => null) : null,
    ]);
    const armed = await Promise.all((["idle", "walk", "run"] as Loco[]).map(async (n) => [n, await pick(s.armedClips?.[n])] as const));
    const acts = await Promise.all(Object.entries(s.actions ?? {}).map(async ([n, ref]) => [n, await pick(ref)] as const));
    const model = g.scene;
    dressMC(model);
    const body = firstSkinned(model);
    if (body && headFile) {
      const head = firstSkinned(headFile.scene);
      if (head && bindToBody(body, head)) head.name = "avatar-head";
    }
    if (body && skinTex) {
      skinTex.flipY = false; // glTF texture convention
      skinTex.colorSpace = THREE.SRGBColorSpace;
      const mat = body.material as THREE.MeshStandardMaterial;
      mat.map = skinTex;
      mat.needsUpdate = true;
    }
    if (body && masks) this.wardrobe = new Wardrobe(body, masks);
    model.updateMatrixWorld(true);
    // Shared clips are authored on Body V1: fit them to this body, and its speeds with them.
    const rest = s.retarget ? restPoseOf(model) : null;
    if (rest) {
      const k = bodyScale(rest, humanoidSpec as unknown as SkeletonSpec);
      this.spec = { ...s, clipSpeed: { walk: s.clipSpeed.walk * k, run: s.clipSpeed.run * k } };
    }
    const grey = s.mannequin !== undefined
      ? new THREE.MeshStandardMaterial({ color: s.mannequin, roughness: 0.65, metalness: 0.05 })
      : null;
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.frustumCulled = false; // skinned bounds don't follow the animation
      if (grey) m.material = grey;
    });
    const box = new THREE.Box3().setFromObject(model);
    this.units = s.height / Math.max(0.01, box.max.y - box.min.y);
    model.scale.multiplyScalar(this.units);
    model.rotation.y = s.yawOffset ?? 0;
    this.tilt.add(model);
    this.root.add(this.tilt);

    this.mixer = new THREE.AnimationMixer(model);
    const clip = (gl: { animations: THREE.AnimationClip[] } | null) => {
      const c = gl?.animations[0];
      return c && rest ? retargetClip(c, rest, humanoidSpec as unknown as SkeletonSpec) : c;
    };
    const add = (name: Loco | ShotName, c: THREE.AnimationClip | undefined) => {
      if (!c) return;
      const a = this.mixer!.clipAction(c);
      a.enabled = true;
      // The controller below sets every clip's time and weight itself each frame.
      a.timeScale = 0;
      a.setEffectiveWeight(0);
      a.play();
      this.actions[name] = a;
    };
    add("idle", clip(idle) ?? clip(g));
    add("walk", clip(walk));
    add("run", clip(run));
    add("stop", clip(stop));
    add("turnL", clip(turnL));
    add("turnR", clip(turnR));
    for (const [n, gl] of acts) add(`act:${n}`, clip(gl));
    for (const [n, gl] of armed) {
      const c = clip(gl);
      if (!c) continue;
      const a = this.mixer.clipAction(c);
      a.enabled = true; a.timeScale = 0; a.setEffectiveWeight(0); a.play();
      this.armedActions[n] = a;
    }
    if (s.prop) {
      this.prop = model.getObjectByName(s.prop.node) ?? null;
      this.syncProp();
    }
    this.rigCombat(model);
    this.loaded = true;
    this.setState("idle");
    this.actions.idle?.setEffectiveWeight(1);
  }

  private setState(next: Loco) {
    if (!this.actions[next]) next = "walk";
    this.current = next;
  }

  private startShot(name: ShotName, seconds: number, hold = false) {
    const a = this.actions[name];
    if (!a) return false;
    this.shot = { name, t: 0, rate: a.getClip().duration / seconds, w: this.shot?.w ?? 0, out: false, hold };
    return true;
  }

  /**
   * Play a named standing action from `AvatarSpec.actions` at its authored speed. With `hold`, the
   * last pose stays (an aim) until `release()`, another action, or the player moving off. Moving
   * always ends an action. Returns false if this avatar has no such action.
   */
  perform(name: string, hold = false, opts: { fromEnd?: number } = {}) {
    const a = this.actions[`act:${name}`];
    if (!a || !this.startShot(`act:${name}`, a.getClip().duration, hold)) return false;
    // fromEnd: start this many seconds before the clip's end (e.g. straight into a draw's aim pose).
    if (opts.fromEnd !== undefined) this.shot!.t = Math.max(0, a.getClip().duration - opts.fromEnd);
    return true;
  }

  /**
   * Host reconciliation: show or hide the prop to match authoritative state (e.g. CCJ's drawn
   * flag) when no action is carrying it there. Also switches the armed loops.
   */
  setArmed(on: boolean) { this.armedFlag = on; this.syncProp(); }
  /** Whether the prop model fits the current item (false for an item with no model yet). */
  setPropShown(on: boolean) { this.propShown = on; this.syncProp(); }
  private syncProp() { if (this.prop) this.prop.visible = this.armedFlag && this.propShown; }

  /** Let a held action go (it fades back to standing). */
  release() { if (this.shot?.name.startsWith("act:")) this.shot.out = true; }

  // ---------------------------------------------------------------- combat hooks (CCJ-01 host)

  /** Finds the right arm (Meshy, Mixamo-style or canonical names) and the gun the model holds. */
  private rigCombat(model: THREE.Object3D) {
    const find = (res: RegExp[]) => {
      let hit: THREE.Object3D | null = null;
      model.traverse((o) => { if (!hit && res.some((re) => re.test(o.name))) hit = o; });
      return hit as THREE.Object3D | null;
    };
    this.arm = {
      upper: find([/(^|:)RightArm$/, /^upper_?arm[._]?r$/i]),
      fore: find([/(^|:)RightForeArm$/, /^(lower|fore)_?arm[._]?r$/i]),
      hand: find([/(^|:)RightHand$/, /^hand[._]?r$/i]),
    };
    let mesh: THREE.Mesh | null = null;
    this.prop?.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
    if (mesh) {
      const m = mesh as THREE.Mesh;
      m.geometry.computeBoundingBox();
      const box = m.geometry.boundingBox!.clone(), d = box.getSize(new THREE.Vector3());
      // The barrel is the gun's longest dimension.
      this.gun = { mesh: m, box, axis: d.z >= d.x && d.z >= d.y ? "z" : d.x >= d.y ? "x" : "y" };
    } else if (!this.prop) {
      const gun = createHandgunMesh(), inv = 1 / Math.max(0.01, this.units);
      if (this.arm.hand) {
        gun.scale.setScalar(inv);
        gun.position.set(0, 0.04 * inv, 0.03 * inv);
        gun.rotation.set(Math.PI * 0.45, 0, 0);
        this.arm.hand.add(gun);
      } else {
        gun.position.set(0.24, 1.05, 0.22);
        this.root.add(gun);
      }
      gun.visible = this.weaponDrawn;
      this.fallbackGun = gun;
    }
  }

  /**
   * The gun is out or away, from authoritative state (CCJ's firearmState().drawn); safe to call
   * every frame. A change plays the model's draw or holster while standing (its timing shows or
   * hides the Law-19); on the move, or without those clips, the gun just appears or goes.
   */
  setWeaponDrawn(drawn: boolean) {
    if (drawn === this.weaponDrawn) return;
    this.weaponDrawn = drawn;
    if (!this.loaded) return;
    if (this.fallbackGun) this.fallbackGun.visible = drawn;
    if (!this.prop) return;
    this.aimHeld = false;
    this.gunDue = drawn;
    if (this.lastSpeed > 0.4 || !this.perform(drawn ? "drawOneHand" : "holster")) this.setArmed(drawn);
  }

  /**
   * Stance while the gun is out: "aim" holds the end pose of the one-hand draw while standing
   * (moving off drops to the armed walk or run, and standing again comes back to the aim); "carry"
   * is the armed loops; "none" the plain ones. Safe to call every frame.
   */
  setCombatPose(pose: CombatPose) { this.combatPose = pose; }

  /** A short kick of the gun arm for an accepted shot (no recoil clip yet: G1). */
  triggerRecoil() { this.recoilT = 0.18; }

  /** A short lowering of the gun arm for an accepted reload (no reload clip yet: G1). */
  triggerReload() { this.reloadT = 0.65; }

  /** Where the shot leaves: the muzzle end of the gun in hand, else ahead of the chest. */
  muzzleWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    if (this.gun && this.armed) {
      const { mesh, box, axis } = this.gun;
      mesh.updateWorldMatrix(true, false);
      const c = box.getCenter(new THREE.Vector3());
      const a = c.clone(), b = c.clone();
      a[axis] = box.max[axis];
      b[axis] = box.min[axis];
      a.applyMatrix4(mesh.matrixWorld);
      b.applyMatrix4(mesh.matrixWorld);
      // The muzzle is the end farther from the elbow.
      const elbow = this.arm.fore?.getWorldPosition(new THREE.Vector3());
      return out.copy(!elbow || a.distanceToSquared(elbow) >= b.distanceToSquared(elbow) ? a : b);
    }
    if (this.fallbackGun?.visible) {
      this.fallbackGun.updateWorldMatrix(true, false);
      return out.set(0, 0.055, 0.19).applyMatrix4(this.fallbackGun.matrixWorld);
    }
    const h = this.root.rotation.y;
    return out.set(this.root.position.x + Math.sin(h) * 0.45, this.root.position.y + 1.32, this.root.position.z + Math.cos(h) * 0.45);
  }

  /** Before the one-shots each frame: hold the aim, or let it go. */
  private steerCombat(v: number) {
    if (!this.prop) return;
    const sh = this.shot;
    if (this.weaponDrawn && this.combatPose === "aim" && v < 0.4) {
      if (sh?.name === "act:drawOneHand" && !sh.out) { sh.hold = true; this.aimHeld = true; }
      else if ((!sh || !sh.name.startsWith("act:") || sh.out) && this.perform("drawOneHand", true, { fromEnd: 0.2 })) {
        this.setArmed(true);
        this.aimHeld = true;
      }
    } else if (this.aimHeld && (this.combatPose !== "aim" || !this.weaponDrawn)) {
      if (sh?.name === "act:drawOneHand") this.release();
      this.aimHeld = false;
    }
  }

  /** After the mixer: recoil and reload as a turn of the gun arm about the body's right axis. */
  private applyKick(dt: number) {
    this.recoilT = Math.max(0, this.recoilT - dt);
    this.reloadT = Math.max(0, this.reloadT - dt);
    if (this.gunDue !== null && !this.shot?.name.startsWith("act:")) {
      if (this.armedFlag !== this.gunDue) this.setArmed(this.gunDue);
      this.gunDue = null;
    }
    if (this.recoilT <= 0 && this.reloadT <= 0) return;
    const recoil = this.recoilT > 0 ? Math.sin((this.recoilT / 0.18) * Math.PI) : 0;
    const reload = this.reloadT > 0 ? Math.sin((this.reloadT / 0.65) * Math.PI) : 0;
    const y = this.root.rotation.y;
    // The character's right (glTF: faces +Z, left is +X). A positive turn about it lifts the muzzle.
    const right = new THREE.Vector3(-Math.cos(y), 0, Math.sin(y));
    const turn = (bone: THREE.Object3D | null, angle: number) => {
      if (!bone?.parent || !angle) return;
      const inv = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      bone.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(right.clone().applyQuaternion(inv), angle));
    };
    turn(this.arm.upper, recoil * 0.08 - reload * 0.25);
    turn(this.arm.fore, recoil * 0.3 - reload * 0.45);
  }

  /** Follow the controller. Call every frame. */
  update(dt: number, p: PlayerView) {
    this.root.position.set(p.x, this.lift - this.sunk, p.z);
    // Facing: a little smoothing on top of the controller's, slower while a step turn plays, so the
    // feet have time to step round instead of the body spinning on the spot.
    if (this.yaw === null) this.yaw = p.heading;
    const turning = (this.shot?.name === "turnL" || this.shot?.name === "turnR") && !this.shot.out;
    const dy = wrap(p.heading - this.yaw) * Math.min(1, dt * (turning ? 7 : 16));
    this.yaw = wrap(this.yaw + dy);
    this.root.rotation.y = this.yaw;
    if (!this.mixer) return;
    this.setState(p.motion);
    const s = this.spec.clipSpeed, A = this.actions, v = p.speed;

    // Lean into turns: bank with turn rate times speed (left turn = heading increasing = bank left).
    const turnRate = dt > 0 ? dy / dt : 0;
    const leanTarget = THREE.MathUtils.clamp(-turnRate * v * 0.02, -0.15, 0.15);
    this.lean += (leanTarget - this.lean) * Math.min(1, dt * 6);
    this.tilt.rotation.z = this.lean;

    // One-shots. Stop: speed collapsing right after a run. Step turn: setting off from standing in
    // a direction more than ~95 degrees away from where he faced.
    this.sinceRun = v > 3.0 ? 0 : this.sinceRun + dt;
    if (v < 0.1) this.standingFor += dt; else if (v > 0.4) this.standingFor = 0;
    const armed = this.armed;
    if (!this.shot && !armed && A.stop && v < 1.2 && v < this.lastSpeed && this.sinceRun < 0.35) this.startShot("stop", 1.5);
    if (!armed && (!this.shot || this.shot.name === "stop") && v > 0.05 && this.lastSpeed <= 0.05 && this.standingFor > 0.25) {
      const off = wrap(p.heading - this.yaw);
      if (Math.abs(off) > 1.65) this.startShot(off > 0 ? "turnL" : "turnR", 0.45);
    }
    this.lastSpeed = v;
    this.steerCombat(v);
    // Fidgets: standing still a while, nothing else playing, not armed.
    const fid = this.spec.fidgets ?? [];
    if (v > 0.4) this.nextFidget = 8 + Math.random() * 6;
    if (fid.length && !this.shot && !armed && this.weights.idle > 0.98 && this.standingFor > this.nextFidget) {
      const pool = fid.length > 1 ? fid.filter((f) => f !== this.lastFidget) : fid;
      const name = pool[Math.floor(Math.random() * pool.length)];
      if (this.perform(name)) {
        this.lastFidget = name;
        this.nextFidget = this.standingFor + A[`act:${name}`]!.getClip().duration + 6 + Math.random() * 8;
      }
    }
    let shotW = 0;
    if (this.shot) {
      const sh = this.shot, a = A[sh.name]!, d = a.getClip().duration;
      const t0 = sh.t;
      sh.t += dt * sh.rate;
      if (this.prop && sh.name.startsWith("act:") && !sh.out) {
        const n = sh.name.slice(4), show = this.spec.prop!.show[n], hide = this.spec.prop!.hide[n];
        if (show !== undefined && t0 < show && sh.t >= show) this.setArmed(true);
        if (hide !== undefined && t0 < hide && sh.t >= hide) this.setArmed(false);
      }
      // A stop gives way as soon as he moves again; a turn hands over to walking in its last 40%.
      // An action gives way to moving off, and at its end unless held.
      const act = sh.name.startsWith("act:");
      if ((sh.name === "stop" && v > 1.0) || (act && v > 0.4) || (sh.t >= d && !(act && sh.hold))) sh.out = true;
      const fadeOut = act ? (sh.hold ? 1 : Math.max(0, (d - sh.t) / 0.3))
        : sh.name === "stop" ? Math.max(0, (d - sh.t) / (0.35 * sh.rate)) : Math.max(0, (d - sh.t) / (0.4 * d));
      const want = sh.out ? 0 : Math.min(1, fadeOut);
      sh.w += (want - sh.w) * Math.min(1, dt * (sh.out ? 10 : 12));
      a.time = Math.min(sh.t, d - 1e-3);
      shotW = sh.w;
      if (sh.out && sh.w < 0.01) { a.setEffectiveWeight(0); this.shot = null; shotW = 0; }
      else a.setEffectiveWeight(shotW);
    }

    // Locomotion: idle, walk and run blend by actual ground speed.
    const run = A.run ? smooth(2.4, 3.8, v) : 0;
    const idle = 1 - smooth(0.08, 0.45, v);
    const target: Record<Loco, number> = { idle, run, walk: Math.max(0, 1 - idle - run) };
    const k = Math.min(1, dt * 10);
    for (const n of ["idle", "walk", "run"] as Loco[]) this.weights[n] += (target[n] - this.weights[n]) * k;
    const W = this.weights;
    // Feet match the ground: each loop plays at the speed actually travelled over its authored speed.
    const rw = THREE.MathUtils.clamp(v / s.walk, 0.6, 1.5), rr = THREE.MathUtils.clamp(v / s.run, 0.75, 1.3);
    const walkD = A.walk?.getClip().duration ?? 1, runD = A.run?.getClip().duration ?? 1;
    if (this.spec.phaseSync && A.walk && A.run) {
      // One shared phase, so walk and run blend with the feet in step. The phase advances at ground
      // speed over the blended stride (metres per cycle), so the feet keep pace through the blend
      // instead of each loop's own clamped rate (which skated between ~2.2 and 3.8 m/s).
      const moving = W.walk + W.run;
      const stride = moving > 1e-3 ? (W.walk * s.walk * walkD + W.run * s.run * runD) / moving : s.walk * walkD;
      const rate = THREE.MathUtils.clamp(v / stride, 0.6 / walkD, 2.0 / Math.min(walkD, runD));
      this.phase = (this.phase + dt * rate) % 1;
      A.walk.time = this.phase * walkD;
      A.run.time = this.phase * runD;
      if (W.idle > 0.98) this.phase = 0; // set off on the left foot
    } else {
      if (A.walk) A.walk.time = (A.walk.time + dt * rw) % walkD;
      if (A.run) A.run.time = (A.run.time + dt * rr) % runD;
    }
    if (A.idle) { this.idleTime += dt; A.idle.time = this.idleTime % A.idle.getClip().duration; }
    // Armed: the same loops with the gun carried, crossfaded in while the prop is out.
    const B = this.armedActions;
    this.armedW += ((armed && B.walk ? 1 : 0) - this.armedW) * Math.min(1, dt * 8);
    for (const n of ["idle", "walk", "run"] as Loco[]) {
      const b = B[n], a = A[n];
      if (b && a) b.time = a.time % b.getClip().duration;
    }
    const base = 1 - shotW;
    for (const n of ["idle", "walk", "run"] as Loco[]) {
      const share = B[n] ? this.armedW : 0;
      A[n]?.setEffectiveWeight(W[n] * base * (1 - share));
      B[n]?.setEffectiveWeight(W[n] * base * share);
    }
    this.mixer.update(dt);
    this.applyKick(dt);
    this.carryBox(dt, p.carrying ?? null);
  }

  /** Both arms round a box held against the stomach, over whatever the clip does with them. */
  private carryBox(dt: number, box: CarriedBox | null) {
    this.held.visible = Boolean(box);
    if (box) this.carry = { box, weight: this.carry?.weight ?? 0 };
    if (!this.carry) return;
    const c = this.carry;
    c.weight += (Number(Boolean(box)) - c.weight) * Math.min(1, dt * 10);
    if (!box && c.weight < 0.02) { this.carry = null; return; }
    this.arms ??= ([[1, "L"], [-1, "R"]] as const).flatMap(([s, side]) => {
      // GLTFLoader drops the dots from bone names.
      const [upper, fore, hand] = ["upper_arm", "forearm", "hand"].map((n) => this.root.getObjectByName(n + side) ?? this.root.getObjectByName(`${n}.${side}`));
      return upper && fore && hand ? [{ s, upper, fore, hand }] : [];
    });
    const { w, h, d } = c.box;
    this.held.position.set(0, this.spec.height * 0.58 - Math.max(0, h - 0.4) * 0.3, 0.2 + Math.min(d, 0.5) / 2);
    this.root.updateMatrixWorld(true);
    const at = (x: number, y: number, z: number) => this.root.localToWorld(new THREE.Vector3(x, y, z).add(this.held.position));
    for (const arm of this.arms) {
      const shoulder = arm.upper.getWorldPosition(new THREE.Vector3()), elbow = arm.fore.getWorldPosition(new THREE.Vector3()), wrist = arm.hand.getWorldPosition(new THREE.Vector3());
      const a = shoulder.distanceTo(elbow), b = elbow.distanceTo(wrist);
      const goal = at(arm.s * (Math.min(w, 0.62) / 2 + 0.03), -0.06, -0.06);
      const way = goal.clone().sub(shoulder), reach = THREE.MathUtils.clamp(way.length(), Math.abs(a - b) + 0.01, (a + b) * 0.995);
      way.normalize();
      // The elbow drops down and a little out.
      const bend = new THREE.Vector3(arm.s * 0.5, -1, -0.5).applyQuaternion(this.root.quaternion);
      bend.addScaledVector(way, -bend.dot(way)).normalize();
      const along = (a * a - b * b + reach * reach) / (2 * reach), off = Math.sqrt(Math.max(0, a * a - along * along));
      this.aim(arm.upper, arm.fore, shoulder.clone().addScaledVector(way, along).addScaledVector(bend, off), c.weight);
      this.aim(arm.fore, arm.hand, goal, c.weight);
    }
  }
  /** Turn a bone so its child points at a place. */
  private aim(bone: THREE.Object3D, child: THREE.Object3D, to: THREE.Vector3, weight: number) {
    const from = bone.getWorldPosition(new THREE.Vector3());
    const now = child.getWorldPosition(new THREE.Vector3()).sub(from).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(now, to.clone().sub(from).normalize());
    const world = turn.multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
    bone.quaternion.slerp(bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world), weight);
    bone.updateMatrixWorld(true);
  }

  /** Locomotion state (idle / walk / run), for tests and the debug readout. */
  get state() { return this.current; }
  /** The one-shot playing over locomotion (stop, turnL, turnR, or act:<name>), if any. */
  get oneShot() { return this.shot?.name ?? null; }
  /** Seconds into the playing one-shot, in game time (tests wait on this, not the wall clock). */
  get oneShotTime() { return this.shot?.t ?? null; }
  /** The current action has reached its last frame (a held aim is in place). */
  get actionDone() { const sh = this.shot; return !!sh && sh.name.startsWith("act:") && sh.t >= this.actions[sh.name]!.getClip().duration; }
  /** The hand prop (spec.prop) is out. */
  get armed() { return !!this.prop && this.armedFlag; }
}
