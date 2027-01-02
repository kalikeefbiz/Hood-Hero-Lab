import { z } from "zod";
import type { GameState } from "../core/GameState";
import { CYCLE_MS, WORLD_CLOCK } from "../content/worldClock";

const id = z.string().min(1);
const time = z.number().nonnegative();
const zone = z.enum(["reservoir", "downtown", "rio", "south", "nawf"]);
const point = z.object({ x: z.number(), z: z.number() });
/**
 * The ten uniformed officers the owner approved (2026-12-28), as models: ASTRA_CAST ids. They come from three heads,
 * so a unit on the same shift in the same district gets another head wherever there are enough to go round.
 */
export const OFFICER_LOOKS = [
  "police-patrol",
  "police-patrol-2",
  "police-patrol-3",
  "police-patrol-4",
  "police-tactical",
  "police-tactical-2",
  "police-narcotics",
  "police-narcotics-2",
  "police-detective",
  "police-detective-2",
] as const;
export type OfficerLook = (typeof OFFICER_LOOKS)[number];
/** Who wears what, by unit. The first person with a look is the one it was named for; the rest go by their unit. */
const POSTINGS: Record<string, { look: OfficerLook; name?: string }> = {
  "RE-1D": { look: "police-patrol", name: "Officer Carter" },
  "RE-2D": { look: "police-narcotics", name: "Officer Vega" },
  "DO-1D": { look: "police-patrol-2", name: "Officer Reyes" },
  "DO-2D": { look: "police-patrol-3", name: "Officer Novak" },
  "DO-3D": { look: "police-tactical", name: "Officer Bishop" },
  "DO-4D": { look: "police-detective", name: "Detective Santos" },
  "RI-1D": { look: "police-patrol-4", name: "Officer Okafor" },
  "RI-2D": { look: "police-narcotics-2", name: "Officer Tibbs" },
  "SO-1D": { look: "police-patrol-3" },
  "SO-2D": { look: "police-detective-2", name: "Detective Whitlock" },
  "NA-1D": { look: "police-tactical-2", name: "Officer Kerr" },
  "NA-2D": { look: "police-detective" },
  "RE-1N": { look: "police-patrol-4" },
  "RE-2N": { look: "police-detective-2" },
  "DO-1N": { look: "police-patrol" },
  "DO-2N": { look: "police-tactical-2" },
  "DO-3N": { look: "police-patrol-2" },
  "DO-4N": { look: "police-narcotics-2" },
  "RI-1N": { look: "police-patrol-3" },
  "RI-2N": { look: "police-detective" },
  "SO-1N": { look: "police-patrol-2" },
  "SO-2N": { look: "police-narcotics" },
  "NA-1N": { look: "police-tactical" },
  "NA-2N": { look: "police-detective" },
};
export const lookOf = (unit: string): OfficerLook => POSTINGS[unit]?.look ?? "police-patrol";
/** What goes over an officer's head: their name, or their unit when nobody has named them. */
export const officerName = (o: { unit: string; role: string }) =>
  POSTINGS[o.unit]?.name ?? (o.role === "detective" ? "Detective " : "Officer ") + o.unit;

const officer = point.extend({
  id,
  role: z.enum(["patrol", "detective"]),
  appearance: z.enum(OFFICER_LOOKS),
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
  watch: point.extend({
    session: id, source: id, target: id, zone, seen: time,
    count: z.int().positive(), approach: time.nullable(),
  }).optional(),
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
const charge = z.object({ target: id, source: id, cause: id, severity: z.int().min(1).max(3) });
// This is a lead about a particular player action, never a deduction from proximity or heat.
const contact = z.object({
  trip: z.object({ start: point, started: time, arrived: z.boolean(), skipped: z.boolean().optional() }).optional(),
  target: id,
  grounds: z.enum(["observed", "identified", "referral"]),
  phase: z.enum(["pending", "question", "search", "warning", "release", "detained", "transport", "pursuit"]),
  witnessedViolence: z.boolean(),
  found: z.boolean().optional(),
  /** Got rid of what they were carrying on the run, and whether the officer was close enough to see it go. */
  tossed: z.enum(["clean", "seen"]).optional(),
  trail: point.extend({ seen: time, started: time }).optional(),
});
// A case shares the incident's source, witnesses and location. Missing on older saves.
const investigation = z.object({
  phase: z.enum(["reported", "waiting", "canvass", "actionable", "contact", "resolved", "cold"]),
  detective: id.nullable(),
  due: time,
  expires: time,
  evidence: z.array(z.object({
    event: id,
    witness: id,
    at: time,
    kind: z.enum(["account", "appearance", "description", "recognized", "observed"]),
    target: id.optional(),
    outfit: id.optional(),
    look: z.number().finite().optional(),
  })).min(1).max(12),
  shooting: z.boolean(),
});
const report = point.extend({
  investigation: investigation.optional(),
  charges: charge.array().optional(),
  contact: contact.optional(),
  source: id,
  at: time,
  zone,
  severity: z.int().min(1).max(3),
  participants: id.array(),
  witnesses: id.array(),
  suspects: id.array(),
  description: id,
  via: z.enum(["anonymous", "witness", "officer", "dispatch"]),
  status: z.enum(["queued", "responding", "assessing", "closed"]),
  primary: id.nullable(),
  backup: id.nullable(),
  requested: time.nullable(),
  arrived: time.nullable(),
  closed: time.nullable(),
  result: z
    .enum(["departed", "settled", "resolved", "expired", "warned", "released", "booked", "escaped"])
    .nullable(),
});
export const policeSchema = z
  .object({
    at: time,
    lastEvent: id.nullable(),
    officers: officer.array().min(1),
    calls: report.array(),
    referrals: charge.extend({ at: time }).array().optional(),
    nextFight: time,
    fight: point.extend({ source: id, ids: z.tuple([id, id]), start: time, end: time }).nullable(),
    log: z.array(z.object({ at: time, unit: id, reason: id, source: id.nullable() })).max(64),
  })
  .superRefine((p, ctx) => {
    const ids = new Set(p.officers.map((o) => o.id));
    if (
      ids.size !== p.officers.length ||
      p.calls.filter((c) => c.contact && c.contact.phase !== "pending").length > 1 ||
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
          (c.investigation && (
            (c.investigation.detective && !p.officers.some(o => o.id === c.investigation!.detective && o.role === "detective")) ||
            (c.investigation.phase === "canvass" && (c.primary !== c.investigation.detective || !c.primary)) ||
            (["waiting", "actionable", "resolved", "cold"].includes(c.investigation.phase) !== (c.status === "closed")) ||
            (c.investigation.phase === "contact" && !c.contact) ||
            new Set(c.investigation.evidence.map(e => e.witness)).size !== c.investigation.evidence.length ||
            c.investigation.evidence.some(e =>
              // An officer names who did it or only says what happened. Nobody else counts as having observed it.
              (ids.has(e.witness) ? !["observed", "account"].includes(e.kind) : e.kind === "observed") || e.at < c.at || e.at > p.at ||
              !c.witnesses.includes(e.witness) || (e.target && !c.participants.includes(e.target)) ||
              (e.kind === "appearance") !== (e.look !== undefined) ||
              (e.kind === "account") !== !e.target || (e.kind === "description") !== !!e.outfit)
          )) ||
          (c.status === "closed") !== (c.closed !== null && c.result !== null) ||
          (c.status === "responding" || c.status === "assessing") !== (c.primary !== null) ||
          (c.charges &&
            (new Set(c.charges.map((q) => q.target)).size !== c.charges.length ||
              c.charges.some((q) => q.source !== c.source || !c.suspects.includes(q.target)))) ||
          (c.contact &&
            (c.closed !== null ||
              c.contact.target !== "player" ||
              (c.contact.trip && (c.contact.phase !== "transport" || c.contact.trip.started > p.at)) ||
              (c.contact.grounds === "referral" && !c.charges?.some((q) => q.target === "player")) ||
              !c.suspects.includes(c.contact.target) ||
              (c.contact.grounds === "identified" &&
                (c.contact.witnessedViolence ||
                  !!c.contact.found ||
                  !["pending", "question", "pursuit", "release"].includes(c.contact.phase))) ||
              (c.contact.witnessedViolence && c.severity !== 3) ||
              (["detained", "transport"].includes(c.contact.phase) &&
                !(c.contact.witnessedViolence || c.contact.found || c.contact.grounds === "referral")) ||
              (c.contact.phase !== "pending" && c.status !== "assessing") ||
              (c.contact.phase === "pursuit") !== !!c.contact.trail)) ||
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
