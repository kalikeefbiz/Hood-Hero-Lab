import type { LivingBlockSim } from "../sim/engine";
import type { AgendaKind, ControllerKind, DemeanorCue } from "../sim/agency/types";
import type {
  ActivityKind,
  CharacterClassification,
  LocomotionState,
  SimNpcState,
} from "../sim/types";
import type { WorldCharacterStatus } from "../systems/CharacterAvailability";
import {
  DEFAULT_CHARACTER_ASSET_REGISTRY,
  type AvatarClipName,
  type CharacterAssetEntry,
  type CharacterAssetRegistry,
} from "./CharacterAssetRegistry";

export type {
  AvatarClipName,
  CharacterAssetEntry,
  CharacterAssetRegistry,
} from "./CharacterAssetRegistry";
export {
  createCharacterAssetRegistry,
  DEFAULT_CHARACTER_ASSET_REGISTRY,
  type MutableCharacterAssetRegistry,
} from "./CharacterAssetRegistry";

export interface AvatarAssetDescriptor {
  modelUrl: string | null;
  /** A clip file, or a named animation inside one ("x.glb#Walk"). */
  clips: Partial<Record<AvatarClipName, string>>;
  usesApprovedModel: boolean;
  /** Standing height in metres (manifest heightM). */
  heightM?: number;
  /** Ground speed each clip was made for (manifest speedMps); the character moves at these. */
  clipSpeedMps?: { walk: number; run: number };
  /** Optional extra yaw in radians if model forward is not +Z. */
  yawOffset?: number;
}

export interface AvatarPose {
  id: string;
  displayName: string;
  isCanonical: boolean;
  /** Authoritative Hero vs. ordinary classification from Codex when present; never inferred. */
  classification?: CharacterClassification;
  /** Governing BHWE controller ("hero" | "ordinary") from ClassificationRouter. */
  controllerKind?: ControllerKind;
  /** Current personal agenda kind (read-only cue for optional presentation use). */
  agendaKind?: AgendaKind;
  /** Read-only behavioral demeanor cue ("relaxed" | "purposeful" | "social" | "guarded" | "tense"). */
  demeanorCue?: DemeanorCue;
  /** True when no approved 3D character asset exists yet and a temporary visual representation must be used. */
  isTemporaryVisual: boolean;
  /** Explicit human-readable label when `isTemporaryVisual` is true; null for approved models. */
  temporaryVisualLabel: string | null;
  /** Authoritative gameplay availability status when hydrated from campaign state. */
  worldStatus?: WorldCharacterStatus;
  /** Interpolated world XZ position (metres). */
  x: number;
  y: number;
  z: number;
  /** Interpolated facing radians about +Y (0 = +Z south). */
  facing: number;
  speed: number;
  locomotion: LocomotionState;
  clip: AvatarClipName;
  activity: ActivityKind;
  /** Observable street activity (sit, eat, carry, walk, wait, talk, etc.) for StreetPose. */
  doing?: import("../sim/streetTypes").StreetPersonActivity;
  /** Active body gesture or bench seat (watch, backoff, talk, sit) for StreetPose. */
  act?: import("../sim/streetTypes").StreetAct;
  /** Deterministic look seed for consistent sitting posture and bag/prop style. */
  look?: number;
  destinationLabel: string;
  accentColor: string;
  inView: boolean;
  assets: AvatarAssetDescriptor;
}

const FALLBACK_AVATAR_ASSETS: AvatarAssetDescriptor = {
  modelUrl: null,
  clips: {},
  usesApprovedModel: false,
};

function entryToDescriptor(entry: CharacterAssetEntry | undefined): AvatarAssetDescriptor {
  if (!entry) return FALLBACK_AVATAR_ASSETS;
  return {
    modelUrl: entry.modelUrl,
    clips: { ...entry.clips },
    usesApprovedModel: true,
    heightM: entry.heightM,
    clipSpeedMps: entry.clipSpeedMps ? { ...entry.clipSpeedMps } : undefined,
    yawOffset: entry.yawOffset,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function locomotionToClip(locomotion: LocomotionState): AvatarClipName {
  switch (locomotion) {
    case "run":
      return "run";
    case "walk":
    case "turn":
      return "walk";
    case "idle":
    case "wait":
    case "interact":
    default:
      return "idle";
  }
}

/**
 * Resolves approved character assets by canonical character ID from the supplied
 * Claude-owned `CharacterAssetRegistry` (defaults to `DEFAULT_CHARACTER_ASSET_REGISTRY`).
 */
export function resolveAvatarAssets(
  characterId: string,
  registry: CharacterAssetRegistry = DEFAULT_CHARACTER_ASSET_REGISTRY,
): AvatarAssetDescriptor {
  return entryToDescriptor(registry.get(characterId));
}

function temporaryLabelFor(isCanonical: boolean, isTemporaryVisual: boolean): string | null {
  if (!isTemporaryVisual) return null;
  return `Temporary visual (${isCanonical ? "canonical NPC, model pending" : "test resident"})`;
}

/**
 * Renderer-agnostic adapter bridging `LivingBlockSim` (20 Hz active / 1 Hz off-view)
 * to any visual layer (Three.js rigged models or 2D Canvas preview).
 *
 * Consumes a Claude-owned `CharacterAssetRegistry` by canonical character ID so new or
 * replaced character models require zero simulation code changes.
 * Pre-allocates and reuses `AvatarPose` objects to avoid per-frame GC churn on mobile.
 */
export class AvatarAdapter {
  private registry: CharacterAssetRegistry;
  private readonly posesById = new Map<string, AvatarPose>();
  private readonly poseList: AvatarPose[] = [];

  constructor(registry: CharacterAssetRegistry = DEFAULT_CHARACTER_ASSET_REGISTRY) {
    this.registry = registry;
  }

  /**
   * Swaps or refreshes the consumed Claude-owned character asset registry at runtime
   * and immediately updates cached pose descriptors without touching simulation state.
   */
  setAssetRegistry(registry: CharacterAssetRegistry): void {
    this.registry = registry;
    for (const pose of this.posesById.values()) {
      const assets = resolveAvatarAssets(pose.id, this.registry);
      pose.assets = assets;
      pose.isTemporaryVisual = !assets.usesApprovedModel;
      pose.temporaryVisualLabel = temporaryLabelFor(pose.isCanonical, pose.isTemporaryVisual);
    }
  }

  getAssetRegistry(): CharacterAssetRegistry {
    return this.registry;
  }

  /**
   * Synchronizes and interpolates all public NPC poses at render frame rate using `alpha` in [0, 1].
   * Returns a stable, zero-allocation array view in steady state.
   */
  sync(sim: LivingBlockSim, alpha: number): readonly AvatarPose[] {
    const t = Math.max(0, Math.min(1, alpha));
    const allNpcs = sim.getNpcs();
    const npcs: SimNpcState[] = [];
    for (let i = 0; i < allNpcs.length; i++) {
      const n = allNpcs[i]!;
      if (!n.isIndoors) npcs.push(n);
    }

    let rosterChanged = this.poseList.length !== npcs.length;
    if (!rosterChanged) {
      for (let i = 0; i < npcs.length; i++) {
        if (this.poseList[i]!.id !== npcs[i]!.id) {
          rosterChanged = true;
          break;
        }
      }
    }

    if (rosterChanged) {
      this.poseList.length = 0;
      for (const npc of npcs) {
        const pose = this.getOrCreatePose(sim, npc);
        this.poseList.push(pose);
      }
    }

    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i]!;
      const pose = this.poseList[i]!;
      const statusRecord = sim.getStatusRecord(npc.id);
      const agency = sim.getAgencyState(npc.id);
      const streetState = sim.getNpcStreetState(npc.id);
      pose.displayName = npc.displayName;
      pose.classification = statusRecord?.classification ?? sim.profiles.get(npc.id)?.classification;
      pose.controllerKind = sim.getControllerKind(npc.id);
      pose.agendaKind = agency?.activeAgenda?.kind;
      pose.demeanorCue = agency?.demeanorCue;
      pose.x = lerp(npc.prevX, npc.x, t);
      pose.y = 0;
      pose.z = lerp(npc.prevZ, npc.z, t);
      pose.facing = lerpAngle(npc.prevFacing, npc.facing, t);
      pose.speed = npc.speed;
      pose.locomotion = npc.locomotion;
      pose.clip = locomotionToClip(npc.locomotion);
      pose.activity = npc.goal.activity;
      pose.doing = streetState?.doing;
      pose.act = streetState?.act;
      pose.look = streetState?.look;
      pose.destinationLabel = npc.goal.destinationLabel;
      pose.inView = npc.inView;
      pose.worldStatus = statusRecord?.worldStatus;
    }

    return this.poseList;
  }

  getPose(characterId: string): AvatarPose | undefined {
    return this.posesById.get(characterId);
  }

  private getOrCreatePose(sim: LivingBlockSim, npc: SimNpcState): AvatarPose {
    const existing = this.posesById.get(npc.id);
    if (existing) return existing;

    const profile = sim.profiles.get(npc.id);
    const statusRecord = sim.getStatusRecord(npc.id);
    const agency = sim.getAgencyState(npc.id);
    const streetState = sim.getNpcStreetState(npc.id);
    const assets = resolveAvatarAssets(profile?.modelId ?? npc.id, this.registry);
    const isTemporaryVisual = !assets.usesApprovedModel;
    const pose: AvatarPose = {
      id: npc.id,
      displayName: npc.displayName,
      isCanonical: npc.isCanonical,
      classification: statusRecord?.classification ?? profile?.classification,
      controllerKind: sim.getControllerKind(npc.id),
      agendaKind: agency?.activeAgenda?.kind,
      demeanorCue: agency?.demeanorCue,
      isTemporaryVisual,
      temporaryVisualLabel: temporaryLabelFor(npc.isCanonical, isTemporaryVisual),
      worldStatus: statusRecord?.worldStatus,
      x: npc.x,
      y: 0,
      z: npc.z,
      facing: npc.facing,
      speed: npc.speed,
      locomotion: npc.locomotion,
      clip: locomotionToClip(npc.locomotion),
      activity: npc.goal.activity,
      doing: streetState?.doing,
      act: streetState?.act,
      look: streetState?.look,
      destinationLabel: npc.goal.destinationLabel,
      accentColor: profile?.accentColor ?? "#94a3b8",
      inView: npc.inView,
      assets,
    };
    this.posesById.set(npc.id, pose);
    return pose;
  }

  /**
   * Unified per-frame `StreetPerson` snapshot for every simulated person on the street
   * (named NPCs interpolated by `alpha` plus active unnamed street people).
   */
  syncStreetPeople(
    sim: LivingBlockSim,
    alpha: number,
  ): readonly import("../sim/streetTypes").StreetPerson[] {
    return sim.getStreetPeople(alpha);
  }

  /**
   * Returns only the active unnamed street walkers from `LivingBlockSim` so Claude's
   * `crowd.ts` can act as a thin renderer without duplicating named NPCs drawn by `living.ts`.
   */
  syncUnnamedStreetPeople(
    sim: LivingBlockSim,
  ): readonly import("../sim/streetTypes").StreetPerson[] {
    return sim.getUnnamedStreetPeople();
  }
}

export type {
  StreetBody,
  StreetCrowdContext,
  StreetPerson,
  StreetPersonActivity,
  StreetPersonKind,
  StreetPersonProvenance,
} from "../sim/streetTypes";
