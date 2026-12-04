import type { FactionId } from "../../core/GameState";
import type {
  FactionInternalTensionState,
  FactionPoliticsSnapshot,
  FactionRelationState,
  InternalTensionTrajectory,
  PoliticalDriverKind,
  PoliticalDriverRecord,
  PoliticalStance,
} from "./types";

const MAX_DRIVER_LOG = 12;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function factionPairKey(a: FactionId, b: FactionId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function orderedFactionPair(a: FactionId, b: FactionId): [FactionId, FactionId] {
  return a < b ? [a, b] : [b, a];
}

export interface InitialFactionRelationInput {
  factionA: FactionId;
  factionB: FactionId;
  stance: PoliticalStance;
  hostility?: number;
  cooperation?: number;
  economicTies?: number;
  personalBond?: number;
  hasAllianceObligation?: boolean;
}

export interface InitialInternalTensionInput {
  factionId: FactionId;
  leaderId: string;
  legitimacyMomentum?: number;
  streetPushback?: number;
}

export interface PoliticalDriverInput {
  kind: PoliticalDriverKind;
  deltaHostility?: number;
  deltaCooperation?: number;
  deltaEconomicTies?: number;
  deltaPersonalBond?: number;
  /** Optional authoritative stance override (e.g., an unavoidable event escalating to active_warfare). */
  forceStance?: PoliticalStance;
  summary: string;
  day: number;
  minuteOfDay: number;
  sourceEventId?: string;
}

export interface InternalTensionDriverInput {
  kind: PoliticalDriverKind;
  deltaLegitimacy?: number;
  deltaStreetPushback?: number;
  summary: string;
  day: number;
  minuteOfDay: number;
  sourceEventId?: string;
}

export interface PoliticalShiftResult {
  previousStance: PoliticalStance;
  nextStance: PoliticalStance;
  changed: boolean;
  relation: FactionRelationState;
}

function defaultScoresForStance(stance: PoliticalStance): {
  hostility: number;
  cooperation: number;
  economicTies: number;
  personalBond: number;
  hasAllianceObligation: boolean;
} {
  switch (stance) {
    case "allied":
      return {
        hostility: 5,
        cooperation: 85,
        economicTies: 70,
        personalBond: 45,
        hasAllianceObligation: true,
      };
    case "friendly_neutrality":
      return {
        hostility: 10,
        cooperation: 58,
        economicTies: 52,
        personalBond: 15,
        hasAllianceObligation: false,
      };
    case "neutral":
      return {
        hostility: 18,
        cooperation: 25,
        economicTies: 25,
        personalBond: 0,
        hasAllianceObligation: false,
      };
    case "tense":
      return {
        hostility: 44,
        cooperation: 14,
        economicTies: 18,
        personalBond: -18,
        hasAllianceObligation: false,
      };
    case "escalating_hostility":
      return {
        hostility: 66,
        cooperation: 6,
        economicTies: 8,
        personalBond: -45,
        hasAllianceObligation: false,
      };
    case "active_warfare":
      return {
        hostility: 92,
        cooperation: 0,
        economicTies: 0,
        personalBond: -75,
        hasAllianceObligation: false,
      };
  }
}

function deriveStanceFromScores(rel: FactionRelationState): PoliticalStance {
  if (rel.hostility >= 80) return "active_warfare";
  if (rel.hostility >= 55) return "escalating_hostility";
  if (rel.hostility >= 35) return "tense";
  if (rel.hasAllianceObligation && rel.cooperation >= 75 && rel.hostility < 20) {
    return "allied";
  }
  if (rel.cooperation >= 45 && rel.hostility < 30) {
    return "friendly_neutrality";
  }
  return "neutral";
}

function computeInternalTensionMetrics(
  legitimacyMomentum: number,
  streetPushback: number,
): { tensionLevel: number; trajectory: InternalTensionTrajectory } {
  const leg = clamp(legitimacyMomentum, 0, 100);
  const street = clamp(streetPushback, 0, 100);
  // Tension peaks when both pulls are active and competing against each other.
  const minPull = Math.min(leg, street);
  const diff = leg - street;
  const tensionLevel = round2(clamp(minPull * 1.15 + Math.abs(diff) * 0.25, 0, 100));

  let trajectory: InternalTensionTrajectory = "balanced";
  if (leg >= 55 && street >= 55) {
    trajectory = "strained_split";
  } else if (diff >= 18) {
    trajectory = "legitimate_shift";
  } else if (diff <= -18) {
    trajectory = "street_pushback";
  }
  return { tensionLevel, trajectory };
}

/**
 * Domain-agnostic BHWE Faction Politics & Internal Tension Engine.
 *
 * Models dynamic inter-faction political stances (including non-binding
 * `friendly_neutrality`, `escalating_hostility`, and `active_warfare`) and
 * emergent intra-faction tensions without predetermining outcomes or mutating
 * authoritative Codex `GameState`.
 */
export class FactionPoliticsEngine {
  private readonly relations = new Map<string, FactionRelationState>();
  private readonly internalTensions = new Map<FactionId, FactionInternalTensionState>();

  constructor(options?: {
    initialRelations?: readonly InitialFactionRelationInput[];
    initialInternalTensions?: readonly InitialInternalTensionInput[];
    day?: number;
  }) {
    const startDay = options?.day ?? 1;
    for (const item of options?.initialRelations ?? []) {
      if (item.factionA === item.factionB) continue;
      const [a, b] = orderedFactionPair(item.factionA, item.factionB);
      const defaults = defaultScoresForStance(item.stance);
      const state: FactionRelationState = {
        factionA: a,
        factionB: b,
        stance: item.stance,
        hostility: round2(clamp(item.hostility ?? defaults.hostility, 0, 100)),
        cooperation: round2(clamp(item.cooperation ?? defaults.cooperation, 0, 100)),
        economicTies: round2(clamp(item.economicTies ?? defaults.economicTies, 0, 100)),
        personalBond: round2(clamp(item.personalBond ?? defaults.personalBond, -100, 100)),
        hasAllianceObligation:
          item.stance === "friendly_neutrality"
            ? false
            : (item.hasAllianceObligation ?? defaults.hasAllianceObligation),
        lastUpdatedDay: startDay,
        recentDrivers: [],
      };
      this.relations.set(factionPairKey(a, b), state);
    }

    for (const item of options?.initialInternalTensions ?? []) {
      const leg = round2(clamp(item.legitimacyMomentum ?? 50, 0, 100));
      const street = round2(clamp(item.streetPushback ?? 50, 0, 100));
      const metrics = computeInternalTensionMetrics(leg, street);
      this.internalTensions.set(item.factionId, {
        factionId: item.factionId,
        leaderId: item.leaderId,
        legitimacyMomentum: leg,
        streetPushback: street,
        tensionLevel: metrics.tensionLevel,
        trajectory: metrics.trajectory,
        lastUpdatedDay: startDay,
        recentDrivers: [],
      });
    }
  }

  private ensureRelation(a: FactionId, b: FactionId, day: number): FactionRelationState {
    const key = factionPairKey(a, b);
    let rel = this.relations.get(key);
    if (!rel) {
      const [fa, fb] = orderedFactionPair(a, b);
      const defaults = defaultScoresForStance("neutral");
      rel = {
        factionA: fa,
        factionB: fb,
        stance: "neutral",
        ...defaults,
        lastUpdatedDay: day,
        recentDrivers: [],
      };
      this.relations.set(key, rel);
    }
    return rel;
  }

  getRelation(a: FactionId, b: FactionId): FactionRelationState | null {
    if (a === b) return null;
    return this.relations.get(factionPairKey(a, b)) ?? null;
  }

  getStance(a: FactionId, b: FactionId): PoliticalStance {
    if (a === b) return "allied";
    return this.relations.get(factionPairKey(a, b))?.stance ?? "neutral";
  }

  getAllRelations(): readonly FactionRelationState[] {
    return Array.from(this.relations.values());
  }

  getActiveWarPairs(): [FactionId, FactionId][] {
    const pairs: [FactionId, FactionId][] = [];
    for (const rel of this.relations.values()) {
      if (rel.stance === "active_warfare") {
        pairs.push([rel.factionA, rel.factionB]);
      }
    }
    return pairs;
  }

  getInternalTension(factionId: FactionId): FactionInternalTensionState | null {
    return this.internalTensions.get(factionId) ?? null;
  }

  getAllInternalTensions(): readonly FactionInternalTensionState[] {
    return Array.from(this.internalTensions.values());
  }

  /**
   * Synchronizes simulation-side political state against Codex's authoritative
   * `GangWorldView` faction diplomacy and starting politics.
   *
   * Codex remains the single source of truth for committed alliances, rivalries,
   * and (once persisted) active wars. When Codex updates a faction pair's
   * authoritative diplomacy, this method reconciles the pair immediately so
   * `FactionPoliticsEngine` never diverges into a competing source of truth.
   */
  syncFromAuthoritative(
    entries: readonly {
      factionA: FactionId;
      factionB: FactionId;
      authoritativeStance: PoliticalStance;
      hasAllianceObligation: boolean;
      /** True when Codex explicitly supplies a live stance override (e.g., committed ally/enemy or persisted war). */
      authoritativeOverride: boolean;
    }[],
    day: number,
  ): void {
    for (const entry of entries) {
      if (entry.factionA === entry.factionB) continue;
      const key = factionPairKey(entry.factionA, entry.factionB);
      const existing = this.relations.get(key);

      if (!existing) {
        const [a, b] = orderedFactionPair(entry.factionA, entry.factionB);
        const defaults = defaultScoresForStance(entry.authoritativeStance);
        this.relations.set(key, {
          factionA: a,
          factionB: b,
          stance: entry.authoritativeStance,
          ...defaults,
          hasAllianceObligation: entry.hasAllianceObligation,
          lastUpdatedDay: day,
          recentDrivers: [],
        });
        continue;
      }

      if (entry.authoritativeOverride) {
        // Codex's committed GameState diplomacy takes precedence.
        // Preserve active_warfare escalation when Codex still reports the pair as rivals
        // (until Codex adds persistent live warfare fields).
        const preserveSimWarEscalation =
          existing.stance === "active_warfare" &&
          entry.authoritativeStance === "escalating_hostility";
        if (!preserveSimWarEscalation && existing.stance !== entry.authoritativeStance) {
          const defaults = defaultScoresForStance(entry.authoritativeStance);
          existing.stance = entry.authoritativeStance;
          existing.hostility = defaults.hostility;
          existing.cooperation = defaults.cooperation;
          existing.hasAllianceObligation = entry.hasAllianceObligation;
          existing.lastUpdatedDay = day;
        } else {
          existing.hasAllianceObligation = entry.hasAllianceObligation;
        }
      }
    }
  }

  /**
   * Applies an economic, territorial, personal, or event driver to a faction pair.
   *
   * Friendly neutrality NEVER imposes mandatory alliance obligations: escalating
   * hostility or warfare between (a, b) does NOT automatically drag third-party
   * `friendly_neutrality` factions into war.
   */
  applyDriver(
    a: FactionId,
    b: FactionId,
    input: PoliticalDriverInput,
  ): PoliticalShiftResult | null {
    if (a === b) return null;
    const rel = this.ensureRelation(a, b, input.day);
    const previousStance = rel.stance;

    const dHostility = input.deltaHostility ?? 0;
    const dCoop = input.deltaCooperation ?? 0;
    const dEcon = input.deltaEconomicTies ?? 0;
    const dPersonal = input.deltaPersonalBond ?? 0;

    rel.hostility = round2(clamp(rel.hostility + dHostility, 0, 100));
    rel.cooperation = round2(clamp(rel.cooperation + dCoop, 0, 100));
    rel.economicTies = round2(clamp(rel.economicTies + dEcon, 0, 100));
    rel.personalBond = round2(clamp(rel.personalBond + dPersonal, -100, 100));

    // Economic interdependence softens moderate hostility drift; deep personal beef amplifies it.
    if (input.kind === "economic_interest" && dEcon > 0 && dHostility <= 0) {
      rel.cooperation = round2(clamp(rel.cooperation + dEcon * 0.25, 0, 100));
    }
    if (input.kind === "personal_relationship" && dPersonal < 0) {
      rel.hostility = round2(clamp(rel.hostility + Math.abs(dPersonal) * 0.2, 0, 100));
    }

    if (input.forceStance) {
      rel.stance = input.forceStance;
      if (input.forceStance === "active_warfare") {
        rel.hostility = Math.max(rel.hostility, 88);
        rel.cooperation = Math.min(rel.cooperation, 5);
        rel.hasAllianceObligation = false;
      } else if (input.forceStance === "escalating_hostility") {
        rel.hostility = Math.max(rel.hostility, 60);
        rel.hasAllianceObligation = false;
      } else if (input.forceStance === "friendly_neutrality") {
        rel.hostility = Math.min(rel.hostility, 20);
        rel.cooperation = Math.max(rel.cooperation, 50);
        rel.hasAllianceObligation = false;
      }
    } else {
      rel.stance = deriveStanceFromScores(rel);
    }

    rel.lastUpdatedDay = input.day;
    const rec: PoliticalDriverRecord = {
      day: input.day,
      minuteOfDay: round2(input.minuteOfDay),
      kind: input.kind,
      deltaHostility: round2(dHostility),
      deltaCooperation: round2(dCoop),
      summary: input.summary,
      ...(input.sourceEventId ? { sourceEventId: input.sourceEventId } : {}),
    };
    rel.recentDrivers.push(rec);
    if (rel.recentDrivers.length > MAX_DRIVER_LOG) {
      rel.recentDrivers.splice(0, rel.recentDrivers.length - MAX_DRIVER_LOG);
    }

    return {
      previousStance,
      nextStance: rel.stance,
      changed: previousStance !== rel.stance,
      relation: rel,
    };
  }

  /**
   * Evolves emergent intra-faction tension (e.g., leader pursuing legitimate business
   * vs. younger members pushing street priorities) without predetermining outcome.
   */
  applyInternalTensionDriver(
    factionId: FactionId,
    input: InternalTensionDriverInput,
  ): FactionInternalTensionState | null {
    const state = this.internalTensions.get(factionId);
    if (!state) return null;

    const dLeg = input.deltaLegitimacy ?? 0;
    const dStreet = input.deltaStreetPushback ?? 0;
    state.legitimacyMomentum = round2(clamp(state.legitimacyMomentum + dLeg, 0, 100));
    state.streetPushback = round2(clamp(state.streetPushback + dStreet, 0, 100));
    const metrics = computeInternalTensionMetrics(
      state.legitimacyMomentum,
      state.streetPushback,
    );
    state.tensionLevel = metrics.tensionLevel;
    state.trajectory = metrics.trajectory;
    state.lastUpdatedDay = input.day;

    const rec: PoliticalDriverRecord = {
      day: input.day,
      minuteOfDay: round2(input.minuteOfDay),
      kind: input.kind,
      deltaHostility: round2(dStreet),
      deltaCooperation: round2(dLeg),
      summary: input.summary,
      ...(input.sourceEventId ? { sourceEventId: input.sourceEventId } : {}),
    };
    state.recentDrivers.push(rec);
    if (state.recentDrivers.length > MAX_DRIVER_LOG) {
      state.recentDrivers.splice(0, state.recentDrivers.length - MAX_DRIVER_LOG);
    }
    return state;
  }

  /**
   * Lightweight daily drift reflecting persistent economic ties or sustained hostility.
   * Deterministic and O(F^2) where F <= 8.
   */
  evaluateDailyDrift(day: number): void {
    for (const rel of this.relations.values()) {
      if (rel.lastUpdatedDay >= day) continue;
      if (rel.stance === "friendly_neutrality" && rel.economicTies >= 50) {
        rel.cooperation = round2(clamp(rel.cooperation + 0.5, 0, 85));
      } else if (rel.stance === "escalating_hostility") {
        // Unresolved border hostility slowly simmers without forcing instant war.
        rel.hostility = round2(clamp(rel.hostility + 0.75, 0, 78));
      }
      rel.stance = deriveStanceFromScores(rel);
      rel.lastUpdatedDay = day;
    }
  }

  serialize(): FactionPoliticsSnapshot {
    return {
      relations: Array.from(this.relations.values()).map((r) => ({
        ...r,
        recentDrivers: r.recentDrivers.map((d) => ({ ...d })),
      })),
      internalTensions: Array.from(this.internalTensions.values()).map((t) => ({
        ...t,
        recentDrivers: t.recentDrivers.map((d) => ({ ...d })),
      })),
    };
  }

  restore(snapshot: FactionPoliticsSnapshot | undefined): void {
    if (!snapshot) return;
    this.relations.clear();
    for (const r of snapshot.relations ?? []) {
      this.relations.set(factionPairKey(r.factionA, r.factionB), {
        ...r,
        recentDrivers: (r.recentDrivers ?? []).map((d) => ({ ...d })),
      });
    }
    this.internalTensions.clear();
    for (const t of snapshot.internalTensions ?? []) {
      this.internalTensions.set(t.factionId, {
        ...t,
        recentDrivers: (t.recentDrivers ?? []).map((d) => ({ ...d })),
      });
    }
  }
}
