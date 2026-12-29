import { policeTime } from "./PoliceState";
import { eventCause } from "../core/WorldEvents";
import { confiscateCarried } from "./RobberyCareer";
import { interruptSession } from "./SessionLifecycle";
import { clamp, type GameState } from "../core/GameState";
import { record } from "../core/EventLog";
import { STREET_BALANCE as B } from "../content/street";
export function arrest(s: GameState, id: string, cause: string, severity = 1, sourceEventId?: string) {
  const c = s.characters[id];
  if (!c || c.status !== "active") return;
  const prior = s.street.custody.filter((r) => r.character === id).length;
  const length = Math.min(
    B.maxSentence,
    B.minSentence + Math.min(2, prior) + Math.max(0, severity - 1),
  );
  c.status = "arrested";
  if (id === s.playerId) interruptSession(s, "You were arrested. Anyone still waiting moved on.");
  const e = record(
    s,
    "risk",
    `${c.name} was arrested: ${cause}. Release is set for day ${s.day + length}. Debts and daily costs keep running.`,
    [id],
    id === s.playerId || s.crew.members.includes(id) ? [s.playerId, id] : [id],
    { importance: "critical", title: `${c.name} in custody`,
      world: { kind: "arrest", transition: "custody-start", subjectId: id,
        ...(sourceEventId ? eventCause(s, sourceEventId) : {}) } },
  );
  confiscateCarried(s, id, e.id);
  s.street.custody.push({
    id: `custody-${s.nextId++}`,
    character: id,
    arrestDay: s.day,
    cause,
    severity,
    prior,
    releaseDay: s.day + length,
    status: "held",
    conditions: "The police are still watching, and everything you owed is still owed.",
    eventId: e.id,
  });
}
export function releaseEligible(s: GameState) {
  // Null dates explicitly represent canonical indefinite incarceration (Loco).
  for (const r of s.street.custody) {
    if (r.status !== "held" || r.releaseDay === null || s.day < r.releaseDay)
      continue;
    r.status = "released";
    const c = s.characters[r.character];
    if (c.status !== "arrested") continue;
    c.status = "active";
    c.police = clamp(Math.max(B.residualPolice, c.police * 0.5));
    record(
      s,
      "risk",
      `${c.name} was released. Unpaid debts and missed work are waiting, and the arrest is on record.`,
      [c.id],
      c.id === s.playerId || s.crew.members.includes(c.id)
        ? [s.playerId, c.id]
        : [c.id],
      { importance: "major", title: `${c.name} released`,
        world: { kind: "release", transition: "custody-end", subjectId: c.id, sourceEventId: r.eventId } },
    );
  }
}

/** Preserve the original roll and sentence. The walkable city must reach the person before custody.
 * Board and simulation-only games have no patrol clock to advance a referral. */
export function referArrest(s: GameState, target: string, cause: string, severity: number, eventId?: string) {
  if (!s.police) return arrest(s, target, cause, severity, eventId);
  if (s.end || s.characters[target]?.status !== "active") return;
  // Pressure has no eyewitness of its own. It can only escalate an existing, identified incident.
  const source = eventId ?? s.police.calls.find(c =>
    c.closed === null && c.suspects.includes(target) &&
    (target !== s.playerId || c.contact?.phase === "pending"))?.source;
  if (!source) return;
  const call = s.police.calls.find(c => c.source === source);
  if (call && (call.closed !== null || call.charges?.some(q => q.target === target))) return;
  const referrals = s.police.referrals ??= [];
  if (!referrals.some(q => q.source === source && q.target === target))
    referrals.push({ source, target, cause, severity, at: policeTime(s) });
}
