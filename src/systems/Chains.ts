// The Chains, Season 1 Week 1: the rules that are particular to this story. Joker does the talking for
// the three who took them, so the price is argued and paid on the East Side, face to face, from the day
// after you give Mega your word. Generic incident rules stay in Incidents.ts.
import { record } from "../core/EventLog";
import { clamp, player, type GameState } from "../core/GameState";
import { southsideWord } from "../content/southsideResidents";
import { incidentPromise } from "./Commitments";
import { change, remember } from "./Relationships";

export const CHAINS = "the-chains";
export const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const chains = (s: GameState) => s.incidents[CHAINS];
/** You gave Mega your word and it isn't settled yet. */
export const onTheHunt = (s: GameState) =>
  chains(s)?.status === "active" && incidentPromise(s, CHAINS)?.status === "pending";
/** You have the chain and Mega doesn't yet. */
export const carryingChain = (s: GameState) => {
  const at = s.properties.chains?.possession;
  return at?.kind === "character" && at.id === s.playerId;
};
/** Mega is at the Court until his chain is back in his hands. */
export const megaWaiting = (s: GameState) => onTheHunt(s) || carryingChain(s);

/**
 * People in the story who have nothing for you right now, and what they say instead. Once you've told
 * Mega you'll help, that conversation is over: no talk and nothing that costs AP until you have his
 * chain. (From the day Flacco comes through he'll still sell you a pack.) Dizzy and Baby Canon leave
 * the talking to Joker while it's unsettled.
 */
export function brushOff(s: GameState, id: string): string | null {
  if (!onTheHunt(s)) return null;
  return id === "mega"
    ? s.streetLife?.workEvent && s.streetLife.lesson === "waiting"
      ? "“Meet me at the Lot.”" // on his way there with your pack; the talk about it is at the Lot
      : "“Hit me when you hear something.”"
    : id === "dizzy"
      ? "“You looking at me? Talk to Joker.”"
      : id === "babycanon"
        ? "“That’s Joker’s conversation, not mine.”"
        : null;
}

/** Joker talks business from the day after your word. */
export const dealOpen = (s: GameState) => {
  const promise = incidentPromise(s, CHAINS);
  return onTheHunt(s) && s.day > promise!.createdDay;
};

/** Why the player can't settle The Chains here and now, or null. */
export function chainsDealError(s: GameState, facingJoker: boolean): string | null {
  if (!onTheHunt(s)) return "Tell Cuzzo you’ll help first.";
  if (!dealOpen(s)) return "Joker isn’t talking about it until tomorrow.";
  return facingJoker ? null : "Take it up with Joker, face to face.";
}

// ---- asking around ----------------------------------------------------------------------------
const askedKey = (id: string) => `asked:${id}`;
const SPOT_KEY = "trio-spot";
export const askedAbout = (s: GameState, id: string) => !!s.streetLife?.scenes[askedKey(id)];
export const knowsTrioSpot = (s: GameState) => !!s.streetLife?.scenes[SPOT_KEY];
export const canAsk = (s: GameState, id: string) =>
  onTheHunt(s) && !!s.streetLife && !!southsideWord(id) && !askedAbout(s, id);

export function learnTrioSpot(s: GameState, eventId: string) {
  if (s.streetLife) s.streetLife.scenes[SPOT_KEY] ??= eventId;
}
export function askAround(s: GameState, id: string) {
  const heard = southsideWord(id);
  if (!heard || !canAsk(s, id)) return;
  const e = record(s, "social", `${heard.name}: ${heard.line}`, [id, s.playerId], undefined, { importance: "routine" });
  s.streetLife!.scenes[askedKey(id)] = e.id;
  const p = player(s);
  if (!p.known.includes(id)) p.known.push(id);
  if (heard.word === "spot") learnTrioSpot(s, e.id);
}

/** You walked up on them yourself. */
export function metJoker(s: GameState) {
  if (knowsTrioSpot(s)) return;
  const e = record(
    s,
    "social",
    "You found them. Dizzy, Baby Canon and Joker hang in front of the courtyard apartments in Rio Gabriel.",
    [s.playerId],
    undefined,
    { importance: "routine" },
  );
  learnTrioSpot(s, e.id);
}

// ---- the answer to Mega -----------------------------------------------------------------------
export const FLACCO_LINK = "message:flacco-link";
/** Cuzzo, once Unc has paid you: the way from the moving job back into the story. */
export const CUZZO_PACK = "message:cuzzo-pack";
export const EAST_SIDE_WORD = "notice:trio-east-side";

/** Flacco hears about it the same day and wants to link tomorrow, whatever you told Mega. */
export function flaccoText(s: GameState) {
  if (s.events.some((e) => e.presentationKey === FLACCO_LINK)) return;
  record(
    s,
    "social",
    "Flacco: “Heard what happened to Cuzzo. Link with me tomorrow. I’ll be at the Lot.”",
    ["flacco", s.playerId],
    undefined,
    { presentationKey: FLACCO_LINK },
  );
}
/** The day after the text. */
export const flaccoIsHere = (s: GameState) => {
  const text = s.events.find((e) => e.presentationKey === FLACCO_LINK);
  return !!text && s.day > text.day;
};

export function gaveWord(s: GameState) {
  record(
    s,
    "social",
    "Cuzzo: “That’s love. Hit me when you hear something. Ima be at the courts.”",
    ["mega", s.playerId],
  );
  record(
    s,
    "social",
    "Dizzy, Baby Canon and Joker are from the East Side. Ask around to find out where they hang, or go see for yourself.",
    [s.playerId],
    undefined,
    { presentationKey: EAST_SIDE_WORD },
  );
  flaccoText(s);
}

/** You turned your cousin down. He handles it himself, and he never gets his chains back. */
export function refuseChains(s: GameState) {
  const i = chains(s);
  if (i?.status !== "active") return;
  i.status = "abandoned";
  i.resolution = "refused";
  const e = record(
    s,
    "incident",
    "You told Cuzzo you’re staying out of it. He’s handling it himself, and the three who took his chains still have them.",
    [s.playerId, "mega"],
    undefined,
    { importance: "major", title: "You turned Cuzzo down", incidentId: CHAINS, presentationKey: `incident:${CHAINS}:outcome` },
  );
  i.resolvedEventId = e.id;
  change(s.characters.mega, s.playerId, { trust: -20, respect: -15 });
  remember(s, "mega", s.playerId, e.id, "Wouldn’t help me when I got robbed.", -20);
  change(s.characters.flacco, s.playerId, { trust: -6, respect: -10 });
  remember(s, "flacco", s.playerId, e.id, "Turned Cuzzo down when he needed us.", -10);
  for (const id of i.participants) {
    change(s.characters[id], s.playerId, { respect: -10 });
    remember(s, id, s.playerId, e.id, "Didn’t stand up for his own cousin.", -8);
  }
  const standing = player(s).organizationStanding;
  for (const set of [i.organization, "backstreet"] as const) standing[set] = clamp(standing[set] - 8, -100, 100);
  record(
    s,
    "social",
    "Word gets around. The Angels, Back Street, Mega and Flacco all respect you a little less.",
    [s.playerId],
  );
  flaccoText(s);
}

/** Mega starts at this much trust. Below it, a cousin who turned him down pays up front. */
const FRONT_TRUST = 60;
export const megaCashOnly = (s: GameState) =>
  s.streetLife?.initialDecision === "decline" &&
  (s.characters.mega?.relationships[s.playerId]?.trust ?? 0) < FRONT_TRUST;

/** The chain goes from your hands to Mega's. */
export function handOverChain(s: GameState) {
  if (!carryingChain(s)) return;
  s.properties.chains.possession = { kind: "character", id: "mega" };
  record(
    s,
    "incident",
    "You put the chain back in Cuzzo’s hands. Cuzzo: “That’s how we move. I won’t forget this one.”",
    [s.playerId, "mega"],
    undefined,
    { importance: "personal" },
  );
}
