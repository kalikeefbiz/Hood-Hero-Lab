// Draws the player: a rigged model plus idle / walk / run clips, blended by the controller's
// motion and with foot speed matched to ground speed. Swap the character by passing a different
// AvatarSpec; nothing else changes.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { PlayerView } from "./controller";
import { Wardrobe, WARDROBE_SLOTS, bindToBody, firstSkinned, type BodyMasks, type Outfit } from "./wardrobe";

export interface AvatarSpec {
  /** Rigged model (GLB). */
  model: string;
  /** In-place clips on the same skeleton. `idle` may be the model's own first clip. */
  clips: { idle?: string; walk: string; run: string };
  /** Standing height in metres; the model is scaled to it. */
  height: number;
  /** Ground speed (m/s) each clip was authored at, to match feet to movement. */
  clipSpeed: { walk: number; run: number };
  /** Replace every material with this colour: marks a stand-in so nobody mistakes it for final art. */
  mannequin?: number;
  /** Extra yaw if the model's forward isn't +Z. */
  yawOffset?: number;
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

export class Avatar {
  readonly root = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Partial<Record<"idle" | "walk" | "run", THREE.AnimationAction>> = {};
  private current: "idle" | "walk" | "run" | null = null;
  ready: Promise<void>;
  loaded = false;
  private wardrobe: Wardrobe | null = null;
  private garments = new Map<string, Promise<THREE.Object3D | null>>();
  private wanted: Outfit | null = null;
  private dressing = Promise.resolve();
  private lift = 0;
  private units = 1;

  constructor(private spec: AvatarSpec, private loader: GLTFLoader, private url: (p: string) => string) {
    this.root.name = "player-avatar";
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
    const [g, walk, run, idle, headFile, skinTex, masks] = await Promise.all([
      file(s.model), pick(s.clips.walk), pick(s.clips.run), pick(s.clips.idle),
      s.head ? file(s.head) : null,
      s.skin && ktx2 ? ktx2.loadAsync(url(s.skin)).catch(() => null) : null,
      s.wardrobe ? fetch(url(s.wardrobe.masks)).then((r) => r.json() as Promise<BodyMasks>).catch(() => null) : null,
    ]);
    const model = g.scene;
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
    this.root.add(model);

    this.mixer = new THREE.AnimationMixer(model);
    const clip = (gl: { animations: THREE.AnimationClip[] } | null) => gl?.animations[0];
    const add = (name: "idle" | "walk" | "run", c: THREE.AnimationClip | undefined) => {
      if (!c) return;
      const a = this.mixer!.clipAction(c);
      a.enabled = true;
      a.setEffectiveWeight(0);
      a.play();
      this.actions[name] = a;
    };
    add("idle", clip(idle) ?? clip(g));
    add("walk", clip(walk));
    add("run", clip(run));
    this.loaded = true;
    this.setState("idle");
    this.actions.idle?.setEffectiveWeight(1);
  }

  private setState(next: "idle" | "walk" | "run") {
    if (!this.actions[next]) next = "walk";
    this.current = next;
  }

  /** Blend every clip's weight toward the current state (about 0.15 s), so changes never pop. */
  private blend(dt: number) {
    const k = Math.min(1, dt * 7);
    for (const [name, a] of Object.entries(this.actions) as ["idle" | "walk" | "run", THREE.AnimationAction][]) {
      const want = name === this.current ? 1 : 0;
      const w = a.getEffectiveWeight();
      a.setEffectiveWeight(Math.abs(want - w) < 0.01 ? want : w + (want - w) * k);
    }
  }

  /** Follow the controller. Call every frame. */
  update(dt: number, p: PlayerView) {
    this.root.position.set(p.x, this.lift, p.z);
    this.root.rotation.y = p.heading;
    if (!this.mixer) return;
    this.setState(p.motion);
    const s = this.spec.clipSpeed;
    const walk = this.actions.walk, run = this.actions.run;
    // Feet match the ground: scale the clip's playback to the speed actually travelled. The Round 5
    // clips were authored at 1.08 / 3.3 m/s; the player walks up to 1.6 and runs at 4.2.
    if (walk) walk.timeScale = p.motion === "walk" ? THREE.MathUtils.clamp(p.speed / s.walk, 0.5, 1.6) : 1;
    if (run) run.timeScale = p.motion === "run" ? THREE.MathUtils.clamp(p.speed / s.run, 0.7, 1.4) : 1;
    this.blend(dt);
    this.mixer.update(dt);
  }

  /** Which clip is playing (for tests and the debug readout). */
  get state() { return this.current; }
}
