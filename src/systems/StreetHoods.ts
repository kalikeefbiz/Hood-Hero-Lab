// What changes from hood to hood when nobody handed the player a mission: who runs the ground under their feet, whether
// anybody there has a reason to stop them, and what the same answer is worth. The owner's canon (2026-12-30): the
// Southside is where the player grew up, the Westside is where they just moved, the Eastside and the Nawf don't know
// them and don't care to until they have a reason.
import type { FactionId, ZoneId } from "../core/GameState";
import type { GeoDistrictId } from "../strip/cityGeography";
import type { StreetPersonKind } from "../sim/streetTypes";
import type { CameFor } from "./StreetTalk";
import type { StreetName } from "./StreetName";

/** Where somebody is standing. `hood` is what the engine and a reputation go by; `area` is the exact part of town. */
export interface Ground { hood: ZoneId; area: GeoDistrictId; /** Whose block. Two when they are fighting over it, none Downtown. */ crews: readonly FactionId[] }

/** new-face: nobody here has seen you. bandana: you have their color in your pocket. war: you could be with the other side. */
export type Why = "new-face" | "bandana" | "war";
/** Whether a crew has any reason to stop the player here, and how many seconds it takes them. Null: they let you walk. */
export function reason(at: Ground, known: boolean, flag: NonNullable<StreetName["flag"]>): { why: Why; after: number } | null {
  if (known || !at.crews.length) return null;
  if (at.crews.includes("angels")) return flag === "worn" ? { why: "bandana", after: 18 } : null;
  if (at.crews.includes("blips") || at.crews.includes("muds")) return at.crews.length > 1 ? { why: "war", after: 40 } : null;
  return { why: "new-face", after: 18 };
}

/** White is an Angels color: theirs to take back in Rio Gabriel, an enemy's in the Reservoir, and cloth anywhere else. */
export const mindsBandana = (by: StreetPersonKind) => by === "angels" || by === "blocks";

/**
 * "Back Street. Mega my cousin", by who hears it. Saying it always means more, at home too. The Reservoir is good with
 * Back Street and is the plain RISK.claim; the Eastside and the Nawf may know Mega's name, and it buys nothing.
 */
export const CLAIM_RISK: Partial<Record<StreetPersonKind, Record<CameFor, number>>> = {
  backstreet: { check: 0.1, take: 0.3, fight: 0.8 },
  angels: { check: 0.6, take: 0.85, fight: 1 },
  blips: { check: 0.5, take: 0.75, fight: 1 },
  muds: { check: 0.5, take: 0.75, fight: 1 },
};
