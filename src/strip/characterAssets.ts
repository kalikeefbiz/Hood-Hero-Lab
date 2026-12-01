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
const packed = (id: string, heightM: number, walk: number, run: number): CharacterAssetEntry => ({
  modelUrl: `${DIR}/${id}.glb`,
  clips: { idle: `${DIR}/${id}.glb#Idle`, walk: `${DIR}/${id}.glb#Walk`, run: `${DIR}/${id}.glb#Run` },
  heightM,
  clipSpeedMps: { walk, run },
});

export const CITY_CHARACTER_ASSETS: Readonly<Record<string, CharacterAssetEntry>> = {
  quanny: {
    modelUrl: `${DIR}/quanny.glb`,
    clips: { idle: `${DIR}/quanny-idle.glb`, walk: `${DIR}/quanny-walk.glb`, run: `${DIR}/quanny-run.glb` },
    heightM: 1.9,
    clipSpeedMps: { walk: 0.92, run: 2.73 },
  },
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
