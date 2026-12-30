// A train stop in every hood. The Nawf's is the platform on the El (art/streets/elevated.py); the other six are the
// station houses art/streets/stations.py builds. For people on the street (G6): the player can't ride, and these are
// not in cityMap's DOORS.
import type { GeoDistrictId } from "./cityGeography";
import type { Placed } from "./layout";
import data from "./generated/stations.json";

export interface Station {
  id: string;
  hood: GeoDistrictId;
  name: string;
  /** Its id in the street simulation's list of places and on the walking map. */
  placeId: string;
  /** Where people stand before they go in; on the platform for Nawf Ave. */
  x: number;
  z: number;
  /** People go in and out through its doors. Nawf Ave is open: they wait up on the platform. */
  house: { door: [x: number, z: number]; facing: number } | null;
}

export const STATION_HOUSES = (data as unknown as {
  id: string; hood: GeoDistrictId; name: string; street: string; asset: Placed;
  walls: { id: string; x0: number; x1: number; z0: number; z1: number; top: number }[];
  lamps: [number, number, number][]; door: [number, number]; front: [number, number]; facing: number;
}[]);

export const STATIONS: readonly Station[] = [
  { id: "nawf", hood: "nawf", name: "Nawf Ave", placeId: "nspot:nawf-1-3-spot-0", x: 89.3, z: -308.98, house: null },
  ...STATION_HOUSES.map((s) => ({ id: s.id, hood: s.hood, name: s.name, placeId: `station:${s.id}`, x: s.front[0], z: s.front[1], house: { door: s.door, facing: s.facing } })),
];
export const stationOf = (placeId: string | undefined | null): Station | undefined => (placeId ? STATIONS.find((s) => s.placeId === placeId) : undefined);
