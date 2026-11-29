/**
 * Authoritative Character Asset Registry Contract.
 *
 * Ownership boundary:
 * - **Claude owns** approved character model registration, model/animation paths,
 *   character-specific visual configuration (`heightM`, `clipSpeedMps`, `yawOffset`),
 *   and asset replacement/updates.
 * - **Gemini owns** consuming this registry by canonical character ID in `AvatarAdapter`
 *   and providing clearly marked temporary visual fallbacks for unmodeled characters.
 *
 * Claude can either maintain `DEFAULT_CHARACTER_ASSET_REGISTRY` or pass a Claude-owned
 * `CharacterAssetRegistry` implementation from `src/strip/**` into `new AvatarAdapter(registry)`
 * or `adapter.setAssetRegistry(registry)` without modifying any simulation logic.
 */

export type AvatarClipName = "idle" | "walk" | "run";

export interface CharacterAssetEntry {
  /** Path to approved rigged GLB relative to site root (e.g. "assets/models/characters/quanny.glb"). */
  modelUrl: string;
  /** Clip files ("x-walk.glb") or named clips inside a GLB ("x.glb#Walk"). */
  clips: Partial<Record<AvatarClipName, string>>;
  /** Standing height in metres (manifest heightM). */
  heightM?: number;
  /** Ground speed each clip was authored at (manifest speedMps), used for foot-speed matching. */
  clipSpeedMps?: { walk: number; run: number };
  /** Optional extra yaw in radians if model forward is not +Z. */
  yawOffset?: number;
}

/** Read-only registry contract consumed by Gemini's `AvatarAdapter`. */
export interface CharacterAssetRegistry {
  /** Looks up an approved character asset entry by canonical character ID. */
  get(characterId: string): CharacterAssetEntry | undefined;
  /** Returns true when an approved model is registered for `characterId`. */
  has(characterId: string): boolean;
  /** Returns all canonical character IDs currently registered with approved assets. */
  listIds(): readonly string[];
}

/** Mutable registry handle allowing Claude's host to register or replace assets without editing sim code. */
export interface MutableCharacterAssetRegistry extends CharacterAssetRegistry {
  register(characterId: string, entry: CharacterAssetEntry): void;
  unregister(characterId: string): boolean;
  replaceAll(entries: Readonly<Record<string, CharacterAssetEntry>>): void;
}

export function createCharacterAssetRegistry(
  initial: Readonly<Record<string, CharacterAssetEntry>> = {},
): MutableCharacterAssetRegistry {
  const entries = new Map<string, CharacterAssetEntry>(Object.entries(initial));
  return {
    get(characterId: string) {
      return entries.get(characterId);
    },
    has(characterId: string) {
      return entries.has(characterId);
    },
    listIds() {
      return Array.from(entries.keys()).sort();
    },
    register(characterId: string, entry: CharacterAssetEntry) {
      entries.set(characterId, entry);
    },
    unregister(characterId: string) {
      return entries.delete(characterId);
    },
    replaceAll(next: Readonly<Record<string, CharacterAssetEntry>>) {
      entries.clear();
      for (const [id, entry] of Object.entries(next)) {
        entries.set(id, entry);
      }
    },
  };
}

/**
 * Default approved character asset registrations currently shipped in `public/assets/models/characters/`.
 * Maintained under Claude's asset ownership; consumed read-only by `AvatarAdapter`.
 */
export const DEFAULT_CHARACTER_ASSET_REGISTRY: CharacterAssetRegistry =
  createCharacterAssetRegistry({
    quanny: {
      heightM: 1.9,
      clipSpeedMps: { walk: 0.92, run: 2.73 },
      modelUrl: "assets/models/characters/quanny.glb",
      clips: {
        idle: "assets/models/characters/quanny-idle.glb",
        walk: "assets/models/characters/quanny-walk.glb",
        run: "assets/models/characters/quanny-run.glb",
      },
    },
    "mr-lewis": {
      heightM: 1.78,
      clipSpeedMps: { walk: 0.75, run: 2.42 },
      modelUrl: "assets/models/characters/mr-lewis.glb",
      clips: {
        idle: "assets/models/characters/mr-lewis.glb#Idle",
        walk: "assets/models/characters/mr-lewis.glb#Walk",
        run: "assets/models/characters/mr-lewis.glb#Run",
      },
    },
    flacco: {
      heightM: 1.78,
      clipSpeedMps: { walk: 0.75, run: 2.06 },
      modelUrl: "assets/models/characters/flacco.glb",
      clips: {
        idle: "assets/models/characters/flacco.glb#Idle",
        walk: "assets/models/characters/flacco.glb#Walk",
        run: "assets/models/characters/flacco.glb#Run",
      },
    },
    mega: {
      modelUrl: "assets/models/characters/mega.glb",
      clips: {
        walk: "assets/models/characters/mega-walk.glb",
        run: "assets/models/characters/mega-run.glb",
      },
    },
  });
