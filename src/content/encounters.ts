import { LIFE_ENCOUNTERS } from "./streetLifeEncounters";
import { QUANNY_ENCOUNTER } from "./quannyEncounters";
import { DANGER_ENCOUNTER } from "./dangerEncounters";
import { SUPPLIER_ENCOUNTER, SUPPLIER_REACTION } from "./streetEncounters";
import { CREW_CONVERSATION, CREW_OFFER } from "./crewEncounters";
import { WORKPLACE_ENCOUNTER } from "./workplaceEncounters";
import type { EncounterDefinition, EncounterResponse } from "../core/Encounter";
import type { EncounterInstance, GameState } from "../core/GameState";
import { unseenEvents } from "../core/EventLog";
import { incidentPromise } from "../systems/Commitments";
import { carryingChain, dealOpen, money, onTheHunt } from "../systems/Chains";
const chains = (s: GameState) => s.incidents["the-chains"];
export function megaDialogue(s: GameState, e: EncounterInstance): string {
  const i = chains(s),
    promise = incidentPromise(s, "the-chains");
  if (promise?.status === "broken")
    return "You said you had me, Cuzzo. I waited on that. The chain’s gone now. We can still talk, but I’m not forgetting it.";
  if (promise?.status === "fulfilled" && carryingChain(s))
    return "Tell me something good. Hold on. Is that it? You really went over there and got it?";
  if (promise?.status === "fulfilled")
    return "You came through for me. I got my chain back, and I know what you did to make that happen. That means something.";
  if (i?.resolution === "refused")
    return "I hear you. I just thought you’d be the one person I could call. It’s cool, I’ll handle it myself. You still family. You want to learn the Lot, I’ll show you. But I can’t front you nothing, not till I know I can count on you.";
  if (i?.status === "resolved")
    return promise?.status === "superseded"
      ? "Pablo handled it. My chain’s back. You didn’t get the chance to finish what you promised — we’re square on that."
      : i.resolvedBy === s.playerId
        ? "My chain’s back. You helped me get it home. I appreciate that, Cuzzo."
        : "My chain’s back. Leadership sorted it out. I’m glad it’s over.";
  if (i?.status === "abandoned")
    return "They sold it. There’s no buying it back from them now. I’ve got to move on.";
  if (promise?.status === "pending")
    return i.leadershipAware
      ? "Pablo heard about it, but he ain’t doing nothing for me. It’s still on you."
      : "Hit me when you hear something.";
  if (e.selectedResponses.some((r) => r.id === "clarify"))
    return `Dizzy, Baby Canon, Joker. Three of them, trying to get a name. They want ${money(i.demand)}. Loco’s locked up; Pablo runs things out here. Nobody put them up to it. I wasn’t badly hurt. I just want my chain back, not more trouble.`;
  return `Cuzzo, three young Angels took my diamond chain while I was out with my girl. I’m alright. They want ${money(i.demand)} to give it back. ${i.leadershipAware ? "Pablo’s heard about it, but nothing’s settled. " : ""}Can you help me get it home?`;
}
function requestResponses(
  s: GameState,
  e: EncounterInstance,
): EncounterResponse[] {
  const i = chains(s);
  if (!i || i.status !== "active")
    return [
      {
        id: "acknowledge",
        label: "I hear you.",
        effect: { type: "acknowledge" },
      },
    ];
  const responses: EncounterResponse[] = [];
  if (!incidentPromise(s, i.id)) {
    responses.push({
      id: "promise",
      label: "I’ll help you get it back. I give you my word.",
      effect: { type: "promise" },
    });
    if (!e.selectedResponses.some((r) => r.id === "clarify"))
      responses.push({
        id: "clarify",
        label: "Tell me what happened. Who was involved?",
        effect: { type: "clarify" },
      });
    if (!e.selectedResponses.some((r) => r.id === "decline"))
      responses.push({
        id: "decline",
        label: "I can’t get involved in this.",
        effect: { type: "decline" },
      });
    responses.push({
      id: "delay",
      label: "Let me think. I’m not promising yet.",
      effect: { type: "delay" },
    });
  }
  // Nothing gets settled from here: the price is Joker's to talk about.
  if (incidentPromise(s, i.id))
    responses.push({ id: "leave", label: "I got you.", effect: { type: "leave" } });
  return responses;
}
/** The oldest of the three does the talking, on the East Side, from the day after you give your word. */
export const JOKER_DEAL: EncounterDefinition = {
  id: "joker-chains-deal",
  type: "request",
  participants: ["joker"],
  // Above Mega's own request: standing in front of Joker, he's who you're talking to.
  priority: 12,
  trigger: (s) => (onTheHunt(s) ? [{ key: "opening", incidentId: "the-chains" }] : []),
  eligible: (s, e) => onTheHunt(s) && !["closed", "acknowledged"].includes(e.status),
  openLabel: "Talk about Cuzzo’s chain",
  dialogue: (s) => {
    const i = chains(s), price = money(i.demand);
    if (!dealOpen(s))
      return `Joker looks you over. “You Mega’s cousin. It ain’t on us, and we ain’t doing business today. Come back tomorrow. It’s ${price}.” Dizzy laughs. “Bring a bag.”`;
    if (i.interventions.some((x) => x.type === "failed-recovery"))
      return `Joker steps in front of the other two. “You tried that already. Price is ${price}. Pay it or get off our block.”`;
    if (!i.negotiated)
      return `Joker: “You came yourself. I respect that. It’s real diamonds, so it’s ${price}.” Dizzy: “And don’t ask for no family discount.”`;
    return i.reducedDemand === i.demand
      ? `Joker looks at the other two, then back at you. “${price}. Only cause you came over here like a man.” Baby Canon: “You lucky he like you.”`
      : `Joker shakes his head. “Nah. ${price}. You heard the number.” Dizzy: “Go sell a kidney.”`;
  },
  responses: (s) => {
    const i = chains(s);
    const leave: EncounterResponse = { id: "leave", label: "I’ll be back.", effect: { type: "leave" } };
    if (!dealOpen(s)) return [leave];
    const act = (id: "negotiate" | "buyback" | "recover", label: string, detail: string): EncounterResponse => ({
      id,
      label,
      detail,
      effect: { type: "action", action: { type: id, actor: s.playerId, incidentId: i.id } },
    });
    return [
      ...(i.negotiated ? [] : [act("negotiate", `“Take ${money(i.minimumDemand)} and we’re done.”`, "You get one try at this. If he says no, the price stays where it is.")]),
      act("buyback", `Pay ${money(i.demand)} for the chain`, "They hand it over right here."),
      act("recover", "Take it back from them", "Three of them, one of you. They won’t forget it."),
      leave,
    ];
  },
  rules: { replay: "contextual", expiresWithIncident: true },
};
export const ENCOUNTERS: EncounterDefinition[] = [
  ...LIFE_ENCOUNTERS,
  QUANNY_ENCOUNTER,
  DANGER_ENCOUNTER,
  SUPPLIER_ENCOUNTER,
  SUPPLIER_REACTION,
  WORKPLACE_ENCOUNTER,
  JOKER_DEAL,
  CREW_CONVERSATION,
  CREW_OFFER,
  {
    id: "mega-chains-request",
    type: "request",
    participants: ["mega", "player"],
    priority: 10,
    trigger: (s) =>
      chains(s)?.status === "active"
        ? [{ key: "opening", incidentId: "the-chains" }]
        : [],
    eligible: (s, e) => s.incidents[e.incidentId!]?.status === "active",
    expression: (s, e) =>
      incidentPromise(s, "the-chains")?.status === "broken"
        ? "concerned"
        : e.selectedResponses.some((r) => r.id === "clarify") ||
            s.incidents["the-chains"]?.status === "resolved"
          ? "confident"
          : "concerned",
    dialogue: megaDialogue,
    responses: requestResponses,
    rules: { replay: "contextual", expiresWithIncident: true },
  },
  {
    id: "chains-reaction",
    type: "reaction",
    openLabel: "Talk about the chain",
    participants: ["mega", "player"],
    priority: 30,
    trigger: (s) =>
      unseenEvents(s)
        .filter((e) => e.incidentId === "the-chains")
        .map((e) => ({
          key: e.presentationKey ?? e.id,
          eventId: e.id,
          incidentId: e.incidentId,
        })),
    eligible: (s, e) => unseenEvents(s).some((x) => x.id === e.sourceEventId),
    dialogue: megaDialogue,
    responses: (s) => [
      {
        id: "acknowledge",
        label: carryingChain(s) ? "Hand Cuzzo his chain" : "I hear you.",
        effect: { type: "acknowledge" },
      },
    ],
    rules: { replay: "read-only", expiresWithIncident: false },
  },
];
