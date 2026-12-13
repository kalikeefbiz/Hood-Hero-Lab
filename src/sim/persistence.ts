import type { GameState } from "../core/GameState";
import { campaignSimulationSnapshot } from "../persistence/SimulationSnapshot";
import { RESERVOIR_NAV_MAP } from "../strip/navMap";
import { queryGangWorld } from "../systems/gang";
import { isPointWalkable, NPC_COLLISION_RADIUS } from "./derivedNavMap";
import { LivingBlockSim, type LivingBlockSimOptions } from "./engine";
import { SIM_SNAPSHOT_VERSION, type NavMap, type SimSnapshotV1 } from "./types";

/**
 * Persistence contract for Codex's `SaveSystem.ts` and `SimulationSnapshot.ts` integration.
 * The sim does NOT create a separate authoritative save file or rename the save slot.
 * Codex attaches `sim?: SimSnapshotV1` to the existing GameState / save envelope and calls
 * `withSimulationSnapshot(state, extractSimSnapshot(sim))` on save and
 * `reconcileSimFromCampaign(state)` on load.
 */
export interface SaveEnvelopeWithOptionalSim {
  day?: number;
  sim?: unknown;
}

export function isValidSimSnapshotV1(value: unknown): value is SimSnapshotV1 {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<SimSnapshotV1>;
  return (
    v.schemaVersion === SIM_SNAPSHOT_VERSION &&
    typeof v.seed === "number" &&
    typeof v.rngState === "number" &&
    typeof v.clock === "object" &&
    v.clock !== null &&
    typeof v.clock.engineDay === "number" &&
    typeof v.clock.minuteOfDay === "number" &&
    Array.isArray(v.npcs)
  );
}

/**
 * Extracts a versioned snapshot suitable for storing inside the existing Lab save slot
 * via `withSimulationSnapshot(state, extractSimSnapshot(sim))`.
 */
export function extractSimSnapshot(sim: LivingBlockSim): SimSnapshotV1 {
  return sim.serialize();
}

/**
 * Restores a `LivingBlockSim` from an existing save object (standalone / legacy compatibility).
 * - Backward compatible: legacy saves without `save.sim` (or with malformed/old/incompatible sim data)
 *   cleanly boot a fresh deterministic simulation synced to `save.day`.
 */
export function restoreSimFromSave(
  save: SaveEnvelopeWithOptionalSim | null | undefined,
  options: LivingBlockSimOptions = {},
): { sim: LivingBlockSim; restoredFromSnapshot: boolean } {
  const engineDay = options.engineDay ?? save?.day ?? 1;
  const navMap = options.navMap ?? RESERVOIR_NAV_MAP;
  if (save && isValidSimSnapshotV1(save.sim) && isSnapshotNavCompatible(save.sim, navMap)) {
    return {
      sim: LivingBlockSim.fromSnapshot(save.sim, { ...options, navMap, engineDay }),
      restoredFromSnapshot: true,
    };
  }
  return {
    sim: new LivingBlockSim({ ...options, navMap, engineDay }),
    restoredFromSnapshot: false,
  };
}

export interface CampaignRestoreOptions {
  navMap?: NavMap;
  seed?: number;
  cameraInArea?: boolean;
}

export interface CampaignRestoreResult {
  sim: LivingBlockSim;
  restoredFromSnapshot: boolean;
  reconciled: boolean;
  droppedReason?: string;
}

/** How far a restored NPC may stand from its current node before the snapshot is treated as
 *  belonging to a different map layout (a district moved; docs/CITY_GEOGRAPHY.md). */
const MAX_NODE_DRIFT = 40;

/**
 * Verifies that a saved `SimSnapshotV1` is geometrically and topologically compatible
 * with `navMap` (e.g. rejects pre-C2 Rio Gabriel checkpoints or snapshots whose saved
 * coordinates now fall inside a solid wall/reserve or reference removed nodes).
 */
export function isSnapshotNavCompatible(snapshot: SimSnapshotV1, navMap: NavMap): boolean {
  if (snapshot.hood !== navMap.hood) return false;
  const nodes = new Map(navMap.nodes.map((n) => [n.id, n]));
  for (const npc of snapshot.npcs) {
    if (!Number.isFinite(npc.x) || !Number.isFinite(npc.z)) return false;
    if (!nodes.has(npc.currentNodeId)) return false;
    if (!nodes.has(npc.goal.targetNodeId)) return false;
    if (!nodes.has(npc.homeNodeId)) return false;
    if (npc.interruptedGoal && !nodes.has(npc.interruptedGoal.targetNodeId)) return false;
    if (!Array.isArray(npc.path)) return false;
    if (
      typeof npc.pathIndex !== "number" ||
      !Number.isInteger(npc.pathIndex) ||
      npc.pathIndex < 0 ||
      npc.pathIndex > npc.path.length
    ) {
      return false;
    }
    // Ids that survive a move (doors, homes) can still point at a district that now stands
    // elsewhere: the saved path, position, and walkability must match this map too.
    if (npc.path.some((id) => !nodes.has(id))) return false;
    const at = nodes.get(npc.currentNodeId)!;
    if (Math.hypot(npc.x - at.x, npc.z - at.z) > MAX_NODE_DRIFT) return false;
    if (!isPointWalkable(npc.x, npc.z, navMap, NPC_COLLISION_RADIUS - 0.05)) return false;
  }
  return true;
}

function isNavCompatible(snapshot: SimSnapshotV1, navMap: NavMap): boolean {
  return isSnapshotNavCompatible(snapshot, navMap);
}

/**
 * Campaign-authoritative restoration and reconciliation (PR #87 contract).
 * - Validates `state.sim` via Codex's `campaignSimulationSnapshot(state)` and verifies map compatibility.
 * - Reconciles restored NPCs against live `queryGangWorld(state)` (adding missing canonical NPCs from
 *   older subset snapshots, suspending any newly unavailable NPCs, and preserving exact identities).
 * - Deterministically rebuilds from `queryGangWorld(state)` when the snapshot is missing or incompatible.
 * - Never mutates `GameState` or overwrites canonical gameplay outcomes.
 */
export function reconcileSimFromCampaign(
  state: GameState,
  options: CampaignRestoreOptions = {},
): CampaignRestoreResult {
  const navMap = options.navMap ?? RESERVOIR_NAV_MAP;
  const world = queryGangWorld(state);
  const setMemberIds = state.crew.members;
  const seed = options.seed ?? 20261122;

  const validated = campaignSimulationSnapshot(state);
  if (!validated) {
    const sim = new LivingBlockSim({
      clockMode: "campaign",
      navMap,
      seed,
      gangWorld: world,
      setMemberIds,
      cameraInArea: options.cameraInArea,
    });
    return {
      sim,
      restoredFromSnapshot: false,
      reconciled: true,
      droppedReason: state.sim === undefined ? "missing_snapshot" : "rejected_by_campaign_guard",
    };
  }

  if (!isNavCompatible(validated, navMap)) {
    const sim = new LivingBlockSim({
      clockMode: "campaign",
      navMap,
      seed: validated.seed,
      gangWorld: world,
      setMemberIds,
      cameraInArea: options.cameraInArea,
    });
    return {
      sim,
      restoredFromSnapshot: false,
      reconciled: true,
      droppedReason: "incompatible_nav_map",
    };
  }

  const sim = LivingBlockSim.fromSnapshot(validated, {
    clockMode: "campaign",
    navMap,
    gangWorld: world,
    setMemberIds,
    cameraInArea: options.cameraInArea,
  });
  sim.syncCampaignState(world, { setMemberIds });

  return {
    sim,
    restoredFromSnapshot: true,
    reconciled: true,
  };
}
