import { describe, expect, it } from "vitest";
import {
  resolveAutonomousProposal,
  validateAutonomousProposal,
} from "../core/ActionEngine";
import { record } from "../core/EventLog";
import { cash } from "../core/GameState";
import { newCampaign, newGame } from "../core/Simulation";
import { advanceDay, worldTime } from "../core/TimeSystem";
import { eventPlace } from "../core/WorldEvents";
import { deserialize, serialize } from "../persistence/SaveSystem";
import {
  activityFeedView,
  informationChannelsView,
  stixxCityNewsView,
  streetRumorsView,
} from "../presentation/PlayerInformation";
import { LivingBlockSim, type AutonomousIntentionProposal } from "../sim";
import { queryGangWorld } from "../systems/gang";
import {
  publishWorldEventToChannels,
  syncSimInformationToCampaign,
} from "../systems/InformationChannels";
import {
  activeWarPairs,
  getPoliticalStance,
  isAtWar,
  politicsOf,
  setPoliticalStance,
} from "../systems/FactionDiplomacy";
import { change as changeRelationship } from "../systems/Relationships";
import { stationIncidentTargetDay } from "../systems/Season1Events";

describe("BHWE — Phase 2: Authoritative Gameplay Integration", () => {
  it("1. persists authoritative faction politics & warfare in GameState, populates GangWorldView.warfare.activeWars, and preserves backward compatibility with legacy saves", () => {
    const state = newCampaign("PoliticsPersist", 5201, { openCity: true });
    const world = queryGangWorld(state);

    // Authoritative starting warfare populated from actual persisted campaign state (no longer null).
    expect(world.warfare.activeWars).toEqual([["blips", "muds"]]);
    expect(world.warfare.startingRivalry.activeWar).toBe(false);
    expect(getPoliticalStance(state, "blocks", "backstreet")).toBe("friendly-neutral");
    expect(getPoliticalStance(state, "blocks", "blips")).toBe("friendly-neutral");
    expect(getPoliticalStance(state, "angels", "muds")).toBe("friendly-neutral");
    expect(getPoliticalStance(state, "blocks", "angels")).toBe("hostile");
    expect(getPoliticalStance(state, "blips", "muds")).toBe("active-war");

    // Authoritative diplomatic transition updates GameState.politics, GameState.factions,
    // GangWorldView, and LivingBlockSim's FactionPoliticsEngine + TerritorialEvaluator together.
    const sim = new LivingBlockSim({
      gangWorld: world,
      setMemberIds: state.crew.members,
      seed: 5201,
    });
    expect(sim.getFactionPolitics().getStance("blocks", "backstreet")).toBe("friendly_neutrality");

    setPoliticalStance(state, "blocks", "backstreet", "allied");
    expect(state.factions.blocks.allies).toContain("backstreet");
    expect(state.factions.backstreet.allies).toContain("blocks");

    // Save/load round-trip preserves persisted politics & warfare.
    const reloaded = deserialize(serialize(state));
    expect(getPoliticalStance(reloaded, "blocks", "backstreet")).toBe("allied");
    expect(activeWarPairs(reloaded)).toEqual([["blips", "muds"]]);

    sim.syncCampaignState(queryGangWorld(reloaded), { setMemberIds: reloaded.crew.members });
    expect(sim.getFactionPolitics().getStance("blocks", "backstreet")).toBe("allied");
    expect(
      sim.getTerritorialEvaluator().evaluatePosture(sim.getBehavioralProfile("quanny")!, "south"),
    ).toBe("allied");

    // Backward compatibility: pre-Phase-2 save JSON missing `politics` and `channels` deserializes cleanly.
    const raw = JSON.parse(serialize(state)) as Record<string, unknown>;
    delete raw.politics;
    delete raw.channels;
    const migrated = deserialize(JSON.stringify(raw));
    expect(migrated.politics).toBeDefined();
    expect(migrated.channels).toBeDefined();
    expect(getPoliticalStance(migrated, "blocks", "backstreet")).toBe("allied");
    expect(isAtWar(migrated, "blips", "muds")).toBe(true);
  });

  it("2. resolves Season 1 Week 2 Station Incident once off-screen, transitions Blocc Boys–Angels to warfare without involving Blips/Mudgang, and propagates through BHWE channels", () => {
    let state = newCampaign("StationIncidentRun", 5202, { openCity: true });
    const targetDay = stationIncidentTargetDay(state);
    expect(targetDay).toBeGreaterThanOrEqual(8);
    expect(targetDay).toBeLessThanOrEqual(10);

    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 5202,
    });

    // Advance day-by-day up to the day BEFORE targetDay -> not yet resolved.
    while (state.day < targetDay - 1) {
      state = advanceDay(state);
    }
    expect(politicsOf(state).stationIncident.resolved).toBe(false);
    expect(isAtWar(state, "blocks", "angels")).toBe(false);

    // Advance onto Week 2 targetDay -> unavoidable off-screen resolution.
    state = advanceDay(state);
    const incident = politicsOf(state).stationIncident;
    expect(incident.resolved).toBe(true);
    expect(incident.resolvedDay).toBe(targetDay);
    expect(incident.eventId).toBeTruthy();
    expect(incident.locationId).toBe("nawf.el-station");

    // Neither Quanny nor Baby Canon dies or is arrested.
    expect(state.characters.quanny.status).toBe("active");
    expect(state.characters.babycanon.status).toBe("active");

    // Blocc Boys & Angels enter sustained warfare; Blips & Mudgang are NOT drawn in.
    expect(isAtWar(state, "blocks", "angels")).toBe(true);
    expect(isAtWar(state, "blips", "muds")).toBe(true);
    expect(getPoliticalStance(state, "blocks", "blips")).toBe("friendly-neutral");
    expect(getPoliticalStance(state, "angels", "muds")).toBe("friendly-neutral");
    expect(getPoliticalStance(state, "blocks", "muds")).toBe("neutral");
    expect(getPoliticalStance(state, "angels", "blips")).toBe("neutral");

    // Structured authoritative event excludes player as witness/participant and suppresses local commotion.
    const ev = state.events.find((e) => e.id === incident.eventId)!;
    expect(ev).toBeDefined();
    expect(ev.actors).toEqual(["quanny", "babycanon"]);
    expect(ev.observedBy).not.toContain(state.playerId);
    expect(ev.world?.locationId).toBe("nawf.el-station");
    expect(ev.world?.zone).toBe("nawf");
    expect(ev.world?.fatalities).toBe(0);
    expect(ev.world?.arrests).toBe(0);
    expect(ev.world?.suppressLocalCommotion).toBe(true);
    expect(ev.world?.escalatesWarBetween).toEqual(["blocks", "angels"]);

    // GangWorldView reflects live active wars immediately.
    const postWorld = queryGangWorld(state);
    expect(postWorld.warfare.activeWars).toEqual([
      ["angels", "blocks"],
      ["blips", "muds"],
    ]);
    expect(postWorld.warfare.startingRivalry.activeWar).toBe(true);

    // Syncing LivingBlockSim ingests the authoritative event, escalates sim politics,
    // propagates street rumor to player, and emits 0 Stixx City News items.
    sim.syncCampaignState(postWorld, { setMemberIds: state.crew.members });
    expect(sim.getFactionPolitics().getStance("blocks", "angels")).toBe("active_warfare");
    expect(sim.getInformationPropagation().getNews()).toHaveLength(0);
    expect(stixxCityNewsView(state)).toHaveLength(0);

    sim.propagateInformationNow({
      playerHood: "reservoir",
      knownCharacterIds: ["quanny", "ty-ty"],
    });
    const syncRes = syncSimInformationToCampaign(
      state,
      sim.getInformationPropagation().serialize(),
    );
    expect(syncRes.rumorsLearnedByPlayer).toBeGreaterThanOrEqual(1);

    // Presentation contracts for Claude expose rumor + activity feed and 0 news.
    const views = informationChannelsView(state);
    expect(views.rumors.some((r) => r.text.includes("Nawf Ave Station"))).toBe(true);
    expect(views.activityFeed.some((f) => f.text.includes("Nawf Ave Station"))).toBe(true);
    expect(views.news).toHaveLength(0);

    // Persists across save/load and NEVER resolves a second time on subsequent days.
    let reloaded = deserialize(serialize(state));
    const eventCountBefore = reloaded.events.filter(
      (e) => e.presentationKey === "season1:station-incident",
    ).length;
    expect(eventCountBefore).toBe(1);
    for (let i = 0; i < 6; i += 1) {
      reloaded = advanceDay(reloaded);
    }
    const eventCountAfter = reloaded.events.filter(
      (e) => e.presentationKey === "season1:station-incident",
    ).length;
    expect(eventCountAfter).toBe(1);
    expect(politicsOf(reloaded).stationIncident.eventId).toBe(incident.eventId);
  });

  it("3. enforces visibility, deduplication, and disclosure rules across Street Rumors, Activity Feed, and Stixx City News", () => {
    const state = newGame("ChannelsBoundary", "reservoir", 5203, { openCity: true });

    // Private event -> NEVER leaks into rumors, activity feed, or news.
    const privateEv = record(
      state,
      "risk",
      "Private back-room stash count.",
      ["quanny"],
      ["quanny"],
      {
        title: "Private stash count",
        world: {
          kind: "crime",
          zone: "reservoir",
          subjectId: "quanny",
          visibility: "private",
          severity: "minor",
        },
      },
    );
    const privPub = publishWorldEventToChannels(state, privateEv);
    expect(privPub).toEqual({ rumorAdded: false, activityAdded: false, newsAdded: false });
    expect(streetRumorsView(state)).toHaveLength(0);
    expect(activityFeedView(state)).toHaveLength(0);
    expect(stixxCityNewsView(state)).toHaveLength(0);

    // Public arrest -> qualifies for Stixx City News, Activity Feed, and Rumors, and deduplicates on replay.
    const arrestEv = record(
      state,
      "risk",
      "Police made a public arrest near Lil Jay's Market.",
      ["joker"],
      ["joker"],
      {
        title: "Public arrest in the Reservoir",
        world: {
          kind: "arrest",
          ...eventPlace("reservoir.lil-jays"),
          subjectId: "joker",
          visibility: "city_public",
          severity: "significant",
          publicIncident: true,
          arrests: 1,
        },
      },
    );
    const firstPub = publishWorldEventToChannels(state, arrestEv);
    expect(firstPub).toEqual({ rumorAdded: true, activityAdded: true, newsAdded: true });
    expect(stixxCityNewsView(state)).toHaveLength(1);
    expect(activityFeedView(state)).toHaveLength(1);

    // Duplicate publication of the same event is strictly prevented.
    const dupPub = publishWorldEventToChannels(state, arrestEv);
    expect(dupPub).toEqual({ rumorAdded: false, activityAdded: false, newsAdded: false });
    expect(stixxCityNewsView(state)).toHaveLength(1);
  });

  it("4. resolves AutonomousIntentionProposals through ActionEngine with consequence parity, Ty Ty canon constraints, and strict deduplication", () => {
    let state = newCampaign("AutonomousResolution", 5204, { openCity: true });

    // 4a. Valid NPC-to-NPC social exchange applies authoritative Relationships.change + remember.
    const trustBefore = state.characters.quanny.relationships["baby-reek"]?.trust ?? 0;
    const socialProposal: AutonomousIntentionProposal = {
      id: "prop:quanny:visit:baby-reek:1:600",
      kind: "npc_social_exchange",
      actorId: "quanny",
      controllerKind: "hero",
      targetId: "baby-reek",
      locationId: "reservoir.lil-jays",
      zone: "reservoir",
      day: state.day,
      minuteOfDay: worldTime(state).minuteOfDay,
      motive: "Checking in with close associate Baby Reek",
      contextTags: ["hero_visit", "social_exchange"],
    };
    const socialRes = resolveAutonomousProposal(state, socialProposal);
    expect(socialRes.ok).toBe(true);
    expect(socialRes.eventId).toBeTruthy();
    // Caller's input state was not mutated.
    expect(state.characters.quanny.relationships["baby-reek"]?.trust ?? 0).toBe(trustBefore);
    state = socialRes.state;
    expect(state.characters.quanny.relationships["baby-reek"]!.trust).toBeGreaterThan(trustBefore);

    // 4b. Duplicate proposal replay (including after save/load!) is rejected with zero mutation.
    const reloaded = deserialize(serialize(state));
    const dupRes = resolveAutonomousProposal(reloaded, socialProposal);
    expect(dupRes.ok).toBe(false);
    expect(dupRes.reason).toContain("already been resolved");

    // 4c. Autonomous illicit errand applies real cash AND real CriminalExposure parity (zero Hero immunity).
    const quannyCashBefore = cash(state.characters.quanny);
    const quannyPoliceBefore = state.characters.quanny.police;
    const hustleProposal: AutonomousIntentionProposal = {
      id: "prop:quanny:errand:1:700",
      kind: "autonomous_errand_intent",
      actorId: "quanny",
      controllerKind: "hero",
      locationId: "reservoir.lil-jays",
      zone: "reservoir",
      day: state.day,
      minuteOfDay: 700,
      motive: "Autonomous street hustle",
      contextTags: ["illicit", "hustle"],
    };
    const hustleRes = resolveAutonomousProposal(state, hustleProposal);
    expect(hustleRes.ok).toBe(true);
    state = hustleRes.state;
    expect(cash(state.characters.quanny)).toBeGreaterThan(quannyCashBefore);
    expect(state.characters.quanny.police).toBeGreaterThan(quannyPoliceBefore);

    // Second errand on the same day is denied by daily action cap.
    const secondErrand = resolveAutonomousProposal(state, {
      ...hustleProposal,
      id: "prop:quanny:errand:1:750",
    });
    expect(secondErrand.ok).toBe(false);

    // 4d. Ty Ty canon constraints enforced in ActionEngine:
    // - Cannot develop personal beef with Blocc Boys / Splash Gang members.
    const tyBeefProposal: AutonomousIntentionProposal = {
      id: "prop:ty-ty:beef:baby-reek:1:800",
      kind: "npc_social_exchange",
      actorId: "ty-ty",
      controllerKind: "hero",
      targetId: "baby-reek",
      locationId: "reservoir.lil-jays",
      zone: "reservoir",
      day: state.day,
      minuteOfDay: 800,
      motive: "Hostile confrontation",
      contextTags: ["grievance", "beef"],
    };
    const tyBeefRes = resolveAutonomousProposal(state, tyBeefProposal);
    expect(tyBeefRes.ok).toBe(false);
    expect(tyBeefRes.reason).toContain("Blocc Boys or Splash Gang");

    // - Cannot socialize with Gabriel's Angels (targeted via Quanny).
    const tyAngelsErr = validateAutonomousProposal(state, {
      id: "prop:ty-ty:visit:babycanon:1:810",
      kind: "npc_social_exchange",
      actorId: "ty-ty",
      controllerKind: "hero",
      targetId: "babycanon",
      locationId: "rio.corner",
      zone: "rio",
      day: state.day,
      minuteOfDay: 810,
      motive: "Social check-in",
      contextTags: ["social_exchange"],
    });
    expect(tyAngelsErr).toContain("Gabriel's Angels");

    // - Sides with Quanny against non-protected outsiders Quanny has grievance against.
    changeRelationship(state.characters.quanny, "resident-reservoir", { grievance: 35 });
    const tyKinSideErr = validateAutonomousProposal(state, {
      id: "prop:ty-ty:visit:resident-reservoir:1:820",
      kind: "npc_social_exchange",
      actorId: "ty-ty",
      controllerKind: "hero",
      targetId: "resident-reservoir",
      locationId: "reservoir.lil-jays",
      zone: "reservoir",
      day: state.day,
      minuteOfDay: 820,
      motive: "Casual check-in",
      contextTags: ["social_exchange"],
    });
    expect(tyKinSideErr).toContain("sides with Quanny");

    // - Unauthorized errand in hostile Angels territory (`rio`) is denied for Ty Ty.
    const tyRioErr = validateAutonomousProposal(state, {
      id: "prop:ty-ty:errand:rio:1:830",
      kind: "autonomous_errand_intent",
      actorId: "ty-ty",
      controllerKind: "hero",
      locationId: "rio.corner",
      zone: "rio",
      day: state.day,
      minuteOfDay: 830,
      motive: "Errand in Eastside",
      contextTags: ["errand"],
    });
    expect(tyRioErr).toContain("Gabriel's Angels");

    // 4e. Player impersonation and inactive actors are rejected cleanly.
    expect(
      validateAutonomousProposal(state, {
        ...socialProposal,
        id: "prop:player-impersonation",
        actorId: state.playerId,
      }),
    ).toContain("player");
  });
});
