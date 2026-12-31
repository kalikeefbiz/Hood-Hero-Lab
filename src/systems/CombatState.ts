import { z } from "zod";
import type { GameState } from "../core/GameState";
import { CYCLE_MS } from "../content/worldClock";

export const COMBAT_MS = { min: 10_000, default: 30_000, max: 45_000 };
const id = z.string().min(1);
const time = z.number().nonnegative();
const zone = z.enum(["downtown", "rio", "south", "reservoir", "nawf"]);

export const combatSchema = z.object({
  encounters: z.array(
    z.object({
      id,
      requestId: id,
      mode: z.enum(["offensive", "defensive"]),
      zone,
      locationId: id.optional(),
      attackers: z.array(id).min(1),
      defenders: z.array(id).min(1),
      startedAt: time,
      durationMs: z.number().int().min(COMBAT_MS.min).max(COMBAT_MS.max),
      actions: z.array(
        z.object({
          id,
          actorId: id,
          at: time,
          kind: z.enum(["fire", "reload"]),
          /** Where a round landed and what it took off them. */
          hit: z.object({ on: id, zone: z.enum(["body", "head"]), damage: z.number().int().min(0).max(100) }).optional(),
          eventId: id,
        }),
      ),
      outcome: z
        .object({
          reason: z.enum([
            "expired",
            "objective",
            "separated",
            "unavailable",
            "campaign-ended",
          ]),
          achieved: z.boolean(),
          at: time,
          eventId: id,
        })
        .optional(),
    }),
  ),
});

export type CombatState = z.infer<typeof combatSchema>;
export type CombatEncounter = CombatState["encounters"][number];

/** What somebody has left in this shootout, 100 to 0. */
export const healthIn = (e: Pick<CombatEncounter, "actions">, who: string) =>
  Math.max(0, 100 - e.actions.reduce((n, a) => n + (a.hit?.on === who ? a.hit.damage : 0), 0));

export const combatTime = (s: Pick<GameState, "day" | "cycleElapsedMs">) =>
  s.day * CYCLE_MS + s.cycleElapsedMs;

export function combatEngaged(s: GameState, actorId: string) {
  return !!s.combat?.encounters.some(
    (e) =>
      !e.outcome &&
      combatTime(s) < e.startedAt + e.durationMs &&
      (e.attackers.includes(actorId) || e.defenders.includes(actorId)),
  );
}

export function validateCombatReferences(s: GameState) {
  const encounters = s.combat?.encounters;
  if (!encounters) return;
  const events = new Map(s.events.map((e) => [e.id, e]));
  const occupied = new Set<string>();
  const now = combatTime(s);
  const unique = (ids: string[]) => new Set(ids).size === ids.length;
  if (
    !unique(encounters.map((e) => e.id)) ||
    !unique(encounters.map((e) => e.requestId)) ||
    encounters.some((e) => {
      const ids = [...e.attackers, ...e.defenders],
        start = events.get(e.id);
      const linked = (id: string) =>
        events.get(id)?.world?.sourceEventId === e.id;
      if (!e.outcome) {
        if (
          now >= e.startedAt + e.durationMs ||
          ids.some((id) => occupied.has(id))
        )
          return true;
        ids.forEach((id) => occupied.add(id));
      }
      return (
        !unique(ids) ||
        ids.some((id) => !Object.hasOwn(s.characters, id)) ||
        e.startedAt > now ||
        start?.world?.kind !== "crime" ||
        start.world.zone !== e.zone ||
        start.world.locationId !== e.locationId ||
        start.day !== Math.floor(e.startedAt / CYCLE_MS) ||
        start.actors.length !== ids.length ||
        ids.some((id) => !start.actors.includes(id)) ||
        !unique(e.actions.map((a) => a.id)) ||
        !unique(e.actions.map((a) => a.eventId)) ||
        e.actions.some(
          (a) =>
            !linked(a.eventId) ||
            !ids.includes(a.actorId) ||
            (a.hit && !ids.includes(a.hit.on)) ||
            !events.get(a.eventId)?.actors.includes(a.actorId) ||
            a.at < e.startedAt ||
            a.at >= e.startedAt + e.durationMs ||
            a.at > (e.outcome?.at ?? now),
        ) ||
        (e.outcome &&
          (!linked(e.outcome.eventId) ||
            e.outcome.at > now ||
            e.outcome.at < e.startedAt))
      );
    })
  )
    throw new Error("Save contains invalid combat references.");
}
