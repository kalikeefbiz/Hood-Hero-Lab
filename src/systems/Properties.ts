import { z } from "zod";
import { presenceOf } from "../board/presence";
import { BALANCE } from "../content/balance";
import {
  cityProperty,
  CITY_PROPERTIES,
  propertyHousehold,
  PROPERTY_PRICES,
  residentialUnit,
  type MarketKind,
  type ResidentialUnit,
} from "../content/properties";
import { reservoirIdentity } from "../content/reservoirResidents";
import { record } from "../core/EventLog";
import {
  cash,
  player,
  type Character,
  type GameState,
} from "../core/GameState";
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
});

export const housingSchema = z.object({
  acquisitions: z.record(z.string(), acquisitionSchema),
  residenceUnitId: z.string().nullable(),
});

export type HousingState = z.infer<typeof housingSchema>;

const priceOf = (unitId: string) => {
  const price = PROPERTY_PRICES[unitId];
  return price !== undefined && Number.isSafeInteger(price) && price > 0
    ? price
    : null;
};

function entryError(
  state: GameState,
  unit: ResidentialUnit,
  actor: Character,
): string | null {
  if (unit.role === "market") {
    return state.housing.acquisitions[unit.id]?.holderId === actor.id
      ? null
      : "Entry requires ownership or tenancy.";
  }
  if (unit.role !== "bando") return "This unit is closed to regular entry.";
  if (unit.groupId === "blocks") {
    return actor.affiliation === "blocks" ||
      actor.organizationStanding.blocks >= BALANCE.affiliationStanding
      ? null
      : "Entry requires standing with the Blocc Boys.";
  }
  const household = propertyHousehold(unit.householdId);
  const hasSplashStanding =
    reservoirIdentity(actor).internalSocialGroup === "splash-gang" ||
    household?.residents.some((id) => {
      const member = state.characters[id];
      return (
        member?.status === "active" &&
        reservoirIdentity(member).internalSocialGroup === "splash-gang" &&
        (member.relationships[actor.id]?.trust ?? 0) >= BALANCE.affiliationTrust
      );
    });
  return hasSplashStanding ? null : "Entry requires standing with Splash Gang.";
}

function unitView(state: GameState, unit: ResidentialUnit, actorId: string) {
  const acquisition = state.housing.acquisitions[unit.id];
  const actor = Object.hasOwn(state.characters, actorId)
    ? state.characters[actorId]
    : undefined;
  return {
    ...unit,
    ownerId:
      unit.role === "private"
        ? (unit.ownerId ?? null)
        : acquisition?.kind === "sale"
          ? acquisition.holderId
          : null,
    tenantId: acquisition?.kind === "rental" ? acquisition.holderId : null,
    listing:
      unit.role === "market" && !acquisition
        ? { kind: unit.market, price: priceOf(unit.id) }
        : null,
    entryError: actor ? entryError(state, unit, actor) : "Unknown actor.",
    isCurrentResidence:
      actorId === state.playerId && state.housing.residenceUnitId === unit.id,
  };
}

/** Detached property read. Entry eligibility here describes access rights; execution also checks presence. */
export function queryProperty(
  state: GameState,
  propertyId: string,
  actorId = state.playerId,
) {
  const property = cityProperty(propertyId);
  return property
    ? {
        ...property,
        role:
          property.units.length === 0
            ? ("scenery" as const)
            : property.defaultUnitId
              ? property.units[0].role
              : ("multi-unit" as const),
        units: property.units.map((unit) => unitView(state, unit, actorId)),
      }
    : null;
}

function residenceReference(unitId: string | null) {
  const registered = unitId ? residentialUnit(unitId) : undefined;
  return registered
    ? {
        unitId: registered.unit.id,
        propertyId: registered.property.id,
        locationId: registered.property.locationId,
        zone: registered.property.zone,
      }
    : null;
}

/** Trusted world projection. Physical anchor resolution and schedules remain with the host/simulation. */
export function queryHousingWorld(state: GameState) {
  const residence = residenceReference(state.housing.residenceUnitId);
  const households = CITY_PROPERTIES.flatMap((property) =>
    property.units.flatMap((unit) => {
      if (!("householdId" in unit) || !unit.householdId) return [];
      const household = propertyHousehold(unit.householdId);
      return [
        {
          id: unit.householdId,
          ...residenceReference(unit.id)!,
          kind: household?.kind ?? ("family" as const),
          residentIds: [
            ...(household?.residents ?? []),
            ...(household?.canonResidents ?? []),
          ],
        },
      ];
    }),
  );
  if (residence)
    households.push({
      id: "household.player",
      ...residence,
      kind: "shared",
      residentIds: [state.playerId],
    });
  return {
    player: {
      id: state.playerId,
      originalNeighborhood: player(state).home,
      residence,
    },
    households,
  };
}

export interface PropertySite {
  locationId: string;
  propertyId: string;
  unitId: string;
}
export type PropertyCommand =
  "buyProperty" | "rentProperty" | "setResidence" | "enterProperty";

function siteError(state: GameState, site: PropertySite, actorId: string) {
  if (actorId !== state.playerId) return "Player property actions only.";
  const registered = residentialUnit(site.unitId);
  if (
    !registered ||
    registered.property.id !== site.propertyId ||
    registered.property.locationId !== site.locationId
  )
    return "Choose the exact property and unit.";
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
  const { unit } = residentialUnit(site.unitId)!;
  const actor = player(state);
  if (command === "enterProperty") return entryError(state, unit, actor);
  if (command === "setResidence") {
    if (
      unit.role !== "market" ||
      state.housing.acquisitions[site.unitId]?.holderId !== actorId
    )
      return "Only a home you own or rent can become your residence.";
    return state.housing.residenceUnitId === site.unitId
      ? "This is already your residence."
      : null;
  }
  const kind: MarketKind = command === "buyProperty" ? "sale" : "rental";
  if (
    unit.role !== "market" ||
    unit.market !== kind ||
    Object.hasOwn(state.housing.acquisitions, unit.id)
  )
    return "This unit is unavailable for that transaction.";
  const price = priceOf(unit.id);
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
  // The host presents the interior after an authorization. Physical movement remains host-owned.
  if (command === "enterProperty")
    return { state, error: null, propertyEntry: { ...site } };
  const next = structuredClone(state);
  const { unit } = residentialUnit(site.unitId)!;
  if (command === "setResidence") {
    record(next, "city", `Moved into ${unit.label}.`, [actorId]);
  } else {
    const kind = command === "buyProperty" ? "sale" : "rental";
    const price = priceOf(unit.id)!;
    const paid = expense(
      next,
      player(next),
      price,
      `${kind === "sale" ? "Residence purchase" : "Residence rental"} · ${unit.label}`,
    )!;
    const event = record(
      next,
      "money",
      `${kind === "sale" ? "Bought" : "Rented"} ${unit.label} for $${price}.`,
      [actorId],
    );
    next.housing.acquisitions[unit.id] = {
      kind,
      holderId: actorId,
      paid,
      eventId: event.id,
    };
  }
  next.housing.residenceUnitId = site.unitId;
  return { state: next, error: null };
}

export function propertyRestError(
  state: GameState,
  site: PropertySite,
  actorId: string,
) {
  return (
    siteError(state, site, actorId) ??
    (state.housing.residenceUnitId === site.unitId &&
    state.housing.acquisitions[site.unitId]?.holderId === actorId
      ? null
      : "Rest at your current residence.")
  );
}

export function validateHousing(
  state: GameState,
  eventIds: ReadonlySet<string>,
) {
  for (const [unitId, acquisition] of Object.entries(
    state.housing.acquisitions,
  )) {
    const unit = residentialUnit(unitId)?.unit;
    const paid = acquisition.paid.clean + acquisition.paid.illicit;
    if (
      unit?.role !== "market" ||
      unit.market !== acquisition.kind ||
      acquisition.holderId !== state.playerId ||
      !eventIds.has(acquisition.eventId) ||
      !Number.isSafeInteger(paid) ||
      paid <= 0
    )
      throw new Error("Save contains an invalid housing acquisition.");
  }
  const current = state.housing.residenceUnitId;
  if (current !== null && !Object.hasOwn(state.housing.acquisitions, current))
    throw new Error("Save contains an invalid player residence.");
}
