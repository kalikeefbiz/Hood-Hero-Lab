import { HOUSES, HOUSEHOLDS, PROPERTIES, type PropertyRecord } from "../strip/cityMap";
import { EAST_HOMES } from "../strip/eastsideMap";

export type PropertyGroup = "blocks" | "splash-gang";
export type MarketKind = "sale" | "rental";

export const TOWERS_APARTMENT_ID = "south-tower-a-0201";
export const PRIVATE_ROWHOUSE_ID = "south-row-04";

const rioProperties = EAST_HOMES.flatMap(({ id, street, locationId }): PropertyRecord[] =>
  locationId === "rio.homes"
    ? [{ id, kind: "house", building: id, street, locationId, anchorId: id }]
    : [],
);
const propertiesById = new Map(
  [...PROPERTIES, ...rioProperties].map((property) => [property.id, property]),
);
const housesById = new Map([...HOUSES, ...EAST_HOMES].map((house) => [house.id, house]));
const householdsByProperty = new Map(
  HOUSEHOLDS.map((household) => [household.propertyId, household]),
);

export const registeredProperty = (id: string) => propertiesById.get(id);
export const propertyHousehold = (id: string) => householdsByProperty.get(id);

type Designation =
  | { role: "scenery" }
  | { role: "private"; ownerId?: string }
  | { role: "market"; market: MarketKind }
  | { role: "bando"; groupId: PropertyGroup }
  | { role: "robbery"; robberyTargetId: string };

const designations = new Map<string, Designation>([
  ["res-home-07", { role: "market", market: "sale" }],
  ["res-home-10", { role: "market", market: "sale" }],
  [TOWERS_APARTMENT_ID, { role: "market", market: "rental" }],
  ["res-home-03", { role: "bando", groupId: "splash-gang" }],
  ["res-home-05", { role: "bando", groupId: "blocks" }],
  ["res-home-15", { role: "bando", groupId: "blocks" }],
  ["res-home-04", { role: "private", ownerId: "mr-lewis" }],
  ["res-home-16", { role: "private", ownerId: "miss-pat" }],
  ["res-home-13", { role: "private" }],
  ["res-home-14", { role: "private" }],
  [PRIVATE_ROWHOUSE_ID, { role: "private" }],
  ["rio-home-01", { role: "robbery", robberyTargetId: "home.rio.1" }],
  ["rio-home-02", { role: "robbery", robberyTargetId: "home.rio.2" }],
  ["rio-home-03", { role: "robbery", robberyTargetId: "home.rio.3" }],
  ["rio-home-04", { role: "private" }],
  ["rio-home-05", { role: "private" }],
  ["rio-home-06", { role: "private" }],
]);

export function propertyDesignation(id: string): Designation {
  const designation = designations.get(id);
  if (designation) return designation;
  const target = housesById.get(id)?.targetId;
  return target
    ? { role: "robbery", robberyTargetId: target }
    : { role: "scenery" };
}

export function propertyLabel(property: PropertyRecord) {
  return (
    housesById.get(property.id)?.label ??
    `Tower ${property.building.endsWith("-a") ? "A" : "B"}, apartment ${property.floor}${property.unit}`
  );
}

/** Mapped house identities and gameplay targets, without geometry. */
export function housesAtLocation(locationId: string) {
  return Array.from(housesById.values())
    .filter((house) => house.locationId === locationId)
    .map(({ id, label, street, targetId }) => {
      const designation = designations.get(id);
      return {
        id, label, street,
        targetId: designation?.role === "robbery" ? designation.robberyTargetId : targetId,
      };
    });
}

/**
 * Housing economy, in one place (owner decision 2026-12-04: provisional balancing values, not canon).
 * Sale price for a house; rent per billing period for a rental. An absent amount disables payment.
 */
export const PROPERTY_PRICES: Readonly<Partial<Record<string, number>>> = {
  "res-home-07": 145_000, // Reservoir: dark house on Kirkwood St by Lil Jay's
  "res-home-10": 120_000, // Reservoir: dark house on Dirty Money Dr
  [TOWERS_APARTMENT_ID]: 850, // Southside Towers apartment 2A, per in-game month
};

/** Rental terms (provisional, for later balancing; docs/PROPERTY_RESIDENCE_BRIEF.md). */
export const HOUSING_TERMS = Object.freeze({
  /** One in-game month of rent covers this many game days. */
  rentPeriodDays: 30,
  /** Days of unpaid rent after the warning before the tenancy ends. */
  rentGraceDays: 7,
});
