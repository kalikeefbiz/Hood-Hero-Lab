// The loading contract between the app shell (app.ts) and the city (city.ts). Kept free of three.js
// and the engine so the menu can import it without pulling either in.

/** Initialization stages, in the order they run. Each one reports real work, never a timer. */
export const STAGES = [
  { id: "code", label: "Loading the game" },
  { id: "renderer", label: "Starting the renderer" },
  { id: "campaign", label: "Opening your campaign" },
  { id: "simulation", label: "Waking up the neighborhood" },
  { id: "environment", label: "Building the streets" },
  { id: "characters", label: "Bringing people out" },
  { id: "shaders", label: "Preparing the street" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];

export interface LoadReport {
  stage: StageId;
  /** Units finished in this stage (files, people), when it counts any. */
  done?: number;
  total?: number;
  /** Bytes downloaded so far in this stage, when it downloads. */
  bytes?: number;
  /** A short line for the screen ("The Reservoir", "Lab autosave, day 4"). */
  detail?: string;
}
export type Reporter = (r: LoadReport) => void;

/** What the player chose on the menu (or a developer URL chose for them). */
export type StartChoice =
  | { kind: "new"; name: string }
  | { kind: "continue" }
  /** A throwaway campaign that is never saved: ?sandbox, ?select and neighborhood previews. */
  | { kind: "sandbox" };

/** Initialization failed in a way the player can retry. */
export class LoadError extends Error {
  constructor(message: string, readonly files: string[] = []) {
    super(message);
    this.name = "LoadError";
  }
}

/** A running city. `dispose` releases everything it created; it is safe to call twice. */
export interface CityHandle {
  /** Save the campaign now (no-op in a sandbox). */
  save(): void;
  dispose(): void;
  readonly disposed: boolean;
}
