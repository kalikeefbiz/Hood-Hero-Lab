// Unified street-person drawing seam shared between Gemini's simulation (src/sim/**)
// and Claude's city renderer (src/strip/crowd.ts, src/strip/living.ts).
//
// Every person visible on a street — canonical named NPCs and unnamed passersby alike —
// can be read through this single lightweight snapshot interface.

/** Demographic, civic, or faction bucket used by Claude's visual pass (C14). */
export type StreetPersonKind =
  | "resident"
  | "elder"
  | "youth"
  | "worker"
  | "commuter"
  | "shopper"
  | "hustler"
  | "unhoused"
  | "police"
  | "blocks"
  | "backstreet"
  | "angels"
  | "blips"
  | "muds"
  | "named";

/** Observable street activity for animation / pose selection. */
export type StreetPersonActivity =
  | "walk"
  | "run"
  | "flee"
  | "wait"
  | "post_up"
  | "talk"
  | "browse"
  | "eat"
  | "sit"
  | "work"
  | "carry"
  | "board";

/** What somebody's body is doing while `doing` says "wait", "post_up", "talk" or "sit". Drawn by streetPose.ts. */
export type StreetActKind =
  | "talk" | "listen" | "phone" | "smoke" | "lean" | "sit" | "chess" | "dice" | "warm" | "sweep" | "vend" | "vigil"
  | "ball" | "kick" | "watch" | "backoff" | "duck" | "fists" | "deal"
  /** A gun out and up: drawn by the body itself, not as a gesture. */
  | "gun";

/** What a pair of hands is doing in a fistfight (systems/Fists.ts). */
export type FistMove = "guard" | "swing" | "slip" | "shove" | "hit" | "done";
export type Punch = "jab" | "cross" | "hook" | "upper" | "wild";
/** The move, how far through it (0 to 1, landing at 0.5), and which hand. The rest is left out when nobody is keeping track of it. */
export interface FistAct {
  move: FistMove; at: number; side: 1 | -1;
  /** Which punch this is. */
  how?: Punch;
  /** The last thing that landed on them, and how many have: a new number is a new one. `hard`: 1 is a clean punch's worth of ordinary. */
  took?: { n: number; how: Punch | "shove"; side: 1 | -1; hard: number };
  /** 0 fresh to 1 nothing left. */
  tired?: number;
  /** Metres to whoever they are fighting. */
  far?: number;
}

/** Something to sit on or lean against: the body is drawn here, stepping back from where the simulation has them. */
export interface StreetSeat {
  x: number;
  z: number;
  facing: number;
  /** Top of what they sit on, above the ground in metres. 0 is a wall at their back. */
  height: number;
  /** How far above the ground their feet rest: the step below. */
  foot: number;
}

export interface StreetAct {
  kind: StreetActKind;
  seat?: StreetSeat;
  /** In a game: the ball is in their hands, and seconds into a shot, a throw or a kick. */
  has?: boolean;
  shot?: number;
  /** Their turn to speak. */
  speaks?: boolean;
  /** In a fistfight. */
  fist?: FistAct;
  /** Something changing hands: 0 to 1 through it, and what is in this person's hand right now. */
  deal?: { at: number; shows: "goods" | "cash" | null };
}

/**
 * Where the host has somebody while the player talks to them or fights them: the simulation leaves them alone until
 * they are let go. Held people are never taken off the street.
 */
export interface HeldPerson {
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** Null leaves them doing what they were doing (sitting on the steps, say). */
  act: StreetAct | null;
}

/** A ball in play, in metres; y is above the ground. */
export interface StreetBall {
  id: string;
  kind: "ball" | "kick";
  x: number;
  y: number;
  z: number;
}

/**
 * Authoritative per-frame street snapshot for any person near the player.
 * Unnamed people are excluded from Codex's `peopleHere` and campaign saves.
 */
export interface StreetPerson {
  police?: Pick<import("../systems/PoliceState").Officer, "role"|"duty"|"equipment"|"destination">;
  /** Stable identifier while this person exists in the active street pool. */
  id: string;
  /** Present only for canonical named characters (matches GameState.characters). */
  characterId?: string;
  /** Visual / social category; unknown kinds fall back to a plain neutral body in C14. */
  kind: StreetPersonKind;
  /** Deterministic seed so the same person always keeps the same body/palette/gait. */
  look: number;
  /** World coordinates in metres (Three.js XZ plane; optional y for elevated stairs/platforms). */
  x: number;
  z: number;
  y?: number;
  /** Facing / travel heading in radians about +Y (0 = +Z south). */
  heading: number;
  /** Ground speed in m/s. */
  speed: number;
  /** Observable activity for pose / clip selection. */
  doing: StreetPersonActivity;
  /** The detail of it, for the body to show. */
  act?: StreetAct;
  /** IDs of walking companions or conversation partners, when together. */
  withIds?: string[];
  /** Present (0 or 1) while engaged in an active street fight (PR #283 / CCJ-02 seam). */
  strike?: number;
  /**
   * Diagnostic / inspector provenance (never shown directly to players per AGENTS.md 00K):
   * where they came from, where they are headed, and why they are taking this street.
   */
  provenance?: StreetPersonProvenance;
}

export interface StreetPersonProvenance {
  originLabel: string;
  destinationLabel: string;
  reason: string;
  originNodeId: string;
  destinationNodeId: string;
  /** True when this person lives, works, or has a personal/family tie on their current block. */
  hasLocalTie?: boolean;
  /** Current TurfBlock id (for ?dev inspector and street-audit.ts only). */
  blockId?: string;
}

export interface StreetBody {
  /** Which way a named person looks, for who saw what. */
  heading?: number;
  id?: string;
  kind?: StreetPersonKind;
  x: number;
  z: number;
  vx?: number;
  vz?: number;
  radius?: number;
}

/** Structural fight contract shared with Vesper's police simulation (PR #283 / CCJ-02). */
export interface StreetFight {
  ids: readonly [string, string];
  x: number;
  z: number;
}

/** View & host frame context passed from the city host when stepping unnamed street people. */
export interface StreetCrowdContext {
  /** Player world position in metres. */
  player: { x: number; z: number };
  /** Camera visibility test (true if (x, z) is inside the player's view frustum). */
  seen: (x: number, z: number) => boolean;
  /** Desired active unnamed crowd count (driven by phone FPS budget * time-of-day busyness). */
  targetCount: number;
  /** Current hour of day in [0, 24) from World Clock V3. */
  hourOfDay: number;
  /** Optional campaign day number (for situation witness & word-of-mouth timestamps). */
  day?: number;
  /** Optional campaign minuteOfDay in [0, 1440) (defaults to hourOfDay * 60). */
  minuteOfDay?: number;
  /** Active combat / gunfire / threat position, if any. */
  danger?: { x: number; z: number } | null;
  /** Active street fight (PR #283 / CCJ-02 seam); nearby crowd watches or steers clear. */
  fight?: StreetFight | null;
  /** Additional physical bodies to steer around (e.g. player, named NPCs, police officers). */
  extraBodies?: readonly StreetBody[];
}
