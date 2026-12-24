// The way there on foot: the sidewalks and crossings people in the city use (the shared nav map),
// from where the player stands to a point. Pure; the trail on the ground is drawn from it.
import { buildNavGraphIndex, findNavPath } from "../../sim/pathfinding";
import { RESERVOIR_NAV_MAP } from "../navMap";

export interface Point { x: number; z: number }
export interface Route { points: Point[]; length: number }

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
/** The heading from one point to another. */
export const away = (from: Point, to: Point) => Math.atan2(to.x - from.x, to.z - from.z);
/** Turn from one heading towards another by at most this much. */
export const turned = (from: number, to: number, most: number) => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, d));
};

const index = buildNavGraphIndex(RESERVOIR_NAV_MAP);
const linked = RESERVOIR_NAV_MAP.nodes.filter((n) => (index.adjacency.get(n.id)?.length ?? 0) > 0);
const nearest = (p: Point) => {
  let best = linked[0], d = Infinity;
  for (const n of linked) {
    const e = (n.x - p.x) ** 2 + (n.z - p.z) ** 2;
    if (e < d) { d = e; best = n; }
  }
  return best;
};

/** Null when the map has no way there. The first point is `from`, the last is `to`. */
export function routeBetween(from: Point, to: Point): Route | null {
  const ids = findNavPath(index, nearest(from).id, nearest(to).id);
  if (!ids) return null;
  const nodes = ids.map((id) => index.nodeById.get(id)!).map(({ x, z }) => ({ x, z }));
  // Join and leave the graph without doubling back to a node that is behind you.
  while (nodes.length > 1 && dist(from, nodes[1]) <= dist(nodes[0], nodes[1])) nodes.shift();
  while (nodes.length > 1 && dist(to, nodes[nodes.length - 2]) <= dist(nodes[nodes.length - 1], nodes[nodes.length - 2])) nodes.pop();
  const points = [{ x: from.x, z: from.z }, ...nodes, { x: to.x, z: to.z }];
  let length = 0;
  for (let i = 1; i < points.length; i++) length += dist(points[i - 1], points[i]);
  return { points, length };
}

/** Evenly spaced steps along a route: where each trail marker lies and which way it points. */
export function stepsAlong(route: Route, first: number, spacing: number, count: number) {
  const out: { x: number; z: number; heading: number }[] = [];
  let next = first, walked = 0;
  for (let i = 1; i < route.points.length && out.length < count; i++) {
    const a = route.points[i - 1], b = route.points[i], d = dist(a, b);
    if (d < 1e-6) continue;
    const heading = Math.atan2(b.x - a.x, b.z - a.z);
    while (next <= walked + d && out.length < count) {
      const t = (next - walked) / d;
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading });
      next += spacing;
    }
    walked += d;
  }
  return out;
}
