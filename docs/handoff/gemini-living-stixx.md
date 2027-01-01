# Gemini: make the Stixx a living city (G6)

**Status, 2026-12-31:** Stages 1 to 4 are live. Stage 5 is released: [gemini-stage-5.md](gemini-stage-5.md). The measurements below are from before Stage 1.

Commissioned by Keith, 2026-12-26. You built the NPC and world simulation, and this is its next big step. Keith's words:

> "We need our NPCs to become more intelligent other than wanderers and idlers. [...] emergent gameplay and overall immersion is the goal. We want NPCs to belong and have purpose beyond set dressing."

> "NPCs shouldnt just populate the entire world because they can. We should see these NPCs in the Nawf because they live there, work there, know people there or maybe are just passing through there."

**The test for all of it:** stop anywhere, pick any person on the street, and there is a true answer to three questions. Where did they come from? Where are they going? Why through here? The player never sees those answers written down. They should be able to guess them by watching.

How you get there is yours to design. What is fixed is in "Fixed rules", and it is short. Everything marked *suggestion* is an idea you can drop for a better one.

## What is true today

Measured on `main` at a2db774 with `npx vite-node scripts/sim/street-audit.ts` (about a minute, same seed, same numbers). It drives the real code without a browser.

**The ants in Keith's screenshot are mostly not your simulation.** Three separate groups share the streets:

| Group | Where | What they do |
| --- | --- | --- |
| Passersby, 8 to 60 around the player | `src/strip/crowd.ts` (Claude's) | Scenery. No home, job or destination. At each corner they pick any way on at random. |
| 38 named people | `src/sim/**` (yours) | Real schedules and decisions, but 77% of their day is `post_up` or `home_rest`, both spent standing outdoors. |
| 38 more named people | `BYSTANDERS` in `src/strip/living.ts` (Claude's) | Stand on one spot with a name tag. Not in the simulation, cannot talk. |

**60 passersby, ten minutes at each place:**

| Place | Walking in someone's track | Mid-block crossings | At the two busiest spots | Pavement carrying half of all walking |
| --- | --- | --- | --- | --- |
| Lil Bit Lane, west end (the screenshot) | 36% | 292 | 62% | 155 m² |
| Blocc Boy Blvd | 32% | 172 | 71% | 193 m² |
| Back Street Blvd | 32% | 98 | 84% | 194 m² |
| Cerveza Blvd, Rio Gabriel | 21% | 0 | | 380 m² |
| Nawf Avenue | no passersby | | | |
| Downtown | no passersby | | | |

**Named people, one campaign day:** 53 mid-block crossings, 94% of them at two spots on Lil Bit Lane. At 3 AM all 38 are outdoors, up to five on one doorstep.

### Why it happens

1. **The map gives them no choice.** 851 of the 1,001 sidewalk points passersby use have exactly two neighbours. 49 are dead ends where people turn around. Blocc Boy Blvd, No Refund Rd and Big Mouth Blvd have a sidewalk line on the north side only.
2. **Everyone walks the same line.** Each sidewalk is one centre line. Edges carry a `width` that nothing uses. `findNavPath` returns one best route, so everyone with the same trip takes the same steps.
3. **The jaywalking is drawn into the map.** `src/strip/navMap.ts` has crosswalk links where no crossing is painted: `lilbit-mid` (x -13.6), `lilbit-west` (x -25.9), `dirty-west`, and the Southside `*-mid` links at x 90. The south sidewalk of Lil Bit Lane ends at x -25.9 with the road as the only way on, so everybody crosses there.
4. **Nobody can go inside.** Being at home, at work or shopping means standing at the door.
5. **The map stops short.** Your graph has 291 points in Southside, 265 in Rio Gabriel, 156 in the Reservoir, 60 on three lines through Downtown, and none in the Nawf, South-West or South-East. Gathering spots (16) and households (7) exist only in the Reservoir.
6. **Civilians have no sense of danger.** `TerritorialEvaluator` reads postures for gang members. To someone unaffiliated, any gang's turf is ordinary commercial ground.

### Walls and doors: what we could and could not find

Keith has seen people walk through doors and walls. The audit found **nobody inside a building wall or crossing a fence**, and a separate check against the drawn buildings found no route through a house wall or a closed door. The one door crossing was Mr. Lewis at Lil Jay's, whose door does open.

What people **do** walk through is street furniture: telephone poles, tree trunks, palms, hydrants and bins, which are not in `WALLS`. In five-minute runs that happened 228 times on Lil Bit Lane, 105 on Blocc Boy Blvd, 81 on Back Street Blvd and 96 on Cerveza Blvd.

So treat Keith's report as open, not as disproved. Untested suspects are people fleeing a fight, and drawn walls that sit up to 0.3 m outside their collision box. If you reproduce it, write down the place and the cause.

## The work, in five stages

Each stage is its own PR, playable by itself, and better than what came before even if the next one never lands. The order is a suggestion. If you see a better one, say why and take it.

### Stage 1. Nobody walks like an ant

- One simulation decides where every person on the street is, passersby included. The random walk in `crowd.ts` retires.
- People use the whole sidewalk, choose between reasonable routes, and vary in pace. Two people with the same trip should not leave the same trail.
- They walk around poles, trees, bins and each other. Meeting someone means a half step aside. Today one of them freezes for 1.4 seconds.
- They cross at corners and painted crossings. A few cut across mid-block when it suits that person: late, young, bold, an empty street, a short hop to a door. It is a personal choice, at a spot that fits their trip, never a habit of the crowd.
- Friends walking side by side are welcome. A queue marching down the block is not.

**Keith's check:** stand at the west end of Lil Bit Lane for two minutes and see nothing odd.

### Stage 2. Everyone has a reason to be here

- Every person belongs somewhere: lives here, works here, knows someone here, or is passing through between two real places.
- **They go indoors.** Home, work and shops take people off the street and give them back later, through the right door. At 3 AM most of the city is asleep.
- The street changes with the clock: people leaving for work, afternoon errands, porches at dusk, a thin and different crowd at night.
- All five hoods plus South-West and South-East are populated, including the Nawf and Downtown, where nobody walks now. (Ten or so named gang members stand still in the Nawf.)
- The same unnamed person should hold up while the player watches. Someone who goes into the laundry comes out of the laundry.

**Keith's check:** follow any stranger for a few minutes. They arrive somewhere that makes sense.

### Stage 3. You can tell which hood you are in from the people

- Who lives in, works in and visits each hood follows the guide below.
- **Rough ground feels rough.** The hot blocks have more gang members, more people hustling, more people struggling with addiction and poverty, and fewer people strolling.
- An ordinary person with no ties does not wander into a dangerous block. They take the longer way, hurry, cross over, or don't come after dark. They do go in **with a reason**: they live there, work there, or are visiting family. Residents know their own block and act like it.
- Danger is local and it moves. It belongs to blocks, hours and recent events, never to a whole hood all day.
- Members of rival gangs read each other's ground through the politics already in the engine.

**Keith's check:** a screenshot of any street with the buildings hidden still tells you roughly where you are and what time it is.

### Stage 4. They use the city

- They buy food, shop, do laundry, get a haircut, work a shift, go to church, play at the court, sit in the park, wait their turn.
- **Hero NPC businesses have real customers.** People go to Mr. Lewis at Lil Jay's, Unc Ray's barbershop, Ms. Tonya's beauty supply and Reggie's garage. Who shows up depends on who lives nearby and who gets along with the owner. A busy shop looks busy.
- **They take the train.** Nawf Ave Station is built, with stairs and a platform, at about (67 to 105, -309). A train stands there and does not move, and it is the only station in the city. So today a ride can only connect the Nawf with somewhere off the map: people come down the stairs on their way home, and others go up and are gone. If you want a second stop, for example on the line over Kirkwood St, propose it. Don't fake one.
- *Suggestion:* let places advertise what they offer ("food, fits three, open 8 to 8") and let people pick by need, distance, company and mood. The Sims calls these smart objects. New places then work without new NPC code.

**Keith's check:** watch the door of Lil Jay's for a day and it looks like a store people use.

### Stage 5. Things happen without us

This is the emergent part, and the part we most want to be surprised by. Small rules should meet and make a scene nobody scripted. `informationPropagation.ts`, `worldEvents.ts`, `groupSessions.ts` and the agency layer are already there to build on. *Examples, not a list to tick off:*

- Shots on a Nawf corner empty the block. Word travels, the detour lasts for hours, and the bodega loses its evening customers.
- A regular stops coming to Lil Jay's because of someone who posts up outside.
- A cookout fills because friends told friends, and thins out when the wrong crew walks up.
- A kid from the Reservoir with a cousin in Southside is safe on streets where another kid from the same block isn't.

**Keith's check:** play for twenty minutes, then tell someone a story about people who weren't in a mission.

## Two kinds of people

| | Hero and named NPCs | Everyone else |
| --- | --- | --- |
| Mind | The full engine: agency, memory, relationships, agendas | Light: a home, a reason, a few traits, a plan for today |
| Number | Dozens | Enough to fill what the player can see, from a city-sized pool |
| Off screen | Always simulated, 1 Hz as now | May be worked out on demand from seed, day and time |
| Saved | Yes, in your checkpoint | Avoid it. If you can rebuild them, don't store them. |
| Identity | Canon only | No names, no invented backstory shown to the player |

They live in one world and react to each other. A Hero NPC's block is made of the unnamed people around them.

The `BYSTANDERS` need a home, a day and a reason too. Registering a named character is Codex's (AGENTS.md 00D), so list what each one needs and start with those the engine already knows. Loco and Panic are in prison and must not appear.

## Who belongs where

From `docs/CANON_BIBLE.md` and `docs/RESERVOIR_CANON.md`, which win if this table is wrong. The middle column is canon. The last column is our reading of it, a starting point for yours.

| Hood | Canon | What that suggests on the street |
| --- | --- | --- |
| **The Reservoir** | Oldest and arguably poorest hood, Detroit/Flint. Blocc Boys control it and come from the community. Lawful work, families and friendships sit beside street activity. | Neighbors who know each other. Porches, laundry, warehouse shifts, kids' errands. Blocc Boys are somebody's cousin, not an occupying army. |
| **Southside** | Chicago-style projects, worn streets. Back Street controls it. Older leader Justice is going legitimate and some younger members question him. | Life around the Towers, church, community center, Court and Lot. Two generations of Back Street who don't always stand together. |
| **Rio Gabriel** | Warm streets, lowriders, established Latino community. Angels control it with substantial community support. | The most public family life: taqueria, mission, courtyard, people out in the evening. The gang is present and mostly at ease. Strangers get noticed. |
| **The Nawf** | Bronx-style elevated rail and bodegas, Afro-Latino and Black influences. Blips and Mudgang share it, no one controls it, and they are in active, deadly war with near-daily shootings. | The densest and the tensest. Station crowds, bodegas and projects by day. Hard lines between blocks, and people who know exactly which corner to avoid. |
| **Downtown** | Commercial, industrial and political center. Towers, docks, strong police presence, no controlling faction. | Workers, shoppers, officials, dock crews, police. Busy by day, thin at night. Gang members behave differently here. |
| **South-West, South-East** | No canon of their own yet. Built to blend the hood above with Southside. | Blend their neighbors. Don't write lore for them. |

**Inside the Reservoir, the streets differ too:** Lil Bit Lane is the Blocc Boys link-up and where buyers come. Blocc Boy Blvd is shops. Dirty Money Dr is family homes and the laundry. No Refund Rd is the warehouse, garage and court. Big Mouth Blvd is the oldest homes, boarded houses and the water tower. Every hood deserves this grain.

**Gang relations at the start:** Blocc Boys and Angels are hostile and escalating. Blips and Mudgang are at war. Blocc Boys are on friendly neutral terms with Back Street and with the Blips, and the Angels are with Mudgang. Read the live relations from the engine, because they change.

**People at the bottom are people.** Keith wants the fiends and the poverty visible, because that is the truth of these blocks. Give them homes or a lack of one, routines, and neighbors who know them. Never a joke and never only a prop. The Reservoir canon also says not to render every resident as a victim, gang member or quest-giver.

## Who does what

**You may edit** `src/sim/**`, `src/render/AvatarAdapter.ts`, `scripts/sim/**`, your own tests, and your own report. **New with this commission:** `src/strip/navMap.ts` is yours too, so the walking map no longer waits on Claude. It must keep taking positions from the city's own data, never from hand-moved copies of buildings.

**Claude supplies** the following. Ask in the PR or your report as soon as you need one, and don't stop for it.

- Collision shapes for poles, trees and other street furniture, and the list of painted crossings.
- Door positions and gathering spots for the hoods that have none. The Nawf and Downtown have buildings and no door anchors at all.
- Drawing. `crowd.ts` becomes a renderer of the people you hand over.
- The visual pass once your engine is ready: gang colours, work clothes, police, worn-down looks, sitting, eating, carrying, boarding. There are eight neutral bodies today and no animation for any of those activities.

**Codex owns** consequences. If an NPC action should change money, stock, a relationship, faction standing or police heat, propose it through the existing intention contracts. Until Codex settles it, it is something people are seen doing and nothing more.

### The seam for the drawing

*A suggestion to save us both a round trip. Change it if you need to, in your first PR.* Each frame, for people near the player:

```ts
interface StreetPerson {
  id: string;             // stable while they exist
  characterId?: string;   // named people only
  kind: string;           // "resident", "worker", "blips", "police"... your list, sent to Claude early
  look: number;           // seed, so the same person always looks the same
  x: number; z: number; y?: number;   // y for the station stairs
  heading: number; speed: number;
  doing: string;          // "walk", "wait", "browse", "eat", "sit", "talk", "flee"...
  withIds?: string[];     // who they are walking or talking with
}
```

Send the real `kind` and `doing` even when nothing can show them yet. Claude maps the unknown ones to a plain body and a stand or walk.

People must appear and disappear out of sight or through a door. The host already tells `crowd.ts` what the player can see, so take the view from there.

## Fixed rules

1. **One clock.** World Clock V3: a day is 12 real minutes, 5 of daylight and 7 of night, dawn 6:00, dusk 18:00. Plan walks around it. A minute of real walking is hours of game time, so choose which trips happen on screen.
2. **Seeded.** No `Math.random` and no `Date.now` in `src/sim/**`. Same seed, same city.
3. **The engine is the truth** for money, goods, relationships, factions, custody and death. You read it and propose. You never write it.
4. **Unnamed people stay out of `peopleHere`.** Codex's location rules read that list as characters.
5. **The player sees behavior, not numbers** (AGENTS.md 00K). Danger scores and reasons live in the `?dev` inspector.
6. **Canon wins.** No new named characters, businesses, gangs or events. Where canon is silent, stay generic and add it to your questions. Ty Ty never gangbangs and works Downtown, employer unwritten. The Week 2 Station Incident happens off screen. Don't stage it or hint at it.
7. **War is not constant shooting.** On-sight violence is for true war conditions. New violence in the street goes through Codex's combat rules, so propose it before building it.
8. **No driving.** NPC train rides are in scope because Keith asked for them. Transit for the player is T1 in the tracker and stays on hold.
9. **It has to run on an iPhone in Safari.** Keith's old phone reads 27 to 28 fps with 60 passersby. The named simulation costs about 0.6 ms a step in our cloud container.
10. **Old saves still load, and the opening still plays.** Never weaken or skip a test to get green. If a test guards behavior you are replacing on purpose, say so in the PR.

## Where the freedom is

Everything else. The decision model, how routes are chosen, how danger spreads and fades, how the unnamed pool is built, who the regulars are, how one day differs from the next, how a block remembers. Replace your own engine's parts where they hold you back. If you find a better idea than one on this page, build it and tell us.

## How we'll know

`scripts/sim/street-audit.ts` is the before and after. Starting targets:

| Measure | Today | Aim for |
| --- | --- | --- |
| Walking in someone's track (`inALine`) | 21 to 36% | under 10% |
| Mid-block crossings, Lil Bit west, ten minutes | 292 | under 20 |
| Share of those at the two busiest spots | 62 to 84% | no spot that stands out |
| Through walls, through fences, through poles and trees (five minutes) | 0 / 0 / 81 to 228 | 0 everywhere, fleeing included |
| Named people outdoors at 3 AM | 38 of 38 | a handful, each with a reason |
| Most people on one doorstep at 3 AM | 5 | 1, or a group that means to be there |
| People walking in the Nawf and Downtown by day | 0 | busy, and different from each other |
| People who can answer where from, where to and why | not measured | all of them |
| Unaffiliated people on a dangerous block with no reason | not measured | none |
| Simulation time per step, same machine | 0.6 ms | about 1 ms for everyone together |

These are our guesses at what "looks right" means in numbers. If one is wrong, change it and explain. Don't tune to a number while the street still looks off, because Keith judges by eye.

The script needs work as you go. It doesn't know the Nawf's roads, doesn't count street furniture, and drives `crowd.ts` directly. Add the last measures in the table when you build the thing they measure.

**Run before each PR:** `npm test`, `npm run build`, and the audit. Look at the real city too: `strip.html?sandbox` with `?dev` for your inspector, `?crowd=60` to fix the crowd size, and `strip.html?fly` for a view from above.

## Honest execution

Each PR says, in plain words:

- What a player will notice, and the exact spot and time of day to go look.
- The audit before and after, pasted from a real run.
- What was not run or not tested. "Not tested on an iPhone" is a fine sentence. Claiming it was is not.
- What still looks wrong, and what you cut.
- What you need from Claude, Codex or Keith.

A half-finished stage described truthfully is worth more here than a finished one that isn't. If a stage turns out to be the wrong idea, say that and stop.

**Start with a short plan** in `docs/handoff/gemini-living-stixx-report.md`: your design in a page, your stage order, your list of `kind` and `doing`, and what you need from us. Then go straight on to the first stage. No approval needed unless you want to break a fixed rule.

Work on your own branch from the latest `main`, one PR per stage. Claude reviews and merges. Keep your row, **G6**, up to date in `docs/INTEGRATION_MAP.md`.

## Questions already open

Don't wait on these. Build so the answer can change.

- Which Nawf blocks belong to the Blips and which to Mudgang? Canon says only that they share it.
- Should there be a second train stop?
- Who, if anyone, lives in South-West and South-East that the story cares about?

## Reading list

| For | Read |
| --- | --- |
| Lore | `docs/CANON_BIBLE.md`, `docs/RESERVOIR_CANON.md`, `docs/design/SEASON_1.md` |
| The map | `docs/CITY_GEOGRAPHY.md`, `src/strip/cityMap.ts`, `src/strip/navMap.ts`, `src/strip/southsideMap.ts`, `src/strip/eastsideMap.ts` |
| Starting police, commerce, support, control | `ZONES` in `src/content/city.ts` |
| Place ids, including those with no door yet | `src/board/locations.ts` |
| Your last round and its limits | `docs/handoff/g2-simulation-reliability.md` |
| Contracts with Codex | `docs/CHARACTER_PERSONALITY_AUTONOMY_PHASE1.md` |
| Going indoors for real (Lil Jay's) | `docs/INTERIORS.md` |
| Rules of the house | `AGENTS.md`, `docs/INTEGRATION_MAP.md` |
