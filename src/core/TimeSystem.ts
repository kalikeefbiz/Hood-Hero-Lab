import { settleCombatClock } from "../systems/Combat";
import { tickRobberyCareer } from "../systems/RobberyCareer";
import { interruptSession } from "../systems/SessionLifecycle";
import { awardSkill } from "../systems/Skills";
import { advanceQuanny } from "../systems/Quanny";
import {
  advanceConflicts,
  dischargePatient,
  expose,
  hospitalStay,
} from "../systems/Danger";
import { presenceOf } from "../board/presence";
import { advanceBusinesses } from "../systems/Businesses";
import { advanceHousing } from "../systems/Properties";
import { advanceWorkshop } from "../systems/Workshop";
import { resolveTerritories } from "../systems/Territory";
import { legitimateProgress } from "../systems/EndConditions";
import { advanceStreet } from "../systems/StreetEconomy";
import { releaseEligible } from "../systems/Incarceration";
import { processCrewActivities } from "../systems/CrewAgency";
import { cash, clamp, player, type GameState } from "./GameState";
import { record } from "./EventLog";
import { BALANCE } from "../content/balance";
import { CYCLE_MS, MINUTES_PER_DAY, WORLD_CLOCK } from "../content/worldClock";
import { earn, expense } from "../systems/Economy";
import { evaluatePromises } from "../systems/Commitments";
import { syncEncounters } from "../systems/EncounterLifecycle";
import { advanceNPCs } from "../systems/NPCDecisionAI";
import { advanceFactions } from "../systems/Factions";
import { advanceSeason1Events } from "../systems/Season1Events";
import { advanceIncidents } from "../systems/Incidents";
import { advancePressure } from "../systems/Reputation";
import { settlePlayerProgress } from "../systems/Progression";

import { settleAttendance, generateShifts } from "../systems/Employment";
import { settleWorkplaceScenes } from "../systems/Workplace";
const { dawnMinute, duskMinute, daylightMs, nighttimeMs } = WORLD_CLOCK;
const daylightMinutes = duskMinute - dawnMinute;
const nighttimeMinutes = MINUTES_PER_DAY - daylightMinutes;

function minutesFromDawn(elapsedMs: number) {
  return elapsedMs < daylightMs
    ? elapsedMs * daylightMinutes / daylightMs
    : daylightMinutes + (elapsedMs - daylightMs) * nighttimeMinutes / nighttimeMs;
}

function cycleOffset(minutes: number) {
  return minutes < daylightMinutes
    ? minutes * daylightMs / daylightMinutes
    : daylightMs + (minutes - daylightMinutes) * nighttimeMs / nighttimeMinutes;
}

/** The calendar day changes at dawn. Midnight only wraps the civil clock. */
export function worldTime(s: Pick<GameState, "day" | "cycleElapsedMs">) {
  return {
    day: s.day,
    minuteOfDay: (dawnMinute + minutesFromDawn(s.cycleElapsedMs)) % MINUTES_PER_DAY,
    isDaytime: s.cycleElapsedMs < daylightMs,
  };
}

export type WorldTime = ReturnType<typeof worldTime>;

function advanceTo(state: GameState, days: number, offset: number, inPlace: boolean) {
  if (!Number.isSafeInteger(state.day + days))
    throw new RangeError("World day is out of range.");
  // Clock-only updates can share world records. Daily transitions mutate them.
  let next = state;
  if (!inPlace) next = days ? structuredClone(state) : { ...state };
  for (let d = 0; d < days && !next.end; d++) advanceDay(next, { inPlace: true });
  if (!next.end) next.cycleElapsedMs = offset;
  return settleCombatClock(next, inPlace || days > 0);
}

/** Pass foreground, unpaused wall-clock time. AP and movement do not gate this. */
export function advanceActiveTime(
  state: GameState,
  elapsedMs: number,
  { inPlace = false } = {},
) {
  if (state.end) return settleCombatClock(state, inPlace);
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return state;
  const total = state.cycleElapsedMs + elapsedMs;
  return advanceTo(state, Math.floor(total / CYCLE_MS), total % CYCLE_MS, inPlace);
}

/** Advance an in-world duration, e.g. route.hours * 60 for a train ride. */
export function advanceWorldTime(
  state: GameState,
  minutes: number,
  { inPlace = false } = {},
) {
  if (state.end) return settleCombatClock(state, inPlace);
  if (!Number.isFinite(minutes) || minutes <= 0) return state;
  const total = minutesFromDawn(state.cycleElapsedMs) + minutes;
  // Converting a saved millisecond offset back to minutes can put an exact
  // dawn just below the boundary. Snap only within floating-point precision.
  const nearestDay = Math.round(total / MINUTES_PER_DAY);
  const dawn = nearestDay * MINUTES_PER_DAY;
  if (nearestDay > 0 && Math.abs(total - dawn) <= 2 * Number.EPSILON * total)
    return advanceTo(state, nearestDay, 0, inPlace);
  return advanceTo(
    state,
    Math.floor(total / MINUTES_PER_DAY),
    cycleOffset(total % MINUTES_PER_DAY),
    inPlace,
  );
}

/** By default the caller's state is preserved. Use inPlace only with exclusively owned state. */
export function advanceDay(state: GameState, { inPlace = false } = {}): GameState {
  if (state.end) return settleCombatClock(state, inPlace);
  const s = inPlace ? state : structuredClone(state);
  interruptSession(s, "The day ended. Anyone still waiting moved on.");
  settleWorkplaceScenes(s);
  settleAttendance(s);
  s.day++;
  s.cycleElapsedMs = 0;
  settleCombatClock(s, true);
  tickRobberyCareer(s);
  advanceConflicts(s);
  advanceQuanny(s);
  for (const i of s.danger.injuries)
    if (i.severity === "minor" && !i.discharged && s.day >= i.releaseDay) { i.discharged = true; awardSkill(s, s.playerId, "survival", 50, `recovery:${i.id}`); }
  for (const c of Object.values(s.characters))
    if (
      c.id !== s.playerId &&
      c.status === "laying-low" &&
      c.availableDay <= s.day
    ) {
      c.status = "active";
      if (c.hospitalizationEventId) {
        record(s, "risk", `${c.name} was discharged from the hospital.`, [c.id], [c.id], {
          world: { kind: "release", transition: "hospital-discharge", subjectId: c.id,
            sourceEventId: c.hospitalizationEventId },
        });
        delete c.hospitalizationEventId;
      }
    }
  releaseEligible(s);
  advanceStreet(s);
  generateShifts(s);
  processCrewActivities(s);
  advanceNPCs(s);
  advanceFactions(s);
  advanceSeason1Events(s);
  resolveTerritories(s);
  advanceBusinesses(s);
  advanceHousing(s);
  advanceWorkshop(s);
  advanceIncidents(s);
  evaluatePromises(s);
  advancePressure(s);
  expose(s, presenceOf(s).location, "linger");
  if (s.end) {
    s.ap = 0;
    syncEncounters(s);
    return settleCombatClock(s, true);
  }
  const p = player(s),
    income =
      p.recurringLawfulIncome +
      s.assets
        .filter(
          (a) =>
            a.owner === p.id &&
            a.provenance === "clean" &&
            !s.strategic.businesses.some((b) => b.id === a.id),
        )
        .reduce((n, a) => n + a.recurringIncome, 0);
  if (income) earn(s, p, income, "clean", "Recurring lawful income");
  const paid = Math.min(BALANCE.livingCost, cash(p));
  expense(s, p, paid, "Daily living expenses");
  if (paid < BALANCE.livingCost) {
    s.street.arrears += BALANCE.livingCost - paid;
    p.stress = clamp(p.stress + 7);
    record(
      s,
      "money",
      `You could only cover $${paid} of today’s $${BALANCE.livingCost} living costs. Money worries are weighing on you.`,
      [p.id],
    );
  } else
    record(
      s,
      "money",
      `You paid $${paid} for today’s living costs.`,
      [p.id],
      [p.id],
      { importance: "routine" },
    );
  const { income: lawfulIncome, recentCrime } = legitimateProgress(s);
  s.strategic.lawfulStreak =
    lawfulIncome >= BALANCE.recurringIncomeVictory &&
    !recentCrime &&
    p.wallet.illicit === 0
      ? s.strategic.lawfulStreak + 1
      : 0;
  dischargePatient(s);
  settlePlayerProgress(s);
  s.ap =
    hospitalStay(s) || s.end
      ? 0
      : BALANCE.dailyAP -
        (s.danger.injuries.some((i) => !i.discharged && i.severity === "minor")
          ? 1
          : 0);
  const dayUpdate = s.end
    ? "This life has ended."
    : p.status === "arrested"
      ? "You’re still in custody."
      : hospitalStay(s)
        ? "You’re still recovering in the hospital."
        : `${s.ap} AP to spend.`;
  record(
    s,
    "system",
    `Day ${s.day}. ${dayUpdate}`,
    [p.id],
    [p.id],
    { importance: "routine" },
  );
  syncEncounters(s);
  return settleCombatClock(s, true);
}

export function serveSentence(state: GameState): GameState {
  const r = state.street.custody.find(
    (r) =>
      r.character === state.playerId &&
      r.status === "held" &&
      r.releaseDay !== null,
  );
  if (!r || state.end) return state;
  let s = state;
  const releaseDay = r.releaseDay!;
  while (s.day < releaseDay && !s.end) s = advanceDay(s);
  return s;
}

/** All normal day systems run during treatment; no frozen NPC/faction timeline. */
export function recoverInHospital(state: GameState): GameState {
  const stay = hospitalStay(state);
  if (!stay || state.end) return state;
  let s = state;
  while (s.day < stay.releaseDay && !s.end) s = advanceDay(s);
  return s;
}
