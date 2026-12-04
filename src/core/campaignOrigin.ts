import type { ZoneId } from "./GameState";
/** Where every new campaign starts. Its own module so the main menu can read it without loading the engine. */
export const CAMPAIGN_ORIGIN: ZoneId = "reservoir";
