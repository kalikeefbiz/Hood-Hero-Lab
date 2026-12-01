# Phase 1 — World Simulation Consolidation & Claude Host Integration Guide

**Branch:** `gemini/phase-1-consolidation`  
**Base:** `main` @ `3364c51` (includes PR `#68` World Clock V3, PR `#86` Gang System Foundation, PR `#87` Gameplay–World Simulation Integration Foundation)  
**Scope:** `src/sim/**`, `src/render/AvatarAdapter.ts`, `src/tests/phase1Consolidation.test.ts`, and this document. Zero edits to Codex-owned gameplay systems or Claude-owned `src/strip/**`.

---

## 1. What Phase 1 Consolidated

1. **Authoritative Campaign Clock (`World Clock V3`):**
   - `LivingBlockSim` now supports `clockMode: "campaign" | "standalone"`.
   - In `"campaign"` mode, `updateWithClock(realDeltaSec, worldTime(state))` and `syncCampaignState(world)` consume Codex's `worldTime(state)` directly. Independent `minuteOfDay` stepping and `dayWrapPending` are disabled in campaign mode, while `"standalone"` preview mode retains its own clock and speed controls.
   - Dawn transitions and time jumps (`|deltaMinute| > 2` or `dayChanged`) resample schedules **in place** from NPCs' existing positions without respawning or resetting identities.
2. **Canonical Population Hydration (`src/sim/population.ts`):**
   - `hydratePopulationFromGangWorld(world, navMap, { setMemberIds })` deterministically hydrates all Reservoir canonical characters from `queryGangWorld(state)` using exact canonical IDs, zero duplicates, and zero anonymous test residents.
   - Preserves the distinction between gang `affiliation` (`blocks`), internal social group (`splash-gang`), and the player's independent personal Set (`inPlayerSet`).
   - Does not invent missing households, occupations, or backstories (`hasExplicitHousehold` is `true` only when mapped in `cityMap.ts` `HOUSEHOLDS`).
3. **Six-State Availability Synchronization:**
   - Tracks persistent `NpcStatusRecord` for every canonical Reservoir character (`active`, `temporarily-unavailable`, `laying-low`, `hospitalized`, `incarcerated`, `dead`).
   - `active` and `temporarily-unavailable` remain physically present (`canRunPublicRoutine === true`); `laying-low`, `hospitalized`, `incarcerated`, and `dead` are suspended from `getNpcs()`, `peopleHere()`, `peopleNear()`, and `AvatarAdapter.sync()` while preserving their identities and allowing clean re-entry upon release.
4. **Read-Only Relationship Synchronization (`src/sim/relationships.ts`):**
   - `createGangWorldRelationshipAdapter` and `SimRelationshipCache.syncFromGangWorld(world)` connect NPC behavior to authoritative engine relationships with no settlement callback. Campaign mode never emits or settles relationship deltas.
5. **Mid-Walk & Stationary Player Conversation Interruption (`src/sim/engine.ts`):**
   - `beginPlayerConversation(npcId, playerPos)` pauses a moving or stationary NPC (`activity: "player_talk"`, `priority: BEHAVIOR_PRIORITY.playerConversation`, `locomotion: "interact"`, facing the player) while preserving their `interruptedGoal`.
   - `endPlayerConversation(npcId, outcome?)` consumes authoritative host outcome metadata and resumes or replans the interrupted routine.
6. **Persistence & Reconciliation (`src/sim/persistence.ts`):**
   - `reconcileSimFromCampaign(state, options)` validates `state.sim` via Codex's `campaignSimulationSnapshot(state)`, verifies nav-map compatibility, reconciles restored/subset snapshots against live `queryGangWorld(state)`, and falls back deterministically without mutating `GameState`.
7. **Structured World Event Consumption (`src/sim/worldEvents.ts`):**
   - `WorldEventTracker` deduplicates by `event.id` AND `event.world.sourceEventId`, spawns bounded disturbances only for verified mapped `locationId`s, and records zone-only events as `"regional"` without inventing physical coordinates.
8. **Temporary Visual Distinction (`src/render/AvatarAdapter.ts`):**
   - `AvatarPose` now includes `isTemporaryVisual`, `temporaryVisualLabel`, and `worldStatus`, and handles dynamic roster add/remove when NPCs enter or leave public availability.

---

## 2. Exact Implementation Instructions for Claude's Live Host Integration (`src/strip/**`)

When wiring the live walkable host (`src/strip/main.ts`, `src/strip/living.ts`, `src/strip/walk.ts`, `src/strip/previewSession.ts`):

1. **Boot / Restore the Simulation from Campaign State:**
   ```ts
   import { reconcileSimFromCampaign } from "../sim";
   const { sim } = reconcileSimFromCampaign(state, { navMap: RESERVOIR_NAV_MAP });
   ```
2. **Advance Authoritative Campaign Time First, Then Step Sim:**
   In `src/strip/main.ts` / `src/strip/living.ts`, advance foreground elapsed time through Codex's `advanceActiveTime(state, elapsedMs)` (pausing while consequential decision modals are open), then call:
   ```ts
   const alpha = sim.updateWithClock(dt, worldTime(state));
   const poses = adapter.sync(sim, alpha);
   ```
3. **Refresh `syncCampaignState` After Every Committed Gameplay Action, Dawn, or Load:**
   ```ts
   const world = queryGangWorld(state, undefined, sim.getEventCursor() ?? undefined);
   sim.syncCampaignState(world, { setMemberIds: state.crew.members });
   ```
   Handle dynamic avatar visibility in `living.ts`: hide or detach Three.js figures whose IDs are no longer in `poses` (e.g. arrested/hospitalized/dead/laying-low), and instantiate figures lazily when a newly admitted NPC appears in `poses`. Use `pose.isTemporaryVisual` / `pose.temporaryVisualLabel` to keep unmodeled canonical NPCs clearly marked as temporary stand-ins.
4. **Wire Mid-Walk & Stationary Street Conversations (`src/strip/walk.ts`):**
   - When the player approaches any nearby canonical NPC (`living.peopleNear(player.x, player.z)`), offer `"Talk to <Name>"` even if `person.destinationId === null` (mid-walk).
   - On tap: call `sim.beginPlayerConversation(person.characterId, { x: player.x, z: player.z })`, then build a fresh `StreetPresenceObservation` with `time: worldTime(state)` and `nearbyCharacterIds` from `sim.peopleNear(...)`, and call Codex's `queryStreetConversation` / `executeStreetConversationAction`.
   - On close: call `sim.endPlayerConversation(person.characterId, { npcId: person.characterId, ended: true, relationshipChanged, statusChanged })` and immediately run `sim.syncCampaignState(queryGangWorld(nextState, undefined, sim.getEventCursor() ?? undefined), { setMemberIds: nextState.crew.members })`.
5. **Save Capture:**
   Before saving through `SaveSystem`, attach the checkpoint:
   ```ts
   const stateToSave = withSimulationSnapshot(state, extractSimSnapshot(sim));
   ```

---

## 3. Discrepancy Discovered in Codex's Integration Contract (Action Needed by Codex)

### Fractional `worldTime(state).minuteOfDay` Rejected by `campaignSimulationSnapshot`
- **File:** `src/persistence/SimulationSnapshot.ts`, line 52:
  ```ts
  clock.engineDay !== time.day ||
  Math.floor(clock.minuteOfDay) !== time.minuteOfDay ||
  ```
- **Cause:** `worldTime(state).minuteOfDay` in `src/core/TimeSystem.ts` (line 53) returns a **fractional** floating-point minute (e.g., `360.48` after `advanceActiveTime(state, 200)`). Comparing `Math.floor(clock.minuteOfDay) !== time.minuteOfDay` fails for **every** non-integer `time.minuteOfDay`, causing `withSimulationSnapshot` / `campaignSimulationSnapshot` to discard valid checkpoints whenever a player saves mid-minute during active real-time play!
- **Recommended Codex Fix:** Change line 52 of `src/persistence/SimulationSnapshot.ts` to compare integer minutes on both sides (`Math.floor(clock.minuteOfDay) !== Math.floor(time.minuteOfDay)`) or use a small float epsilon (`Math.abs(clock.minuteOfDay - time.minuteOfDay) > 1e-4`).
- **Gemini Safety:** `reconcileSimFromCampaign` already handles rejected snapshots gracefully by deterministically rebuilding from `queryGangWorld(state)` without mutating `GameState`, so no save ever breaks in the meantime.

---

## 4. Remaining Dependencies & Deferred Work

- **Codex:** Fix `src/persistence/SimulationSnapshot.ts:52` fractional-minute check so mid-minute saves retain checkpoints.
- **Claude:** Wire `reconcileSimFromCampaign`, `updateWithClock`, `syncCampaignState`, dynamic figure visibility, mid-walk `beginPlayerConversation`/`endPlayerConversation`, and `withSimulationSnapshot` into `src/strip/**`.
- **Deferred (Phase 2+):** Full 3-tier LOD optimization, spatial hash grid, binary-heap A* + path cache, expanded group activities, full 24-NPC Reservoir schedule authoring, police patrols, cross-neighborhood portals, and physical iPhone profiling.

---

## 5. Running the Standalone Phase 1 Preview

```bash
npm run dev
# Open on phone or 390x844 DevTools viewport:
# http://localhost:5173/src/sim/preview/phase1.html
```

---

## 6. Integration Corrections (Claude Review Follow-Up)

1. **Elapsed-Time Continuity Across Time Skips (`src/sim/engine.ts`):**
   - `applyAuthoritativeClock` now computes exact elapsed World Clock V3 minutes (`campaignTotalMinutes`) and equivalent real-time traversal seconds (`worldMinutesToRealSec`), progressing each NPC through completed journeys, active mid-journey routes, individual daily schedule jitter, and disturbance/interrupt decay.
   - NPCs whose journeys finished during skipped time (e.g., 4-hour shift or overnight dawn skip) are already settled at their destination slots; NPCs mid-journey resume smoothly from the exact collision-resolved point along their A* route with zero mass-rerouting wave and zero duplicated gameplay settlement.
2. **Character Asset Registry Contract (`src/render/CharacterAssetRegistry.ts`, `src/render/AvatarAdapter.ts`):**
   - Hardcoded `APPROVED_CHARACTER_ASSETS` has been removed from `AvatarAdapter.ts` and moved behind the `CharacterAssetRegistry` interface (`get`, `has`, `listIds`).
   - Claude owns model/clip registration and can inject or hot-swap a Claude-owned registry via `new AvatarAdapter(registry)` or `adapter.setAssetRegistry(registry)` without modifying any simulation code.
   - Unregistered canonical characters continue functioning normally with `isTemporaryVisual: true` and an explicit `temporaryVisualLabel`.
3. **Upcoming Character Classification & Generic Contacts (`src/sim/population.ts`, `src/sim/types.ts`):**
   - `SimNpcProfile`, `NpcStatusRecord`, `PeopleHereEntry`, and `AvatarPose` now carry optional read-only `classification: "hero" | "ordinary" | "unclassified"`, defaulting to `"unclassified"` until Codex supplies it on `GangWorldView` (never inferred from rank, model, occupation, or Set membership).
   - Zero hardcoded exclusions exist for `contact-blocks`; once Codex updates/removes generic contacts in `GameState.characters`, `syncCampaignState` reflects the change automatically.

