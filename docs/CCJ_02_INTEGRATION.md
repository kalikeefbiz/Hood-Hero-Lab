# CCJ-02A/B · Walkable Stixx City

## Play the response

Open [the campaign patrol setup](../strip.html?playtest=open-city&scenario=patrol&crowd=20) from a build, then start a new life in a fresh browser profile. Use a separate profile to protect any campaign you want to keep. For a regular campaign, omit the query string.

1. Look west along Lil Bit Lane. Follow Officer RE-1D in navy on foot.
2. After four seconds of active play, two adult street walkers start fighting ahead. Stay out of it. The officer sees them, breaks from the beat, approaches and stops to assess.
3. Watch for the hand to the radio. A second available unit can leave its beat after a two-second delay. It may be stood down before reaching the scene.
4. When the dispute ends, follow the first officer back along the route. Move away and return, or use the campaign save and resume. There should still be one record for this incident and one body per officer.

The fixture fixes the start, timing and two walkers. It uses the ordinary perception, routing, dispatch and rendering paths. There is no automatic booking. In ordinary play, nearby adult walkers can fight without a call being made. Neither the UI nor the news feed exposes an unobserved incident or police knowledge.

## Ownership and persistence

- The campaign owns the roster, current calls, route nodes, original report, event cursor and a bounded decision log. An old campaign first entering the walkable simulation gets deterministic day and night rosters. Its earlier world events are considered history. No gameplay RNG is consumed during roster creation.
- G6 advances movement through the existing city graph and pedestrian collision solver using elapsed campaign time. District streaming only removes models. Downtown's initial presence of 90 supports four on-duty units, compared with two per other district. Each unit currently has a single officer. The detective is available as a reserve, with a dispatch cost penalty. A health value below 40 takes a unit out of service. A recovery time can be set by an injury system. Combat damage to officers belongs to 02E.
- The strip draws the existing cast bodies with navy clothing and visible unit labels. Officers do not enter civilian conversations, the campaign character directory or the unnamed walker pool. The inspector can read street snapshots and `__strip.session.state.police.log`. The log records changes in staffing, priority and route score in seconds including role and district penalties. It is not player intelligence.
- A report can describe unnamed participants. The true participants are separate from known suspects. A nearby witness cannot identify someone just from scrutiny or exposure. Incidents involving property retain their own records. The active dispute references transient walkers, who can leave the streamed crowd. They are not permanent named campaign characters.

## Booking inventory before CCJ-02C

| Authoritative caller | Trigger and event reference | A/B treatment |
| --- | --- | --- |
| Reputation.advancePressure | Accumulated criminal exposure, no source event supplied | No call from pressure alone |
| StreetSessions | Patrol beat during street work, patrol event | Legacy resolution |
| StreetEconomy | Transaction intervention, actor and partner share event | Close linked call for either arrest |
| Robbery | Witness report on job outcome | Close job call |
| RobberyCareer | Witnessed robbery, player and participating partner | Same report key for both |
| Danger | NPC witnessed assault or witnessed player violence | Close linked source on arrest or hospital admission |
| Combat | Encounter, shots, outcomes and downstream injury | Group by encounter and close on resolution |
| Strip developer controls and phase-one preview | Explicit custody checks | Outside normal dispatch |

No arrest caller, exposure calculation, jail duration, dawn release, campaign outcome or faction rule changes here. For 02C, move each trigger and its resolution together. Preserve the original event reference and verify a single booking per person. Keep the combat authorization, ammunition and damage contracts in [CCJ-01](CCJ_01_INTEGRATION.md).

## Repeatable checks

- Run `npx vitest run src/tests/police.test.ts` and `npm test`.
- Run `npm run build`. Serve the output and set `PLAYWRIGHT_PUBLIC_URL` to its root. Run `npm run test:e2e -- tests/strip-patrol.spec.ts --project=webkit-mobile`. The test advances the campaign clock between rendered checkpoints to avoid depending on the host GPU speed.
- Run `npx vite-node scripts/sim/patrol-audit.ts` for the fixed 60-second Lil Bit Lane simulation route. Use the same script with `--baseline` on the reference revision. The audit reports simulation CPU time and wall-clock median and p95, excluding the renderer. These are not handset frame rates.

## Review captures

Playwright WebKit with an emulated iPhone 13 viewport on build `889e096`. The host used software rendering. The on-screen FPS display does not measure phone performance.

[Normal beat](handoff/ccj-02/beat.png) · [NPC fight and response](handoff/ccj-02/response.png) · [On scene in landscape](handoff/ccj-02/scene.png)
