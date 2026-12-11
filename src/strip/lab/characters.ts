// Character Lab registry: every character the Lab can load. Adding a character is one entry here (or, for a
// city NPC, nothing: every model registered in characterAssets.ts appears automatically, built exactly as
// the city builds it). Each entry returns the same AvatarSpec the game uses, so the Lab loads the model
// through the game's own Avatar class, loader, materials and skinning (docs/CHARACTER_LAB.md).
import {
  bodyMaleV1, libraryBody, LIBRARY_BODIES, protagonistMale, protagonistMC, protagonistMCDec5, TEMP_AVATAR, type AvatarSpec,
} from "../player/avatar";
import { CITY_CHARACTER_ASSETS, LIKENESS_CHARACTERS } from "../characterAssets";

export type LabGroup = "player" | "npc" | "legacy" | "body";

export interface LabCharacter {
  id: string;
  label: string;
  group: LabGroup;
  /** Where the game uses it (one line, for the report). */
  usedIn: string;
  spec: () => AvatarSpec;
  /** Anything the reviewer must know about how it is shown here. */
  note?: string;
}

/** A city NPC exactly as src/strip/living.ts builds it from the asset registry. */
function citySpec(id: string): AvatarSpec {
  const e = CITY_CHARACTER_ASSETS[id];
  return {
    model: e.modelUrl,
    clips: { idle: e.clips.idle, walk: e.clips.walk!, run: e.clips.run! },
    height: e.heightM ?? 1.8,
    clipSpeed: e.clipSpeedMps ?? { walk: 1.4, run: 3.6 },
    phaseSync: LIKENESS_CHARACTERS.has(id),
  };
}

const LABEL: Record<string, string> = {
  justice: "Justice", quanny: "Quanny", mookie: "Mookie", "lil-deuce": "Lil Deuce", "mr-lewis": "Mr. Lewis", flacco: "Flacco", mega: "Mega",
};

const BODY_DIR = "assets/models/characters";

export const LAB_CHARACTERS: LabCharacter[] = [
  // The playable MC comes first: he is the quality bar (C1, C3).
  { id: "mc", label: "MC (likeness, player)", group: "player", usedIn: "The player avatar in strip.html", spec: protagonistMC },
  ...Object.keys(CITY_CHARACTER_ASSETS).map((id): LabCharacter => ({
    id, label: LABEL[id] ?? id,
    group: LIKENESS_CHARACTERS.has(id) ? "npc" : "legacy",
    usedIn: "City NPC (characterAssets.ts)",
    spec: () => citySpec(id),
    note: LIKENESS_CHARACTERS.has(id) ? undefined : "Legacy rig from before the canonical skeleton (AGENTS.md 00C).",
  })),
  { id: "mc-dec5", label: "MC, 5 December (legacy)", group: "legacy", usedIn: "strip.html?avatar=mc-dec5 (comparison only)", spec: protagonistMCDec5,
    note: "Meshy 24-bone rig: no fingers, no twist bones." },
  { id: "round5", label: "Round 5 protagonist (legacy)", group: "legacy", usedIn: "strip.html?avatar=round5 (comparison only)", spec: () => protagonistMale("face-01"),
    note: "Shown with head face-01 and no clothes: its wardrobe is dressed from gameplay state, which the Lab doesn't run." },
  { id: "quanny-board", label: "Quanny, board model (legacy)", group: "legacy", usedIn: "The frozen board (src/board/models.ts)",
    spec: () => ({ model: `${BODY_DIR}/quanny.glb`, clips: { idle: `${BODY_DIR}/quanny-idle.glb`, walk: `${BODY_DIR}/quanny-walk.glb`, run: `${BODY_DIR}/quanny-run.glb` },
      height: 1.8, clipSpeed: { walk: 1.4, run: 3.6 } }),
    note: "Shown at 1.8 m; the board draws it at its own scale." },
  { id: "temp-avatar", label: "Stand-in mannequin (legacy)", group: "legacy", usedIn: "Former stand-in player avatar (Mega's rig, grey)", spec: () => TEMP_AVATAR },
  { id: "body-male-v1", label: "Body male v1 (approved base)", group: "body", usedIn: "Base body; strip.html?avatar=body-v1", spec: bodyMaleV1 },
  { id: "body-female-v1", label: "Body female v1 (approved base)", group: "body", usedIn: "Base body (not in the city)", spec: () => {
    const model = `${BODY_DIR}/body-female-v1/body_female_v1.glb`;
    return { model, clips: { idle: `${model}#Idle`, walk: `${model}#Walk`, run: `${model}#Run`, stop: undefined },
      height: 1.70, clipSpeed: { walk: 1.5, run: 3.73 }, phaseSync: true };
  } },
  ...Object.keys(LIBRARY_BODIES).map((key): LabCharacter => ({
    id: `body-${key}`, label: `Library body ${key}`, group: "body", usedIn: `strip.html?avatar=body-${key} (developer comparison)`,
    spec: () => libraryBody(key)!,
  })),
];

export const labCharacter = (id: string) => LAB_CHARACTERS.find((c) => c.id === id);
