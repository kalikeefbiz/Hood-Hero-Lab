import { HOUSES, HOUSEHOLDS } from "../strip/cityMap";
import type { ZoneId } from "../core/GameState";

export type PropertyGroup = "blocks" | "splash-gang";
export type MarketKind = "sale" | "rental";

interface UnitIdentity {
  id: string;
  label: string;
}
export type ResidentialUnit = UnitIdentity &
  (
    | { role: "market"; market: MarketKind }
    | { role: "private"; householdId?: string; ownerId?: string }
    | { role: "bando"; groupId: PropertyGroup; householdId: string }
    | { role: "robbery"; robberyTargetId: string }
  );
export interface CityProperty {
  id: string;
  locationId: string;
  zone: ZoneId;
  label: string;
  street?: string;
  /** Only standalone houses can select a unit implicitly at the property anchor. */
  defaultUnitId?: string;
  units: readonly ResidentialUnit[];
}

const saleHouses = new Set(["res-home-07", "res-home-10"]);
const householdsByProperty = new Map(
  HOUSEHOLDS.map((household) => [household.propertyId, household]),
);
const privateOwners: Readonly<Record<string, string>> = {
  "household.lewis": "mr-lewis",
  "household.pat": "miss-pat",
};

function reservoirUnit(
  house: (typeof HOUSES)[number],
): ResidentialUnit | undefined {
  const { id, label, targetId } = house;
  const household = householdsByProperty.get(id);
  if (household?.kind === "bando")
    return {
      id,
      label,
      role: "bando",
      householdId: household.id,
      groupId:
        household.id === "household.splash-gang" ? "splash-gang" : "blocks",
    };
  if (household)
    return {
      id,
      label,
      role: "private",
      householdId: household.id,
      ownerId: privateOwners[household.id],
    };
  if (targetId)
    return { id, label, role: "robbery", robberyTargetId: targetId };
  if (saleHouses.has(id)) return { id, label, role: "market", market: "sale" };
  return undefined;
}

export const TOWERS_APARTMENT_ID = "south.towers.apartment-01";
export const PRIVATE_ROWHOUSE_ID = "south.rowhouses.private-01";
const southRobberyUnits = ["home.south.1", "home.south.2", "home.south.3"];

export const CITY_PROPERTIES: readonly CityProperty[] = [
  ...HOUSES.filter((house) => house.locationId === "reservoir.homes").map(
    (house): CityProperty => {
      const unit = reservoirUnit(house);
      return {
        id: house.id,
        locationId: "reservoir.homes",
        zone: "reservoir",
        label: house.label,
        street: house.street,
        defaultUnitId: unit?.id,
        units: unit ? [unit] : [],
      };
    },
  ),
  {
    id: "south.towers",
    locationId: "south.towers",
    zone: "south",
    label: "Southside Towers",
    units: [
      {
        id: TOWERS_APARTMENT_ID,
        label: "Southside Towers apartment",
        role: "market",
        market: "rental",
      },
    ],
  },
  {
    id: "south.rowhouses",
    locationId: "south.rowhouses",
    zone: "south",
    label: "Southside Rowhouses",
    units: [
      ...southRobberyUnits.map((id, index): ResidentialUnit => ({
        id,
        label: `Southside rowhouse ${index + 1}`,
        role: "robbery",
        robberyTargetId: id,
      })),
      {
        id: PRIVATE_ROWHOUSE_ID,
        label: "Private Southside rowhouse",
        role: "private",
        householdId: "household.south-rowhouses",
      },
    ],
  },
];

const propertiesById = new Map(
  CITY_PROPERTIES.map((property) => [property.id, property]),
);
const unitsById = new Map(
  CITY_PROPERTIES.flatMap((property) =>
    property.units.map((unit) => [unit.id, { property, unit }] as const),
  ),
);

export const cityProperty = (id: string) => propertiesById.get(id);
export const residentialUnit = (id: string) => unitsById.get(id);
export const propertiesAt = (locationId: string) =>
  CITY_PROPERTIES.filter((property) => property.locationId === locationId);

export function propertyHousehold(householdId: string) {
  return HOUSEHOLDS.find(({ id }) => id === householdId);
}

/** Authored unit amounts. Absent entries remain visible listings with payment disabled. */
export const PROPERTY_PRICES: Readonly<Partial<Record<string, number>>> = {};
