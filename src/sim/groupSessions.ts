import { MINUTES_PER_DAY, WORLD_CLOCK } from "../content/worldClock";
import type { FactionId } from "../core/GameState";
import {
  DOORS,
  GATHERING_SPOTS,
  HOUSEHOLDS,
  HOUSES,
  NPC_SPOTS,
  STOREFRONTS,
} from "../strip/cityMap";
import type { NavGraphIndex } from "./pathfinding";
import { findNavPath } from "./pathfinding";
import type { SimRelationshipCache } from "./relationships";
import type { SeededRng } from "./rng";
import type {
  GroupSession,
  GroupSessionParticipant,
  HangoutAnchor,
  NavMap,
  NavNode,
  ParticipationStyle,
  SimNpcProfile,
  SimNpcState,
} from "./types";

/**
 * Reservoir-specific hangout capacity and affinity tuning.
 * Kept isolated as neighborhood configuration so the GroupSession engine remains
 * reusable across all future Stixx City neighborhoods.
 */
interface AnchorTuning {
  preferredCapacity: number;
  maxCapacity: number;
  tags: string[];
  label?: string;
}

const RESERVOIR_ANCHOR_TUNING: Record<string, AnchorTuning> = {
  // Tight stoop right next to Mr. Lewis's market: keep small so it never swallows the whole gang.
  "spot:res-lil-jays-stoop": {
    preferredCapacity: 3,
    maxCapacity: 4,
    tags: ["blocks", "gathering", "lil-bit-lane", "corner-stoop"],
    label: "Outside Lil Jay's",
  },
  // Spacious court sideline inside Lot Court: supports larger pickup / link-up crowds.
  "spot:res-court-sideline": {
    preferredCapacity: 5,
    maxCapacity: 6,
    tags: ["blocks", "gathering", "lot-court", "no-refund-rd"],
    label: "Lot Court sideline",
  },
  // Bando yards/porches: ~4–5 members feels authentic per owner playtest observation.
  "home:res-home-03": {
    preferredCapacity: 4,
    maxCapacity: 5,
    tags: ["blocks", "bando", "splash-gang", "lil-bit-lane"],
    label: "Splash Gang bando",
  },
  "home:res-home-05": {
    preferredCapacity: 4,
    maxCapacity: 5,
    tags: ["blocks", "bando", "lil-bit-lane"],
    label: "Lil Bit south bando",
  },
  "home:res-home-15": {
    preferredCapacity: 4,
    maxCapacity: 5,
    tags: ["blocks", "bando", "dirty-money-dr"],
    label: "Dirty Money bando",
  },
  // Blocc Boy Blvd commercial strip hangouts.
  "door:res-store-liquor-deli": {
    preferredCapacity: 3,
    maxCapacity: 4,
    tags: ["blocks", "storefront", "blocc-boy-blvd"],
    label: "Reservoir Liquor & Deli",
  },
  "door:res-store-barber": {
    preferredCapacity: 3,
    maxCapacity: 4,
    tags: ["blocks", "storefront", "blocc-boy-blvd"],
    label: "Reservoir Barber Shop",
  },
  "door:reservoir.pawn": {
    preferredCapacity: 3,
    maxCapacity: 4,
    tags: ["blocks", "storefront", "blocc-boy-blvd"],
    label: "Reservoir Pawn & Resale",
  },
  // Big Mouth Blvd landmark.
  "door:reservoir.boarded-house": {
    preferredCapacity: 3,
    maxCapacity: 4,
    tags: ["blocks", "landmark", "big-mouth-blvd"],
    label: "Boarded house (327)",
  },
};

function totalCampaignMinutes(day: number, minuteOfDay: number): number {
  const wrapped = ((minuteOfDay % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const offsetFromDawn =
    (((wrapped - WORLD_CLOCK.dawnMinute) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return (day - 1) * MINUTES_PER_DAY + offsetFromDawn;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function streetTag(street?: string): string[] {
  if (!street) return [];
  const slug = street.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return slug ? [slug] : [];
}

/**
 * Automatically discovers verified hangout anchors from the active `NavMap`.
 * - Picks up EVERY registered `GATHERING_SPOTS` / `spot:*` gathering node (excluding
 *   individual character `NPC_SPOTS`), so any new physical hangout anchors Claude adds
 *   to `cityMap.ts` are automatically integrated without hardcoding.
 * - Includes verified bando properties (`HOUSEHOLDS` with `kind === "bando"`).
 * - Includes verified neighborhood storefront/landmark anchors configured for the hood.
 */
export function discoverHangoutAnchors(navMap: NavMap): HangoutAnchor[] {
  const anchors: HangoutAnchor[] = [];
  const seen = new Set<string>();
  const npcSpotIds = new Set(NPC_SPOTS.map((s) => `spot:${s.characterId}`));
  const gatheringByNodeId = new Map(GATHERING_SPOTS.map((g) => [`spot:${g.id}`, g]));
  const houseById = new Map(HOUSES.map((h) => [h.id, h]));
  const doorByNodeId = new Map(
    DOORS.filter((d) => d.locationId).map((d) => [`door:${d.locationId}`, d]),
  );
  const storefrontByNodeId = new Map(STOREFRONTS.map((s) => [`door:${s.id}`, s]));

  const register = (anchor: HangoutAnchor) => {
    if (seen.has(anchor.nodeId)) return;
    seen.add(anchor.nodeId);
    anchors.push(anchor);
  };

  // 1. All gathering spots registered in navMap (automatic discovery of Claude's GATHERING_SPOTS).
  for (const node of navMap.nodes) {
    if (node.kind !== "spot" || npcSpotIds.has(node.id)) continue;
    const tuning = RESERVOIR_ANCHOR_TUNING[node.id];
    const spotMeta = gatheringByNodeId.get(node.id);
    const derivedPref = clamp(Math.round((node.radius ?? spotMeta?.radius ?? 2.4) * 1.8), 3, 5);
    const preferredCapacity = tuning?.preferredCapacity ?? derivedPref;
    const maxCapacity = tuning?.maxCapacity ?? preferredCapacity + 1;
    const destId = node.locationId ?? spotMeta?.locationId ?? node.id;
    const label = tuning?.label ?? spotMeta?.label ?? node.id.replace(/^spot:/, "");
    register({
      nodeId: node.id,
      destinationId: destId,
      label,
      street: node.street,
      kind: "gathering",
      preferredCapacity,
      maxCapacity,
      tags: tuning?.tags ?? ["blocks", "gathering", ...streetTag(node.street)],
    });
  }

  // 2. Bando yards / porches from explicit HOUSEHOLDS (when present in this navMap).
  const nodeById = new Map<string, NavNode>(navMap.nodes.map((n) => [n.id, n]));
  for (const hh of HOUSEHOLDS) {
    if (hh.kind !== "bando") continue;
    const nodeId = `home:${hh.propertyId}`;
    const node = nodeById.get(nodeId);
    if (!node) continue;
    const tuning = RESERVOIR_ANCHOR_TUNING[nodeId];
    const house = houseById.get(hh.propertyId);
    register({
      nodeId,
      destinationId: hh.propertyId,
      label: tuning?.label ?? house?.label ?? hh.propertyId,
      street: node.street ?? house?.street,
      kind: "bando",
      preferredCapacity: tuning?.preferredCapacity ?? 4,
      maxCapacity: tuning?.maxCapacity ?? 5,
      tags: tuning?.tags ?? [
        "blocks",
        "bando",
        ...(hh.id.includes("splash") ? ["splash-gang"] : []),
        ...streetTag(node.street ?? house?.street),
      ],
    });
  }

  // 3. Verified commercial storefronts & neighborhood landmarks tuned for this hood.
  for (const [nodeId, tuning] of Object.entries(RESERVOIR_ANCHOR_TUNING)) {
    if (seen.has(nodeId)) continue;
    const node = nodeById.get(nodeId);
    if (!node) continue;
    const door = doorByNodeId.get(nodeId);
    const store = storefrontByNodeId.get(nodeId);
    const destId = node.locationId ?? node.homeId ?? nodeId.replace(/^door:/, "");
    const kind = tuning.tags.includes("landmark")
      ? "landmark"
      : tuning.tags.includes("storefront")
        ? "storefront"
        : "corner";
    register({
      nodeId,
      destinationId: destId,
      label: tuning.label ?? door?.label ?? store?.label ?? destId,
      street: node.street,
      kind,
      preferredCapacity: tuning.preferredCapacity,
      maxCapacity: tuning.maxCapacity,
      tags: tuning.tags,
    });
  }

  return anchors;
}

export interface HangoutAssignment {
  session: GroupSession;
  participant: GroupSessionParticipant;
  anchor: HangoutAnchor;
  formedNew: boolean;
}

export interface SessionLifecycleAction {
  npcId: string;
  kind: "reassign" | "personal_break" | "split_move";
  previousAnchorNodeId: string;
  targetSession?: GroupSession;
  targetAnchor?: HangoutAnchor;
  reason: string;
}

export interface SessionLogCallback {
  (npcId: string, event: string, detail: string): void;
}

/**
 * Reusable BHWE GroupSession manager.
 * Coordinates session formation, individual arrivals, temporary participation,
 * independent departures, subgroup splitting, dissolution, and capacity-aware
 * destination selection without replacing individual schedules or interrupts.
 */
export class GroupSessionManager {
  readonly anchors: HangoutAnchor[];
  private anchorByNodeId: Map<string, HangoutAnchor>;
  private sessions: GroupSession[] = [];
  private nextSessionSeq = 1;

  constructor(navMap: NavMap) {
    this.anchors = discoverHangoutAnchors(navMap);
    this.anchorByNodeId = new Map(this.anchors.map((a) => [a.nodeId, a]));
  }

  getSessions(): readonly GroupSession[] {
    return this.sessions;
  }

  getSession(id: string | null | undefined): GroupSession | undefined {
    if (!id) return undefined;
    return this.sessions.find((s) => s.id === id);
  }

  getSessionAtAnchor(anchorNodeId: string): GroupSession | undefined {
    return this.sessions.find(
      (s) => s.anchorNodeId === anchorNodeId && s.state !== "dissolving",
    );
  }

  getAnchor(nodeId: string): HangoutAnchor | undefined {
    return this.anchorByNodeId.get(nodeId);
  }

  getNextSessionSeq(): number {
    return this.nextSessionSeq;
  }

  serialize(): GroupSession[] {
    return this.sessions.map((s) => ({
      ...s,
      participants: s.participants.map((p) => ({ ...p })),
    }));
  }

  restore(
    sessions: readonly GroupSession[] | undefined,
    nextSessionSeq: number | undefined,
    validNodeIds: ReadonlySet<string>,
    validNpcIds: ReadonlySet<string>,
  ): void {
    this.sessions = [];
    if (Array.isArray(sessions)) {
      for (const s of sessions) {
        if (!validNodeIds.has(s.anchorNodeId)) continue;
        const participants = s.participants
          .filter((p: GroupSessionParticipant) => validNpcIds.has(p.npcId))
          .map((p: GroupSessionParticipant) => ({ ...p }));
        if (participants.length === 0) continue;
        this.sessions.push({
          ...s,
          participants,
        });
      }
    }
    if (typeof nextSessionSeq === "number" && Number.isFinite(nextSessionSeq) && nextSessionSeq >= 1) {
      this.nextSessionSeq = Math.floor(nextSessionSeq);
    } else {
      this.nextSessionSeq = this.sessions.length + 1;
    }
  }

  /** Marks an NPC as physically arrived at their active GroupSession anchor. */
  markArrived(npcId: string, sessionId: string | null | undefined): void {
    const session = this.getSession(sessionId);
    if (!session) return;
    const p = session.participants.find((entry) => entry.npcId === npcId);
    if (!p) return;
    p.arrived = true;
    if (session.state === "forming") {
      session.state = "active";
    }
  }

  /** Removes an NPC from any active session and dissolves the session if empty. */
  removeParticipant(
    npcId: string,
    log?: SessionLogCallback,
    reason = "departed",
  ): GroupSession | null {
    for (let i = this.sessions.length - 1; i >= 0; i--) {
      const session = this.sessions[i]!;
      const idx = session.participants.findIndex((p) => p.npcId === npcId);
      if (idx === -1) continue;
      session.participants.splice(idx, 1);
      if (session.participants.length === 0) {
        session.state = "dissolving";
        this.sessions.splice(i, 1);
        log?.(
          "world",
          "group_session_dissolved",
          `Session ${session.id} at ${session.destinationLabel} dissolved (${reason})`,
        );
      }
      return session;
    }
    return null;
  }

  /**
   * Selects an appropriate hangout anchor and either joins an under-capacity session
   * or forms a new independent GroupSession.
   */
  assignOrJoinSession(params: {
    npc: SimNpcState;
    profile: SimNpcProfile;
    navIndex: NavGraphIndex;
    blockedNodes: ReadonlySet<string>;
    relationships: SimRelationshipCache;
    rng: SeededRng;
    day: number;
    minuteOfDay: number;
    excludeNodeIds?: ReadonlySet<string>;
    log?: SessionLogCallback;
  }): HangoutAssignment | null {
    const {
      npc,
      profile,
      navIndex,
      blockedNodes,
      relationships,
      rng,
      day,
      minuteOfDay,
      excludeNodeIds,
      log,
    } = params;

    // Remove from any previous session first.
    this.removeParticipant(npc.id, log, "reassigned");

    const bestAnchor = this.selectBestAnchor({
      npc,
      profile,
      navIndex,
      blockedNodes,
      relationships,
      rng,
      excludeNodeIds,
    });
    if (!bestAnchor) return null;

    return this.joinOrCreateAtAnchor({
      npc,
      profile,
      anchor: bestAnchor,
      rng,
      day,
      minuteOfDay,
      log,
    });
  }

  /**
   * Joins an existing session at `anchor` or forms a new one there.
   */
  joinOrCreateAtAnchor(params: {
    npc: SimNpcState;
    profile: SimNpcProfile;
    anchor: HangoutAnchor;
    rng: SeededRng;
    day: number;
    minuteOfDay: number;
    log?: SessionLogCallback;
  }): HangoutAssignment {
    const { npc, profile, anchor, rng, day, minuteOfDay, log } = params;
    let session = this.getSessionAtAnchor(anchor.nodeId);
    let formedNew = false;

    if (!session) {
      const targetVariance = anchor.preferredCapacity >= 4 && rng.next() < 0.4 ? -1 : 0;
      const targetSize = Math.max(2, anchor.preferredCapacity + targetVariance);
      const id = `gs-${day}-${this.nextSessionSeq++}`;
      session = {
        id,
        anchorNodeId: anchor.nodeId,
        destinationId: anchor.destinationId,
        destinationLabel: anchor.label,
        affiliation: profile.affiliation,
        internalSocialGroup: profile.internalSocialGroup ?? null,
        state: "forming",
        createdDay: day,
        createdMinute: Number(minuteOfDay.toFixed(2)),
        targetSize,
        maxSize: anchor.maxCapacity,
        participants: [],
      };
      this.sessions.push(session);
      formedNew = true;
      log?.(
        npc.id,
        "group_session_formed",
        `Formed gathering ${session.id} at ${anchor.label} (target ${targetSize}, max ${anchor.maxCapacity})`,
      );
    }

    const { style, plannedStayMinutes } = this.rollParticipation(profile, rng);
    const participant: GroupSessionParticipant = {
      npcId: npc.id,
      joinedDay: day,
      joinedMinute: Number(minuteOfDay.toFixed(2)),
      plannedStayMinutes,
      arrived: npc.currentNodeId === anchor.nodeId && npc.pathIndex >= npc.path.length,
      style,
    };
    session.participants.push(participant);
    if (participant.arrived && session.state === "forming") {
      session.state = "active";
    }

    npc.groupSessionId = session.id;
    if (!formedNew) {
      log?.(
        npc.id,
        "group_session_joined",
        `Joined ${session.id} at ${anchor.label} (${style}, ~${Math.round(plannedStayMinutes)}m, occupancy ${session.participants.length}/${session.maxSize})`,
      );
    }

    return { session, participant, anchor, formedNew };
  }

  /**
   * Periodic coarse-cadence lifecycle evaluation (called every ~2s active or off-view,
   * and during time skips — never every 20 Hz frame).
   * Handles:
   * - Cleanup of suspended/non-hangout NPCs
   * - Over-capacity safety splitting
   * - Individual stay expiration -> independent departures, reassignments, or subgroup splits
   * - Empty session dissolution
   */
  evaluateLifecycle(params: {
    npcs: readonly SimNpcState[];
    profiles: ReadonlyMap<string, SimNpcProfile>;
    navIndex: NavGraphIndex;
    blockedNodes: ReadonlySet<string>;
    relationships: SimRelationshipCache;
    rng: SeededRng;
    day: number;
    minuteOfDay: number;
    remainingSlotMinutes: (npc: SimNpcState, profile: SimNpcProfile) => number;
    isInFlexibleHangoutSlot: (npc: SimNpcState, profile: SimNpcProfile) => boolean;
    log?: SessionLogCallback;
  }): SessionLifecycleAction[] {
    const {
      npcs,
      profiles,
      navIndex,
      blockedNodes,
      relationships,
      rng,
      day,
      minuteOfDay,
      remainingSlotMinutes,
      isInFlexibleHangoutSlot,
      log,
    } = params;

    const npcById = new Map(npcs.map((n) => [n.id, n]));
    const nowTotal = totalCampaignMinutes(day, minuteOfDay);
    const actions: SessionLifecycleAction[] = [];

    for (let sIdx = this.sessions.length - 1; sIdx >= 0; sIdx--) {
      const session = this.sessions[sIdx]!;
      const expiredNpcs: SimNpcState[] = [];

      // 1. Prune absent NPCs or NPCs whose schedule moved off hangout (while preserving temporary interrupts).
      for (let pIdx = session.participants.length - 1; pIdx >= 0; pIdx--) {
        const part = session.participants[pIdx]!;
        const npc = npcById.get(part.npcId);
        const profile = npc ? profiles.get(npc.id) : undefined;
        if (!npc || !profile) {
          session.participants.splice(pIdx, 1);
          continue;
        }

        const isTemporarilyInterrupted =
          npc.goal.activity === "player_talk" ||
          npc.goal.activity === "social_chat" ||
          npc.goal.activity === "yield_wait" ||
          npc.goal.activity === "react_disturbance" ||
          npc.goal.activity === "recover_route";

        if (!isTemporarilyInterrupted && !isInFlexibleHangoutSlot(npc, profile)) {
          session.participants.splice(pIdx, 1);
          if (npc.groupSessionId === session.id) {
            npc.groupSessionId = null;
          }
          continue;
        }

        // Sync arrival status.
        if (
          !part.arrived &&
          npc.goal.targetNodeId === session.anchorNodeId &&
          npc.pathIndex >= npc.path.length
        ) {
          part.arrived = true;
          if (session.state === "forming") {
            session.state = "active";
          }
        }

        // Check independent stay expiration (only when arrived and not mid-interrupt).
        if (part.arrived && !isTemporarilyInterrupted) {
          const elapsed = nowTotal - totalCampaignMinutes(part.joinedDay, part.joinedMinute);
          if (elapsed >= part.plannedStayMinutes) {
            expiredNpcs.push(npc);
          }
        }
      }

      // 2. Over-capacity safety split: if a session exceeds maxSize, peel excess member(s) to an open spot.
      if (session.participants.length > session.maxSize) {
        const excessCount = session.participants.length - session.maxSize;
        for (let e = 0; e < excessCount; e++) {
          const candidatePart = session.participants[session.participants.length - 1];
          if (!candidatePart) break;
          const npc = npcById.get(candidatePart.npcId);
          const profile = npc ? profiles.get(npc.id) : undefined;
          session.participants.pop();
          if (!npc || !profile) continue;
          npc.groupSessionId = null;
          npc.lastHangoutNodeId = session.anchorNodeId;
          const exclude = new Set([session.anchorNodeId]);
          const nextAnchor = this.selectBestAnchor({
            npc,
            profile,
            navIndex,
            blockedNodes,
            relationships,
            rng,
            excludeNodeIds: exclude,
          });
          if (nextAnchor) {
            const assigned = this.joinOrCreateAtAnchor({
              npc,
              profile,
              anchor: nextAnchor,
              rng,
              day,
              minuteOfDay,
              log,
            });
            actions.push({
              npcId: npc.id,
              kind: "reassign",
              previousAnchorNodeId: session.anchorNodeId,
              targetSession: assigned.session,
              targetAnchor: assigned.anchor,
              reason: `Moving to ${assigned.anchor.label} (crowd at ${session.destinationLabel})`,
            });
          }
        }
      }

      // 3. Subgroup split: if 2–3 members are ready to move on from a larger gathering (>= 4),
      //    occasionally split them together to a different anchor while others stay posted.
      if (expiredNpcs.length >= 2 && session.participants.length >= 4 && rng.next() < 0.35) {
        const splitGroup = expiredNpcs.slice(0, Math.min(3, expiredNpcs.length));
        const lead = splitGroup[0]!;
        const leadProfile = profiles.get(lead.id)!;
        const exclude = new Set([session.anchorNodeId]);
        const splitAnchor = this.selectBestAnchor({
          npc: lead,
          profile: leadProfile,
          navIndex,
          blockedNodes,
          relationships,
          rng,
          excludeNodeIds: exclude,
        });

        if (splitAnchor) {
          session.state = "splitting";
          for (const member of splitGroup) {
            const idx = session.participants.findIndex((p) => p.npcId === member.id);
            if (idx !== -1) session.participants.splice(idx, 1);
            member.groupSessionId = null;
            member.lastHangoutNodeId = session.anchorNodeId;
            const memberProfile = profiles.get(member.id)!;
            const assigned = this.joinOrCreateAtAnchor({
              npc: member,
              profile: memberProfile,
              anchor: splitAnchor,
              rng,
              day,
              minuteOfDay,
              log,
            });
            actions.push({
              npcId: member.id,
              kind: "split_move",
              previousAnchorNodeId: session.anchorNodeId,
              targetSession: assigned.session,
              targetAnchor: assigned.anchor,
              reason: `Heading over to ${splitAnchor.label} with a small group`,
            });
          }
          log?.(
            lead.id,
            "group_session_split",
            `${splitGroup.length} members split from ${session.destinationLabel} -> ${splitAnchor.label}`,
          );
          if (session.participants.length > 0) {
            session.state = "active";
          }
          // Remove split members from remaining expired list.
          const splitIds = new Set(splitGroup.map((m) => m.id));
          for (let k = expiredNpcs.length - 1; k >= 0; k--) {
            if (splitIds.has(expiredNpcs[k]!.id)) expiredNpcs.splice(k, 1);
          }
        }
      }

      // 4. Independent departures: remaining expired participants leave on their own.
      for (const npc of expiredNpcs) {
        const profile = profiles.get(npc.id);
        if (!profile) continue;
        const idx = session.participants.findIndex((p) => p.npcId === npc.id);
        if (idx === -1) continue;
        session.participants.splice(idx, 1);
        npc.groupSessionId = null;
        npc.lastHangoutNodeId = session.anchorNodeId;

        const remMin = remainingSlotMinutes(npc, profile);
        const takePersonalBreak = remMin < 22 || rng.next() < 0.28;

        if (takePersonalBreak) {
          log?.(
            npc.id,
            "group_session_depart",
            `Left ${session.destinationLabel} independently to handle personal routine`,
          );
          actions.push({
            npcId: npc.id,
            kind: "personal_break",
            previousAnchorNodeId: session.anchorNodeId,
            reason: "Stepping away from the hangout to handle own business",
          });
        } else {
          const exclude = new Set([session.anchorNodeId]);
          const nextAnchor = this.selectBestAnchor({
            npc,
            profile,
            navIndex,
            blockedNodes,
            relationships,
            rng,
            excludeNodeIds: exclude,
          });
          if (nextAnchor) {
            const assigned = this.joinOrCreateAtAnchor({
              npc,
              profile,
              anchor: nextAnchor,
              rng,
              day,
              minuteOfDay,
              log,
            });
            log?.(
              npc.id,
              "group_session_depart",
              `Left ${session.destinationLabel} independently -> ${assigned.anchor.label}`,
            );
            actions.push({
              npcId: npc.id,
              kind: "reassign",
              previousAnchorNodeId: session.anchorNodeId,
              targetSession: assigned.session,
              targetAnchor: assigned.anchor,
              reason: `Checking in over at ${assigned.anchor.label}`,
            });
          }
        }
      }

      // 5. Dissolution if empty.
      if (session.participants.length === 0) {
        session.state = "dissolving";
        this.sessions.splice(sIdx, 1);
        log?.(
          "world",
          "group_session_dissolved",
          `Session ${session.id} at ${session.destinationLabel} dissolved`,
        );
      }
    }

    return actions;
  }

  /**
   * Scores candidate hangout anchors using capacity pressure, social/household affinity,
   * anti-oscillation hysteresis, distance, and deterministic organic variation.
   */
  private selectBestAnchor(params: {
    npc: SimNpcState;
    profile: SimNpcProfile;
    navIndex: NavGraphIndex;
    blockedNodes: ReadonlySet<string>;
    relationships: SimRelationshipCache;
    rng: SeededRng;
    excludeNodeIds?: ReadonlySet<string>;
  }): HangoutAnchor | null {
    const { npc, profile, navIndex, blockedNodes, relationships, rng, excludeNodeIds } = params;
    let best: HangoutAnchor | null = null;
    let bestScore = -Infinity;

    for (const anchor of this.anchors) {
      if (blockedNodes.has(anchor.nodeId)) continue;
      if (excludeNodeIds?.has(anchor.nodeId)) continue;

      const node = navIndex.nodeById.get(anchor.nodeId);
      if (!node) continue;

      const existing = this.getSessionAtAnchor(anchor.nodeId);
      const occ = existing ? existing.participants.length : 0;

      // Capacity guard: never keep piling ordinary joiners onto a full gathering.
      if (occ >= anchor.maxCapacity || (existing && occ >= existing.maxSize)) {
        continue;
      }

      // Verify reachable from current position (cheap cached adjacency check via findNavPath only if needed).
      if (
        npc.currentNodeId !== anchor.nodeId &&
        !findNavPath(navIndex, npc.currentNodeId, anchor.nodeId, blockedNodes)
      ) {
        continue;
      }

      let score = 0;

      // 1. Occupancy & capacity pressure:
      //    - Empty anchors get a healthy formation bonus so multiple gatherings coexist.
      //    - Under-target sessions get a modest social pull (amplified by relationships / group).
      //    - Sessions at or above targetSize get a sharp penalty so occupied spots stop pulling everyone in.
      if (occ === 0) {
        score += 14;
      } else if (existing && occ < existing.targetSize) {
        score += 11 + Math.min(6, occ * 2.5);
        // Relationship & internal social group affinity with existing participants.
        let affinitySum = 0;
        let sameGroupBonus = 0;
        for (const p of existing.participants) {
          affinitySum += relationships.getAffinity(npc.id, p.npcId);
        }
        const avgAffinity = affinitySum / existing.participants.length;
        score += clamp(avgAffinity * 0.15, -10, 10);
        if (
          profile.internalSocialGroup &&
          existing.internalSocialGroup === profile.internalSocialGroup
        ) {
          sameGroupBonus = 9;
        }
        score += sameGroupBonus;
      } else {
        // At or above targetSize (e.g. 4/4 or 3/3): strongly favor alternative locations!
        score -= 26;
      }

      // 2. Household & neighborhood familiarity (organic, no rank-based posting).
      //    Keep own-bando weight modest so members naturally hang in their yard sometimes
      //    without all 12 staying glued to their own porch all morning.
      if (anchor.nodeId === profile.homeNodeId) {
        score += 5;
      }
      if (profile.internalSocialGroup === "splash-gang" && anchor.tags.includes("splash-gang")) {
        score += 4;
      }
      if (anchor.kind === "gathering" || anchor.kind === "storefront") {
        score += 3;
      }
      // Keep Lil Jay's stoop from acting as a default magnet once a couple people are there.
      if (anchor.nodeId === "spot:res-lil-jays-stoop" && occ >= 2) {
        score -= 10;
      }

      // 3. Anti-oscillation: strongly discourage immediately returning to the spot just left.
      if (npc.lastHangoutNodeId && anchor.nodeId === npc.lastHangoutNodeId) {
        score -= 32;
      }

      // 4. Mild distance preference so NPCs don't ping-pong across the entire map every cycle,
      //    while still allowing cross-neighborhood visits to Lot Court or Blocc Boy Blvd.
      const dist = Math.hypot(node.x - npc.x, node.z - npc.z);
      score -= Math.min(8, dist * 0.055);

      // 5. Organic deterministic variation so group sizes vary naturally (not artificially even).
      score += rng.range(-12, 12);

      if (score > bestScore) {
        bestScore = score;
        best = anchor;
      }
    }

    return best;
  }

  private rollParticipation(
    profile: SimNpcProfile,
    rng: SeededRng,
  ): { style: ParticipationStyle; plannedStayMinutes: number } {
    const roll = rng.next();
    const socialFactor = profile.traits.sociability / 100;
    if (roll < 0.22) {
      return {
        style: "passing_through",
        plannedStayMinutes: rng.range(12, 26),
      };
    }
    if (roll < 0.58 - socialFactor * 0.1) {
      return {
        style: "visiting",
        plannedStayMinutes: rng.range(28, 56),
      };
    }
    return {
      style: "posted",
      plannedStayMinutes: rng.range(58, 110),
    };
  }
}
