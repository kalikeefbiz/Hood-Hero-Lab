// The living Reservoir: Gemini's NPC simulation (src/sim) running on Claude's authored nav map and
// the campaign's World Clock V3, drawn in the strip scene through Gemini's AvatarAdapter with
// Claude's character asset registry. This file only connects things: it makes no NPC decisions.
// Who exists, where they are, what they're doing and whether they're out in public all come from
// LivingBlockSim, which reads Codex's authoritative queryGangWorld projection.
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
import { RESERVOIR_NAV_MAP } from "./navMap";
import { LABEL_LAYER } from "./pins";
import { Avatar, type AvatarSpec, type CombatPose } from "./player/avatar";
import { onTheHunt } from "../systems/Chains";
import { AstraAvatar, ASTRA_CAST } from "./player/astraAvatar";
import { NpcMoves } from "./player/npcMoves";
import type { PresenceSource } from "./previewSession";
import type { Motion, PlayerView } from "./player/controller";
import { createCityCharacterAssets, LIKENESS_CHARACTERS } from "./characterAssets";
import { storyPostObligations } from "./storyPosts";
import { firearmState } from "../systems/Combat";
import { combatEngaged } from "../systems/CombatState";
import { createHandgunMesh } from "./weaponVisuals";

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
}

/** Jewelry that is part of the story: it is on its owner only while the campaign says they have it. */
const STORY_JEWELRY = [{ owner: "mega", piece: "mega-chain", property: "chains" }] as const;

/** How often (real seconds) the simulation's proposals and rumors are handed to the engine. */
const SETTLE_EVERY = 8;
/** At most this many NPC intentions per hand-off; each resolution copies the campaign once. */
const SETTLE_MAX = 12;

interface Figure {
  draw: Avatar | AstraAvatar | PlaceholderPerson; tag: THREE.Sprite; temporary: boolean;
  /** Heroes use the action moves by themselves. */
  moves: NpcMoves | null;
  last: { x: number; z: number };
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

  function figureFor(p: AvatarPose): Figure {
    let f = figures.get(p.id);
    if (f) return f;
    // Characters rebuilt on Astra's body (owner 2026-12-18) replace their canonical-skeleton models.
    const astra = ASTRA_CAST[p.id];
    const spec = astra ? null : specFor(p.id, p.assets);
    const draw = astra ? new AstraAvatar(astra, host.loader, host.url)
      : spec ? new Avatar(spec, host.loader, host.url) : new PlaceholderPerson(p.accentColor);
    draw.root.name = `npc:${p.id}`;
    const tag = nameTag(p.displayName, p.isTemporaryVisual);
    tag.name = `tag:${p.id}`;
    host.scene.add(draw.root, tag);
    f = { draw, tag, temporary: p.isTemporaryVisual, moves: astra?.hero ? new NpcMoves() : null, last: { x: p.x, z: p.z } };
    figures.set(p.id, f);
    return f;
  }

  /** Someone left public life (arrested, hospitalized, laying low, dead): take them off the street. */
  function dropFigure(id: string) {
    const f = figures.get(id);
    if (!f) return;
    host.scene.remove(f.draw.root, f.tag);
    f.tag.material.map?.dispose();
    f.tag.material.dispose();
    if (f.draw instanceof PlaceholderPerson) f.draw.dispose();
    figures.delete(id);
  }

  /** Presence for Codex's location API: who the sim has standing at a place right now. */
  const presence: PresenceSource = {
    peopleAt: (locationId) => sim.peopleHere(locationId).map((p) => p.characterId),
  };

  /** In a fight, off to somewhere across a fence: a hero goes over it. True while they are doing it. */
  function goOver(id: string, to?: { x: number; z: number }): boolean {
    const f = figures.get(id), npc = sim.getNpc(id);
    if (!f?.moves || !npc || !f.draw.root.visible) return false;
    return f.moves.busy || Boolean(to && f.moves.tryOver(npc, to, npc.speed));
  }
  /** Someone started to reload: a hero gets down for it. */
  const reloading = (id: string) => figures.get(id)?.moves?.down(1.4);

  /** While someone is going over a fence, that move says where they are; then the simulation takes over again. */
  const crossing = new Map<string, PlayerView>();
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
    settleTimer += dt;
    if (host.settle && settleTimer >= SETTLE_EVERY) {
      settleTimer = 0;
      // Intentions left over beyond the cap are dropped, not queued: they describe a moment that
      // has passed, and the simulation proposes again from where people are now.
      const proposals = sim.drainAutonomousProposals().slice(0, SETTLE_MAX);
      host.settle(proposals, sim.getInformationPropagation().serialize());
    }
    const poses = adapter.sync(sim, alpha);
    const unitsPerPx = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / (innerHeight || 800);
    live.clear();
    tagCandidates.length = 0;
    for (const p of poses) {
      live.add(p.id);
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      const visible = d < 70;
      // Build a figure the first time someone comes into range; keep it while they're public.
      if (!visible && !figures.has(p.id)) continue;
      const f = figureFor(p);
      f.draw.root.visible = visible;
      if (visible) {
        const ch = state.characters[p.id];
        const drawn = ch ? firearmState(ch).drawn : false;
        const engaged = ch ? combatEngaged(state, p.id) : false;
        f.draw.setWeaponDrawn(drawn);
        f.draw.setCombatPose(drawn ? (engaged ? "aim" : "carry") : "none");
        if (f.draw instanceof AstraAvatar) {
          f.draw.setDistance(d);
          for (const j of STORY_JEWELRY) if (j.owner === p.id) f.draw.setWorn(j.piece, state.properties[j.property]?.possession.id === j.owner);
        }
        const moved = Math.hypot(p.x - f.last.x, p.z - f.last.z);
        f.draw.update(dt, crossing.get(p.id) ?? {
          x: p.x, z: p.z, heading: p.facing, speed: p.speed, motion: motionOf(p), nearby: [],
          // In a fight people back off and sidestep while facing the other side.
          ...(engaged && p.speed > 0.15 && moved > 1e-4 ? { travel: Math.atan2(p.x - f.last.x, p.z - f.last.z) } : {}),
          ...f.moves?.low(p, p.facing, engaged && drawn && p.speed < 0.15),
        });
        f.last.x = p.x; f.last.z = p.z;
      }
      f.tag.visible = false;
      if (visible && d < TAG_RANGE) tagCandidates.push({ f, d, x: p.x, z: p.z });
    }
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

  /** Canonical people within reach of the player, nearest first, with where the sim has them. */
  function peopleNear(x: number, z: number, radius = 1.9) {
    const chars = host.state().characters;
    // Joker speaks for the three of them, so standing in front of the group you're talking to him.
    const spokesman = (id: string) => Number(id === "joker" && onTheHunt(host.state()));
    return sim
      .peopleNear(x, z, radius)
      .filter((p) => p.isCanonical && Object.hasOwn(chars, p.characterId))
      .sort((a, b) => spokesman(b.characterId) - spokesman(a.characterId) || Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }

  /** The campaign with this simulation's checkpoint attached, captured at the campaign's minute. */
  function withCheckpoint(state: GameState): GameState {
    sim.applyAuthoritativeClock(worldTime(state));
    return withSimulationSnapshot(state, extractSimSnapshot(sim));
  }

  return { sim, boot, presence, update, peopleNear, goOver, reloading, figures, assets, withCheckpoint, sync };
}
