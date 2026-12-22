import { settleAftermath, canQueueLife } from "./StreetLife";
import { resolveStreetScene } from "./Danger";
import { expireCrewOffers } from "./CrewAgency";
import type { EncounterInstance, GameState } from "../core/GameState";
import { ENCOUNTERS } from "../content/encounters";
import { record } from "../core/EventLog";
import { incidentDueDay, incidentPromise } from "./Commitments";
export const encounterDefinition = (e: EncounterInstance) =>
  ENCOUNTERS.find((d) => d.id === e.definitionId)!;
const eligible = (s: GameState, e: EncounterInstance) =>
  encounterDefinition(e).eligible(s, e);
export function syncEncounters(s: GameState) {
  if (canQueueLife(s)) settleAftermath(s);
  expireCrewOffers(s);
  if (s.end && !s.events.some((e) => e.title === `Run ended: ${s.end}`))
    record(
      s,
      "system",
      `${({ arrested: "Your story ended in a cell.", killed: "Your life in Stixx City is over.", "legitimate-exit": "You walked away from the streets." } as Record<string, string>)[s.end] ?? "You rose to the top."} Your story is still here to look back on.`,
      [s.playerId],
      [s.playerId],
      { importance: "critical", title: `Run ended: ${s.end}` },
    );
  for (const definition of ENCOUNTERS)
    for (const trigger of definition.trigger(s)) {
      const id = `${definition.id}:${trigger.key}`,
        existing = s.encounters.find((e) => e.id === id);
      if (existing) {
        // A commitment consequence can enrich the same factual incident outcome.
        if (existing.status !== "acknowledged" && existing.status !== "closed")
          existing.sourceEventId = trigger.eventId;
        continue;
      }
      const incident = trigger.incidentId
        ? s.incidents[trigger.incidentId]
        : undefined;
      s.encounters.push({
        id,
        definitionId: definition.id,
        sourceEventId: trigger.eventId,
        crewOfferId: definition.id === "crew-offer" ? trigger.key : undefined,
        incidentId: trigger.incidentId,
        participants:
          definition.id === "crew-offer"
            ? [s.crewOffers.find((o) => o.id === trigger.key)!.member]
            : ["workplace", "street-reaction"].includes(definition.id)
              ? s.events
                  .find((x) => x.id === trigger.eventId)!
                  .actors.filter((id) => id !== s.playerId)
              : [...definition.participants],
        createdDay: s.day,
        dueDay: incident ? incidentDueDay(incident) : undefined,
        status: "pending",
        selectedResponses: [],
        followUpPending: definition.type === "reaction",
        // Joker's price is there when you go and find him; it never comes to you.
        deferred: definition.id === "joker-chains-deal",
      });
    }
  for (const e of s.encounters)
    if (!eligible(s, e) && (e.status === "active" || e.status === "pending")) {
      e.status = "closed";
      e.followUpPending = false;
    }
  // One foreground conversation; every other eligible encounter remains queued.
  const queue = s.encounters.filter(
    (e) =>
      (e.status === "active" || (e.status === "pending" && !e.deferred)) &&
      eligible(s, e),
  );
  // Somebody you walked up to keeps your attention until you're done, unless something happens to you.
  const place = (e: EncounterInstance) => (!heardInPerson(e) ? 2 : e.status === "active" ? 1 : 0);
  queue.sort(
    (a, b) =>
      place(b) - place(a) ||
      encounterDefinition(b).priority - encounterDefinition(a).priority ||
      s.encounters.indexOf(a) - s.encounters.indexOf(b),
  );
  for (const e of queue) e.status = e === queue[0] ? "active" : "pending";
}
export function isChainsConversation(e: EncounterInstance) {
  return ["mega-chains-request", "chains-reaction", "joker-chains-deal"].includes(e.definitionId);
}
/**
 * Conversations that wait with the person until you walk up to them. They never hold up a session, a
 * gift or anybody else: only what happens to you wherever you are does that.
 */
const heardInPerson = (e: EncounterInstance) =>
  isChainsConversation(e) || ["flacco-six", "trio-aftermath", "street-supplier"].includes(e.definitionId);

/** "Not yet" leaves Mega's request open. Your word ends that conversation. */
export function canResumeChainsRequest(s: GameState, e: EncounterInstance) {
  return !incidentPromise(s, "the-chains") && e.definitionId === "mega-chains-request" &&
    e.status === "acknowledged" &&
    eligible(s, e) &&
    s.encounters.filter((other) => other.definitionId === e.definitionId).at(-1) === e;
}

export function openEncounter(state: GameState, id: string): GameState {
  const e = state.encounters.find((e) => e.id === id);
  if (!e || !["pending", "active"].includes(e.status) || !eligible(state, e))
    return state;
  const s = structuredClone(state);
  for (const x of s.encounters) if (x.status === "active") x.status = "pending";
  const opened = s.encounters.find((e) => e.id === id)!;
  opened.status = "active";
  opened.deferred = false;
  return s;
}
export function dismissEncounter(state: GameState, id: string): GameState {
  const s = structuredClone(state),
    e = s.encounters.find((e) => e.id === id);
  if (e && e.status === "active" && e.dangerSceneId) {
    const scene = s.danger.scenes.find((x) => x.id === e.dangerSceneId)!;
    const start = s.events.length;
    resolveStreetScene(s, scene, "leave");
    e.status = "acknowledged";
    e.selectedResponses.push({
      id: "leave",
      day: s.day,
      eventIds: s.events.slice(start).map((x) => x.id),
    });
    syncEncounters(s);
    return s;
  }
  if (e && e.status === "active") {
    e.status = "pending";
    e.deferred = true;
  }
  syncEncounters(s);
  return s;
}
export function currentEncounter(s: GameState) {
  return s.encounters.find((e) => e.status === "active" && eligible(s, e));
}

/** The scene that has the player's attention, wherever they are. */
export function foregroundEncounter(s: GameState) {
  const e = currentEncounter(s);
  return e && !heardInPerson(e) ? e : undefined;
}

export function openCrewConversation(
  state: GameState,
  member: string,
): GameState {
  if (!state.crew.members.includes(member) || state.end) return state;
  const s = structuredClone(state);
  for (const e of s.encounters)
    if (e.status === "active") {
      e.status = "pending";
      e.deferred = true;
    }
  for (const e of s.encounters)
    if (
      e.definitionId === "crew-conversation" &&
      ["pending", "active"].includes(e.status)
    )
      e.status = "closed";
  s.encounters.push({
    id: `crew-conversation-${s.nextId++}`,
    definitionId: "crew-conversation",
    participants: [member],
    createdDay: s.day,
    status: "active",
    selectedResponses: [],
    followUpPending: false,
    deferred: false,
  });
  return s;
}

// A manual revisit of an active situation reuses its existing narrative definition.
export function openStoryline(state: GameState, incidentId: string): GameState {
  if (state.end || state.incidents[incidentId]?.status !== "active")
    return state;
  const s = structuredClone(state);
  for (const e of s.encounters)
    if (e.status === "active") {
      e.status = "pending";
      e.deferred = true;
    }
  let e = s.encounters.find(
    (e) =>
      e.incidentId === incidentId &&
      e.definitionId === "mega-chains-request" &&
      ["pending", "active"].includes(e.status),
  );
  if (!e) {
    e = {
      id: `story-conversation-${s.nextId++}`,
      definitionId: "mega-chains-request",
      incidentId,
      participants: ["mega", s.playerId],
      createdDay: s.day,
      dueDay: incidentDueDay(s.incidents[incidentId]),
      status: "pending",
      selectedResponses: [],
      followUpPending: false,
      deferred: false,
    };
    s.encounters.push(e);
  }
  e.status = "active";
  e.deferred = false;
  return s;
}
