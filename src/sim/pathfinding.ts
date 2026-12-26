import type { NavEdge, NavMap, NavNode } from "./types";

export interface NavGraphIndex {
  nodeById: Map<string, NavNode>;
  adjacency: Map<string, { to: string; edge: NavEdge }[]>;
  /** Connected-component ID per node for O(1) baseline reachability checks. */
  componentByNodeId: Map<string, number>;
}

export function buildNavGraphIndex(navMap: NavMap): NavGraphIndex {
  const nodeById = new Map<string, NavNode>();
  const adjacency = new Map<string, { to: string; edge: NavEdge }[]>();

  for (const node of navMap.nodes) {
    nodeById.set(node.id, node);
    adjacency.set(node.id, []);
  }

  for (const edge of navMap.edges) {
    if (!nodeById.has(edge.from) || !nodeById.has(edge.to)) continue;
    adjacency.get(edge.from)!.push({ to: edge.to, edge });
    if (edge.bidirectional !== false) {
      adjacency.get(edge.to)!.push({ to: edge.from, edge });
    }
  }

  // Deterministic neighbor ordering.
  for (const list of adjacency.values()) {
    list.sort((a, b) => a.to.localeCompare(b.to));
  }

  // Precompute connected components for fast O(1) reachability checks.
  const componentByNodeId = new Map<string, number>();
  let nextComp = 0;
  for (const node of navMap.nodes) {
    if (componentByNodeId.has(node.id)) continue;
    const compId = nextComp++;
    const stack = [node.id];
    componentByNodeId.set(node.id, compId);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      for (const { to } of adjacency.get(cur) ?? []) {
        if (!componentByNodeId.has(to)) {
          componentByNodeId.set(to, compId);
          stack.push(to);
        }
      }
    }
  }

  return { nodeById, adjacency, componentByNodeId };
}

export type EdgeCostModifier = (
  edge: NavEdge,
  fromNode: NavNode,
  toNode: NavNode,
) => number;

/** Fast deterministic 32-bit hash for corridor-level route preference jitter. */
function hashStr32(seed: number, text: string): number {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/**
 * Creates a deterministic, admissible-safe (>= 1.0) per-corridor edge multiplier for a single
 * person/trip. Hashing by street corridor (street + side) rather than per-8m-edge prevents variance
 * from averaging out over long blocks, so two people on the same trip naturally pick different
 * parallel sidewalks or corners instead of leaving identical ant trails.
 */
export function createPersonalRouteModifier(
  seed: number,
  jitter = 0.34,
): EdgeCostModifier {
  const clamped = Math.max(0, Math.min(0.65, jitter));
  return (edge, fromNode, toNode) => {
    if (edge.kind === "approach") return 1;
    const dx = Math.abs(toNode.x - fromNode.x);
    const dz = Math.abs(toNode.z - fromNode.z);
    // Hash by entire parallel sidewalk/avenue corridor so north vs south or west vs east
    // receives one consistent personal preference for this trip instead of averaging out.
    const corridorKey =
      edge.kind === "crosswalk"
        ? `cw:${Math.round((fromNode.x + toNode.x) * 0.25)},${Math.round((fromNode.z + toNode.z) * 0.25)}`
        : dx >= dz
          ? `x:${Math.round((fromNode.z + toNode.z) * 0.5)}`
          : `z:${Math.round((fromNode.x + toNode.x) * 0.5)}`;
    const u = hashStr32(seed, corridorKey) / 0xffffffff;
    return 1 + u * clamped;
  };
}

/**
 * Deterministic A* pathfinder over `NavMap`.
 * Respects `blockedNodes`, optional `nodeCostPredicate` (returning `Infinity` to prohibit
 * transit through hostile or ineligible territory), and optional `edgeCostModifier` (>= 1.0)
 * for per-person route diversity.
 */
export function findNavPath(
  index: NavGraphIndex,
  startId: string,
  goalId: string,
  blockedNodes?: ReadonlySet<string>,
  nodeCostPredicate?: (node: NavNode) => number,
  edgeCostModifier?: EdgeCostModifier,
): string[] | null {
  if (!index.nodeById.has(startId) || !index.nodeById.has(goalId)) return null;
  if (index.componentByNodeId.get(startId) !== index.componentByNodeId.get(goalId)) return null;
  if (blockedNodes?.has(goalId)) return null;
  const goal = index.nodeById.get(goalId)!;
  if (nodeCostPredicate && !Number.isFinite(nodeCostPredicate(goal))) return null;
  if (startId === goalId) return [startId];

  const heuristic = (id: string): number => {
    const n = index.nodeById.get(id)!;
    return Math.hypot(goal.x - n.x, goal.z - n.z);
  };

  const open = new Set<string>([startId]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startId, 0]]);
  const fScore = new Map<string, number>([[startId, heuristic(startId)]]);

  while (open.size > 0) {
    let current: string | null = null;
    let bestF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF - 1e-9 || (Math.abs(f - bestF) <= 1e-9 && current !== null && id < current)) {
        bestF = f;
        current = id;
      }
    }
    if (!current) break;
    if (current === goalId) {
      const path: string[] = [current];
      let cur = current;
      while (cameFrom.has(cur)) {
        cur = cameFrom.get(cur)!;
        path.push(cur);
      }
      path.reverse();
      return path;
    }

    open.delete(current);
    const curG = gScore.get(current) ?? Infinity;
    const curNode = index.nodeById.get(current)!;
    const neighbors = index.adjacency.get(current) ?? [];

    for (const { to, edge } of neighbors) {
      if (blockedNodes?.has(to) && to !== startId) continue;
      const toNode = index.nodeById.get(to);
      if (!toNode) continue;
      let costMultiplier = 1;
      if (nodeCostPredicate && to !== startId) {
        costMultiplier = nodeCostPredicate(toNode);
        if (!Number.isFinite(costMultiplier) || costMultiplier <= 0) continue;
      }
      if (edgeCostModifier) {
        const em = edgeCostModifier(edge, curNode, toNode);
        if (!Number.isFinite(em) || em <= 0) continue;
        costMultiplier *= em;
      }
      const tentativeG = curG + edge.cost * costMultiplier;
      if (tentativeG + 1e-9 < (gScore.get(to) ?? Infinity)) {
        cameFrom.set(to, current);
        gScore.set(to, tentativeG);
        fScore.set(to, tentativeG + heuristic(to));
        open.add(to);
      }
    }
  }

  return null;
}

/** Nodes with at least one edge, per map (an unconnected node is never a usable start). */
const connectedCache = new WeakMap<NavMap, Set<string>>();
function connectedNodes(navMap: NavMap): Set<string> {
  let set = connectedCache.get(navMap);
  if (!set) {
    set = new Set<string>();
    for (const e of navMap.edges) { set.add(e.from); set.add(e.to); }
    connectedCache.set(navMap, set);
  }
  return set;
}

export function findNearestNavNode(
  navMap: NavMap,
  x: number,
  z: number,
  blockedNodes?: ReadonlySet<string>,
): NavNode | null {
  const connected = connectedNodes(navMap);
  let best: NavNode | null = null;
  let bestDist = Infinity;
  for (const node of navMap.nodes) {
    if (blockedNodes?.has(node.id) || !connected.has(node.id)) continue;
    const d = Math.hypot(node.x - x, node.z - z);
    if (d < bestDist - 1e-9 || (Math.abs(d - bestDist) <= 1e-9 && best && node.id < best.id)) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}
