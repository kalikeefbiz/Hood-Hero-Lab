// Watches the people on the streets the way a player does and puts numbers on what looks wrong: following in a line,
// crossing the road in odd places, walking into walls/fences/street furniture, everybody standing outdoors all night.
//
//   npx vite-node scripts/sim/street-audit.ts                 unified G6 simulation + named people
//   npx vite-node scripts/sim/street-audit.ts --json          the same, as JSON to keep beside a PR
//
// Drives the real code with no browser: the unified unnamed street simulation (src/sim/streetCrowd.ts) around a player
// standing in one place, a fleeing stress check, and the named people (src/sim) through one campaign day. Same seed,
// same numbers. What each number means and what to aim for: docs/handoff/gemini-living-stixx.md.
import { newGame } from "../../src/core/Simulation";
import { advanceActiveTime, worldTime } from "../../src/core/TimeSystem";
import { CYCLE_MS } from "../../src/content/worldClock";
import {
  isOrdinaryCivilianKind,
  reconcileSimFromCampaign,
  segmentsIntersect,
  StreetCrowdSim,
  touchesStreetObstacle,
} from "../../src/sim";
import { FENCES, WALLS } from "../../src/strip/cityMap";
import { districtAt } from "../../src/strip/districts";
import { EAST_AVENUES } from "../../src/strip/eastsideMap";
import { PASSERSBY_NAV_MAP, RESERVOIR_NAV_MAP } from "../../src/strip/navMap";
import { NORTH_CROSSINGS } from "../../src/strip/northDoors";
import { storyPostObligations } from "../../src/strip/storyPosts";

interface Road { x0: number; x1: number; z0: number; z1: number }
const ROAD = 9.4;
/** Every drawn road with sidewalks across all built districts (including The Nawf & Downtown). */
const ROADS: Road[] = [
  // Nawf east-west roads (gaps between NORTH_BLOCKS rows)
  ...[-348.7, -304.7, -256.7, -214.7, -166.7].map((z) => ({ x0: -82, x1: 310, z0: z, z1: z + ROAD })),
  // Reservoir / Downtown / Rio Gabriel east-west roads
  ...[-92, -40.6, 3.3, 48, 92].map((z) => ({ x0: -82, x1: 306, z0: z, z1: z + ROAD })),
  // Southside / SW / SE east-west roads
  ...[150, 198, 246, 294, 342].map((z) => ({ x0: -78, x1: 306, z0: z, z1: z + ROAD })),
  // North-south avenues: Baylor, Kirkwood, Eastside, plus Nawf & Downtown internal avenues
  { x0: -63.8, x1: -54.4, z0: -32, z1: 352 },   // Baylor Avenue
  { x0: -44.7, x1: -35.3, z0: -378, z1: -118 }, // Nawf west avenue
  { x0: 6.6, x1: 14.0, z0: -118, z1: 352 },     // Kirkwood St
  { x0: 5.6, x1: 15.0, z0: -378, z1: -118 },    // Nawf Kirkwood extension
  ...[55.3, 101.3, 147.3].map((x) => ({ x0: x, x1: x + ROAD, z0: -378, z1: 112 })), // Nawf + Downtown N-S avenues
  ...[199.3, 255.3].map((x) => ({ x0: x, x1: x + ROAD, z0: -378, z1: -118 })),      // Nawf east N-S avenues
  ...EAST_AVENUES.map((a) => ({ x0: a.x0, x1: a.x1, z0: -116, z1: 352 })),
];
const onRoad = (x: number, z: number) => ROADS.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
/** Painted crossings are at corners and in NORTH_CROSSINGS. Anything further than this is mid-block. */
const CORNER = 6;
const NS = ROADS.filter((r) => r.z1 - r.z0 > 50), EW = ROADS.filter((r) => r.x1 - r.x0 > 50);
const onPaintedCrossing = (x: number, z: number) =>
  NORTH_CROSSINGS.some((c) => {
    const pad = c.width * 0.5 + 1.5;
    return (
      x >= Math.min(c.a[0], c.b[0]) - pad &&
      x <= Math.max(c.a[0], c.b[0]) + pad &&
      z >= Math.min(c.a[1], c.b[1]) - pad &&
      z <= Math.max(c.a[1], c.b[1]) + pad
    );
  });
const midBlock = (x: number, z: number) =>
  !onPaintedCrossing(x, z) &&
  !NS.some((n) => x > n.x0 - CORNER && x < n.x1 + CORNER && EW.some((e) => z > e.z0 - CORNER && z < e.z1 + CORNER));

const wallGap = (x: number, z: number) => {
  let best = Infinity;
  for (const w of WALLS) {
    if (x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1) return -1;
    const d = Math.hypot(x - Math.max(w.x0, Math.min(x, w.x1)), z - Math.max(w.z0, Math.min(z, w.z1)));
    if (d < best) best = d;
  }
  return best;
};

interface Person { id: string; x: number; z: number; heading: number; speed: number; hasProvenance?: boolean }
/** Half a body's width: closer than this to a wall, a shoulder is in it. */
const SHOULDER = 0.22;

class Watch {
  private last = new Map<string, Person & { road: boolean }>();
  private walking = 0; private following = 0; private roadTime = 0; private midRoad = 0;
  private overlap = 0; private seen = 0; private clipped = 0; private inside = 0; private fence = 0;
  private furniture = 0; private withProv = 0;
  private crossings = new Map<string, number>();
  private tiles = new Map<string, number>();
  look(people: readonly Person[]) {
    for (const p of people) {
      this.seen++;
      if (p.hasProvenance) this.withProv++;
      const gap = wallGap(p.x, p.z);
      if (gap < 0) this.inside++; else if (gap < SHOULDER) this.clipped++;
      if (touchesStreetObstacle(p.x, p.z, 0.22)) this.furniture++;
      if (people.some((o) => o !== p && Math.hypot(o.x - p.x, o.z - p.z) < 0.4)) this.overlap++;
      const road = onRoad(p.x, p.z), was = this.last.get(p.id);
      const near = was && Math.hypot(was.x - p.x, was.z - p.z) < 6;
      if (near && FENCES.some((f) => segmentsIntersect(was.x, was.z, p.x, p.z, f.ax, f.az, f.bx, f.bz))) this.fence++;
      if (road && midBlock(p.x, p.z)) this.midRoad++;
      if (near && road && !was.road && midBlock(p.x, p.z)) {
        const spot = `${Math.round(p.x / 4) * 4},${EW.find((e) => p.z > e.z0 && p.z < e.z1)?.z0 ?? "ns"}`;
        this.crossings.set(spot, (this.crossings.get(spot) ?? 0) + 1);
      }
      this.last.set(p.id, { ...p, road });
      if (road) this.roadTime++;
      if (p.speed < 0.3) continue;
      this.walking++;
      const tile = `${Math.round(p.x)},${Math.round(p.z)}`;
      this.tiles.set(tile, (this.tiles.get(tile) ?? 0) + 1);
      // In a line: somebody within five metres straight ahead, going the same way, in the same half-metre track.
      const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
      if (people.some((o) => {
        if (o === p || o.speed < 0.3 || Math.cos(o.heading - p.heading) < 0.94) return false;
        const dx = o.x - p.x, dz = o.z - p.z, ahead = dx * fx + dz * fz;
        return ahead > 0.4 && ahead < 5 && Math.abs(dx * fz - dz * fx) < 0.25;
      })) this.following++;
    }
  }
  result() {
    const pct = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : 0);
    const spots = [...this.crossings].sort((a, b) => b[1] - a[1]), all = spots.reduce((n, s) => n + s[1], 0);
    const busy = [...this.tiles.values()].sort((a, b) => b - a), steps = busy.reduce((a, b) => a + b, 0);
    let sum = 0, half = 0;
    while (sum < steps / 2) sum += busy[half++];
    return {
      inALine: pct(this.following, this.walking),
      onRoad: pct(this.roadTime, this.seen),
      onRoadMidBlock: pct(this.midRoad, this.seen),
      midBlockCrossings: all,
      topTwoSpotsShare: pct((spots[0]?.[1] ?? 0) + (spots[1]?.[1] ?? 0), all),
      topSpots: spots.slice(0, 3).map(([at, n]) => `${at}: ${n}`),
      /** Square metres of pavement that carry half of all the walking. */
      halfOfWalkingOn: half,
      insideWall: pct(this.inside, this.seen),
      shoulderInWall: pct(this.clipped, this.seen),
      throughFence: this.fence,
      throughFurniture: this.furniture,
      overlapping: pct(this.overlap, this.seen),
      withProvenance: pct(this.withProv, this.seen),
    };
  }
}

// ------------------------------------------------------------------ passersby
const PLACES = [
  { name: "Lil Bit Lane, west end", x: -18, z: 8, turn: -Math.PI / 2 },
  { name: "Blocc Boy Blvd", x: -10, z: 47, turn: Math.PI / 2 },
  { name: "Back Street Blvd", x: 100, z: 248, turn: Math.PI / 2 },
  { name: "Cerveza Blvd, Rio Gabriel", x: 236, z: 8, turn: Math.PI / 2 },
  { name: "West No Love Lane, South-West", x: -30, z: 204, turn: Math.PI / 2 },
  { name: "East No Love Lane, South-East", x: 215, z: 204, turn: Math.PI / 2 },
  { name: "Nawf Avenue", x: 0, z: -300, turn: 0 },
  { name: "Downtown", x: 106, z: 0, turn: 0 },
];

function passersby(place: (typeof PLACES)[number], minutes: number, count: number, hourOfDay = 14) {
  const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 20261226 });
  const player = { x: place.x, z: place.z }, fx = Math.sin(place.turn), fz = Math.cos(place.turn);
  const seen = (x: number, z: number) => (x - player.x) * fx + (z - player.z) * fz > 0;
  const watch = new Watch();
  const kindCounts = new Map<string, number>();
  let unaffiliatedOnDangerNoReason = 0;
  let totalKindSamples = 0;
  crowd.step(0, { player, seen, targetCount: count, hourOfDay, danger: null });
  let most = 0;
  let totalStepMs = 0;
  const totalSteps = minutes * 60 * 30;
  for (let t = 0; t < totalSteps; t++) {
    const t0 = performance.now();
    const people = crowd.step(1 / 30, { player, seen, targetCount: count, hourOfDay, danger: null });
    totalStepMs += performance.now() - t0;
    most = Math.max(most, people.length);
    if (t % 15) continue;
    for (const w of people) {
      totalKindSamples++;
      kindCounts.set(w.kind, (kindCounts.get(w.kind) ?? 0) + 1);
      if (isOrdinaryCivilianKind(w.kind) && !w.provenance?.hasLocalTie) {
        const reading = crowd.dangerField.evaluateAt(w.x, w.z, hourOfDay);
        if (reading.isDangerous) {
          const reason = w.provenance?.reason ?? "";
          const hurrying =
            w.doing === "flee" ||
            reason.includes("avoid") ||
            reason.includes("detour") ||
            reason.includes("calmer") ||
            reason.includes("steering clear");
          if (!hurrying) unaffiliatedOnDangerNoReason++;
        }
      }
    }
    watch.look(people.map((w) => ({
      id: w.id,
      x: w.x,
      z: w.z,
      heading: w.heading,
      speed: w.speed,
      hasProvenance: Boolean(w.provenance?.originLabel && w.provenance?.destinationLabel && w.provenance?.reason),
    })));
  }
  const topKinds = [...kindCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k, n]) => `${k} ${Math.round((n / Math.max(1, totalKindSamples)) * 100)}%`)
    .join(", ");
  return {
    place: place.name,
    people: most,
    avgStepMs: Math.round((totalStepMs / Math.max(1, totalSteps)) * 1000) / 1000,
    ...watch.result(),
    unaffiliatedOnDangerNoReason,
    topKinds,
  };
}

/** Night hot-block check (23:00): compares rough ground (Mason frontline, Lil Bit) vs calm Downtown. */
function nightHotBlocks() {
  const spots = [
    { name: "Mason St Frontline (Nawf, 23:00)", x: 74, z: -225, turn: 0 },
    { name: "Lil Bit Lane (Reservoir, 23:00)", x: -18, z: 8, turn: -Math.PI / 2 },
    { name: "Downtown (Civic Core, 23:00)", x: 106, z: 0, turn: 0 },
  ];
  return spots.map((s) => {
    const r = passersby(s, 3, 60, 23);
    return {
      place: r.place,
      people: r.people,
      unaffiliatedOnDangerNoReason: r.unaffiliatedOnDangerNoReason,
      insideWall: r.insideWall,
      throughFurniture: r.throughFurniture,
      topKinds: r.topKinds,
    };
  });
}

/** Fleeing stress check across all audited districts (including The Nawf, Downtown, SW & SE). */
function fleeingCheck() {
  const watch = new Watch();
  for (const place of PLACES) {
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 20261226 });
    const player = { x: place.x, z: place.z };
    const seen = () => true;
    crowd.step(0, { player, seen, targetCount: 40, hourOfDay: 16, danger: null });
    for (let t = 0; t < 30 * 30; t++) {
      const danger = t >= 60 && t < 420 ? player : null;
      const people = crowd.step(1 / 30, { player, seen, targetCount: 40, hourOfDay: 16, danger });
      if (t % 5 === 0) {
        watch.look(people.map((w) => ({
          id: `${place.name}:${w.id}`,
          x: w.x,
          z: w.z,
          heading: w.heading,
          speed: w.speed,
          hasProvenance: Boolean(w.provenance?.reason),
        })));
      }
    }
  }
  const r = watch.result();
  return {
    insideWall: r.insideWall,
    shoulderInWall: r.shoulderInWall,
    throughFence: r.throughFence,
    throughFurniture: r.throughFurniture,
    overlapping: r.overlapping,
  };
}

// ------------------------------------------------------------------ named people
function namedPeople() {
  let state = newGame("Audit", "reservoir", 77, { openCity: true });
  const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
  sim.setCameraInArea(true);
  // As the game does (strip/living.ts): the story cast are held to their posts.
  sim.setNarrativeObligations(storyPostObligations(sim.profiles, state));
  const watch = new Watch(), step = 1 / 20;
  const homes = new Map<string, number>(), hood = new Map<string, Set<string>>();
  const activities = new Map<string, number>();
  let deepNight = 0, outAtNight = 0, seen = 0, worst = 0, tick = 0;
  for (let t = 0; t < CYCLE_MS / 1000 / step; t++) {
    state = advanceActiveTime(state, step * 1000);
    sim.updateWithClock(step, worldTime(state));
    if (++tick % 10) continue;
    const npcs = sim.getNpcs();
    watch.look(
      npcs
        .filter((n) => !n.isIndoors)
        .map((n) => ({
          id: n.id,
          x: n.x,
          z: n.z,
          heading: n.facing,
          speed: n.speed,
          hasProvenance: Boolean(n.homeDestinationId && n.goal.destinationLabel && n.goal.reason),
        })),
    );
    for (const n of npcs) {
      seen++;
      activities.set(n.goal.activity, (activities.get(n.goal.activity) ?? 0) + 1);
      const d = districtAt(n.x, n.z).title;
      if (!hood.has(d)) hood.set(d, new Set());
      hood.get(d)!.add(n.id);
    }
    const minute = worldTime(state).minuteOfDay;
    if (minute < 120 || minute > 270) continue;
    // Two to half past four in the morning: who is out of doors, and how many on one doorstep.
    deepNight++;
    homes.clear();
    for (const n of npcs) {
      if (n.isIndoors || wallGap(n.x, n.z) < 0) continue;
      outAtNight++;
      if (n.atDestinationId) homes.set(n.atDestinationId, (homes.get(n.atDestinationId) ?? 0) + 1);
    }
    worst = Math.max(worst, ...homes.values());
  }
  return {
    people: sim.getNpcs().length,
    ...watch.result(),
    outdoorsAtThreeAm: Math.round((outAtNight / Math.max(1, deepNight)) * 10) / 10,
    mostOnOneDoorstepAtThreeAm: worst,
    seenIn: Object.fromEntries([...hood].map(([d, who]) => [d, who.size])),
    timeSpent: Object.fromEntries([...activities].sort((a, b) => b[1] - a[1]).map(([a, n]) => [a, `${Math.round((n / seen) * 100)}%`])),
    averageStepMs: Math.round(sim.getPerformanceStats().avgStepMs * 1000) / 1000,
  };
}

const report = {
  passersby: PLACES.map((p) => passersby(p, 10, 60)),
  nightHotBlocks: nightHotBlocks(),
  fleeing: fleeingCheck(),
  named: namedPeople(),
};
if (process.argv.includes("--json")) console.log(JSON.stringify(report, null, 2));
else {
  console.table(report.passersby.map(({ topSpots, topKinds, ...r }) => r));
  console.log("\nHood demographic mix (14:00, top 4 kinds per street)");
  for (const p of report.passersby) console.log(`  ${p.place}: ${p.topKinds}`);
  for (const p of report.passersby) if (p.topSpots.length) console.log(`${p.place}: busiest mid-block crossings (x,road): ${p.topSpots.join(" | ")}`);
  console.log("\nNight & rough-block check (23:00)");
  console.table(report.nightHotBlocks);
  console.log("\nFleeing stress check (all audited districts)");
  console.log(report.fleeing);
  console.log("\nNamed people, one campaign day");
  console.log(report.named);
}
