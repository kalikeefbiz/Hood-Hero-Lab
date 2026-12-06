// Host adapter for the combat test range (combat.html): an isolated, disposable campaign that the
// range drives through the existing Crime, Combat & Justice API (src/systems/Combat.ts). Nothing
// here decides an outcome: equipment, draw/holster, ammunition, reloads, authorization, timing,
// hit rolls and injuries are all CCJ's. This file only
//   - builds a throwaway fixture state (never loaded from or written to storage), set up the same
//     way the CCJ tests set up theirs: a certified player who owns the canonical weapons and some
//     reserve ammunition, and a lethal personal conflict with three generic set contacts who stand
//     on the range as test figures;
//   - binds commands to the player, builds the CombatFrame from the current snapshot, passes the
//     host's aim observation, and commits each accepted result once.
import { newCampaign } from "../core/Simulation";
import type { GameState } from "../core/GameState";
import { record } from "../core/EventLog";
import { advanceActiveTime } from "../core/TimeSystem";
import {
  combatTime,
  firearmState,
  prepareCombatFirearm,
  queryCombat,
  setCombatCarry,
  startCombat,
  submitCombatIntent,
  type CombatAim,
  type CombatFrame,
  type CombatResult,
} from "../systems/Combat";
import { EQUIPMENT, type EquipmentId } from "../systems/Equipment";
import { addGrievance } from "../systems/Danger";
import { gain, receivePhysical } from "../systems/Inventory";
import { skillsOf } from "../systems/Skills";
import { worldCharacterStatus } from "../systems/CharacterAvailability";

/** Canonical weapons the range lets you pick (CCJ's EQUIPMENT ids). */
export const RANGE_WEAPONS = ["law-19", "law-19-switch", "arp"] as const satisfies readonly EquipmentId[];
/** Generic set contacts standing in as range figures (no named story characters). */
export const RANGE_OPPONENTS = ["contact-blips", "contact-muds", "contact-angels"] as const;
export type RangeOpponent = (typeof RANGE_OPPONENTS)[number];

/** Fixture size: enough reserve for several drills; the player's action budget for drills. */
const FIXTURE = { reserve: 36, ap: 6, seed: 2026 };

export interface RangeLogEntry { at: number; text: string; ok: boolean }

export class CombatRange {
  state: GameState;
  /** The live (or last) encounter this range opened. */
  encounterId: string | null = null;
  readonly log: RangeLogEntry[] = [];
  private seq = 0;

  constructor(seed = FIXTURE.seed) {
    this.state = CombatRange.fixture(seed);
  }

  /** A fresh disposable campaign, prepared like src/tests/combat.test.ts's setup(). */
  static fixture(seed = FIXTURE.seed): GameState {
    const s = newCampaign("Range", seed, { openCity: true });
    const p = skillsOf(s.characters[s.playerId]);
    // Certified, with the fights needed for rank 4, so every canonical weapon passes CCJ's own
    // ownership and proficiency checks (equipError).
    p.milestones.certified = 1;
    p.milestones.violentSuccess = 12;
    p.xp.combat = 6000;
    for (const id of RANGE_WEAPONS) receivePhysical(s, s.playerId, gain(id));
    receivePhysical(s, s.playerId, gain("combat-ammo", FIXTURE.reserve));
    for (const id of RANGE_OPPONENTS) {
      skillsOf(s.characters[id]).milestones.certified = 1;
      const event = record(s, "risk", "Range fixture conflict", [s.playerId, id]);
      addGrievance(s, s.playerId, id, "Range fixture conflict", event.id, 85, true);
    }
    s.ap = FIXTURE.ap;
    return s;
  }

  get playerId() { return this.state.playerId; }
  get player() { return this.state.characters[this.playerId]; }
  /** CCJ's projection: equipped id, drawn, loaded, capacity, reserve. */
  get firearm() { return firearmState(this.player); }
  get weaponName() { const id = this.firearm.equipped; return id ? EQUIPMENT[id].name : "Unarmed"; }
  get combat() { return this.encounterId ? queryCombat(this.state, this.encounterId) : undefined; }
  get live() { return !!this.combat?.active; }
  get opponent(): RangeOpponent | null {
    const c = this.combat;
    return c?.active ? (c.encounter.defenders[0] as RangeOpponent) : null;
  }
  status(id: string) { return worldCharacterStatus(this.state, this.state.characters[id]); }
  /** Range figures still standing (verified present by this host). */
  standing() { return RANGE_OPPONENTS.filter((id) => this.status(id) === "active"); }

  /** The host's observation from the current snapshot: the range is one locally verified area. */
  frame(): CombatFrame {
    return { at: combatTime(this.state), zone: "reservoir", present: [this.playerId, ...this.standing()] };
  }

  /** Foreground time on the campaign clock (CCJ settles expiry on the tick). */
  advance(ms: number) {
    if (ms > 0) this.state = advanceActiveTime(this.state, ms);
  }

  private commit(r: CombatResult, ok: string, fail = (reason: string) => reason) {
    if (r.ok) this.state = r.state;
    this.log.unshift({ at: combatTime(this.state), text: r.ok ? ok : fail(r.reason), ok: r.ok });
    this.log.length = Math.min(this.log.length, 8);
    return r;
  }
  private id(kind: string) { return `range-${kind}-${++this.seq}`; }

  equip(id: EquipmentId) {
    return this.commit(setCombatCarry(this.state, this.playerId, { equip: id }), `${EQUIPMENT[id].name} equipped.`);
  }
  draw() { return this.commit(setCombatCarry(this.state, this.playerId, "draw"), `${this.weaponName} drawn.`); }
  holster() { return this.commit(setCombatCarry(this.state, this.playerId, "holster"), `${this.weaponName} holstered.`); }

  /** Open an encounter against one range figure through CCJ's own authorization (1 AP). */
  startDrill(opponent: RangeOpponent) {
    const r = startCombat(this.state, this.playerId, {
      requestId: this.id("drill"), mode: "offensive", attackers: [this.playerId], defenders: [opponent],
    }, this.frame());
    if (r.ok && r.encounterId) this.encounterId = r.encounterId;
    return this.commit(r, "Drill started: 12 s authorization.");
  }

  /** Reload: a reload intention in a live encounter, otherwise CCJ's between-encounter load. */
  reload() {
    if (this.live && this.encounterId)
      return this.commit(
        submitCombatIntent(this.state, this.playerId, { kind: "reload", id: this.id("reload"), encounterId: this.encounterId }, this.frame()),
        "Reloaded.",
      );
    return this.commit(prepareCombatFirearm(this.state, this.playerId, this.id("load")), "Loaded.");
  }

  /** A shot with the host's aim observation (target null = environment). CCJ rolls the hit. */
  fire(targetId: string | null, quality = 1) {
    const aim: CombatAim = { actorId: this.playerId, targetId, quality };
    const r = submitCombatIntent(this.state, this.playerId, {
      kind: "fire", id: this.id("shot"), encounterId: this.encounterId ?? "none",
    }, this.frame(), aim);
    // CCJ's shot event names the target among its actors only when the shot hit.
    const hit = r.ok && !!targetId && !!r.state.events.find((e) => e.id === r.eventId)?.actors.includes(targetId);
    return { ...this.commit(r, hit ? "Hit." : targetId ? "Missed." : "Missed: environment."), hit };
  }
}
