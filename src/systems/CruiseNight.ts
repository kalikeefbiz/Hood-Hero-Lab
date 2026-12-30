// Cruise night: Reggie finished his lowrider and wants to stand back and watch it, so the player works the
// switches on Cerveza Boulevard. The city keeps the beat and says how each round went (story/switches.ts);
// what the night pays and what both sides of town think of it is decided here.
//
// Reggie's lowrider, Ramirez's car and every price are Claude's placeholders until the owner changes them.
import { z } from "zod";
import { record } from "../core/EventLog";
import { clamp, player, type GameState } from "../core/GameState";
import { advanceWorldTime, worldTime } from "../core/TimeSystem";
import { CHAINS } from "./Chains";
import { earn } from "./Economy";
import { movePaid } from "./MovingJob";
import { change, remember } from "./Relationships";
import { awardSkill } from "./Skills";
import { TRIO } from "./StreetAccess";

export const REGGIE = "reggie-auto";
/** What Reggie pays, what beating Ramirez adds, and what each slam costs. */
export const CRUISE_PAY = 60, HOP_PRIZE = 40, SLAM_COST = 15;
/** Two rounds for the street, then the hop-off. */
export const ROUNDS = 3;
/** Minutes on the road, each way. */
const DRIVE = 20;
const OPEN = 16 * 60, CLOSED = 2 * 60;

export const cruiseSchema = z.object({
  /** on: you said you'd work the switches. done: Reggie has paid you. */
  status: z.enum(["on", "done"]),
  /** 0 to 100 for each round finished so far. */
  scores: z.array(z.number().int().min(0).max(100)).max(ROUNDS),
  /** Times the car came down hard. */
  slams: z.number().int().min(0),
  /** The best hop against Ramirez, in inches, and whether it beat his. */
  inches: z.number().int().min(0).max(80).optional(),
  won: z.boolean().optional(),
  /** The Station Incident happened in the cruiser, before a custody record existed. */
  inTransitAtIncident: z.literal(true).optional(),
  eventId: z.string().optional(),
});
export type CruiseNight = z.infer<typeof cruiseSchema>;
export interface RoundResult { score: number; slams: number; inches?: number; won?: boolean }

export const cruiseOf = (s: GameState) => s.neighbors?.cruise;
/** The boulevard fills up at 4 PM and empties at 2 AM. */
export const cruiseHours = (s: GameState) => { const m = worldTime(s).minuteOfDay; return m >= OPEN || m < CLOSED; };
const warOn = (s: GameState) => s.politics?.stationIncident.resolved === true;
const around = (s: GameState, id: string) => s.characters[id]?.status === "active";
export const cruiseAverage = (c: CruiseNight) => (c.scores.length ? c.scores.reduce((a, b) => a + b, 0) / c.scores.length : 0);

/** Three days after Uncle Jaybo's move, between other favors, and never once the Station Incident has started the war. */
export function cruiseOffered(s: GameState) {
  const paid = movePaid(s) && s.events.find((e) => e.id === s.streetLife?.move?.eventId), { stock, cuts } = s.neighbors ?? {};
  return !cruiseOf(s) && !s.end && !!paid && s.day >= paid.day + 3 && !warOn(s) && around(s, REGGIE)
    && (!stock || stock.status === "done") && (!cuts || cuts.status === "done");
}
/** The war closes the invitation. Keep an accepted job if the player missed that
 * cutoff in custody, including a release at dawn on the incident day. */
export function cruisePending(s: GameState) {
  const c = cruiseOf(s);
  if (c?.status !== "on") return false;
  if (!warOn(s) || c.inTransitAtIncident) return true;
  const day = s.politics?.stationIncident.resolvedDay;
  return day != null && s.street.custody.some(r => r.character === s.playerId &&
    r.arrestDay < day && r.releaseDay !== null && r.releaseDay >= day);
}
export const cruiseOn = (s: GameState) => cruisePending(s) && !s.end && around(s, REGGIE);

export function takeSwitches(s: GameState) {
  if (!cruiseOffered(s)) return;
  (s.neighbors ??= {}).cruise = { status: "on", scores: [], slams: 0 };
  record(s, "social", "Reggie finished his lowrider. It’s cruise night in Rio Gabriel, and he wants you on the switches.", [REGGIE, s.playerId], undefined, { title: "Cruise night", importance: "personal" });
}
/** The drive over or back. */
export const drive = (s: GameState) => structuredClone(advanceWorldTime(s, DRIVE));

export function finishRound(s: GameState, r: RoundResult) {
  const c = cruiseOf(s);
  if (!c || !cruiseOn(s) || c.scores.length >= ROUNDS) return;
  c.scores.push(Math.round(clamp(r.score, 0, 100)));
  c.slams += Math.max(0, Math.round(r.slams));
  if (c.scores.length === ROUNDS) { c.inches = Math.round(clamp(r.inches ?? 0, 0, 80)); c.won = Boolean(r.won); }
}

export const cruisePay = (c: CruiseNight) => Math.max(0, CRUISE_PAY + (c.won ? HOP_PRIZE : 0) - SLAM_COST * c.slams);
/** Joker, Dizzy and Baby Canon have no problem with you: the chain was paid for or talked out, not taken or left. */
export const coolWithTrio = (s: GameState) => ["buyback", "settlement"].includes(s.incidents[CHAINS]?.resolution ?? "");

/** The last round is over and Reggie counts it out. */
export function finishCruise(s: GameState) {
  const c = cruiseOf(s);
  if (!c || !cruiseOn(s) || c.scores.length < ROUNDS) return;
  const well = cruiseAverage(c) >= 55 && c.slams < 3, pay = cruisePay(c), me = player(s);
  if (pay) earn(s, me, pay, "clean", "Reggie, for the switches");
  const e = record(
    s, "social",
    c.won ? `You hit ${c.inches} inches on Reggie’s switches and beat Ramirez on his own block. Cerveza Boulevard will remember that.`
      : well ? "You worked Reggie’s switches on cruise night, and Cerveza Boulevard made room for you."
      : "You worked Reggie’s switches on cruise night. The car felt every bit of it.",
    [REGGIE, s.playerId], undefined, { title: "Cruise night", importance: "major" },
  );
  Object.assign(c, { status: "done", eventId: e.id });
  s.progression.jobs++;
  change(s.characters[REGGIE], s.playerId, c.slams ? { trust: 6, respect: well ? 6 : -4 } : { trust: 20, respect: 12, affection: 8 });
  remember(s, REGGIE, s.playerId, e.id, c.slams ? "Slammed my car in front of everybody." : "Made my car dance on Cerveza.", c.slams ? -4 : 18);
  awardSkill(s, s.playerId, "work", well ? 100 : 50, e.id);
  // Rio Gabriel saw somebody show up with respect.
  const angels = Object.values(s.characters).filter((x) => x.affiliation === "angels" && x.id !== s.playerId);
  for (const x of angels) change(x, s.playerId, TRIO.includes(x.id) && !coolWithTrio(s) ? { respect: well ? 3 : 0 } : { trust: 3, respect: well ? 6 : 2 });
  me.organizationStanding.angels = clamp(me.organizationStanding.angels + (well ? 6 : 2), -100, 100);
  // And the Blocc Boys heard where you were.
  for (const x of Object.values(s.characters)) if (x.affiliation === "blocks" && x.id !== s.playerId) change(x, s.playerId, { trust: -2 });
}

/** For the save: a record that couldn't have come from playing. */
export const cruiseDamaged = (c: CruiseNight, eventIds: ReadonlySet<string>) =>
  (c.status === "done") !== !!c.eventId || (!!c.eventId && !eventIds.has(c.eventId))
  || (c.status === "done" && c.scores.length !== ROUNDS) || (c.scores.length === ROUNDS) !== (c.won !== undefined);
