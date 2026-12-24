// Ms. Tonya's missing stock: hair bundles keep walking out of the beauty supply, and she asks the player to find
// out who. The player watches the door, follows J-Money home without being seen, and decides what to do about it.
//
// The city shows the street and says how the following went (seen, or not); what that costs, who hears about it
// and who pays is decided here. J-Money as the thief and every price are Claude's placeholders until the owner
// changes them.
import { z } from "zod";
import { record } from "../core/EventLog";
import { player, type GameState } from "../core/GameState";
import { worldTime } from "../core/TimeSystem";
import { earn } from "./Economy";
import { movePaid } from "./MovingJob";
import { change, remember } from "./Relationships";
import { awardSkill } from "./Skills";

export const TONYA = "ms-tonya", THIEF = "j-money";
/** What she pays for a name or for her stock back, less this for every time he saw you and she lost another day. */
export const STOCK_PAY = 80, BLOWN_COST = 15, STOCK_FLOOR = 20;
/** What J-Money pays you to have seen nothing, and what she gives you for your time when you say so. */
export const HUSH = 60, FOR_YOUR_TIME = 20;
/** The shop's hours, in hours of the day. */
export const OPEN = 8, CLOSED = 20;

export const stockSchema = z.object({
  /** asked: she told you about it. found: you saw J-Money with her stock. done: settled with her. */
  status: z.enum(["asked", "found", "done"]),
  /** How many times he caught you following him. */
  blown: z.number().int().nonnegative(),
  /** What you and J-Money agreed. refused: you came at him wrong and he won't give it back. */
  deal: z.enum(["returned", "cut", "refused"]).optional(),
  outcome: z.enum(["told", "returned", "cut", "crossed"]).optional(),
  eventId: z.string().optional(),
});
export type MissingStock = z.infer<typeof stockSchema>;
export type StockOutcome = NonNullable<MissingStock["outcome"]>;
/** Three ways to ask him for it. Only one is a mistake. */
export type Angle = "threat" | "people" | "business";

export const stockOf = (s: GameState) => s.neighbors?.stock;
const about = (s: GameState, id: string) => s.characters[id]?.status === "active";
export const shopOpen = (s: GameState) => { const h = worldTime(s).minuteOfDay / 60; return h >= OPEN && h < CLOSED; };

/** She has work for you: from the day after Uncle Jaybo's move, while she and J-Money are both around. */
export function stockOffered(s: GameState) {
  const paid = movePaid(s) && s.events.find((e) => e.id === s.streetLife?.move?.eventId);
  return !stockOf(s) && !s.end && !!paid && s.day > paid.day && about(s, TONYA) && about(s, THIEF);
}
export const stockPay = (s: GameState) => Math.max(STOCK_FLOOR, STOCK_PAY - BLOWN_COST * (stockOf(s)?.blown ?? 0));

export function takeStockJob(s: GameState) {
  if (!stockOffered(s)) return;
  (s.neighbors ??= {}).stock = { status: "asked", blown: 0 };
  change(s.characters[TONYA], s.playerId, { trust: 5 });
  record(s, "social", "Ms. Tonya: “Hair keeps walking out my store and I can’t afford a guard. Find out who. Don’t start nothing, just find out who.”", [TONYA, s.playerId], undefined, { title: "Ms. Tonya’s missing stock", importance: "personal" });
}
/** J-Money turned round and saw you. */
export function blowTail(s: GameState) {
  const job = stockOf(s);
  if (job?.status === "asked") job.blown++;
}
/** You followed him home and saw what he had. */
export function findStock(s: GameState) {
  const job = stockOf(s);
  if (job?.status !== "asked") return;
  job.status = "found";
  record(s, "social", "You followed J-Money to the house on Dirty Money Dr. He had Ms. Tonya’s bundles stacked in the yard.", [s.playerId], undefined, { title: "It’s J-Money", importance: "personal" });
}

/** Ask for it back. True when he agrees. */
export function askForStock(s: GameState, angle: Angle): boolean {
  const job = stockOf(s);
  if (job?.status !== "found" || job.deal) return false;
  job.deal = angle === "threat" ? "refused" : "returned";
  const agreed = job.deal === "returned";
  const e = record(s, "social", agreed ? "J-Money said Ms. Tonya’s stock will be back by the door before she opens." : "You threatened J-Money over Ms. Tonya’s stock. He isn’t giving it back.", [THIEF, s.playerId]);
  change(s.characters[THIEF], s.playerId, agreed ? { trust: 10, respect: 12 } : { trust: -10, grievance: 15 });
  remember(s, THIEF, s.playerId, e.id, agreed ? "Caught me with the bundles and kept it between us." : "Came to my house talking tough over some hair.", agreed ? 10 : -10);
  return agreed;
}
/** Take his money and say nothing. */
export function takeCut(s: GameState) {
  const job = stockOf(s);
  if (job?.status !== "found" || job.deal === "returned" || job.deal === "cut") return;
  job.deal = "cut";
  earn(s, player(s), HUSH, "illicit", "J-Money’s cut of Ms. Tonya’s stock");
  change(s.characters[THIEF], s.playerId, { trust: 12, respect: 4 });
  const e = record(s, "money", `J-Money gave you $${HUSH} to have seen nothing at Ms. Tonya’s.`, [THIEF, s.playerId]);
  remember(s, THIEF, s.playerId, e.id, "Took a cut and kept quiet.", 8);
}

const ENDINGS: Record<StockOutcome, { title: string; text: (pay: number) => string }> = {
  told: { title: "You told Ms. Tonya", text: (pay) => `You told Ms. Tonya it was J-Money. She paid you $${pay} and took it to Big Riq herself. The Blocc Boys know who talked.` },
  returned: { title: "Everything’s back", text: (pay) => `Ms. Tonya gets her stock back and nobody got put on blast. She paid you $${pay}. She and J-Money both owe you one.` },
  cut: { title: "You saw nothing", text: (pay) => `You told Ms. Tonya you couldn’t tell who it was. She gave you $${pay} for your time anyway.` },
  crossed: { title: "You played both sides", text: (pay) => `You took J-Money’s cut, then told Ms. Tonya it was him. She paid you $${pay}. He won’t forget it.` },
};
/** What you can say to her now, and what it would lead to. */
export function stockAnswers(s: GameState): StockOutcome[] {
  const job = stockOf(s);
  if (job?.status !== "found") return [];
  return job.deal === "returned" ? ["returned"] : job.deal === "cut" ? ["cut", "crossed"] : ["told"];
}
export function settleStock(s: GameState, outcome: StockOutcome) {
  if (!stockAnswers(s).includes(outcome)) return;
  const job = stockOf(s)!, pay = outcome === "cut" ? FOR_YOUR_TIME : stockPay(s), end = ENDINGS[outcome];
  earn(s, player(s), pay, "clean", "Found out who was taking Ms. Tonya’s stock");
  const e = record(s, "money", end.text(pay), [TONYA, s.playerId], undefined, { title: end.title, importance: "major" });
  Object.assign(job, { status: "done", outcome, eventId: e.id });
  s.progression.jobs++;
  const tonya = s.characters[TONYA], thief = s.characters[THIEF];
  change(tonya, s.playerId, outcome === "cut" ? { trust: 3 } : { trust: outcome === "returned" ? 25 : 20, respect: 12, affection: 8 });
  remember(s, TONYA, s.playerId, e.id, outcome === "cut" ? "Tried to help and came up empty." : outcome === "returned" ? "Got my stock back with no mess." : "Told me who was robbing me.", outcome === "cut" ? 3 : 20);
  if (outcome === "told" || outcome === "crossed") {
    const badly = outcome === "crossed";
    change(thief, s.playerId, { trust: badly ? -35 : -20, respect: -10, grievance: badly ? 40 : 25 });
    remember(s, THIEF, s.playerId, e.id, badly ? "Took my money, then told on me." : "Told on me to Ms. Tonya.", badly ? -30 : -18);
    for (const c of Object.values(s.characters)) if (c.affiliation === "blocks" && c.id !== THIEF && c.id !== s.playerId) change(c, s.playerId, { trust: -4 });
  }
  awardSkill(s, s.playerId, outcome === "returned" ? "social" : "work", outcome === "cut" ? 50 : 100, e.id);
}

/** For the save: a record that couldn't have come from playing. */
export const stockDamaged = (job: MissingStock, eventIds: ReadonlySet<string>) =>
  (job.status === "done") !== !!job.outcome || (job.status === "done") !== !!job.eventId ||
  (!!job.eventId && !eventIds.has(job.eventId)) || (job.status === "asked" && !!job.deal);
