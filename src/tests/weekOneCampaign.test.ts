import { afterEach, expect, it, vi } from "vitest";
import { anchorById } from "../strip/anchors";
import { PreviewSession } from "../strip/previewSession";

const mega = "mega";
const market = "reservoir.lil-jays";
const lot = "south.the-lot";

afterEach(() => vi.unstubAllGlobals());

it("starts The Chains by default and preserves an isolated or saved open-city bypass", () => {
  const slots = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => slots.get(key) ?? null,
    setItem: (key: string, value: string) => slots.set(key, value),
  });
  const presence = { peopleAt: () => [] };
  const fresh = new PreviewSession(presence, { mode: "campaign" });
  expect(fresh.state.incidents["the-chains"]).toMatchObject({ startedDay: 1, status: "active" });
  const named = new PreviewSession(presence, { mode: "campaign", start: "new", name: "Morgan" });
  expect(named.player.name).toBe("Morgan");
  expect(named.state.incidents["the-chains"]?.status).toBe("active");
  expect(named.save((state) => state)).toBeNull();
  // A compatible save from before Day 2 availability was enforced on boot.
  expect(named.save((state) => {
    const older = structuredClone(state);
    older.characters.quanny.availableDay = 1;
    return older;
  })).toBeNull();
  const continued = new PreviewSession(presence, { mode: "campaign", start: "continue", openCity: true });
  expect(continued.state).toEqual(named.state);
  const bypass = new PreviewSession(presence, { mode: "campaign", start: "new", openCity: true });
  expect(bypass.state.incidents["the-chains"]).toBeUndefined();
  expect(bypass.state.streetLife?.legacy).toBe(true);
  const sandbox = new PreviewSession(presence, { mode: "sandbox", openCity: true });
  expect(sandbox.state.incidents["the-chains"]).toBeUndefined();
  sandbox.save((state) => state);
  expect(new PreviewSession(presence, { mode: "campaign" }).state).toEqual(named.state);
});

it("uses fresh mapped presence for Mega and introduces Quanny only from Day 2", () => {
  let people = ["quanny"];
  const session = new PreviewSession({ peopleAt: () => people }, { mode: "campaign", start: "new" });
  const marketAnchor = anchorById(market)!;
  const lotAnchor = anchorById(lot)!;
  const meet = { type: "meetQuanny", targetId: "quanny" } as const;
  expect(session.arrive(marketAnchor)).toBe(true);
  expect(session.state.quanny.met).toBe(false);
  expect(session.run(marketAnchor, meet).error).toBeTruthy();
  people = ["bam"];
  const greeting = session.talk(session.observe(people, market), "bam").actions.find(
    ({ command }) => command.type === "greet",
  );
  expect(greeting?.error).toBeNull();
  people = [mega];
  expect(session.arrive(lotAnchor)).toBe(true);
  const observation = session.observe(people, lot, mega);
  expect(observation).toMatchObject({ zone: "south", locationId: lot });
  expect(session.talk(observation, mega).actions.some(
    ({ command }) => command.type === "location" && command.command.responseId === "promise",
  )).toBe(true);

  session.skip(1440);
  expect(session.state.day).toBe(2);
  people = [];
  expect(session.arrive(marketAnchor)).toBe(true);
  expect(session.state.quanny.met).toBe(false);
  expect(session.run(marketAnchor, meet).error).toBeTruthy();
  people = ["quanny"];
  expect(session.run(marketAnchor, meet).error).toBeNull();
  expect(session.state.quanny.meetingDay).toBe(2);
  expect(session.run(marketAnchor, meet).error).toBeTruthy();
  expect(session.state.encounters.filter((entry) => entry.definitionId === "quanny")).toHaveLength(1);
});
