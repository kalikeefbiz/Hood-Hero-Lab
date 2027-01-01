# Hood Hero Season 1 · Codex Vesper · CCJ
December 27, 2026 | 02A to 02C are live (December 30). What is next: [astra-next.md](astra-next.md)

## Resume here

Own Crime, Combat & Justice. Execute CCJ-02A/B together in [Hood-Hero-Lab](https://github.com/kalikeefbiz/Hood-Hero-Lab), in the existing **Walkable Stixx City campaign**. Bring this branch up to date with main before implementation. Register this work in the [production tracker](../INTEGRATION_MAP.md) when starting. Preserve concurrent city work. The old 3D board is paused, Hood-Hero is frozen and ccj01-combat-preview is deployment history. CCJ-01 was integrated through [#137](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/137). Do not import the preview.

**First playable result** — Follow a patrol in the [Lab city](https://kalikeefbiz.github.io/Hood-Hero-Lab/?playtest=open-city). Two NPCs fight without player involvement. A witness reports it or an officer sees it. Dispatch draws a unit away from its beat. Follow that unit to the scene, watch it assess the situation, request help if warranted, clear the call and resume patrol. The player can remain an uninvolved bystander. Deliver this in the city before expanding enforcement.

## Integration points

- Read [G6 brief](gemini-living-stixx.md) and [progress](gemini-living-stixx-report.md). Gemini owns street navigation, movement and civilian routines. Supply stable officer IDs, destinations and activity through the shared simulation. Claude owns city rendering, character presentation and animations. Provide officer role, duty state, pose and equipment for rendering. Vesper owns police decisions, persistence, consequences and end-to-end verification. Avoid duplicate actors, clocks and movement loops.
- Start from [district data](../../src/content/city.ts), [GameState](../../src/core/GameState.ts), [street state](../../src/systems/StreetTypes.ts) and the [world clock](../WORLD_CLOCK_V3.md). Preserve district police presence, personal scrutiny and exposure as distinct signals. Downtown starts at 90 and should visibly have stronger coverage. Existing Incident represents a property dispute. Give police reports their own typed records linked to source events.
- Trace [combat](../../src/systems/Combat.ts), [CCJ contracts](../CCJ_01_INTEGRATION.md), [custody](../../src/systems/Incarceration.ts) and [player consequences](../PLAYER_STATE_CONTRACTS.md). Inventory all arrest callers including pressure, robbery, street work and witnessed violence. Map each to its triggering event and test before changing it. During A/B keep response observational where legacy resolution still owns consequences. Close already-resolved calls. In C migrate each path atomically to officer-led resolution, preserving arrest(), custody, dawn release and campaign outcomes. One event must never produce two bookings.

## Build in order

1. **Roster and persistence.** Cover Downtown, Rio Gabriel, Southside, Reservoir and Nawf. Give officers stable identity, appearance reference, role, shift, beat, partner/unit, location, destination, assignment, health, availability, equipment, experience, temperament and knowledge/history references. Start with patrol and detective roles. Migrate older saves deterministically. Keep offscreen assignments advancing with world time.
2. **Patrol.** Route visible officers through existing walkable paths. Resolve shift changes, injuries, blocked routes and return to duty. Offscreen travel must preserve elapsed time and position when the player returns. A unit busy on a call cannot cover a second beat simultaneously.
3. **Perception.** Connect real NPC and player events. Record time, place, source, witnesses and observed descriptions. Separate actual participants from known suspects. A report of a fight can lack names. No observation or report means no dispatch. Personal heat alone cannot establish guilt. Keep hidden information out of player UI.
4. **Dispatch.** Deduplicate reports by incident. Prioritize severity, travel time and available staffing. Reserve units, queue calls when depleted, route backup and release units on resolution. Handle a suspect leaving before arrival. Record why a unit was selected and when coverage changed in development diagnostics.
5. **City proof.** Use a repeatable test setup that triggers the ordinary gameplay pipeline. Show a normal patrol and NPC response in the actual campaign. Keep test controls out of normal play.

## Acceptance and delivery

- Test an unseen crime, anonymous report, officer observation, duplicate reports, simultaneous calls with one available unit, delayed backup, injured officer, shift rollover and peaceful player proximity.
- Save mid-response, reload, leave the district and return. Verify identical officer IDs, no duplicated dispatch, plausible arrival time and restored patrol coverage. Check older saves, normal Chains opening, combat, custody and dawn release.
- Run the repository build, relevant Vitest suites and Playwright city flow. Measure performance against the same populated route before and after. Check iPhone Safari portrait and landscape. Label emulation separately and disclose any physical-device gap.
- Return commit, PR, playable build URL with exact reproduction steps, short visual evidence, test results and outstanding defects. Confirm which revision the URL serves. Update the tracker. A standalone range or screenshot alone cannot demonstrate acceptance.

## Queued after A/B

| Stage | Outcome |
|---|---|
| 02C | Questioning, detention, searches, pursuit, surrender, arrest, transport and booking. Allow warnings and release. |
| 02D | Detectives connect reports, witnesses and evidence to suspects. Cases can become actionable, resolved or cold. |
| 02E | Armed response through existing combat, officer injury, medical response and specialized gang/narcotics and tactical units. |
| 03A/B | Geographic red zones form and cool within districts. High Pink Magic demand and rival competition increase earnings, territorial opportunities, violence and arrest exposure. Show boundaries and restrictions. Let enforcement displace demand to nearby streets. |
| 04A/B | Persistent politicians propose, debate, vote on, renew or repeal policies. Start with a mayor and district representatives, plus police chief and DA as proposed roles. Track sponsors, public pressure, jurisdiction, effective hours and expiry. |
| 05 | Balance integrated Season 1 play across lawful and criminal paths. Test the full feedback loop over multiple days. |

**Policy test** — A contested market generates reports and political pressure. A council member proposes a three-night local curfew. If passed, residents, businesses, patrols and customers change routines within its boundaries. Test midnight, save/load, expiration and early repeal. Also support time-limited stop-and-search rules and relief measures such as narrower search authority or diversion. Changes must affect NPCs as well as the player. Durations, roster counts and economic multipliers are tuning proposals.
