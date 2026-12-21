// The Chains as the walkable city shows it: what the player should do next, and how it ended.
// Pure reads of the engine's campaign state. Nothing here decides an outcome, names a price or
// writes dialogue: The Chains is settled in src/systems/Incidents.ts and spoken from
// src/content/encounters.ts. This only turns that state into an objective and a closing card.
import { cash, type GameState } from "../../core/GameState";
import { incidentDueDay, incidentPromise } from "../../systems/Commitments";
import { QUANNY_INTRO_DAY } from "../../systems/QuannyState";
import { LEWIS_DELIVERY_WAGE } from "../../systems/StreetLife";

export const CHAINS = "the-chains";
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
  /** Who to find (followed live), and the place they are usually at. */
  characterId: string;
  anchorId: string;
}

const MEGA = { characterId: "mega", anchorId: "south.towers" };
const LEWIS = { characterId: "mr-lewis", anchorId: "reservoir.lil-jays" };

export function openingObjective(s: GameState): Objective | null {
  const i = chains(s);
  if (!i || !chainsOpen(s)) return null;
  if (i.status !== "active")
    return {
      key: "outcome",
      title: i.resolution === "sold" ? "The chain is gone" : "The chain is home",
      detail: "Go see Cuzzo at Southside Towers.",
      ...MEGA,
    };
  if (!i.informed)
    return { key: "find", title: "Find Cuzzo", detail: "Southside Towers, No Love Lane.", ...MEGA };

  const left = incidentDueDay(i) - s.day;
  const time = left <= 1 ? "Last day." : `${left} days left.`;
  if (!incidentPromise(s, CHAINS))
    return {
      key: "undecided",
      title: "Cuzzo’s chain is still out there",
      detail: `You haven’t given your word. ${time}`,
      ...MEGA,
    };

  const have = cash(s.characters[s.playerId]);
  const money = `They want $${i.demand}. You have $${have}.`;
  if (have >= i.demand)
    return { key: "settle", title: "Get Cuzzo’s chain back", detail: `${money} ${time}`, ...MEGA };
  if (!i.negotiated)
    return { key: "settle", title: "Get Cuzzo’s chain back", detail: `${money} Talk them down, or earn it. ${time}`, ...MEGA };
  // Their price is final and the player is short: the nearest honest money is at Lil Jay's.
  const work = s.streetLife?.scenes.lewis
    ? "Find a gig or a shift."
    : `Mr. Lewis pays $${LEWIS_DELIVERY_WAGE} for a daytime delivery.`;
  return {
    key: "earn",
    title: `Come up with $${i.demand - have} more`,
    detail: `${s.ap > 0 ? work : "You’re done for today."} ${time}`,
    ...LEWIS,
  };
}

/** The robbery message Mega sent, as the engine recorded it (without the speaker label and quotes). */
export function openingMessage(s: GameState): string | null {
  const e = s.events.find((x) => x.incidentId === CHAINS && x.actors[0] === "mega" && x.observedBy.includes(s.playerId));
  if (!e) return null;
  const open = e.text.indexOf("“"), close = e.text.lastIndexOf("”");
  return open >= 0 && close > open ? e.text.slice(open + 1, close) : e.text;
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
  const promise = incidentPromise(s, CHAINS);
  const lost = i.resolution === "sold";
  const mine = i.resolvedBy === s.playerId;
  const outcome = s.events.find((e) => e.id === i.resolvedEventId);
  const word = promise && s.events.find((e) => e.commitmentId === promise.id && e.presentationKey === `incident:${CHAINS}:outcome`);
  // Only what the player was told: an outcome they didn't observe isn't narrated here.
  const lines = [outcome, word || undefined].flatMap((e) => {
    if (!e || !e.observedBy.includes(s.playerId)) return [];
    const text = e.text.startsWith("The Chains: ") ? e.text.slice("The Chains: ".length) : e.text;
    return [text.charAt(0).toUpperCase() + text.slice(1)];
  });

  const facts = [`Settled on Day ${outcome?.day ?? s.day}`];
  if (i.resolution === "buyback" && mine && i.paidDemand !== undefined) {
    const asked = i.originalDemand ?? i.paidDemand;
    facts.push(i.paidDemand < asked ? `You paid $${i.paidDemand}, down from $${asked}` : `You paid $${i.paidDemand}`);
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
