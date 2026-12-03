import { propertiesAt } from "../content/properties";
import { locationById } from "../board/locations";
import { DOORS, HOUSES } from "../strip/cityMap";

export const RESERVOIR_LOCATION_IDS = Object.freeze([
  ...new Set(
    [...DOORS, ...HOUSES].flatMap(({ locationId }) =>
      locationId && locationById(locationId)?.zone === "reservoir"
        ? [locationId]
        : [],
    ),
  ),
]);

export const CITY_LOCATION_IDS = Object.freeze([
  ...RESERVOIR_LOCATION_IDS,
  // IDs from SOUTH_DOORS in the Southside map PR (#104). Door placement ships separately.
  "south.church",
  "south.community-center",
  "south.towers",
  "south.rowhouses",
  "south.court",
  "south.the-lot",
  "south.food-mart",
  "south.liquor",
  "south.auto-repair",
  "south.gym",
]);

/** Resolves supported city places using the registry's gameplay links and mapped properties. */
export function resolveReservoirLocation(id: string) {
  const location = CITY_LOCATION_IDS.includes(id) && locationById(id);
  if (!location || (location.zone !== "reservoir" && location.zone !== "south")) {
    return null;
  }
  return {
    id: location.id,
    name: location.name,
    zone: location.zone,
    links: structuredClone(location.links),
    properties: propertiesAt(id).map(({ id, label, street, units }) => ({
      id, label, street,
      targetId: units.length === 1 && units[0].role === "robbery" ? units[0].robberyTargetId : null,
    })),
  };
}
