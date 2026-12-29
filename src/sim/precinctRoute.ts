// Metres in the shared street grid. Central Precinct fronts the south side of
// the Lil Bit Lane connector. The southern grid joins it along Kirkwood.
import { NORTH_BLOCKS, NORTH_DOORS } from "../strip/northDoors";
import { EAST_GRID, EAST_AVENUES } from "../strip/eastsideMap";
import { ROAD_WIDTH } from "../strip/cityGeography";

type Point = { x: number; z: number };
export const precinct = NORTH_DOORS.find((d) => d.locationId === "downtown.precinct")!;
const centre = ROAD_WIDTH / 2;
const crossStreets = EAST_GRID.map((r) => r.zn + centre);
const boulevard = crossStreets.find((z) => z > 0 && z < precinct.z)!;
const north = [
  ...new Set(NORTH_BLOCKS.filter((b) => b.id.startsWith("nawf") && b.z1 < -118).map((b) => b.z1 + centre)),
];
const south = [150, 198, 246, 294, 342].map((z) => z + centre);
const nearest = (n: number, options: number[]) =>
  options.reduce((a, b) => (Math.abs(a - n) < Math.abs(b - n) ? a : b));
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z);
const lerp = (a: Point, b: Point, t: number) => ({ x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) });

/** Project the pickup onto a road, take a through avenue, then pull up outside the precinct.
 * Clip the corners with quadratic arcs, leaving the car inside the intersection. */
export function routeToPrecinct(start: Point) {
  const upper = start.z < -118,
    lower = start.z > 112;
  const z = nearest(start.z, upper ? north : lower ? south : crossStreets);
  const x = upper
    ? 106
    : lower
      ? 10.3
      : nearest(start.x, [-59.1, 10.3, 60, 106, 152, ...EAST_AVENUES.map((a) => (a.x0 + a.x1) / 2)]);
  const pickup = Math.abs(start.x - x) < Math.abs(start.z - z) ? { x, z: start.z } : { x: start.x, z };
  const points = [pickup];
  if (pickup.z !== boulevard) {
    if (pickup.x !== x) points.push({ x, z });
    points.push({ x, z: boulevard });
  }
  const end = { x: precinct.x, z: boulevard + 2 };
  const last = points[points.length - 1];
  if (Math.abs(last.x - end.x) > 8) points.push({ x: end.x + Math.sign(last.x - end.x) * 6, z: boulevard });
  points.push(end);
  const path = [pickup];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1];
    const r = Math.min(3, length(a, b) / 2, length(b, c) / 2);
    if (!r) continue;
    const entry = lerp(b, a, r / length(a, b)),
      exit = lerp(b, c, r / length(b, c));
    for (let j = 0; j <= 8; j++) {
      const t = j / 8;
      path.push(lerp(lerp(entry, b, t), lerp(b, exit, t), t));
    }
  }
  path.push(end);
  return path;
}

/** Campaign seconds only. A short boarding pause, acceleration, cruise and braking.
 * Recomputing from the start avoids accumulating differences across saves or frame rates. */
export function transportPose(trip: { start: Point; started: number }, at: number) {
  const path = routeToPrecinct(trip.start);
  const distance = path.reduce((s, p, i) => (i ? s + length(path[i - 1], p) : 0), 0);
  const speed = Math.min(13, Math.sqrt(distance * 5));
  const ramp = speed / 5;
  const duration = distance / speed + ramp;
  const elapsed = Math.max(0, at - trip.started - 1);
  const arrived = elapsed >= duration;
  let remaining = arrived
    ? distance
    : elapsed < ramp
      ? 2.5 * elapsed ** 2
      : elapsed > duration - ramp
        ? distance - 2.5 * (duration - elapsed) ** 2
        : speed * (elapsed - ramp / 2);
  for (let i = 1; ; i++) {
    const a = path[i - 1],
      b = path[i],
      d = length(a, b);
    if (remaining <= d || i === path.length - 1)
      return {
        ...lerp(a, b, arrived ? 1 : Math.min(1, remaining / d)),
        heading: Math.atan2(b.x - a.x, b.z - a.z),
        arrived,
      };
    remaining -= d;
  }
}
