// The walkable host hands the simulation's NPC intentions and rumors to the engine, and the news
// panel reads the engine's player-safe channels. These tests drive the host session the same way
// strip.html does (sandbox mode: no storage).
import { describe, expect, it } from "vitest";
import { PreviewSession } from "../strip/previewSession";
import { informationChannelsView } from "../presentation/PlayerInformation";
import { acknowledgeActivityFeed } from "../systems/InformationChannels";
import { isAtWar, politicsOf } from "../systems/FactionDiplomacy";
import type { AutonomousIntentionProposal } from "../sim/agency/types";
import type { InformationPropagationSnapshot, RumorPacket } from "../sim/informationPropagation";

const noPresence = { peopleAt: () => [] as string[] };
const fresh = () => new PreviewSession(noPresence, { mode: "sandbox", seed: 2026 });

function reachWeekTwo(s: PreviewSession) {
  while (s.state.day < 15 && !politicsOf(s.state).stationIncident.resolved) s.nextDay();
}

function proposal(over: Partial<AutonomousIntentionProposal>): AutonomousIntentionProposal {
  return {
    id: "p-1",
    kind: "npc_social_exchange",
    actorId: "baby-reek",
    controllerKind: "ordinary",
    targetId: "tay-savage",
    zone: "reservoir",
    day: 1,
    minuteOfDay: 600,
    motive: "check in",
    contextTags: [],
    ...over,
  };
}

function rumorFor(eventId: string, heard: boolean): InformationPropagationSnapshot {
  const r: RumorPacket = {
    id: `sim-rumor:${eventId}`,
    sourceEventId: eventId,
    title: "Altercation at Nawf Ave Station",
    summary: "Quanny and Baby Canon had an altercation at Nawf Ave Station.",
    kind: "faction-development",
    zone: "nawf",
    locationId: "nawf.el-station",
    actorIds: ["quanny", "babycanon"],
    factionIds: ["blocks", "angels"],
    visibility: "street_public",
    originDay: 9,
    originMinute: 600,
    holders: {},
    heardByPlayer: heard,
    ...(heard ? { playerHeardFromId: "ty-ty", playerHeardDay: 9 } : {}),
  };
  return { seenEventIds: [eventId], rumors: [r], activityFeed: [], news: [] };
}

describe("walkable host: Station Incident reaches the news panel", () => {
  it("settles once in Week 2, starts the Blocc Boys–Angels war, and shows an update but no news story", () => {
    const s = fresh();
    expect(isAtWar(s.state, "blocks", "angels")).toBe(false);
    reachWeekTwo(s);
    const politics = politicsOf(s.state);
    expect(politics.stationIncident.resolved).toBe(true);
    expect(s.state.day).toBeGreaterThanOrEqual(8);
    expect(s.state.day).toBeLessThanOrEqual(10);
    expect(isAtWar(s.state, "blocks", "angels")).toBe(true);
    expect(isAtWar(s.state, "blips", "blocks")).toBe(false);
    const v = informationChannelsView(s.state);
    expect(v.activityFeed.map((f) => f.title)).toContain("Altercation at Nawf Ave Station");
    expect(v.news).toEqual([]);
    // Nobody has told the player yet: the rumor is on record but not shown as heard.
    expect(v.rumors).toEqual([]);
  });

  it("marks the feed read through the engine, once", () => {
    const s = fresh();
    reachWeekTwo(s);
    const ids = informationChannelsView(s.state).activityFeed.map((f) => f.id);
    const rev = s.revision;
    s.acknowledge(ids);
    expect(s.revision).toBe(rev + 1);
    expect(informationChannelsView(s.state).activityFeed.every((f) => f.acknowledged)).toBe(true);
    s.acknowledge(ids);
    expect(s.revision).toBe(rev + 1);
    // Pure: the engine function never edits its input.
    const before = structuredClone(s.state);
    acknowledgeActivityFeed(before, ["feed:unknown"]);
    expect(before).toEqual(s.state);
  });
});

describe("walkable host: settling the simulation's output", () => {
  it("copies a rumor the simulation spread to the player into the campaign, with who said it", () => {
    const s = fresh();
    reachWeekTwo(s);
    const eventId = politicsOf(s.state).stationIncident.eventId!;
    // Still unheard: recorded already, nothing to copy, no commit.
    let rev = s.revision;
    expect(s.settleWorld([], rumorFor(eventId, false))).toEqual({ resolved: 0, learned: 0 });
    expect(s.revision).toBe(rev);
    // Ty Ty tells the player.
    const r = s.settleWorld([], rumorFor(eventId, true));
    expect(r.learned).toBeGreaterThan(0);
    const rumors = informationChannelsView(s.state).rumors;
    expect(rumors).toHaveLength(1);
    expect(rumors[0]).toMatchObject({ title: "Altercation at Nawf Ave Station", heardFrom: "Ty Ty" });
    // Handing over the same snapshot again changes nothing.
    rev = s.revision;
    expect(s.settleWorld([], rumorFor(eventId, true))).toEqual({ resolved: 0, learned: 0 });
    expect(s.revision).toBe(rev);
  });

  it("never shows private incidents", () => {
    const s = fresh();
    const snap = rumorFor("private-1", true);
    snap.rumors[0]!.visibility = "private";
    const rev = s.revision;
    s.settleWorld([], snap);
    expect(s.revision).toBe(rev);
    expect(informationChannelsView(s.state).rumors).toEqual([]);
  });

  it("resolves NPC intentions through the engine, once each, and lets the engine refuse", () => {
    const s = fresh();
    const rev = s.revision;
    expect(s.settleWorld([proposal({})], undefined).resolved).toBe(1);
    expect(s.revision).toBe(rev + 1);
    // The same intention handed over twice is a duplicate.
    expect(s.settleWorld([proposal({})], undefined).resolved).toBe(0);
    expect(s.revision).toBe(rev + 1);
    // Ty Ty never starts beef with a Blocc Boy: refused, nothing committed.
    const before = structuredClone(s.state);
    const r = s.settleWorld(
      [proposal({ id: "p-ty", actorId: "ty-ty", controllerKind: "hero", targetId: "big-riq", contextTags: ["grievance"] })],
      undefined,
    );
    expect(r.resolved).toBe(0);
    expect(s.state).toEqual(before);
  });
});
