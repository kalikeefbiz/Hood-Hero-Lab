import { STARTING_FACTION_RELATIONS } from "../content/factions";
import type { FactionId, GameState, ID } from "../core/GameState";

export type AuthoritativePoliticalStance =
  | "allied"
  | "friendly-neutral"
  | "neutral"
  | "tense"
  | "hostile"
  | "active-war";

export interface PersistedFactionRelation {
  factions: [FactionId, FactionId];
  stance: AuthoritativePoliticalStance;
  /** True only for formal alliances; friendly-neutral never imposes mandatory alliance obligations. */
  hasAllianceObligation: boolean;
  startedDay: number;
  lastChangedDay: number;
  sourceEventId?: ID;
}

export interface StationIncidentState {
  resolved: boolean;
  /** Flexible Week 2 trigger day (Day 8..10) fixed deterministically from initial campaign seed. */
  targetDay?: number;
  resolvedDay: number | null;
  eventId: ID | null;
  participants: readonly ["quanny", "babycanon"];
  locationId: "nawf.el-station";
}

export interface PersistedPoliticsState {
  relations: PersistedFactionRelation[];
  stationIncident: StationIncidentState;
  /** Deduplication ledger for resolved autonomous proposals across save/load. */
  resolvedProposalIds: ID[];
}

const MAX_RESOLVED_PROPOSALS = 200;

export function canonicalFactionPair(
  a: FactionId,
  b: FactionId,
): [FactionId, FactionId] {
  return a < b ? [a, b] : [b, a];
}

export function newPoliticsState(startDay = 1, seed = 2026): PersistedPoliticsState {
  const relations: PersistedFactionRelation[] = STARTING_FACTION_RELATIONS.map(
    ({ factions: [a, b], stance }) => ({
      factions: canonicalFactionPair(a, b),
      stance,
      hasAllianceObligation: false,
      startedDay: startDay,
      lastChangedDay: startDay,
    }),
  );

  return {
    relations,
    stationIncident: {
      resolved: false,
      targetDay: 8 + (Math.abs(seed) % 3),
      resolvedDay: null,
      eventId: null,
      participants: ["quanny", "babycanon"],
      locationId: "nawf.el-station",
    },
    resolvedProposalIds: [],
  };
}

/**
 * Returns authoritative persisted politics state, lazily hydrating it from
 * `STARTING_FACTION_RELATIONS` and live `s.factions` for backward compatibility
 * with pre-Phase-2 saves.
 */
export function politicsOf(s: GameState): PersistedPoliticsState {
  if (!s.politics) {
    const hydrated = newPoliticsState(1);
    // Reconcile against any live allies/enemies already persisted in legacy save `s.factions`.
    const factionIds = Object.keys(s.factions) as FactionId[];
    for (let i = 0; i < factionIds.length; i += 1) {
      for (let j = i + 1; j < factionIds.length; j += 1) {
        const a = factionIds[i]!;
        const b = factionIds[j]!;
        const fa = s.factions[a];
        const fb = s.factions[b];
        const [pa, pb] = canonicalFactionPair(a, b);
        const existing = hydrated.relations.find(
          (r) => r.factions[0] === pa && r.factions[1] === pb,
        );
        const isAlly = fa.allies.includes(b) || fb.allies.includes(a);
        const isEnemy = fa.enemies.includes(b) || fb.enemies.includes(a);

        if (isAlly) {
          if (existing) {
            existing.stance = "allied";
            existing.hasAllianceObligation = true;
          } else {
            hydrated.relations.push({
              factions: [pa, pb],
              stance: "allied",
              hasAllianceObligation: true,
              startedDay: 1,
              lastChangedDay: s.day,
            });
          }
        } else if (isEnemy) {
          if (!existing) {
            hydrated.relations.push({
              factions: [pa, pb],
              stance: "hostile",
              hasAllianceObligation: false,
              startedDay: 1,
              lastChangedDay: s.day,
            });
          } else if (
            existing.stance !== "hostile" &&
            existing.stance !== "active-war"
          ) {
            existing.stance = "hostile";
            existing.hasAllianceObligation = false;
          }
        } else if (
          existing &&
          (existing.stance === "hostile" || existing.stance === "active-war")
        ) {
          existing.stance = "neutral";
          existing.hasAllianceObligation = false;
        }
      }
    }
    s.politics = hydrated;
  }
  return s.politics;
}

export function getPoliticalRelation(
  s: GameState,
  a: FactionId,
  b: FactionId,
): PersistedFactionRelation | undefined {
  if (a === b) return undefined;
  const [pa, pb] = canonicalFactionPair(a, b);
  return politicsOf(s).relations.find(
    (r) => r.factions[0] === pa && r.factions[1] === pb,
  );
}

export function getPoliticalStance(
  s: GameState,
  a: FactionId,
  b: FactionId,
): AuthoritativePoliticalStance {
  if (a === b) return "allied";
  return getPoliticalRelation(s, a, b)?.stance ?? "neutral";
}

export function activeWarPairs(s: GameState): [FactionId, FactionId][] {
  return politicsOf(s)
    .relations.filter((r) => r.stance === "active-war")
    .map((r) => [r.factions[0], r.factions[1]]);
}

export function isAtWar(s: GameState, a: FactionId, b: FactionId): boolean {
  return getPoliticalStance(s, a, b) === "active-war";
}

/**
 * Authoritatively updates the political stance between two factions and keeps
 * `s.factions[a/b].allies` and `.enemies` synchronized in one atomic step.
 *
 * Friendly neutrality NEVER imposes mandatory alliance obligations, so
 * transitioning (a, b) into `active-war` does not draw in third-party
 * `friendly-neutral` factions.
 */
export function setPoliticalStance(
  s: GameState,
  a: FactionId,
  b: FactionId,
  stance: AuthoritativePoliticalStance,
  options: {
    sourceEventId?: ID;
    hasAllianceObligation?: boolean;
  } = {},
): PersistedFactionRelation {
  if (a === b) {
    throw new Error(`Cannot set political stance of faction ${a} with itself.`);
  }
  const politics = politicsOf(s);
  const [pa, pb] = canonicalFactionPair(a, b);
  const hasAllianceObligation =
    stance === "allied" ? (options.hasAllianceObligation ?? true) : false;

  let rel = politics.relations.find(
    (r) => r.factions[0] === pa && r.factions[1] === pb,
  );
  if (!rel) {
    rel = {
      factions: [pa, pb],
      stance,
      hasAllianceObligation,
      startedDay: s.day,
      lastChangedDay: s.day,
      ...(options.sourceEventId ? { sourceEventId: options.sourceEventId } : {}),
    };
    politics.relations.push(rel);
  } else {
    rel.stance = stance;
    rel.hasAllianceObligation = hasAllianceObligation;
    rel.lastChangedDay = s.day;
    if (options.sourceEventId) {
      rel.sourceEventId = options.sourceEventId;
    }
  }

  // Synchronize legacy GameState faction allies/enemies edges so every subsystem sees one truth.
  const fa = s.factions[pa];
  const fb = s.factions[pb];
  if (fa && fb) {
    fa.allies = fa.allies.filter((id) => id !== pb);
    fb.allies = fb.allies.filter((id) => id !== pa);
    fa.enemies = fa.enemies.filter((id) => id !== pb);
    fb.enemies = fb.enemies.filter((id) => id !== pa);

    if (stance === "allied") {
      fa.allies.push(pb);
      fb.allies.push(pa);
    } else if (stance === "hostile" || stance === "active-war") {
      fa.enemies.push(pb);
      fb.enemies.push(pa);
    }
  }

  return rel;
}

export function isProposalResolved(s: GameState, proposalId: ID): boolean {
  return politicsOf(s).resolvedProposalIds.includes(proposalId);
}

export function markProposalResolved(s: GameState, proposalId: ID): void {
  const politics = politicsOf(s);
  if (politics.resolvedProposalIds.includes(proposalId)) return;
  politics.resolvedProposalIds.push(proposalId);
  if (politics.resolvedProposalIds.length > MAX_RESOLVED_PROPOSALS) {
    politics.resolvedProposalIds.splice(
      0,
      politics.resolvedProposalIds.length - MAX_RESOLVED_PROPOSALS,
    );
  }
}
