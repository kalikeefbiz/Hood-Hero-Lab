import { commitActionBudget, hasActionBudget } from "../core/ActionBudget";
import { record } from "../core/EventLog";
import { cash, type GameState, type ZoneId } from "../core/GameState";
import { eventCause, eventPlace } from "../core/WorldEvents";
import { locationById } from "../board/locations";
import { isProtectedByTyTy } from "./AutonomousActions";
import { GUNS, burst, damage, steadiness, type HitZone } from "./Ballistics";
import { worldCharacterStatus } from "./CharacterAvailability";
import { addExposure } from "./CriminalExposure";
import { resolveCombatHit, rollCombatHit, streetConversation } from "./Danger";
import { expense } from "./Economy";
import {
  AMMO_UNIT_PRICE,
  COMBAT_AMMO,
  equip,
  equipError,
  equippedFirearm,
  equipmentBonus,
  equipmentOf,
  firearmState,
  type EquipmentId,
} from "./Equipment";
import { currentEncounter } from "./EncounterLifecycle";
import { isAtWar } from "./FactionDiplomacy";
import {
  gain,
  gainError,
  inventoryOf,
  logInventory,
  newInventoryState,
  receivePhysical,
  removePhysical,
  syncCarried,
} from "./Inventory";
import { quannyConversation } from "./QuannyState";
import { awardCombat, skillRank } from "./Skills";
import { lessonError, robberyContactError } from "./StreetAccess";
import {
  COMBAT_MS,
  combatEngaged,
  combatTime,
  healthIn,
  type CombatEncounter,
} from "./CombatState";

export { combatTime } from "./CombatState";
export { firearmState } from "./Equipment";

const AP_COST = 1;
/** Reloading, and the least between it and a shot. A gun's own pace is in Ballistics.ts. */
const ACTION_INTERVAL_MS = 400;

/** Produced by the trusted BHWE host against the current campaign snapshot. */
export interface CombatFrame {
  at: number;
  zone: ZoneId;
  locationId?: string;
  present: readonly string[];
  /** IDs positively observed leaving encounter range through ordinary movement. */
  departed?: readonly string[];
  /** Verified NPC aggression that triggered a defensive response. */
  ambush?: { attackerId: string; defenderId: string };
}

export interface CombatStart {
  requestId: string;
  mode: "offensive" | "defensive";
  /** Lead first; subsequent members must belong to the same set or personal crew. */
  attackers: readonly string[];
  defenders: readonly string[];
  durationMs?: number;
}

export type CombatIntent =
  | { kind: "fire"; id: string; encounterId: string }
  | { kind: "reload"; id: string; encounterId: string };

/** A host ray/aim result. Null target represents a shot into the environment. */
export interface CombatAim {
  actorId: string;
  targetId: string | null;
  quality: number;
  /** What they are aiming at; the body when it isn't said. */
  zone?: HitZone;
  /** Metres to the target; point blank when it isn't said. */
  distance?: number;
}

/** What came of a round: null when it hit nobody. */
export type Shot = { on: string; zone: HitZone; damage: number; down: boolean } | null;

export type CombatResult =
  | { ok: false; state: GameState; reason: string }
  | { ok: true; state: GameState; encounterId?: string; eventId?: string; shot?: Shot };

const deny = (state: GameState, reason: string): CombatResult => ({
  ok: false,
  state,
  reason,
});
const participants = (e: Pick<CombatStart, "attackers" | "defenders">) => [
  ...e.attackers,
  ...e.defenders,
];
const available = (s: GameState, id: string) =>
  Object.hasOwn(s.characters, id) &&
  worldCharacterStatus(s, s.characters[id]) === "active";
const frameValid = (s: GameState, frame: CombatFrame) =>
  frame.at === combatTime(s) &&
  Object.hasOwn(s.zones, frame.zone) &&
  (frame.locationId === undefined ||
    locationById(frame.locationId)?.zone === frame.zone) &&
  !frame.departed?.some((id) => frame.present.includes(id));
const samePlace = (frame: CombatFrame, e: CombatEncounter) =>
  frame.zone === e.zone && frame.locationId === e.locationId;
const allied = (s: GameState, lead: string, member: string) => {
  const a = s.characters[lead],
    b = s.characters[member];
  const crew = [s.playerId, ...s.crew.members];
  return (
    (a.affiliation && a.affiliation === b.affiliation) ||
    (crew.includes(lead) && crew.includes(member))
  );
};
const canonBlocks = (s: GameState, actor: string, target: string) =>
  actor === "ty-ty" &&
  (target === "quanny" || isProtectedByTyTy(s.characters[target]));
const hostile = (s: GameState, actor: string, target: string) => {
  const a = s.characters[actor].affiliation,
    b = s.characters[target].affiliation;
  return (
    (s.politics && a && b && isAtWar(s, a, b)) ||
    s.danger.conflicts.some(
      (c) =>
        c.lethal &&
        c.state !== "settled" &&
        c.participants.includes(actor) &&
        c.participants.includes(target),
    )
  );
};

export function combatStartError(
  s: GameState,
  sourceActorId: string,
  request: CombatStart,
  frame: CombatFrame,
) {
  const {
    requestId,
    mode,
    attackers,
    defenders,
    durationMs = COMBAT_MS.default,
  } = request;
  const ids = participants(request);
  if (
    s.end ||
    !requestId ||
    !["offensive", "defensive"].includes(mode) ||
    !attackers.length ||
    !defenders.length ||
    new Set(ids).size !== ids.length
  )
    return "Invalid combat request.";
  if (sourceActorId !== (mode === "offensive" ? attackers[0] : defenders[0]))
    return "The initiating actor does not match the request.";
  if (
    mode === "offensive" &&
    (defenders.includes(s.playerId) ||
      (attackers.includes(s.playerId) && attackers[0] !== s.playerId))
  )
    return "Player ambushes use defensive authorization; player offense requires player initiation.";
  if (s.combat?.encounters.some((e) => e.requestId === requestId))
    return "This encounter request was already committed.";
  if (
    !Number.isInteger(durationMs) ||
    durationMs < COMBAT_MS.min ||
    durationMs > COMBAT_MS.max
  )
    return "Combat duration must be 10–45 seconds.";
  if (!frameValid(s, frame) || ids.some((id) => !frame.present.includes(id)))
    return "Combat requires current verified co-presence.";
  if (ids.some((id) => !available(s, id) || combatEngaged(s, id)))
    return "A participant is unavailable or already in combat.";
  if (
    ids.includes(s.playerId) &&
    ((s.activeRobbery && s.activeRobbery.status !== "ended") ||
      (s.activeSession && s.activeSession.status !== "ended") ||
      streetConversation(s) ||
      quannyConversation(s) ||
      currentEncounter(s))
  )
    return "Finish the current activity first.";
  if (
    [attackers, defenders].some(([lead, ...members]) =>
      members.some((member) => !allied(s, lead, member)),
    )
  )
    return "A participant is outside the lead's set or crew.";
  if (
    allied(s, attackers[0], defenders[0]) ||
    !hostile(s, attackers[0], defenders[0])
  )
    return "An existing lethal conflict or active war is required.";
  if (attackers.some((a) => defenders.some((d) => canonBlocks(s, a, d))))
    return "An authored relationship prevents this attack.";
  if (
    attackers.some(
      (id) =>
        !s.characters[id].skillProgress ||
        skillRank(s.characters[id], "combat") < 2 ||
        !hasActionBudget(s, s.characters[id], AP_COST),
    )
  )
    return "Attackers need combat certification and an available action.";
  if (attackers.includes(s.playerId) && lessonError(s)) return lessonError(s);
  if (mode === "defensive") {
    const threat = firearmState(s.characters[attackers[0]]);
    if (
      frame.ambush?.attackerId !== attackers[0] ||
      frame.ambush.defenderId !== defenders[0] ||
      attackers.includes(s.playerId) ||
      !threat.drawn ||
      !threat.loaded
    )
      return "A defensive encounter requires an armed NPC ambush.";
  }
  return null;
}

export function startCombat(
  state: GameState,
  sourceActorId: string,
  request: CombatStart,
  frame: CombatFrame,
): CombatResult {
  const reason = combatStartError(state, sourceActorId, request, frame);
  if (reason) return deny(state, reason);
  const s = structuredClone(state);
  for (const id of request.attackers)
    commitActionBudget(s, s.characters[id], AP_COST);
  if (request.mode === "defensive")
    for (const id of request.defenders)
      delete equipmentOf(s.characters[id]).drawnSlot;
  const event = record(
    s,
    "risk",
    "A combat encounter began.",
    participants(request),
    participants(request),
    {
      world: {
        kind: "crime",
        zone: frame.zone,
        ...eventPlace(frame.locationId),
        subjectId: request.defenders[0],
      },
    },
  );
  const e: CombatEncounter = {
    id: event.id,
    requestId: request.requestId,
    mode: request.mode,
    attackers: [...request.attackers],
    defenders: [...request.defenders],
    zone: frame.zone,
    ...(frame.locationId ? { locationId: frame.locationId } : {}),
    startedAt: combatTime(s),
    durationMs: request.durationMs ?? COMBAT_MS.default,
    actions: [],
  };
  (s.combat ??= { encounters: [] }).encounters.push(e);
  for (const id of e.attackers) addExposure(s, id, e.zone);
  return { ok: true, state: s, encounterId: e.id, eventId: event.id };
}

/** Equip/draw/holster outside combat as well. The source actor is bound by the host. */
export function setCombatCarry(
  state: GameState,
  actorId: string,
  command: "draw" | "holster" | { equip: EquipmentId | null },
): CombatResult {
  if (state.end || !available(state, actorId))
    return deny(state, "Character unavailable.");
  const actor = state.characters[actorId];
  if (typeof command === "object") {
    const reason = equipError(actor, command.equip);
    if (reason) return deny(state, reason);
  } else if (command === "draw" && !equippedFirearm(actor)) {
    return deny(state, "Equip a usable firearm first.");
  }
  const s = structuredClone(state),
    c = s.characters[actorId];
  if (command === "draw") equipmentOf(c).drawnSlot = equippedFirearm(c)!.id;
  else if (command === "holster") delete equipmentOf(c).drawnSlot;
  else equip(c, command.equip);
  return { ok: true, state: s };
}

/** Purchase from an existing criminal equipment contact, using normal carried capacity and cash. */
export function buyCombatAmmo(
  state: GameState,
  actorId: string,
  contactId: string,
  quantity: number,
  operationId: string,
  frame: CombatFrame,
): CombatResult {
  const op = `combat-ammo:${JSON.stringify([actorId, operationId])}`;
  if (
    state.end ||
    !operationId ||
    state.inventory?.operations.includes(op) ||
    actorId === contactId ||
    !available(state, actorId) ||
    !available(state, contactId) ||
    combatEngaged(state, actorId) ||
    combatEngaged(state, contactId) ||
    !frameValid(state, frame) ||
    !frame.present.includes(actorId) ||
    !frame.present.includes(contactId)
  )
    return deny(
      state,
      "A current meeting with an available equipment contact is required.",
    );
  const actor = state.characters[actorId];
  if (!actor.skillProgress || skillRank(actor, "combat") < 2)
    return deny(state, "Combat certification is required.");
  const contactError =
    (actorId === state.playerId ? lessonError(state) : null) ??
    robberyContactError(state, actorId, contactId);
  if (
    state.danger.conflicts.some(
      (c) =>
        c.state !== "settled" &&
        c.participants.includes(actorId) &&
        c.participants.includes(contactId),
    )
  )
    return deny(
      state,
      "This contact will not sell during a personal conflict.",
    );
  if (contactError) return deny(state, contactError);
  const price = quantity * AMMO_UNIT_PRICE;
  const item = gain(COMBAT_AMMO, quantity, "equipment-contact");
  if (!Number.isSafeInteger(price) || cash(actor) < price)
    return deny(state, "Insufficient cash or invalid ammunition quantity.");
  const capacity = gainError(state, actorId, item);
  if (capacity) return deny(state, capacity);
  const s = structuredClone(state);
  expense(s, s.characters[actorId], price, "Ammunition");
  receivePhysical(s, actorId, item);
  logInventory(
    s,
    "purchased ammunition",
    contactId,
    actorId,
    item,
    op,
    actorId,
  );
  return { ok: true, state: s };
}

function finish(
  s: GameState,
  e: CombatEncounter,
  reason: NonNullable<CombatEncounter["outcome"]>["reason"],
  achieved: boolean,
) {
  const event = record(
    s,
    "risk",
    achieved
      ? "The combat objective was achieved."
      : "Combat ended with the objective incomplete.",
    participants(e),
    participants(e),
    {
      world: {
        kind: "disturbance",
        ...eventCause(s, e.id),
        visibility: "private",
      },
    },
  );
  e.outcome = { reason, achieved, at: combatTime(s), eventId: event.id };
}

function stopReason(s: GameState, e: CombatEncounter) {
  if (s.end) return "campaign-ended";
  if (combatTime(s) >= e.startedAt + e.durationMs) return "expired";
  if (
    !e.attackers.some((id) => available(s, id)) ||
    !e.defenders.some((id) => available(s, id))
  )
    return "unavailable";
  return null;
}

/** Called by the world clock. Clone only on ticks which actually end an encounter. */
export function settleCombatClock(state: GameState, inPlace = false) {
  const due = state.combat?.encounters.filter(
    (e) => !e.outcome && stopReason(state, e),
  );
  if (!due?.length) return state;
  const s = inPlace ? state : structuredClone(state);
  for (const e of s.combat!.encounters)
    if (!e.outcome) {
      const reason = stopReason(s, e);
      if (reason) finish(s, e, reason, false);
    }
  return s;
}

/** Host-confirmed ordinary movement out of the encounter. Absence alone is insufficient. */
export function observeCombat(
  state: GameState,
  encounterId: string,
  frame: CombatFrame,
): CombatResult {
  const e = state.combat?.encounters.find((e) => e.id === encounterId);
  if (
    !e ||
    e.outcome ||
    stopReason(state, e) ||
    !frameValid(state, frame) ||
    !samePlace(frame, e)
  )
    return deny(state, "No live encounter for this observation.");
  const left = (id: string) => frame.departed?.includes(id) === true;
  const escaped =
    e.mode === "defensive" &&
    e.defenders.every((id) => available(state, id) && left(id));
  const separated = [e.attackers, e.defenders].some((side) =>
    side.every((id) => !available(state, id) || left(id)),
  );
  if (!escaped && !separated) return { ok: true, state, encounterId };
  const s = structuredClone(state);
  finish(
    s,
    s.combat!.encounters.find((item) => item.id === encounterId)!,
    "separated",
    escaped,
  );
  return { ok: true, state: s, encounterId };
}

export function submitCombatIntent(
  state: GameState,
  actorId: string,
  intent: CombatIntent,
  frame: CombatFrame,
  aim?: CombatAim,
): CombatResult {
  const e = state.combat?.encounters.find((e) => e.id === intent.encounterId);
  if (!e || e.outcome || stopReason(state, e))
    return deny(state, "No live combat authorization.");
  if (
    !intent.id ||
    !["fire", "reload"].includes(intent.kind) ||
    e.actions.some((a) => a.id === intent.id)
  )
    return deny(state, "Invalid or duplicate combat action.");
  if (
    !available(state, actorId) ||
    !participants(e).includes(actorId) ||
    !frameValid(state, frame) ||
    !samePlace(frame, e) ||
    !frame.present.includes(actorId)
  )
    return deny(state, "Actor is unavailable or outside this encounter.");
  const gun = GUNS[firearmState(state.characters[actorId]).equipped ?? "law-19"];
  const last = e.actions.filter((a) => a.actorId === actorId).at(-1);
  if (last && frame.at - last.at < (intent.kind === "fire" && last.kind === "fire" ? gun.every : ACTION_INTERVAL_MS))
    return deny(state, "The previous combat action is still settling.");
  const actor = state.characters[actorId],
    firearm = firearmState(actor);
  if (!firearm.drawn)
    return deny(state, "Draw an owned, usable firearm first.");
  const opponents = e.attackers.includes(actorId) ? e.defenders : e.attackers;
  const target = aim?.targetId;
  const firing = intent.kind === "fire";
  if (firing) {
    if (!firearm.loaded) return deny(state, "The firearm is empty.");
    if (
      !aim ||
      aim.actorId !== actorId ||
      !Number.isFinite(aim.quality) ||
      aim.quality < 0 ||
      aim.quality > 1 ||
      (aim.distance !== undefined && !(aim.distance >= 0)) ||
      (target !== null &&
        (!target ||
          !opponents.includes(target) ||
          !available(state, target) ||
          !frame.present.includes(target) ||
          canonBlocks(state, actorId, target)))
    )
      return deny(state, "Invalid or unauthorized aim observation.");
  } else if (!firearm.reserve || firearm.loaded >= firearm.capacity) {
    return deny(
      state,
      "Reload requires reserve rounds and space in the firearm.",
    );
  }

  const s = structuredClone(state),
    character = s.characters[actorId];
  const encounter = s.combat!.encounters.find((item) => item.id === e.id)!;
  const weapon = equippedFirearm(character)!;
  let hit = false;
  let shot: Shot = null;
  const zone = aim?.zone ?? "body";
  if (firing) {
    weapon.loaded = firearm.loaded - 1;
    const before = burst(e.actions.filter((a) => a.actorId === actorId && a.kind === "fire").map((a) => a.at), frame.at);
    hit = !!target && rollCombatHit(s, character, aim!.quality * steadiness(gun, aim!.distance ?? 0, before, zone));
    if (hit && target) {
      const taken = Math.min(healthIn(e, target), damage(gun, zone, equipmentBonus(s.characters[target]).defense));
      shot = { on: target, zone, damage: taken, down: healthIn(e, target) - taken <= 0 };
    }
  } else {
    loadFirearm(s, actorId);
  }
  const witnesses = frame.present.filter((id) =>
    Object.hasOwn(s.characters, id),
  );
  const event = record(
    s,
    "risk",
    firing
      ? hit
        ? zone === "head" ? "A shot hit a combat participant in the head." : "A shot hit a combat participant."
        : "A shot missed."
      : "A combat participant reloaded.",
    [actorId, ...(hit && target ? [target] : [])],
    firing ? [...witnesses] : [actorId],
    {
      world: {
        kind: firing ? "violence" : "disturbance",
        ...eventCause(s, e.id),
        ...(hit && target ? { subjectId: target } : {}),
        visibility: firing ? "local_witnesses" : "private",
      },
    },
  );
  encounter.actions.push({
    id: intent.id,
    actorId,
    kind: intent.kind,
    at: frame.at,
    eventId: event.id,
    ...(shot ? { hit: { on: shot.on, zone: shot.zone, damage: shot.damage } } : {}),
  });
  // Hurt is not out of it: they go down when they have nothing left.
  if (shot?.down && target) {
    resolveCombatHit(s, character, s.characters[target], event.id);
    awardCombat(
      s,
      actorId,
      event.id,
      e.attackers.includes(actorId) ? "success" : "defense",
    );
    if (
      e.mode === "offensive" &&
      e.attackers.includes(actorId) &&
      target === e.defenders[0]
    )
      finish(s, encounter, "objective", true);
  }
  settleCombatClock(s, true);
  return { ok: true, state: s, encounterId: e.id, eventId: event.id, ...(firing ? { shot } : {}) };
}

export function queryCombat(s: GameState, encounterId: string) {
  const e = s.combat?.encounters.find((entry) => entry.id === encounterId);
  return e
    ? {
        encounter: structuredClone(e),
        active: !e.outcome && !stopReason(s, e),
        remainingMs: e.outcome
          ? 0
          : Math.max(0, e.startedAt + e.durationMs - combatTime(s)),
      }
    : undefined;
}

function loadFirearm(s: GameState, actorId: string) {
  const character = s.characters[actorId],
    firearm = firearmState(character);
  const inv = inventoryOf(s, actorId);
  let remaining = Math.min(firearm.reserve, firearm.capacity - firearm.loaded);
  equippedFirearm(character)!.loaded = firearm.loaded + remaining;
  for (const stack of [...inv.slots]) {
    if (!remaining || stack.itemId !== COMBAT_AMMO) continue;
    const n = Math.min(remaining, stack.quantity);
    removePhysical(inv, stack.id, n);
    remaining -= n;
  }
  syncCarried(character);
}

/** Pre-load a drawn firearm between encounters. Active participants use reload intentions. */
export function prepareCombatFirearm(
  state: GameState,
  actorId: string,
  operationId: string,
): CombatResult {
  const op = `combat-load:${JSON.stringify([actorId, operationId])}`;
  if (
    state.end ||
    !available(state, actorId) ||
    combatEngaged(state, actorId) ||
    !operationId ||
    state.inventory?.operations.includes(op)
  )
    return deny(state, "Invalid, unavailable or duplicate preparation.");
  const firearm = firearmState(state.characters[actorId]);
  if (!firearm.drawn || !firearm.reserve || firearm.loaded >= firearm.capacity)
    return deny(state, "Draw a firearm with space for reserve ammunition.");
  const s = structuredClone(state);
  loadFirearm(s, actorId);
  (s.inventory ??= newInventoryState()).operations.push(op);
  return { ok: true, state: s };
}
