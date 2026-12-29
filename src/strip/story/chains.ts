// The Chains as the walkable city shows it: what the player should do next, and how it ended.
// Pure reads of the engine's campaign state. Nothing here decides an outcome, names a price or
// writes dialogue: The Chains is settled in src/systems/Incidents.ts and spoken from
// src/content/encounters.ts. This only turns that state into an objective and a closing card.
import { cash, type GameState } from "../../core/GameState";
import { incidentDueDay, incidentPromise } from "../../systems/Commitments";
import { CHAINS, CUZZO_PACK, EAST_SIDE_WORD, FLACCO_LINK, carryingChain, flaccoIsHere, knowsTrioSpot, money, onTheHunt } from "../../systems/Chains";
import { BREAKAGE, MOVING_ITEMS, MOVING_PAY, brokenCount, loadedCount, movePaid, moveUnderway, movingPay, truckLoaded } from "../../systems/MovingJob";
import { QUANNY_INTRO_DAY } from "../../systems/QuannyState";
import { COURT, LOT, storyPlace, TOWERS, TRIO_SPOT } from "../../systems/StoryPlaces";
import { flaccoWork } from "../../systems/StreetLife";
import { cruiseOf, cruiseOffered } from "../../systems/CruiseNight";
import { wallOf, wallOffered } from "../../systems/MemorialWall";
import { cutsOffered } from "../../systems/SidewalkCuts";
import { stockOffered } from "../../systems/MissingStock";

const chains = (s: GameState) => s.incidents[CHAINS];

/** Mega's reaction to how it ended, waiting for the player to come and hear it. */
const reactionWaiting = (s: GameState) =>
  s.encounters.some((e) => e.definitionId === "chains-reaction" && (e.status === "active" || e.status === "pending"));

/** The opening still has something for the player: it is unsettled, or Mega hasn't had his say. */
export function chainsOpen(s: GameState): boolean {
  const i = chains(s);
  return !!i && !s.end && (i.status === "active" || reactionWaiting(s));
}

export interface Objective {
  /** Changes when the player should notice a new objective, not on every price or cash change. */
  key: string;
  title: string;
  detail: string;
  /** Who to find (followed live), and the place they are at. Left out when there's nowhere to be led. */
  characterId?: string;
  anchorId?: string;
  /** Nothing in the story is waiting on today: offer the night. */
  rest?: boolean;
}

const LABEL: Record<string, string> = {
  [TOWERS]: "Southside Towers, No Love Lane",
  [COURT]: "The Court, Back Street Blvd",
  [LOT]: "The Lot, Back Street Blvd",
};
const at = (s: GameState, characterId: string) => ({ characterId, anchorId: storyPlace(s, characterId) ?? TOWERS });
const placeOf = (s: GameState, id: string) => LABEL[storyPlace(s, id) ?? TOWERS];
const JOKER = { characterId: "joker", anchorId: TRIO_SPOT };
const FOOD_MART = { anchorId: "south.food-mart" };

/** Flacco's uncle's truck. Where to go from here is the job's own to show (story/moving.ts), step by step. */
function loadingTheTruck(s: GameState): Objective {
  const broken = brokenCount(s);
  if (truckLoaded(s))
    return { key: "move:pay", title: "Get your money from Unc", detail: `$${movingPay(s)} each${broken ? `, after $${MOVING_PAY - movingPay(s)} for what broke` : ". Nothing broke"}.` };
  return {
    key: "move",
    title: `Load Unc’s truck: ${loadedCount(s)} of ${MOVING_ITEMS.length}`,
    detail: broken ? `${broken} broken. You’re both down to $${movingPay(s)}.` : `$${MOVING_PAY} each. Every break costs you both $${BREAKAGE}.`,
  };
}

/** Honest work, then the lesson at the Lot: what Flacco's work leads to, whatever you told Mega. */
function learningTheLot(s: GameState): Objective | null {
  const life = s.streetLife;
  if (!life || life.legacy || !movePaid(s) || life.lesson !== "waiting") return null;
  if (!life.workEvent)
    return { key: "work", title: "Get some honest work", detail: "Cuzzo won’t teach you the Lot till you have some. The Food Mart is hiring.", ...FOOD_MART };
  const stocked = s.street.lots.some((l) => l.id === life.starterLot && l.remaining > 0);
  return stocked
    ? { key: "lesson", title: "Work the Lot with Cuzzo", detail: "You have a pack to sell. Start trapping at the Lot.", anchorId: LOT }
    : { key: "restock", title: "See Cuzzo about a pack", detail: placeOf(s, "mega"), ...at(s, "mega") };
}

export function openingObjective(s: GameState): Objective | null {
  const i = chains(s);
  if (!i || s.end) return null;
  if (carryingChain(s))
    return { key: "deliver", title: "Take Cuzzo his chain", detail: placeOf(s, "mega"), ...at(s, "mega") };
  if (i.status !== "active" && reactionWaiting(s))
    return {
      key: "outcome",
      title: i.resolution === "sold" ? "The chain is gone" : i.resolution === "refused" ? "Hear Cuzzo out" : "The chain is home",
      detail: `Go see Cuzzo. ${placeOf(s, "mega")}.`,
      ...at(s, "mega"),
    };
  if (i.status === "active" && !i.informed)
    return { key: "find", title: "Find Cuzzo", detail: placeOf(s, "mega"), ...at(s, "mega") };

  const left = incidentDueDay(i) - s.day;
  const time = left <= 1 ? "Last day." : `${left} days left.`;
  if (i.status === "active" && !onTheHunt(s))
    return {
      key: "undecided",
      title: "Cuzzo is waiting on an answer",
      detail: `You haven’t told him if you’ll help. ${time}`,
      ...at(s, "mega"),
    };

  // Flacco said tomorrow, so the rest of today is the player's.
  if (s.streetLife && !s.streetLife.move && !flaccoIsHere(s) && s.events.some((e) => e.presentationKey === FLACCO_LINK)) {
    if (onTheHunt(s) && !knowsTrioSpot(s))
      return { key: "ask", title: "Ask around the Southside", detail: "Find out where the three hang. The Court, the Lot and Hard Times Rd are good places to start.", rest: true };
    const work = s.streetLife.workEvent ? null : FOOD_MART;
    return {
      key: `free:${work ? "work" : "done"}`,
      title: "The day is yours",
      detail: `${onTheHunt(s) ? "They hang at the courtyard apartments in Rio Gabriel. " : ""}Flacco links with you tomorrow.${work ? " The Food Mart is hiring." : ""}`,
      ...work,
      rest: true,
    };
  }
  // On the last day the chain comes first; the truck will wait.
  if (moveUnderway(s) && !(onTheHunt(s) && left <= 1)) return loadingTheTruck(s);
  if (flaccoWork(s))
    return { key: "flacco", title: "Link with Flacco", detail: placeOf(s, "flacco"), ...at(s, "flacco") };

  if (!onTheHunt(s)) return learningTheLot(s);
  const have = cash(s.characters[s.playerId]);
  const short = i.demand - have;
  const price = `They want ${money(i.demand)}. You have ${money(have)}.`;
  if (short <= 0)
    return { key: "settle", title: "Buy the chain back from Joker", detail: `Courtyard apartments, Rio Gabriel. ${price} ${time}`, ...JOKER };
  const lesson = left > 1 ? learningTheLot(s) : null;
  if (lesson) return lesson;
  if (!i.negotiated)
    return { key: "meet", title: "Go see Joker", detail: `Courtyard apartments, Rio Gabriel. ${price} Talk him down. ${time}`, ...JOKER };
  // Their price is final and the player is short: earn it at the Lot or on a shift.
  const stocked = s.street.lots.some((l) => l.owner === s.playerId && l.remaining > 0);
  return {
    key: "earn",
    title: `Come up with ${money(short)} more`,
    detail: `${s.ap <= 0 ? "You’re done for today." : stocked ? "Sell what you have at the Lot, or work a shift." : "Work a shift, or get a pack from Cuzzo."} ${time}`,
    anchorId: LOT,
  };
}

/** The robbery message Mega sent, as the engine recorded it (without the speaker label and quotes). */
export function openingMessage(s: GameState): string | null {
  const e = s.events.find((x) => x.incidentId === CHAINS && x.actors[0] === "mega" && x.observedBy.includes(s.playerId));
  if (!e) return null;
  return spoken(e.text);
}
const spoken = (text: string) => {
  const open = text.indexOf("“"), close = text.lastIndexOf("”");
  return open >= 0 && close > open ? text.slice(open + 1, close) : text;
};

/** What reaches the player's phone or ear on its own: texts from Flacco (unless `from` says otherwise), and where the three are from. */
export interface StoryWord { id: string; kind: "text" | "notice"; text: string; from?: "mega" }
export function storyWord(s: GameState): StoryWord[] {
  const offer: StoryWord[] = stockOffered(s) ? [{ id: "stock-offer", kind: "text", text: "Unc said Ms. Tonya at the beauty supply on Blocc Boy need somebody she can trust. It pay. I told her you." }] : [];
  if (cutsOffered(s)) offer.push({ id: "cuts-offer", kind: "text", text: "Unc Ray lights got cut off and his other barber ain’t show. He got the chair out on the sidewalk. Go help him, he pay." });
  if (cruiseOffered(s)) offer.push({ id: "cruise-offer", kind: "text", text: "Reggie at No Refund Auto finally finished that lowrider. It’s cruise night out in Rio Gabriel and he need somebody on the switches. I told him you got rhythm. Don’t make me a liar." });
  if (wallOffered(s)) offer.push({ id: "wall-offer", kind: "text", text: "Somebody wrote on that memorial up in the Nawf. Imani need it fixed quick and can’t nobody from up there be seen touching it. I said I know somebody with steady hands. Be careful, bro." });
  const painted = wallOf(s)?.eventId, wall = painted && s.events.find((e) => e.id === painted);
  if (wall && s.day > wall.day && s.day <= wall.day + 2) offer.push({ id: "wall-after", kind: "text", text: wallOf(s)!.name ? "Bro. You put WHO name on that wall? Half the Nawf love you and the other half looking for you." : "Went past that wall today. They got him looking brand new. That was you?" });
  const cruised = cruiseOf(s)?.eventId, night = cruised && s.events.find((e) => e.id === cruised);
  if (night && s.day > night.day && s.day <= night.day + 2) offer.push({ id: "cruise-after", kind: "text", text: "Quanny asking what you was doing in Rio Gabriel. I told him hitting switches. He ain’t laugh." });
  return offer.concat(s.events.flatMap((e): StoryWord[] =>
    e.presentationKey === FLACCO_LINK ? [{ id: e.id, kind: "text" as const, text: spoken(e.text) }]
      : e.presentationKey === CUZZO_PACK ? [{ id: e.id, kind: "text" as const, text: spoken(e.text), from: "mega" as const }]
      : e.presentationKey === EAST_SIDE_WORD ? [{ id: e.id, kind: "notice" as const, text: e.text }]
      : []));
}

export interface ChainsEnding {
  tone: "kept" | "home" | "lost";
  title: string;
  /** The engine's own account, in the order it happened. */
  lines: string[];
  facts: string[];
  next: string;
}

/** The closing card for Week 1, or null while The Chains is still open. */
export function chainsEnding(s: GameState): ChainsEnding | null {
  const i = chains(s);
  if (!i || i.status === "active" || chainsOpen(s)) return null;
  if (i.resolution === "refused")
    return {
      tone: "lost",
      title: "Cuzzo’s on his own",
      lines: ["He’s handling it himself, and he’s going without his chain. He’ll still teach you the Lot, but he won’t front you anything until he trusts you again."],
      facts: ["You turned Cuzzo down", "Lost respect with the Angels, Back Street, Mega and Flacco"],
      next: flaccoIsHere(s) ? "Flacco wants to link. He’s at the Lot." : "Flacco wants to link tomorrow. He’ll be at the Lot.",
    };
  const promise = incidentPromise(s, CHAINS);
  const lost = i.resolution === "sold";
  const mine = i.resolvedBy === s.playerId;
  const outcome = s.events.find((e) => e.id === i.resolvedEventId);
  const word = promise && s.events.find((e) => e.commitmentId === promise.id && e.presentationKey === `incident:${CHAINS}:outcome`);
  // Only what the player was told: an outcome they didn't observe isn't narrated here.
  const lines = [outcome, word || undefined].flatMap((e) => {
    if (!e || !e.observedBy.includes(s.playerId)) return [];
    const text = e.text.startsWith("The Chains: ") ? e.text.slice("The Chains: ".length) : e.text;
    // By now it has been handed over, so the errand at the end of the line is done.
    return [(text.charAt(0).toUpperCase() + text.slice(1)).replace(/ Get it to [^.]+\.$/, "")];
  });

  const facts = [`Settled on Day ${outcome?.day ?? s.day}`];
  if (i.resolution === "buyback" && mine && i.paidDemand !== undefined) {
    const asked = i.originalDemand ?? i.paidDemand;
    facts.push(i.paidDemand < asked ? `You paid ${money(i.paidDemand)}, down from ${money(asked)}` : `You paid ${money(i.paidDemand)}`);
  }
  if (i.resolution === "recovered" && mine) facts.push("Dizzy, Baby Canon and Joker know it was you");
  if (i.resolution === "settlement") facts.push("Pablo handled his own people");
  if (!promise) facts.push("You never gave your word");
  else if (promise.status === "fulfilled") facts.push("You kept your word");
  else if (promise.status === "broken") facts.push("You broke your word");

  return {
    tone: lost ? "lost" : promise?.status === "fulfilled" ? "kept" : "home",
    title: lost ? "The chain is gone" : "The chain is home",
    lines,
    facts,
    next: s.quanny.met ? "The city is open. What you do next is on you."
      : s.day >= QUANNY_INTRO_DAY ? "The city is open. Somebody’s posted up outside Lil Jay’s."
      : "The city is open. Come back around Lil Jay’s tomorrow.",
  };
}
