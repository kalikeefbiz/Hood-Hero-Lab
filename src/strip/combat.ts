// Trusted BHWE host combat controller for the walkable city (CCJ-01).
// Owns spatial queries (2D WALLS line-of-sight, encounter area, separation), player aim/fire/reload
// routing, autonomous NPC combat tactics & ambush detection, and VFX/UI synchronization.
// Never duplicates combat rules, hit rolls, ammo accounting or injury resolution: all gameplay
// truth lives in src/systems/Combat.ts via PreviewSession transactions.
import * as THREE from "three";
import type { ZoneId } from "../core/GameState";
import { hasActionBudget } from "../core/ActionBudget";
import { worldCharacterStatus } from "../systems/CharacterAvailability";
import {
  combatTime,
  firearmState,
  queryCombat,
  type CombatAim,
  type CombatFrame,
} from "../systems/Combat";
import { GUNS, type HitZone } from "../systems/Ballistics";
import { healthIn, type CombatEncounter } from "../systems/CombatState";
import { hospitalStay } from "../systems/Danger";
import { EQUIPMENT, type EquipmentId } from "../systems/Equipment";
import { isAtWar } from "../systems/FactionDiplomacy";
import { skillRank } from "../systems/Skills";
import { WALLS } from "./cityMap";
import { districtAt } from "./districts";
import { firstWallHit } from "./player/collision";
import type { PlayerController } from "./player/controller";
import type { Avatar } from "./player/avatar";
import { AstraAvatar } from "./player/astraAvatar";
import type { PreviewSession } from "./previewSession";
import type { startLiving } from "./living";
import { CombatVfxPool } from "./weaponVisuals";
import { CombatUi, buildOutcomeView, type CombatHudSnapshot } from "./combatUi";

const ENCOUNTER_RADIUS = 26;
const DEPART_HYSTERESIS = 2;
const MAX_FIRE_RANGE = 28;
const AMBUSH_DETECT_RANGE = 14;
const PERSON_HIT_RADIUS = 0.42;

/** The campaign's zone for a place in the city: the Southside's three neighborhoods are one zone. */
export function zoneAt(x: number, z: number): ZoneId {
  const { id } = districtAt(x, z);
  return id === "southwest" || id === "southeast" ? "south" : id;
}

/**
 * Pure 2D segment-vs-circle intersection test along (ax,az)->(bx,bz).
 * Returns normalized t in [0, 1] or null if missed.
 */
function segmentCircleHit(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  r: number,
): number | null {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return null;
  const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / len2));
  const px = ax + dx * t;
  const pz = az + dz * t;
  const d2 = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
  return d2 <= r * r ? t : null;
}

export interface SpatialAimResult {
  aim: CombatAim;
  blockedByWall: boolean;
  impactX: number;
  impactZ: number;
}

/**
 * Compute a trusted 2D aim observation from shooter (ax,az) toward target point (tx,tz).
 * Uses WALLS only (FENCES are see-through and do not block shots).
 * Returns the first unobstructed character intersected along the ray, or null if a wall hits first.
 */
export function computeSpatialAim(
  actorId: string,
  ax: number,
  az: number,
  tx: number,
  tz: number,
  preferredTargetId: string | null,
  candidates: readonly { id: string; x: number; z: number }[],
): SpatialAimResult {
  const dx = tx - ax;
  const dz = tz - az;
  const dist = Math.hypot(dx, dz);
  const clampedDist = Math.min(Math.max(dist, 0.5), MAX_FIRE_RANGE);
  const ex = dist > 1e-4 ? ax + (dx / dist) * clampedDist : ax;
  const ez = dist > 1e-4 ? az + (dz / dist) * clampedDist : az + clampedDist;

  // 1. Check solid building footprints (WALLS only; FENCES are see-through).
  const wallT = firstWallHit(ax, az, ex, ez, WALLS);

  // 2. Check all nearby canonical characters along the ray before wallT.
  let bestId: string | null = null;
  let bestT = wallT;
  for (const c of candidates) {
    if (c.id === actorId) continue;
    const hitT = segmentCircleHit(ax, az, ex, ez, c.x, c.z, PERSON_HIT_RADIUS);
    if (hitT !== null && hitT < bestT) {
      bestT = hitT;
      bestId = c.id;
    }
  }

  // If the preferred target is at the endpoint and unobstructed, ensure clean hit.
  if (!bestId && preferredTargetId && wallT >= 0.999) {
    const pref = candidates.find((c) => c.id === preferredTargetId);
    if (pref && Math.hypot(pref.x - ax, pref.z - az) <= MAX_FIRE_RANGE) {
      const prefWall = firstWallHit(ax, az, pref.x, pref.z, WALLS);
      if (prefWall >= 0.999) {
        bestId = preferredTargetId;
        bestT = Math.min(1, Math.hypot(pref.x - ax, pref.z - az) / clampedDist);
      }
    }
  }

  const impactX = ax + (ex - ax) * bestT;
  const impactZ = az + (ez - az) * bestT;
  const blockedByWall = bestId === null && wallT < 0.999;

  return {
    aim: {
      actorId,
      targetId: bestId,
      quality: bestId ? 1 : 0,
      ...(bestId ? { distance: Math.hypot(impactX - ax, impactZ - az) } : {}),
    },
    blockedByWall,
    impactX,
    impactZ,
  };
}

/** A gun out on somebody who isn't in the story (story/street.ts): the same buttons, somebody else's rules. */
export interface StreetGunSource {
  id: string; name: string;
  /** Where they are drawn, and what each of you has left. */
  at(): { x: number; z: number }; you(): number; them(): number;
  remainingMs(): number;
  fire(zone: HitZone): void;
  putAway(): void;
}

interface EncounterArea {
  encounterId: string;
  centerX: number;
  centerZ: number;
  radius: number;
  zone: ZoneId;
  seenInside: Set<string>;
  departed: Set<string>;
}

interface NpcAiSchedule {
  nextDecisionAtMs: number;
  strafeSign: number;
}

export interface CombatHostDeps {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  session: PreviewSession;
  living: ReturnType<typeof startLiving>;
  player: PlayerController;
  avatar: Avatar | AstraAvatar;
  onClosePanels: () => void;
  onShot?: (muzzle: { x: number; z: number }, gun: EquipmentId | null) => void;
  onResetScenario?: () => void;
}

/** Seconds a round stops somebody for, and how long the player feels it after. */
export const REELS = 0.45;
const SORE_FOR = 40;
/** How much of their own speed somebody has left, hurt this badly. */
export const paceHurt = (hurt: number) => 1 - 0.6 * Math.min(1, hurt);

export function startCombatHost(deps: CombatHostDeps) {
  const { scene, camera, session, living, player, avatar } = deps;
  const vfx = new CombatVfxPool(scene);
  const mc = avatar instanceof AstraAvatar ? avatar : null;

  let area: EncounterArea | null = null;
  let lastEncounterId: string | null = null;
  let lockedTargetId: string | null = null;
  /** What the player is aiming at, and whether they are holding the trigger down. */
  let aimZone: HitZone = "body", trigger = false;
  let cmdSeq = 0;
  let ambushTimer = 0;
  let shownTerminalFor: string | null = null;
  let lastScenario: { kind: "offensive" | "defensive"; unarmed?: boolean; gun?: EquipmentId } | null = null;

  let street: StreetGunSource | null = null;

  const npcSchedules = new Map<string, NpcAiSchedule>();
  const ambushCooldown = new Map<string, number>();
  /** When each of them is over the last round that hit them, on this host's own clock. */
  const reeling = new Map<string, number>();
  let clock = 0;
  /** What the last few minutes did to the player, 0 to 1, for how they stand and walk. */
  let sore = 0;
  const muzzleTmp = new THREE.Vector3();
  const projTmp = new THREE.Vector3();

  const ui = new CombatUi({
    onFire: () => { if (street) street.fire(aimZone); else firePlayer(); },
    onTrigger: (down) => { trigger = down; },
    onAim: () => { aimZone = aimZone === "body" ? "head" : "body"; },
    onReload: () => void reloadPlayer(),
    onToggleDraw: () => { if (street) street.putAway(); else togglePlayerDraw(); },
    onCycleTarget: () => cycleTarget(),
    onDismissOutcome: () => {
      // Allow ordinary play again when player is active.
    },
    onSandboxReset: () => {
      if (lastScenario && session.mode === "sandbox") {
        launchScenario(lastScenario.kind, { unarmed: lastScenario.unarmed, gun: lastScenario.gun });
      } else {
        deps.onResetScenario?.();
      }
    },
  });

  // ---------------------------------------------------------------- helpers
  function actorPosition(id: string): { x: number; z: number; heading: number } | null {
    if (id === session.state.playerId) {
      return { x: player.x, z: player.z, heading: player.heading };
    }
    const npc = living.sim.getNpc(id);
    if (npc) return { x: npc.x, z: npc.z, heading: npc.facing };
    const fig = living.figures.get(id);
    if (fig) {
      return {
        x: fig.draw.root.position.x,
        z: fig.draw.root.position.z,
        heading: fig.draw.root.rotation.y,
      };
    }
    return null;
  }

  function drawnPosition(id: string): { x: number; y: number; z: number } | null {
    if (id === session.state.playerId) {
      return { x: avatar.root.position.x, y: 1.35, z: avatar.root.position.z };
    }
    const fig = living.figures.get(id);
    if (fig) {
      const p = fig.draw.root.position;
      return { x: p.x, y: 1.35, z: p.z };
    }
    const pos = actorPosition(id);
    return pos ? { x: pos.x, y: 1.35, z: pos.z } : null;
  }

  const toward = (a: { x: number; z: number }, b: { x: number; z: number }) => ({ x: b.x - a.x, z: b.z - a.z });
  /** Hit, and still up: it stops them for a moment, and it stays with them. */
  function struck(id: string, push: { x: number; z: number }, head: boolean) {
    const enc = session.activeCombat()?.encounter;
    living.shot(id, push, head, enc ? 1 - healthIn(enc, id) / 100 : Math.max(0.5, living.hurtOf(id)));
    reeling.set(id, clock + REELS);
  }

  function muzzleOf(id: string): { x: number; y: number; z: number } {
    if (id === session.state.playerId) {
      const p = avatar.muzzleWorldPosition(muzzleTmp);
      return { x: p.x, y: p.y, z: p.z };
    }
    const fig = living.figures.get(id);
    if (fig) {
      const p = fig.draw.muzzleWorldPosition(muzzleTmp);
      return { x: p.x, y: p.y, z: p.z };
    }
    const pos = actorPosition(id);
    if (!pos) return { x: player.x, y: 1.3, z: player.z };
    return {
      x: pos.x + Math.sin(pos.heading) * 0.45,
      y: 1.32,
      z: pos.z + Math.cos(pos.heading) * 0.45,
    };
  }

  function nearbyCandidates(cx: number, cz: number, radius: number) {
    const out: { id: string; x: number; z: number }[] = [
      { id: session.state.playerId, x: player.x, z: player.z },
    ];
    for (const p of living.peopleNear(cx, cz, radius)) {
      out.push({ id: p.characterId, x: p.x, z: p.z });
    }
    return out;
  }

  /** Build a fresh, verified CombatFrame against the current campaign snapshot. */
  function buildFrame(opts?: {
    ambush?: { attackerId: string; defenderId: string };
    includeDeparted?: boolean;
  }): CombatFrame {
    const st = session.state;
    const cx = area ? area.centerX : player.x;
    const cz = area ? area.centerZ : player.z;
    const rad = area ? area.radius : ENCOUNTER_RADIUS;
    const zone = area ? area.zone : zoneAt(player.x, player.z);
    const departedSet = area?.departed ?? new Set<string>();

    const presentSet = new Set<string>();
    const playerDist = Math.hypot(player.x - cx, player.z - cz);
    if (playerDist <= rad && !departedSet.has(st.playerId)) {
      presentSet.add(st.playerId);
    }
    for (const p of living.peopleNear(cx, cz, rad)) {
      if (!departedSet.has(p.characterId)) {
        presentSet.add(p.characterId);
      }
    }

    const departed =
      opts?.includeDeparted && departedSet.size > 0
        ? [...departedSet].filter((id) => !presentSet.has(id))
        : undefined;

    return {
      at: combatTime(st),
      zone,
      present: [...presentSet],
      ...(departed?.length ? { departed } : {}),
      ...(opts?.ambush ? { ambush: opts.ambush } : {}),
    };
  }

  function liveOpponentsOf(enc: CombatEncounter, actorId: string): string[] {
    const st = session.state;
    const foes = enc.attackers.includes(actorId) ? enc.defenders : enc.attackers;
    return foes.filter((id) => {
      const ch = st.characters[id];
      return ch && worldCharacterStatus(st, ch) === "active" && !area?.departed.has(id);
    });
  }

  function pickDefaultTarget(enc: CombatEncounter): string | null {
    const foes = liveOpponentsOf(enc, session.state.playerId);
    if (!foes.length) return null;
    if (lockedTargetId && foes.includes(lockedTargetId)) return lockedTargetId;

    // Prefer nearest opponent with clear LOS, else nearest overall.
    let bestId = foes[0]!;
    let bestScore = Infinity;
    for (const id of foes) {
      const pos = actorPosition(id);
      if (!pos) continue;
      const dist = Math.hypot(pos.x - player.x, pos.z - player.z);
      const clear = firstWallHit(player.x, player.z, pos.x, pos.z, WALLS) >= 0.999;
      const score = dist + (clear ? 0 : 100);
      if (score < bestScore) {
        bestScore = score;
        bestId = id;
      }
    }
    lockedTargetId = bestId;
    return bestId;
  }

  function cycleTarget() {
    const active = session.activeCombat();
    if (!active) return;
    const foes = liveOpponentsOf(active.encounter, session.state.playerId);
    if (!foes.length) {
      lockedTargetId = null;
      return;
    }
    const idx = lockedTargetId ? foes.indexOf(lockedTargetId) : -1;
    lockedTargetId = foes[(idx + 1) % foes.length]!;
  }

  // ---------------------------------------------------------------- encounter lifecycle
  function syncEncounterStart(enc: CombatEncounter) {
    deps.onClosePanels();
    ui.hideOutcome();
    lastEncounterId = enc.id;
    lockedTargetId = null;
    npcSchedules.clear();

    area = {
      encounterId: enc.id,
      centerX: player.x,
      centerZ: player.z,
      radius: ENCOUNTER_RADIUS,
      zone: enc.zone,
      seenInside: new Set([session.state.playerId]),
      departed: new Set(),
    };

    const allParticipants = [...enc.attackers, ...enc.defenders];
    const now = combatTime(session.state);
    for (const id of allParticipants) {
      if (id === session.state.playerId) continue;
      const pos = actorPosition(id);
      if (pos && Math.hypot(pos.x - area.centerX, pos.z - area.centerZ) <= area.radius) {
        area.seenInside.add(id);
      }
      const ch = session.state.characters[id];
      const rank = ch ? skillRank(ch, "combat") : 1;
      // Stagger initial NPC reaction by 0.9-1.5s in encounter time.
      npcSchedules.set(id, {
        nextDecisionAtMs: now + 900 + Math.max(0, 4 - rank) * 150,
        strafeSign: id.charCodeAt(0) % 2 === 0 ? 1 : -1,
      });
      living.sim.enterCombat(id, {
        facePos: { x: player.x, z: player.z },
        run: false,
      });
    }

    pickDefaultTarget(enc);
    ui.showFeedback(
      enc.mode === "defensive"
        ? "AMBUSH! Draw your weapon or run to cover!"
        : "It’s on.",
      enc.mode === "defensive" ? "bad" : "info",
      2.4,
    );
  }

  function handleEncounterClosed(encId: string) {
    living.sim.leaveAllCombat();
    area = null;
    lockedTargetId = null;
    npcSchedules.clear();
    lastEncounterId = null;

    const q = queryCombat(session.state, encId);
    if (!q) return;
    const st = session.state;
    const pid = st.playerId;
    // Whoever is still standing doesn't start again the moment it is over.
    for (const id of [...q.encounter.attackers, ...q.encounter.defenders]) ambushCooldown.set(id, combatTime(st) + 45_000);
    const pStatus = worldCharacterStatus(st, st.characters[pid]);
    const stay = hospitalStay(st);
    const playerState: "active" | "hospitalized" | "dead" =
      pStatus === "dead" || st.end === "killed"
        ? "dead"
        : stay || pStatus === "hospitalized"
          ? "hospitalized"
          : "active";

    const view = buildOutcomeView(
      q.encounter,
      pid,
      playerState,
      (id) => st.characters[id]?.name ?? id,
      (id) => {
        const c = st.characters[id];
        return c ? worldCharacterStatus(st, c) : "unavailable";
      },
      stay ? { days: Math.max(1, stay.releaseDay - st.day), bill: stay.bill } : null,
      session.mode === "sandbox",
    );
    shownTerminalFor = encId;
    ui.showOutcome(view);
  }

  /** Initiate an authorized offensive combat encounter against targetId (1 AP). */
  function startOffensiveEncounter(targetId: string): { ok: boolean; reason: string | null } {
    if (session.inCombat()) return { ok: false, reason: "Already in combat." };
    const st = session.state;
    const pid = st.playerId;

    // Include any nearby eligible Set members as autonomous attackers, and nearby allied defenders.
    const near = living.peopleNear(player.x, player.z, ENCOUNTER_RADIUS);
    const attackers = [pid];
    for (const p of near) {
      if (p.characterId === targetId) continue;
      if (!st.crew.members.includes(p.characterId)) continue;
      const ch = st.characters[p.characterId];
      if (!ch || worldCharacterStatus(st, ch) !== "active") continue;
      if (skillRank(ch, "combat") >= 2 && hasActionBudget(st, ch, 1)) {
        attackers.push(p.characterId);
      }
    }

    const defenders = [targetId];
    const frame = buildFrame();
    const requestId = `offense-${targetId}-${combatTime(st)}-${++cmdSeq}`;
    const res = session.combatStart(
      pid,
      { requestId, mode: "offensive", attackers, defenders },
      frame,
    );
    if (!res.ok) {
      ui.showFeedback(res.reason, "bad");
      return { ok: false, reason: res.reason };
    }
    const active = session.activeCombat();
    if (active) syncEncounterStart(active.encounter);
    return { ok: true, reason: null };
  }

  /** Check whether an offensive encounter can currently be started against targetId. */
  function offensiveErrorFor(targetId: string): string | null {
    const st = session.state;
    const frame = buildFrame();
    return session.canStartCombat(
      st.playerId,
      {
        requestId: `probe-${targetId}`,
        mode: "offensive",
        attackers: [st.playerId],
        defenders: [targetId],
      },
      frame,
    );
  }

  // ---------------------------------------------------------------- player actions
  function togglePlayerDraw() {
    const pid = session.state.playerId;
    const fs = session.firearmOf(pid);
    const res = session.combatCarry(pid, fs.drawn ? "holster" : "draw");
    if (!res.ok) {
      ui.showFeedback(res.reason, "bad");
    } else {
      ui.showFeedback(fs.drawn ? "Holstered." : "Weapon drawn.", "info", 1.2);
      update(0);
    }
  }

  function reloadPlayer() {
    const active = session.activeCombat();
    if (street && !active) {
      const res = session.combatPrepare(session.state.playerId, `street-${combatTime(session.state)}-${++cmdSeq}`);
      if (!res.ok) { ui.showFeedback(res.reason, "bad"); return; }
      avatar.triggerReload();
      ui.showFeedback("Reloaded!", "info", 1.2);
      return;
    }
    if (!active) return;
    const pid = session.state.playerId;
    const frame = buildFrame();
    const res = session.combatIntent(
      pid,
      { kind: "reload", encounterId: active.encounter.id, id: `p-reload-${++cmdSeq}` },
      frame,
    );
    if (!res.ok) {
      ui.showFeedback(res.reason, "bad");
      return;
    }
    avatar.triggerReload();
    ui.showFeedback("Reloaded!", "info", 1.2);
    update(0);
  }

  function firePlayer() {
    const active = session.activeCombat();
    if (!active) return;
    const st = session.state;
    const pid = st.playerId;
    const enc = active.encounter;
    const targetId = pickDefaultTarget(enc);
    const targetPos = targetId ? actorPosition(targetId) : null;

    // Aim toward the locked target if available, else straight along player's facing direction.
    const aimX = targetPos ? targetPos.x : player.x + Math.sin(player.heading) * 18;
    const aimZ = targetPos ? targetPos.z : player.z + Math.cos(player.heading) * 18;

    const candidates = nearbyCandidates(
      area?.centerX ?? player.x,
      area?.centerZ ?? player.z,
      ENCOUNTER_RADIUS + 4,
    );
    const spatial = computeSpatialAim(pid, player.x, player.z, aimX, aimZ, targetId, candidates);

    // Capture target's pose BEFORE commit (if hit, they leave the sim on next sync).
    const preHitTargetId = spatial.aim.targetId;
    const preHitPose = preHitTargetId ? actorPosition(preHitTargetId) : null;
    const preHitName = preHitTargetId ? st.characters[preHitTargetId]?.name ?? preHitTargetId : "";

    const frame = buildFrame();
    const res = session.combatIntent(
      pid,
      { kind: "fire", encounterId: enc.id, id: `p-fire-${++cmdSeq}` },
      frame,
      { ...spatial.aim, zone: aimZone },
    );

    // Never play muzzle flash or VFX on a rejected command!
    if (!res.ok) {
      if (!trigger) ui.showFeedback(res.reason, "bad");
      return;
    }

    // Play weapon recoil + pooled muzzle flash & tracer.
    avatar.triggerRecoil();
    const muzzle = muzzleOf(pid);
    const shot = res.shot ?? null, wasHit = shot !== null;
    deps.onShot?.(muzzle, firearmState(st.characters[pid]).equipped);
    vfx.spawnShot(
      muzzle,
      { x: spatial.impactX, y: shot?.zone === "head" ? 1.62 : wasHit ? 1.25 : aimZone === "head" ? 1.8 : 1.15, z: spatial.impactZ },
      wasHit,
    );

    if (wasHit && preHitTargetId) {
      const newStatus = worldCharacterStatus(
        session.state,
        session.state.characters[preHitTargetId],
      );
      if (preHitPose && (newStatus === "hospitalized" || newStatus === "dead")) {
        living.fall(preHitTargetId, toward(player, preHitPose), shot.zone === "head", newStatus === "dead");
      } else if (preHitPose) struck(preHitTargetId, toward(player, preHitPose), shot.zone === "head");
      ui.showFeedback(
        shot.down ? `${shot.zone === "head" ? "HEADSHOT" : "HIT"} · ${preHitName} is down` : shot.zone === "head" ? "HEADSHOT" : "HIT",
        "hit",
        shot.down ? 2.4 : 0.9,
      );
    } else if (spatial.blockedByWall) {
      ui.showFeedback("BLOCKED BY COVER — wall absorbed the shot", "info", 1.5);
    } else {
      ui.showFeedback("MISS", "info", 1.1);
    }
    update(0);
  }

  // ---------------------------------------------------------------- autonomous NPC combat AI
  function checkNpcAmbushes(dt: number) {
    if (session.inCombat() || session.state.end || ui.outcomeOpen) return;
    ambushTimer += dt;
    if (ambushTimer < 0.45) return;
    ambushTimer = 0;

    const st = session.state;
    const pid = st.playerId;
    if (worldCharacterStatus(st, st.characters[pid]) !== "active") return;
    const now = combatTime(st);

    const near = living.peopleNear(player.x, player.z, AMBUSH_DETECT_RANGE);
    for (const p of near) {
      const id = p.characterId;
      const cooldownUntil = ambushCooldown.get(id) ?? 0;
      if (now < cooldownUntil) continue;

      const npc = st.characters[id];
      if (!npc || worldCharacterStatus(st, npc) !== "active") continue;
      if (skillRank(npc, "combat") < 2) continue;
      if (!hasActionBudget(st, npc, 1)) continue;

      const fs = firearmState(npc);
      if (!fs.drawn || fs.loaded <= 0) continue;

      // Must have a live lethal conflict or active war with player.
      const pAff = st.characters[pid].affiliation;
      const nAff = npc.affiliation;
      const atWar = Boolean(st.politics && pAff && nAff && isAtWar(st, nAff, pAff));
      const lethalConflict = st.danger.conflicts.some(
        (c) =>
          c.lethal &&
          c.state !== "settled" &&
          c.participants.includes(id) &&
          c.participants.includes(pid),
      );
      if (!atWar && !lethalConflict) continue;

      // Must have unobstructed LOS to the player.
      if (firstWallHit(p.x, p.z, player.x, player.z, WALLS) < 0.999) continue;

      // Include any nearby Set member allies as defenders.
      const defenders = [pid];
      for (const ally of living.peopleNear(player.x, player.z, ENCOUNTER_RADIUS)) {
        if (st.crew.members.includes(ally.characterId)) {
          const ac = st.characters[ally.characterId];
          if (ac && worldCharacterStatus(st, ac) === "active") {
            defenders.push(ally.characterId);
          }
        }
      }

      const frame = buildFrame({ ambush: { attackerId: id, defenderId: pid } });
      const res = session.combatStart(
        pid,
        {
          requestId: `ambush-${id}-${now}-${++cmdSeq}`,
          mode: "defensive",
          attackers: [id],
          defenders,
        },
        frame,
      );
      if (res.ok) {
        const active = session.activeCombat();
        if (active) syncEncounterStart(active.encounter);
        return;
      }
      // Handle denial cleanly (e.g. open conversation or spent daily action) without tight retry loops.
      ambushCooldown.set(id, now + 4000);
    }
  }

  function stepNpcCombat(enc: CombatEncounter) {
    const st = session.state;
    const now = combatTime(st);
    const allNpcs = [...enc.attackers, ...enc.defenders].filter((id) => id !== st.playerId);

    for (const npcId of allNpcs) {
      // Re-check live encounter & NPC availability before every decision.
      const live = queryCombat(session.state, enc.id);
      if (!live?.active) return;
      const ch = session.state.characters[npcId];
      if (!ch || worldCharacterStatus(session.state, ch) !== "active") {
        living.sim.leaveCombat(npcId);
        continue;
      }
      const myPos = actorPosition(npcId);
      if (!myPos) continue;

      // Going over a fence: nothing else until they land.
      if (living.goOver(npcId)) continue;

      const foes = liveOpponentsOf(live.encounter, npcId);
      if (!foes.length) continue;
      if ((reeling.get(npcId) ?? 0) > clock) { living.sim.updateCombatTactics(npcId, {}); continue; }
      const pace = paceHurt(living.hurtOf(npcId));

      // Pick nearest live opponent.
      let nearestFoeId = foes[0]!;
      let nearestFoePos = actorPosition(nearestFoeId);
      let nearestDist = nearestFoePos
        ? Math.hypot(nearestFoePos.x - myPos.x, nearestFoePos.z - myPos.z)
        : Infinity;
      for (const fId of foes.slice(1)) {
        const fp = actorPosition(fId);
        if (!fp) continue;
        const d = Math.hypot(fp.x - myPos.x, fp.z - myPos.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestFoeId = fId;
          nearestFoePos = fp;
        }
      }
      if (!nearestFoePos) continue;

      const fs = firearmState(ch);
      const hasWeaponAndAmmo = Boolean(fs.equipped && (fs.loaded > 0 || fs.reserve > 0));
      let sched = npcSchedules.get(npcId);
      if (!sched) {
        sched = { nextDecisionAtMs: now + 900, strafeSign: 1 };
        npcSchedules.set(npcId, sched);
      }

      // Tactical movement through LivingBlockSim's combat hold.
      if (!hasWeaponAndAmmo) {
        // Unarmed or dry: flee away from threat toward encounter perimeter.
        const awayX = myPos.x - nearestFoePos.x;
        const awayZ = myPos.z - nearestFoePos.z;
        const len = Math.hypot(awayX, awayZ) || 1;
        const moveTo = { x: myPos.x + (awayX / len) * 6, z: myPos.z + (awayZ / len) * 6 };
        const over = living.goOver(npcId, moveTo);
        living.sim.updateCombatTactics(npcId, over ? {} : { moveTo, run: true, pace });
        continue;
      }

      // Armed NPC: strafe / maintain 6-11m range and clear LOS, always facing opponent.
      const toX = nearestFoePos.x - myPos.x;
      const toZ = nearestFoePos.z - myPos.z;
      const dist = Math.hypot(toX, toZ) || 1;
      const losClear = firstWallHit(myPos.x, myPos.z, nearestFoePos.x, nearestFoePos.z, WALLS) >= 0.999;

      let moveTo: { x: number; z: number } | undefined;
      let run = false;
      if (!losClear || dist > 11) {
        // Close distance / sidestep around cover.
        const perpX = (-toZ / dist) * sched.strafeSign;
        const perpZ = (toX / dist) * sched.strafeSign;
        moveTo = {
          x: myPos.x + (toX / dist) * 3 + perpX * (losClear ? 1 : 3),
          z: myPos.z + (toZ / dist) * 3 + perpZ * (losClear ? 1 : 3),
        };
        run = dist > 13;
        if (living.goOver(npcId, moveTo)) {
          living.sim.updateCombatTactics(npcId, {});
          continue;
        }
      } else if (dist < 4.5) {
        // Back off slightly for firing space.
        moveTo = {
          x: myPos.x - (toX / dist) * 2.5,
          z: myPos.z - (toZ / dist) * 2.5,
        };
      }
      living.sim.updateCombatTactics(npcId, {
        moveTo,
        facePos: { x: nearestFoePos.x, z: nearestFoePos.z },
        run,
        pace,
      });

      // Encounter-time gated combat action decisions.
      if (now < sched.nextDecisionAtMs) continue;
      const rank = skillRank(ch, "combat");
      const cadenceMs = Math.max(950, 1650 - rank * 180);
      // With a switch they let go a few at a time.
      const spray = fs.equipped !== null && GUNS[fs.equipped].auto && fs.drawn && fs.loaded > 0 && fs.loaded % 5 !== 0;
      sched.nextDecisionAtMs = now + (spray ? 130 : cadenceMs);
      sched.strafeSign *= -1;

      if (!fs.drawn) {
        session.combatCarry(npcId, "draw");
        continue;
      }

      if (fs.loaded <= 0 && fs.reserve > 0) {
        const frame = buildFrame();
        const res = session.combatIntent(
          npcId,
          { kind: "reload", encounterId: enc.id, id: `npc-reload-${npcId}-${++cmdSeq}` },
          frame,
        );
        if (res.ok) {
          living.figures.get(npcId)?.draw.triggerReload();
          living.reloading(npcId);
        }
        continue;
      }

      if (fs.loaded > 0 && losClear && dist <= MAX_FIRE_RANGE) {
        const candidates = nearbyCandidates(
          area?.centerX ?? player.x,
          area?.centerZ ?? player.z,
          ENCOUNTER_RADIUS + 4,
        );
        const spatial = computeSpatialAim(
          npcId,
          myPos.x,
          myPos.z,
          nearestFoePos.x,
          nearestFoePos.z,
          nearestFoeId,
          candidates,
        );
        const preHitTargetId = spatial.aim.targetId;
        const preHitPose = preHitTargetId ? actorPosition(preHitTargetId) : null;
        const frame = buildFrame();
        const res = session.combatIntent(
          npcId,
          { kind: "fire", encounterId: enc.id, id: `npc-fire-${npcId}-${++cmdSeq}` },
          frame,
          spatial.aim,
        );
        if (res.ok) {
          living.figures.get(npcId)?.draw.triggerRecoil();
          const muzzle = muzzleOf(npcId);
          const wasHit = Boolean(res.shot);
          deps.onShot?.(muzzle, fs.equipped);
          if (res.shot?.on === session.state.playerId) { ui.showHurt(); mc?.takeHit(toward(myPos, player), false); }
          vfx.spawnShot(
            muzzle,
            { x: spatial.impactX, y: wasHit ? 1.25 : 1.15, z: spatial.impactZ },
            wasHit,
          );
          if (wasHit && preHitTargetId && preHitTargetId !== session.state.playerId) {
            const newStatus = worldCharacterStatus(
              session.state,
              session.state.characters[preHitTargetId],
            );
            if (preHitPose && (newStatus === "hospitalized" || newStatus === "dead")) {
              living.fall(preHitTargetId, toward(myPos, preHitPose), false, newStatus === "dead");
            } else if (preHitPose) struck(preHitTargetId, toward(myPos, preHitPose), false);
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- separation & escape
  function checkSeparation(enc: CombatEncounter) {
    if (!area) return;
    let newlyDeparted = false;
    const allIds = [...enc.attackers, ...enc.defenders];
    for (const id of allIds) {
      if (area.departed.has(id)) continue;
      const pos = actorPosition(id);
      if (!pos) continue;
      const dist = Math.hypot(pos.x - area.centerX, pos.z - area.centerZ);
      if (dist <= area.radius) {
        area.seenInside.add(id);
      } else if (area.seenInside.has(id) && dist > area.radius + DEPART_HYSTERESIS) {
        area.departed.add(id);
        newlyDeparted = true;
      }
    }
    if (newlyDeparted) {
      const frame = buildFrame({ includeDeparted: true });
      session.combatObserve(enc.id, frame);
    }
  }

  // ---------------------------------------------------------------- isolated sandbox scenarios
  function launchScenario(kind: "offensive" | "defensive", opts: { unarmed?: boolean; gun?: EquipmentId } = {}) {
    if (session.mode !== "sandbox") return false;
    lastScenario = { kind, unarmed: opts.unarmed, gun: opts.gun };
    living.sim.leaveAllCombat();
    living.clearDown();
    ui.hideOutcome();
    deps.onClosePanels();
    area = null;
    lastEncounterId = null;
    lockedTargetId = null;
    shownTerminalFor = null;
    ambushCooldown.clear();

    const ok = session.setupCombatScenario(kind, opts);
    if (!ok) return false;

    // Resync simulation to the new sandbox scenario state.
    living.sync();

    // Place the player and scenario participants cleanly on Lil Bit Lane with clear LOS.
    player.place(4.0, 5.2, -Math.PI / 2); // facing west along Lil Bit Lane
    const holdPost = (id: string, x: number, z: number, facing: number) => {
      const npc = living.sim.getNpc(id);
      if (!npc) return;
      npc.x = x;
      npc.z = z;
      npc.prevX = x;
      npc.prevZ = z;
      npc.facing = facing;
      npc.prevFacing = facing;
      npc.path = [];
      npc.pathIndex = 0;
      npc.speed = 0;
      npc.locomotion = "idle";
      npc.goal = {
        ...npc.goal,
        activity: "post_up",
        destinationLabel: "Lil Bit Lane",
        priority: 65,
        remainingSec: 180,
      };
    };
    holdPost("quanny", -3.8, 5.2, Math.PI / 2);
    if (kind === "offensive") {
      holdPost("mookie", 3.2, 7.4, -Math.PI / 2);
      ui.showFeedback(
        "Scenario A ready: walk up to Quanny or tap 'Engage' to start an offensive encounter (1 AP).",
        "info",
        4.0,
      );
    } else {
      ui.showFeedback(
        opts.unarmed
          ? "Scenario B (Unarmed): Quanny is armed and hostile — watch for ambush, run to cover or escape!"
          : "Scenario B (Armed Defense): 0 AP · Quanny is about to ambush you!",
        "bad",
        3.5,
      );
    }
    return true;
  }

  // ---------------------------------------------------------------- main per-frame update
  function update(dt: number) {
    vfx.update(dt);
    clock += dt;
    // A switch keeps going while the trigger is held.
    if (dt > 0 && trigger && (street || session.activeCombat())) {
      const held = firearmState(session.state.characters[session.state.playerId]);
      if (held.equipped && GUNS[held.equipped].auto && held.drawn && held.loaded > 0) { if (street) street.fire(aimZone); else firePlayer(); }
    }

    const st = session.state;
    const pid = st.playerId;
    const pChar = st.characters[pid];
    const pFs = firearmState(pChar);
    const active = session.activeCombat();

    // Sync protagonist's visible handgun & upper-body stance from authoritative state.
    avatar.setWeaponDrawn(pFs.drawn);
    avatar.setCombatPose(pFs.drawn ? (active || street ? "aim" : "carry") : "none");
    // Standing with the gun out in a fight, the player squares up to the target, so the held aim
    // points at them (presentation only; the engine resolves the shot from the host's aim query).
    if (active && pFs.drawn && player.speed < 0.4) {
      const tid = pickDefaultTarget(active.encounter);
      const tp = tid ? actorPosition(tid) : null;
      if (tp) {
        const want = Math.atan2(tp.x - player.x, tp.z - player.z);
        const d = Math.atan2(Math.sin(want - player.heading), Math.cos(want - player.heading));
        player.heading += d * Math.min(1, dt * 10);
      }
    }

    // Detect encounter start (including reload-mid-fight resume!).
    if (active && lastEncounterId !== active.encounter.id) {
      syncEncounterStart(active.encounter);
    }

    // Detect encounter close (silent expiry, dawn, incapacitation, separation).
    if (!active && lastEncounterId) {
      handleEncounterClosed(lastEncounterId);
    }

    // Loading into custody, a hospital stay or a death is shown by the condition card
    // (conditionPanel.ts, C4); this only keeps ambushes off an incapacitated player.
    const pStatus = worldCharacterStatus(st, pChar);
    const playerIncapacitated = pStatus === "dead" || st.end === "killed" || Boolean(hospitalStay(st)) || pStatus === "hospitalized";

    // It hurts while it is going on, and wears off after.
    const left = active ? healthIn(active.encounter, pid) : street ? street.you() : 100;
    sore = Math.max(1 - left / 100, sore - dt / SORE_FOR);
    mc?.setHurt(playerIncapacitated ? 0 : sore);
    // Shot down in front of you, you go down; and get up again when the condition card is done with you.
    if (playerIncapacitated && sore > 0.3 && mc && !mc.down) mc.goDown(pStatus === "dead" || st.end === "killed" ? "back" : "curl");
    else if (!playerIncapacitated && mc?.down && mc.down !== "floored") { mc.getUp(); sore = 0; }

    if (active) {
      const enc = active.encounter;
      checkSeparation(enc);
      // Re-query in case observeCombat just closed it.
      const stillActive = session.activeCombat();
      if (stillActive) {
        stepNpcCombat(stillActive.encounter);
      }
    } else if (!playerIncapacitated) {
      checkNpcAmbushes(dt);
    }

    // Build HUD snapshot for CombatUi.
    const liveNow = session.activeCombat();
    if (!liveNow && street) {
      const at = street.at(), fs = session.firearmOf(pid);
      projTmp.set(at.x, aimZone === "head" ? 1.62 : 1.35, at.z).project(camera);
      ui.update(dt, {
        active: true, mode: "offensive", remainingMs: street.remainingMs(),
        equippedName: fs.equipped ? EQUIPMENT[fs.equipped].name : null, drawn: fs.drawn, loaded: fs.loaded, capacity: fs.capacity, reserve: fs.reserve,
        targetName: street.name, targetClear: firstWallHit(player.x, player.z, at.x, at.z, WALLS) >= 0.999,
        targetScreen: { x: (projTmp.x * 0.5 + 0.5) * (innerWidth || 390), y: (-projTmp.y * 0.5 + 0.5) * (innerHeight || 800), visible: projTmp.z <= 1 && Math.abs(projTmp.x) <= 1.05 && Math.abs(projTmp.y) <= 1.05 },
        aimZone, canCycleTarget: false,
        participants: [{ id: pid, name: "You", side: "ally", status: "active", health: street.you() }, { id: street.id, name: street.name, side: "foe", status: "active", health: street.them() }],
      });
      return;
    }
    if (!liveNow) {
      ui.update(dt, {
        active: false,
        mode: "offensive",
        remainingMs: 0,
        equippedName: null,
        drawn: false,
        loaded: 0,
        capacity: 0,
        reserve: 0,
        targetName: null,
        targetClear: false,
        targetScreen: null,
        aimZone,
        canCycleTarget: false,
        participants: [],
      });
      return;
    }

    const enc = liveNow.encounter;
    const targetId = pickDefaultTarget(enc);
    const foes = liveOpponentsOf(enc, pid);
    let targetScreen: { x: number; y: number; visible: boolean } | null = null;
    let targetClear = false;
    if (targetId) {
      const tp = drawnPosition(targetId);
      if (tp) {
        targetClear = firstWallHit(player.x, player.z, tp.x, tp.z, WALLS) >= 0.999;
        projTmp.set(tp.x, aimZone === "head" ? 1.62 : tp.y, tp.z).project(camera);
        const visible = projTmp.z <= 1 && Math.abs(projTmp.x) <= 1.05 && Math.abs(projTmp.y) <= 1.05;
        targetScreen = {
          x: (projTmp.x * 0.5 + 0.5) * (innerWidth || 390),
          y: (-projTmp.y * 0.5 + 0.5) * (innerHeight || 800),
          visible,
        };
      }
    }

    const isAttacker = enc.attackers.includes(pid);
    const participants = [...enc.attackers, ...enc.defenders].map((id) => {
      const sameSide = (isAttacker && enc.attackers.includes(id)) || (!isAttacker && enc.defenders.includes(id));
      const c = session.state.characters[id];
      return {
        id,
        name: id === pid ? "You" : c?.name ?? id,
        side: (sameSide ? "ally" : "foe") as "ally" | "foe",
        status: c ? worldCharacterStatus(session.state, c) : "unavailable",
        health: healthIn(enc, id),
      };
    });

    const curFs = session.firearmOf(pid);
    const snap: CombatHudSnapshot = {
      active: true,
      mode: enc.mode,
      remainingMs: liveNow.remainingMs,
      equippedName: curFs.equipped ? EQUIPMENT[curFs.equipped].name : null,
      drawn: curFs.drawn,
      loaded: curFs.loaded,
      capacity: curFs.capacity,
      reserve: curFs.reserve,
      targetName: targetId ? session.state.characters[targetId]?.name ?? targetId : null,
      targetClear,
      targetScreen,
      aimZone,
      canCycleTarget: foes.length > 1,
      participants,
    };
    ui.update(dt, snap);
  }

  function isPlayerMovementBlocked(): boolean {
    const st = session.state;
    const p = st.characters[st.playerId];
    return Boolean(st.end || hospitalStay(st) || worldCharacterStatus(st, p) !== "active");
  }

  return {
    update,
    /** A gun out on a stranger: these buttons work for `source` until it is set to null. */
    setStreet(source: StreetGunSource | null) { if (street && !source) { trigger = false; aimZone = "body"; } street = source; },
    /** Show a round of theirs or the player's: flash, tracer, sound, and what it did. */
    streetShot(by: "you" | "them", muzzle: { x: number; y: number; z: number } | null, to: { x: number; z: number }, shot: { hit: HitZone | null; blocked: boolean }, name: string) {
      const from = by === "you" ? muzzleOf(session.state.playerId) : muzzle!;
      if (by === "you") avatar.triggerRecoil();
      deps.onShot?.(from, by === "you" ? firearmState(session.state.characters[session.state.playerId]).equipped : "law-19");
      vfx.spawnShot(from, { x: to.x, y: shot.hit === "head" ? 1.62 : 1.2, z: to.z }, shot.hit !== null);
      if (by === "them") { if (shot.hit) { ui.showHurt(); mc?.takeHit(toward(from, to), false); } return; }
      ui.showFeedback(shot.blocked ? "BLOCKED BY COVER" : shot.hit === "head" ? "HEADSHOT" : shot.hit ? `HIT · ${name}` : "MISS", shot.hit ? "hit" : "info", 0.9);
    },
    /** The encounter's outcome card is open (the condition card waits for it). */
    outcomeOpen: () => ui.outcomeOpen,
    buildFrame,
    startOffensiveEncounter,
    offensiveErrorFor,
    firePlayer,
    reloadPlayer,
    togglePlayerDraw,
    cycleTarget,
    launchScenario,
    isPlayerMovementBlocked,
    get active() { return Boolean(session.activeCombat()); },
    get lockedTarget() { return lockedTargetId; },
    get area() { return area ? { ...area, seenInside: [...area.seenInside], departed: [...area.departed] } : null; },
    dispose: () => {
      living.sim.leaveAllCombat();
      vfx.dispose();
      ui.dispose();
    },
  };
}
