// Sidewalk cuts: the lights are off at Unc Ray's, so the chair is out on the sidewalk and the player has the
// clippers. Three people sit down. The city shows the head and says how close to the line the player stayed;
// what a cut is worth and what people do about a bad one is decided here.
//
// The lights, the missing barber and every price are Claude's placeholders until the owner changes them.
import { z } from "zod";
import { record } from "../core/EventLog";
import { player, type GameState } from "../core/GameState";
import { worldTime } from "../core/TimeSystem";
import { earn } from "./Economy";
import { informationOf } from "./InformationChannels";
import { movePaid } from "./MovingJob";
import { change, remember } from "./Relationships";
import { awardSkill } from "./Skills";

export const UNC_RAY = "unc-ray";
/** Who sits down, in this order. */
export const CUSTOMERS = ["mr-lewis", "big-riq", "boogie"] as const;
export type CustomerId = (typeof CUSTOMERS)[number];
export type Grade = "crisp" | "good" | "rough" | "pushed";
/** What a head pays, tip included, and nothing for a hairline pushed back. */
export const CUT_PAY: Record<Grade, number> = { crisp: 30, good: 22, rough: 12, pushed: 0 };
/** How many days Boogie keeps a hat on over a bad one. */
export const HAT_DAYS = 7;
const OPEN = 8, CLOSED = 19;

export const cutsSchema = z.object({
  /** cutting: you have the clippers. done: Unc Ray has had his say. */
  status: z.enum(["cutting", "done"]),
  /** 0 to 100 for each head finished so far. */
  scores: z.partialRecord(z.enum(CUSTOMERS), z.number().int().min(0).max(100)),
  /** The last day Boogie wears the hat. */
  hatUntil: z.number().int().optional(),
  eventId: z.string().optional(),
});
export type SidewalkCuts = z.infer<typeof cutsSchema>;

export const cutsOf = (s: GameState) => s.neighbors?.cuts;
export const gradeOf = (score: number): Grade => (score >= 88 ? "crisp" : score >= 68 ? "good" : score >= 40 ? "rough" : "pushed");
export const chairOpen = (s: GameState) => { const h = worldTime(s).minuteOfDay / 60; return h >= OPEN && h < CLOSED; };
const around = (s: GameState, id: string) => s.characters[id]?.status === "active";
/** Who is next in the chair. Somebody who can't come is passed over. */
export const nextCustomer = (s: GameState): CustomerId | null => CUSTOMERS.find((id) => cutsOf(s)?.scores[id] === undefined && around(s, id)) ?? null;
export const wearsHat = (s: GameState) => (cutsOf(s)?.hatUntil ?? -1) >= s.day;

/** Two days after Uncle Jaybo's move, and never in the middle of Ms. Tonya's business. */
export function cutsOffered(s: GameState) {
  const paid = movePaid(s) && s.events.find((e) => e.id === s.streetLife?.move?.eventId);
  const stock = s.neighbors?.stock;
  return !cutsOf(s) && !s.end && !!paid && s.day >= paid.day + 2 && (!stock || stock.status === "done") && around(s, UNC_RAY) && CUSTOMERS.every((id) => around(s, id));
}
export function takeClippers(s: GameState) {
  if (!cutsOffered(s)) return;
  (s.neighbors ??= {}).cuts = { status: "cutting", scores: {} };
  record(s, "social", "The lights are off at the barber shop and Unc Ray’s other barber didn’t show. He put the chair on the sidewalk and handed you the clippers.", [UNC_RAY, s.playerId], undefined, { title: "Sidewalk cuts", importance: "personal" });
}

const THOUGHT: Record<CustomerId, Record<Grade, string>> = {
  "mr-lewis": { crisp: "Gave me my cut like it was 1994.", good: "Steady hands on that one.", rough: "Left me lopsided.", pushed: "Pushed my hairline back on the sidewalk." },
  "big-riq": { crisp: "Lined my beard up right.", good: "Did a decent job on my beard.", rough: "Left my beard crooked.", pushed: "Took half my beard off in front of people." },
  boogie: { crisp: "Got me right before the function.", good: "Hooked me up before the function.", rough: "Had me looking rough at the function.", pushed: "Pushed my hairline back the day of the function." },
};
/** One head finished. Returns how it came out, or null when it wasn't that person's turn. */
export function finishCut(s: GameState, id: CustomerId, score: number): Grade | null {
  const job = cutsOf(s);
  if (job?.status !== "cutting" || nextCustomer(s) !== id) return null;
  job.scores[id] = Math.round(Math.min(100, Math.max(0, score)));
  const grade = gradeOf(job.scores[id]!), pay = CUT_PAY[grade], who = s.characters[id];
  if (pay) earn(s, player(s), pay, "clean", `${who.name}’s cut`);
  const e = record(s, "money", pay ? `You cut ${who.name}’s hair outside Unc Ray’s and got $${pay}.` : `You messed up ${who.name}’s hair outside Unc Ray’s. No pay.`, [id, s.playerId]);
  change(who, s.playerId, { crisp: { trust: 12, respect: 10, affection: 5 }, good: { trust: 7, respect: 5 }, rough: { respect: -3 }, pushed: { trust: -8, respect: -10, grievance: 12 } }[grade]);
  remember(s, id, s.playerId, e.id, THOUGHT[id][grade], { crisp: 12, good: 6, rough: -4, pushed: -14 }[grade]);
  if (id === "boogie" && grade !== "good") tellEverybody(s, grade);
  return grade;
}
/** Boogie talks. Good or bad, the block hears about it. */
function tellEverybody(s: GameState, grade: Grade) {
  const bad = grade !== "crisp";
  if (grade === "pushed") cutsOf(s)!.hatUntil = s.day + HAT_DAYS - 1;
  for (const c of Object.values(s.characters))
    if (c.affiliation === "blocks" && c.id !== "boogie" && c.id !== s.playerId) change(c, s.playerId, bad ? { respect: -2 } : { trust: 3, respect: 3 });
}
/** Chair talk: something going around that you hadn't heard yet, if there is anything. You have now. */
export function chairTalk(s: GameState, from: CustomerId): string | null {
  const news = informationOf(s).rumors.filter((r) => !r.knownByPlayer).at(-1);
  if (!news) return null;
  Object.assign(news, { knownByPlayer: true, heardFromId: from, heardDay: s.day });
  return news.text;
}

export const cutsAverage = (job: SidewalkCuts) => { const all = Object.values(job.scores); return all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0; };
/** Everybody's done and Unc Ray takes his clippers back. */
export function finishCuts(s: GameState) {
  const job = cutsOf(s);
  if (job?.status !== "cutting" || nextCustomer(s)) return;
  const grade = gradeOf(cutsAverage(job)), well = grade === "crisp" || grade === "good";
  const e = record(s, "social", well ? "You kept Unc Ray’s chair going on the sidewalk all day. He says there’s always a chair for you." : "You got Unc Ray through the day. He’s putting the clippers somewhere you can’t reach.", [UNC_RAY, s.playerId], undefined, { title: "Sidewalk cuts", importance: "major" });
  Object.assign(job, { status: "done", eventId: e.id });
  s.progression.jobs++;
  change(s.characters[UNC_RAY], s.playerId, well ? { trust: 20, respect: 12, affection: 8 } : { trust: 8 });
  remember(s, UNC_RAY, s.playerId, e.id, well ? "Held my shop down when the lights were off." : "Showed up when nobody else did. Can’t cut, though.", well ? 18 : 6);
  awardSkill(s, s.playerId, "work", well ? 100 : 50, e.id);
}

/** For the save: a record that couldn't have come from playing. */
export const cutsDamaged = (job: SidewalkCuts, eventIds: ReadonlySet<string>) =>
  (job.status === "done") !== !!job.eventId || (!!job.eventId && !eventIds.has(job.eventId)) || (job.hatUntil !== undefined && job.scores.boogie === undefined);
