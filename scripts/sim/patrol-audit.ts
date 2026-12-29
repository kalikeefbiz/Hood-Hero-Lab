// npx vite-node scripts/sim/patrol-audit.ts [--baseline]
// Same walking route, seed, active time, population and G6 steering on both branches.
import { newGame } from "../../src/core/Simulation";
import { advanceActiveTime, worldTime } from "../../src/core/TimeSystem";
import { reconcileSimFromCampaign } from "../../src/sim";
import { RESERVOIR_NAV_MAP } from "../../src/strip/navMap";
import { storyPostObligations } from "../../src/strip/storyPosts";

const baseline = process.argv.includes("--baseline");
function lap() {
  let state = newGame("Audit", "reservoir", 77, { openCity: true });
  const { sim } = reconcileSimFromCampaign(state, {
    navMap: RESERVOIR_NAV_MAP,
  });
  sim.setCameraInArea(true);
  sim.setNarrativeObligations(storyPostObligations(sim.profiles, state));
  const samples: number[] = [];
  const dt = 1 / 30;
  let peak = 0;
  const start = process.cpuUsage();
  for (let frame = 0; frame < 1800; frame++) {
    const player = { x: 6 - Math.min(frame, 1800 - frame) * dt * 1.4, z: 2.05 };
    const t = performance.now();
    state = advanceActiveTime(state, dt * 1000);
    sim.setPlayerContext(player);
    sim.updateWithClock(dt, worldTime(state));
    const police = baseline ? undefined : sim.stepPatrol(state, player, false);
    const active = police?.officers.filter(
      (o) => o.duty !== "off" && o.duty !== "injured",
    );
    const crowd = sim.stepStreetCrowd(dt, {
      player,
      seen: (x) => (frame < 900 ? x < player.x : x > player.x),
      targetCount: 20,
      hourOfDay: worldTime(state).minuteOfDay / 60,
      extraBodies: active,
    });
    peak = Math.max(peak, crowd.length);
    samples.push(performance.now() - t);
  }
  const cpu = process.cpuUsage(start);
  samples.sort((a, b) => a - b);
  return {
    named: sim.getNpcs().length,
    peak,
    active: state.police?.officers.filter((o) => o.duty === "patrol").length,
    cpuMsPerFrame: (cpu.user + cpu.system) / 1000 / samples.length,
    median: samples[900],
    p95: samples[1710],
  };
}
lap(); // warm the map, steering and routes
for (let i = 0; i < 3; i++) console.log(JSON.stringify(lap()));
