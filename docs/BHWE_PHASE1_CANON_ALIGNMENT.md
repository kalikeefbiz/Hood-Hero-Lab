# BHWE — Phase 1 Canon Alignment (Integrated with PR #110 Main)

**Branch:** `gemini/bhwe-simulation-alignment` (stacked on PR #111 `gemini/character-agency-phase1`, synced with `origin/main` including PR #110)
**Engineer:** Gemini (World Simulation)
**Scope:** Strictly within Gemini simulation ownership (`src/sim/**`, `src/tests/canonAlignment.test.ts`, `src/tests/characterAgency.test.ts`, and this document). Zero edits to Codex's authoritative gameplay registries, campaign initialization, or Claude's presentation runtime.

---

## 1. Completed Simulation Capabilities

### 1.1 Character Autonomy (Validated Against Authoritative PR #110 Records)
1. **Ty Ty (`ty-ty`) — Unaffiliated Hero NPC & Quanny's Twin Brother**
   - Consumes authoritative PR #110 campaign records (`classification: "hero"`, `affiliation: null`, `occupation: "Works Downtown"`, `familyRelations: [{ characterId: "quanny", relation: "twin-brother" }]`) directly via `queryGangWorld(state)`.
   - Configured declaratively in [`createHoodHeroProfileRegistry`](../src/sim/agency/hoodHeroAdapter.ts) using four reusable, domain-agnostic Hero policies in [`src/sim/agency/policies.ts`](../src/sim/agency/policies.ts):
     - `kin_allegiance`: Always sides with bonded kin (`quanny`) in social sessions and nearby disturbances.
     - `protected_circle_no_beef`: Never develops personal beef with Blocc Boys (`blocks`) or Splash Gang (`splash-gang`) members while avoiding members of targeting factions (`angels`).
     - `commute_work_duty`: Daily legitimate Downtown work shift (`employerUnwritten: true` — specific employer intentionally unwritten).
     - `street_hustle_intel`: Outside shift hours, prioritizes hustling (`errand_run`), socializing (`group_gathering` / `visit_person`), and gathering street information (`neighborhood_rounds`, `intelGatheringBias: 0.88`).
   - **Configurable Hours & Weights (Not Fixed Canon):** `DEFAULT_TY_TY_WORK_SCHEDULE` (`08:30–16:30`) and Hero weights are runtime defaults overridable via `LivingBlockSimOptions.heroProfileOverrides` / `createHoodHeroProfileRegistry(overrides)` so future authored schedule inputs plug in without treating defaults as canon.
   - **Targeted by Gabriel's Angels:** Even while unaffiliated (`affiliation: null`), `BehavioralProfile.targetedByFactions: ["angels"]` causes [`TerritorialEvaluator`](../src/sim/agency/territorial.ts) to treat Eastside (`rio`) as `"hostile"` on both destination selection and A\* route traversal.
2. **Mookie (`mookie`) — Authoritative Hero**
   - Routes directly to `HeroNpcController` from PR #110's `classification: "hero"` record using his declarative Hero profile (deferred supplier role untouched).
3. **Steward Classification (`"steward"`) — No Third Controller**
   - Consumes PR #110's authoritative `GameplayCharacterClassification` (`"hero" | "steward" | "ordinary"`).
   - Real Reservoir Stewards (`miss-denise`, `unc-ray`, `ms-tonya`, `nell-price`, `mr-harris`, `reggie-auto`) route through [`OrdinaryNpcController`](../src/sim/agency/ordinaryController.ts) with occupational stewardship scoring and `bando_yard` avoidance — **no third controller** introduced.

### 1.2 Integrated Faction Politics & Synchronization with Gameplay Authority
- **Subsystem:** [`FactionPoliticsEngine`](../src/sim/agency/factionPolitics.ts) is an integrated BHWE subsystem sharing one consistent political state across character autonomy (`SimWorldContext`), territorial awareness (`TerritorialEvaluator`), world events, and information propagation.
- **No Competing Source of Truth:**
  - On `LivingBlockSim` construction and every `syncCampaignState(world)`, [`extractAuthoritativePoliticsFromGangWorld`](../src/sim/agency/hoodHeroAdapter.ts) reads Codex's authoritative `world.startingPolitics`, live `world.factions[].allies / rivals`, and `world.warfare.activeWars`, calling `factionPolitics.syncFromAuthoritative(...)`.
  - When Codex commits an alliance, rivalry, peace, or persisted war in `GameState`, `FactionPoliticsEngine` and `TerritorialEvaluator` reconcile immediately on `syncCampaignState` — Codex remains the single authoritative truth for durable political state.
  - Non-authoritative simulation signals (emergent Back Street internal tension for `leaderId: "justice"`, daily economic/territorial drift, and recent driver logs) never mutate `GameState`.
- **Southside Territorial Review:**
  - Under authoritative `blocks` ↔ `backstreet` `friendly_neutrality`, [`TerritorialEvaluator`](../src/sim/agency/territorial.ts) allows commercial errands, shopping, visits, and personal obligations into Southside (`south`, route cost `1.15`) while blocking uninvited gang territorial posting (`post_up`) and hard-blocking hostile turf (`rio`).

### 1.3 Event-Driven World Information Propagation (3 Channels)
- **Subsystem:** [`InformationPropagationEngine`](../src/sim/informationPropagation.ts) wired into [`LivingBlockSim`](../src/sim/engine.ts) alongside `WorldEventTracker` (30 s coarse-cadence propagation, zero `GameState` mutations):
  1. **Rumors:** Spread through NPC relationships, kinship, active `GroupSession` co-presence, and `intelGatheringBias` (`"private"` events never leak).
  2. **Activity Feed:** Eligible for significant developments relevant to the player (player hood, known characters, player faction, faction escalations, or rumors reaching the player).
  3. **News:** Specialized public coverage eligible **only** for public deaths, public arrests, or major city-public incidents.
- **Season 1 Nawf Ave Station Validation:** Escalates `blocks` ↔ `angels` into `active_warfare` without involving `blips` or `muds`, emits **0** News items (no death/arrest), spreads via Rumors (including Ty Ty's kin/intel wire) to the player, and surfaces a player-relevant Activity Feed candidate with zero `GameState` mutation.

---

## 2. Remaining Integration Dependencies (Outside Gemini Simulation Scope)

1. **Codex Persisted Live Warfare & Political Settlement Contract:** `GangWorldView.warfare.activeWars` is currently `null` on `main`. Once Codex persists live campaign warfare/diplomacy transitions in `GameState` and populates `warfare.activeWars`, `extractAuthoritativePoliticsFromGangWorld` will consume them automatically with zero simulation refactor.
2. **Codex Week-2 Station Incident Event Emission:** Codex owns authoritative resolution and emission of the Season 1 Nawf Ave Station event (`eventId`, `actorIds`, `locationId: "nawf.station"`, conflict transition, disclosure eligibility). Until implemented in Codex's event pipeline, `canonAlignment.test.ts` Test 5 uses an isolated `StructuredSimWorldEvent` fixture for that event alone.
3. **Codex Channel Delivery & Consequence Resolution (Phase 2):**
   - Wiring `InformationPropagationEngine`'s `ActivityFeedCandidate` and `NewsCoverageCandidate` outputs into Codex's player-facing Activity Feed and Stixx City News UI projections.
   - Enforcing Ty Ty's no-beef constraint and autonomous social/trade proposal resolution (`AutonomousIntentionProposal`) inside Codex's authoritative `ActionEngine`.
4. **Authored Canon Inputs (Intentionally Deferred):** Ty Ty's specific Downtown employer, shift hours, and residence (`docs/questions/TY_TY_RESIDENCE.md`), plus future walkable Downtown/Eastside/Northside `NavNode.zone` tags from Claude.
5. **Claude Presentation Layer (`src/strip/**`):** Zero required changes; all existing host contracts (`startLiving`, `updateWithClock`, `syncCampaignState`, `AvatarAdapter.sync`, `SimSnapshotV1`) remain 100% backward compatible.
