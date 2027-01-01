import { eventPlace } from "../core/WorldEvents";
import { carriedLotQuantity } from "./Inventory";
import { lessonError, workIntroError } from "./StreetAccess";
import { settlePlayerProgress } from "./Progression";
import { finishSessionPartner, interruptSession } from "./SessionLifecycle";
import { z } from "zod";
import { player, type GameState } from "../core/GameState";
import { random } from "../core/Random";
import { record } from "../core/EventLog";
import { MERCHANDISE } from "../content/street";
import { locationById } from "../board/locations";
import { presenceOf, assessRisk } from "../board/presence";
import { hospitalStay, streetConversation, expose } from "./Danger";
import { quannyConversation } from "./QuannyState";
import { buyerError, saleLot, resolveStreetBuyer } from "./StreetEconomy";
import { addExposure } from "./CriminalExposure";
import { syncEncounters, foregroundEncounter } from "./EncounterLifecycle";
import { skillsOf } from "./Skills";
import { transactionArrestChance } from "./CriminalExposure";
import { referArrest } from "./Incarceration";

export const SESSION_BALANCE = {
  minBeats: 4,
  maxBeats: 6,
  beatMs: 7200,
  variationMs: 900,
};
const uint = z.number().int().nonnegative();
export const streetSessionSchema = z
  .object({
    id: z.string().min(1),
    location: z.string(),
    zone: z.enum(["downtown", "rio", "south", "reservoir", "nawf"]),
    lotId: z.string(),
    partner: z.string().optional(),
    startDay: uint,
    paidAP: z.literal(true),
    cursor: uint.max(6),
    beats: z
      .array(
        z.object({
          kind: z.enum(["pass", "buyer", "witness", "rival", "patrol"]),
          seed: uint.max(4294967295),
          duration: uint.min(1000).max(15000),
        }),
      )
      .min(4)
      .max(6),
    settled: z.array(z.string()),
    status: z.enum(["active", "paused", "ended"]),
    reason: z.string(),
    totals: z.object({
      gross: uint,
      loss: uint,
      sold: uint,
      lost: uint,
      xp: uint,
      heat: z.number().finite().nonnegative(),
    }),
    lastText: z.string(),
  })
  .refine(
    (a) =>
      a.cursor <= a.beats.length &&
      a.settled.length === a.cursor &&
      new Set(a.settled).size === a.cursor &&
      a.settled.every((id, i) => id === `${a.id}:${i}`),
  );
export type StreetSession = z.infer<typeof streetSessionSchema>;
export const sessionRunning = (s: GameState) =>
  !!s.activeSession && s.activeSession.status !== "ended";
function interruption(s: GameState) {
  if (s.end || player(s).status !== "active" || hospitalStay(s))
    return "Your session got cut short.";
  if (streetConversation(s) || quannyConversation(s) || foregroundEncounter(s))
    return "Someone interrupted your session.";
  const a = s.activeSession;
  if (a && (a.startDay !== s.day || presenceOf(s).location !== a.location))
    return "You left the spot.";
  return null;
}
export function validateStartStreetSession(s: GameState, location: string) {
  const l = locationById(location),
    p = player(s);
  const work = workIntroError(s);
  if (work) return work;
  if (s.activeRobbery && s.activeRobbery.status !== "ended")
    return "Finish the job you’re on first.";
  if (
    s.streetLife?.lesson === "waiting" &&
    (location !== "south.the-lot" ||
      !s.street.lots.some(
        (l) =>
          l.id === s.streetLife?.starterLot &&
          carriedLotQuantity(s, s.playerId, l.id) > 0,
      ))
  )
    return lessonError(s);
  if (!l || l.status !== "live" || !l.links.street)
    return "Nobody buys here.";
  if (presenceOf(s).location !== location || presenceOf(s).zone !== l.zone)
    return "Walk over to this spot first.";
  if (sessionRunning(s)) return "You’re already working a spot.";
  // Ignore an old ended session when checking the new location/day.
  if (streetConversation(s) || quannyConversation(s) || foregroundEncounter(s))
    return "Somebody’s waiting on an answer from you first.";
  const error = interruption({ ...s, activeSession: undefined });
  if (error) return error;
  if (s.ap < 1) return "You need 1 AP.";
  if (
    l.faction &&
    p.affiliation &&
    s.factions[l.faction].enemies.includes(p.affiliation)
  )
    return "This is rival turf. You can’t work here.";
  return buyerError(s, s.playerId, l.zone);
}
export function startStreetSession(
  state: GameState,
  location: string,
  lotId?: string,
) {
  if (
    lotId &&
    !state.street.lots.some(
      (l) => l.id === lotId && l.owner === state.playerId && carriedLotQuantity(state, state.playerId, l.id) > 0,
    )
  )
    return { state, error: "Selected stock is unavailable." };
  const error = validateStartStreetSession(state, location);
  if (error) return { state, error };
  const s = structuredClone(state),
    l = locationById(location)!;
  const count =
    SESSION_BALANCE.minBeats +
    Math.floor(
      random(s) * (SESSION_BALANCE.maxBeats - SESSION_BALANCE.minBeats + 1),
    );
  const localConflict = s.danger.conflicts.some(
    (c) =>
      c.state !== "settled" &&
      c.seriousness >= 35 &&
      c.participants.includes(s.playerId) &&
      c.participants.some(
        (id) => id !== s.playerId && s.characters[id]?.home === l.zone,
      ),
  );
  const beats: StreetSession["beats"] = [];
  for (let i = 0; i < count; i++) {
    const roll = random(s),
      risk = assessRisk(s, location);
    const kind =
      roll > 0.995 && player(s).police > 25
        ? "patrol"
        : roll < 0.23
          ? "pass"
          : roll < 0.9
            ? "buyer"
            : roll < 0.98 || (risk.score < 25 && !localConflict)
              ? "witness"
              : "rival";
    beats.push({
      kind,
      seed: Math.floor(random(s) * 4294967296),
      duration:
        SESSION_BALANCE.beatMs +
        Math.floor((random(s) - 0.5) * SESSION_BALANCE.variationMs),
    });
  }
  if (s.streetLife?.lesson === "waiting") {
    s.streetLife.lesson = "started";
    record(
      s,
      "social",
      `Cuzzo: “${s.streetLife.initialDecision === "promise" ? "You gave your word about my chain." : "I heard your choice. You’re still my cousin."} Carry yourself like a boss and make me proud. Watch the buyers; nobody owes you a sale.”`,
      ["mega", s.playerId],
    );
  }
  s.ap--;
  const partner = s.assignments.find(
    (a) =>
      a.activity === "partner-crime" &&
      a.status === "active" &&
      a.participants.includes(s.playerId) &&
      s.characters[a.member]?.status === "active",
  )?.member;
  s.activeSession = {
    id: `session-${s.nextId++}`,
    location,
    zone: l.zone,
    lotId: lotId ?? saleLot(s)!.id,
    startDay: s.day,
    paidAP: true,
    partner,
    beats,
    cursor: 0,
    settled: [],
    status: "active",
    reason: "",
    totals: { gross: 0, loss: 0, sold: 0, lost: 0, xp: 0, heat: 0 },
    lastText: "Working the block. A visitor is approaching.",
  };
  record(s, "city", `You started trapping at ${l.name}.`, [s.playerId]);
  return { state: s, error: null };
}
export function advanceStreetSession(
  state: GameState,
  id: string,
  cursor: number,
) {
  const a = state.activeSession;
  if (
    !a ||
    a.id !== id ||
    a.cursor !== cursor ||
    a.status !== "active" ||
    cursor >= a.beats.length
  )
    return state;
  const s = structuredClone(state),
    session = s.activeSession!;
  const stop = interruption(s);
  if (stop) {
    interruptSession(s, stop);
    return s;
  }
  if (
    !s.street.lots.some(
      (l) =>
        l.id === session.lotId && l.owner === s.playerId && carriedLotQuantity(s, s.playerId, l.id) > 0,
    )
  ) {
    session.status = "ended";
    session.reason = "You ran out of product.";
    finishSessionPartner(s);
    return s;
  }
  const beat = session.beats[cursor],
    key = `${id}:${cursor}`,
    rng = s.rng;
  const xp = skillsOf(player(s)).xp.trapper,
    heat = player(s).police;
  // Isolated persisted RNG: reload and unrelated simulation cannot reroll a visitor.
  s.rng = beat.seed;
  if (beat.kind === "buyer") {
    const result = resolveStreetBuyer(s, id, cursor),
      t = result && s.street.transactions.find(
        t => t.sessionId === id && t.sessionCursor === cursor,
      );
    if (t) {
      session.totals.gross += t.gross;
      session.totals.loss += t.loss + t.crewPaid;
      session.totals.sold += t.sold;
      session.totals.lost += t.lost;
      session.lastText = t.sold
        ? `A buyer took ${t.sold} ${MERCHANDISE[s.street.lots.find((l) => l.id === t.lotId)!.category].name} for $${t.gross}.`
        : `The buyer walked${t.lost ? ` and you lost ${t.lost}` : t.loss ? ` and you lost $${t.loss}` : ", and people noticed"}.`;
    } else session.lastText = "Nobody’s buying right now.";
  } else if (beat.kind === "witness") {
    addExposure(s, s.playerId, session.zone, 4, true);
    session.lastText =
      "Word’s getting around that you’re working this block.";
    record(s, "risk", session.lastText, [s.playerId], undefined,
      { world: { kind: "crime", ...eventPlace(session.location) } });
  } else if (beat.kind === "patrol") {
    session.lastText =
      s.police ? "Someone’s keeping an eye on the block." : "A police patrol rolls up.";
    const patrol = record(s, "risk", session.lastText, [s.playerId], undefined,
      { world: { kind: "disturbance", ...eventPlace(session.location) } });
    if (random(s) < transactionArrestChance(s, s.playerId, session.zone))
      referArrest(s, s.playerId, "police patrol during street work", 1, patrol.id);
  } else if (beat.kind === "rival") {
    expose(s, session.location, "activity", key);
    session.lastText =
      "Someone’s watching the block.";
  } else session.lastText = "Somebody walks by without stopping.";
  s.rng = rng;
  session.totals.xp += skillsOf(player(s)).xp.trapper - xp;
  session.totals.heat += Math.max(0, player(s).police - heat);
  session.settled.push(key);
  session.cursor++;
  settlePlayerProgress(s);
  syncEncounters(s);
  closeIfDone(s);
  return s;
}
/** After a beat: the session is over when something stopped it, nobody else is coming or the pack is gone. */
function closeIfDone(s: GameState) {
  const session = s.activeSession!,
    reason = interruption(s);
  if (reason || session.cursor === session.beats.length || !saleLot(s)) {
    session.status = "ended";
    session.reason = reason ?? "That’s it for this session.";
    finishSessionPartner(s);
    record(
      s,
      "city",
      `${session.reason} Sold ${session.totals.sold}${session.totals.lost ? `, lost ${session.totals.lost}` : ""}, cleared $${session.totals.gross - session.totals.loss}${session.totals.xp ? ` · +${(session.totals.xp / 100).toFixed(2)} Trapper XP` : ""}.`,
      [s.playerId],
    );
  }
}
/** The buyer in front of the player was never served: they leave, and nothing changes hands. */
export function missStreetBuyer(state: GameState, id: string, cursor: number) {
  const a = state.activeSession;
  if (
    a?.id !== id ||
    a.cursor !== cursor ||
    a.status !== "active" ||
    a.beats[cursor]?.kind !== "buyer"
  )
    return state;
  const s = structuredClone(state),
    session = s.activeSession!;
  session.settled.push(`${id}:${cursor}`);
  session.cursor++;
  session.lastText = "They got tired of waiting and left.";
  closeIfDone(s);
  return s;
}
export function endStreetSession(
  state: GameState,
  id: string,
  reason = "You left early. The AP is spent.",
) {
  if (state.activeSession?.id !== id || !sessionRunning(state)) return state;
  const s = structuredClone(state);
  s.activeSession!.status = "ended";
  s.activeSession!.reason = reason;
  finishSessionPartner(s);
  return s;
}
export function pauseStreetSession(
  state: GameState,
  id: string,
  paused: boolean,
) {
  if (state.activeSession?.id !== id || !sessionRunning(state)) return state;
  const s = structuredClone(state),
    a = s.activeSession!;
  a.status = paused ? "paused" : "active";
  if (!paused && interruption(s)) {
    interruptSession(s, interruption(s)!);
  }
  return s;
}
export function validateSessionReferences(s: GameState) {
  const a = s.activeSession;
  if (!a) return;
  const l = locationById(a.location);
  if (
    !l?.links.street ||
    l.zone !== a.zone ||
    a.startDay > s.day ||
    !s.street.lots.some(
      (lot) => lot.id === a.lotId && lot.owner === s.playerId,
    ) ||
    (a.partner && !s.characters[a.partner])
  )
    throw new Error("Invalid street session references.");
  const tx = s.street.transactions.filter((t) => t.sessionId === a.id);
  if (
    tx.some(
      (t) =>
        t.lotId !== a.lotId ||
        t.market !== a.zone ||
        t.actor !== s.playerId ||
        t.sessionCursor === undefined ||
        t.sessionCursor >= a.cursor ||
        a.beats[t.sessionCursor]?.kind !== "buyer",
    ) ||
    new Set(tx.map((t) => t.sessionCursor)).size !== tx.length ||
    tx.reduce((n, t) => n + t.sold, 0) !== a.totals.sold ||
    tx.reduce((n, t) => n + t.lost, 0) !== a.totals.lost ||
    tx.reduce((n, t) => n + t.gross, 0) !== a.totals.gross ||
    tx.reduce((n, t) => n + t.loss + t.crewPaid, 0) !== a.totals.loss
  )
    throw new Error("Invalid session settlement totals.");
  if (
    a.status !== "ended" &&
    (a.startDay !== s.day || presenceOf(s).location !== a.location)
  )
    throw new Error("Invalid active street session presence.");
}
