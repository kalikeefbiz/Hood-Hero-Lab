import { describe, expect, it } from "vitest";
import { STREETS } from "../strip/layout";
import { PLAYER_START } from "../strip/cityMap";
import { DISTRICTS, districtAt, districtOfStreet, filesOf, planStreets, streetsInReach, streetsLeftBehind, LEAVE_RADIUS, STREAM_RADIUS } from "../strip/districts";

describe("districts and the street plan", () => {
  it("puts every city street in exactly one district", () => {
    for (const s of STREETS) expect(DISTRICTS.filter((d) => d.streets.includes(s))).toHaveLength(1);
  });

  it("starts the player in the Reservoir", () => {
    expect(districtAt(PLAYER_START.x, PLAYER_START.z).id).toBe("reservoir");
  });

  it("loads only nearby start-district streets before play; everything else follows", () => {
    const plan = planStreets(STREETS, PLAYER_START);
    expect(plan.district?.id).toBe("reservoir");
    expect(plan.required.length).toBeGreaterThan(0);
    expect(plan.required.length).toBeLessThan(STREETS.length);
    for (const s of plan.required) expect(districtOfStreet(s)?.id).toBe("reservoir");
    // Nothing lost and nothing twice.
    expect(new Set([...plan.required, ...plan.background]).size).toBe(STREETS.length);
    expect(plan.required.length + plan.background.length).toBe(STREETS.length);
    // The rest of the Reservoir comes before the other districts.
    const firstOther = plan.background.findIndex((s) => districtOfStreet(s)?.id !== "reservoir");
    const lastHome = plan.background.map((s) => districtOfStreet(s)?.id).lastIndexOf("reservoir");
    expect(lastHome).toBeLessThan(firstOther === -1 ? Infinity : firstOther);
  });

  it("fetches a street before the fog could reveal it, and leaves far neighborhoods alone", () => {
    const near = (at: { x: number; z: number }) => streetsInReach(STREETS, at);
    const names = (at: { x: number; z: number }) => near(at).map((s) => districtOfStreet(s)!.id);
    expect(STREAM_RADIUS).toBeGreaterThan(160);
    const atStart = names(PLAYER_START);
    expect(atStart[0]).toBe("reservoir");
    expect(atStart.filter((d) => d === "reservoir")).toHaveLength(DISTRICTS.find((d) => d.id === "reservoir")!.streets.length);
    expect(near(PLAYER_START).some((s) => /North End|Last Chance/.test(s.name))).toBe(false);
    const atTowers = names({ x: 40, z: 211 });
    expect(atTowers.filter((d) => d === "south")).toHaveLength(DISTRICTS.find((d) => d.id === "south")!.streets.length);
    expect(atTowers).not.toContain("rio");
  });

  it("lets go of streets well behind the player, but never one it would fetch right back", () => {
    expect(LEAVE_RADIUS).toBeGreaterThan(STREAM_RADIUS + 40);
    const towers = { x: 40, z: 330 }, loaded = streetsInReach(STREETS, PLAYER_START);
    const left = streetsLeftBehind(loaded, [towers]);
    expect(left.length).toBeGreaterThan(0);
    for (const s of left) expect(streetsInReach(STREETS, towers)).not.toContain(s);
    // A story shot with the camera back home keeps home standing.
    expect(streetsLeftBehind(loaded, [towers, PLAYER_START])).toEqual([]);
  });

  it("requires all of a neighborhood preview, whose streets are in no district", () => {
    const preview = [{ ...STREETS[0], assets: [...STREETS[0].assets] }];
    const plan = planStreets(preview, PLAYER_START);
    expect(plan).toMatchObject({ district: null, background: [] });
    expect(plan.required).toHaveLength(1);
  });

  it("counts a shared file once", () => {
    expect(filesOf(STREETS).length).toBe(new Set(STREETS.flatMap((s) => s.assets.map((a) => a.file))).size);
  });
});
