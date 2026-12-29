// Season 1, Week 1, Day 2: Flacco's Uncle Jaybo (Jay, or Unc) is moving from the Southside to Downtown and pays the two of
// you to load his truck. Real work done by hand in the city, not a button that spends AP.
//
// The city shows the truck and the carrying and says how each thing was handled; what that does to it,
// and what it does to the pay, is decided here.
import { record } from "../core/EventLog";
import { player, type GameState } from "../core/GameState";
import { CUZZO_PACK, onTheHunt } from "./Chains";
import { earn } from "./Economy";
import { awardSkill } from "./Skills";

/** Each, for a clean job. */
export const MOVING_PAY = 120;
/** Off Flacco's pay and off yours, for every thing that gets broken. */
export const BREAKAGE = 10;
/** Flacco carries this many and then figures he's done his half. */
export const FLACCO_SHARE = 5;

/** soft: nothing hurts it. sturdy: fine to toss into the truck, not onto the street. fragile: has to be set down. */
export type Toughness = "soft" | "sturdy" | "fragile";
export const MOVING_ITEMS = [
  { id: "kitchen", name: "Kitchen box", tough: "sturdy" },
  { id: "clothes", name: "Bag of clothes", tough: "soft" },
  { id: "dishes", name: "Granny’s dishes", tough: "fragile" },
  { id: "books", name: "Box of books", tough: "sturdy" },
  { id: "tv", name: "The TV", tough: "fragile" },
  { id: "bedding", name: "Bag of bedding", tough: "soft" },
  { id: "tools", name: "Toolbox", tough: "sturdy" },
  { id: "records", name: "Record collection", tough: "fragile" },
  { id: "coats", name: "Bag of coats", tough: "soft" },
  { id: "shoes", name: "Box of shoes", tough: "sturdy" },
  { id: "lamp", name: "The good lamp", tough: "fragile" },
  { id: "grill", name: "Cookout stuff", tough: "sturdy" },
] as const satisfies readonly { id: string; name: string; tough: Toughness }[];
export type MovingItemId = (typeof MOVING_ITEMS)[number]["id"];
export const movingItem = (id: string) => MOVING_ITEMS.find((i) => i.id === id);

/** How something was let go of: set down in the truck, tossed into it, or dropped or thrown on the ground. */
export type Handling = "placed" | "tossed" | "ground";
export type Mover = "player" | "flacco";

const move = (s: GameState) => s.streetLife?.move;
/** Flacco's uncle has paid you and gone: the job is behind you. */
export const movePaid = (s: GameState) => move(s)?.status === "paid";
export const moveUnderway = (s: GameState) => move(s)?.status === "loading";
export const loadedCount = (s: GameState) => Object.values(move(s)?.items ?? {}).filter((i) => i.loadedBy).length;
export const brokenCount = (s: GameState) => Object.values(move(s)?.items ?? {}).filter((i) => i.broken).length;
export const truckLoaded = (s: GameState) => moveUnderway(s) && loadedCount(s) === MOVING_ITEMS.length;
/** What each of you has coming as things stand. */
export const movingPay = (s: GameState) => Math.max(0, MOVING_PAY - BREAKAGE * brokenCount(s));

export function startMove(s: GameState) {
  if (!s.streetLife || s.streetLife.legacy || s.streetLife.move) return;
  s.streetLife.move = { status: "loading", items: {} };
}

export const breaks = (tough: Toughness, how: Handling) =>
  how === "placed" ? false : tough === "fragile" || (tough === "sturdy" && how === "ground");

/** Returns whether this is what broke it, or null when there is nothing to handle. */
export function handleItem(s: GameState, id: string, by: Mover, how: Handling): boolean | null {
  const m = move(s), def = movingItem(id);
  if (!m || !def || !moveUnderway(s) || m.items[id]?.loadedBy) return null;
  const was = m.items[id]?.broken ?? false;
  const broken = was || breaks(def.tough, how);
  if (how !== "ground" || broken) m.items[id] = { broken, ...(how === "ground" ? {} : { loadedBy: by }) };
  return broken && !was;
}

export function movingPayError(s: GameState) {
  if (!moveUnderway(s)) return "There’s no job here right now.";
  if (player(s).status !== "active" || s.end) return "You can’t do that right now.";
  const left = MOVING_ITEMS.length - loadedCount(s);
  return left ? `${left} more to load.` : null;
}

/** What he says when he pays you. */
export function uncVerdict(broken: number) {
  if (!broken) return "“Not a scratch. Granny’s dishes and everything. You two got a job any time I move, and I ain’t never moving again.”";
  if (broken <= 2) return "“You got it done. I’m taking out for what you broke, from the both of you. That’s fair.”";
  if (broken <= 5) return "“I should’ve hired movers. That’s coming out of your pay, and Flacco’s too.”";
  return "“Half my house is in pieces. Be glad you’re getting anything. And don’t tell nobody I know you.”";
}

export function finishMove(s: GameState) {
  if (movingPayError(s)) return;
  const life = s.streetLife!, m = life.move!, broken = brokenCount(s), pay = movingPay(s);
  if (pay) {
    earn(s, player(s), pay, "clean", "Helped Uncle Jaybo move");
    earn(s, s.characters.flacco, pay, "clean", "Helped Uncle Jaybo move");
  }
  const e = record(
    s,
    "money",
    `Uncle Jaybo: ${uncVerdict(broken)} ${pay ? `You and Flacco got $${pay} each` : "You and Flacco got nothing"}${broken ? `, after $${MOVING_PAY - pay} each for ${broken === 1 ? "one broken thing" : `${broken} broken things`}` : ""}.`,
    ["flacco", s.playerId],
    undefined,
    { title: broken ? "Unc’s truck is loaded" : "Not a scratch", importance: "major" },
  );
  m.status = "paid";
  m.eventId = e.id;
  s.progression.jobs++;
  awardSkill(s, s.playerId, "work", 100, e.id);
  life.exchanges.push({ id: e.id, quantity: 0, paid: 0, received: pay, provenance: "clean" });
  // It counts as the honest work Cuzzo wants to see before he teaches you anything.
  life.workEvent ??= e.id;
  if (life.lesson !== "waiting") return;
  record(
    s,
    "social",
    `Cuzzo: “Heard you broke a sweat for Flacco’s Uncle Jaybo. Good. Come see me about a pack, then we’ll work the Lot${onTheHunt(s) ? " and get my chain back" : ""}.”`,
    ["mega", s.playerId],
    undefined,
    { title: "Meet Cuzzo at the Lot", importance: "personal", presentationKey: CUZZO_PACK },
  );
}
