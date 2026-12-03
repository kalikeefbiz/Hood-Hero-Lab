# BHWE — Phase 1 Canon Alignment

**Branch:** `gemini/bhwe-simulation-alignment` (stacked on PR #111 `gemini/character-agency-phase1`)  
**Engineer:** Gemini (World Simulation)  
**Scope:** Strictly within Gemini simulation ownership (`src/sim/**`, `src/tests/canonAlignment.test.ts`, `src/tests/characterAgency.test.ts`, and this document). Zero edits to Codex's authoritative gameplay registries, campaign initialization, or Claude's presentation runtime.

---

## 1. Character Autonomy Alignment

1. **Ty Ty (`ty-ty`) — Unaffiliated Hero NPC & Quanny's Twin Brother**
   - Registered declaratively in [`createHoodHeroProfileRegistry`](../src/sim/agency/hoodHeroAdapter.ts) using four new reusable, domain-agnostic Hero policies in [`src/sim/agency/policies.ts`](../src/sim/agency/policies.ts):
     - `kin_allegiance`: Always sides with bonded kin (`quanny`) in social sessions (rejecting sessions with non-protected outsiders Quanny has grievance against) and backs kin during nearby disturbances.
     - `protected_circle_no_beef`: Never develops personal beef with Blocc Boys (`blocks`) or Splash Gang (`splash-gang`) members while avoiding members of targeting factions (`angels`).
     - `commute_work_duty`: Daily legitimate Downtown work shift (`08:30–16:30`, `employerUnwritten: true` — specific employer intentionally unwritten).
     - `street_hustle_intel`: Outside shift hours, prioritizes hustling (`errand_run`), socializing (`group_gathering` / `visit_person`), and gathering street information (`neighborhood_rounds`, `intelGatheringBias: 0.88`).
   - **Targeted by Gabriel's Angels:** Even when unaffiliated (`affiliation: null`), `BehavioralProfile.targetedByFactions: ["angels"]` causes [`TerritorialEvaluator`](../src/sim/agency/territorial.ts) to treat Eastside (`rio`) as `"hostile"` on both destination selection and A\* route traversal.
2. **Mookie (`mookie`) — Promoted to Hero**
   - Registered declaratively in [`createHoodHeroProfileRegistry`](../src/sim/agency/hoodHeroAdapter.ts) (`territorial_presence`, `inner_circle_loyalty`, `assertive_disturbance`, `contextual_encounter_proposal`); deferred supplier role remains untouched.
3. **Steward Classification (`"steward"`) — No Third Controller**
   - Added `"steward"` to simulation-side [`CharacterClassification`](../src/sim/types.ts) and [`readAuthoritativeClassification`](../src/sim/population.ts).
   - [`ClassificationRouter`](../src/sim/agency/router.ts) continues routing strictly between two controllers (`"hero"` → `HeroNpcController`; `"steward" | "ordinary" | "unclassified"` → `OrdinaryNpcController`).
   - [`OrdinaryNpcController`](../src/sim/agency/ordinaryController.ts) applies lightweight occupational stewardship scoring and guards when `classification === "steward"` (prioritizing `work_duty`, rejecting `bando_yard` hangouts, retreating safely from disturbances).

---

## 2. Faction Politics, Southside Territorial Review & Back Street Internal Tension

- **Reusable Engine:** [`src/sim/agency/factionPolitics.ts`](../src/sim/agency/factionPolitics.ts) (`FactionPoliticsEngine`), seeded by [`createHoodHeroStartingPolitics`](../src/sim/agency/hoodHeroAdapter.ts):
  - `blocks` ↔ `backstreet`: `friendly_neutrality` (shared markets & commercial relationships, `economicTies: 68`, `hasAllianceObligation: false`).
  - `blocks` ↔ `blips`: `friendly_neutrality` (`hasAllianceObligation: false`).
  - `angels` ↔ `muds`: `friendly_neutrality` (`hasAllianceObligation: false`).
  - `blocks` ↔ `angels`: `escalating_hostility`.
  - `blips` ↔ `muds`: `active_warfare`.
- **Southside Territorial Review ([`src/sim/agency/territorial.ts`](../src/sim/agency/territorial.ts)):**
  - Added `"friendly_neutral"` posture backed by live `FactionPoliticsEngine` stances.
  - Under `friendly_neutrality`, Blocc Boys can enter Southside (`south`) for commercial errands, shopping, visits, and personal obligations (`routeCost = 1.15`), while uninvited gang territorial posting (`post_up`) remains blocked without authorization.
  - Hostile turf (`escalating_hostility` / `active_warfare`, e.g. `rio` for `blocks` and targeted Hero `ty-ty`) remains hard-blocked on both destination selection and A\* routes unless explicitly authorized.
- **Dynamic Evolution & Back Street Internal Tension:**
  - Inter-faction stances evolve from `economic_interest`, `territorial_dispute`, `personal_relationship`, and `autonomous_event` drivers without cascading war across `friendly_neutrality` partners.
  - Back Street internal tension (`leaderId: "justice"`) tracks competing `legitimacyMomentum` vs. `streetPushback`, emerging dynamically into `balanced`, `legitimate_shift`, `street_pushback`, or `strained_split` without predetermining the outcome.

---

## 3. Event-Driven World Information Propagation

- **Module:** [`src/sim/informationPropagation.ts`](../src/sim/informationPropagation.ts) (`InformationPropagationEngine`), wired into [`LivingBlockSim`](../src/sim/engine.ts) alongside `WorldEventTracker` with coarse-cadence (30 s) propagation and zero `GameState` mutations:
  1. **Rumors:** Spread through NPC relationships, family ties, active `GroupSession` co-presence, and `intelGatheringBias` (respecting `visibility` boundaries — `"private"` events never leak).
  2. **Activity Feed:** Surfaces significant developments relevant to the player (player hood, known characters, player faction, faction escalations, or rumors reaching the player).
  3. **News:** Specialized public coverage eligible **only** for public deaths, public arrests, or major city-public incidents.
- **Season 1 Validation Scenario (Nawf Ave Station Altercation):**
  - Off-screen clash between Quanny and Baby Canon (`fatalities: 0`, `arrests: 0`, `escalatesWarBetween: ["blocks", "angels"]`):
    - Escalates `blocks` ↔ `angels` from `escalating_hostility` to `active_warfare` **without** involving `blips` or `muds`.
    - Emits **0** News items (no death or arrest).
    - Spreads via Rumors (including Ty Ty's kin/street-intel wire) until reaching the player and surfaces an Activity Feed candidate.

---

## 4. Verification, Performance & Save Compatibility

- `npx tsc --noEmit` — **PASSED** (0 errors)
- Simulation & Host Suites (`8/8` files, `56/56` tests) — **PASSED**, including `src/tests/canonAlignment.test.ts` (6/6) and `src/tests/characterAgency.test.ts` (8/8).
- **Measured Performance (25-NPC Reservoir Campaign, 20 Hz active ticks):**
  - `canonAlignment.test.ts`: `avg = 0.415 ms/step`, `p95 = 1.097 ms/step`
  - `characterAgency.test.ts`: 25 NPCs `avg = 0.314 ms/step`, 40 NPCs `avg = 0.283 ms/step`
- **Save Impact:** None. `factionPolitics?` and `informationPropagation?` are optional additive fields on `SimSnapshotV1`; pre-alignment snapshots restore cleanly with canon starting politics.

---

## 5. Remaining Integration Dependencies

1. **Codex PR #110 (`codex/canon-bible`):** Once merged, Codex's authoritative character registry will natively supply `ty-ty` (`classification: "hero"`, `affiliation: null`), `mookie` (`classification: "hero"`), `steward` classifications, and updated starting faction records, replacing the isolated test fixtures in `src/tests/canonAlignment.test.ts`.
2. **Codex Phase 2 Event & Channel Contracts:** Supplying structured `WorldEvent` metadata (`visibility`, `actorIds`, `factionIds`, `escalatesWarBetween`) and consuming `ActivityFeedCandidate` / `NewsCoverageCandidate` into Codex's canonical UI feed/news surfaces.
3. **Claude Presentation Layer (`src/strip/**`):** Zero required changes; all existing host contracts remain 100% backward compatible.
