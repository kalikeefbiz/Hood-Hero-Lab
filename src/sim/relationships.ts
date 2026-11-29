import type { GameState, Relationship } from "../core/GameState";
import type { GangWorldView } from "../systems/gang";
import type { EngineRelationshipAdapter, RelationshipDelta } from "./types";

/**
 * Read-only cache + optional delta emitter around the engine's authoritative relationship records.
 * `src/systems/Relationships.ts` remains the single source of truth; the sim never
 * mutates `GameState.characters[*].relationships` directly or settles relationship changes.
 */
export class SimRelationshipCache {
  private adapter: EngineRelationshipAdapter;
  private readonly affinityCache = new Map<string, number>();
  private readonly pendingDeltas: RelationshipDelta[] = [];

  constructor(adapter?: EngineRelationshipAdapter) {
    this.adapter = adapter ?? { getRelationship: () => null };
  }

  private key(a: string, b: string): string {
    return `${a}=>${b}`;
  }

  /** Replaces the read adapter (e.g. after syncing a fresh detached GangWorldView) and clears cache. */
  setAdapter(adapter: EngineRelationshipAdapter): void {
    this.adapter = adapter;
    this.affinityCache.clear();
  }

  /** Refreshes the read-only adapter from a detached `GangWorldView` snapshot (never settles changes). */
  syncFromGangWorld(world: GangWorldView): void {
    this.setAdapter(createGangWorldRelationshipAdapter(() => world));
  }

  /** Returns the raw read-only relationship record from the authoritative engine adapter. */
  getRelationship(actorId: string, targetId: string): Relationship | null {
    return this.adapter.getRelationship(actorId, targetId);
  }

  /**
   * Computes a cached social affinity score in [-100, 100] from the engine's
   * authoritative relationship record (or neutral 0 for anonymous test residents).
   */
  getAffinity(actorId: string, targetId: string): number {
    const k = this.key(actorId, targetId);
    const cached = this.affinityCache.get(k);
    if (cached !== undefined) return cached;

    const rel: Relationship | null = this.adapter.getRelationship(actorId, targetId);
    const score = rel
      ? Math.max(
          -100,
          Math.min(
            100,
            Math.round(rel.trust * 0.45 + rel.respect * 0.35 + rel.affection * 0.4 - rel.grievance * 0.7),
          ),
        )
      : 0;
    this.affinityCache.set(k, score);
    return score;
  }

  /** Clears cached scores after the engine updates relationships. */
  invalidate(): void {
    this.affinityCache.clear();
  }

  /**
   * Emits a non-authoritative proposed relationship delta (standalone preview/diagnostics only;
   * campaign mode does not connect a settlement callback).
   */
  proposeDelta(delta: RelationshipDelta): void {
    this.pendingDeltas.push(delta);
    this.adapter.onRelationshipDelta?.(delta);
  }

  drainProposedDeltas(): RelationshipDelta[] {
    return this.pendingDeltas.splice(0, this.pendingDeltas.length);
  }
}

/** Convenience adapter that reads live `GameState.characters[*].relationships` read-only. */
export function createGameStateRelationshipAdapter(
  getState: () => Pick<GameState, "characters">,
  onDelta?: (delta: RelationshipDelta) => void,
): EngineRelationshipAdapter {
  return {
    getRelationship(actorId, targetId) {
      const state = getState();
      return state.characters[actorId]?.relationships[targetId] ?? null;
    },
    onRelationshipDelta: onDelta,
  };
}

/**
 * Strictly read-only relationship adapter backed by Codex's detached `GangWorldView`.
 * Intentionally omits `onRelationshipDelta` so visual simulation routines never settle
 * canonical relationship changes.
 */
export function createGangWorldRelationshipAdapter(
  getWorld: () => GangWorldView | null,
): EngineRelationshipAdapter {
  let lastWorld: GangWorldView | null = null;
  let index = new Map<string, Record<string, Relationship>>();

  const ensureIndex = (world: GangWorldView) => {
    if (world !== lastWorld) {
      lastWorld = world;
      index = new Map(world.characters.map((c) => [c.id, c.relationships]));
    }
    return index;
  };

  return {
    getRelationship(actorId, targetId) {
      const world = getWorld();
      if (!world) return null;
      return ensureIndex(world).get(actorId)?.[targetId] ?? null;
    },
  };
}
