import type { Expression } from "../ui/characterArt";
import type { Action } from "./ActionEngine";
import type { EncounterInstance, GameState } from "./GameState";
export type EncounterEffect =
  | { type: "life"; choice: "gift" | "aftermath" }
  | { type: "quanny"; choice: string }
  | { type: "danger"; choice: import("../systems/Danger").StreetResponse }
  | {
      type: "street";
      choice: string;
      supplier?: string;
      arrangement?: "cash" | "consignment";
      agreementId?: string;
      amount?: number;
    }
  | {
      type: "crew";
      choice: string;
      activity?: import("./GameState").CrewActivity;
      compensation?: number;
      assignmentId?: string;
    }
  | { type: "workplace"; choice: string }
  | { type: "clarify" | "promise" | "decline" | "delay" | "leave" | "acknowledge" }
  | { type: "action"; action: Action };
export interface EncounterResponse {
  id: string;
  label: string;
  detail?: string;
  effect: EncounterEffect;
  requirement?: (s: GameState, encounter: EncounterInstance) => string | null;
}
export interface EncounterDefinition {
  id: string;
  type: "request" | "reaction";
  participants: string[];
  priority: number;
  trigger: (
    s: GameState,
  ) => { key: string; eventId?: string; incidentId?: string }[];
  eligible: (s: GameState, e: EncounterInstance) => boolean;
  speaker?: (s: GameState, e: EncounterInstance) => string;
  expression?: (s: GameState, e: EncounterInstance) => Expression;
  dialogue: (s: GameState, e: EncounterInstance) => string;
  responses: (s: GameState, e: EncounterInstance) => EncounterResponse[];
  /** What the button says when this is waiting for you, instead of "Continue conversation". */
  openLabel?: string;
  rules: { replay: "contextual" | "read-only"; expiresWithIncident: boolean };
}
