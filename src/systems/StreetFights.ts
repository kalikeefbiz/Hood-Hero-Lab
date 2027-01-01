// What a fistfight on the street leaves behind. No price for losing: what happens comes from what it was about, who it was
// with and who was there, and it lands in the systems the city already runs on. Grudges are Danger.ts conflicts (they
// cool, get worse, pull people in and can turn lethal on their own), attention is CriminalExposure.ts, what the hood
// thinks is neighborhoodStanding, the word goes out as a world event (police and rumours read those), and Combat and
// Survival (Skills.ts) are the skills it takes and teaches.
import { record } from "../core/EventLog";
import { cash, clamp, player, type Character, type GameState, type ZoneId } from "../core/GameState";
import type { GeoDistrictId } from "../strip/cityGeography";
import { cooperation } from "./CrewAgency";
import { change } from "./Relationships";
import { addExposure } from "./CriminalExposure";
import { addGrievance, hospitalize } from "./Danger";
import { expense } from "./Economy";
import type { FightEnd } from "./Fists";
import { awardSkill, proficiency } from "./Skills";
import { flagOf, loseFlag, seenDoing, type Deed } from "./StreetName";
import { crew, lookedAfter, type CameFor, type Stranger } from "./StreetTalk";

export interface Fought {
  who: Stranger;
  /** The player went looking for it: they walked up on this person. */
  started: boolean;
  /** What they stopped the player for, when it was them who did. */
  came: CameFor | null;
  end: FightEnd;
  jumped: boolean;
  hood: GeoDistrictId;
  /** They agreed to it, one on one. Nobody's people make that theirs. */
  fair?: boolean;
  /** The player's own people who were in it (callPeople). */
  set?: readonly string[];
  /** The police had already split these two up, and the player went back in. */
  warned?: boolean;
}
export interface Aftermath {
  deed: Deed | null;
  /** What they walked off with. */
  took: "bandana" | number | null;
  hospital: boolean;
  /** Somebody with a name who takes it personally. */
  grudge: string | null;
}

/** A grown man picking a fight with a woman, a teenager or somebody's grandfather. Defending yourself from one isn't. */
export const targeting = (f: Pick<Fought, "who" | "started">) => f.started && lookedAfter(f.who);

/** How the player's skills show in their hands. 1 for somebody with none. */
export const handsOf = (c: Character) => ({
  hits: 1 + Math.max(0, proficiency(c, "combat") - 20) / 250,
  takes: 1 - Math.max(0, proficiency(c, "survival") - 20) / 400,
});

/** Whoever in the hood is family to this stranger, or as good as. The same stranger always has the same people. */
export function peopleOf(s: GameState, who: Stranger, zone: ZoneId): Character | null {
  const all = Object.values(s.characters).filter((c) => c.id !== s.playerId && c.status === "active").sort((a, b) => (a.id < b.id ? -1 : 1));
  // Somebody who runs with a crew has that crew behind them, whatever part of town it happened in.
  const own = crew(who) ? all.filter((c) => c.affiliation === who.kind) : [], from = own.length ? own : all.filter((c) => c.home === zone);
  return from.length ? from[(who.look >>> 5) % from.length] : null;
}

/**
 * "I need y'all": the player's set, asked to come stand with them. Each answers for themselves, on the same rules as any
 * other street work (CrewAgency.cooperation): trust, a grudge, a job, the police on them, whether they already did their
 * part today. Coming is their part for the day. Two is enough.
 */
export function callPeople(s: GameState): { id: string; name: string; comes: boolean; says: string }[] {
  let coming = 0;
  return s.crew.members.filter((id) => s.characters[id]).map((id) => {
    const c = s.characters[id], { accepted, reason } = coming < 2 ? cooperation(s, c, "partner-crime") : { accepted: false, reason: "" };
    if (accepted) { coming++; c.agency.lastAssignmentDay = s.day; }
    return { id, name: c.name, comes: accepted, says: reason };
  }).filter((p) => p.comes || p.says);
}

export function settleFight(s: GameState, f: Fought, roll: () => number): Aftermath {
  const p = player(s), zone = (f.hood in s.zones ? f.hood : p.home) as ZoneId, aimed = targeting(f);
  const out: Aftermath = { deed: null, took: null, hospital: false, grudge: null };
  // Nobody holds running from two people against you.
  out.deed = f.end === "won" ? "won-fight" : f.end === "lost" ? (f.jumped ? "jumped" : "lost-fight") : f.end === "ran" ? (f.jumped ? null : "ran") : f.end === "bolted" ? "pressed" : f.end;
  // Two or three on one is not a fair win, and everybody knows whose people they were.
  if (f.set?.length && (f.end === "won" || f.end === "bolted")) out.deed = "brought-set";
  // Beating on somebody's grandfather is not a win anybody talks about.
  if (aimed) out.deed = "targeted";
  if (out.deed) seenDoing(s, out.deed, f.hood);

  const event = record(s, "risk", aimed ? "You put hands on somebody the block looks after." : "There was a fistfight on the block.", [p.id, ...(f.set ?? [])], [p.id, ...(f.set ?? [])], {
    title: "The block",
    // Violence is what the police come out for; two grown men squaring up is only noise. Hitting somebody who never put
    // their hands up isn't squaring up, and neither is going back in after an officer split it.
    world: { kind: aimed || f.set?.length || f.warned || f.end === "bolted" ? "violence" : "disturbance", zone, visibility: "local_witnesses", severity: aimed || f.warned ? "significant" : "minor" },
  });

  if (f.end === "lost" && f.came === "take") {
    // They came to rob you, and now they can: what is showing, or what is in your pocket.
    if (flagOf(s) === "worn") { loseFlag(s); out.took = "bandana"; }
    else {
      const cut = Math.min(150, Math.floor(cash(p) * (0.1 + 0.2 * roll())));
      if (cut > 0 && expense(s, p, cut, "Robbed on the block")) out.took = cut;
    }
  }
  if (aimed) {
    p.neighborhoodStanding[zone] = clamp(p.neighborhoodStanding[zone] - 8);
    addExposure(s, p.id, zone);
  }
  // Their people hear about it. For a man who lost a fair one, mostly nobody makes it theirs.
  if (f.started && (aimed || (f.end === "won" && !f.fair && roll() < 0.25))) {
    const kin = peopleOf(s, f.who, zone);
    if (kin) { addGrievance(s, kin.id, p.id, aimed ? "You put hands on somebody they look after" : "You beat up somebody they grew up with", event.id, aimed ? 50 : 22); out.grudge = kin.id; }
  }
  if (f.set?.length) {
    // They put their name on it with yours: the same attention, and somebody's people remember all of you.
    addExposure(s, p.id, zone);
    const kin = f.end === "won" || f.end === "bolted" ? peopleOf(s, f.who, zone) : null;
    for (const id of f.set) {
      addExposure(s, id, zone);
      change(s.characters[id], p.id, { trust: 2, respect: f.end === "won" ? 2 : 0 });
      if (kin && kin.id !== id && !s.crew.members.includes(kin.id)) addGrievance(s, kin.id, id, "They jumped somebody you grew up with", event.id, 25);
    }
    if (kin && !out.grudge && !s.crew.members.includes(kin.id)) { addGrievance(s, kin.id, p.id, "You brought your people to jump somebody they grew up with", event.id, 45); out.grudge = kin.id; }
  }
  // Once a day each, so nobody trains on the neighbours.
  if (f.end === "won" && !aimed && !f.set?.length) awardSkill(s, p.id, "combat", 100, `street-fight:${s.day}`);
  if (!aimed && (f.end === "lost" || f.end === "ran")) awardSkill(s, p.id, "survival", 50, `street-fight:${s.day}`);
  // Two of them, and they came for you: that can put you in the hospital, less often the more you have been through.
  if (f.end === "lost" && f.jumped && f.came === "fight" && roll() < Math.max(0.1, 0.5 - proficiency(p, "survival") / 250)) {
    hospitalize(s, "assault", event.id);
    out.hospital = true;
  }
  return out;
}
