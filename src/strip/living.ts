// The living Reservoir: Gemini's NPC simulation (src/sim) running on Claude's authored nav map and
// the campaign's World Clock V3, drawn in the strip scene through Gemini's AvatarAdapter with
// Claude's character asset registry. This file only connects things: it makes no NPC decisions.
// Who exists, where they are, what they're doing and whether they're out in public all come from
// LivingBlockSim, which reads Codex's authoritative queryGangWorld projection.
import type { StreetFight } from "../sim/streetTypes";
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { LivingBlockSim, extractSimSnapshot, reconcileSimFromCampaign, type CampaignRestoreResult } from "../sim";
import { AvatarAdapter, type AvatarAssetDescriptor, type AvatarPose } from "../render/AvatarAdapter";
import type { GameState } from "../core/GameState";
import { worldTime } from "../core/TimeSystem";
import type { AutonomousIntentionProposal } from "../sim/agency/types";
import type { InformationPropagationSnapshot } from "../sim/informationPropagation";
import { queryGangWorld } from "../systems/gang";
import { withSimulationSnapshot } from "../persistence/SimulationSnapshot";
import { edgeBlocked, RESERVOIR_NAV_MAP } from "./navMap";
import { LABEL_LAYER } from "./pins";
import type { Doing } from "./player/streetGesture";
import { numberOf, standing } from "./player/standing";
import { Avatar, type AvatarSpec, type CombatPose } from "./player/avatar";
import { onTheHunt } from "../systems/Chains";
import { openingObjective } from "./story/chains";
import { AstraAvatar, ASTRA_CAST } from "./player/astraAvatar";
import { stationPosts, type StationPost } from "./interiors/central";
import { officerName, type Officer } from "../systems/PoliceState";
import { NpcMoves } from "./player/npcMoves";
import type { PresenceSource } from "./previewSession";
import type { CarriedBox, Motion, PlayerView } from "./player/controller";
import { createCityCharacterAssets, LIKENESS_CHARACTERS } from "./characterAssets";
import { storyPostObligations } from "./storyPosts";
import { firearmState } from "../systems/Combat";
import { combatEngaged } from "../systems/CombatState";
import { createHandgunMesh } from "./weaponVisuals";
import { streetHeight } from "./centralMap";
import { startCrowd, type Body } from "./crowd";
import { gaze, type Onlooker } from "./attention";
import { hoodAt } from "./crowdLooks";
import { startOverheard, type Voice } from "./overheard";
import { geoDistrictToZoneId } from "../sim/blockDanger";
import { standing as nameIn, talkOf } from "../systems/StreetName";
import { fallFor } from "./player/wounded";

/** Draw settings for an approved rig from the registry. */
function specFor(id: string, assets: AvatarAssetDescriptor): AvatarSpec | null {
  if (!assets.usesApprovedModel || !assets.modelUrl || !assets.clips.walk || !assets.clips.run) return null;
  return {
    model: assets.modelUrl,
    clips: { idle: assets.clips.idle, walk: assets.clips.walk, run: assets.clips.run },
    height: assets.heightM ?? 1.8,
    clipSpeed: assets.clipSpeedMps ?? { walk: 1.4, run: 3.6 },
    phaseSync: LIKENESS_CHARACTERS.has(id),
  };
}

const motionOf = (p: AvatarPose): Motion => (p.clip === "run" ? "run" : p.clip === "walk" ? "walk" : "idle");

/** A plain stand-in person for NPCs without an approved model: clearly not final art. */
class PlaceholderPerson {
  readonly root = new THREE.Group();
  private t = 0;
  private mat: THREE.MeshStandardMaterial;
  private gun: THREE.Group;
  private recoil = 0;
  private pose: CombatPose = "none";
  private muzzleLocal = new THREE.Vector3(0, 0.055, 0.19);
  constructor(color: string) {
    const mat = (this.mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0x8a8f9c), 0.45), roughness: 0.75 }));
    const body = new THREE.Mesh(PlaceholderPerson.bodyGeo, mat);
    body.position.y = 0.72;
    const head = new THREE.Mesh(PlaceholderPerson.headGeo, mat);
    head.position.y = 1.58;
    // A small nose so you can read which way they face.
    const nose = new THREE.Mesh(PlaceholderPerson.noseGeo, mat);
    nose.position.set(0, 1.58, 0.15);
    this.gun = createHandgunMesh();
    this.gun.position.set(0.28, 1.12, 0.25);
    this.gun.visible = false;
    for (const m of [body, head, nose]) { m.castShadow = true; this.root.add(m); }
    this.root.add(this.gun);
  }
  // Shared by every stand-in: 20+ placeholders cost three geometries, not sixty.
  private static bodyGeo = new THREE.CapsuleGeometry(0.22, 1.0, 4, 10);
  private static headGeo = new THREE.SphereGeometry(0.14, 12, 10);
  private static noseGeo = new THREE.BoxGeometry(0.06, 0.05, 0.1);
  setWeaponDrawn(drawn: boolean) { this.gun.visible = drawn; }
  setCombatPose(pose: CombatPose) {
    this.pose = pose;
    this.gun.position.set(0.26, pose === "aim" ? 1.28 : 1.04, pose === "aim" ? 0.36 : 0.22);
    this.gun.rotation.x = pose === "aim" ? 0 : 0.35;
  }
  triggerRecoil() { this.recoil = 0.18; }
  triggerReload() { this.recoil = 0.35; }
  muzzleWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    if (this.gun.visible) {
      this.gun.updateWorldMatrix(true, false);
      return out.copy(this.muzzleLocal).applyMatrix4(this.gun.matrixWorld);
    }
    const h = this.root.rotation.y;
    return out.set(this.root.position.x + Math.sin(h) * 0.45, 1.28, this.root.position.z + Math.cos(h) * 0.45);
  }
  update(dt: number, p: { x: number; z: number; heading: number; motion: Motion; speed: number }) {
    this.root.position.set(p.x, 0, p.z);
    this.root.rotation.y = p.heading;
    // Walking reads as a gentle bob; idle stands still. No fake limb animation.
    this.t += dt * (p.motion === "idle" ? 0 : 6 + p.speed * 2);
    this.root.position.y = p.motion === "idle" ? 0 : Math.abs(Math.sin(this.t)) * 0.05;
    if (this.recoil > 0) {
      this.recoil = Math.max(0, this.recoil - dt);
      const kick = Math.sin((this.recoil / 0.18) * Math.PI);
      this.gun.rotation.x = (this.pose === "aim" ? 0 : 0.35) - kick * 0.4;
    }
  }
  dispose() { this.mat.dispose(); }
}

/** Name tags show for the nearest few people within this range, never stacked on each other. */
const TAG_RANGE = 14, MAX_TAGS = 3, TAG_PX = 22;

/** Name tag over an NPC's head, shown when the player is close. Stand-ins get a slightly tinted tag. */
function nameTag(text: string, temporary: boolean) {
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const font = "600 26px system-ui, sans-serif";
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 28;
  c.height = 44;
  g.font = font;
  g.fillStyle = temporary ? "rgba(40,36,60,0.82)" : "rgba(12,13,17,0.82)";
  g.beginPath(); g.roundRect(0, 0, c.width, c.height, 20); g.fill();
  g.fillStyle = "#f4f2ec"; g.textBaseline = "middle"; g.textAlign = "center";
  g.fillText(text, c.width / 2, c.height / 2 + 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: false, transparent: true }));
  s.renderOrder = 997;
  s.layers.set(LABEL_LAYER);
  s.userData.aspect = c.width / c.height;
  return s;
}

export interface LivingHost {
  lotWitness?: string | null;
  patrolProof?: boolean;
  scene: THREE.Scene;
  loader: GLTFLoader;
  url: (p: string) => string;
  /** The campaign the sim reads (always the current one: the session replaces it on every change). */
  state: () => GameState;
  /** Bumps whenever gameplay commits a change the simulation should see. */
  revision: () => number;
  /**
   * Hand the engine what the simulation produced since last time: NPC intentions to validate and
   * resolve, and the rumor state to copy into the campaign's channels. The engine decides; the
   * host only delivers. Omitted in tests that only watch people move.
   */
  settle?: (proposals: readonly AutonomousIntentionProposal[], info: InformationPropagationSnapshot) => void;
  /** Passersby on the sidewalks (crowd.ts): a fixed number, or null to follow what the phone manages. Omitted: none. */
  crowd?: number | null;
}

/** Jewelry that is part of the story: it is on its owner only while the campaign says they have it. */
const STORY_JEWELRY = [{ owner: "mega", piece: "mega-chain", property: "chains" }] as const;

/**
 * Approved people the simulation doesn't have on the street yet: they stand where they belong, with a name over their
 * head and nothing to say. Where gameplay has a record of them, `id` is its id: they stand at the place it gives them
 * (src/board/people.ts), and leave if it says they are locked up, in hospital or dead.
 */
export const BYSTANDERS = [
  // Mega's girlfriend, out front of Southside Towers where he posts up.
  { id: "sy", name: "Sy", x: 41.5, z: 209.7, facing: Math.PI + 0.35 },
  // The Angels: Pablo outside Rio Gabriel Auto Repair, and their street contact by the courtyard apartments.
  { id: "pablo", name: "Pablo", x: 248.6, z: 1.1, facing: 0.15 },
  { id: "contact-angels", name: "Marisol", x: 224.6, z: 47.8, facing: -0.35 },
  // The Blips' and Mudgang's contacts, on opposite ends of the Nawf: out front of the Projects, and by the Court's gate.
  { id: "contact-blips", name: "Zaire", x: -61, z: -260.6, facing: 0.1 },
  { id: "contact-muds", name: "Imani", x: -17.2, z: -150.2, facing: Math.PI - 0.15 },
  // Back Street on its own ground: the young ones by the Court, Marty and Big Ro at the Towers, Junebug and Scoot at
  // the Lot, and Catfish outside the liquor store.
  { id: "lil-vell", name: "Lil Vell", x: 45.6, z: 256.3, facing: Math.PI / 2 + 0.5 },
  { id: "peso", name: "Peso", x: 47.1, z: 256.9, facing: Math.PI - 0.1 },
  { id: "deuce-nine", name: "Deuce Nine", x: 47.6, z: 255.4, facing: -Math.PI / 2 - 0.2 },
  { id: "marty", name: "Marty", x: 34.6, z: 209.6, facing: Math.PI - 0.5 },
  { id: "big-ro", name: "Big Ro", x: 33.1, z: 209.2, facing: Math.PI / 2 + 0.7 },
  { id: "junebug", name: "Junebug", x: 93.4, z: 256.6, facing: Math.PI - 0.5 },
  { id: "scoot", name: "Scoot", x: 91.9, z: 256.0, facing: Math.PI / 2 + 0.4 },
  { id: "catfish", name: "Catfish", x: 55, z: 304.4, facing: Math.PI + 0.2 },
  // More Angels: Nico and Rafa by the mural, Beto toward the liquor store, Tomas outside El Pueblo Market.
  { id: "ga-nico", name: "Nico", x: 226.0, z: 1.6, facing: 0.6 },
  { id: "ga-rafa", name: "Rafa", x: 227.4, z: 2.0, facing: -0.6 },
  { id: "ga-beto", name: "Beto", x: 236.2, z: 1.7, facing: 0.1 },
  { id: "ga-tomas", name: "Tomas", x: 223.3, z: -42.0, facing: -0.2 },
  // More Blips by the Projects with Zaire, and up on Nawf Avenue.
  { id: "blips-keel", name: "Keel", x: -62.5, z: -259.9, facing: Math.PI / 2 + 0.3 },
  { id: "blips-dice", name: "Dice", x: -61, z: -258.9, facing: Math.PI + 0.2 },
  { id: "blips-wood", name: "Wood", x: -64.3, z: -307.6, facing: 0.8 },
  { id: "blips-vern", name: "Vern", x: -62.7, z: -307.1, facing: -0.8 },
  // More Mudgang by the Court's gate with Imani, and on the stoops of Freeman Boulevard behind it.
  { id: "muds-rell", name: "Rell", x: -15.6, z: -150.9, facing: -Math.PI / 2 },
  { id: "muds-flick", name: "Flick", x: -16.7, z: -151.9, facing: 0.1 },
  { id: "muds-banks", name: "Banks", x: -18.2, z: -168.7, facing: 0.6 },
  { id: "muds-sway", name: "Sway", x: -16.7, z: -168.2, facing: -0.7 },
  // Neighbors, in nobody's gang. Several share a face with each other or with somebody above, so those are
  // kept too far apart to be seen together (cityPeople.test.ts has the list). The Reservoir's:
  { id: "walt", name: "Walt", x: -3.2, z: 45.9, facing: 0.2 },
  { id: "tone", name: "Tone", x: -4.3, z: -94, facing: 0.25 },
  { id: "corey", name: "Corey", x: -12, z: 90.5, facing: -0.3 },
  // The Southside's.
  { id: "otis", name: "Otis", x: 43.6, z: 146.6, facing: -0.3 },
  { id: "lamont", name: "Lamont", x: 125, z: 146.6, facing: 0.3 },
  { id: "junie", name: "Junie", x: 103, z: 258, facing: Math.PI + 0.3 },
  { id: "vince", name: "Vince", x: 127.6, z: 306.2, facing: Math.PI - 0.3 },
  { id: "cliff", name: "Cliff", x: 91, z: 308.6, facing: Math.PI + 0.4 },
  { id: "tasha", name: "Tasha", x: 22.6, z: 305.9, facing: Math.PI - 0.3 },
  // Rio Gabriel's.
  { id: "nadine", name: "Nadine", x: 254, z: 16, facing: Math.PI + 0.3 },
  { id: "lex", name: "Lex", x: 243, z: 59.9, facing: Math.PI - 0.2 },
  { id: "rico", name: "Rico", x: 217.3, z: -94.5, facing: 0.2 },
  { id: "bianca", name: "Bianca", x: 246.6, z: -43, facing: -0.3 },
  // The police aren't here: they walk their beats (src/sim/police.ts, drawn below).
  // Not here: Loco and Panic, who are in prison when the game opens.
] as const;
/** Someone out on the street who isn't the simulation's, by id or by name (`?meet=`). */
export const bystander = (who: string) => BYSTANDERS.find((b) => b.id === who || b.name.toLowerCase() === who || b.name.toLowerCase().endsWith(` ${who}`));

/** People are drawn within VISIBLE metres of the player and let go of (memory included) past FORGET. */
const VISIBLE = 70, FORGET = 95;
/** Bodies on the ground at once, and how long one stays before it can be gone the next time nobody is looking, in seconds. */
const MAX_DOWN = 5, TAKEN = { hurt: 25, dead: 75 };
/** How long somebody who was shot and walked off is hurting, in seconds from as bad as it gets. */
const HEALS = 240;
/** People this near the start are loaded before play begins. */
const FIRST = 28;
/** Closer than NEAR metres to the camera: full detail, for at most MAX_NEAR people. Past MIDDLE: the far version. */
const NEAR = 9, MIDDLE = 26, MAX_NEAR = 6, SHADOWS = 22;

/** How often (real seconds) the simulation's proposals and rumors are handed to the engine. */
const SETTLE_EVERY = 8;
/** At most this many NPC intentions per hand-off; each resolution copies the campaign once. */
const SETTLE_MAX = 12;

export interface Staged { x: number; z: number; heading: number; speed: number; name?: string; carrying?: CarriedBox | null; /** In a seat: drawn this much lower, in metres. */ sunk?: number; /** What their hands are doing. */ does?: Doing }

interface Figure {
  draw: Avatar | AstraAvatar | PlaceholderPerson; tag: THREE.Sprite; temporary: boolean;
  /** Heroes use the action moves by themselves. */
  moves: NpcMoves | null;
  last: { x: number; z: number };
  /** How far they are drawn from the simulation's spot for them, when others stand on the same one. */
  aside: { x: number; z: number };
  /** Within drawing range of the player, on camera or not. */
  near: boolean;
}

export function startLiving(host: LivingHost) {
  // Restore the saved checkpoint when it is still valid for this campaign minute, otherwise rebuild
  // deterministically from the authoritative roster (Gemini's reconcile; never mutates the game).
  const boot: CampaignRestoreResult = reconcileSimFromCampaign(host.state(), { navMap: RESERVOIR_NAV_MAP });
  const sim: LivingBlockSim = boot.sim;
  const assets = createCityCharacterAssets();
  const adapter = new AvatarAdapter(assets);
  const figures = new Map<string, Figure>();
  let seenRevision = host.revision();
  let lastSync = { revision: seenRevision, day: host.state().day };
  let settleTimer = 0;

  /** Re-read who exists, their status, relationships and new world events from gameplay. */
  function sync() {
    const state = host.state();
    const world = queryGangWorld(state, undefined, sim.getEventCursor() ?? undefined);
    sim.syncCampaignState(world, { setMemberIds: state.crew.members });
    // Who exists can change on a sync, so the authored meeting-place windows are re-read too.
    sim.setNarrativeObligations(storyPostObligations(sim.profiles, state));
    lastSync = { revision: host.revision(), day: state.day };
  }
  // At boot the simulation has already picked everyone's first move; let the people with an
  // authored meeting-place window choose again now that it's known.
  const posts = storyPostObligations(sim.profiles, host.state());
  sim.setNarrativeObligations(posts);
  for (const id of new Set(posts.map((o) => o.characterId))) sim.evaluateNpcAgencyNow(id);

  /** On-duty officers who are drawn now. Kept across a shift change until nobody is looking. */
  const beat = new Map<string, Officer>();
  const station = new Map<string, StationPost>();
  let shiftSeconds = 0;
  const lookFor = (id: string): string => {
    const post = station.get(id);
    if (post) return ASTRA_CAST[post.look] ? post.look : "resident-reservoir";
    return beat.get(id)?.appearance ?? id;
  };
  /** The officers to draw. One going on or off shift doesn't pop in or out in front of the player. */
  function policePoses(officers: readonly Officer[], player: { x: number; z: number }, dt: number): AvatarPose[] {
    for (const o of officers) {
      const out = o.duty !== "off" && o.duty !== "injured";
      const watched = dt > 0 && Math.hypot(o.x - player.x, o.z - player.z) < 45 && seen(o.x, o.z);
      if (out ? beat.has(o.id) || !watched : beat.has(o.id) && watched) beat.set(o.id, o);
      else beat.delete(o.id);
    }
    return [...beat.values()].map((o): AvatarPose => {
      const clip = o.speed > 2.2 ? "run" : o.speed > 0.1 ? "walk" : "idle";
      return { id: o.id, displayName: officerName(o), isCanonical: false, isTemporaryVisual: false, temporaryVisualLabel: null,
        x: o.x, y: 0, z: o.z, facing: o.heading, speed: o.speed, locomotion: clip, clip, activity: "post_up",
        destinationLabel: "", accentColor: "#94a3b8", inView: true, assets: { modelUrl: null, clips: {}, usesApprovedModel: true } };
    });
  }

  function figureFor(p: AvatarPose): Figure {
    let f = figures.get(p.id);
    if (f) return f;
    // Characters rebuilt on Astra's body (owner 2026-12-18) replace their canonical-skeleton models.
    const astra = ASTRA_CAST[lookFor(p.id)];
    const spec = astra ? null : specFor(p.id, p.assets);
    const draw = astra ? new AstraAvatar(astra, host.loader, host.url)
      : spec ? new Avatar(spec, host.loader, host.url) : new PlaceholderPerson(p.accentColor);
    draw.root.name = `npc:${p.id}`;
    const tag = nameTag(p.displayName, p.isTemporaryVisual);
    tag.name = `tag:${p.id}`;
    host.scene.add(draw.root, tag);
    f = { draw, tag, temporary: p.isTemporaryVisual, moves: astra?.hero ? new NpcMoves() : null, last: { x: p.x, z: p.z }, aside: { x: 0, z: 0 }, near: true };
    figures.set(p.id, f);
    return f;
  }

  /** Someone left public life (arrested, hospitalized, laying low, dead): take them off the street. */
  function dropFigure(id: string) {
    const f = figures.get(id);
    if (!f) return;
    host.scene.remove(f.draw.root);
    dropTag(f);
    if (!(f.draw instanceof Avatar)) f.draw.dispose();
    figures.delete(id);
  }

  function dropTag(f: Figure) {
    host.scene.remove(f.tag);
    f.tag.material.map?.dispose();
    f.tag.material.dispose();
  }

  // ------------------------------------------------------------ shot
  /** Everybody lying on the ground, oldest first: the same body they were walking around in. */
  const down: { id: string; avatar: AstraAvatar | null; root: THREE.Object3D; x: number; z: number; age: number; died: boolean }[] = [];
  /** Who is hurt and still on their feet, 0 to 1. Only for how they move: what it did to them is gameplay's. */
  const wounds = new Map<string, number>();
  const bodyOf = (id: string) => {
    const f = figures.get(id)?.draw;
    return f instanceof AstraAvatar ? f : crowd?.walkers.find((w) => w.id === id)?.avatar ?? null;
  };
  /** A round hit somebody and they are still standing. `push`: the way it was travelling. */
  function shot(id: string, push: { x: number; z: number }, head: boolean, hurt: number) {
    wounds.set(id, hurt);
    bodyOf(id)?.takeHit(push, head);
  }
  const hurtOf = (id: string) => wounds.get(id) ?? 0;
  /** They go down where they are, and stay there. */
  function fall(id: string, push: { x: number; z: number }, head: boolean, died: boolean) {
    const f = figures.get(id);
    let avatar = bodyOf(id);
    wounds.delete(id);
    if (f?.draw instanceof Avatar) {
      // Flacco and Mr. Lewis are still on the older skeleton, which has no fall: they go over stiff, as themselves.
      dropTag(f); figures.delete(id);
      const { root } = f.draw;
      root.rotation.order = "YXZ";
      down.push({ id, avatar: null, root, x: root.position.x, z: root.position.z, age: 0, died });
      return;
    }
    if (f && !avatar) {
      // No look of their own yet: one of the neighbours' bodies, not a stand-in shape.
      const from = f.draw.root;
      avatar = new AstraAvatar(ASTRA_CAST["resident-reservoir"]!, host.loader, host.url);
      avatar.root.position.copy(from.position);
      host.scene.add(avatar.root);
      avatar.ready.catch(() => {});
    }
    if (!avatar) return;
    if (f) { dropTag(f); figures.delete(id); } else crowd?.handOver(id);
    const { x, z } = avatar.root.position, h = avatar.facing, clear = (a: number, far: number) => !edgeBlocked(x, z, x + Math.sin(a) * far, z + Math.cos(a) * far, 0.15);
    let way = fallFor(died, head, push, h), mirror = numberOf(id) % 2 === 1;
    // No falling through a wall: down on the spot instead, and toward the side with room.
    if ((way === "back" && !clear(h + Math.PI, 1.5)) || (way === "front" && !clear(h, 1.7))) way = "crumple";
    if ((way === "crumple" || way === "curl") && !clear(h + (mirror ? Math.PI / 2 : -Math.PI / 2), 1.1)) mirror = !mirror;
    avatar.goDown(way, mirror);
    down.push({ id, avatar, root: avatar.root, x, z, age: 0, died });
    while (down.length > MAX_DOWN) away(0);
  }
  function away(i: number) { const d = down.splice(i, 1)[0]; d?.root.removeFromParent(); d?.avatar?.dispose(); }
  const clearDown = () => { while (down.length) away(0); wounds.clear(); };
  function keepDown(dt: number, player: Body, eye: THREE.Vector3) {
    for (const [id, hurt] of wounds) { if (hurt <= dt / HEALS) wounds.delete(id); else wounds.set(id, hurt - dt / HEALS); }
    for (let i = down.length - 1; i >= 0; i--) {
      const d = down[i]!, far = Math.hypot(d.x - player.x, d.z - player.z);
      d.age += dt;
      if (far > FORGET || (d.age > (d.died ? TAKEN.dead : TAKEN.hurt) && far > 6 && !seen(d.x, d.z))) { away(i); continue; }
      if (!d.avatar) { const k = Math.min(1, d.age / 0.75) ** 2; d.root.rotation.x = (-k * Math.PI) / 2; d.root.position.y = streetHeight(d.x, d.z) + 0.13 * k; continue; }
      cast.push({ avatar: d.avatar, pose: { x: d.x, z: d.z, heading: 0, speed: 0, motion: "idle", nearby: [] }, d: Math.hypot(d.x - eye.x, d.z - eye.z), always: d.age < 3, who: null });
    }
  }

  /** Presence for Codex's location API: who the sim has standing at a place right now. */
  const presence: PresenceSource = {
    peopleAt: (locationId) => sim.peopleHere(locationId).map((p) => p.characterId),
  };

  /** In a fight, off to somewhere across a fence: a hero goes over it. True while they are doing it. */
  function goOver(id: string, to?: { x: number; z: number }): boolean {
    const f = figures.get(id), npc = sim.getNpc(id);
    if (!f?.moves || !npc || !f.near) return false;
    return f.moves.busy || Boolean(to && f.moves.tryOver(npc, to, npc.speed));
  }
  /** Someone started to reload: a hero gets down for it. */
  const reloading = (id: string) => figures.get(id)?.moves?.down(1.4);

  /** While someone is going over a fence, that move says where they are; then the simulation takes over again. */
  const crossing = new Map<string, PlayerView>();
  const over = (id: string) => crossing.get(id);
  function advanceCrossings(dt: number) {
    crossing.clear();
    for (const [id, f] of figures) {
      if (!f.moves) continue;
      const npc = sim.getNpc(id);
      const view = f.moves.advance(dt);
      if (!npc) continue;
      if (view) {
        npc.x = npc.prevX = view.x; npc.z = npc.prevZ = view.z;
        npc.facing = npc.prevFacing = view.heading;
        npc.blockedTicks = 0;
        crossing.set(id, view);
      } else if (f.moves.astray && npc.goal.activity !== "combat_engage") {
        // The fight left them in somebody's yard: back over the fence between them and their route.
        const next = sim.navIndex.nodeById.get(npc.path[npc.pathIndex] ?? "");
        if (next && Math.hypot(next.x - npc.x, next.z - npc.z) > 0.6) f.moves.tryOver(npc, next, npc.speed);
        else f.moves.astray = false;
      }
    }
  }

  const isOut = (id: string) => (host.state().characters[id]?.status ?? "active") === "active" && !sim.getNpc(id);
  const bystanders = BYSTANDERS.map((b): AvatarPose => ({
    id: b.id, displayName: b.name, isCanonical: false, isTemporaryVisual: false, temporaryVisualLabel: null,
    x: b.x, y: 0, z: b.z, facing: b.facing, speed: 0, locomotion: "idle", clip: "idle", activity: "post_up",
    destinationLabel: "", accentColor: "#94a3b8", inView: true, assets: { modelUrl: null, clips: {}, usesApprovedModel: true },
  }));
  /** People a story scene is moving around right now (stage below). */
  const staged = new Map<string, Staged>();
  /** What somebody has on their head that their own model doesn't come with. */
  const hats = new Map<string, THREE.Object3D>();
  function pinStaged() {
    for (const [id, s] of staged) {
      const npc = sim.getNpc(id);
      if (!npc) continue;
      npc.x = npc.prevX = s.x; npc.z = npc.prevZ = s.z;
      npc.facing = npc.prevFacing = s.heading;
      npc.blockedTicks = 0;
      npc.isIndoors = false; // a scene can call on someone who is home in bed
    }
  }
  const asStaged = (s: Staged) => {
    const pace = s.speed > 2.2 ? "run" as const : s.speed > 0.05 ? "walk" as const : "idle" as const;
    return { x: s.x, z: s.z, facing: s.heading, speed: s.speed, locomotion: pace, clip: pace };
  };
  const stagedPoses = (poses: AvatarPose[]): AvatarPose[] => {
    if (!staged.size) return poses;
    const here = new Set(poses.map((p) => p.id));
    return [
      ...poses.map((p) => { const s = staged.get(p.id); return s ? { ...p, ...asStaged(s) } : p; }),
      ...[...staged].filter(([id, s]) => s.name && !here.has(id)).map(([id, s]): AvatarPose => ({
        id, displayName: s.name!, isCanonical: false, isTemporaryVisual: false, temporaryVisualLabel: null, y: 0, activity: "post_up",
        destinationLabel: "", accentColor: "#94a3b8", inView: true, assets: { modelUrl: null, clips: {}, usesApprovedModel: true }, ...asStaged(s),
      })),
    ];
  };
  /** The player's own fistfight (story/street.ts), for people nearby to watch or walk round. */
  let playerFight: StreetFight | null = null;
  const setFight = (f: StreetFight | null) => { playerFight = f; };
  /** Shots in a street encounter that isn't one of gameplay's shootouts (story/street.ts): people get away from here. */
  let gunfire: Body | null = null;
  const setGunfire = (at: Body | null) => { gunfire = at; sim.gunsOut = at !== null; };
  const crowd = host.crowd === undefined ? null : startCrowd(host.scene, host.loader, host.url, (dt, at) => sim.stepStreetCrowd(dt, { ...at, fight: playerFight }), host.crowd, () => sim.getStreetCrowd().getBalls(), (id) => sim.getStreetCrowd().isHeld(id));

  // ------------------------------------------------------------ who is drawn, and how well
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.6);
  const seen = (x: number, z: number) => { ball.center.set(x, 1 + streetHeight(x, z), z); return frustum.intersectsSphere(ball); };
  /** Everyone on Astra's body this frame, with how to pose them; drawn nearest first. */
  const cast: { avatar: AstraAvatar; pose: PlayerView; d: number; always: boolean; who: (Onlooker & { id: string; named: boolean; mate?: string }) | null }[] = [];
  const owed = new WeakMap<AstraAvatar, number>();
  let turn = 0;
  function drawCast(dt: number) {
    turn++;
    cast.sort((a, b) => a.d - b.d);
    let close = 0;
    cast.forEach(({ avatar, pose, d, always }, i) => {
      const { root } = avatar, on = seen(pose.x, pose.z);
      // Just off camera they still throw a shadow into the picture.
      root.visible = on || d < 7;
      const due = (owed.get(avatar) ?? 0) + dt;
      if (!root.visible && !always) {
        root.position.set(pose.x, streetHeight(pose.x, pose.z) - avatar.sunk, pose.z);
        if (due > 0.5) avatar.place();
        owed.set(avatar, due);
        return;
      }
      // A little further out before stepping down than before stepping up, so nobody flickers between two versions.
      const now = avatar.level, keep = 1.15;
      let lod = d < NEAR * (now === 0 ? keep : 1) ? 0 : d < MIDDLE * (now < 2 ? keep : 1) ? 1 : 2;
      if (lod === 0 && ++close > MAX_NEAR) lod = 1;
      avatar.setLevel(lod, d < SHADOWS);
      // Far people are posed every second or fourth frame, in turns; their steps are too small to tell.
      const every = always || d < 14 ? 1 : d < 30 ? 2 : 4;
      if (dt > 0 && (turn + i) % every) {
        root.position.x = pose.x; root.position.z = pose.z;
        owed.set(avatar, due);
        return;
      }
      owed.set(avatar, 0);
      avatar.update(Math.min(due, 0.2), pose);
      root.position.y = streetHeight(pose.x, pose.z) - avatar.sunk;
    });
    cast.length = 0;
  }

  /**
   * The simulation stands everyone who is at a door or a stoop on one point. They are drawn round that point instead,
   * facing in, so a household reads as a group of people and not one body with five faces.
   */
  const spots = new Map<string, AvatarPose[]>();
  const besides = new Map<string, { x: number; z: number; facing: number }>();
  function standApart(poses: readonly AvatarPose[]) {
    spots.clear(); besides.clear();
    for (const p of poses) {
      if (p.speed > 0.05) continue;
      const key = `${Math.round(p.x)},${Math.round(p.z)}`;
      const here = spots.get(key);
      if (here) here.push(p); else spots.set(key, [p]);
    }
    for (const group of spots.values()) {
      if (group.length < 2) continue;
      const r = Math.max(0.55, group.length * 0.14);
      let place = 0;
      for (const p of group.sort((a, b) => (a.id < b.id ? -1 : 1))) {
        // Round the point, skipping places a wall or fence cuts off.
        for (let tries = 0; tries < group.length * 2; tries++, place++) {
          const ring = r * (1 + Math.floor(place / group.length) * 0.9), a = ((place % group.length) / group.length) * Math.PI * 2 + p.facing;
          const x = Math.sin(a) * ring, z = Math.cos(a) * ring;
          if (edgeBlocked(p.x, p.z, p.x + x, p.z + z, 0.25)) continue;
          besides.set(p.id, { x, z, facing: Math.atan2(-x, -z) });
          place++;
          break;
        }
      }
    }
  }

  /** Everybody on their feet with nothing going on, and who each is standing with: the nearest within arm's reach or so. */
  const around: { id: string; x: number; z: number; who: number }[] = [];
  const mateOf = (id: string, x: number, z: number) => {
    let best: (typeof around)[number] | null = null, near = 2.4;
    for (const o of around) {
      const d = o.id === id ? Infinity : Math.hypot(o.x - x, o.z - z);
      if (d < near) { near = d; best = o; }
    }
    return best;
  };
  let clock = 0;

  // ------------------------------------------------------------ eyes and voices
  const overheard = startOverheard(host.scene, streetHeight), voices = new Map<string, Voice>();
  /** A card, a fight or a story scene has the player: nobody talks over it. */
  let quiet = false;
  const hush = (on: boolean) => { quiet = on; };
  const clear = (ax: number, az: number, bx: number, bz: number) => !edgeBlocked(ax, az, bx, bz, 0.05);
  /** What this hood has on the player, looked up once a second. */
  let hood: ReturnType<typeof hoodAt> = null, name = { known: false, love: 0, hard: 0, foul: 0 }, deed: { deed: NonNullable<ReturnType<typeof talkOf>>["deed"]; key: string } | null = null, news = false, ask = 0;
  const was = { x: 0, z: 0, speed: 0 };
  const ABROAD = new Set(["talk", "listen"]);
  /** Gives everyone close by somewhere to look, and lets the player catch what people are saying. */
  function notice(dt: number, player: Body, state: GameState, unitsPerPx: number, ground: Body | null) {
    if (dt > 0) {
      const step = Math.hypot(player.x - was.x, player.z - was.z) / dt;
      was.speed += ((step < 12 ? step : 0) - was.speed) * Math.min(1, dt * 8);
    }
    was.x = player.x; was.z = player.z;
    const time = worldTime(state);
    if ((ask -= dt) <= 0) {
      ask = 1;
      hood = hoodAt(player.x, player.z);
      const zone = hood && geoDistrictToZoneId(hood) as typeof hood, talk = zone ? talkOf(state, zone) : null;
      name = zone ? nameIn(state, zone) : { known: false, love: 0, hard: 0, foul: 0 };
      deed = talk ? { deed: talk.deed, key: `${talk.deed}:${state.day}` } : null;
      const now = state.day * 1440 + time.minuteOfDay;
      news = sim.getSituationRecords().some((o) => o.hood === hood && o.outcome === "hands" && o.endedDay !== null && now - (o.endedDay * 1440 + (o.endedMinute ?? 0)) > 30 && now - (o.endedDay * 1440 + (o.endedMinute ?? 0)) < 1440);
    }
    const argument = sim.getActiveSituation(), heated = argument && (argument.isPhysical || argument.phase === "escalating" || argument.phase === "climax") ? argument : null;
    const own = state.characters[state.playerId], gun = gunfire !== null || (own ? firearmState(own).drawn : false);
    // Somebody just went down: nobody near chats on, and they look over there.
    const body = down.find((d) => d.age < 90 && Math.hypot(d.x - player.x, d.z - player.z) < 25) ?? null;
    voices.clear();
    for (const c of cast) {
      const w = c.who;
      if (!w || Math.hypot(w.x - player.x, w.z - player.z) > 20) continue;
      const kind = c.pose.street?.does?.kind;
      voices.set(w.id, { id: w.id, x: c.pose.x, z: c.pose.z, kind: w.kind, named: w.named, top: c.pose.street?.seat ? 1.55 : w.named ? 2.15 : 2.02, talks: kind !== undefined && ABROAD.has(kind), mate: w.mate, moving: c.pose.speed > 0.1 });
    }
    overheard.step(dt, unitsPerPx, voices, { player: { x: player.x, z: player.z, speed: was.speed }, hour: time.minuteOfDay / 60, hood, deed, news, argument, clear, seen, quiet: quiet || playerFight !== null || gun || body !== null });
    const scene = { player: { x: player.x, z: player.z, speed: was.speed }, gun, trouble: ground ?? (playerFight ? null : heated) ?? body, name };
    for (const c of cast) {
      const w = c.who;
      // Nobody further off than this can be seen to look at anything.
      if (!w || c.d > 18 || c.always) continue;
      const role = overheard.role(w.id), talk = role ? overheard.talking! : null, other = talk ? voices.get(talk.a === w.id ? talk.b : talk.a) ?? null : w.mate ? voices.get(w.mate) ?? null : null;
      const does = c.pose.street?.does;
      const street = role && c.pose.speed < 0.1 && (!does || ABROAD.has(does.kind)) ? { street: { ...c.pose.street, does: role === "talk" ? { kind: "talk" as const, speaks: true } : { kind: "listen" as const } } } : null;
      const eyes = gaze(w, scene, clock, other);
      if (street || eyes) c.pose = { ...c.pose, ...street, ...(eyes ? { eyes } : {}) };
    }
  }

  const tmp = new THREE.Vector3();
  const live = new Set<string>();
  const tagCandidates: { f: Figure; d: number; x: number; z: number }[] = [];
  const shownTags: { x: number; y: number; w: number }[] = [];
  function update(dt: number, player: { x: number; z: number }, camera: THREE.PerspectiveCamera) {
    const state = host.state();
    seenRevision = host.revision();
    if (seenRevision !== lastSync.revision || state.day !== lastSync.day) sync();
    sim.setPlayerContext({ x: player.x, z: player.z });
    // Full-rate simulation while any NPC is near enough to be seen; 1 Hz in the background.
    let nearest = Infinity;
    for (const n of sim.getNpcs()) nearest = Math.min(nearest, Math.hypot(n.x - player.x, n.z - player.z));
    sim.setCameraInArea(nearest < 60);
    const alpha = sim.updateWithClock(dt, worldTime(state));
    advanceCrossings(dt);
    pinStaged();
    settleTimer += dt;
    if (host.settle && settleTimer >= SETTLE_EVERY) {
      settleTimer = 0;
      // Intentions left over beyond the cap are dropped, not queued: they describe a moment that
      // has passed, and the simulation proposes again from where people are now.
      const proposals = sim.drainAutonomousProposals().slice(0, SETTLE_MAX);
      host.settle(proposals, sim.getInformationPropagation().serialize());
    }
    const police = host.crowd === undefined ? undefined : sim.stepPatrol(host.state(),player,!!host.patrolProof);
    const poses = stagedPoses([...adapter.sync(sim, alpha), ...bystanders.filter((b) => isOut(b.id))]);
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()));
    const driver = police?.calls.find(c => c.contact?.trip)?.primary;
    // Sandbox only. Hold the post until a real handoff takes over.
    if (host.lotWitness && police) {
      const unit = police.officers.find(o => o.unit === (host.lotWitness === "direct" ? "SO-2D" : "SO-1D"));
      if (unit?.duty === "patrol" && !unit.watch) {
        Object.assign(unit, { x: 102, z: 256.6, heading: -Math.PI / 2, speed: 0, route: [], stalled: 0 });
      } else if (unit?.watch || unit?.assignment) host.lotWitness = null;
    }
    for (const pose of policePoses(police?.officers ?? [], player, dt))
      if (pose.id !== driver) poses.push(pose);
    standApart(poses.filter((p) => !staged.has(p.id) && !p.act?.seat && p.act?.kind !== "watch" && p.act?.kind !== "backoff"));
    station.clear();
    shiftSeconds += dt;
    for (const post of stationPosts(state, player.x, player.z, shiftSeconds)) {
      station.set(post.key,post);
      const clip=post.motion;
      poses.push({id:post.key, x:post.x, z:post.z, y:0, facing:post.heading, speed:post.speed, clip, locomotion:clip,
        displayName:"", isCanonical:false, isTemporaryVisual:false, temporaryVisualLabel:null, activity:"post_up",
        destinationLabel:"", accentColor:"#94a3b8", inView:true, assets:{modelUrl:null,clips:{},usesApprovedModel:true}});
    }
    const eye = camera.position;
    let danger: Body | null = state.playerId && combatEngaged(state, state.playerId) ? { x: player.x, z: player.z } : gunfire;
    const unitsPerPx = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / (innerHeight || 800);
    live.clear();
    tagCandidates.length = 0;
    clock += dt;
    around.length = 0;
    for (const p of poses)
      if (p.speed < 0.05 && !p.act && !p.doing?.match(/eat|carry|browse/) && !staged.has(p.id) && !station.has(p.id) && !p.id.startsWith("officer-")) {
        const b = besides.get(p.id);
        around.push({ id: p.id, x: p.x + (b?.x ?? 0), z: p.z + (b?.z ?? 0), who: numberOf(p.id) });
      }
    for (const p of poses) {
      const body = down.findIndex((b) => b.id === p.id);
      if (body >= 0) {
        // Back on their feet some other day: there is only one of them.
        if (down[body]!.age < 3) continue;
        away(body);
      }
      live.add(p.id);
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      const visible = d < VISIBLE;
      if (d > FORGET) { dropFigure(p.id); continue; }
      // Build a figure the first time someone comes into range; keep it while they're public.
      if (!visible && !figures.has(p.id)) continue;
      // Before play only the people the opening waits for are fetched; the ones further off arrive while you play.
      if (dt === 0 && d > FIRST && !figures.has(p.id)) continue;
      const f = figureFor(p);
      f.near = visible;
      f.draw.root.visible = visible && seen(p.x, p.z);
      const beside = besides.get(p.id), settle = dt ? Math.min(1, dt * 3) : 1;
      f.aside.x += ((beside?.x ?? 0) - f.aside.x) * settle;
      f.aside.z += ((beside?.z ?? 0) - f.aside.z) * settle;
      let x = p.x + f.aside.x, z = p.z + f.aside.z;
      if (visible) {
        const ch = state.characters[p.id];
        const drawn = ch ? firearmState(ch).drawn : false;
        const engaged = ch ? combatEngaged(state, p.id) : false;
        if (engaged) danger ??= { x: p.x, z: p.z };
        f.draw.setWeaponDrawn(drawn);
        f.draw.setCombatPose(drawn ? (engaged ? "aim" : "carry") : "none");
        if (f.draw instanceof AstraAvatar) {
          if (station.has(p.id)) f.draw.radio = !!station.get(p.id)?.radio;
          if (p.id.startsWith("officer-")) {
            const call = police?.calls.find(c=>c.primary===p.id);
            const watch = beat.get(p.id)?.watch;
            f.draw.radio = watch ? police!.at - watch.seen < 1.8 : !!call && call.requested!==null && police!.at-call.requested<2.5;
          }
          for (const j of STORY_JEWELRY) if (j.owner === p.id) f.draw.setWorn(j.piece, state.properties[j.property]?.possession.id === j.owner);
        }
        if (!(f.draw instanceof PlaceholderPerson)) f.draw.sunk = staged.get(p.id)?.sunk ?? 0;
        if (f.draw instanceof AstraAvatar) { f.draw.wear(hats.get(p.id) ?? null); f.draw.setHurt(hurtOf(p.id)); }
        const moved = Math.hypot(p.x - f.last.x, p.z - f.last.z);
        const jump = over(p.id);
        const stagedDoes = staged.get(p.id)?.does;
        const seat = !engaged && !stagedDoes && p.speed < 0.1 ? p.act?.seat ?? null : null;
        if (seat && f.draw instanceof AstraAvatar) {
          const back = f.draw.seated;
          x = p.x + (seat.x - p.x) * back;
          z = p.z + (seat.z - p.z) * back;
        }
        const hold = !engaged && !stagedDoes ? (p.doing === "eat" ? "food" as const : p.doing === "carry" ? "bag" as const : null) : null;
        const actDoes = !engaged && !stagedDoes && p.act && p.act.kind !== "gun" ? p.act : null;
        // Nothing else going on: they stand around like anybody does.
        const officer = station.has(p.id) || p.id.startsWith("officer-"), radio = f.draw instanceof AstraAvatar && f.draw.radio;
        const idle = p.speed < 0.05 && !staged.has(p.id) && !engaged && !drawn && !seat && !hold && !actDoes && !radio && !jump;
        const faced = Math.hypot(p.x - player.x, p.z - player.z) < 2.2;
        const mate = idle && !officer && !faced ? mateOf(p.id, p.x + (beside?.x ?? 0), p.z + (beside?.z ?? 0)) : null;
        const rests = idle ? standing(numberOf(p.id), clock, { officer, faced, mate: mate?.who ?? null }) : null;
        const talking = rests?.kind === "talk" || rests?.kind === "listen";
        // At somebody else's fight: a hand out between them, until it is settled.
        const parting = police?.calls.some((c) => c.primary === p.id && c.source === police.fight?.source && c.arrived !== null && c.closed === null) ?? false;
        const namedStreet = stagedDoes
          ? { does: stagedDoes }
          : parting && p.speed < 0.1 ? { does: { kind: "backoff" as const, speaks: true }, look: numberOf(p.id) }
          : rests ? { does: rests, look: numberOf(p.id) }
          : (seat || hold || actDoes) ? { seat: seat ? seat.height : null, foot: seat?.foot, hold, does: actDoes, look: p.look } : undefined;
        const backing = actDoes?.kind === "backoff" && p.speed > 0.1 && moved > 1e-4;
        const post = station.get(p.id);
        const pose: PlayerView = post ? { ...post, ...(rests && post.speed < 0.05 ? { street: { does: rests, look: numberOf(p.id) } } : {}) } : jump ?? {
          x, z, heading: engaged ? p.facing : beside?.facing ?? (talking && mate ? Math.atan2(mate.x - p.x, mate.z - p.z) : p.facing), speed: p.speed, motion: motionOf(p), nearby: [],
          // In a fight people back off and sidestep while facing the other side.
          ...((engaged || backing || stagedDoes) && p.speed > 0.15 && moved > 1e-4 ? { travel: Math.atan2(p.x - f.last.x, p.z - f.last.z) } : {}),
          ...(staged.get(p.id)?.carrying ? { carrying: staged.get(p.id)!.carrying } : {}),
          ...(namedStreet ? { street: namedStreet } : {}),
          ...f.moves?.low(p, p.facing, engaged && drawn && p.speed < 0.15),
        };
        if (f.draw instanceof AstraAvatar) cast.push({ avatar: f.draw, pose, d: Math.hypot(x - eye.x, z - eye.z), always: Boolean(jump) || drawn || engaged,
          who: staged.has(p.id) || post || hurtOf(p.id) > 0 ? null : { id: p.id, x, z, heading: pose.heading, look: numberOf(p.id), kind: officer ? "police" : "named", named: true, busy: ((k) => k === "phone" || k === "chess" || k === "dice")(pose.street?.does?.kind), ...(talking && mate ? { mate: mate.id } : {}) } });
        else f.draw.update(dt, pose);
        f.last.x = p.x; f.last.z = p.z;
      }
      f.tag.visible = false;
      if (visible && d < TAG_RANGE && !station.has(p.id)) tagCandidates.push({ f, d, x: over(p.id)?.x ?? x, z: over(p.id)?.z ?? z });
    }
    if (crowd) {
      const hour = worldTime(state).minuteOfDay / 60;
      crowd.calm = police?.calls.some((c) => c.source === police.fight?.source && c.arrived !== null && police.at - c.arrived > 1.6) ?? false;
      crowd.update(dt, player, poses.filter((p) => !sim.getNpc(p.id)), seen, hour, danger);
      for (const w of crowd.walkers) {
        const k = w.act?.does?.kind, hurt = hurtOf(w.id);
        w.avatar.setHurt(hurt);
        cast.push({ avatar: w.avatar, pose: crowd.view(w), d: Math.hypot(w.x - eye.x, w.z - eye.z), always: false,
          who: hurt > 0 || w.held || k === "fists" || k === "duck" || k === "gun" ? null : { id: w.id, x: w.x, z: w.z, heading: w.heading, look: w.look, kind: w.kind, named: false, busy: k === "phone" || k === "chess" || k === "dice", ...(w.mate ? { mate: w.mate } : {}) } });
      }
    }
    keepDown(dt, player, eye);
    notice(dt, player, state, unitsPerPx, danger);
    drawCast(dt);
    // Only the nearest few get a tag, and a tag that would land on top of a nearer one is skipped,
    // so a crowd reads as people, not a pile of labels.
    tagCandidates.sort((a, b) => a.d - b.d);
    shownTags.length = 0;
    const W = innerWidth || 390, H = innerHeight || 800;
    for (const c of tagCandidates) {
      if (shownTags.length >= MAX_TAGS) break;
      tmp.set(c.x, 2.15, c.z).project(camera);
      if (tmp.z > 1) continue; // behind the camera
      const sx = (tmp.x * 0.5 + 0.5) * W, sy = (-tmp.y * 0.5 + 0.5) * H;
      const w = TAG_PX * c.f.tag.userData.aspect;
      if (shownTags.some((t) => Math.abs(t.x - sx) < (t.w + w) / 2 + 4 && Math.abs(t.y - sy) < TAG_PX + 4)) continue;
      shownTags.push({ x: sx, y: sy, w });
      c.f.tag.visible = true;
      c.f.tag.position.set(c.x, 2.15, c.z);
      const h = TAG_PX * unitsPerPx;
      c.f.tag.scale.set(h * c.f.tag.userData.aspect, h, 1);
    }
    for (const id of [...figures.keys()]) if (!live.has(id)) dropFigure(id);
  }

  /** Bodies the player walks around: everyone near (x, z) who is on the street. */
  function bodiesNear(x: number, z: number, r = 4): Body[] {
    const people = [...figures.values()].filter((f) => f.near).map((f) => ({ x: f.last.x + f.aside.x, z: f.last.z + f.aside.z }));
    return [...people, ...(crowd?.walkers ?? [])].filter((b) => Math.abs(b.x - x) < r && Math.abs(b.z - z) < r);
  }
  /** Loading of the people close enough to be missed when the city opens; the rest arrive while you play. */
  const firstPeople = (x: number, z: number) => [
    ...[...figures.values()].map((f) => f.draw), ...(crowd?.walkers ?? []).map((w) => w.avatar),
  ].flatMap((a) => ("ready" in a && Math.hypot(a.root.position.x - x, a.root.position.z - z) < FIRST ? [a.ready] : []));

  /** Canonical people within reach of the player, nearest first, with where the sim has them. */
  function peopleNear(x: number, z: number, radius = 1.9) {
    const chars = host.state().characters;
    // Joker speaks for the three of them, so standing in front of the group you're talking to him.
    // And whoever the story sent you to comes before a friend standing next to them.
    const wanted = openingObjective(host.state())?.characterId;
    const spokesman = (id: string) => Number(id === "joker" && onTheHunt(host.state())) * 2 + Number(id === wanted);
    return sim
      .peopleNear(x, z, radius)
      .filter((p) => p.isCanonical && Object.hasOwn(chars, p.characterId))
      .sort((a, b) => spokesman(b.characterId) - spokesman(a.characterId) || Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }

  /** Whether this is who the story sent the player to see. */
  const sentTo = (id: string) => openingObjective(host.state())?.characterId === id;

  /**
   * A story scene (story/moving.ts) says where someone is and what is in their hands, until it lets go of them
   * with null. Someone the simulation has stays its own: it picks up again from wherever the scene left them.
   * Someone it doesn't have is only drawn, with `name` over their head.
   */
  function stage(id: string, at: Staged | null) { if (at) staged.set(id, at); else staged.delete(id); }
  /** Keep a hat on somebody wherever they go, until it is taken off with null. */
  function wear(id: string, hat: THREE.Object3D | null) { if (hat) hats.set(id, hat); else hats.delete(id); }
  /** Where something in this person's hands is drawn, while they are near enough to be drawn at all. */
  function handsOf(id: string) { const d = figures.get(id)?.draw; return d && "held" in d ? d.held : null; }

  /** The campaign with this simulation's checkpoint attached, captured at the campaign's minute. */
  function withCheckpoint(state: GameState): GameState {
    sim.applyAuthoritativeClock(worldTime(state));
    return withSimulationSnapshot(state, extractSimSnapshot(sim));
  }

  /** The officers out near the player who aren't on a call, for a word in passing. */
  const officers = () => [...beat.values()].filter((o) => o.duty === "patrol" || o.duty === "return");
  /** An officer by name, look or unit (`?meet=carter`). */
  const officer = (who: string) => [...beat.values()].map((o) => ({ x: o.x, z: o.z, facing: o.heading, look: o.appearance, unit: o.unit.toLowerCase(), name: officerName(o).toLowerCase() }))
    .find((o) => o.look === who || o.unit === who || o.name === who || o.name.endsWith(` ${who}`));

  return { hush, overheard, setFight, setGunfire, inView: seen, officers, officer, sim, boot, presence, update, crowd, bodiesNear, firstPeople, peopleNear, sentTo, stage, wear, handsOf, goOver, reloading, shot, fall, hurtOf, down, clearDown, figures, assets, withCheckpoint, sync };
}
