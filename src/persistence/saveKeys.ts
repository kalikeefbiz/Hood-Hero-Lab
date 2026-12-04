// The Lab's localStorage keys. Its own module so the main menu can tell whether there is a game to
// continue without loading the engine (SaveSystem re-exports both).
// Separate from the production game, even on the same web origin. The /next/ preview build sets
// VITE_SAVE_SUFFIX so it never reads or overwrites the main Lab's saves.
export const SAVE_KEY =
  "blackhouse.hoodhero-lab.v3" +
  ((import.meta.env?.VITE_SAVE_SUFFIX as string | undefined) ?? "");
export const AUTO_KEY = SAVE_KEY + ".auto";
