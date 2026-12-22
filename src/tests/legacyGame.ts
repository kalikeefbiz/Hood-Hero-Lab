import { newGame as freshGame } from "../core/Simulation";
import { newStreetLife } from "../systems/StreetLifeState";

/** Existing-system probes bypass the onboarding gates while retaining the Chains incident. They were sized for $125 in hand. */
export const newGame: typeof freshGame = (...args) => {
  const s = freshGame(...args);
  s.streetLife = newStreetLife(true);
  s.characters.player.wallet.clean = 125;
  return s;
};

export { enterGameplay } from "../core/Simulation";
