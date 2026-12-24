import { z } from "zod";
import { CYCLE_MS } from "../content/worldClock";
import { MERCHANDISE, merchandiseIds, type MerchandiseId } from "../content/street";
import {
  PROCESS_STATIONS,
  processStations,
  RECIPES,
  TIER_NAMES,
  TIER_RANKS,
  WORKSHOP_BALANCE as B,
  type ProcessStation,
} from "../content/workshop";
import { cash, clamp, player, type GameState, type ZoneId } from "../core/GameState";
import { record } from "../core/EventLog";
import { addExposure } from "./CriminalExposure";
import { combatEngaged } from "./CombatState";
import { hospitalStay, streetConversation } from "./Danger";
import { expense } from "./Economy";
import { foregroundEncounter } from "./EncounterLifecycle";
import { gain, gainError, inventoryOf, receivePhysical } from "./Inventory";
import { ITEM_DEFINITIONS } from "../content/inventory";
import { awardSkill, skillRank } from "./Skills";
import { lessonError } from "./StreetAccess";
import { suppliers, unitPrice } from "./StreetEconomy";

/**
 * The player's rented workshop. A crate of raw goods is one batch that physically moves: it lands on
 * the delivery mat, is carried to each station it needs, is worked by hand there, is carried to the
 * packing bench and ends up as packed units on the shelf. Nothing here costs AP or skips time: the
 * limits are the player's own hands, cash, what they can carry and what the street will buy.
 *
 * The host reports how well a step was done as a score from 0 to 1; everything else is decided here.
 */
export const WORKSHOP_ZONE: ZoneId = "reservoir";
const count = z.number().int().nonnegative();
const score = z.number().min(0).max(1);
const product = z.enum(merchandiseIds as [MerchandiseId, ...MerchandiseId[]]);
const station = z.enum(processStations as [ProcessStation, ...ProcessStation[]]);

const batchSchema = z.object({
  id: z.string().min(1),
  product,
  units: count.min(1),
  cost: count,
  /** How each finished step went, in order. */
  scores: z.array(score),
  place: z.union([z.enum(["mat", "hands", "bench"]), station]),
  /** Active-play time the crate arrives, or the oven is done. */
  readyAt: z.number().nonnegative().optional(),
});
export const workshopSchema = z.object({
  rent: z.object({ dueDay: count, overdueSince: count.nullable() }),
  /** Tier owned of each station, from 1. */
  stations: z.partialRecord(station, count.min(1).max(3)),
  batches: z.array(batchSchema).max(B.maxBatches),
  shelf: z.array(z.object({ id: z.string().min(1), product, units: count.min(1), quality: count.max(100), cost: count })),
});
export type Workshop = z.infer<typeof workshopSchema>;
export type WorkshopBatch = z.infer<typeof batchSchema>;
export type BatchPlace = WorkshopBatch["place"];

/** Active play so far, in milliseconds. Ending the day early carries it to the next dawn. */
export const workshopNow = (s: Pick<GameState, "day" | "cycleElapsedMs">) => s.day * CYCLE_MS + s.cycleElapsedMs;
export const productionRank = (s: GameState) => skillRank(player(s), "production");
/** The station a batch goes to next, or the bench once it only needs packing. */
export const nextStop = (b: WorkshopBatch): ProcessStation | "bench" => RECIPES[b.product].steps[b.scores.length] ?? "bench";
export const batchName = (b: WorkshopBatch) => {
  const r = RECIPES[b.product];
  return b.scores.length ? (nextStop(b) === "bench" ? r.tray : `Half-done ${MERCHANDISE[b.product].name}`) : r.raw;
};
/** How long hand work takes against a beginner on used equipment (1), from rank and equipment. */
export function workPace(s: GameState, at: ProcessStation | "bench") {
  const tier = at === "bench" ? 1 : (s.workshop?.stations[at] ?? 1);
  return 1 / (1 + 0.2 * (productionRank(s) - 1) + 0.15 * (tier - 1));
}
export const batchUnits = (s: GameState) => B.batchUnits[productionRank(s) - 1];

type Result = { state: GameState; error: string | null };
const refuse = (state: GameState, error: string): Result => ({ state, error });
const working = (s: GameState) => (s.end || player(s).status !== "active" ? "You can’t do that right now." : s.workshop ? null : "Rent the workshop first.");

// ------------------------------------------------------------ rent and equipment
/** Something is happening to the player right now. A talk waiting across town is not. */
function tiedUp(s: GameState): string | null {
  if (s.end || player(s).status !== "active" || hospitalStay(s)) return "You can’t do that right now.";
  if (combatEngaged(s, s.playerId)) return "Not in the middle of this.";
  if ((s.activeSession && s.activeSession.status !== "ended") || (s.activeRobbery && s.activeRobbery.status !== "ended")) return "Finish what you’re doing first.";
  return streetConversation(s) || foregroundEncounter(s) ? "Finish this conversation first." : null;
}
export function rentWorkshopError(s: GameState): string | null {
  if (s.workshop) return "It’s already yours.";
  return lessonError(s) ?? tiedUp(s) ?? (cash(player(s)) < B.rent ? `You need $${B.rent}.` : null);
}
export function rentWorkshop(state: GameState): Result {
  const error = rentWorkshopError(state);
  if (error) return refuse(state, error);
  const s = structuredClone(state);
  expense(s, player(s), B.rent, "Workshop rent");
  s.workshop = {
    rent: { dueDay: s.day + B.rentPeriodDays, overdueSince: null },
    stations: { table: 1 },
    batches: [],
    shelf: [],
  };
  record(s, "money", `Rented the workshop behind the Westside warehouse for $${B.rent} a week. Next rent is due day ${s.workshop.rent.dueDay}.`, [s.playerId], [s.playerId], { importance: "personal", title: "Your workshop" });
  return { state: s, error: null };
}
/** Called from advanceDay, the game's one daily settlement. */
export function advanceWorkshop(s: GameState) {
  const w = s.workshop;
  if (!w || s.day < w.rent.dueDay) return;
  if (expense(s, player(s), B.rent, "Workshop rent")) {
    w.rent = { dueDay: w.rent.dueDay + B.rentPeriodDays, overdueSince: null };
    record(s, "money", `Paid $${B.rent} rent on the workshop.`, [s.playerId]);
  } else if (w.rent.overdueSince === null) {
    w.rent.overdueSince = s.day;
    record(s, "risk", `The workshop’s $${B.rent} rent is overdue. Have it within ${B.rentGraceDays} days or you lose the place and everything in it.`, [s.playerId], [s.playerId], { importance: "personal", title: "Rent is late" });
  } else if (s.day - w.rent.overdueSince >= B.rentGraceDays) {
    delete s.workshop;
    record(s, "risk", "The landlord changed the locks on the workshop. The equipment and everything inside is gone.", [s.playerId], [s.playerId], { importance: "major", title: "Locked out" });
  }
}

/** The next model of a station the player could buy, or null when they own the best one. */
export function stationOffer(s: GameState, id: ProcessStation) {
  const owned = s.workshop?.stations[id] ?? 0;
  if (owned >= 3) return null;
  return {
    tier: owned + 1,
    label: TIER_NAMES[owned],
    price: PROCESS_STATIONS[id].prices[owned],
    rank: Math.max(PROCESS_STATIONS[id].rank, TIER_RANKS[owned]),
  };
}
export function buyStationError(s: GameState, id: ProcessStation): string | null {
  const error = working(s);
  if (error) return error;
  const offer = stationOffer(s, id);
  if (!offer) return "You already have the best one.";
  if (productionRank(s) < offer.rank) return "You need more practice in the shop before you can run that.";
  if (s.workshop!.batches.some((b) => b.place === id)) return "Clear it off first.";
  return cash(player(s)) < offer.price ? `You need $${offer.price}.` : null;
}
export function buyStation(state: GameState, id: ProcessStation): Result {
  const error = buyStationError(state, id);
  if (error) return refuse(state, error);
  const s = structuredClone(state), offer = stationOffer(s, id)!;
  const name = PROCESS_STATIONS[id].name;
  expense(s, player(s), offer.price, `Workshop equipment · ${name}`);
  s.workshop!.stations[id] = offer.tier;
  record(s, "money", `Bought a ${offer.label.toLowerCase()} ${name.toLowerCase()} for the workshop. $${offer.price}.`, [s.playerId]);
  return { state: s, error: null };
}

// ------------------------------------------------------------ raw goods
/** The connect who brings goods that need one: a plug the player knows who trusts them. */
export const rawPlug = (s: GameState) =>
  suppliers(s)
    .filter((c) => player(s).connections.includes(c.id) && (c.relationships[s.playerId]?.trust ?? 0) >= 30)
    .sort((a, b) => b.relationships[s.playerId].trust - a.relationships[s.playerId].trust)[0];
export const crateQuote = (s: GameState, id: MerchandiseId) => {
  const units = batchUnits(s);
  return { units, cost: units * RECIPES[id].unitCost };
};
/** Stations a product still needs before it can be made here. */
export const missingStations = (s: GameState, id: MerchandiseId) => RECIPES[id].steps.filter((x) => !s.workshop?.stations[x]);
export function orderError(s: GameState, id: MerchandiseId): string | null {
  const error = working(s);
  if (error) return error;
  const r = RECIPES[id];
  if (productionRank(s) < r.rank) return "You need more practice in the shop before you take this on.";
  const missing = missingStations(s, id);
  if (missing.length) return `You need ${missing.map((x) => `${/^[aeiou]/i.test(PROCESS_STATIONS[x].name) ? "an" : "a"} ${PROCESS_STATIONS[x].name.toLowerCase()}`).join(" and ")} first.`;
  if (r.plug && !rawPlug(s)) return "You need a plug who trusts you to bring this.";
  if (s.workshop!.batches.length >= B.maxBatches) return "The shop is full. Finish what’s in here first.";
  const { cost } = crateQuote(s, id);
  return cash(player(s)) < cost ? `You need $${cost}.` : null;
}
export function orderCrate(state: GameState, id: MerchandiseId): Result {
  const error = orderError(state, id);
  if (error) return refuse(state, error);
  const s = structuredClone(state), { units, cost } = crateQuote(s, id), r = RECIPES[id];
  expense(s, player(s), cost, `Workshop supplies · ${r.raw}`);
  s.workshop!.batches.push({ id: `batch-${s.nextId++}`, product: id, units, cost, scores: [], place: "mat", readyAt: workshopNow(s) + B.deliveryMs });
  record(s, "money", `Ordered a crate of ${r.raw.toLowerCase()} for $${cost}, enough for ${units}.`, [s.playerId]);
  return { state: s, error: null };
}

// ------------------------------------------------------------ carrying and working
export const inHands = (s: GameState) => s.workshop?.batches.find((b) => b.place === "hands") ?? null;
export const batchAt = (s: GameState, place: BatchPlace) => s.workshop?.batches.find((b) => b.place === place) ?? null;
export const arrived = (s: GameState, b: WorkshopBatch) => b.readyAt === undefined || workshopNow(s) >= b.readyAt;

/** How a bake is going: 0..1 cooked, whether it's done, and what taking it out now would score. */
export function bakeState(s: GameState, b: WorkshopBatch) {
  const late = workshopNow(s) - (b.readyAt ?? 0);
  return {
    cooked: clamp(1 + late / B.bakeMs, 0, 1),
    done: late >= 0,
    score: 1 - clamp((late - B.bakeWindowMs) / B.bakeSpoilMs, 0, 1),
  };
}
export function pickUpError(s: GameState, id: string): string | null {
  const error = working(s);
  if (error) return error;
  const b = s.workshop!.batches.find((x) => x.id === id);
  if (!b) return "It isn’t here.";
  if (inHands(s)) return "Your hands are full.";
  if (!arrived(s, b)) return b.place === "oven" ? "It isn’t done yet." : "It’s on the way.";
  return null;
}
export function pickUp(state: GameState, id: string): Result {
  const error = pickUpError(state, id);
  if (error) return refuse(state, error);
  const s = structuredClone(state), b = s.workshop!.batches.find((x) => x.id === id)!;
  if (b.place === "oven" && b.readyAt !== undefined) b.scores.push(bakeState(s, b).score);
  delete b.readyAt;
  b.place = "hands";
  return { state: s, error: null };
}
export function putDownError(s: GameState, place: Exclude<BatchPlace, "hands">): string | null {
  const error = working(s);
  if (error) return error;
  const b = inHands(s);
  if (!b) return "Your hands are empty.";
  if (place === "mat") return null;
  const next = nextStop(b);
  if (next !== place) return next === "bench" ? "This is ready to pack." : `This goes to the ${PROCESS_STATIONS[next].name.toLowerCase()}.`;
  if (place !== "bench" && !s.workshop!.stations[place]) return "You don’t have that yet.";
  return batchAt(s, place) ? "Something’s already on it." : null;
}
export function putDown(state: GameState, place: Exclude<BatchPlace, "hands">): Result {
  const error = putDownError(state, place);
  if (error) return refuse(state, error);
  const s = structuredClone(state), b = inHands(s)!;
  b.place = place;
  if (place === "oven") b.readyAt = workshopNow(s) + B.bakeMs * workPace(s, "oven");
  return { state: s, error: null };
}
/** Hand work at a station (the oven works by itself). `how` is how well the player did it, 0 to 1. */
export function workBatch(state: GameState, at: ProcessStation, how: number): Result {
  const error = working(state);
  if (error) return refuse(state, error);
  const b = batchAt(state, at);
  if (!b || at === "oven" || nextStop(b) !== at || !Number.isFinite(how)) return refuse(state, "There’s nothing to work on here.");
  const s = structuredClone(state);
  batchAt(s, at)!.scores.push(clamp(how, 0, 1));
  return { state: s, error: null };
}

// ------------------------------------------------------------ packing and the shelf
export function batchQuality(s: GameState, b: WorkshopBatch) {
  const Q = B.quality, steps = RECIPES[b.product].steps;
  const hands = b.scores.reduce((n, x) => n + x, 0) / Math.max(1, b.scores.length);
  const tier = steps.reduce((n, x) => n + (s.workshop?.stations[x] ?? 1), 0) / steps.length;
  return Math.round(clamp(Q.base + Q.hands * hands + Q.rank * (productionRank(s) - 1) + Q.tier * (tier - 1)));
}
export const qualityWord = (q: number) => (q >= 88 ? "Top shelf" : q >= 72 ? "Good" : q >= 58 ? "Decent" : "Rough");
export const shelfUnits = (s: GameState) => s.workshop?.shelf.reduce((n, x) => n + x.units, 0) ?? 0;

export function packError(s: GameState): string | null {
  const error = working(s);
  if (error) return error;
  const b = batchAt(s, "bench");
  if (!b) return "There’s nothing to pack.";
  return shelfUnits(s) + b.units > B.maxShelfUnits ? "The shelf is full. Move some first." : null;
}
/** Packs what's on the bench. `spilled` units were ruined by bad seals. */
export function packBatch(state: GameState, spilled: number): Result {
  const error = packError(state);
  if (error) return refuse(state, error);
  const s = structuredClone(state), w = s.workshop!, b = batchAt(s, "bench")!;
  const lost = Math.min(Math.floor(b.units * B.maxSpill), Math.max(0, Math.floor(Number.isFinite(spilled) ? spilled : 0)));
  const units = b.units - lost, quality = batchQuality(s, b), name = MERCHANDISE[b.product].name;
  w.batches = w.batches.filter((x) => x !== b);
  w.shelf.push({ id: b.id, product: b.product, units, quality, cost: b.cost });
  record(s, "money", `Packed ${units} ${name}. ${qualityWord(quality)} quality.${lost ? ` ${lost} got ruined in the packing.` : ""}`, [s.playerId], [s.playerId]);
  addExposure(s, s.playerId, WORKSHOP_ZONE, B.packingHeat[b.product]);
  awardSkill(s, s.playerId, "production", B.xp.batch + Math.round((B.xp.quality * quality) / 100) * RECIPES[b.product].steps.length, b.id);
  return { state: s, error: null };
}

/** How many of a pack fit in the player's pockets right now. */
export function takeLimit(s: GameState, packId: string) {
  const p = s.workshop?.shelf.find((x) => x.id === packId);
  if (!p) return 0;
  for (let n = p.units; n > 0; n--) if (!gainError(s, s.playerId, gain(p.product, n, "workshop", "pending-lot"))) return n;
  return 0;
}
/** Takes packed goods off the shelf. They become a normal street lot the player owns outright. */
export function takeFromShelf(state: GameState, packId: string, units: number): Result {
  const error = working(state);
  if (error) return refuse(state, error);
  const held = state.workshop!.shelf.find((x) => x.id === packId);
  if (!held || !Number.isSafeInteger(units) || units < 1 || units > held.units) return refuse(state, "Pick how many.");
  if (units > takeLimit(state, packId)) return refuse(state, "You can’t carry that much.");
  const s = structuredClone(state), w = s.workshop!, p = w.shelf.find((x) => x.id === packId)!;
  const cost = Math.round((p.cost * units) / p.units), id = `lot-${s.nextId++}`;
  const lot = { category: p.product, quality: p.quality };
  s.street.lots.push({
    id, ...lot,
    owner: s.playerId,
    supplier: s.playerId,
    zone: WORKSHOP_ZONE,
    received: units,
    remaining: units,
    lost: 0,
    cost,
    expectedGross: units * unitPrice(s, WORKSHOP_ZONE, lot),
    collected: 0,
    owed: 0,
    paid: cost,
    losses: 0,
    crewPaid: 0,
    // Nobody is waiting on this money, so anything fronted sells first.
    dueDay: s.day + 365,
    acquiredDay: s.day,
    arrangement: "cash",
    status: "held",
  });
  receivePhysical(s, s.playerId, gain(p.product, units, "workshop", id));
  p.units -= units;
  p.cost -= cost;
  if (!p.units) w.shelf = w.shelf.filter((x) => x !== p);
  return { state: s, error: null };
}
/** Room left in the player's pockets, in units of a product. */
export const pocketRoom = (s: GameState, id: MerchandiseId) => {
  let n = 0;
  while (n < 99 && !gainError(s, s.playerId, gain(id, n + 1, "workshop", "pending-lot"))) n++;
  return n;
};
export const carriedOf = (s: GameState, id: MerchandiseId) =>
  inventoryOf(s).slots.filter((x) => ITEM_DEFINITIONS[x.itemId].kind === "merchandise" && x.itemId === id).reduce((n, x) => n + x.quantity, 0);

export function validateWorkshop(s: GameState) {
  const w = s.workshop;
  if (!w) return;
  const ids = [...w.batches, ...w.shelf].map((x) => x.id), places = w.batches.map((b) => b.place).filter((p) => p !== "mat");
  if (
    new Set(ids).size !== ids.length ||
    new Set(places).size !== places.length ||
    w.batches.some((b) => b.scores.length > RECIPES[b.product].steps.length || (b.place in PROCESS_STATIONS && !w.stations[b.place as ProcessStation])) ||
    w.shelf.reduce((n, x) => n + x.units, 0) > B.maxShelfUnits
  )
    throw new Error("Save contains an invalid workshop.");
}
