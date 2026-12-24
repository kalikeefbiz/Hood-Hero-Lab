import {
  dayEndWarning,
  finishActionTiming,
  INSTANT_ACTION,
  type ActionTiming,
  type DayEndDecision,
  type TimedActionResult,
} from "../core/ActionTiming";
import { worldTime } from "../core/TimeSystem";
import { presenceOf } from "../board/presence";
import { ITEMS } from "../content/economy";
import { MERCHANDISE, merchandiseIds } from "../content/street";
import { registeredProperty } from "../content/properties";
import { robberyTarget, ROBBERY_TARGETS } from "../content/robberyCareer";
import { BUSINESSES } from "../content/strategy";
import {
  ACTIONS,
  actionExecutionError,
  performAction,
  type Action,
} from "../core/ActionEngine";
import { dialogueSpeaker, encounterDialogue } from "../presentation/Dialogue";
import type { GameState } from "../core/GameState";
import {
  businessAction,
  businessError,
  BUSINESS_MAINTENANCE_COST,
} from "../systems/Businesses";
import { combatEngaged } from "../systems/CombatState";
import {
  encounterDefinition,
  canResumeChainsRequest,
  chainsSpeakerAvailable,
  openEncounter,
  openStoryline,
  respondEncounter,
  responseError,
  syncEncounters,
} from "../systems/Encounters";
import { askAround, canAsk, onTheHunt } from "../systems/Chains";
import { movePaid } from "../systems/MovingJob";
import { workIntroError } from "../systems/StreetAccess";
import { openSupplier } from "../content/streetEncounters";
import { saleLot } from "../systems/StreetEconomy";
import { currentEmployment } from "../systems/Employment";
import { inventoryOf } from "../systems/Inventory";
import { beginQuanny } from "../systems/Quanny";
import { quannyLocation, QUANNY_HOME } from "../systems/QuannyState";
import { robberyStartError, startRobbery } from "../systems/Robbery";
import {
  dispositionError,
  offerTarget,
  opportunityError,
  pawnQuote,
  sellProperty,
} from "../systems/RobberyCareer";
import {
  lawfulLewis,
  lawfulLewisError,
  LEWIS_DELIVERY_WAGE,
  safeStory,
} from "../systems/StreetLife";
import {
  advanceStreetSession,
  endStreetSession,
  pauseStreetSession,
  startStreetSession,
  validateStartStreetSession,
} from "../systems/StreetSessions";
import {
  performPropertyAction,
  propertyActionError,
  propertyRestError,
  queryLobbyUnits,
  queryProperty,
  type PropertyCommand,
  type PropertySite,
} from "../systems/Properties";
import {
  interactionFeedback,
  interruptedConversation,
  interruptedRapportEvent,
  type ConversationBoundary,
} from "./InteractionFeedback";
import { resolveReservoirLocation } from "./reservoirLocations";
import { isCurrentPresenceTime, type PresenceTime } from "./Presence";
import {
  STREET_SOCIAL_ACTIONS,
  characterInteractionError,
  characterSocialActions,
  characterInteractionView,
  type CharacterAction,
  type CharacterInteractionTag,
} from "./CharacterInteractions";
import {
  CHARACTER_LOCATION_INTERACTIONS,
  isRetiredCharacter,
} from "../content/characterInteractions";

export {
  CITY_LOCATION_IDS,
  resolveReservoirLocation,
  RESERVOIR_LOCATION_IDS,
} from "./reservoirLocations";

export interface LocationContext {
  actorId: string;
  locationId: string;
  /** The registered property at the verified entrance, or the selected apartment at its lobby. */
  propertyId?: string;
  /** Verified people at this location. Include the actor when acting as an NPC. */
  peopleHere?: readonly string[];
  /** The integrated host includes authoritative campaign time with its observation. */
  time?: PresenceTime;
  /** Terminal result from this open card. A new approach starts without it. */
  conversation?: ConversationBoundary | null;
}

export { queryProperty } from "../systems/Properties";

const socialActions = STREET_SOCIAL_ACTIONS;
const npcSettlementError = "The daily gameplay resolver settles NPC actions.";
const deliveryTiming: ActionTiming = { durationMinutes: 60, endsDay: false };
const businessActions = ["buy", "maintain", "sell", "close"] as const;
type BusinessAction = (typeof businessActions)[number];
type LocationActionType =
  | Action["type"]
  | PropertyCommand
  | `business:${BusinessAction}`
  | "greet"
  | "lewisDelivery"
  | "meetQuanny"
  | "pawn"
  | "caseTarget"
  | "startRobbery"
  | "startTrapping"
  | "advanceTrapping"
  | "pauseTrapping"
  | "resumeTrapping"
  | "endTrapping"
  | "askAround"
  | "openSupplier"
  | "openEncounter"
  | "respondEncounter";

export interface LocationCommand {
  type: LocationActionType;
  targetId?: string;
  responseId?: string;
  cursor?: number;
}

export interface LocationAction extends CharacterAction<LocationCommand> {
  proceeds?: number;
  detail?: string;
}

type EngineResult = TimedActionResult & {
  propertyEntry?: PropertySite & { anchorId: string };
};
type Binding = LocationAction & {
  run: (decision?: DayEndDecision) => EngineResult;
};
const fromState = (state: GameState): EngineResult => ({ state, error: null });
const fromOutcome = (
  state: GameState,
  result: GameState | string,
): EngineResult =>
  typeof result === "string" ? { state, error: result } : fromState(result);

function inspect(state: GameState, context: LocationContext) {
  const { actorId, locationId, propertyId, peopleHere } = context;
  const location = resolveReservoirLocation(locationId);
  const actor = Object.hasOwn(state.characters, actorId)
    ? state.characters[actorId]
    : undefined;
  const registered = propertyId === undefined ? undefined : registeredProperty(propertyId);
  const property = registered?.locationId === locationId && registered
    ? queryProperty(state, registered.id, actorId)
    : null;
  const isPlayer = actorId === state.playerId;
  const error = !location
    ? "Unknown city location."
    : propertyId !== undefined && !property
      ? "Unknown property at this location."
      : !actor
        ? "Unknown actor."
        : context.time !== undefined &&
            !isCurrentPresenceTime(state, context.time)
          ? "That observation is out of date."
          : peopleHere !== undefined && !Array.isArray(peopleHere)
            ? "That observation has no valid character list."
            : null;
  const observedPeople = Array.isArray(peopleHere) ? peopleHere : [];
  const presenceError = (
    isPlayer
      ? presenceOf(state).location === locationId
      : observedPeople.includes(actorId)
  )
    ? null
    : "Actor must be at this location.";
  const actions: Binding[] = [];
  const daytime = worldTime(state).isDaytime;
  const people = new Set<string>(observedPeople);

  const add = (
    command: LocationCommand,
    label: string,
    ap: number,
    validate: () => string | null,
    run: Binding["run"],
    quote: {
      cash?: number;
      proceeds?: number;
      detail?: string;
      timing?: ActionTiming;
      daytimeOnly?: boolean;
      interaction?: CharacterInteractionTag;
      dialogue?: ReturnType<typeof encounterDialogue>;
    } = {},
  ) => {
    const { cash, timing = INSTANT_ACTION, daytimeOnly, dialogue, ...details } = quote;
    const registration = CHARACTER_LOCATION_INTERACTIONS.find(
      (entry) =>
        entry.type === command.type &&
        entry.locationId === locationId &&
        entry.characterId === command.targetId,
    );
    const closedTarget = context.conversation?.targetId;
    const subjects = details.interaction?.characterIds ?? [registration?.characterId];
    if (closedTarget && (command.targetId === closedTarget || subjects.some(id => id === closedTarget))) return;
    const error =
      presenceError ??
      (combatEngaged(state, actorId)
        ? "Finish the active combat encounter first."
        : daytimeOnly && !daytime
          ? "This service is closed after dark."
          : validate());
    actions.push({
      ...(registration
        ? {
            interaction: {
              kind: registration.kind,
              characterIds: [registration.characterId],
            },
          }
        : {}),
      command,
      label,
      cost: { ap, ...(cash === undefined ? {} : { cash }) },
      ...details,
      ...dialogue,
      timing,
      confirmation:
        error || !isPlayer ? null : dayEndWarning(state, ap, timing),
      error,
      run,
    });
  };
  const engine = (
    type: Action["type"],
    targetId?: string,
    fields: Partial<Omit<Action, "actor" | "type">> = {},
    quote?: Parameters<typeof add>[5],
    extraError?: () => string | null,
  ) => {
    const action: Action = { type, actor: actorId, ...fields };
    const { durationMinutes, endsDay } = ACTIONS[type];
    add(
      { type, targetId },
      ACTIONS[type].label,
      isPlayer ? ACTIONS[type].ap : 0,
      () =>
        extraError?.() ??
        (isPlayer &&
        targetId &&
        socialActions.includes(type as (typeof socialActions)[number])
          ? characterInteractionError(state, actorId, targetId)
          : null) ?? actionExecutionError(state, action),
      (decision) =>
        performAction(state, action, {
          decision,
          observedSocialContext:
            location &&
            targetId &&
            isPlayer &&
            context.time &&
            (socialActions as readonly string[]).includes(type)
              ? { zone: location.zone, locationId, peopleHere: observedPeople }
              : undefined,
        }),
      {
        ...quote,
        timing: isPlayer ? { durationMinutes, endsDay } : INSTANT_ACTION,
        daytimeOnly: type === "buy" || type === "apply" || type === "work",
      },
    );
  };

  const addRobberies = () => {
    const selectedTargetId = property?.robberyTargetId;
    const hasProperties = !!location?.properties.length;
    const targets = ROBBERY_TARGETS.filter(
      (target) => target.location === locationId && (!property || selectedTargetId === target.id),
    );
    const choosePropertyError = hasProperties && !selectedTargetId
      ? "Choose the mapped house or unit first."
      : null;
    for (const target of targets)
      add(
        { type: "caseTarget", targetId: target.id },
        `Case ${property?.label ?? target.name}`,
        0,
        () => choosePropertyError ?? opportunityError(state, target.id),
        () => fromOutcome(state, offerTarget(state, target.id)),
        { detail: target.circumstance },
      );

    for (const job of state.robberies?.jobs ?? []) {
      if (job.location !== locationId || job.status !== "offered") continue;
      const target = job.targetId ? robberyTarget(job.targetId) : undefined;
      // Preserve offers saved at the boarded house, including legacy home leads.
      if (hasProperties && (!target || !targets.includes(target))) continue;
      add(
        { type: "startRobbery", targetId: job.id },
        `Start ${property?.label ?? target?.name ?? "robbery"}`,
        1,
        () => choosePropertyError ?? robberyStartError(state, job.id),
        () => startRobbery(state, job.id),
      );
    }
  };

  if (error || !location || !actor)
    return { error, location, property, actions };
  if (property) {
    if (isPlayer) {
      const site = { propertyId: property.id, locationId };
      const offerPropertyAction = (type: PropertyCommand, label: string, price?: number | null) =>
        add(
          { type, targetId: property.id },
          label,
          0,
          () => propertyActionError(state, site, actorId, type),
          () => performPropertyAction(state, site, actorId, type),
          { cash: price ?? undefined },
        );
      if (property.market)
        offerPropertyAction(
          property.market.mode === "sale" ? "buyProperty" : "rentProperty",
          property.market.mode === "sale" ? "Buy home" : "Rent apartment",
          property.market.price,
        );
      const holdsHome = property.role === "residence" && (property.ownerId === actorId || property.tenantId === actorId);
      if (property.role === "bando" || holdsHome)
        offerPropertyAction("enterProperty", "Enter");
      if (holdsHome) {
        if (property.playerResidence)
          engine("rest", property.id, {}, undefined, () => propertyRestError(state, site, actorId));
        else offerPropertyAction("setResidence", "Make this your residence");
      }
      if (property.role === "robbery") addRobberies();
    }
    return { error, location, property, actions };
  }
  const links = location.links;
  for (const item of links.items ?? []) {
    const { name, price } = ITEMS[item];
    engine("buy", item, { item }, { detail: name, cash: price });
  }
  if (links.job) {
    const jobId = links.job;
    engine("apply", jobId, { jobId });
    engine("acceptJob", jobId, { jobId });
    const employment = currentEmployment(state, actorId);
    if (employment?.jobId === jobId) {
      engine("work", jobId, {}, { proceeds: employment.wage });
      engine("timeOff", jobId);
      engine("resign", jobId);
    }
  }
  if (links.rest && actor.home === location.zone && (!isPlayer || state.housing.residencePropertyId === null))
    engine("rest");

  if (links.people) {
    for (const target of people) {
      if (
        target === actorId ||
        isRetiredCharacter(target) ||
        !Object.hasOwn(state.characters, target) ||
        (target === state.playerId && presenceOf(state).location !== locationId)
      )
        continue;
      if (isPlayer)
        add(
          { type: "greet", targetId: target },
          "Greet",
          0,
          () => characterInteractionError(state, actorId, target),
          () => fromState(state),
          { interaction: { kind: "greet", characterIds: [target] } },
        );
      const topics = isPlayer
        ? characterSocialActions(state, actorId, target)
        : (
            [
              "contact",
              "socialize",
              "inquire",
              "introduce",
              "offer",
              "transfer",
            ] as const
          ).map((type) => ({ type, kind: "contextual" as const }));
      for (const { type, kind } of topics) {
        engine(
          type,
          target,
          { target },
          {
            ...(type === "offer" || type === "transfer"
              ? { cash: ACTIONS[type].amount }
              : {}),
            interaction: { kind, characterIds: [target] },
          },
        );
      }
    }
  }
  if (links.street && !isPlayer)
    engine("crime", undefined, { market: location.zone });

  if (!isPlayer) return { error, location, property, actions };

  if (locationId === QUANNY_HOME && people.has("mr-lewis")) {
    add(
      { type: "lewisDelivery", targetId: "mr-lewis" },
      "Deliver groceries for Mr. Lewis",
      1,
      () => lawfulLewisError(state),
      () => {
        const next = structuredClone(state);
        lawfulLewis(next);
        return fromState(finishActionTiming(next, deliveryTiming, true));
      },
      {
        proceeds: LEWIS_DELIVERY_WAGE,
        timing: deliveryTiming,
        daytimeOnly: true,
      },
    );
  }
  if (
    locationId === QUANNY_HOME &&
    quannyLocation(state) === locationId &&
    people.has("quanny")
  ) {
    if (state.quanny.met) {
      engine("quanny", "quanny", { target: "quanny" });
    } else {
      add(
        { type: "meetQuanny", targetId: "quanny" },
        "Meet Quanny",
        0,
        () =>
          !safeStory(state) ||
          state.characters.quanny?.status !== "active" ||
          state.characters.quanny.availableDay > state.day
            ? "Quanny isn’t available right now."
            : null,
        () => {
          const next = structuredClone(state);
          if (!beginQuanny(next, locationId, "gameplay"))
            return { state, error: "Quanny isn’t available right now." };
          syncEncounters(next);
          return fromState(next);
        },
      );
    }
  }

  for (const target of people) {
    if (canAsk(state, target))
      add(
        { type: "askAround", targetId: target },
        "Ask about the three who robbed Cuzzo",
        0,
        () => characterInteractionError(state, actorId, target),
        () => {
          const next = structuredClone(state);
          askAround(next, target);
          return fromState(next);
        },
        { interaction: { kind: "encounter", characterIds: [target] } },
      );
  }
  // Packs are bought from Mega in person, once you have worked: the job Flacco found you, or a shift.
  // (The shift matters to the old board, which has no truck to load.)
  if (
    people.has("mega") &&
    state.streetLife &&
    !workIntroError(state) &&
    (!onTheHunt(state) || movePaid(state) || Boolean(state.streetLife.workEvent)) &&
    !state.encounters.some((e) => e.definitionId === "street-supplier" && e.status === "active")
  )
    add(
      { type: "openSupplier", targetId: "mega" },
      "Talk about buying a pack",
      0,
      () => (safeStory(state) ? null : "Finish what you’re doing first."),
      () => fromState(openSupplier(state, "mega")),
      { interaction: { kind: "business", characterIds: ["mega"] } },
    );

  for (const encounter of state.encounters) {
    if (
      !["active", "pending"].includes(encounter.status) &&
      !canResumeChainsRequest(state, encounter)
    )
      continue;
    const scene = state.danger.scenes.find(
      (s) => s.id === encounter.dangerSceneId,
    );
    const here = scene
      ? scene.location === locationId
      : encounter.definitionId === "quanny"
        ? quannyLocation(state) === locationId
        : encounter.definitionId === "workplace"
          ? !!links.job &&
            state.employment.some(
              (e) =>
                e.actor === actorId &&
                e.jobId === links.job &&
                !!encounter.sourceEventId &&
                e.eventIds.includes(encounter.sourceEventId),
            )
          : [
              "crew-conversation",
              "crew-offer",
              "mega-chains-request",
              "chains-reaction",
              "flacco-six",
              "trio-aftermath",
              "joker-chains-deal",
              "street-supplier",
            ].includes(encounter.definitionId) ||
            encounter.definitionId.startsWith("life-");
    if (
      !here ||
      !chainsSpeakerAvailable(state, encounter) ||
      !encounter.participants.every((id) => id === actorId || people.has(id))
    )
      continue;
    const definition = encounterDefinition(encounter);
    if (!definition.eligible(state, encounter) || presenceError) continue;
    const targetId = encounter.id;
    const detail = definition.dialogue(state, encounter);
    const dialogue = encounterDialogue(state, encounter, definition, detail);
    if (encounter.status !== "active")
      add(
        { type: "openEncounter", targetId },
        definition.openLabel ?? "Continue conversation",
        0,
        () => (safeStory(state) ? null : "Finish what you’re doing first."),
        () => fromState(
          encounter.status === "acknowledged"
            ? openStoryline(state, encounter.incidentId!)
            : openEncounter(state, targetId),
        ),
        {
          detail,
          dialogue,
          interaction: {
            kind: "encounter",
            characterIds: encounter.participants,
          },
        },
      );
    else
      for (const response of definition.responses(state, encounter)) {
        const { ap, durationMinutes, endsDay } =
          response.effect.type === "action"
            ? ACTIONS[response.effect.action.type]
            : { ...INSTANT_ACTION, ap: 0 };
        add(
          { type: "respondEncounter", targetId, responseId: response.id },
          response.label,
          ap,
          () => responseError(state, encounter, response),
          (decision) =>
            respondEncounter(state, targetId, response.id, decision),
          {
            detail: response.detail ?? detail,
            cash: response.effect.type === "action" && response.effect.action.type === "buyback"
              ? state.incidents[response.effect.action.incidentId!]?.demand
              : undefined,
            dialogue,
            timing: { durationMinutes, endsDay },
            interaction: {
              kind: "encounter",
              characterIds: encounter.participants,
            },
          },
        );
      }
  }

  if (links.business) {
    const business = BUSINESSES.find((b) => b.id === links.business);
    if (business)
      for (const action of businessActions) {
        add(
          { type: `business:${action}`, targetId: business.id },
          `${action} ${business.name}`,
          1,
          () => businessError(state, business.id, action),
          () => businessAction(state, business.id, action),
          action === "buy"
            ? { cash: business.cost }
            : action === "maintain"
              ? { cash: BUSINESS_MAINTENANCE_COST }
              : {},
        );
      }
  }
  if (links.pawn) {
    for (const slot of inventoryOf(state).slots) {
      const quote = pawnQuote(state, slot.id);
      if (quote)
        add(
          { type: "pawn", targetId: slot.id },
          "Pawn stolen property",
          0,
          () => dispositionError(state, slot.id),
          () => fromOutcome(state, sellProperty(state, slot.id)),
          { proceeds: quote.price, detail: slot.itemId, daytimeOnly: true },
        );
    }
  }

  if (links.street) {
    const session = state.activeSession;
    if (session?.location === locationId && session.status !== "ended") {
      const targetId = session.id;
      if (session.status === "active")
        add(
          { type: "advanceTrapping", targetId, cursor: session.cursor },
          "Resolve street activity",
          0,
          () =>
            session.cursor < session.beats.length
              ? null
              : "No remaining street activity.",
          () =>
            fromState(advanceStreetSession(state, targetId, session.cursor)),
        );
      const paused = session.status === "paused";
      add(
        { type: paused ? "resumeTrapping" : "pauseTrapping", targetId },
        paused ? "Resume trapping" : "Pause trapping",
        0,
        () => null,
        () => fromState(pauseStreetSession(state, targetId, !paused)),
      );
      add(
        { type: "endTrapping", targetId },
        "End trapping",
        0,
        () => null,
        () => fromState(endStreetSession(state, targetId)),
      );
    } else {
      // Carrying more than one kind of goods, the player picks what to work with.
      const kinds = merchandiseIds.flatMap((id) => saleLot(state, actorId, id) ?? []);
      for (const lot of kinds.length > 1 ? kinds : [undefined])
        add(
          { type: "startTrapping", ...(lot ? { targetId: lot.id } : {}) },
          lot ? `Start trapping · ${MERCHANDISE[lot.category].name}` : "Start trapping",
          1,
          () => validateStartStreetSession(state, locationId),
          () => startStreetSession(state, locationId, lot?.id),
        );
    }
  }

  addRobberies();

  return { error, location, property, actions };
}

export function queryLocation(state: GameState, context: LocationContext) {
  const { actions, ...location } = inspect(state, context);
  const publicActions = actions.map(({ run: _run, ...action }) => {
    const speakerId = action.interaction?.characterIds.find((id) => id !== context.actorId);
    return structuredClone({
      ...action,
      speaker: action.speaker !== undefined
        ? action.speaker
        : speakerId ? dialogueSpeaker(state, speakerId) : null,
    });
  });
  const territory = location.location?.links.politics
    ? state.strategic.territories[location.location.zone]
    : undefined;
  const controller = territory?.controller ?? null;
  return {
    ...location,
    actions: publicActions,
    conversation: context.conversation ?? null,
    units: !location.error && !location.property && context.locationId === "south.towers"
      ? queryLobbyUnits(state, context.locationId, context.actorId)
      : [],
    characters: location.error
      ? []
      : [...new Set(context.peopleHere ?? [])]
          .filter(
            (id) =>
              id !== context.actorId &&
              Object.hasOwn(state.characters, id) &&
              !isRetiredCharacter(id),
          )
          .map((id) => characterInteractionView(state, id, publicActions)),
    politics: territory
      ? {
          territory: structuredClone(territory),
          controller: controller
            ? { id: controller, name: state.factions[controller].name }
            : null,
        }
      : null,
  };
}

function findCommand(
  state: GameState,
  context: LocationContext,
  command: LocationCommand,
) {
  const { error, actions } = inspect(state, context);
  const action = actions.find(
    ({ command: candidate }) =>
      candidate.type === command.type &&
      candidate.targetId === command.targetId &&
      candidate.responseId === command.responseId &&
      candidate.cursor === command.cursor,
  );
  return {
    action,
    error:
      error ??
      (action
        ? action.error
        : "Action or target unavailable at this location."),
  };
}

export function validateLocationAction(
  state: GameState,
  context: LocationContext,
  command: LocationCommand,
) {
  return findCommand(state, context, command).error;
}

export function executeLocationAction(
  state: GameState,
  context: LocationContext,
  command: LocationCommand,
  decision?: DayEndDecision,
) {
  const { action, error } = findCommand(state, context, command);
  const blocked =
    context.time !== undefined && context.actorId !== state.playerId
      ? npcSettlementError
      : null;
  const result: EngineResult =
    decision === "cancel"
      ? { state, error: null }
      : error || blocked || !action
        ? { state, error: error ?? blocked }
        : action.run(decision);
  const { actorId } = context;
  const next = result.state;
  const before = Object.hasOwn(state.characters, actorId)
    ? state.characters[actorId]
    : undefined;
  const after = before && next.characters[actorId];

  const dismissed =
    actorId === state.playerId &&
    command.type === "respondEncounter" &&
    command.responseId === "claim:blocks" &&
    state.encounters.some(encounter => encounter.id === command.targetId && encounter.definitionId === "quanny") &&
    next !== state &&
    !result.error &&
    next.quanny.deception === "known" &&
    next.quanny.business === "blocked";
  const conversationTarget = actorId === state.playerId
    ? action?.interaction?.characterIds.find(id => id !== actorId)
    : undefined;
  const interrupted = interruptedConversation(state, next, conversationTarget);
  const omittedEventId = interruptedRapportEvent(command.type, interrupted, result.event);
  const feedback = interactionFeedback(state, next, omittedEventId);
  const conversation: ConversationBoundary | null = dismissed
    ? { targetId: "quanny", phase: "ended" }
    : interrupted ?? context.conversation ?? null;
  return {
    ...result,
    ...(omittedEventId ? { event: undefined } : {}),
    command,
    feedback,
    conversation,
    changed: next !== state,
    changes: {
      apSpent:
        next.day !== state.day ? (action?.cost.ap ?? 0) : state.ap - next.ap,
      daysElapsed: next.day - state.day,
      actorActionDay: after?.lastActionDay ?? null,
      wallet:
        before && after
          ? {
              clean: after.wallet.clean - before.wallet.clean,
              illicit: after.wallet.illicit - before.wallet.illicit,
            }
          : null,
      eventIds: feedback.map(event => event.id),
      inventoryExchangeIds: (next.inventory?.history ?? [])
        .slice(state.inventory?.history.length ?? 0)
        .map((exchange) => exchange.id),
      streetTransactionIds: next.street.transactions
        .slice(state.street.transactions.length)
        .map((tx) => tx.id),
    },
  };
}

export interface NpcPresenceObservation {
  locationId: string;
  propertyId?: string;
  time: PresenceTime;
  peopleHere: readonly string[];
}

export interface NpcLocationIntent {
  actorId: string;
  command: LocationCommand;
  day: number;
}

/** Reserved for future integration. Physical routines do not settle gameplay actions. */
export function executeNpcLocationIntent(
  state: GameState,
  intent: NpcLocationIntent,
  presence: NpcPresenceObservation,
) {
  const { actorId, day } = intent;
  const rejected = (error: string) => ({
    state,
    error,
    eventIds: [] as string[],
  });
  if (!Object.hasOwn(state.characters, actorId) || actorId === state.playerId)
    return rejected("Choose a simulated character.");
  if (day !== state.day || !isCurrentPresenceTime(state, presence.time))
    return rejected("That observation is out of date.");
  const location = resolveReservoirLocation(presence.locationId);
  if (!location) return rejected("Unknown city location.");
  if (
    presence.propertyId !== undefined &&
    registeredProperty(presence.propertyId)?.locationId !== location.id
  )
    return rejected("Unknown property at this location.");
  if (
    !Array.isArray(presence.peopleHere) ||
    !presence.peopleHere.includes(actorId)
  )
    return rejected("Actor must be at this location.");
  return rejected(npcSettlementError);
}
