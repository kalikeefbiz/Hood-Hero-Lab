import { z } from "zod";
import type { GameState } from "../core/GameState";
import { CYCLE_MS, WORLD_CLOCK } from "../content/worldClock";

const id = z.string().min(1);
const time = z.number().nonnegative();
const zone = z.enum(["reservoir", "downtown", "rio", "south", "nawf"]);
const point = z.object({ x: z.number(), z: z.number() });
const officer = point.extend({
  id,
  role: z.enum(["patrol", "detective"]),
  appearance: z.enum(["walker-zip", "walker-woman"]),
  unit: id,
  shift: z.enum(["day", "night"]),
  district: zone,
  beat: id.array().min(2),
  stop: z.int().nonnegative(),
  health: z.number().min(0).max(100),
  recoverAt: time.nullable(),
  duty: z.enum(["off", "injured", "patrol", "respond", "assess", "return", "blocked"]),
  equipment: id.array(),
  experience: z.number(),
  temperament: z.enum(["cautious", "steady"]),
  history: id.array().max(12),
  assignment: id.nullable(),
  destination: id.nullable(),
  heading: z.number(),
  speed: time,
  currentLane: z.number(),
  turnRate: z.number(),
  route: id.array(),
  from: point,
  stalled: time,
  retryAt: time,
});
const report = point.extend({
  source: id,
  at: time,
  zone,
  severity: z.int().min(1).max(3),
  participants: id.array(),
  witnesses: id.array(),
  suspects: id.array(),
  description: id,
  via: z.enum(["anonymous", "witness", "officer"]),
  status: z.enum(["queued", "responding", "assessing", "closed"]),
  primary: id.nullable(),
  backup: id.nullable(),
  requested: time.nullable(),
  arrived: time.nullable(),
  closed: time.nullable(),
  result: z.enum(["departed", "settled", "resolved", "expired"]).nullable(),
});
export const policeSchema = z
  .object({
    at: time,
    lastEvent: id.nullable(),
    officers: officer.array().min(1),
    calls: report.array(),
    nextFight: time,
    fight: point.extend({ source: id, ids: z.tuple([id, id]), start: time, end: time }).nullable(),
    log: z.array(z.object({ at: time, unit: id, reason: id, source: id.nullable() })).max(64),
  })
  .superRefine((p, ctx) => {
    const ids = new Set(p.officers.map((o) => o.id));
    if (
      ids.size !== p.officers.length ||
      new Set(p.calls.map((c) => c.source)).size !== p.calls.length ||
      p.officers.some(
        (o) =>
          o.id !== "officer-" + o.unit ||
          o.stop >= o.beat.length ||
          (o.duty === "respond" || o.duty === "assess") !== (o.assignment !== null) ||
          (o.assignment &&
            !p.calls.some((c) => c.source === o.assignment && [c.primary, c.backup].includes(o.id))),
      ) ||
      p.calls.some(
        (c) =>
          (c.status === "closed") !== (c.closed !== null && c.result !== null) ||
          (c.status === "responding" || c.status === "assessing") !== (c.primary !== null) ||
          c.suspects.some((id) => !c.participants.includes(id)) ||
          (c.backup && !c.primary) ||
          (c.primary && c.primary === c.backup) ||
          [c.primary, c.backup].some(
            (a) => a && !p.officers.some((o) => o.id === a && o.assignment === c.source),
          ),
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Inconsistent police assignment",
      });
  });
export type Police = z.infer<typeof policeSchema>;
export type Officer = z.infer<typeof officer>;
export type Report = z.infer<typeof report>;
export const policeTime = (s: GameState) => ((s.day - 1) * CYCLE_MS + s.cycleElapsedMs) / 1000;
export const shiftAt = (at: number) =>
  at % (CYCLE_MS / 1000) < WORLD_CLOCK.daylightMs / 1000 ? "day" : "night";
