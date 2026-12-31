// A gun in the middle of a street encounter with somebody who isn't in the story. The guns are the shootouts' own
// (Ballistics.ts, Equipment.ts), so are the dice and who lives (Danger.ts: Combat aims, Survival and armor decide), and
// what comes of it lands where a shootout's does: exposure, the police, and somebody's people, for good. Nobody here is a
// target dummy: most of them would rather be somewhere else, some won't move for a gun, and some have their own.
//
// Named characters are Combat.ts's, with its own rules on who may start what. None of that changes here.
import { record } from "../core/EventLog";
import { clamp, player, type GameState, type ZoneId } from "../core/GameState";
import type { GeoDistrictId } from "../strip/cityGeography";
import { FULL, GUNS, burst, damage, steadiness, type HitZone } from "./Ballistics";
import { addExposure } from "./CriminalExposure";
import { addGrievance, resolveCombatHit, rollCombatHit, rollShot, strangerDies } from "./Danger";
import { equipmentBonus, equippedFirearm, firearmState } from "./Equipment";
import { awardSkill } from "./Skills";
import { peopleOf } from "./StreetFights";
import { seenDoing } from "./StreetName";
import { crew, lookedAfter, nerve, type CameFor, type Stranger } from "./StreetTalk";

/** What somebody does with a gun in their face. reaches: they have one too, and go for it. stands: they don't move. */
export type AtGunpoint = "runs" | "folds" | "stands" | "reaches";

/** Whether this one has a gun on them. The same person always does, or never. */
export const carrying = (p: Stranger) => ((p.look >>> 13) % 100) / 100 < (crew(p) ? 0.4 : p.kind === "hustler" ? 0.3 : p.kind === "unhoused" ? 0 : p.kind === "youth" || p.kind === "elder" ? 0.05 : 0.08);

/**
 * `backed`: how many of their own are standing there. `came`: what they stopped the player for. `hurt`: 0 to 1, from the
 * fight just before. `watched`: the police can see it, and nobody pulls a gun in front of them.
 */
export function atGunpoint(p: Stranger, about: { came: CameFor | null; backed: number; hurt: number; watched: boolean }, roll: () => number): AtGunpoint {
  const heart = nerve(p) + Math.min(0.2, about.backed * 0.08) + (about.came === "fight" ? 0.12 : 0) - about.hurt * 0.25, r = roll();
  if (carrying(p) && !about.watched && heart + r * 0.5 > 0.7) return "reaches";
  if (heart + r * 0.4 > 0.95) return "stands";
  return heart + r * 0.5 > 0.5 ? "folds" : "runs";
}
/** Shot at: whoever has one uses it, if there is anything to them. */
export const shootsBack = (p: Stranger, roll: () => number) => carrying(p) && nerve(p) + roll() * 0.5 > 0.45;

/** One exchange, held by the city while it lasts. Nobody is saved in the middle of one. */
export interface Gunfight {
  who: Stranger; hood: GeoDistrictId;
  /** The event of the gun coming out. Every round cites it, so the police get one call and not one a shot. */
  source: string;
  /** 100 to 0. */
  you: number; them: number;
  /** When each has fired, in milliseconds of this exchange. */
  yours: number[]; theirs: number[];
  /** Rounds they have left. They don't carry another magazine. */
  rounds: number;
  over: "they-died" | "they-dropped" | "you-dropped" | null;
}
export const newGunfight = (who: Stranger, hood: GeoDistrictId, source: string): Gunfight => ({ who, hood, source, you: FULL, them: FULL, yours: [], theirs: [], rounds: 12, over: null });
export interface StreetShot { hit: HitZone | null; damage: number }

const zoneOf = (s: GameState, hood: GeoDistrictId) => (hood in s.zones ? hood : player(s).home) as ZoneId;

/** The player's gun comes out. People saw that. Gives back the event the rest of it hangs from. */
export function pulledGun(s: GameState, hood: GeoDistrictId) {
  const p = player(s), zone = zoneOf(s, hood);
  seenDoing(s, "pulled-gun", hood);
  return record(s, "risk", "You pulled a gun on somebody on the block.", [p.id], [p.id], { title: "The block", world: { kind: "crime", zone, visibility: "local_witnesses", severity: "significant" } }).id;
}

/** The player's round. Null when there is nothing to fire. `clear`: nothing between them. */
export function shootAt(s: GameState, g: Gunfight, at: number, aim: { clear: boolean; distance: number; zone: HitZone }): StreetShot | null {
  const p = player(s), has = firearmState(p), weapon = equippedFirearm(p);
  if (g.over || !weapon || !has.equipped || !has.drawn || has.loaded <= 0) return null;
  const gun = GUNS[has.equipped], last = g.yours.at(-1);
  if (last !== undefined && at - last < gun.every) return null;
  weapon.loaded = has.loaded - 1;
  const steady = steadiness(gun, aim.distance, burst(g.yours, at), aim.zone);
  const zone = zoneOf(s, g.hood), first = !g.yours.length;
  g.yours.push(at);
  const hit = aim.clear && rollCombatHit(s, p, steady), took = hit ? Math.min(g.them, damage(gun, aim.zone, 0)) : 0;
  g.them -= took;
  const event = record(s, "risk", hit ? "Somebody was shot on the block." : "Shots were fired on the block.", [p.id], [p.id], { title: "The block", world: { kind: "violence", zone, sourceEventId: g.source, visibility: "local_witnesses", severity: "significant" } });
  if (first) addExposure(s, p.id, zone);
  if (hit && g.them <= 0) down(s, g, event.id, zone);
  return { hit: hit ? aim.zone : null, damage: took };
}

/** Theirs, from whatever they had on them: a Law-19. They always aim for the body. */
export function shotAt(s: GameState, g: Gunfight, at: number, aim: { clear: boolean; distance: number }): StreetShot | null {
  if (g.over || g.rounds <= 0) return null;
  const p = player(s), gun = GUNS["law-19"], zone = zoneOf(s, g.hood);
  g.rounds--;
  const steady = steadiness(gun, aim.distance, burst(g.theirs, at), "body");
  g.theirs.push(at);
  const hit = aim.clear && rollShot(s, 15 + 40 * nerve(g.who), steady), took = hit ? Math.min(g.you, damage(gun, "body", equipmentBonus(p).defense)) : 0;
  g.you -= took;
  // Nobody is named as the one who fired: the police come out for it, and not for the player.
  const event = record(s, "risk", hit ? "You were shot on the block." : "Somebody shot at you on the block.", [], [p.id], { title: "The block", world: { kind: "violence", zone, sourceEventId: g.source, subjectId: p.id, visibility: "local_witnesses", severity: "significant" } });
  if (hit && g.you <= 0) { g.over = "you-dropped"; resolveCombatHit(s, null, p, event.id); }
  return { hit: hit ? "body" : null, damage: took };
}

function down(s: GameState, g: Gunfight, eventId: string, zone: ZoneId) {
  const p = player(s), died = strangerDies(s), aimed = lookedAfter(g.who);
  g.over = died ? "they-died" : "they-dropped";
  record(s, "risk", died ? "Somebody you shot on the block died." : "Somebody you shot on the block is in the hospital.", [p.id], [p.id], {
    title: "The block", importance: "critical",
    world: { kind: died ? "death" : "injury", zone, sourceEventId: eventId, ...(died ? { fatalities: 1 } : {}), severity: "significant" },
  });
  p.neighborhoodStanding[zone] = clamp(p.neighborhoodStanding[zone] - (aimed ? 16 : 6));
  // Once a day, like the fights: nobody practices on the neighbours.
  if (!aimed) awardSkill(s, p.id, "combat", 100, `street-shooting:${s.day}`);
}

/** It is over, however it ended, and at least one round was fired. */
export function settleGunfight(s: GameState, g: Gunfight, roll: () => number): { grudge: string | null } {
  const p = player(s), zone = zoneOf(s, g.hood), hurt = g.them < FULL;
  if (g.yours.length) seenDoing(s, lookedAfter(g.who) ? "targeted" : hurt ? "shot-somebody" : "shot-at", g.hood);
  else if (g.over === "you-dropped") seenDoing(s, "got-shot", g.hood);
  if (!g.yours.length || g.over === "you-dropped") return { grudge: null };
  // A body has people. Those who are in the streets come with guns: the same lethal conflict a shootout runs on.
  const chance = g.over === "they-died" ? 1 : g.over ? 0.7 : hurt ? 0.4 : 0.1;
  const kin = roll() < chance ? peopleOf(s, g.who, zone) : null;
  if (!kin) return { grudge: null };
  const event = record(s, "risk", "Word got back to somebody’s people about who was shooting.", [kin.id, p.id], [kin.id], { world: { kind: "disturbance", zone, visibility: "private" } });
  addGrievance(s, kin.id, p.id, g.over === "they-died" ? "You killed somebody they grew up with" : "You shot at somebody they grew up with", event.id, g.over === "they-died" ? 90 : 60, g.over !== null && kin.affiliation !== null);
  return { grudge: kin.id };
}
