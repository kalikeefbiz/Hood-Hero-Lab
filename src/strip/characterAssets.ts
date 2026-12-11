// Approved character rigs for the city, by canonical character id. Claude owns this list: a new
// or replaced model is registered here and nowhere else. Gemini's AvatarAdapter reads it through
// the CharacterAssetRegistry contract (src/render/CharacterAssetRegistry.ts) and labels everyone
// without an entry as a temporary stand-in.
//
// Paths are relative to the site root (public/). heightM and clipSpeedMps come from each
// character's delivery manifest; the renderer scales the model to heightM and speeds the walk and
// run clips to the simulation's ground speed so feet don't slide.
import {
  createCharacterAssetRegistry,
  type CharacterAssetEntry,
  type MutableCharacterAssetRegistry,
} from "../render/CharacterAssetRegistry";

const DIR = "assets/models/characters";

/** One file with Idle/Walk/Run inside (the CHARACTER_PIPELINE.md delivery format). */
const packed = (id: string, heightM: number, walk: number, run: number, dir = DIR): CharacterAssetEntry => ({
  modelUrl: `${dir}/${id}.glb`,
  clips: { idle: `${dir}/${id}.glb#Idle`, walk: `${dir}/${id}.glb#Walk`, run: `${dir}/${id}.glb#Run` },
  heightM,
  clipSpeedMps: { walk, run },
});

/**
 * Characters built on the canonical skeleton with the likeness pipeline (art/incoming/<id>/, copied to
 * public/assets/models/characters/npc/<id>.glb, beside the legacy files the old board still loads). Their Walk and Run start on the same foot, so the renderer
 * plays them on one shared phase (AvatarSpec.phaseSync) and the feet stay planted through the walk/run
 * blend. Height and speeds are the delivery manifest's (heightM, clips.Walk/Run.speedMps).
 */
export const LIKENESS_CHARACTERS: ReadonlySet<string> = new Set(["justice", "quanny", "mookie", "lil-deuce"]);
const NPC = `${DIR}/npc`;

export const CITY_CHARACTER_ASSETS: Readonly<Record<string, CharacterAssetEntry>> = {
  // Justice (art/incoming/justice, 2026-12-10): planted Walk v2 at 1.47 m/s, library Run at 3.9 m/s.
  justice: packed("justice", 1.78, 1.47, 3.9, NPC),
  // Quanny rebuilt from the quanny-alt reference on the canonical skeleton (art/incoming/quanny, 2026-12-10), with
  // his earlier model's head. The legacy files (quanny.glb, -idle/-walk/-run) stay for the frozen board.
  quanny: packed("quanny", 1.925, 1.61, 4.41, NPC),
  // Mookie and Lil Deuce (art/incoming/<id>, 2026-12-11): Meshy heads, planted Walk v2.
  mookie: packed("mookie", 1.816, 1.52, 4.07, NPC),
  "lil-deuce": packed("lil-deuce", 1.835, 1.52, 4.17, NPC),
  "mr-lewis": packed("mr-lewis", 1.78, 0.75, 2.42),
  flacco: packed("flacco", 1.78, 0.75, 2.06),
  // Mega is a Southside character; registered so he renders correctly when he is in the Reservoir.
  mega: {
    modelUrl: `${DIR}/mega.glb`,
    clips: { walk: `${DIR}/mega-walk.glb`, run: `${DIR}/mega-run.glb` },
  },
};

export function createCityCharacterAssets(): MutableCharacterAssetRegistry {
  return createCharacterAssetRegistry(CITY_CHARACTER_ASSETS);
}
