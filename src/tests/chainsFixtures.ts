import { moveTo } from "../board/presence";
import { player, type GameState } from "../core/GameState";
import { advanceDay } from "../core/TimeSystem";
import { dealOpen } from "../systems/Chains";
import { incidentPromise } from "../systems/Commitments";
import { openStoryline, respondEncounter, syncEncounters } from "../systems/Encounters";
import { TRIO_SPOT } from "../systems/StoryPlaces";

/** Put aside whatever chance encounter the day brought, so a test can get to its own subject. */
export function clearScenes(state: GameState): GameState {
  const s = structuredClone(state);
  for (const scene of s.danger.scenes) scene.status = "left";
  for (const e of s.encounters) if (e.dangerSceneId || e.definitionId === "quanny") e.status = "closed";
  syncEncounters(s);
  return s;
}

/** Give Mega your word, let the day turn, and stand in front of Joker with `clean` dollars on you. */
export function atJoker(state: GameState, clean?: number): GameState {
  let s = state;
  if (!incidentPromise(s, "the-chains")) {
    s = openStoryline(s, "the-chains");
    const request = s.encounters.find((e) => e.definitionId === "mega-chains-request" && e.status === "active")!;
    s = respondEncounter(s, request.id, "promise").state;
  }
  if (!dealOpen(s)) s = advanceDay(s);
  s = clearScenes(moveTo(s, TRIO_SPOT));
  if (clean !== undefined) player(s).wallet = { clean, illicit: 0 };
  return s;
}
