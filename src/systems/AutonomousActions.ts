import { commitActionBudget } from "../core/ActionBudget";
import { combatEngaged } from "./CombatState";
import { reservoirIdentity } from "../content/reservoirResidents";
import { record } from "../core/EventLog";
import { clamp, player, type Character, type GameState, type ID } from "../core/GameState";
import type { AutonomousIntentionProposal } from "../sim/agency/types";
import { addExposure } from "./CriminalExposure";
import { earn } from "./Economy";
import {
  getPoliticalStance,
  isProposalResolved,
  markProposalResolved,
} from "./FactionDiplomacy";
import { change, remember } from "./Relationships";

export interface AutonomousResolutionResult {
  ok: boolean;
  state: GameState;
  reason: string;
  eventId?: ID;
}

export function isProtectedByTyTy(target: Character): boolean {
  if (target.affiliation === "blocks") return true;
  return reservoirIdentity(target).internalSocialGroup === "splash-gang";
}

function isHostileContextTag(tags: readonly string[]): boolean {
  return tags.some(
    (t) =>
      t === "grievance" ||
      t === "hostile" ||
      t === "conflict" ||
      t === "beef" ||
      t === "confrontation",
  );
}

/**
 * Authoritative validation of a BHWE `AutonomousIntentionProposal` through the
 * same gameplay rules, status checks, territorial boundaries, and canon character
 * constraints (including Ty Ty's kinship and protected-circle rules) that govern
 * all Stixx City actors. Returns `null` when valid, or a denial reason string.
 */
export function validateAutonomousProposal(
  s: GameState,
  proposal: AutonomousIntentionProposal,
): string | null {
  if (s.end) return "Campaign has already ended.";
  if (!proposal.id) return "Proposal is missing an identifier.";
  if (isProposalResolved(s, proposal.id)) {
    return "Proposal has already been resolved.";
  }
  if (proposal.actorId === s.playerId) {
    return "Autonomous resolution cannot execute on behalf of the player.";
  }

  const actor = s.characters[proposal.actorId];
  if (!actor) return `Unknown actor: ${proposal.actorId}.`;
  if (combatEngaged(s, actor.id) || (proposal.targetId && combatEngaged(s, proposal.targetId)))
    return "Finish the combat encounter first.";
  if (actor.status !== "active") {
    return `${actor.name} is currently ${actor.status} and cannot act autonomously.`;
  }

  const zone = s.zones[proposal.zone];
  if (!zone) return `Unknown zone: ${proposal.zone}.`;

  // Territorial hostility check for autonomous errands (Hero status grants zero immunity).
  if (proposal.kind === "autonomous_errand_intent" && zone.controller) {
    if (actor.id === "ty-ty" && zone.controller === "angels") {
      return "Ty Ty is targeted by Gabriel's Angels and cannot run routine errands in their territory.";
    }
    if (actor.affiliation && actor.affiliation !== zone.controller) {
      const stance = getPoliticalStance(s, actor.affiliation, zone.controller);
      if (stance === "hostile" || stance === "active-war") {
        return `${actor.name} cannot execute an unauthorized errand in hostile territory (${zone.name}).`;
      }
    }
  }

  if (proposal.kind === "npc_social_exchange") {
    if (!proposal.targetId || proposal.targetId === actor.id || proposal.targetId === s.playerId) {
      return "NPC social exchange requires another valid NPC target.";
    }
    const target = s.characters[proposal.targetId];
    if (!target) return `Unknown target: ${proposal.targetId}.`;
    if (target.status !== "active") {
      return `${target.name} is currently ${target.status} and unavailable.`;
    }

    // Enforce Ty Ty's approved canon constraints (kinship allegiance + protected-circle no-beef).
    if (actor.id === "ty-ty") {
      if (isProtectedByTyTy(target) && isHostileContextTag(proposal.contextTags)) {
        return "Ty Ty never develops personal beef with Blocc Boys or Splash Gang members.";
      }
      if (target.affiliation === "angels") {
        return "Ty Ty avoids socializing with Gabriel's Angels, who target him because of Quanny.";
      }
      const quanny = s.characters.quanny;
      const quannyGrievance = quanny?.relationships[target.id]?.grievance ?? 0;
      if (quannyGrievance >= 20 && !isProtectedByTyTy(target)) {
        return `Ty Ty sides with Quanny and will not socialize with ${target.name}.`;
      }
    }
  } else if (proposal.kind === "contextual_player_approach") {
    if (proposal.targetId !== s.playerId) {
      return "Contextual player approach must target the player.";
    }
    if (player(s).status !== "active") {
      return "Player is not currently active.";
    }
  } else if (proposal.kind === "autonomous_errand_intent") {
    if (actor.lastActionDay >= s.day) {
      return `${actor.name} has already resolved an autonomous errand today.`;
    }
  } else {
    return `Unsupported autonomous proposal kind: ${String(proposal.kind)}.`;
  }

  return null;
}

/**
 * Resolves a validated `AutonomousIntentionProposal` through authoritative
 * gameplay rules (Relationships, Economy, CriminalExposure, EventLog) without
 * mutating the caller's input state. Rejects invalid, unauthorized, or duplicate
 * proposals cleanly with zero state mutation.
 */
export function resolveAutonomousProposal(
  state: GameState,
  proposal: AutonomousIntentionProposal,
): AutonomousResolutionResult {
  const error = validateAutonomousProposal(state, proposal);
  if (error) {
    return { ok: false, state, reason: error };
  }

  const s = structuredClone(state);
  const actor = s.characters[proposal.actorId]!;
  markProposalResolved(s, proposal.id);

  if (proposal.kind === "npc_social_exchange") {
    const target = s.characters[proposal.targetId!]!;
    const hostile = isHostileContextTag(proposal.contextTags);

    // Double-guard Ty Ty's protected circle against any grievance mutation.
    if (hostile && actor.id === "ty-ty" && isProtectedByTyTy(target)) {
      return {
        ok: false,
        state,
        reason: "Ty Ty never develops personal beef with Blocc Boys or Splash Gang members.",
      };
    }

    const ev = record(
      s,
      "social",
      hostile
        ? `${actor.name} and ${target.name} had tense words.`
        : `${actor.name} spent time checking in with ${target.name}.`,
      [actor.id, target.id],
      [actor.id, target.id],
    );

    if (hostile) {
      change(actor, target.id, { grievance: 6, trust: -4 });
      change(target, actor.id, { grievance: 6, trust: -4 });
      remember(s, actor.id, target.id, ev.id, "Had tense words on the block", -4);
      remember(s, target.id, actor.id, ev.id, "Had tense words on the block", -4);
    } else {
      change(actor, target.id, { trust: 3, respect: 2, affection: 2 });
      change(target, actor.id, { trust: 3, respect: 2, affection: 1 });
      actor.stress = clamp(actor.stress - 3);
      target.stress = clamp(target.stress - 2);
      remember(s, actor.id, target.id, ev.id, "Spent time talking on the block", 3);
      remember(s, target.id, actor.id, ev.id, "Spent time talking on the block", 3);
    }
    return {
      ok: true,
      state: s,
      reason: hostile
        ? `${actor.name} and ${target.name} exchanged tense words.`
        : `${actor.name} and ${target.name} strengthened their rapport.`,
      eventId: ev.id,
    };
  }

  if (proposal.kind === "autonomous_errand_intent") {
    const isIllicit = proposal.contextTags.some(
      (t) => t === "illicit" || t === "hustle" || t === "street_trade",
    );
    const amount = isIllicit ? 45 : 35;
    earn(
      s,
      actor,
      amount,
      isIllicit ? "illicit" : "clean",
      isIllicit ? "Autonomous street hustle" : "Autonomous local errand",
    );
    actor.stress = clamp(actor.stress + (isIllicit ? 4 : 2));
    commitActionBudget(s, actor, 1);

    // Parity: illicit autonomous activity incurs real police exposure through CriminalExposure.
    if (isIllicit) {
      addExposure(s, actor.id, proposal.zone, 8, false);
    }

    const ev = record(
      s,
      "money",
      isIllicit
        ? `${actor.name} ran an autonomous street hustle.`
        : `${actor.name} completed a local errand.`,
      [actor.id],
      [actor.id],
    );
    return {
      ok: true,
      state: s,
      reason: isIllicit
        ? `${actor.name} completed an autonomous hustle (illicit cash & exposure applied).`
        : `${actor.name} completed a legitimate local errand.`,
      eventId: ev.id,
    };
  }

  // contextual_player_approach: records a validated approach cue without forcing combat or bypassing dialogue gates.
  const ev = record(
    s,
    "social",
    `${actor.name} stepped over to check in with you.`,
    [actor.id, s.playerId],
    [actor.id, s.playerId],
    {
      importance: "routine",
      title: `${actor.alias ?? actor.name} approached`,
    },
  );
  return {
    ok: true,
    state: s,
    reason: `${actor.name} approached the player cleanly.`,
    eventId: ev.id,
  };
}
