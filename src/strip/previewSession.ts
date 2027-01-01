// The game state behind the walkable city. It runs the real engine and Codex's real location and
// street-conversation APIs; the city only shows what they return.
//
// Two modes:
// - "campaign" (default on strip.html): the player's Lab campaign. Loads the Lab autosave (or the
//   manual slot), starts The Chains when there is none, and saves through the
//   existing SaveSystem keys with the NPC simulation checkpoint attached.
// - "sandbox" (?sandbox, and the ?select developer selector): a throwaway campaign that lives only
//   in this tab's memory. Nothing here reads or writes localStorage.
import { broughtUp, knownIn, seenDoing, type Deed } from "../systems/StreetName";
import { callPeople, settleFight, type Fought } from "../systems/StreetFights";
import { learnTalking, type CameFor, type Outcome } from "../systems/StreetTalk";
import type { GeoDistrictId } from "./cityGeography";
import { resolveStop, type PoliceChoice, type PolicePhase } from "../systems/PoliceContact";
import { newCampaign } from "../core/Simulation";
import { advanceActiveTime, advanceDay, advanceWorldTime, recoverInHospital, serveSentence, worldTime } from "../core/TimeSystem";
import type { GameState } from "../core/GameState";
import type { DayEndDecision } from "../core/ActionTiming";
import { moveTo, presenceOf } from "../board/presence";
import {
  queryLocation,
  executeLocationAction,
  type LocationCommand,
} from "../city/LocationInteractions";
import {
  executeStreetConversationAction,
  queryStreetConversation,
  type StreetConversationCommand,
  type StreetPresenceObservation,
} from "../city/StreetInteractions";
import { resolveReservoirLocation } from "../city/reservoirLocations";
import { AUTO_KEY, SAVE_KEY, loadGame, saveGame } from "../persistence/SaveSystem";
import { presenceIdOf, type CityAnchor } from "./anchors";
import { quannyConversation, quannyLocation, QUANNY_INTRO_DAY } from "../systems/QuannyState";
import { streetConversation } from "../systems/Danger";
import { locationById } from "../board/locations";
import type { ConversationBoundary } from "../city/InteractionFeedback";
import { resolveAutonomousProposal } from "../core/ActionEngine";
import {
  acknowledgeActivityFeed,
  syncSimInformationToCampaign,
} from "../systems/InformationChannels";
import type { AutonomousIntentionProposal } from "../sim/agency/types";
import type { InformationPropagationSnapshot } from "../sim/informationPropagation";
import {
  buyCombatAmmo,
  combatStartError,
  combatTime,
  firearmState,
  observeCombat,
  prepareCombatFirearm,
  queryCombat,
  setCombatCarry,
  startCombat,
  submitCombatIntent,
  type CombatAim,
  type CombatFrame,
  type CombatIntent,
  type CombatResult,
  type CombatStart,
} from "../systems/Combat";
import { combatEngaged } from "../systems/CombatState";
import type { HitZone } from "../systems/Ballistics";
import { pulledGun, settleGunfight, shootAt, shotAt, type Gunfight } from "../systems/StreetGuns";
import {
  COMBAT_AMMO,
  grantEquipment,
  EQUIPMENT,
  type EquipmentId,
} from "../systems/Equipment";
import { equipmentContactError, obtainContactEquipment } from "../systems/Robbery";
import { discardItem, giveItem, takeItem } from "../systems/InventoryExchanges";
import { arrange, gain, keepLayout, mergeStack, receivePhysical, splitStack } from "../systems/Inventory";
import { useItem, type UseResult } from "../systems/InventoryUse";
import { SKILLS, skillsOf } from "../systems/Skills";
import { addGrievance } from "../systems/Danger";
import { record } from "../core/EventLog";
import { currentEncounter, respondEncounter } from "../systems/Encounters";
import { MOVING_ITEMS, finishMove, handleItem, movingPayError, type Handling, type Mover } from "../systems/MovingJob";
import { askForStock, blowTail, findStock, settleStock, takeCut, takeStockJob, type Angle, type StockOutcome } from "../systems/MissingStock";
import { drive, finishCruise, finishRound, takeSwitches, type RoundResult } from "../systems/CruiseNight";
import { answerZaire, finishWall, keepMarks, takeWall, walkedBy } from "../systems/MemorialWall";
import { handOverChain } from "../systems/Chains";
import { takeBack } from "../systems/StreetPayback";
import { advanceStreetSession, endStreetSession, missStreetBuyer, pauseStreetSession, sessionRunning } from "../systems/StreetSessions";
import { acquire } from "../systems/StreetEconomy";
import { boardPeople } from "../board/people";
import { resolveIncident } from "../systems/Incidents";
import { chairTalk, finishCut, finishCuts, takeClippers, CUSTOMERS, type CustomerId } from "../systems/SidewalkCuts";
import { takeFlaccoWork } from "../systems/StreetLife";

export type LocationQuery = ReturnType<typeof queryLocation>;
export type LocationResult = ReturnType<typeof executeLocationAction>;
export type StreetView = ReturnType<typeof queryStreetConversation>;
export type StreetResult = ReturnType<typeof executeStreetConversationAction>;
export type SessionMode = "campaign" | "sandbox";

export interface PresenceSource {
  /** Verified people at a game location (the strip uses Gemini's NPC simulation, living.ts). */
  peopleAt(locationId: string): string[];
}

/** Where a fresh campaign came from, for the HUD and the test hooks. */
export type CampaignOrigin = "autosave" | "manual" | "fresh" | "sandbox";

export class PreviewSession {
  state: GameState;
  readonly mode: SessionMode;
  readonly origin: CampaignOrigin;
  /** Set when the Lab save could not be loaded (for example an older schema). */
  readonly loadNote: string | null = null;
  /** Bumps on every committed gameplay change, so the simulation knows to resync. */
  revision = 0;
  private listeners = new Set<(reason: string) => void>();

  /**
   * `start` (campaign mode): "auto" loads the Lab save when there is one, else starts fresh (the
   * default); "new" starts a fresh campaign for `name` (the menu's New Game: the next save replaces
   * the old one); "continue" loads the Lab save and throws when there is none or it can't be read
   * (the menu's Continue never silently starts over).
   */
  constructor(private presence: PresenceSource, opts: { mode?: SessionMode; seed?: number; start?: "auto" | "new" | "continue"; name?: string; openCity?: boolean } = {}) {
    this.mode = opts.mode ?? "sandbox";
    if (this.mode === "sandbox") {
      this.state = newCampaign("Preview", opts.seed, { openCity: opts.openCity });
      this.origin = "sandbox";
      this.packBag();
      return;
    }
    const start = opts.start ?? "auto";
    if (start === "new") {
      this.state = newCampaign(opts.name?.trim() ?? "", opts.seed, { openCity: opts.openCity });
      this.origin = "fresh";
      this.packBag();
      return;
    }
    let loaded: GameState | null = null;
    let origin: CampaignOrigin = "fresh";
    try {
      loaded = loadGame(localStorage, AUTO_KEY);
      if (loaded) origin = "autosave";
      else {
        loaded = loadGame(localStorage, SAVE_KEY);
        if (loaded) origin = "manual";
      }
    } catch (e) {
      // An older Lab schema is rejected by the save system (Lab saves are disposable, AGENTS 00B).
      this.loadNote = e instanceof Error ? e.message : "The Lab save could not be loaded.";
      loaded = null;
    }
    // Resume the saved state as-is. The developer bypass applies only to a fresh start.
    if (start === "continue" && !loaded) throw new Error(this.loadNote ?? "There is no saved game to continue.");
    if (loaded && !loaded.quanny.met && loaded.day < QUANNY_INTRO_DAY) {
      const quanny = loaded.characters.quanny;
      quanny.availableDay = Math.max(quanny.availableDay, QUANNY_INTRO_DAY);
    }
    this.state = loaded ?? newCampaign("", opts.seed, { openCity: opts.openCity });
    this.origin = loaded ? origin : "fresh";
    this.packBag();
  }
  /** Saves from before the grid have no places for what is carried: give everything one. */
  private packBag() { if (this.player.inventory) keepLayout(this.player.inventory); }

  get player() { return this.state.characters[this.state.playerId]; }
  get placeId() { return presenceOf(this.state).location; }
  get time() { return worldTime(this.state); }

  /**
   * Listen for committed changes ("action", "dawn", "time", "world" for background NPC and
   * information updates, "read" when the player opens the news).
   */
  onChange(fn: (reason: string) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private commit(next: GameState, reason: string) {
    const dawn = next.day !== this.state.day;
    this.state = next;
    this.revision++;
    for (const fn of this.listeners) fn(dawn ? "dawn" : reason);
  }

  policeChoice(source: string, unit: string, phase: PolicePhase, choice: PoliceChoice) {
    const next = structuredClone(this.state);
    if (!resolveStop(next, source, unit, phase, choice)) return false;
    this.commit(next, "police");
    return true;
  }

  /** Foreground wall-clock time passing in the city (World Clock V3). */
  advance(elapsedMs: number) {
    if (elapsedMs <= 0 || this.state.end) return;
    const day = this.state.day;
    const openBefore = this.state.combat?.encounters.filter((e) => !e.outcome).length ?? 0;
    const next = advanceActiveTime(this.state, elapsedMs);
    const openAfter = next.combat?.encounters.filter((e) => !e.outcome).length ?? 0;
    if (next.day !== day) this.commit(next, "dawn");
    else if (openAfter < openBefore) this.commit(next, "combat-end");
    else this.state = next; // a clock tick alone changes nobody's status or relationships
  }

  /**
   * Developer lever (?dev only, wired in main.ts): run an engine function on a copy of the state
   * and commit it, e.g. the engine's own arrest() to check that a status change shows physically.
   */
  devApply(fn: (s: GameState) => void) {
    const next = structuredClone(this.state);
    fn(next);
    this.commit(next, "dev");
  }

  /**
   * Background world changes, settled by the engine (never decided here):
   * - NPC intentions the simulation proposed, each validated and resolved by Codex's
   *   resolveAutonomousProposal (refusals change nothing);
   * - rumors the simulation has spread to the player, copied into the campaign's channels by
   *   syncSimInformationToCampaign.
   * Commits once, as "world", only when something changed.
   */
  settleWorld(
    proposals: readonly AutonomousIntentionProposal[],
    info?: InformationPropagationSnapshot,
  ): { resolved: number; learned: number } {
    if (this.state.end) return { resolved: 0, learned: 0 };
    let next = this.state;
    let resolved = 0;
    for (const p of proposals) {
      const r = resolveAutonomousProposal(next, p);
      if (r.ok) { next = r.state; resolved++; }
    }
    let learned = 0;
    if (info && hasNewInformation(next, info)) {
      if (next === this.state) next = structuredClone(next);
      const r = syncSimInformationToCampaign(next, info);
      learned = r.rumorsLearnedByPlayer + r.feedUpdates;
    }
    if (next !== this.state) this.commit(next, "world");
    return { resolved, learned };
  }

  /** The player has read these Activity Feed entries (the engine records it). */
  acknowledge(feedIds: readonly string[]) {
    const next = acknowledgeActivityFeed(this.state, feedIds);
    if (next !== this.state) this.commit(next, "read");
  }

  /**
   * The player's way through custody or a hospital stay (C4): the engine's own serveSentence and
   * recoverInHospital run ordinary days, with every world, debt and living-cost tick, to the release
   * or discharge it set. Returns false when the engine had nothing to do (not held, not admitted).
   */
  serveSentence(): boolean { return this.passTime(serveSentence(this.state)); }
  recoverInHospital(): boolean { return this.passTime(recoverInHospital(this.state)); }
  private passTime(next: GameState) {
    if (next === this.state) return false;
    this.commit(next, "action");
    return true;
  }

  /** Why the player can't turn in right now, or null (they can sleep any time nothing is holding them). */
  dayEndError(): string | null {
    if (this.state.end) return "This life is over.";
    if (this.player.status !== "active") return "You can’t do that from here.";
    if (this.inCombat()) return "Not in the middle of this.";
    const b = this.blocker();
    return b ? `Finish with ${b.name} first.` : null;
  }
  /** Manual End Day (World Clock V3): the engine's one daily settlement, then dawn. */
  endDay(): string | null {
    const error = this.dayEndError();
    if (!error) this.commit(advanceDay(this.state), "dawn");
    return error;
  }

  /** Developer time skip (?dev): advances the campaign clock by in-world minutes. */
  skip(minutes: number) { this.commit(advanceWorldTime(this.state, minutes), "time"); }

  /**
   * How the open card's exchange last ended (`ended` or `interrupted`). Gameplay returns it with a
   * result and rejects further commands for that target while it is passed back in. A new approach
   * starts without it (`resetConversation`).
   */
  private boundary: ConversationBoundary | null = null;
  get conversation() { return this.boundary; }
  resetConversation() { this.boundary = null; }

  private context(anchor: CityAnchor) {
    return {
      conversation: this.boundary,
      actorId: this.state.playerId,
      locationId: anchor.locationId!,
      propertyId: anchor.propertyId,
      peopleHere: this.presence.peopleAt(presenceIdOf(anchor)),
      time: this.time,
    };
  }

  /**
   * The player has reached an anchor. Uses the engine's normal location transition (arrival
   * hooks, encounters). Returns false if the engine refused the move (for example, a
   * conversation is still open).
   */
  arrive(anchor: CityAnchor): boolean {
    if (!anchor.locationId) return false;
    if (this.placeId !== anchor.locationId) {
      this.boundary = null;
      const peopleHere = this.presence.peopleAt(presenceIdOf(anchor));
      this.commit(moveTo(this.state, anchor.locationId, peopleHere), "move");
    }
    return this.placeId === anchor.locationId;
  }

  query(anchor: CityAnchor): LocationQuery {
    return queryLocation(this.state, this.context(anchor));
  }

  run(anchor: CityAnchor, command: LocationCommand, decision?: DayEndDecision): LocationResult {
    const result = executeLocationAction(this.state, this.context(anchor), command, decision);
    if (!result.error && result.state !== this.state) this.commit(result.state, "action");
    if (!result.error) this.boundary = result.conversation ?? null;
    return result;
  }

  // ------------------------------------------------------------ street conversations
  /**
   * A fresh observation for a person the host has verified is physically next to the player.
   * `locationId` is only given when both stand at a mapped Reservoir place and the engine has the
   * player there, so place-bound services and scenes come back too.
   */
  observe(nearbyCharacterIds: readonly string[], locationId?: string | null, targetId?: string): StreetPresenceObservation {
    // A scene the engine is holding with this person, where the engine has the player, counts as
    // the place (the person is verified next to the player).
    const scene = this.blocker();
    const where = targetId && scene?.id === targetId && scene.locationId === this.placeId ? scene.locationId : locationId;
    const mapped = where && resolveReservoirLocation(where) && this.placeId === where ? where : undefined;
    return {
      time: this.time,
      zone: presenceOf(this.state).zone,
      ...(mapped ? { locationId: mapped } : {}),
      playerPresent: true,
      nearbyCharacterIds,
      conversation: this.boundary,
    };
  }

  talk(observation: StreetPresenceObservation, targetId: string): StreetView {
    return queryStreetConversation(this.state, observation, targetId);
  }

  say(observation: StreetPresenceObservation, command: StreetConversationCommand, decision?: DayEndDecision): StreetResult {
    const result = executeStreetConversationAction(this.state, observation, command, decision);
    if (!result.error && result.state !== this.state) this.commit(result.state, "action");
    if (!result.error) this.boundary = result.conversation ?? null;
    return result;
  }

  // ------------------------------------------------------------ saving
  /** Campaign only. `withSim` attaches the simulation checkpoint (sim captured at the same minute). */
  save(withSim: (s: GameState) => GameState, key: "auto" | "manual" = "auto"): string | null {
    if (this.mode !== "campaign") return null;
    try {
      saveGame(localStorage, withSim(this.state), key === "auto" ? AUTO_KEY : SAVE_KEY);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : "Could not save.";
    }
  }

  /** Text of the engine events a result created, newest last. */
  eventsOf(result: { changes?: { eventIds: string[] }; eventIds?: string[]; state: GameState }) {
    const ids = new Set(result.changes?.eventIds ?? result.eventIds ?? []);
    return result.state.events.filter((e) => ids.has(e.id));
  }

  /**
   * A conversation the engine won't let you walk out of (the same ones that hold you in place in
   * the main game): who, and the place it's happening.
   */
  blocker(): { id: string; name: string; locationId: string; place: string } | null {
    const st = this.state;
    const scene = streetConversation(st);
    const q = quannyConversation(st);
    const who = scene?.npc ?? (q ? "quanny" : null);
    if (!who) return null;
    const locationId = scene?.location ?? quannyLocation(st);
    return {
      id: who,
      name: st.characters[who]?.name ?? who,
      locationId,
      place: locationById(locationId)?.name ?? locationId,
    };
  }

  // ------------------------------------------------------------ combat & equipment (CCJ-01)
  /** Active combat encounter involving actorId (defaults to player), if any. */
  activeCombat(actorId = this.state.playerId) {
    const enc = this.state.combat?.encounters.find(
      (e) => !e.outcome && (e.attackers.includes(actorId) || e.defenders.includes(actorId)),
    );
    return enc ? queryCombat(this.state, enc.id) ?? null : null;
  }

  /** Whether actorId is currently engaged in a live combat encounter. */
  inCombat(actorId = this.state.playerId): boolean {
    return combatEngaged(this.state, actorId);
  }

  /** Read-only firearm projection for any character. */
  firearmOf(actorId = this.state.playerId) {
    const c = this.state.characters[actorId];
    return c ? firearmState(c) : { equipped: null, drawn: false, loaded: 0, capacity: 0, reserve: 0 };
  }

  /** Check offensive/defensive combat start eligibility without mutating state. */
  canStartCombat(sourceActorId: string, request: CombatStart, frame: CombatFrame): string | null {
    return combatStartError(this.state, sourceActorId, request, frame);
  }

  /** Commit an authorized combat encounter start through BHWE. */
  combatStart(sourceActorId: string, request: CombatStart, frame: CombatFrame): CombatResult {
    const result = startCombat(this.state, sourceActorId, request, frame);
    if (result.ok && result.state !== this.state) this.commit(result.state, "combat-start");
    return result;
  }

  /** Commit a fire or reload combat intention through BHWE. */
  combatIntent(actorId: string, intent: CombatIntent, frame: CombatFrame, aim?: CombatAim): CombatResult {
    const result = submitCombatIntent(this.state, actorId, intent, frame, aim);
    if (result.ok && result.state !== this.state) {
      const closed = result.encounterId ? !queryCombat(result.state, result.encounterId)?.active : false;
      this.commit(result.state, closed ? "combat-end" : "combat");
    }
    return result;
  }

  /** Commit verified physical separation/escape observation through BHWE. */
  combatObserve(encounterId: string, frame: CombatFrame): CombatResult {
    const result = observeCombat(this.state, encounterId, frame);
    if (result.ok && result.state !== this.state) this.commit(result.state, "combat-end");
    return result;
  }

  /** Equip, unequip, draw or holster a firearm for any character (works outside and inside combat). */
  combatCarry(
    actorId: string,
    command: "draw" | "holster" | { equip: EquipmentId | null },
  ): CombatResult {
    const result = setCombatCarry(this.state, actorId, command);
    if (result.ok && result.state !== this.state) {
      this.commit(result.state, this.inCombat(actorId) ? "combat" : "action");
    }
    return result;
  }

  /** Load a drawn firearm from carried reserve ammo between encounters. */
  combatPrepare(actorId: string, operationId: string): CombatResult {
    const result = prepareCombatFirearm(this.state, actorId, operationId);
    if (result.ok && result.state !== this.state) this.commit(result.state, "action");
    return result;
  }

  /** Purchase combat ammunition from an eligible equipment contact. */
  combatBuyAmmo(
    actorId: string,
    contactId: string,
    quantity: number,
    operationId: string,
    frame: CombatFrame,
  ): CombatResult {
    const result = buyCombatAmmo(this.state, actorId, contactId, quantity, operationId, frame);
    if (result.ok && result.state !== this.state) this.commit(result.state, "action");
    return result;
  }

  /** Commit a workshop command (systems/Workshop.ts). Returns why it was refused, or null. */
  workshop(command: (state: GameState) => { state: GameState; error: string | null }): string | null {
    const result = command(this.state);
    if (!result.error && result.state !== this.state) this.commit(result.state, "action");
    return result.error;
  }

  /** Obtain a Law-19 firearm from an eligible criminal equipment contact. */
  obtainContactWeapon(contactId: string): { ok: boolean; reason: string | null } {
    const err = equipmentContactError(this.state, contactId);
    if (err) return { ok: false, reason: err };
    const next = obtainContactEquipment(this.state, contactId);
    if (next === this.state) return { ok: false, reason: "Could not obtain equipment." };
    this.commit(next, "action");
    return { ok: true, reason: null };
  }

  /** Transfer a carried item (weapon or ammo) to a Set member via existing InventoryExchanges. */
  giveSetItem(memberId: string, slotId: string, quantity: number): { ok: boolean; reason: string | null } {
    const res = giveItem(this.state, memberId, slotId, quantity);
    if (typeof res === "string") return { ok: false, reason: res };
    if (res !== this.state) this.commit(res, "action");
    return { ok: true, reason: null };
  }

  /** Take a carried item back from a Set member via existing InventoryExchanges. */
  takeSetItem(memberId: string, slotId: string, quantity: number): { ok: boolean; reason: string | null } {
    const res = takeItem(this.state, memberId, slotId, quantity);
    if (typeof res === "string") return { ok: false, reason: res };
    if (res !== this.state) this.commit(res, "action");
    return { ok: true, reason: null };
  }

  // ------------------------------------------------------------ the bag (inventoryPanel.ts)
  /** Use what is in a stack: eat it, smoke it, pull it out, put it away, load with it. */
  useSlot(slotId: string): UseResult {
    const r = useItem(this.state, slotId, `use-${slotId}-${this.state.nextId}`);
    if (r.ok) this.commit(r.state, this.inCombat() ? "combat" : "action");
    return r;
  }
  /** Put a stack in a cell of the grid. Onto more of the same, it joins it when there is room; otherwise they swap. */
  moveStack(slotId: string, cell: number, onto?: string) {
    const joined = onto ? mergeStack(this.state, this.state.playerId, slotId, onto) : "";
    const next = typeof joined === "string" ? arrange(this.state, slotId, cell) : joined;
    if (next !== this.state) this.commit(next, "action");
  }
  splitStack(slotId: string, quantity: number): string | null {
    return this.settle(splitStack(this.state, this.state.playerId, slotId, quantity));
  }
  /** Gone for good: nobody picks things up off the ground here. */
  throwAway(slotId: string, quantity: number): string | null {
    return this.settle(discardItem(this.state, slotId, quantity, this.placeId));
  }
  private settle(next: GameState | string): string | null {
    if (typeof next === "string") return next;
    if (next !== this.state) this.commit(next, "action");
    return null;
  }

  // ------------------------------------------------------------ Flacco's uncle's move (story/moving.ts)
  /** The city says how a thing was handled; the engine says what that did. True when this is what broke it. */
  handleMovingItem(id: string, by: Mover, how: Handling): boolean {
    const next = structuredClone(this.state);
    const broke = handleItem(next, id, by, how);
    if (broke !== null) this.commit(next, "action");
    return broke ?? false;
  }
  /** Why he won't pay yet, or null once he has. */
  payForMove(): string | null {
    const error = movingPayError(this.state);
    if (error) return error;
    const next = structuredClone(this.state);
    finishMove(next);
    this.commit(next, "action");
    return null;
  }
  // ------------------------------------------------------------ Ms. Tonya's missing stock (story/stock.ts)
  /** What happened on the street; the engine says what it means. */
  stock(what: "take" | "blow" | "find" | "cut" | { ask: Angle } | { settle: StockOutcome }) {
    const next = structuredClone(this.state);
    if (what === "take") takeStockJob(next);
    else if (what === "blow") blowTail(next);
    else if (what === "find") findStock(next);
    else if (what === "cut") takeCut(next);
    else if ("ask" in what) askForStock(next, what.ask);
    else settleStock(next, what.settle);
    this.commit(next, "action");
  }
  /** ?sandbox&stock: the morning after the move, with her shop open. */
  setupStock() {
    if (this.mode !== "sandbox") return;
    this.setupMove();
    const s = structuredClone(this.state);
    for (const { id } of MOVING_ITEMS) handleItem(s, id, "player", "placed");
    finishMove(s);
    const next = structuredClone(advanceWorldTime(advanceDay(s), 240));
    for (const scene of next.danger.scenes) scene.status = "left";
    for (const e of next.encounters) if (e.dangerSceneId) e.status = "closed";
    this.commit(next, "dev");
  }
  // ------------------------------------------------------------ trapping (story/trapping.ts)
  /**
   * The player's session at a spot. "next" settles whoever is there now, "miss" lets a buyer leave unserved.
   * Returns the sale the engine wrote, if there was one.
   */
  trap(what: "next" | "miss" | "resume" | { end: string }) {
    if (what === "next" && this.rigged && this.state.activeSession?.beats[this.state.activeSession.cursor]?.kind === "buyer") { this.rigRobbery(this.rigged); this.rigged = null; }
    const s = this.state, a = s.activeSession;
    if (!a || !sessionRunning(s)) return null;
    const next = what === "next" ? advanceStreetSession(s, a.id, a.cursor) : what === "miss" ? missStreetBuyer(s, a.id, a.cursor)
      : what === "resume" ? pauseStreetSession(s, a.id, false) : endStreetSession(s, a.id, what.end);
    if (next !== s) this.commit(next, "action");
    return next.street.transactions.find((t) => t.sessionId === a.id && t.sessionCursor === a.cursor) ?? null;
  }
  /** Caught up with whoever robbed the player at a spot: what they took comes back (systems/StreetPayback.ts). */
  streetTakeBack(transactionId: string) {
    const next = structuredClone(this.state), got = takeBack(next, transactionId);
    if (got) this.commit(next, "action");
    return got;
  }
  /** ?sandbox&trap&robbed, or &robbed=money: the first buyer does it. */
  rigged: "goods" | "money" | null = null;
  /** Sandbox: the next buyer snatches the pack ("goods") or the cash ("money"). */
  rigRobbery(takes: "goods" | "money") {
    const a = this.state.activeSession;
    if (this.mode !== "sandbox" || !a) return;
    // Every visitor's luck is their own seed (systems/StreetSessions.ts).
    for (let seed = 1; seed < 500; seed++) {
      const s = { ...this.state, activeSession: { ...a, beats: a.beats.map((b, i) => (i === a.cursor ? { ...b, seed } : b)) } }, t = advanceStreetSession(s, a.id, a.cursor).street.transactions.at(-1);
      if (t?.sessionId === a.id && t.sessionCursor === a.cursor && (takes === "goods" ? t.lost : t.loss)) { this.state = s; return; }
    }
  }
  /** ?sandbox&trap: the morning after the move, with Cuzzo's pack in your pocket. */
  setupTrap() {
    if (this.mode !== "sandbox") return;
    this.setupStock();
    const s = structuredClone(this.state), at = boardPeople(s).find((p) => p.id === "mega")?.placeId;
    if (at) { s.presence = { ...presenceOf(s), location: at, zone: locationById(at)!.zone }; acquire(s, "mega", "cash"); }
    for (const e of s.encounters) e.status = "closed";
    this.commit(s, "dev");
  }
  // ------------------------------------------------------------ sidewalk cuts (story/cuts.ts)
  cuts(what: "take" | "finish" | { cut: CustomerId; score: number }) {
    const next = structuredClone(this.state);
    if (what === "take") takeClippers(next);
    else if (what === "finish") finishCuts(next);
    else finishCut(next, what.cut, what.score);
    this.commit(next, "action");
  }
  /** Something the person in the chair has heard and you haven't, or null. */
  chairTalk(from: CustomerId): string | null {
    const next = structuredClone(this.state), said = chairTalk(next, from);
    if (said) this.commit(next, "action");
    return said;
  }
  /** ?sandbox&cuts: two mornings after the move, with the chair on the sidewalk. */
  setupCuts() {
    if (this.mode !== "sandbox") return;
    this.setupStock();
    const s = structuredClone(this.state);
    takeStockJob(s); findStock(s); askForStock(s, "people"); settleStock(s, "returned");
    const next = structuredClone(advanceWorldTime(advanceDay(s), 240));
    for (const scene of next.danger.scenes) scene.status = "left";
    for (const e of next.encounters) e.status = "closed";
    this.commit(next, "dev");
  }
  // ------------------------------------------------------------ cruise night (story/cruise.ts)
  cruise(what: "take" | "drive" | "finish" | { round: RoundResult }) {
    const next = what === "drive" ? drive(this.state) : structuredClone(this.state);
    if (what === "take") takeSwitches(next);
    else if (what === "finish") finishCruise(next);
    else if (what !== "drive") finishRound(next, what.round);
    this.commit(next, "action");
  }
  /** ?sandbox&cruise: the day after the haircuts, late afternoon, with the chain paid for and brought back. */
  setupCruise() {
    if (this.mode !== "sandbox") return;
    this.setupCuts();
    const s = structuredClone(this.state);
    takeClippers(s);
    for (const id of CUSTOMERS) finishCut(s, id, 80);
    finishCuts(s);
    const chains = s.incidents["the-chains"];
    if (chains?.status === "active") resolveIncident(s, chains, "buyback", s.playerId);
    handOverChain(s);
    const next = structuredClone(advanceWorldTime(advanceDay(s), 11 * 60));
    for (const scene of next.danger.scenes) scene.status = "left";
    for (const e of next.encounters) e.status = "closed";
    this.commit(next, "dev");
  }
  // ------------------------------------------------------------ the wall (story/wall.ts)
  wall(what: "take" | "finish" | { marks: readonly string[]; restored: number } | { passed: { saw: boolean; tag: readonly string[] } } | { zaire: boolean }) {
    const next = structuredClone(this.state);
    if (what === "take") takeWall(next);
    else if (what === "finish") finishWall(next);
    else if ("marks" in what) keepMarks(next, what.marks, what.restored);
    else if ("passed" in what) walkedBy(next, what.passed.saw, what.passed.tag);
    else answerZaire(next, what.zaire);
    this.commit(next, "action");
  }
  // ------------------------------------------------------------ the block (story/street.ts)
  /** Something the block saw, somebody brought up, or learned about the player. Returns what a lost fight cost. */
  street(what: { deed: Deed; hood: GeoDistrictId } | { told: number } | { known: GeoDistrictId }) {
    const next = structuredClone(this.state);
    if ("deed" in what) seenDoing(next, what.deed, what.hood);
    else if ("told" in what) broughtUp(next, what.told);
    else knownIn(next, what.known);
    this.commit(next, "action");
  }
  /** Somebody on the street answered: what the block saw, and what the player learned from it. `came`: what they stopped the player for. */
  streetTalk(o: Outcome, came: CameFor | null, hood: GeoDistrictId) {
    const next = structuredClone(this.state);
    if (o.deed) seenDoing(next, o.deed, hood);
    learnTalking(next, o, came);
    this.commit(next, "action");
  }
  // The rules know a stranger's traits. Only the city knows which walker
  // was involved. Keep that person out of the independent witness pool.
  private markEncounter(next: GameState, who: object, action: "fight" | "shot") {
    if (!("id" in who) || typeof who.id !== "string") return;
    for (const e of next.events.slice(this.state.events.length)) {
      if (e.world?.kind === "violence" && e.actors[0] === next.playerId)
        e.world.streetEncounter = { opponent: who.id, action };
    }
  }
  /** A fistfight is over: everything that comes of it (systems/StreetFights.ts). */
  streetFight(f: Fought, roll: () => number) {
    const next = structuredClone(this.state), out = settleFight(next, f, roll);
    this.markEncounter(next, f.who, "fight");
    this.commit(next, "action");
    return out;
  }
  /** The player calls their set: who is coming, and what the others say (systems/StreetFights.ts). */
  streetCall() {
    const next = structuredClone(this.state), who = callPeople(next);
    this.commit(next, "action");
    return who;
  }
  /** ?sandbox&block&set: two people who would come if you called. */
  setupSet() {
    if (this.mode !== "sandbox") return;
    const s = structuredClone(this.state);
    for (const id of ["mookie", "flacco"]) {
      const c = s.characters[id];
      if (!s.crew.members.includes(id)) s.crew.members.push(id);
      Object.assign(c, { status: "active", stress: 0, availableDay: 0, police: 0 });
      c.agency.lastAssignmentDay = -1;
      c.traits.risk = Math.max(c.traits.risk, 60);
      Object.assign(c.relationships[s.playerId], { trust: 90, affection: 60, grievance: 0 });
    }
    s.crew.capacity = Math.max(s.crew.capacity, s.crew.members.length);
    this.commit(s, "dev");
  }
  /** The player's gun came out on somebody on the street (systems/StreetGuns.ts). */
  streetPulled(hood: GeoDistrictId) {
    const next = structuredClone(this.state), source = pulledGun(next, hood);
    this.commit(next, "action");
    return source;
  }
  /** One round, the player's or theirs. `g` is the city's own and is changed here. Null when nothing was fired. */
  streetRound(g: Gunfight, by: "you" | "them", at: number, aim: { clear: boolean; distance: number; zone: HitZone }) {
    const next = structuredClone(this.state), shot = by === "you" ? shootAt(next, g, at, aim) : shotAt(next, g, at, aim);
    if (shot && by === "you") this.markEncounter(next, g.who, "shot");
    if (shot) this.commit(next, "combat");
    return shot;
  }
  streetGunsDown(g: Gunfight, roll: () => number) {
    const next = structuredClone(this.state), out = settleGunfight(next, g, roll);
    this.commit(next, "action");
    return out;
  }
  /** ?sandbox&block&gun=law-19: something in the waistband, holstered, and enough behind the player to be allowed it. */
  setupGun(gun: EquipmentId) {
    if (this.mode !== "sandbox") return;
    let s = structuredClone(this.state);
    const sk = skillsOf(s.characters[s.playerId]);
    sk.milestones.certified = 1;
    sk.xp.combat = Math.max(sk.xp.combat, gun === "law-19" ? 220 : 6000);
    if (gun !== "law-19") sk.milestones.violentSuccess = 12;
    const from = record(s, "risk", "Sandbox loadout", [s.playerId]);
    grantEquipment(s, s.playerId, gun, from.id);
    receivePhysical(s, s.playerId, gain(COMBAT_AMMO, EQUIPMENT[gun].capacity + 24, from.id));
    for (const step of [(x: GameState) => setCombatCarry(x, x.playerId, { equip: gun }), (x: GameState) => setCombatCarry(x, x.playerId, "draw"), (x: GameState) => prepareCombatFirearm(x, x.playerId, "sandbox-gun"), (x: GameState) => setCombatCarry(x, x.playerId, "holster")]) { const r = step(s); if (r.ok) s = r.state; }
    this.commit(s, "dev");
  }
  /** ?sandbox&wall: the morning after the lowrider, across the street from the memorial. */
  setupWall() {
    if (this.mode !== "sandbox") return;
    this.setupCruise();
    const next = structuredClone(advanceWorldTime(advanceDay(this.state), 240));
    for (const scene of next.danger.scenes) scene.status = "left";
    for (const e of next.encounters) e.status = "closed";
    this.commit(next, "dev");
  }
  /** ?sandbox&move: Day 2 with your word given to Mega and Flacco's work taken, for trying the job by itself. */
  setupMove() {
    if (this.mode !== "sandbox") return;
    const request = currentEncounter(this.state);
    let s = request ? respondEncounter(this.state, request.id, "promise").state : this.state;
    s = structuredClone(advanceDay(s));
    for (const scene of s.danger.scenes) scene.status = "left";
    for (const e of s.encounters) if (e.dangerSceneId) e.status = "closed";
    takeFlaccoWork(s);
    for (const e of s.encounters) if (e.definitionId === "flacco-six") e.status = "acknowledged";
    this.commit(s, "dev");
  }

  /**
   * Isolated sandbox-only combat scenario fixture (never touches localStorage or campaign saves).
   * Provisions certified participants, weapons, ammo and an active lethal conflict for immediate
   * playtesting of Scenario A (offensive) and Scenario B (defensive ambush, armed or unarmed).
   */
  setupCombatScenario(kind: "offensive" | "defensive", opts: { unarmed?: boolean; gun?: EquipmentId } = {}): boolean {
    if (this.mode !== "sandbox") return false;
    // This opt-in combat fixture needs Quanny available immediately.
    let s = advanceDay(newCampaign("Preview", kind === "offensive" ? 20261 : 20262, { openCity: true }));
    // Clear street onboarding gate so offensive combat is immediately eligible in sandbox.
    if (s.streetLife) {
      s.streetLife.decision = "decline";
      s.streetLife.lesson = "complete";
      s.streetLife.workEvent = "sandbox-work";
    }
    const pid = s.playerId;
    const foeId = "quanny";
    const allyId = "mookie";

    // Certify player, opponent, and (for offensive) autonomous Set member ally.
    for (const id of [pid, foeId, ...(kind === "offensive" ? [allyId] : [])]) {
      const c = s.characters[id];
      if (!c) continue;
      const sk = skillsOf(c);
      sk.milestones.certified = 1;
      sk.xp.combat = Math.max(sk.xp.combat, 220);
      // Enough behind them to be handed the bigger guns.
      if (id === pid && opts.gun && opts.gun !== "law-19") { sk.xp.combat = 6000; sk.milestones.violentSuccess = 12; }
      c.status = "active";
      c.lastActionDay = -1;
    }

    s.characters[pid].wallet.clean = 250;
    s.ap = kind === "offensive" ? 2 : 0;

    // Helper to provision a firearm + loaded mag + reserve through authoritative inventory helpers.
    const arm = (actorId: string, drawn: boolean, reserveRounds: number, tag: string, gun: EquipmentId = "law-19") => {
      const ev = record(s, "risk", `Sandbox fixture loadout for ${actorId}`, [actorId]);
      grantEquipment(s, actorId, gun, ev.id);
      receivePhysical(s, actorId, gain(COMBAT_AMMO, EQUIPMENT[gun].capacity + reserveRounds, ev.id));
      let r = setCombatCarry(s, actorId, { equip: gun });
      if (r.ok) s = r.state;
      r = setCombatCarry(s, actorId, "draw");
      if (r.ok) s = r.state;
      r = prepareCombatFirearm(s, actorId, `fixture-load-${actorId}-${tag}`);
      if (r.ok) s = r.state;
      if (!drawn) {
        r = setCombatCarry(s, actorId, "holster");
        if (r.ok) s = r.state;
      }
    };

    if (kind === "offensive") {
      // Recruit Set member ally for autonomous Set participation.
      if (!s.crew.members.includes(allyId)) s.crew.members.push(allyId);
      arm(pid, true, opts.gun ? 36 : 12, "off-p", opts.gun);
      // Opponent starts holstered so they do not ambush before player initiates Scenario A offense;
      // they draw and return fire autonomously once the offensive encounter opens.
      arm(foeId, false, 12, "off-f");
      arm(allyId, true, 6, "off-a");
      const conflictEv = record(s, "risk", "Sandbox offensive conflict", [pid, foeId]);
      addGrievance(s, pid, foeId, "Sandbox offensive conflict", conflictEv.id, 90, true);
    } else {
      // Defensive ambush: opponent is armed, drawn, loaded; player has 0 AP and starts holstered (or unarmed).
      arm(foeId, true, 12, "def-f");
      if (!opts.unarmed) arm(pid, false, 12, "def-p");
      const conflictEv = record(s, "risk", "Sandbox defensive ambush conflict", [foeId, pid]);
      addGrievance(s, foeId, pid, "Sandbox defensive ambush conflict", conflictEv.id, 90, true);
    }

    this.commit(s, "action");
    return true;
  }

  /**
   * Sandbox-only (?sandbox&workshop): past the first lesson with the workshop rented, every station in
   * place, some practice behind them and money for supplies, to look at the whole shop at once.
   */
  setupWorkshop(): boolean {
    if (this.mode !== "sandbox") return false;
    const s = structuredClone(this.state), p = s.characters[s.playerId];
    s.streetLife = { ...s.streetLife!, decision: "decline", lesson: "complete", workEvent: "sandbox-work" };
    skillsOf(p).xp.production = SKILLS.production.gates[1];
    p.wallet.clean = 4_000;
    p.connections = [...new Set([...p.connections, "mega"])];
    p.known = [...new Set([...p.known, "mega"])];
    s.characters.mega.relationships[s.playerId].trust = Math.max(60, s.characters.mega.relationships[s.playerId].trust);
    s.workshop = { rent: { dueDay: s.day + 7, overdueSince: null }, stations: { table: 1, press: 1, lab: 1, oven: 1 }, batches: [], shelf: [] };
    this.commit(s, "action");
    return true;
  }

  /** Sandbox lever on the developer card. The campaign moves through days by living them. */
  nextDay() { if (this.mode === "sandbox") this.commit(advanceDay(this.state), "dawn"); }
}

/**
 * Cheap check before copying the whole campaign: does the simulation hold a rumor the campaign
 * hasn't recorded, or one that has now reached the player?
 */
function hasNewInformation(s: GameState, info: InformationPropagationSnapshot): boolean {
  const known = new Map((s.channels?.rumors ?? []).map((r) => [r.sourceEventId, r.knownByPlayer]));
  const side = s.characters[s.playerId]?.affiliation ?? null;
  return info.rumors.some((r) => {
    // The same rumors syncSimInformationToCampaign skips: private, or another faction's business.
    if (r.visibility === "private") return false;
    if (r.visibility === "faction_internal" && (!side || !r.factionIds.includes(side))) return false;
    const k = known.get(r.sourceEventId);
    return k === undefined || (r.heardByPlayer && !k);
  });
}
