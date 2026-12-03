/**
 * Deterministic headless Reservoir agency trace preview.
 * Runs a 2-day campaign simulation using authoritative `queryGangWorld(state)` and
 * summarizes demonstrable behavioral differences across Hero & Ordinary characters.
 *
 * Run via: `npx tsx src/sim/preview/agencyTrace.ts` or import `runReservoirAgencyTrace()` in tests.
 */
import { newGame } from "../../core/Simulation";
import { advanceDay, advanceWorldTime } from "../../core/TimeSystem";
import { queryGangWorld } from "../../systems/gang";
import { ACTIVE_DT, LivingBlockSim } from "../engine";

export interface CharacterTraceSummary {
  id: string;
  displayName: string;
  controllerKind: "hero" | "ordinary";
  affiliation: string | null;
  agendasObserved: string[];
  destinationsObserved: string[];
  activitiesObserved: string[];
  groupParticipations: number;
  soloSnapshots: number;
}

export interface ReservoirAgencyTraceReport {
  seed: number;
  daysSimulated: number;
  samplePoints: number;
  summaries: CharacterTraceSummary[];
  proposalsEmitted: number;
}

const FOCUS_IDS = [
  "mr-lewis",
  "quanny",
  "ty-ty",
  "baby-reek",
  "bam",
  "nook",
  "miss-pat",
  "keisha-reservoir",
  "resident-reservoir",
] as const;

export function runReservoirAgencyTrace(seed = 20261203): ReservoirAgencyTraceReport {
  let state = newGame("AgencyTrace", "reservoir", seed, { openCity: true });
  const sim = new LivingBlockSim({
    gangWorld: queryGangWorld(state),
    setMemberIds: state.crew.members,
    seed,
  });

  const sampleHours = [8, 10, 12, 14, 16, 18, 20, 22];
  const agendas = new Map<string, Set<string>>();
  const destinations = new Map<string, Set<string>>();
  const activities = new Map<string, Set<string>>();
  const groupCount = new Map<string, number>();
  const soloCount = new Map<string, number>();

  for (const id of FOCUS_IDS) {
    agendas.set(id, new Set());
    destinations.set(id, new Set());
    activities.set(id, new Set());
    groupCount.set(id, 0);
    soloCount.set(id, 0);
  }

  let samplePoints = 0;

  for (let dayIdx = 0; dayIdx < 2; dayIdx++) {
    if (dayIdx > 0) {
      state = advanceDay(state);
      sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
    }
    let prevMin = 360; // 06:00 dawn
    for (const hr of sampleHours) {
      const targetMin = hr * 60;
      const delta = targetMin - prevMin;
      if (delta > 0) {
        state = advanceWorldTime(state, delta);
        sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
        prevMin = targetMin;
      }
      for (let t = 0; t < 40; t++) sim.stepFixed(ACTIVE_DT);
      samplePoints++;

      for (const id of FOCUS_IDS) {
        const npc = sim.getNpc(id);
        const ag = sim.getAgencyState(id);
        if (!npc) continue;
        destinations.get(id)!.add(npc.goal.destinationId);
        activities.get(id)!.add(npc.goal.activity);
        if (ag?.activeAgenda) {
          agendas.get(id)!.add(ag.activeAgenda.kind);
          if (ag.activeAgenda.kind === "solo_downtime" || ag.activeAgenda.kind === "keep_low") {
            soloCount.set(id, (soloCount.get(id) ?? 0) + 1);
          }
        }
        if (npc.groupSessionId) {
          groupCount.set(id, (groupCount.get(id) ?? 0) + 1);
        }
      }
    }
  }

  const summaries: CharacterTraceSummary[] = FOCUS_IDS.map((id) => {
    const bp = sim.getBehavioralProfile(id);
    return {
      id,
      displayName: bp?.displayName ?? id,
      controllerKind: sim.getControllerKind(id),
      affiliation: bp?.affiliation ?? null,
      agendasObserved: Array.from(agendas.get(id)!).sort(),
      destinationsObserved: Array.from(destinations.get(id)!).sort(),
      activitiesObserved: Array.from(activities.get(id)!).sort(),
      groupParticipations: groupCount.get(id) ?? 0,
      soloSnapshots: soloCount.get(id) ?? 0,
    };
  });

  return {
    seed,
    daysSimulated: 2,
    samplePoints,
    summaries,
    proposalsEmitted: sim.getAutonomousProposals().length,
  };
}
