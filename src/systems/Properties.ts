import { z } from "zod";
import { locationById } from "../board/locations";
import { presenceOf } from "../board/presence";
import { BALANCE } from "../content/balance";
import {
  HOUSING_TERMS,
  propertyDesignation,
  propertyHousehold,
  propertyLabel,
  PROPERTY_PRICES,
  registeredProperty,
  type MarketKind,
} from "../content/properties";
import { reservoirIdentity } from "../content/reservoirResidents";
import { record } from "../core/EventLog";
import {
  cash,
  player,
  type Character,
  type GameState,
} from "../core/GameState";
import { HOUSEHOLDS, PROPERTIES, type PropertyRecord } from "../strip/cityMap";
import { expense } from "./Economy";
import { physicalActionError } from "./Inventory";
import { quannyConversation } from "./QuannyState";

const acquisitionSchema = z.object({
  kind: z.enum(["sale", "rental"]),
  holderId: z.string(),
  paid: z.object({
    clean: z.number().nonnegative(),
    illicit: z.number().nonnegative(),
  }),
  eventId: z.string(),
  /** Rentals: the day the next rent is due, and the day it first went unpaid (warning given). */
  rent: z
    .object({
      dueDay: z.number().int(),
      overdueSince: z.number().int().nullable(),
    })
    .optional(),
});

export const housingSchema = z.object({
  acquisitions: z.record(z.string(), acquisitionSchema),
  residencePropertyId: z.string().nullable(),
});

export type HousingState = z.infer<typeof housingSchema>;
type Designation = ReturnType<typeof propertyDesignation>;

const priceOf = (id: string) => {
  const price = PROPERTY_PRICES[id];
  return price !== undefined && Number.isSafeInteger(price) && price > 0
    ? price
    : null;
};

function entryError(
  state: GameState,
  id: string,
  actor: Character,
  designation: Designation,
): string | null {
  const holding = state.housing.acquisitions[id];
  if (holding || designation.role === "market")
    return holding?.holderId === actor.id
      ? null
      : "Entry requires ownership or tenancy.";
  if (designation.role !== "bando")
    return "This property is closed to regular entry.";
  if (designation.groupId === "blocks") {
    return actor.affiliation === "blocks" ||
      actor.organizationStanding.blocks >= BALANCE.affiliationStanding
      ? null
      : "Entry requires standing with the Blocc Boys.";
  }
  const hasSplashStanding =
    reservoirIdentity(actor).internalSocialGroup === "splash-gang" ||
    propertyHousehold(id)?.residents.some((residentId) => {
      const member = state.characters[residentId];
      return (
        member?.status === "active" &&
        reservoirIdentity(member).internalSocialGroup === "splash-gang" &&
        (member.relationships[actor.id]?.trust ?? 0) >= BALANCE.affiliationTrust
      );
    });
  return hasSplashStanding ? null : "Entry requires standing with Splash Gang.";
}

/** Detached read of one registered house, rowhouse unit, or apartment. */
export function queryProperty(
  state: GameState,
  propertyId: string,
  actorId = state.playerId,
) {
  const physical = registeredProperty(propertyId);
  if (!physical) return null;
  const actor = Object.hasOwn(state.characters, actorId)
    ? state.characters[actorId]
    : undefined;
  const holding = state.housing.acquisitions[propertyId];
  const designation = propertyDesignation(propertyId);
  const reason = actor
    ? entryError(state, propertyId, actor, designation)
    : "Unknown actor.";
  return {
    ...physical,
    label: propertyLabel(physical),
    role: holding ? ("residence" as const) : designation.role,
    ownerId:
      holding?.kind === "sale"
        ? holding.holderId
        : designation.role === "private"
          ? (designation.ownerId ?? null)
          : null,
    tenantId: holding?.kind === "rental" ? holding.holderId : null,
    controllingGroupId:
      designation.role === "bando" ? designation.groupId : null,
    householdId: propertyHousehold(propertyId)?.id ?? null,
    robberyTargetId:
      designation.role === "robbery" ? designation.robberyTargetId : null,
    market:
      designation.role === "market" && !holding
        ? {
            mode:
              designation.market === "sale"
                ? ("sale" as const)
                : ("rent" as const),
            price: priceOf(propertyId),
          }
        : null,
    access: { enter: reason === null, reason },
    playerResidence: state.housing.residencePropertyId === propertyId,
    rent:
      holding?.kind === "rental" && holding.holderId === actorId && holding.rent
        ? {
            amount: priceOf(propertyId),
            dueDay: holding.rent.dueDay,
            overdueSince: holding.rent.overdueSince,
            graceDays: HOUSING_TERMS.rentGraceDays,
          }
        : null,
  };
}

/** Lobby cards display listed apartments and apartments the actor already holds. */
export function queryLobbyUnits(
  state: GameState,
  locationId: string,
  actorId: string,
) {
  return PROPERTIES.filter(
    (p) => p.locationId === locationId && p.kind === "apartment",
  ).flatMap(({ id }) => {
    const property = queryProperty(state, id, actorId)!;
    return property.market ||
      property.ownerId === actorId ||
      property.tenantId === actorId
      ? [property]
      : [];
  });
}

function propertyReference(property: PropertyRecord) {
  const { id: propertyId, locationId, anchorId } = property;
  return { propertyId, locationId, anchorId };
}

/** Authored assignments and current residence. Gemini owns dynamic occupancy and routines. */
export function queryHousingWorld(state: GameState) {
  const id = state.housing.residencePropertyId;
  const home = id === null ? undefined : registeredProperty(id);
  return {
    player: {
      id: state.playerId,
      originalNeighborhood: player(state).home,
      residence: home
        ? {
            ...propertyReference(home),
            zone: locationById(home.locationId)!.zone,
          }
        : null,
    },
    households: HOUSEHOLDS.map(
      ({ id, propertyId, kind, residents, canonResidents }) => ({
        id,
        ...propertyReference(registeredProperty(propertyId)!),
        kind,
        residentIds: [...residents, ...canonResidents],
      }),
    ),
  };
}

export interface PropertySite {
  locationId: string;
  propertyId: string;
}

export type PropertyCommand =
  "buyProperty" | "rentProperty" | "setResidence" | "enterProperty";

function siteError(state: GameState, site: PropertySite, actorId: string) {
  if (actorId !== state.playerId) return "Player property actions only.";
  if (registeredProperty(site.propertyId)?.locationId !== site.locationId)
    return "Choose the exact property.";
  if (presenceOf(state).location !== site.locationId)
    return "Stand at this property first.";
  return (
    physicalActionError(state) ??
    (quannyConversation(state) ? "Finish this conversation first." : null)
  );
}

export function propertyActionError(
  state: GameState,
  site: PropertySite,
  actorId: string,
  command: PropertyCommand,
) {
  const error = siteError(state, site, actorId);
  if (error) return error;
  const id = site.propertyId;
  const designation = propertyDesignation(id);
  const actor = player(state);
  if (command === "enterProperty")
    return entryError(state, id, actor, designation);
  const holding = state.housing.acquisitions[id];
  if (command === "setResidence") {
    if (holding?.holderId !== actorId)
      return "Only a home you own or rent can become your residence.";
    return state.housing.residencePropertyId === id
      ? "This is already your residence."
      : null;
  }
  const kind: MarketKind = command === "buyProperty" ? "sale" : "rental";
  if (designation.role !== "market" || designation.market !== kind || holding)
    return "This property is unavailable for that transaction.";
  const price = priceOf(id);
  if (price === null)
    return kind === "sale"
      ? "The sale price is pending."
      : "The rental rate is pending.";
  return cash(actor) < price ? `You need $${price}.` : null;
}

export function performPropertyAction(
  state: GameState,
  site: PropertySite,
  actorId: string,
  command: PropertyCommand,
) {
  const error = propertyActionError(state, site, actorId, command);
  if (error) return { state, error };
  const physical = registeredProperty(site.propertyId)!;
  if (command === "enterProperty")
    return { state, error: null, propertyEntry: propertyReference(physical) };
  const next = structuredClone(state);
  const label = propertyLabel(physical);
  if (command === "setResidence") {
    record(next, "city", `Moved into ${label}.`, [actorId]);
  } else {
    const kind = command === "buyProperty" ? "sale" : "rental";
    const price = priceOf(physical.id)!;
    const paid = expense(
      next,
      player(next),
      price,
      `${kind === "sale" ? "Residence purchase" : "Residence rental"} · ${label}`,
    )!;
    const event = record(
      next,
      "money",
      `${kind === "sale" ? "Bought" : "Rented"} ${label} for $${price}.`,
      [actorId],
    );
    next.housing.acquisitions[physical.id] = {
      kind,
      holderId: actorId,
      paid,
      eventId: event.id,
      // The first payment covers one rent period.
      ...(kind === "rental"
        ? { rent: { dueDay: next.day + HOUSING_TERMS.rentPeriodDays, overdueSince: null } }
        : {}),
    };
  }
  next.housing.residencePropertyId = physical.id;
  return { state: next, error: null };
}

export function propertyRestError(
  state: GameState,
  site: PropertySite,
  actorId: string,
) {
  return (
    siteError(state, site, actorId) ??
    (state.housing.residencePropertyId === site.propertyId &&
    state.housing.acquisitions[site.propertyId]?.holderId === actorId
      ? null
      : "Rest at your current residence.")
  );
}

/**
 * Ends a holding: a purchase lost or a tenancy ended. Access and the listing follow from the holding
 * (an approved market property is listed again); if it was the player's residence, they are back
 * with family and the neighbourhood rest applies. Foreclosure, seizure and sale call this later.
 */
export function removeHolding(state: GameState, propertyId: string, reason: string) {
  const holding = state.housing.acquisitions[propertyId];
  if (!holding) return false;
  delete state.housing.acquisitions[propertyId];
  if (state.housing.residencePropertyId === propertyId) state.housing.residencePropertyId = null;
  const physical = registeredProperty(propertyId);
  record(state, "city", `${reason} ${physical ? propertyLabel(physical) : propertyId} is no longer yours.`, [holding.holderId]);
  return true;
}

/**
 * Daily rent settlement (called from advanceDay, the game's one daily settlement path). Rent due is
 * paid from the tenant's cash; if they can't pay, a warning is recorded, payment is retried each day,
 * and after HOUSING_TERMS.rentGraceDays the tenancy ends.
 */
export function advanceHousing(state: GameState) {
  for (const [id, holding] of Object.entries(state.housing.acquisitions)) {
    if (holding.kind !== "rental" || !holding.rent || state.day < holding.rent.dueDay) continue;
    const tenant = state.characters[holding.holderId];
    const rent = priceOf(id);
    const physical = registeredProperty(id);
    const label = physical ? propertyLabel(physical) : id;
    if (!tenant || rent === null) continue;
    const paid = expense(state, tenant, rent, `Rent · ${label}`);
    if (paid) {
      record(state, "money", `Paid $${rent} rent for ${label}.`, [tenant.id]);
      holding.rent = { dueDay: holding.rent.dueDay + HOUSING_TERMS.rentPeriodDays, overdueSince: null };
      continue;
    }
    if (holding.rent.overdueSince === null) {
      holding.rent.overdueSince = state.day;
      record(state, "risk", `Rent of $${rent} for ${label} is overdue. Pay within ${HOUSING_TERMS.rentGraceDays} days or lose the apartment.`, [tenant.id]);
    } else if (state.day - holding.rent.overdueSince >= HOUSING_TERMS.rentGraceDays) {
      removeHolding(state, id, "Evicted for unpaid rent:");
    }
  }
}

export function validateHousing(
  state: GameState,
  eventIds: ReadonlySet<string>,
) {
  for (const [id, acquisition] of Object.entries(state.housing.acquisitions)) {
    const paid = acquisition.paid.clean + acquisition.paid.illicit;
    const designation = propertyDesignation(id);
    if (
      !registeredProperty(id) ||
      designation.role !== "market" ||
      designation.market !== acquisition.kind ||
      acquisition.holderId !== state.playerId ||
      !eventIds.has(acquisition.eventId) ||
      !Number.isSafeInteger(paid) ||
      paid <= 0 ||
      (acquisition.kind === "rental") !== !!acquisition.rent
    )
      throw new Error("Save contains an invalid housing acquisition.");
  }
  const current = state.housing.residencePropertyId;
  if (current !== null && !Object.hasOwn(state.housing.acquisitions, current))
    throw new Error("Save contains an invalid player residence.");
}
