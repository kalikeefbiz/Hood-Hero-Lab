# CCJ-02A/B · Walkable Stixx City

## Play the response

Open [the campaign patrol setup](../strip.html?playtest=open-city&scenario=patrol&crowd=20) from a build, then start a new life in a fresh browser profile. Use a separate profile to protect any campaign you want to keep. For a regular campaign, omit the query string.

1. Look west along Lil Bit Lane. Follow Officer Carter (unit RE-1D), white cap and ivory shirt, on foot.
2. After four seconds of active play, two adult street walkers start fighting ahead. Stay out of it. The officer sees them, breaks from the beat, approaches and stops to assess.
3. Watch for the hand to the radio. A second available unit can leave its beat after a two-second delay. It may be stood down before reaching the scene.
4. When the dispute ends, follow the first officer back along the route. Move away and return, or use the campaign save and resume. There should still be one record for this incident and one body per officer.

The fixture fixes the start, timing and two walkers. It uses the ordinary perception, routing, dispatch and rendering paths. There is no automatic booking. In ordinary play, nearby adult walkers can fight without a call being made. Neither the UI nor the news feed exposes an unobserved incident or police knowledge.

## Ownership and persistence

- The campaign owns the roster, current calls, route nodes, original report, event cursor and a bounded decision log. An old campaign first entering the walkable simulation gets deterministic day and night rosters. Its earlier world events are considered history. No gameplay RNG is consumed during roster creation.
- G6 advances movement through the existing city graph and pedestrian collision solver using elapsed campaign time. District streaming only removes models. Downtown's initial presence of 90 supports four on-duty units, compared with two per other district. Each unit currently has a single officer. The detective is available as a reserve, with a dispatch cost penalty. A health value below 40 takes a unit out of service. A recovery time can be set by an injury system. Combat damage to officers belongs to 02E.
- The strip draws the ten uniformed officers the owner approved on 2026-12-28 (`OFFICER_LOOKS` and `POSTINGS` in `src/systems/PoliceState.ts`). Twenty-four units share ten looks from three heads: the ten named officers appear once each, and everybody else goes by their unit. An officer going on or off shift appears or disappears only out of view or past 45 m. Officers on the beat have street lines (`story/neighborLines.ts`) and don't stop to say them; one on a call doesn't answer. Officers do not enter civilian conversations, the campaign character directory or the unnamed walker pool. The inspector can read street snapshots and `__strip.session.state.police.log`. The log records changes in staffing, priority and route score in seconds including role and district penalties. It is not player intelligence.
- A report can describe unnamed participants. The true participants are separate from known suspects. A nearby witness cannot identify someone just from scrutiny or exposure. Incidents involving property retain their own records. The active dispute references transient walkers, who can leave the streamed crowd. They are not permanent named campaign characters.

- A jump in the campaign clock of more than 330 seconds (sleep, jail, hospital) is not walked through: open calls lapse and the last 20 seconds are played out. A six-day sentence took about a second on a desktop before this.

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

## Claude's review (2026-12-29)

Merged with main `47948a9`. The unit suite passes there, 1,068 of 1,068, so the timeouts and performance failures reported on the branch came from the machine it ran on. `patrol-audit.ts`: median simulation time per frame 0.07 to 0.08 ms without police and 0.11 to 0.12 ms with (desktop, no renderer). The captures above are from before the uniforms.

Open, for whoever owns it:

- **Gemini:** fights start between any two walkers who happen to be side by side, including two friends out walking together, and nobody else on the sidewalk reacts. Brief: [gemini-police-and-crowd.md](handoff/gemini-police-and-crowd.md).
- **Vesper:** 02C. An officer who answers a call about the player arrives, looks and leaves.
- Not checked on a real iPhone.

## CCJ-02C review follow-up · player calls

An unresolved report now carries the evidence for a player stop. The report must name the player as the actor. An officer must see both the action and the player, or an independent witness who knows the player must see both. The responding officer needs sight of the player at the scene. An anonymous caller, an encounter's participant list, proximity and personal scrutiny alone cannot trigger a stop.

- The player can answer, stay silent or run. Silence adds no evidence. A witness identification alone ends in release, including after a pursuit.
- An officer's direct observation permits a carried-inventory search. A minor incident with no illegal goods ends in a warning. Observed player violence, carried merchandise or stolen goods leads to detention. Violence by another participant on the same report does not count against the player.
- In pursuit the officer follows the last visible position using street locomotion. The player can surrender in sight. Five seconds out of sight or a minute in pursuit clears the call.
- Transport is a decision card. Continuing to booking invokes the existing `arrest()` once with the report source. Confiscation, custody and dawn release use the existing rules. Stops and pursuits are optional data on a saved report.

This change covers calls that still need a decision when the officer arrives. Existing immediate arrest, injury and combat resolutions keep their authority. Migrating the individual callers listed above and showing physical transport remain separate work. Gemini owns street-fight initiation and crowd reactions.

### Review in the city

1. Open `strip.html?sandbox&scenario=player-warning`. The sandbox places the player near Officer Carter and emits one incident. Wait for the officer, stay silent, comply with the search, then walk away.
2. Open `strip.html?sandbox&scenario=player-stop` for the assault report. Give your account, comply, go with the officer and continue to booking. Verify one custody card and serve the sentence.
3. Reload either sandbox, choose Run and use the stick to break sight, or surrender while visible. These scenarios use regular dispatch and leave campaign saves alone.

Run `npx vitest run src/tests/police.test.ts src/tests/policeContact.test.ts` and `npm run test:e2e -- tests/strip-police-contact.spec.ts --project=webkit-mobile` against a production build.

[Officer Carter questioning the player](handoff/ccj-02/player-stop.png) on build `5d94793`. Mobile WebKit emulation passed the portrait and landscape button checks and the single booking flow. Physical iPhone verification is outstanding.

### Claude's review of the player stops (2026-12-29)

Merged with main `4241f61` (Gemini's Stage 3, Vesper 03 and The wall). The unit suite passes, 1,105 of 1,105, with the seven employment, rivalry and robbery cases that timed out on the branch. Four of those (employment) take 12 to 13 seconds each here against a 15 second limit, so a slower machine times out on them.

- **Selling at the Lot.** In a simulated day and night of one sale every 12 seconds, nobody was stopped by day and six of about 35 night sales led to a stop. The opening's first lesson at the Lot is a daytime one.
- **Missions.** `src/tests/policeMissions.test.ts` arrests the player in the middle of each one. The half-loaded truck, Ms. Tonya's thief, Unc Ray's chair, cruise night and the wall are all still there and can be finished after release. The Chains keeps its own deadline: days served count against it, and it ends properly if they run out. A chain being carried back to Mega isn't lost.
- A stop waits while a conversation, a haircut, the switches or the wall is on screen, because the city's clock stands still then.
- **Running.** Officers chased at 4.9 m/s and the player runs at 4.2, so a run down an open street ended in under two seconds. They now chase at 4: a clean run gets away, and stopping or hitting a wall doesn't. Vesper can tune it.

## CCJ-02C · Arrest referrals and the trip to Central Precinct

### Review in a throwaway campaign

1. Open `strip.html?sandbox&scenario=robbery-stop`. This sends the same arrest referral as a witnessed failed job. Wait for the responding officer. Stay silent or answer, then choose **Go with the officer**. A referred arrest already has a cause. It does not depend on what the player says or what they are carrying.
2. The view moves to a cruiser on the nearest pickup road. Follow the ride to Central Precinct. **Continue to booking** becomes available only at the destination. Check that one sentence appears, serve it and return to the street.
3. Repeat and choose **Run**. Outrun the officer or break sight. An escaped call must not take goods or start a sentence. Surrender while visible to rejoin the arrest path. The chase speed remains 4 m/s.
4. Use `strip.html?sandbox&scenario=player-stop` to compare a directly observed assault. This flow still includes the search. `player-warning` still ends with a warning if the player has nothing illegal.

### What changed after #289

| Trigger | When the city has a patrol roster |
| --- | --- |
| StreetSessions patrol and StreetEconomy intervention | The original roll refers the player, worker or named partner. A sale gives both people the same report key. |
| Robbery and RobberyCareer | Report the failed job at its location. Preserve partner decisions and the original job event. |
| Danger | Refer the actor identified by the violence outcome. Treating a victim at the hospital leaves the actor's report open. |
| Reputation | A successful pressure roll can escalate an open, identified incident. Background heat without an incident supplies neither a suspect nor a location. |

Each referral carries the original cause, severity and source. Pending referrals and live trips survive saves. A referral over 180 campaign seconds old expires. The patrol needs to reach the scene and see the person. A partner outside its sight cannot be booked just because the player was caught. NPC custody starts at officer contact. The visible ride is for the player. Games without a patrol roster keep immediate resolution, including standalone simulations. Explicit developer custody checks still call `arrest()` directly.

The player and officer board in a camera cut. A single cruiser follows the city roads on the campaign clock, slows for turns, avoids the fence at the west end of Lil Bit Lane and stops outside `downtown.precinct`. The ride restores from the saved pickup and departure time. Older saves at the old transport card start the trip when play resumes. The driver completes the trip across shift changes. Booking calls `arrest()` once and preserves confiscation, release, and mission rules. No new jail interior, traffic simulation or save version is required.

Run `npm test -- src/tests/police*.test.ts` for patrols, stops, missions, shared referrals, stale calls, escape and route clearance. Against the production build, run `npm run test:e2e -- tests/strip-police-contact.spec.ts --project=webkit-mobile` to exercise both booking paths.

[Robbery referral](handoff/ccj-02/robbery-stop.png) · [Ride to Central Precinct](handoff/ccj-02/transport.png)

Captured on build `cf6b27f` with mobile WebKit in an emulated iPhone 13 viewport. The software renderer's FPS counter does not measure handset performance.

### Claude's review of the referrals and the ride (2026-12-30)

Merged with main `4acb780`. All 1,126 unit tests pass, and the opening, moving, stock, cuts, cruise, wall, combat, neighbor, patrol and custody browser specs pass in emulated iPhone 13 Chromium.

- **Route.** From all 3,143 points of the walking map, the car reaches the precinct without crossing a wall. The ride takes 34 seconds at the median, 48 at the 90th percentile and 60 at worst. **Skip ride** goes straight to the door, with the same officer, car and booking (`trip.skipped` in the save).
- **Fewer arrests of other people.** A referred NPC is only arrested if an officer reaches them within sight, and a referral expires after 180 seconds. Partners and workers who are off the street now get away where they used to be arrested at once. This follows from the design, and the rate has not been measured.

### Mission and release checks after the patrol review

Run `npm test -- src/tests/police*.test.ts src/tests/cruiseNight.test.ts src/tests/memorialWall.test.ts`. The mission suite now exercises both the existing custody command and a new incident within sight of a real unit. The latter needs dispatch, an officer on scene, the player’s response, boarding, a save and reload in motion, arrival and a single successful booking. The tests try to book early and twice. Both attempts must fail.

| Interruption | What to verify after release |
| --- | --- |
| Uncle Jaybo’s move | Five loaded items stay loaded. Finish the remaining seven and collect pay. |
| Ms. Tonya’s stock | Return after taking the job, then again after finding the thief. Recover the stock. |
| Unc Ray’s chair | The first haircut counts. Finish the remaining heads when the chair opens. |
| Cruise Night | Keep the completed rounds. Return to Reggie during cruise hours, finish the set and collect pay once. |
| The memorial | Keep the restoration percentage. Finish the work and answer Zaire. |
| The Chains | With time left, pay Joker and hand the chain back to Mega. A chain already in hand survives custody. Time served still counts toward the authored Day 7 ending. |

The Station Incident still happens on its seeded day and closes new Cruise Night offers. For an accepted job, the custody dates show whether the player was serving a sentence at that cutoff, including release that morning. If dawn happens in the cruiser, booking has no record yet. An optional `neighbors.cruise.inTransitAtIncident` flag preserves that case across saves. An unrelated later arrest cannot revive a canceled job. Either completing the delayed cruise or reaching the normal cancellation frees the wall job.

The mobile test checks that the player and driver travel with the cruiser on the city clock. It follows one ride all the way and skips the rest of the other ride. Both cases serve the sentence and return to the street outside the precinct. The camera looks ahead from the passenger seat while the cruiser model loads. On a weak connection the game retries the model after five seconds. The trip can still finish. Pickup is a cut to a road and can be farther away at the map edges. No walking or door-opening animation is implied.

### Claude's review of the mission and release checks (2026-12-30)

Reviewed #297 on `2cc28ff` and joined it with the city poses (#299). No code changes were needed. From all 3,143 points of the walking map the car reaches the precinct without crossing a wall (33 seconds at the median, 60 at worst). With the cruiser model blocked, the passenger view, the skip and the booking still work.

## CCJ-02D · Investigations

### Play the same assault twice

Use the investigations build. Each sandbox starts after a street assault on Lil Bit Lane. The player has already left the scene. Stay on the starting sidewalk while patrol makes the loop. The sandbox runs at 3× speed. Moving away can keep you out of sight.

- `strip.html?sandbox&scenario=case-seen&crowd=0` includes one independent witness. After the first response clears, a detective walks to the scene and checks the statement. A unit that sees you later can question you. Try staying silent. One description is only enough for questions, so you can walk away.
- `strip.html?sandbox&scenario=case-unseen&crowd=0` runs the same fight with just the people involved. No report, detective or later contact should follow.
- To play the action yourself use `strip.html?sandbox&block&gun=law-19`. Try an assault or fire a round in sight of others, then leave before the patrol arrives. Return to the block later. Two people squaring up for a fair fight can produce only a disturbance. The scenario links use a repeatable snapshot at the instant of the incident. Free roam uses the live crowd. No campaign gun or save changes are required.

### Contract

A report owns at most one investigation. Violence needs a witness or officer with line of sight. An event can list participants who were never identified. `streetEncounter` records a transient opponent separately from campaign characters. Only the initiating action supplies a potential suspect. A return shot naming just a victim cannot implicate that victim. Private events and ordinary disturbances do not start cases.

The city supplies positions, facing and relationships to `observeEvents`. An integration for a new incident should supply a stable source across the exchange, the initiator as the first actor only when known to the event producer, the victim as subject, and all other participants. An action without an initiator can use an empty actors list. Keep eyewitnesses in the observed crowd, outside the participant list. An observer's optional known list takes precedence over the campaign relationship. Future situations can use the same observation path. The existing ambient mutual scuffle has no aggressor and keeps its response-only behavior.

The initial patrol, later canvass and stop share a source. After an unresolved response a free on-duty local detective can take the case after 12 campaign seconds. Higher priority calls dispatch first. The detective travels on the existing network and spends six seconds on scene. Nearby players with an unobstructed view can hear the appeal. When the detective is hurt or goes off shift, the next eligible unit can resume. No leads or a full gameplay day without resolution leave a cold case.

A close description records visible clothing. Changing the visible outfit breaks that match. A named identification can stand without clothing. A fresh sighting within six metres is necessary for a stop. Direct officer observation or recognition corroborated by another independent statement can support a charge. Repeated shots from the same exchange never multiply one person's account. A single description permits questions and release. Patrol can lose a runner and must see them again. The existing ride, booking, sentence and release handle the result. Named NPC suspects need a supported charge and a physical sighting too. No transient walker is promoted to a campaign character.

All evidence, assignment and deadlines are private and saved under the existing police record. Older reports have no case. The first version has no evidence inventory, interview-room mechanics, forensic lab or automatic location tracking. The precinct PR is independent.

Stage 5 also feeds completed fights and shoves directly through the crowd's resolution callback. Only newly resolved incidents enter the queue. Reloading the history never triggers a second case. The witness must have seen the physical outcome with a clear line of sight. Only a clear view of both the instigator and the outcome supplies a description. An unnamed person can be recognized by appearance after repopulation. A fresh nearby sighting permits a warning, never a campaign arrest. People present behind walls, participants and the player cannot give automatic statements about these incidents.

### Claude's review of the investigations (2027-01-01)

Reviewed #324 on `6f57041`, which already had main through #327. Nothing from the precinct work (#313) is in it.

- **Fixed: a save that would not load.** An officer can see a shooting without seeing who fired, most often when somebody shoots at the player. That officer's statement is an `account`, and the save check only allowed `observed` from officers, so the whole save was rejected. Officers may now give either.
- **Every hood.** On a reloaded save with the live crowd, 50 fights with a stranger (10 in each hood) gave 28 reports, all worked by that hood's detective in 36 to 160 seconds. 21 produced a lead, and all 21 led to a stop once the player stood near a patrol. 22 fights were never seen and nothing followed.
- **In the browser.** A campaign saved, reloaded and resumed in emulated iPhone 13 Chromium took a fight from report to an officer's questions in the Southside, the Nawf and Rio Gabriel.
- **Limits.** A case lasts one game day (12 minutes of play), and an officer has to come within six metres with a clear view. A player who leaves the area or changes clothes will often hear nothing more about it. That is the design, and the numbers are easy to tune.

## Officers who see a handoff

Astra's #350, for issue #343. An on-duty officer who faces a completed sale with a clear line of sight (16 m by day, 10 m by night) remembers it. A steady officer moves after one close sale, a cautious one after two, and a distant view needs one more. They pause on the radio for 2.5 seconds, walk up, question and search. Walking more than 4 m from the sale before they reach you ends it.

Claude's review found that this could hardly happen outside the staged links: on the old beats nobody came within 31 m of the Lot. Added:

- **Corners on the beat.** `PatrolNetwork` adds a sidewalk post beside every live street spot to that district's beats, and officers stand there for 22 seconds (`POST`) looking it over. Saves from before get it on restore. RE-1 keeps to Lil Bit Lane. Over three simulated game days each corner had an officer in view 16 to 22% of the time, a visit every two to five minutes.
- **Cues** (`policePanel.ts`), only while working a corner: somebody calls out an officer coming into view, and the officer is heard on the radio and when walking up. Placeholder lines.
- A new session no longer inherits an officer's decision to approach from the last one.

Staged links: `strip.html?sandbox&trap&witness=watch` and `&witness=direct`.

**Running with it on you** (Claude, 2027-01-02). In a chase that only a search can settle, "Toss it" gets rid of everything a search would find, for good. From 6 m (`TOSS_SEEN`) or out of sight the officer can't prove it and has to let you go; any closer and they saw it, which is as good as finding it. It isn't offered on a charge or a witnessed assault. Officers also used to stop dead when a chase left the sidewalks and the player was tight to a fence; they now follow along whatever is between.
