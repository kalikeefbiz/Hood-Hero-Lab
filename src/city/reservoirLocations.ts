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
  "rio.bodega",
  "rio.liquor",
  "rio.auto",
  "rio.taqueria",
  "rio.angels-mural",
  "rio.courtyard",
  "rio.mission",
]);

/** Resolves supported city places using the registry's gameplay links and mapped properties. */
export function resolveReservoirLocation(id: string) {
  const location = CITY_LOCATION_IDS.includes(id) && locationById(id);
  if (!location) {
    return null;
  }
  return {
    id: location.id,
    name: location.name,
    zone: location.zone,
    links: structuredClone(location.links),
    properties: HOUSES.filter((home) => home.locationId === id).map(
      ({ id, label, street, targetId }) => ({ id, label, street, targetId }),
    ),
  };
}
