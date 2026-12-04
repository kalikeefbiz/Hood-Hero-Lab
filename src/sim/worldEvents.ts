import type { ZoneId } from "../core/GameState";
import type { GangWorldView } from "../systems/gang";
import { doorNodeId } from "./derivedNavMap";
import type { DisturbanceEvent, NavMap, WorldEventReaction } from "./types";

const MAX_SEEN_IDS = 400;
const MAX_REACTIONS = 60;

export interface ConsumedWorldEvents {
  disturbances: Omit<DisturbanceEvent, "id">[];
  reactions: WorldEventReaction[];
}

/**
 * Consumes Codex's structured `worldEvents` feed from `queryGangWorld`:
 * - Deduplicates by `event.id` AND causal `event.world.sourceEventId` so chained
 *   outcomes (e.g. assault -> injury -> arrest) do not trigger duplicate disturbances.
 * - Spawns bounded spatial disturbances ONLY when `event.world.locationId` maps to a
 *   verified node in `navMap`.
 * - Records regional (`zone`-only) events without inventing a physical `(x, z)` location.
 */
export class WorldEventTracker {
  private lastEventCursor: string | null = null;
  private readonly seenEventIds = new Set<string>();
  private readonly seenEventOrder: string[] = [];
  private readonly reactedSourceIds = new Set<string>();
  private readonly reactedSourceOrder: string[] = [];
  private readonly reactions: WorldEventReaction[] = [];

  getCursor(): string | null {
    return this.lastEventCursor;
  }

  getReactions(): readonly WorldEventReaction[] {
    return this.reactions;
  }

  private rememberEventId(id: string): void {
    if (this.seenEventIds.has(id)) return;
    this.seenEventIds.add(id);
    this.seenEventOrder.push(id);
    if (this.seenEventOrder.length > MAX_SEEN_IDS) {
      const oldest = this.seenEventOrder.shift();
      if (oldest) this.seenEventIds.delete(oldest);
    }
  }

  private rememberSourceId(sourceId: string): void {
    if (this.reactedSourceIds.has(sourceId)) return;
    this.reactedSourceIds.add(sourceId);
    this.reactedSourceOrder.push(sourceId);
    if (this.reactedSourceOrder.length > MAX_SEEN_IDS) {
      const oldest = this.reactedSourceOrder.shift();
      if (oldest) this.reactedSourceIds.delete(oldest);
    }
  }

  consume(
    world: Pick<GangWorldView, "worldEvents" | "eventCursor" | "time">,
    navMap: NavMap,
    hood: ZoneId,
  ): ConsumedWorldEvents {
    const disturbances: Omit<DisturbanceEvent, "id">[] = [];
    const newReactions: WorldEventReaction[] = [];

    if (world.eventCursor) {
      this.lastEventCursor = world.eventCursor;
    }

    const nodeByLocation = new Map<string, { x: number; z: number }>();
    for (const node of navMap.nodes) {
      if (node.locationId && !nodeByLocation.has(node.locationId)) {
        nodeByLocation.set(node.locationId, { x: node.x, z: node.z });
      }
      if (node.id.startsWith("door:") && node.locationId) {
        nodeByLocation.set(node.locationId, { x: node.x, z: node.z });
      }
    }

    for (const ev of world.worldEvents) {
      if (this.seenEventIds.has(ev.id)) continue;
      this.rememberEventId(ev.id);

      const details = ev.world;
      if (!details) continue;

      // Deduplicate causal chains so follow-up injury/custody events don't re-trigger disturbances.
      const causalKey = details.sourceEventId ?? ev.id;
      const alreadyReactedToCause =
        details.sourceEventId !== undefined && this.reactedSourceIds.has(details.sourceEventId);

      // Ignore events outside this hood when zone is explicitly specified.
      if (details.zone && details.zone !== hood) continue;

      const isDisturbanceKind =
        details.kind === "disturbance" ||
        details.kind === "violence" ||
        details.kind === "crime";

      // Spatial reaction ONLY when a verified mapped locationId exists on this navMap.
      const locatedCoords = details.locationId
        ? nodeByLocation.get(details.locationId) ??
          navMap.nodes.find((n) => n.id === doorNodeId(details.locationId!))
        : undefined;

      if (locatedCoords && isDisturbanceKind && !alreadyReactedToCause && !details.suppressLocalCommotion) {
        this.rememberSourceId(causalKey);
        const disturbanceId = `wev-${ev.id}`;
        const kind: DisturbanceEvent["kind"] =
          details.kind === "violence"
            ? "commotion"
            : details.kind === "crime"
              ? "siren"
              : "argument";
        disturbances.push({
          kind,
          x: locatedCoords.x,
          z: locatedCoords.z,
          radius: details.kind === "violence" ? 14 : 10,
          remainingSec: details.kind === "violence" ? 12 : 8,
          label: ev.title ?? `Neighborhood ${details.kind}`,
        });
        const reaction: WorldEventReaction = {
          eventId: ev.id,
          sourceEventId: details.sourceEventId,
          kind: details.kind,
          scope: "located",
          zone: details.zone ?? hood,
          locationId: details.locationId,
          appliedDay: world.time.day,
          appliedMinute: Number(world.time.minuteOfDay.toFixed(2)),
          disturbanceId,
        };
        newReactions.push(reaction);
        this.reactions.push(reaction);
      } else if (details.zone === hood) {
        // Regional / zone-only event: record without fabricating physical coordinates.
        const reaction: WorldEventReaction = {
          eventId: ev.id,
          sourceEventId: details.sourceEventId,
          kind: details.kind,
          scope: "regional",
          zone: details.zone,
          locationId: details.locationId,
          appliedDay: world.time.day,
          appliedMinute: Number(world.time.minuteOfDay.toFixed(2)),
        };
        newReactions.push(reaction);
        this.reactions.push(reaction);
      }
    }

    if (this.reactions.length > MAX_REACTIONS) {
      this.reactions.splice(0, this.reactions.length - MAX_REACTIONS);
    }

    return { disturbances, reactions: newReactions };
  }
}
