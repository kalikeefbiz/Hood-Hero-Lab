import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { newGame } from "../core/Simulation";
import { advanceActiveTime, worldTime } from "../core/TimeSystem";
import { reconcileSimFromCampaign, extractSimSnapshot } from "../sim";
import { queryGangWorld } from "../systems/gang";
import { withSimulationSnapshot, campaignSimulationSnapshot } from "../persistence/SimulationSnapshot";
import { HOUSEHOLDS } from "../strip/cityMap";
import { RESERVOIR_NAV_MAP } from "../strip/navMap";
import { CITY_CHARACTER_ASSETS, LIKENESS_CHARACTERS, createCityCharacterAssets } from "../strip/characterAssets";
import { AvatarAdapter } from "../render/AvatarAdapter";

// The walkable Reservoir host (src/strip) on the BHWE contracts: households from Claude's map,
// the campaign clock, Claude's asset registry and the simulation checkpoint.
describe("BHWE 0.1 live Reservoir host", () => {
  const state = newGame("Host", "reservoir", 77, { openCity: true });

  it("houses every Reservoir gang member, so nobody sleeps on Lil Jay's stoop", () => {
    const housed = new Set(HOUSEHOLDS.flatMap((h) => [...h.residents, ...h.canonResidents]));
    const members = queryGangWorld(state).characters.filter((c) => c.home === "reservoir" && c.affiliation === "blocks");
    expect(members.length).toBeGreaterThan(10);
    expect(members.filter((c) => !housed.has(c.id)).map((c) => c.id)).toEqual([]);
    // Each resident is in exactly one household and every household property is a mapped house.
    const all = HOUSEHOLDS.flatMap((h) => h.residents);
    expect(new Set(all).size).toBe(all.length);
    for (const h of HOUSEHOLDS) expect(RESERVOIR_NAV_MAP.nodes.some((n) => n.id === `home:${h.propertyId}`)).toBe(true);
    for (const id of all) expect(state.characters[id], id).toBeDefined();
  });

  it("drives the simulation from the campaign clock; at night the market door is not a dormitory", () => {
    let s = state;
    const { sim } = reconcileSimFromCampaign(s, { navMap: RESERVOIR_NAV_MAP });
    // Play through to 01:00 on the campaign clock in 1 s frames.
    let atNight = 0, nights = 0;
    for (let f = 0; f < 12 * 60; f++) {
      s = advanceActiveTime(s, 1000);
      sim.updateWithClock(1, worldTime(s));
      const t = worldTime(s);
      if (!t.isDaytime && (t.minuteOfDay > 22 * 60 || t.minuteOfDay < 5 * 60)) { nights++; atNight += sim.peopleHere("reservoir.lil-jays").length; }
    }
    expect(sim.getClock().minuteOfDay).toBeCloseTo(worldTime(s).minuteOfDay, 6);
    expect(nights).toBeGreaterThan(0);
    expect(atNight / nights).toBeLessThan(3);
  });

  it("plays each likeness character at its delivery's measured height and clip speeds, from the same file", () => {
    for (const id of LIKENESS_CHARACTERS) {
      const m = JSON.parse(fs.readFileSync(path.join("art/incoming", id, "manifest.json"), "utf8"));
      const e = CITY_CHARACTER_ASSETS[id];
      expect(e.heightM, id).toBeCloseTo(m.heightM, 2);
      expect(e.clipSpeedMps, id).toEqual({ walk: m.clips.Walk.speedMps, run: m.clips.Run.speedMps });
      // A walk measured at 0 never plants a foot (the library Walk paddles): no playback speed fixes that.
      expect(m.clips.Walk.speedMps, id).toBeGreaterThan(1);
      expect(fs.readFileSync(path.join("public", e.modelUrl)).equals(fs.readFileSync(path.join("art/incoming", id, `${id}.glb`))), id).toBe(true);
    }
  });

  it("registers only canonical characters with files that exist", () => {
    const registry = createCityCharacterAssets();
    expect(registry.listIds()).toEqual(Object.keys(CITY_CHARACTER_ASSETS).sort());
    for (const id of registry.listIds()) {
      expect(state.characters[id], id).toBeDefined();
      const e = registry.get(id)!;
      for (const f of [e.modelUrl, ...Object.values(e.clips)]) {
        expect(fs.existsSync(path.join("public", f!.split("#")[0])), f).toBe(true);
      }
    }
    // Gemini's adapter reads the registry: approved rigs for those ids, labeled stand-ins for the rest.
    const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
    const poses = new AvatarAdapter(registry).sync(sim, 0);
    expect(poses.find((p) => p.id === "quanny")?.isTemporaryVisual).toBe(false);
    expect(poses.find((p) => p.id === "ty-ty")?.isTemporaryVisual).toBe(true);
  });

  it("captures a checkpoint the campaign accepts at a fractional minute and restores it", () => {
    let s = advanceActiveTime(state, 4321);
    const { sim } = reconcileSimFromCampaign(s, { navMap: RESERVOIR_NAV_MAP });
    for (let i = 0; i < 40; i++) { s = advanceActiveTime(s, 50); sim.updateWithClock(0.05, worldTime(s)); }
    expect(Number.isInteger(worldTime(s).minuteOfDay)).toBe(false);
    sim.applyAuthoritativeClock(worldTime(s));
    const saved = withSimulationSnapshot(s, extractSimSnapshot(sim));
    expect(campaignSimulationSnapshot(saved)).toBeDefined();
    const back = reconcileSimFromCampaign(JSON.parse(JSON.stringify(saved)), { navMap: RESERVOIR_NAV_MAP });
    expect(back.restoredFromSnapshot).toBe(true);
    expect(back.sim.getNpcs().map((n) => n.id).sort()).toEqual(sim.getNpcs().map((n) => n.id).sort());
  });
});
