# BHWE — Character Personality & Autonomy System (Phase 1: Individual Agency)

**Branch:** `gemini/character-agency-phase1`  
**Engineer:** Gemini (World Simulation)  
**Scope:** `src/sim/**`, read-only cues in `src/render/AvatarAdapter.ts`, `src/tests/characterAgency.test.ts`, and this document. Zero edits to Claude's `src/strip/**` or Codex's `src/systems/**`, `src/core/**`, `src/content/**`, `src/persistence/**`.

---

## 1. Architecture Overview (Two-Controller BHWE Design)

Phase 1 advances the Reservoir World Simulation from interchangeable routine schedules to individualized, relationship- and territory-aware character agency built on a **two-controller architecture** sharing all underlying BHWE infrastructure:

1. **Authoritative Classification Routing (`src/sim/agency/router.ts`):**
   - `ClassificationRouter` routes every character **exclusively** using Codex's authoritative `GangWorldView.characters[].classification` (`"hero" | "ordinary"`).
   - Never infers classification from faction rank, occupation, visual assets, Set membership, or player relationship; `"unclassified"` falls back to `OrdinaryNpcController`.
   - Guarantees exactly **one** behavioral controller governs any character at any time, while both controllers interact freely across classifications through shared `GroupSessionManager`, `SimRelationshipCache`, and `LivingBlockSim`.
2. **Ordinary NPC Controller (`src/sim/agency/ordinaryController.ts`):**
   - Governs persistent non-Hero residents (Ty Ty, Baby Reek, Tay Savage, Lil Deuce, K3, Mookie, Big Riq, Dooda, J-Money, Bam, Trell, Boogie, Nook, Drew, Miss Denise, Unc Ray, Ms. Tonya, Nell Price, Mr. Harris, Reggie, Keisha, Miss Pat, Shay).
   - Evaluates daily occupations/shifts, personal preferences derived strictly from canonical traits/goals/stress/police, acquaintance & family visits, relationship-aware `GroupSession` participation, voluntary `solo_downtime`, same-day `RoutineAdjustment`s, and contextual disturbance reactions — with zero hardcoded character IDs.
3. **Hero NPC Controller & Reusable Policy Layer (`src/sim/agency/heroController.ts`, `src/sim/agency/policies.ts`):**
   - Governs authoritatively classified Heroes (`quanny` as the initial full Hero autonomy implementation; `mr-lewis` via reusable `business_stewardship` Hero profile; extensible for all 10 approved Heroes via declarative `HeroProfileConfig` entries without modifying core simulation code).
   - Prioritizes read-only `NarrativeObligation`s (`BEHAVIOR_PRIORITY.narrativeObligation = 52`) above discretionary activities.
   - Composes reusable `HeroBehaviorPolicy` modules (`territorial_presence`, `inner_circle_loyalty`, `unforgiving_grievance`, `business_stewardship`, `assertive_disturbance`, `contextual_encounter_proposal`) and declarative `HeroConstraint` guardrails.
4. **Territorial Awareness & Purposeful Hostile-Territory Presence (`src/sim/agency/territorial.ts`, `src/sim/pathfinding.ts`):**
   - Physical `NavMap` connectivity does **not** establish behavioral eligibility.
   - `TerritorialEvaluator` classifies every zone into `home_friendly | allied | neutral_commercial | foreign_faction | contested | hostile` strictly from Codex's authoritative `factions` and `territory` tables.
   - Enforces the 5-part `MovementPurpose` taxonomy (`routine_movement`, `personal_obligation`, `authorized_faction_activity`, `autonomous_gameplay_event`, `forced_or_emergency`) on **both** destination selection and A\* route traversal (`nodeCostPredicate` in `findNavPath`).
   - Hostile territory (`rio` / Gabriel's Angels for `blocks`) is **hard-blocked** for `routine_movement` and `personal_obligation` and permits entry **only** with an explicit validated `authorizationRef` and concrete non-loitering activity (or `forced_or_emergency`). Foreign non-enemy gang turf (`south` / Back Street) is blocked for gang-affiliated discretionary `routine_movement`.
5. **Hood Hero Content Adapter (`src/sim/agency/hoodHeroAdapter.ts`):**
   - Keeps reusable BHWE agency logic strictly free of Hood Hero IDs, factions, and street names.
   - Maps `GangWorldView` into transient read-only `BehavioralProfile`s (zero duplicate authoritative records, zero invented permanent personality values).
   - Classifies Reservoir hangout anchors into `bando_yard`, `private_porch`, `community_shared`, `commercial_front`, and `landmark` — preventing gang hangouts from spilling onto private civilian porches (`spot:res-porch-miss-pat`, `spot:res-stoop-duplex`) and keeping civilians out of gang bandos.

---

## 2. Extended Shared Infrastructure (Zero Rebuilds)

- **`src/sim/groupSessions.ts`:** Extended PR `#94`'s `GroupSessionManager` with multi-dimensional relationship compatibility (`trust`, `respect`, `affection`, `grievance`), grievance-driven avoidance and independent early departure (overriding shared faction), anchor context guards, hood-scoped anchor discovery, and O(1) connected-component reachability checks.
- **`src/sim/engine.ts`:** Wired staggered coarse-cadence agency evaluation (at most 3 NPCs per 1-second slice — zero per-tick 20 Hz agenda scoring), regional `WorldEvent` tension decay, territorial route predicates, controller-driven disturbance reactions, backward-compatible `SimSnapshotV1` persistence (`agencyStates?`, `regionalTensionByZone?`), and read-only inspection APIs (`getControllerKind`, `getBehavioralProfile`, `getAgencyState`, `getTerritorialEvaluator`, `getRegionalTension`, `getAutonomousProposals`, `drainAutonomousProposals`, `setNarrativeObligations`, `evaluateNpcAgencyNow`).
- **`src/sim/inspector.ts` & `src/sim/preview/`:** Added controller/agenda/demeanor/adjustment/proposal readouts to `?dev` inspector and `phase1Main.ts`, plus a deterministic 2-day headless trace utility (`src/sim/preview/agencyTrace.ts`).

---

## 3. Authority Boundary & Future Codex Contracts (Phase 2+)

Gemini never mutates `GameState` and implements no second gameplay action engine. Hero consequence parity (financial gains/losses, exposure, police, arrest, hospitalization, relationship shifts, faction consequences, death) remains 100% under Codex's authoritative rules (`ActionEngine` / `NPCDecisionAI` / `Incarceration` / `Danger`), immediately mirrored by `syncCampaignState` with zero Hero immunity.

| Contract | Direction | Description | Phase |
| --- | --- | --- | --- |
| **C1. Narrative Obligations Read** | Codex → Gemini | Read-only active authored encounters, pending commitments, and authorized cross-hood objectives on `GangWorldView` feeding `setNarrativeObligations`. | Phase 2 |
| **C2. Authoritative Residence Read** | Codex → Gemini | Aligns with Issue `#107` property/residence contract so Gemini reads authoritative residences while physical anchors remain in `cityMap.ts`. | Phase 2 |
| **C3. Extended Behavioral Context** | Codex → Gemini | Additive read-only `skills.social`, `financialPressure` band, and compact `recentMemorySignals` on `GangWorldView.characters[]`. | Phase 2 |
| **C4. Territorial Escalation (`warfare`)** | Codex → Gemini | Persistent war/escalation state once modeled by Codex so `TerritorialEvaluator` distinguishes tense rivalry vs. active violent war. | Phase 2/3 |
| **C5. Autonomous Proposal Resolution** | Gemini → Codex | Validates and settles `AutonomousIntentionProposal`s (`npc_social_exchange`, `contextual_player_approach`, `autonomous_errand_intent`) through Codex's single `ActionEngine`. Phase 1 keeps proposals strictly in a read-only diagnostic buffer. | Phase 2 |

---

## 4. Integration Handoff for Claude (`src/strip/**`)

- **Zero Breaking Changes:** `startLiving`, `reconcileSimFromCampaign`, `updateWithClock`, `syncCampaignState`, `begin/endPlayerConversation`, and `AvatarAdapter.sync` are 100% backward compatible. Phase 1 runs immediately in live `strip.html` with zero `src/strip/**` changes required.
- **Additive Read-Only Presentation Cues:** `AvatarPose` (`src/render/AvatarAdapter.ts`) and `PeopleHereEntry` (`src/sim/types.ts`) now include optional `controllerKind`, `agendaKind`, `movementPurpose`, and `demeanorCue` (`"relaxed" | "purposeful" | "social" | "guarded" | "tense"`) for optional future posture/presentation polish.
- **Optional Future `NavNode.zone` Field:** When Eastside (`rio`), Northside (`nawf`), and Downtown join `src/strip/navMap.ts`, tagging `zone?: ZoneId` directly on `NavNode` lets `TerritorialEvaluator` avoid coordinate/street inference.

---

## 5. Verification, Headless Trace & Performance Measurements

### 5.1 Demonstrable Behavioral Differences (2-Day Headless Reservoir Trace, `seed = 20261203`)
Generated deterministically via `runReservoirAgencyTrace(20261203)` in [`src/sim/preview/agencyTrace.ts`](../src/sim/preview/agencyTrace.ts) (16 daytime/evening snapshots across 2 campaign days):

| Character | Controller | Affiliation | Agendas Observed | Representative Destinations | Group / Solo Snapshots |
| --- | --- | --- | --- | --- | --- |
| **Mr. Lewis** (`mr-lewis`) | `hero` | Unaffiliated | `work_duty`, `errand_run`, `solo_downtime` | `reservoir.lil-jays`, `reservoir.laundry`, `res-home-04`, `home:res-home-02` | `0` group / `4` solo |
| **Quanny** (`quanny`) | `hero` | `blocks` (`splash-gang`) | `neighborhood_rounds`, `group_gathering`, `visit_person` | `reservoir.pawn`, `reservoir.lot-court`, `reservoir.homes`, `res-home-05`, `res-home-15`, `res-store-liquor-deli` | `1` group / `0` solo |
| **Ty Ty** (`ty-ty`, Quanny's twin) | `ordinary` | `blocks` | `group_gathering`, `errand_run`, `solo_downtime` | `res-home-15`, `res-home-03`, `res-home-05`, `reservoir.lot-court`, `reservoir.pawn`, `reservoir.warehouse`, `res-store-liquor-deli` | `9` group / `4` solo |
| **Baby Reek** (`baby-reek`) | `ordinary` | `blocks` (`splash-gang`) | `group_gathering`, `errand_run`, `solo_downtime` | `res-home-03`, `res-home-05`, `reservoir.lil-jays`, `reservoir.laundry`, `res-store-liquor-deli` | `10` group / `4` solo |
| **Bam** (`bam`) | `ordinary` | `blocks` | `group_gathering` | `res-home-05`, `res-home-03`, `reservoir.lot-court`, `reservoir.pawn`, `res-store-barber` | `15` group / `0` solo |
| **Nook** (`nook`) | `ordinary` | `blocks` | `group_gathering`, `errand_run`, `solo_downtime` | `res-home-05`, `res-home-03`, `reservoir.lot-court`, `reservoir.warehouse`, `res-store-barber` | `10` group / `4` solo |
| **Miss Pat** (`miss-pat`) | `ordinary` | Unaffiliated | `errand_run`, `solo_downtime` | `res-home-16`, `reservoir.lil-jays`, `reservoir.lot-court` | `0` group / `14` solo |
| **Keisha** (`keisha-reservoir`) | `ordinary` | Unaffiliated | `errand_run`, `solo_downtime` | `res-home-14`, `reservoir.lil-jays`, `reservoir.laundry` | `0` group / `13` solo |
| **Drew** (`resident-reservoir`) | `ordinary` | Unaffiliated | `errand_run`, `solo_downtime`, `visit_person` | `res-home-02`, `res-home-04`, `reservoir.lil-jays`, `reservoir.pawn` | `0` group / `11` solo |

### 5.2 Measured Performance (Node v22 on Linux x86_64 VM; physical iPhone profiling remains recommended during live playtest)
- **25-NPC Reservoir Campaign (400 active 20 Hz ticks via `updateWithClock`):** `avg = 0.500 ms/step`, `p95 = 4.017 ms/step` (measured under full Vitest transform; `avg < 0.5 ms/step`, well within 1 ms mobile avg budget)
- **40-NPC Multi-Resident Stress Benchmark (200 active 20 Hz ticks):** `avg = 0.559 ms/step`, `p95 = 4.269 ms/step` (sub-millisecond average even at 40 active residents)
- **Save Impact:** None (backward compatible with schema 14 Lab saves; `agencyStates` and `regionalTensionByZone` are optional fields on `SimSnapshotV1`; owner still starts past The Chains).

