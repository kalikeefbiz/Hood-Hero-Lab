import { describe, expect, it } from "vitest";
import { CYCLE_MS } from "../content/worldClock";
import { newGame } from "../core/Simulation";
import { advanceActiveTime, worldTime } from "../core/TimeSystem";
import { AvatarAdapter } from "../render/AvatarAdapter";
import {
  buildNavGraphIndex,
  clockCrowdScale,
  DEFAULT_CITY_PLACE_INDEX,
  findNavPath,
  isPointWalkable,
  NPC_COLLISION_RADIUS,
  reconcileSimFromCampaign,
  StreetCrowdSim,
  touchesStreetObstacle,
} from "../sim";
import { streetHeight } from "../strip/centralMap";
import { DISTRICT_FRAMES, inBounds } from "../strip/cityGeography";
import { FENCES, WALLS } from "../strip/cityMap";
import { PASSERSBY_NAV_MAP, RESERVOIR_NAV_MAP } from "../strip/navMap";
import { NORTH_DOORS, NORTH_SPOTS } from "../strip/northDoors";
import { storyPostObligations } from "../strip/storyPosts";

describe("G6 Stage 2 — Everyone has a reason to be here", () => {
  it("connects all 256 Nawf & Downtown doors, 10 spots, and Nawf Ave Station stairs into one walkable city graph", () => {
    const resIdx = buildNavGraphIndex(RESERVOIR_NAV_MAP);
    expect(new Set(resIdx.componentByNodeId.values()).size).toBe(1);

    const idx = buildNavGraphIndex(PASSERSBY_NAV_MAP);
    expect(new Set(idx.componentByNodeId.values()).size).toBe(1);

    for (const d of NORTH_DOORS) {
      const node = idx.nodeById.get(`ndoor:${d.id}`);
      expect(node, `missing ndoor:${d.id}`).toBeDefined();
      expect(isPointWalkable(node!.x, node!.z, PASSERSBY_NAV_MAP, NPC_COLLISION_RADIUS), d.id).toBe(true);
      if (d.hood === "nawf") {
        expect(resIdx.nodeById.has(`ndoor:${d.id}`), `missing Nawf ndoor:${d.id} on RESERVOIR_NAV_MAP`).toBe(true);
      }
    }
    for (const s of NORTH_SPOTS) {
      const node = idx.nodeById.get(`nspot:${s.id}`);
      expect(node, `missing nspot:${s.id}`).toBeDefined();
      expect(isPointWalkable(node!.x, node!.z, PASSERSBY_NAV_MAP, NPC_COLLISION_RADIUS), s.id).toBe(true);
    }

    // Station platform (6.84 m up) is reached strictly via the stairs from nawf-1-3-door-0.
    const toPlatform = findNavPath(resIdx, "door:reservoir.lil-jays", "nspot:nawf-1-3-spot-0");
    expect(toPlatform).not.toBeNull();
    expect(toPlatform!).toContain("ndoor:nawf-1-3-door-0");
    expect(toPlatform!.some((id) => id.startsWith("sw:nawf-stairs:"))).toBe(true);
    const platNode = resIdx.nodeById.get("nspot:nawf-1-3-spot-0")!;
    expect(streetHeight(platNode.x, platNode.z)).toBeCloseTo(6.84, 1);

    // CityPlaceIndex catalogs all districts including Nawf & Downtown.
    expect(DEFAULT_CITY_PLACE_INDEX.byHood.get("nawf")?.length ?? 0).toBeGreaterThan(150);
    expect(DEFAULT_CITY_PLACE_INDEX.byHood.get("downtown")?.length ?? 0).toBeGreaterThan(60);
    expect(DEFAULT_CITY_PLACE_INDEX.byHood.get("reservoir")?.length ?? 0).toBeGreaterThan(20);
  });

  it("populates The Nawf and Downtown with purposeful, zero-collision crowds", () => {
    const spots = [
      { name: "Nawf Ave", x: 0, z: -300, bounds: DISTRICT_FRAMES.nawf.bounds },
      { name: "Downtown", x: 106, z: 0, bounds: DISTRICT_FRAMES.downtown.bounds },
    ];
    for (const spot of spots) {
      const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 20261226 });
      const player = { x: spot.x, z: spot.z };
      const seen = () => true;
      crowd.step(0, { player, seen, targetCount: 45, hourOfDay: 14, danger: null });

      let insideWall = 0;
      let furnitureHits = 0;
      let inBoundsCount = 0;
      let withProv = 0;
      let samples = 0;

      for (let t = 0; t < 30 * 90; t++) {
        const people = crowd.step(1 / 30, { player, seen, targetCount: 45, hourOfDay: 14, danger: null });
        if (t % 15 !== 0) continue;
        for (const p of people) {
          samples++;
          if (inBounds(spot.bounds, p.x, p.z)) inBoundsCount++;
          if (p.provenance?.originLabel && p.provenance?.destinationLabel && p.provenance?.reason) withProv++;
          if (WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1)) insideWall++;
          if (touchesStreetObstacle(p.x, p.z, 0.22)) furnitureHits++;
        }
      }

      expect(inBoundsCount, `${spot.name} must have active people`).toBeGreaterThan(500);
      expect(withProv).toBe(samples);
      expect(insideWall, `${spot.name} wall penetrations`).toBe(0);
      expect(furnitureHits, `${spot.name} street furniture hits`).toBe(0);
    }
  });

  it("takes people indoors through real doors and returns the exact same person from the same door", () => {
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 4242 });
    const player = { x: 83, z: 4 }; // Civic Plaza / Downtown (dense enterable doors)
    const seen = () => true;
    crowd.step(0, { player, seen, targetCount: 50, hourOfDay: 13, danger: null });

    const entered = new Map<string, { look: number; kind: string; placeId: string }>();
    const reemergedSameDoor = new Set<string>();

    // Run 3.5 simulated minutes at 15 Hz so walkers walk into doors, dwell 18–45 s, and step back out.
    for (let t = 0; t < 15 * 210; t++) {
      const outdoor = crowd.step(1 / 15, { player, seen, targetCount: 50, hourOfDay: 13, danger: null });
      const outdoorById = new Map(outdoor.map((p) => [p.id, p]));
      for (const indoor of crowd.getIndoorWalkers()) {
        if (!entered.has(indoor.id)) {
          entered.set(indoor.id, { look: indoor.look, kind: indoor.kind, placeId: indoor.placeId });
        }
        // An indoor person must NOT be drawn outdoors simultaneously.
        expect(outdoorById.has(indoor.id)).toBe(false);
      }
      for (const [id, info] of entered) {
        const back = outdoorById.get(id);
        if (!back) continue;
        const place = DEFAULT_CITY_PLACE_INDEX.byId.get(info.placeId);
        if (place && Math.hypot(back.x - place.x, back.z - place.z) < 4.0) {
          expect(back.look).toBe(info.look);
          expect(back.kind).toBe(info.kind);
          reemergedSameDoor.add(id);
        }
      }
    }

    expect(entered.size, "walkers must enter real doors").toBeGreaterThan(5);
    expect(reemergedSameDoor.size, "same person must emerge from the same door").toBeGreaterThan(2);
  });

  it("shifts crowd density and makeup with the clock (busy afternoon vs thin 3 AM night)", () => {
    expect(clockCrowdScale(14, "downtown")).toBe(1);
    expect(clockCrowdScale(3, "downtown")).toBeLessThan(0.25);
    expect(clockCrowdScale(3, "reservoir")).toBeLessThan(0.35);

    const runAtHour = (hourOfDay: number) => {
      const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 777 });
      const player = { x: 83, z: 4 };
      const people = crowd.step(0, { player, seen: () => true, targetCount: 60, hourOfDay, danger: null });
      return people.length;
    };

    const midday = runAtHour(14);
    const threeAm = runAtHour(3);
    expect(midday).toBeGreaterThanOrEqual(45);
    expect(threeAm).toBeLessThanOrEqual(15);
    expect(midday).toBeGreaterThan(threeAm * 3);
  });

  it("puts most named NPCs indoors at 3 AM, omits them from AvatarAdapter & peopleNear, and promotes engine-known BYSTANDERS", () => {
    let state = newGame("Stage2", "reservoir", 77, { openCity: true });
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    const adapter = new AvatarAdapter();

    // All four engine-known BYSTANDERS are now live in LivingBlockSim (Loco/Panic stay out).
    const ids = new Set(sim.getNpcs().map((n) => n.id));
    expect(ids.has("pablo")).toBe(true);
    expect(ids.has("contact-angels")).toBe(true);
    expect(ids.has("contact-blips")).toBe(true);
    expect(ids.has("contact-muds")).toBe(true);
    expect(ids.has("loco")).toBe(false);
    expect(ids.has("panic")).toBe(false);

    // Advance one full campaign day at 0.25 s (matching MAX_UPDATE_DT) and sample 02:30..04:00 AM.
    sim.setCameraInArea(true);
    const step = 0.25;
    let nightTicks = 0;
    let totalOutdoorsAtNight = 0;
    let maxOnOneDoorstep = 0;
    let anyWallHit = 0;

    for (let t = 0; t < Math.ceil(CYCLE_MS / (step * 1000)); t++) {
      state = advanceActiveTime(state, step * 1000);
      sim.updateWithClock(step, worldTime(state));
      const min = worldTime(state).minuteOfDay;
      const npcs = sim.getNpcs();
      for (const n of npcs) {
        if (WALLS.some((w) => n.x > w.x0 && n.x < w.x1 && n.z > w.z0 && n.z < w.z1)) anyWallHit++;
      }
      if (min >= 150 && min <= 240) {
        nightTicks++;
        const outdoor = npcs.filter((n) => !n.isIndoors);
        totalOutdoorsAtNight += outdoor.length;
        const rendered = adapter.sync(sim, 1);
        expect(rendered.length).toBe(outdoor.length);
        const byDoor = new Map<string, number>();
        for (const n of outdoor) {
          if (n.atDestinationId) byDoor.set(n.atDestinationId, (byDoor.get(n.atDestinationId) ?? 0) + 1);
        }
        maxOnOneDoorstep = Math.max(maxOnOneDoorstep, ...byDoor.values());
        // Sleeping indoor NPCs must not appear in outdoor peopleNear queries.
        const sleeping = npcs.find((n) => n.isIndoors);
        if (sleeping) {
          expect(sim.peopleNear(sleeping.x, sleeping.z, 2).some((p) => p.characterId === sleeping.id)).toBe(false);
        }
      }
    }

    expect(anyWallHit).toBe(0);
    expect(nightTicks).toBeGreaterThan(0);
    const avgOutdoors = totalOutdoorsAtNight / nightTicks;
    expect(avgOutdoors, "most of the city must be indoors asleep at 3 AM").toBeLessThan(10);
    expect(maxOnOneDoorstep).toBeLessThanOrEqual(2);
    expect(FENCES.length).toBeGreaterThan(0);
  });

  it("walks people all the way up City Hall's steps before they go in", () => {
    const crowd = new StreetCrowdSim({ navMap: PASSERSBY_NAV_MAP, seed: 9 });
    const at = { player: { x: 83, z: 6 }, seen: () => true, targetCount: 60, hourOfDay: 11, danger: null };
    crowd.step(0, at);
    let out = new Map<string, { x: number; z: number }>(), entered = 0;
    for (let t = 0; t < 30 * 240; t++) {
      const now = new Map(crowd.step(1 / 30, at).map((p) => [p.id, { x: p.x, z: p.z }]));
      for (const inside of crowd.getIndoorWalkers()) {
        const last = out.get(inside.id), place = DEFAULT_CITY_PLACE_INDEX.byId.get(inside.placeId)!;
        if (!last || inside.placeLabel !== "Stixx City Hall") continue;
        entered++;
        expect(Math.hypot(last.x - place.doorX, last.z - place.doorZ)).toBeLessThan(0.4);
      }
      out = now;
    }
    expect(entered).toBeGreaterThan(3);
  });

  it("keeps shop owners where the player can meet them, and lets the story cast sleep, as the live game runs it", () => {
    let state = newGame("Stage2", "reservoir", 77, { openCity: true });
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    sim.setCameraInArea(true);
    sim.setNarrativeObligations(storyPostObligations(sim.profiles, state));
    const owners = ["ms-tonya", "unc-ray", "reggie-auto", "nell-price", "mr-lewis"];
    let hidden = 0, night = 0, out = 0;
    for (let t = 0; t < Math.ceil(CYCLE_MS / 250); t++) {
      state = advanceActiveTime(state, 250);
      sim.updateWithClock(0.25, worldTime(state));
      const minute = worldTime(state).minuteOfDay;
      for (const n of sim.getNpcs()) {
        if (owners.includes(n.id) && n.goal.activity === "work_shift" && n.isIndoors) hidden++;
        // In bed means in bed, obligation or not.
        if (minute > 150 && minute < 240 && ["pablo", "contact-angels", "contact-blips", "contact-muds"].includes(n.id)) {
          night++;
          if (!n.isIndoors) out++;
        }
      }
    }
    expect(hidden).toBe(0);
    expect(night).toBeGreaterThan(0);
    expect(out / night).toBeLessThan(0.05);
  });
});
