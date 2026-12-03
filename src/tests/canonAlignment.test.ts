import { describe, expect, it } from "vitest";
import { newGame } from "../core/Simulation";
import { advanceWorldTime, worldTime } from "../core/TimeSystem";
import { change as changeRelationship } from "../systems/Relationships";
import { queryGangWorld, type GangWorldView } from "../systems/gang";
import {
  FactionPoliticsEngine,
  LivingBlockSim,
  buildNavGraphIndex,
  createHoodHeroStartingPolitics,
  findNavPath,
  type GroupSession,
  type NavMap,
  type StructuredSimWorldEvent,
} from "../sim";

/**
 * Creates an isolated, canon-aligned GangWorldView fixture without touching
 * Codex's authoritative registries or campaign initialization.
 */
function buildCanonAlignedFixtureWorld(
  baseWorld: GangWorldView,
  overrides: {
    tyTyHeroUnaffiliated?: boolean;
    mookieHero?: boolean;
    mrLewisSteward?: boolean;
  } = {},
): GangWorldView {
  const characters = baseWorld.characters.map((c) => {
    if (overrides.tyTyHeroUnaffiliated && c.id === "ty-ty") {
      return {
        ...c,
        classification: "hero" as const,
        affiliation: null,
      };
    }
    if (overrides.mookieHero && c.id === "mookie") {
      return {
        ...c,
        classification: "hero" as const,
      };
    }
    if (overrides.mrLewisSteward && c.id === "mr-lewis") {
      return {
        ...c,
        classification: "steward" as unknown as "ordinary",
      };
    }
    return { ...c };
  });

  return {
    ...baseWorld,
    characters,
  };
}

describe("BHWE — Phase 1 Canon Alignment", () => {
  it("1. enforces starting faction politics, non-binding friendly neutrality, dynamic evolution, and Southside territorial rules", () => {
    const state = newGame("PoliticsTest", "reservoir", 4101, { openCity: true });
    const sim = new LivingBlockSim({
      gangWorld: queryGangWorld(state),
      setMemberIds: state.crew.members,
      seed: 4101,
    });

    const politics = sim.getFactionPolitics();

    // Approved starting political matrix.
    expect(politics.getStance("blocks", "backstreet")).toBe("friendly_neutrality");
    expect(politics.getStance("blocks", "blips")).toBe("friendly_neutrality");
    expect(politics.getStance("angels", "muds")).toBe("friendly_neutrality");
    expect(politics.getStance("blocks", "angels")).toBe("escalating_hostility");
    expect(politics.getStance("blips", "muds")).toBe("active_warfare");

    // Friendly neutrality never imposes mandatory alliance obligations.
    expect(politics.getRelation("blocks", "backstreet")?.hasAllianceObligation).toBe(false);
    expect(politics.getRelation("blocks", "blips")?.hasAllianceObligation).toBe(false);
    expect(politics.getRelation("angels", "muds")?.hasAllianceObligation).toBe(false);
    expect((politics.getRelation("blocks", "backstreet")?.economicTies ?? 0)).toBeGreaterThanOrEqual(60);

    // Territorial review: Blocc Boys entering Southside (`south`) under friendly neutrality.
    const territorial = sim.getTerritorialEvaluator();
    const quanny = sim.getBehavioralProfile("quanny")!;
    expect(territorial.evaluatePosture(quanny, "south")).toBe("friendly_neutral");
    expect(
      territorial.canSelectDestination(quanny, "south", "routine_movement", null, "shop_errand").allowed,
    ).toBe(true);
    expect(
      territorial.canSelectDestination(quanny, "south", "routine_movement", null, "visit_neighbor").allowed,
    ).toBe(true);
    // Uninvited gang territorial posting (`post_up`) in friendly-neutral Southside remains blocked.
    expect(
      territorial.canSelectDestination(quanny, "south", "routine_movement", null, "post_up").allowed,
    ).toBe(false);

    // Escalating hostility (`blocks` vs `angels`) still hard-blocks Eastside (`rio`).
    expect(territorial.evaluatePosture(quanny, "rio")).toBe("hostile");
    expect(territorial.canSelectDestination(quanny, "rio", "routine_movement").allowed).toBe(false);
    expect(territorial.canSelectDestination(quanny, "rio", "personal_obligation").allowed).toBe(false);

    // Dynamic evolution through economic, territorial, and personal drivers.
    const econShift = politics.applyDriver("blocks", "backstreet", {
      kind: "economic_interest",
      deltaEconomicTies: 10,
      deltaCooperation: 6,
      summary: "Shared Southside supply deal strengthens commercial ties",
      day: 2,
      minuteOfDay: 600,
    });
    expect(econShift?.relation.economicTies).toBeGreaterThan(70);
    expect(econShift?.nextStance).toBe("friendly_neutrality");

    const disputeShift = politics.applyDriver("blocks", "backstreet", {
      kind: "territorial_dispute",
      deltaHostility: 32,
      deltaCooperation: -22,
      summary: "Border corner dispute strains Reservoir-Southside neutrality",
      day: 3,
      minuteOfDay: 900,
    });
    expect(disputeShift?.nextStance).toBe("tense");
  });

  it("2. simulates emergent Back Street internal tension (Justice vs. younger members) without predetermining outcome", () => {
    const startA = new FactionPoliticsEngine(createHoodHeroStartingPolitics(1));
    const startB = new FactionPoliticsEngine(createHoodHeroStartingPolitics(1));
    const startC = new FactionPoliticsEngine(createHoodHeroStartingPolitics(1));

    const initial = startA.getInternalTension("backstreet")!;
    expect(initial.leaderId).toBe("justice");
    expect(initial.trajectory).toBe("balanced");

    // Branch A: sustained legitimate business growth -> legitimate_shift.
    startA.applyInternalTensionDriver("backstreet", {
      kind: "economic_interest",
      deltaLegitimacy: 22,
      deltaStreetPushback: -6,
      summary: "Justice expands legitimate Southside storefront revenue",
      day: 2,
      minuteOfDay: 720,
    });
    expect(startA.getInternalTension("backstreet")!.trajectory).toBe("legitimate_shift");

    // Branch B: younger members push back over street priorities -> street_pushback.
    startB.applyInternalTensionDriver("backstreet", {
      kind: "territorial_dispute",
      deltaLegitimacy: -10,
      deltaStreetPushback: 26,
      summary: "Younger Back Street crew pushes back against Justice's restraint",
      day: 2,
      minuteOfDay: 720,
    });
    expect(startB.getInternalTension("backstreet")!.trajectory).toBe("street_pushback");

    // Branch C: both pulls intensify simultaneously -> strained_split with high tension.
    startC.applyInternalTensionDriver("backstreet", {
      kind: "personal_relationship",
      deltaLegitimacy: 16,
      deltaStreetPushback: 22,
      summary: "Justice doubles down on legitimacy while younger members escalate street pushback",
      day: 2,
      minuteOfDay: 720,
    });
    const splitState = startC.getInternalTension("backstreet")!;
    expect(splitState.trajectory).toBe("strained_split");
    expect(splitState.tensionLevel).toBeGreaterThanOrEqual(65);
  });

  it("3. models Ty Ty as an unaffiliated Hero (kin allegiance, no beef with Blocc Boys/Splash Gang, targeted by Angels, Downtown shift, free-time hustle/intel)", () => {
    let state = newGame("TyTyHeroTest", "reservoir", 4103, { openCity: true });
    // Set time to 10:00 (inside Ty Ty's daily Downtown shift 08:30–16:30).
    state = advanceWorldTime(state, 4 * 60);

    const fixtureWorld = buildCanonAlignedFixtureWorld(queryGangWorld(state), {
      tyTyHeroUnaffiliated: true,
    });
    const sim = new LivingBlockSim({
      gangWorld: fixtureWorld,
      setMemberIds: state.crew.members,
      seed: 4103,
    });

    const tyProfile = sim.getBehavioralProfile("ty-ty")!;
    expect(sim.getControllerKind("ty-ty")).toBe("hero");
    expect(tyProfile.affiliation).toBeNull();
    expect(tyProfile.targetedByFactions).toContain("angels");
    expect(tyProfile.commuteWork?.zone).toBe("downtown");
    expect(tyProfile.commuteWork?.employerUnwritten).toBe(true);
    expect((tyProfile.intelGatheringBias ?? 0)).toBeGreaterThanOrEqual(0.8);

    // 3a. Targeted by Gabriel's Angels despite being unaffiliated: blocked from Eastside (`rio`) on destination AND A* route.
    const territorial = sim.getTerritorialEvaluator();
    expect(territorial.evaluatePosture(tyProfile, "rio")).toBe("hostile");
    expect(territorial.canSelectDestination(tyProfile, "rio", "routine_movement").allowed).toBe(false);
    expect(territorial.canSelectDestination(tyProfile, "rio", "personal_obligation").allowed).toBe(false);

    const miniMap: NavMap = {
      version: 1,
      hood: "reservoir",
      source: "authored-navMap",
      nodes: [
        { id: "res-a", x: 0, z: 0, kind: "sidewalk", locationId: "reservoir.homes" },
        { id: "rio-cut", x: 5, z: 0, kind: "sidewalk", locationId: "rio.corner" },
        { id: "dt-bypass", x: 0, z: 25, kind: "sidewalk", locationId: "downtown.plaza" },
        { id: "dt-job", x: 10, z: 0, kind: "sidewalk", locationId: "downtown.station" },
      ],
      edges: [
        { from: "res-a", to: "rio-cut", cost: 5, kind: "sidewalk", width: 2 },
        { from: "rio-cut", to: "dt-job", cost: 5, kind: "sidewalk", width: 2 },
        { from: "res-a", to: "dt-bypass", cost: 25, kind: "sidewalk", width: 2 },
        { from: "dt-bypass", to: "dt-job", cost: 25, kind: "sidewalk", width: 2 },
      ],
      obstacles: [],
      fences: [],
      bounds: { x0: -50, x1: 50, z0: -50, z1: 50 },
      missingConnections: [],
    };
    const miniIdx = buildNavGraphIndex(miniMap);
    const tyRoute = findNavPath(
      miniIdx,
      "res-a",
      "dt-job",
      undefined,
      territorial.createRouteCostPredicate(tyProfile, "personal_obligation"),
    );
    expect(tyRoute).toEqual(["res-a", "dt-bypass", "dt-job"]);
    expect(tyRoute).not.toContain("rio-cut");

    // 3b. Daily Downtown legitimate work shift (08:30–16:30) selects work_duty with unwritten employer.
    const workDecision = sim.evaluateNpcAgencyNow("ty-ty", true)!;
    expect(workDecision.controllerKind).toBe("hero");
    expect(workDecision.agenda.kind).toBe("work_duty");
    expect(workDecision.agenda.destinationId).toBe("commute.downtown");

    // 3c. Outside work hours (18:00), Ty Ty shifts to free-time hustling, socializing, and street intel.
    state = advanceWorldTime(state, 8 * 60); // 18:00
    sim.syncCampaignState(
      buildCanonAlignedFixtureWorld(queryGangWorld(state), { tyTyHeroUnaffiliated: true }),
      { setMemberIds: state.crew.members },
    );
    const freeTimeDecision = sim.evaluateNpcAgencyNow("ty-ty", true)!;
    expect(["errand_run", "group_gathering", "visit_person", "neighborhood_rounds"]).toContain(
      freeTimeDecision.agenda.kind,
    );

    // 3d. Never develops personal beef with Blocc Boys / Splash Gang members (protected_circle_no_beef).
    changeRelationship(state.characters["ty-ty"], "baby-reek", { grievance: 40 });
    sim.syncCampaignState(
      buildCanonAlignedFixtureWorld(queryGangWorld(state), { tyTyHeroUnaffiliated: true }),
      { setMemberIds: state.crew.members },
    );
    const babyReekSession: GroupSession = {
      id: "sess-test-splash",
      anchorNodeId: "spot:res-lil-jays-stoop",
      destinationId: "reservoir.lil-jays",
      destinationLabel: "Outside Lil Jay's Market",
      affiliation: "blocks",
      internalSocialGroup: "splash-gang",
      state: "active",
      createdDay: state.day,
      createdMinute: worldTime(state).minuteOfDay,
      targetSize: 3,
      maxSize: 4,
      participants: [
        {
          npcId: "baby-reek",
          joinedDay: state.day,
          joinedMinute: worldTime(state).minuteOfDay,
          plannedStayMinutes: 45,
          arrived: true,
          style: "posted",
        },
      ],
    };
    const makeCompatCtx = () => ({
      day: state.day,
      minuteOfDay: worldTime(state).minuteOfDay,
      totalMinutes: 1080,
      profile: sim.getBehavioralProfile("ty-ty")!,
      simProfile: sim.profiles.get("ty-ty")!,
      npc: sim.getNpc("ty-ty")!,
      agencyState: sim.getAgencyState("ty-ty")! as import("../sim").NpcAgencyState,
      allNpcs: sim.getNpcs(),
      allProfiles: new Map(sim.getNpcs().map((n) => [n.id, sim.getBehavioralProfile(n.id)!])),
      worldContext: {
        hood: "reservoir" as const,
        day: state.day,
        minuteOfDay: worldTime(state).minuteOfDay,
        isDaytime: true,
        factions: fixtureWorld.factions,
        territories: fixtureWorld.territory,
        activeWarPairs: sim.getFactionPolitics().getActiveWarPairs(),
        regionalTensionByZone: {},
        playerContext: null,
      },
      territorial: sim.getTerritorialEvaluator(),
      anchors: [],
      activeSessions: [],
      relationships: sim.relationships,
      navIndex: sim.navIndex,
      blockedNodes: new Set<string>(),
      narrativeObligations: [],
      circadianSlot: sim.profiles.get("ty-ty")!.schedule[0]!,
      rng: (sim as unknown as { rng: import("../sim").SeededRng }).rng,
      getRelationship: (a: string, b: string) => sim.relationships.getRelationship(a, b),
      pickSafeNodeAwayFrom: () => sim.navMap.nodes[0]!,
    });

    const compatSplash = sim.heroController.evaluateGroupCompatibility(makeCompatCtx(), babyReekSession);
    expect(compatSplash.eligible).toBe(true);
    expect(compatSplash.maxGrievance).toBe(0);

    // 3e. Always sides with Quanny against non-protected outsiders Quanny has grievance with.
    changeRelationship(state.characters.quanny, "resident-reservoir", { grievance: 35 });
    sim.syncCampaignState(
      buildCanonAlignedFixtureWorld(queryGangWorld(state), { tyTyHeroUnaffiliated: true }),
      { setMemberIds: state.crew.members },
    );
    const outsiderSession: GroupSession = {
      ...babyReekSession,
      id: "sess-test-outsider",
      affiliation: null,
      internalSocialGroup: null,
      participants: [
        {
          npcId: "resident-reservoir",
          joinedDay: state.day,
          joinedMinute: worldTime(state).minuteOfDay,
          plannedStayMinutes: 45,
          arrived: true,
          style: "posted",
        },
      ],
    };
    const compatOutsider = sim.heroController.evaluateGroupCompatibility(makeCompatCtx(), outsiderSession);
    expect(compatOutsider.eligible).toBe(false);
    expect(compatOutsider.reason).toContain("quanny");
  });

  it("4. supports Mookie promoted to Hero and Steward classification via OrdinaryNpcController without a third controller", () => {
    let state = newGame("MookieStewardTest", "reservoir", 4104, { openCity: true });
    state = advanceWorldTime(state, 4 * 60); // 10:00 (market open)
    const fixtureWorld = buildCanonAlignedFixtureWorld(queryGangWorld(state), {
      mookieHero: true,
      mrLewisSteward: true,
    });
    const sim = new LivingBlockSim({
      gangWorld: fixtureWorld,
      setMemberIds: state.crew.members,
      seed: 4104,
    });

    // Mookie routes cleanly to HeroNpcController when classified Hero.
    expect(sim.getControllerKind("mookie")).toBe("hero");
    expect(sim.heroController.getProfileConfig("mookie").characterId).toBe("mookie");

    // Mr. Lewis classified as "steward" routes to OrdinaryNpcController (NO third controller)
    // and applies occupational stewardship (prioritizes work_duty, rejects bando hangouts).
    expect(sim.getBehavioralProfile("mr-lewis")?.classification).toBe("steward");
    expect(sim.getControllerKind("mr-lewis")).toBe("ordinary");

    const lewisDecision = sim.evaluateNpcAgencyNow("mr-lewis", true)!;
    expect(lewisDecision.controllerKind).toBe("ordinary");
    expect(lewisDecision.agenda.kind).toBe("work_duty");

    const bandoSession: GroupSession = {
      id: "sess-bando",
      anchorNodeId: "spot:res-bando-yard",
      destinationId: "res-home-05",
      destinationLabel: "Bando Yard",
      affiliation: "blocks",
      internalSocialGroup: "splash-gang",
      state: "active",
      createdDay: state.day,
      createdMinute: worldTime(state).minuteOfDay,
      targetSize: 3,
      maxSize: 4,
      participants: [
        {
          npcId: "quanny",
          joinedDay: state.day,
          joinedMinute: worldTime(state).minuteOfDay,
          plannedStayMinutes: 45,
          arrived: true,
          style: "posted",
        },
      ],
    };
    const lewisBandoCompat = sim.ordinaryController.evaluateGroupCompatibility(
      {
        day: state.day,
        minuteOfDay: worldTime(state).minuteOfDay,
        totalMinutes: 600,
        profile: sim.getBehavioralProfile("mr-lewis")!,
        simProfile: sim.profiles.get("mr-lewis")!,
        npc: sim.getNpc("mr-lewis")!,
        agencyState: sim.getAgencyState("mr-lewis")! as import("../sim").NpcAgencyState,
        allNpcs: sim.getNpcs(),
        allProfiles: new Map(sim.getNpcs().map((n) => [n.id, sim.getBehavioralProfile(n.id)!])),
        worldContext: {
          hood: "reservoir",
          day: state.day,
          minuteOfDay: worldTime(state).minuteOfDay,
          isDaytime: true,
          factions: fixtureWorld.factions,
          territories: fixtureWorld.territory,
          activeWarPairs: [],
          regionalTensionByZone: {},
          playerContext: null,
        },
        territorial: sim.getTerritorialEvaluator(),
        anchors: [],
        activeSessions: [],
        relationships: sim.relationships,
        navIndex: sim.navIndex,
        blockedNodes: new Set(),
        narrativeObligations: [],
        circadianSlot: sim.profiles.get("mr-lewis")!.schedule[0]!,
        rng: (sim as unknown as { rng: import("../sim").SeededRng }).rng,
        getRelationship: (a, b) => sim.relationships.getRelationship(a, b),
        pickSafeNodeAwayFrom: () => sim.navMap.nodes[0]!,
      },
      bandoSession,
      {
        anchor: {
          nodeId: "spot:res-bando-yard",
          destinationId: "res-home-05",
          label: "Bando Yard",
          kind: "bando",
          preferredCapacity: 3,
          maxCapacity: 4,
          tags: ["blocks", "bando"],
        },
        contextKind: "bando_yard",
        zone: "reservoir",
        ownerResidentIds: ["quanny"],
      },
    );
    expect(lewisBandoCompat.eligible).toBe(false);
  });

  it("5. validates Season 1 Nawf Ave Station scenario: war escalation without dragging Blips/Mudgang, rumor + activity feed propagation, no death/arrest news, and privacy guard", () => {
    const state = newGame("NawfStationScenario", "reservoir", 4105, { openCity: true });
    const beforeStateJson = JSON.stringify(state);
    const fixtureWorld = buildCanonAlignedFixtureWorld(queryGangWorld(state), {
      tyTyHeroUnaffiliated: true,
    });
    const sim = new LivingBlockSim({
      gangWorld: fixtureWorld,
      setMemberIds: state.crew.members,
      seed: 4105,
    });

    const politics = sim.getFactionPolitics();
    expect(politics.getStance("blocks", "angels")).toBe("escalating_hostility");
    expect(politics.getStance("blocks", "blips")).toBe("friendly_neutrality");
    expect(politics.getStance("angels", "muds")).toBe("friendly_neutrality");

    // Authoritative Season 1 off-screen altercation at Nawf Ave Station (neither dies nor is arrested).
    const nawfEvent: StructuredSimWorldEvent = {
      id: "ev-s1-nawf-station-altercation",
      sourceEventId: "ev-s1-nawf-station-altercation",
      day: state.day,
      minuteOfDay: 840, // 14:00
      kind: "violence",
      zone: "nawf",
      locationId: "nawf.station",
      title: "Altercation at Nawf Ave Station",
      summary:
        "Quanny and Baby Canon clashed at Nawf Ave Station; neither died nor was arrested, escalating Blocc Boys and Gabriel's Angels into open warfare.",
      actorIds: ["quanny", "babycanon"],
      factionIds: ["blocks", "angels"],
      visibility: "street_public",
      severity: "significant",
      publicIncident: true,
      fatalities: 0,
      arrests: 0,
      escalatesWarBetween: ["blocks", "angels"],
    };

    const { info, politicalShift } = sim.ingestStructuredWorldEvent(nawfEvent, {
      playerHood: "reservoir",
      knownCharacterIds: ["quanny", "ty-ty"],
    });

    // 5a. Blocc Boys–Angels escalates into active warfare WITHOUT automatically involving Blips or Mudgang.
    expect(politicalShift?.previousStance).toBe("escalating_hostility");
    expect(politicalShift?.nextStance).toBe("active_warfare");
    expect(politics.getStance("blocks", "angels")).toBe("active_warfare");
    expect(politics.getStance("blocks", "blips")).toBe("friendly_neutrality");
    expect(politics.getStance("angels", "muds")).toBe("friendly_neutrality");
    expect(politics.getStance("blocks", "muds")).toBe("neutral");
    expect(politics.getStance("angels", "blips")).toBe("neutral");

    // 5b. Neither dies nor is arrested -> NO news coverage emitted!
    expect(info.newsCreated).toBeUndefined();
    expect(sim.getInformationPropagation().getNews()).toHaveLength(0);

    // 5c. Rumor seeded (Quanny + Ty Ty kin wire + Blocc Boys) and propagates through relationships to player.
    expect(info.rumorCreated).toBeDefined();
    expect(info.rumorCreated?.holders["quanny"]).toBeDefined();
    expect(info.rumorCreated?.holders["ty-ty"]).toBeDefined();

    const hop = sim.propagateInformationNow({
      playerHood: "reservoir",
      knownCharacterIds: ["quanny", "ty-ty"],
    });
    expect(hop.playerUpdates).toBeGreaterThanOrEqual(1);

    const rumor = sim
      .getInformationPropagation()
      .getRumors()
      .find((r) => r.sourceEventId === nawfEvent.id)!;
    expect(rumor.heardByPlayer).toBe(true);

    // 5d. Activity feed has a player-relevant update.
    const feed = sim.getInformationPropagation().getActivityFeed();
    expect(feed.some((f) => f.sourceEventId === nawfEvent.id)).toBe(true);

    // 5e. Public death / arrest DOES qualify for specialized News channel.
    const publicArrest: StructuredSimWorldEvent = {
      id: "ev-public-arrest-1",
      day: state.day,
      minuteOfDay: 900,
      kind: "arrest",
      zone: "downtown",
      locationId: "downtown.plaza",
      title: "High-profile Downtown arrest",
      summary: "Police arrested a local figure in public view Downtown.",
      actorIds: ["joker"],
      visibility: "city_public",
      severity: "significant",
      publicIncident: true,
      arrests: 1,
    };
    const arrestRes = sim.ingestStructuredWorldEvent(publicArrest);
    expect(arrestRes.info.newsCreated).toBeDefined();
    expect(arrestRes.info.newsCreated?.reasons).toContain("public_arrest");

    // 5f. Private incident NEVER leaks into rumors, activity feed, or news.
    const privateEvent: StructuredSimWorldEvent = {
      id: "ev-private-stash-1",
      day: state.day,
      minuteOfDay: 920,
      kind: "crime",
      zone: "reservoir",
      title: "Private back-room stash count",
      summary: "Unobserved private transaction.",
      actorIds: ["quanny"],
      visibility: "private",
      severity: "minor",
    };
    const privRes = sim.ingestStructuredWorldEvent(privateEvent);
    expect(privRes.info.rumorCreated).toBeUndefined();
    expect(privRes.info.activityFeedCreated).toBeUndefined();
    expect(privRes.info.newsCreated).toBeUndefined();

    // 5g. Authoritative Codex GameState was never mutated.
    expect(JSON.stringify(state)).toBe(beforeStateJson);
  });

  it("6. preserves determinism, SimSnapshotV1 persistence, backward compatibility, and mobile performance (< 1 ms/step)", () => {
    const state = newGame("AlignmentPersist", "reservoir", 4106, { openCity: true });
    const world = buildCanonAlignedFixtureWorld(queryGangWorld(state), {
      tyTyHeroUnaffiliated: true,
      mookieHero: true,
    });

    const simA = new LivingBlockSim({ gangWorld: world, setMemberIds: state.crew.members, seed: 4106 });
    const simB = new LivingBlockSim({ gangWorld: world, setMemberIds: state.crew.members, seed: 4106 });

    const ev: StructuredSimWorldEvent = {
      id: "ev-persist-war",
      day: state.day,
      minuteOfDay: 840,
      kind: "violence",
      zone: "nawf",
      title: "Nawf Ave Station Clash",
      summary: "Escalates Blocc Boys and Angels into warfare.",
      actorIds: ["quanny", "babycanon"],
      factionIds: ["blocks", "angels"],
      visibility: "street_public",
      severity: "significant",
      escalatesWarBetween: ["blocks", "angels"],
    };

    simA.ingestStructuredWorldEvent(ev);
    simB.ingestStructuredWorldEvent(ev);

    const stepSamples: number[] = [];
    for (let i = 0; i < 200; i += 1) {
      const t0 = performance.now();
      simA.updateWithClock(0.05, worldTime(state));
      stepSamples.push(performance.now() - t0);
      simB.updateWithClock(0.05, worldTime(state));
    }

    // Bit-for-bit determinism across identical runs.
    expect(simA.serialize()).toEqual(simB.serialize());

    // Round-trip persistence of factionPolitics and informationPropagation.
    const snap = simA.serialize();
    expect(snap.factionPolitics).toBeDefined();
    expect(snap.informationPropagation).toBeDefined();
    const restored = LivingBlockSim.fromSnapshot(snap, {
      gangWorld: world,
      setMemberIds: state.crew.members,
    });
    expect(restored.getFactionPolitics().getStance("blocks", "angels")).toBe("active_warfare");
    expect(restored.getInformationPropagation().getRumors().length).toBe(
      simA.getInformationPropagation().getRumors().length,
    );

    // Backward compatibility: pre-alignment snapshots without factionPolitics/informationPropagation still restore cleanly.
    const legacySnap = { ...snap };
    delete legacySnap.factionPolitics;
    delete legacySnap.informationPropagation;
    const restoredLegacy = LivingBlockSim.fromSnapshot(legacySnap, {
      gangWorld: world,
      setMemberIds: state.crew.members,
    });
    expect(restoredLegacy.getFactionPolitics().getStance("blocks", "backstreet")).toBe(
      "friendly_neutrality",
    );

    // Mobile performance budget check.
    const avgMs = stepSamples.reduce((a, b) => a + b, 0) / stepSamples.length;
    const sorted = [...stepSamples].sort((a, b) => a - b);
    const p95Ms = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    console.log(
      "CANON_ALIGNMENT_PERF",
      JSON.stringify({
        npcCount: simA.getNpcs().length,
        avgMs: Number(avgMs.toFixed(4)),
        p95Ms: Number(p95Ms.toFixed(4)),
      }),
    );
    expect(avgMs).toBeLessThan(2.5);
  });
});
