# BHWE — Phase 2: Authoritative Gameplay Integration

**Branch:** `gemini/bhwe-phase2-gameplay-integration` (stacked on PR #112 `gemini/bhwe-simulation-alignment` → PR #111 `gemini/character-agency-phase1`)
**Engineer:** Gemini (under temporary cross-boundary authorization for Phase 2 gameplay dependencies)
**Status:** Ready for Vesper / Codex / Claude review (not merged)

---

## 1. Completed Functionality

### 1.1 Persisted Faction Politics & Warfare (`src/systems/FactionDiplomacy.ts`)
- Persists authoritative live faction stances (`allied`, `friendly-neutral`, `neutral`, `tense`, `hostile`, `active-war`), `hasAllianceObligation`, `stationIncident` state, and `resolvedProposalIds` on `GameState.politics`.
- `setPoliticalStance(s, a, b, stance, opts)` updates `GameState.politics.relations` and keeps `GameState.factions[a/b].allies` and `.enemies` synchronized atomically without cascading war to `friendly-neutral` partners.
- `queryGangWorld(state)` (`src/systems/gang/Queries.ts`) now populates:
  - `warfare.activeWars` directly from persisted campaign state (e.g. `[["blips", "muds"]]` at opening; `[["angels", "blocks"], ["blips", "muds"]]` after The Station Incident).
  - `warfare.startingRivalry.activeWar` from live `isAtWar(state, "blocks", "angels")`.
  - `politics` with live persisted `PersistedFactionRelation[]`.
- `extractAuthoritativePoliticsFromGangWorld` (`src/sim/agency/hoodHeroAdapter.ts`) consumes `world.politics` directly so `FactionPoliticsEngine` remains an integrated BHWE subsystem with a single authoritative source of truth.
- **Backward Compatibility:** `GameState.politics` and `GameState.channels` are optional in `SaveSystem.ts` Zod validation and lazily hydrated in `deserialize()` so existing schema-14 saves load cleanly without wiping.

### 1.2 Season 1 — The Station Incident (`src/systems/Season1Events.ts`)
- Runs inside `advanceDay(s)` (`src/core/TimeSystem.ts`) on a deterministic flexible Week 2 day (`targetDay = 8 + (seed % 3)`, i.e. Day 8, 9, or 10).
- Resolves strictly **once** per campaign (`politics.stationIncident.resolved = true`) and persists across save/load.
- Off-screen unavoidable confrontation between `quanny` and `babycanon` at `"nawf.el-station"` (`zone: "nawf"`):
  - Player is excluded from `actors` and `observedBy` (cannot prevent, witness, or participate).
  - Neither Quanny nor Baby Canon dies or is arrested (`fatalities: 0`, `arrests: 0`).
  - Transitions `blocks` ↔ `angels` into `"active-war"` without drawing in `blips` or `muds`.
  - Emits one structured authoritative `GameEvent` with `suppressLocalCommotion: true` and exact Canon Bible text (`"Quanny and Baby Canon had an altercation at Nawf Ave Station. Tensions between the Blocc Boys and Gabriel’s Angels escalate."`), publishing to Rumors + Activity Feed and **0** Stixx City News items.

### 1.3 Information Channel Integration & Claude Presentation Contracts (`src/systems/InformationChannels.ts`, `src/presentation/PlayerInformation.ts`)
- Persists deduplicated `rumors`, `activityFeed`, and `news` on `GameState.channels`.
- Strictly enforces visibility (`"private"` events never enter any channel), player relevance, and deduplication by `sourceEventId`.
- `syncSimInformationToCampaign(s, simInfo)` bridges `InformationPropagationEngine` rumor deliveries cleanly into `GameState.channels`.
- Exposes read-only, player-safe presentation contracts in `src/presentation/PlayerInformation.ts` (zero UI redesign):
  - `streetRumorsView(s)`
  - `activityFeedView(s)`
  - `stixxCityNewsView(s)`
  - `informationChannelsView(s)`

### 1.4 Autonomous Action Resolution (`src/systems/AutonomousActions.ts`, `src/core/ActionEngine.ts`)
- Extends the single authoritative `ActionEngine` (`validateAutonomousProposal`, `resolveAutonomousProposal`) — no second action engine.
- Applies authoritative gameplay rules and consequences (`Relationships.change` / `remember`, `Economy.earn`, `CriminalExposure.addExposure`, `EventLog.record`) with full Hero consequence parity.
- Enforces Ty Ty's approved canon constraints (never develops personal beef with Blocc Boys or Splash Gang; avoids Gabriel's Angels; sides with Quanny against non-protected outsiders Quanny has grievance against; denied unauthorized errands in hostile Angels turf).
- Prevents duplicate execution across saves via `GameState.politics.resolvedProposalIds`, rejects player impersonation and inactive actors, and guarantees zero state mutation on denial.

---

## 2. Remaining Dependencies

1. **Claude UI Presentation (`src/strip/**` / `src/ui/**`):** Consuming `informationChannelsView(state)` (`streetRumorsView`, `activityFeedView`, `stixxCityNewsView`) into the live city HUD / news drawer when scheduled.
2. **Host Loop Proposal Drain (`src/strip/living.ts`):** Calling `resolveAutonomousProposal` on drained `sim.drainAutonomousProposals()` and `syncSimInformationToCampaign` during live host ticks (not edited here per presentation boundary).
3. **Season 1 Weeks 3 & 4:** Week 3 (*A Way Out* studio scene) and Week 4 (*Strength in Numbers* Set growth) remain separate upcoming Season 1 deliverables.
4. **Intentionally Deferred Canon:** Ty Ty's specific Downtown employer, shift hours, and residence; Panic's release timing; Mookie's deferred supplier role.

---

## 3. Architectural Decisions Flagged for Owner Review

1. **Flexible Week 2 Station Incident Window (`Day 8..10`):** Seeded deterministically once at campaign creation (`targetDay = 8 + (seed % 3)`) and persisted on `GameState.politics.stationIncident.targetDay` so timing stays flexible within Week 2 without shifting mid-week when RNG advances.
2. **Autonomous Errand Daily Cap:** Capped at one resolved `autonomous_errand_intent` per NPC per day (`actor.lastActionDay >= s.day`) to prevent unbounded off-screen cash/exposure drift while keeping Hero consequence parity.
3. **Stixx City News Disclosure Gate:** Strictly limited to public deaths, public arrests, and major city-public incidents; non-fatal, non-arrest street confrontations (like The Station Incident) route to Street Rumors and Activity Feed only.
