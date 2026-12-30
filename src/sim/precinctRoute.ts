// Metres in the shared street grid. Central Precinct fronts the south side of
// the Lil Bit Lane connector. The southern grid joins it along Kirkwood.
import { NORTH_BLOCKS, NORTH_DOORS } from "../strip/northDoors";
import { EAST_GRID, EAST_AVENUES } from "../strip/eastsideMap";
import { DISTRICT_FRAMES, ROAD_WIDTH } from "../strip/cityGeography";

type Point = { x: number; z: number };
export const precinct = NORTH_DOORS.find((d) => d.locationId === "downtown.precinct")!;
const centre = ROAD_WIDTH / 2;
const crossStreets = EAST_GRID.map((r) => r.zn + centre);
const boulevard = crossStreets.find((z) => z > 0 && z < precinct.z)!;
const nawf = DISTRICT_FRAMES.nawf.bounds;
const northBlocks = NORTH_BLOCKS.filter((b) => b.id.startsWith("nawf-"));
const north = [...new Set(northBlocks.filter((b) => b.z1 < nawf.z1).map((b) => b.z1 + centre))];
const northAvenues = [...new Set(northBlocks.filter((b) => b.x1 < nawf.x1).map((b) => b.x1 + centre))];
const south = [150, 198, 246, 294, 342].map((z) => z + centre);
const through = [10.3, 60, 106, 152];
const east = EAST_AVENUES.map((a) => (a.x0 + a.x1) / 2);
const southAvenues = [-59.1, 10.3, ...east];
const avenues = [-59.1, ...through, ...east];
const nearest = (n: number, options: number[]) =>
  options.reduce((a, b) => (Math.abs(a - n) < Math.abs(b - n) ? a : b));
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z);
const lerp = (a: Point, b: Point, t: number) => ({ x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) });

/** Project the pickup onto a road, take a through avenue, then pull up outside the precinct.
 * Clip the corners with quadratic arcs, leaving the car inside the intersection. */
export function routeToPrecinct(start: Point) {
  const upper = start.z < nawf.z1,
    lower = start.z > DISTRICT_FRAMES.south.bounds.z0;
  const z = nearest(start.z, upper ? north : lower ? south : crossStreets);
  const x = nearest(start.x, upper ? northAvenues : lower ? southAvenues : avenues);
  const onAvenue = Math.abs(start.x - x) < Math.abs(start.z - z);
  const west = upper || lower ? -78 : -59.1;
  const pickup = onAvenue ? { x, z: start.z } : { x: Math.max(west, Math.min(302, start.x)), z };
  const points = [pickup];
  // The west end of Lil Bit Lane is fenced off from Baylor. Cross at the next open junction.
  if (!upper && !lower && pickup.x <= -46 && (pickup.z === boulevard || onAvenue)) {
    pickup.x = -59.1;
    const bypass = nearest(
      pickup.z,
      crossStreets.filter((v) => v !== boulevard),
    );
    if (Math.abs(pickup.z - bypass) > 0.1) points.push({ x: pickup.x, z: bypass });
    points.push({ x: 10.3, z: bypass }, { x: 10.3, z: boulevard });
  } else if (pickup.z !== boulevard) {
    // A local avenue can be the nearest pickup without running all the way downtown.
    const avenue = upper ? nearest(x, through) : lower || x === -59.1 ? 10.3 : x;
    if (pickup.x !== avenue) {
      if (onAvenue && pickup.z !== z) points.push({ x, z });
      points.push({ x: avenue, z });
    }
    points.push({ x: avenue, z: boulevard });
  }
  const last = points[points.length - 1];
  const direction = last.x <= precinct.x ? 1 : -1;
  // Stay in the direction of travel on the final approach. Pull to the south curb at the door.
  last.z = boulevard + direction * 1.9;
  if (Math.abs(last.x - precinct.x) > 10) points.push({ x: precinct.x - direction * 8, z: last.z });
  points.push({ x: precinct.x, z: boulevard + 3 });
  const path = [pickup];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1];
    const r = Math.min(3.3, length(a, b) / 2, length(b, c) / 2);
    if (!r) continue;
    const entry = lerp(b, a, r / length(a, b)),
      exit = lerp(b, c, r / length(b, c));
    for (let j = 0; j <= 8; j++) {
      const t = j / 8;
      path.push(lerp(lerp(entry, b, t), lerp(b, exit, t), t));
    }
  }
  path.push(points[points.length - 1]);
  return path;
}

// Cache only road geometry and its speed profile. No campaign references or clocks.
function plan(start: Point) {
  const path = routeToPrecinct(start);
  const spans = path.slice(1).map((b, i) => length(path[i], b));
  const maxSpeed = 13;
  const acceleration = 4;
  const speeds: number[] = path.map((_, i) =>
    i === 0 || i === path.length - 1
      ? 0
      : // The short samples are the turning arcs. Brake before reaching them.
        Math.min(spans[i - 1], spans[i]) < 2
        ? 3.5
        : maxSpeed,
  );
  const reachable = (v: number, d: number) => Math.sqrt(v * v + 2 * acceleration * d);
  for (let i = 1; i < path.length; i++)
    speeds[i] = Math.min(speeds[i], reachable(speeds[i - 1], spans[i - 1]));
  for (let i = path.length - 2; i >= 0; i--)
    speeds[i] = Math.min(speeds[i], reachable(speeds[i + 1], spans[i]));
  const legs = spans.map((distance, i) => {
    const from = path[i],
      to = path[i + 1];
    const v0 = speeds[i],
      v1 = speeds[i + 1];
    const peak = Math.min(maxSpeed, Math.sqrt(acceleration * distance + (v0 * v0 + v1 * v1) / 2));
    const up = (peak - v0) / acceleration,
      down = (peak - v1) / acceleration;
    const cruise = (distance - (up * (v0 + peak)) / 2 - (down * (v1 + peak)) / 2) / peak;
    const duration = up + cruise + down;
    const heading = Math.atan2(to.x - from.x, to.z - from.z);
    function at(t: number) {
      const left = duration - t;
      const travel =
        t < up
          ? v0 * t + (acceleration * t * t) / 2
          : left < down
            ? distance - v1 * left - (acceleration * left * left) / 2
            : (up * (v0 + peak)) / 2 + peak * (t - up);
      return { ...lerp(from, to, travel / distance), heading, arrived: false };
    }
    return { duration, at, heading };
  });
  return { x: start.x, z: start.z, legs, end: path[path.length - 1] };
}
let cached: ReturnType<typeof plan> | undefined;

/** Sample the route by elapsed campaign seconds, so restoring a trip does not repeat boarding. */
export function transportPose(trip: { start: Point; started: number; skipped?: boolean }, at: number) {
  const { start } = trip;
  if (!cached || cached.x !== start.x || cached.z !== start.z) cached = plan(start);
  let elapsed = trip.skipped ? Infinity : Math.max(0, at - trip.started - 1);
  for (const leg of cached.legs) {
    if (elapsed < leg.duration) return leg.at(elapsed);
    elapsed -= leg.duration;
  }
  return { ...cached.end, heading: cached.legs.at(-1)!.heading, arrived: true };
}
