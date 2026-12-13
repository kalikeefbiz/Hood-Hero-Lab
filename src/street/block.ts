import { change, relationship, remember } from "../systems/Relationships";
import { newCampaign } from "../core/Simulation";
import { record } from "../core/EventLog";
import { advanceActiveTime } from "../core/TimeSystem";
import { addGrievance } from "../systems/Danger";
import { worldCharacterStatus } from "../systems/CharacterAvailability";
import { gain, receivePhysical } from "../systems/Inventory";
import { skillsOf } from "../systems/Skills";
import {
  combatTime,
  firearmState,
  observeCombat,
  prepareCombatFirearm,
  queryCombat,
  setCombatCarry,
  startCombat,
  submitCombatIntent,
  type CombatFrame,
  type CombatResult,
} from "../systems/Combat";

export const stories = {
  "lil-deuce": {
    name: "Lil Deuce",
    reason: "You put his name on the missing chains.",
    heat: 93,
  },
  mookie: {
    name: "Mookie",
    reason: "You walked off with his cut of the door money.",
    heat: 79,
  },
} as const;
export type Rival = keyof typeof stories;
export const rivals = Object.keys(stories) as Rival[];

// Isolated open-city snapshot. The street supplies observations and timing. Combat
// owns authorization, action cost, hit rolls, medical outcomes and exposure.
export class Block {
  state;
  private seq = 0;
  private encounterId = "";
  opponent: Rival | null = null;
  present: string[] = [];
  constructor(seed: number) {
    this.state = newCampaign("Resident", seed, { openCity: true });
    this.state.ap = 3;
    for (const id of [this.me, ...rivals]) {
      const person = this.state.characters[id];
      const skill = skillsOf(person);
      skill.milestones.certified = 1;
      if (id === this.me) {
        skill.milestones.violentSuccess = 12;
        skill.xp.combat = 6000;
      } else {
        const { reason, heat } = stories[id as Rival];
        const event = record(this.state, "risk", reason, [id, this.me]);
        addGrievance(this.state, id, this.me, reason, event.id, heat, true);
      }
      for (const item of [gain("law-19"), gain("combat-ammo", 30)]) {
        const error = receivePhysical(this.state, id, item);
        if (error) throw new Error(String(error));
      }
      this.require(setCombatCarry(this.state, id, { equip: "law-19" }));
      this.require(this.carry(id, true));
      this.require(prepareCombatFirearm(this.state, id, this.key()));
      this.require(this.carry(id, false));
    }
  }
  // A confrontation that never escalates still leaves a memory in this run.
  tension(id: Rival) {
    const person = this.state.characters[id];
    const tie = relationship(person, this.me);
    return Math.max(
      0,
      Math.min(
        1,
        (tie.grievance - tie.trust * 0.35 + person.traits.risk * 0.18) / 100,
      ),
    );
  }
  memory(id: Rival, kind: "backedOff" | "sawViolence" | "challenged") {
    const person = this.state.characters[id];
    const event = record(
      this.state,
      "risk",
      {
        backedOff: "You gave " + person.name + " space.",
        sawViolence: person.name + " saw the fight on Blocc Boy Boulevard.",
        challenged: "You came back after " + person.name + " warned you.",
      }[kind],
      [this.me, id],
    );
    change(
      person,
      this.me,
      kind === "backedOff"
        ? { grievance: -7, trust: 3 }
        : kind === "challenged"
          ? { grievance: 6, respect: -2 }
          : { grievance: 16, trust: -9 },
    );
    remember(
      this.state,
      id,
      this.me,
      event.id,
      event.text,
      kind === "sawViolence" ? 9 : 4,
    );
    remember(this.state, this.me, id, event.id, event.text, 4);
    return event.text;
  }
  private key() {
    return "street-" + ++this.seq;
  }
  private apply(r: CombatResult) {
    if (r.ok) this.state = r.state;
    return r;
  }
  private require(r: CombatResult) {
    if (!r.ok) throw new Error(r.reason);
    this.state = r.state;
  }
  get me() {
    return this.state.playerId;
  }
  get encounter() {
    return queryCombat(this.state, this.encounterId);
  }
  get live() {
    return !!this.encounter?.active;
  }
  weapon(id = this.me) {
    return firearmState(this.state.characters[id]);
  }
  status(id: string) {
    return worldCharacterStatus(this.state, this.state.characters[id]);
  }
  carry(id: string, out: boolean) {
    return this.apply(setCombatCarry(this.state, id, out ? "draw" : "holster"));
  }
  private frame(): CombatFrame {
    return {
      zone: "reservoir",
      at: combatTime(this.state),
      present: this.present,
    };
  }
  advance(ms: number) {
    this.state = advanceActiveTime(this.state, ms, { inPlace: true });
  }
  start(id: Rival, initiator: "npc" | "player") {
    const defensive = initiator === "npc";
    const attacker = defensive ? id : this.me,
      defender = defensive ? this.me : id;
    const frame = this.frame();
    if (defensive) frame.ambush = { attackerId: id, defenderId: this.me };
    const result = this.apply(
      startCombat(
        this.state,
        this.me,
        {
          requestId: this.key(),
          mode: defensive ? "defensive" : "offensive",
          attackers: [attacker],
          defenders: [defender],
        },
        frame,
      ),
    );
    if (result.ok) {
      this.encounterId = result.encounterId!;
      this.opponent = id;
    }
    return result;
  }
  leave(id: string) {
    const frame = this.frame();
    frame.present = frame.present.filter((other) => other !== id);
    return this.apply(
      observeCombat(this.state, this.encounterId, { ...frame, departed: [id] }),
    );
  }
  shot(actorId: string, targetId: string | null, quality: number) {
    const result = this.apply(
      submitCombatIntent(
        this.state,
        actorId,
        {
          kind: "fire",
          id: this.key(),
          encounterId: this.encounterId,
        },
        this.frame(),
        { actorId, targetId, quality },
      ),
    );
    const hit =
      result.ok &&
      !!targetId &&
      !!this.state.events
        .find((e) => e.id === result.eventId)
        ?.actors.includes(targetId);
    return { ...result, hit };
  }
  reload(actorId = this.me) {
    return this.apply(
      this.live
        ? submitCombatIntent(
            this.state,
            actorId,
            {
              kind: "reload",
              id: this.key(),
              encounterId: this.encounterId,
            },
            this.frame(),
          )
        : prepareCombatFirearm(this.state, actorId, this.key()),
    );
  }
}
