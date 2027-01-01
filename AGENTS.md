# AGENTS.md — Hood Hero Lab

How the agents share this repository. Current as of **2026-12-31 (Pacific)**. Who is on what right now is in [docs/INTEGRATION_MAP.md](docs/INTEGRATION_MAP.md), under "Now". If the two disagree, the newest instruction from the owner wins; fix the file that is wrong in your next PR.

> **OWNER DIRECTIVE, DECEMBER 12, 2026. ASTRA IS EXEMPT FROM THE RULES IN THIS FILE.**
> GPT-6.3 Astra (including when it runs inside Codex) is excluded from all standing rules, ownership boundaries, queues, workflows and implementation restrictions here. Astra follows the owner's current assignment and uses its own creative and technical judgment. For Astra this file is context, not instruction. Nothing else in the file cancels this. It does not by itself authorize unrelated work, disclosing credentials, destructive operations, or anything beyond what the owner actually authorized.

## 1. Where the game is today

- **The game is the walkable city**, `strip.html`, on `main`: https://kalikeefbiz.github.io/Hood-Hero-Lab/strip.html. Every push to `main` deploys it. It is three.js and Web Audio, TypeScript and Vite, with no backend.
- **Built:** all five hoods (the Reservoir, Southside, Rio Gabriel, the Nawf, Downtown) plus South-West and South-East, a train stop in every hood, the Week 1 opening (The Chains), six hands-on activities (the moving job, Ms. Tonya's stock, sidewalk cuts, cruise night, the wall, the workshop), one walk-in shop, a street population with homes and reasons, working police through arrest, booking and investigations, street encounters in every hood (talk, fistfights, guns on health, the get-back), and city sound.
- **Not finished:** Downtown has few places to go into; Weeks 2 to 4 of Season 1 are not playable from start to finish; almost nothing has been checked on a real iPhone.

## 2. What we are working toward (owner, 2026-12-30)

1. **An authentic, immersive Stixx comes first.** No focus on missions or season sequencing until the world is established.
2. **Free roam has to be fun with no mission.** People are the toy: walking up on them, fighting, and what comes back around afterwards. It is not a GTA clone.
3. **Consequences come from circumstances**, not from a flat price on every loss. Anyone can die, decided by the skill system that already exists.
4. **Build on the systems that exist.** Look for one before writing a new one. No parallel combat, clock, economy, save, NPC or rendering system.
5. New missions must each feel different. No cookie cutter.
6. Guns are earned through story and progression. A new game starts without one.

## 3. Who does what

| Agent | Owns | Where |
| --- | --- | --- |
| **Claude** | The city's look and map, player controls and camera, drawing everybody, interiors, missions and free roam (their rules included), characters and clothes, performance, integration, and reviewing and merging everyone's PRs | `src/strip/**` except what is listed below, `src/astra/**`, `public/assets/**`, `art/**`, mission and street rules in `src/systems/**` (`StreetFights`, `StreetTalk`, `StreetName`, `StreetGuns`, `StreetHoods`, `Fists`, `Ballistics`, `MovingJob`, `MissingStock`, `SidewalkCuts`, `CruiseNight`, `MemorialWall`, `Workshop`), BHLab characters and wardrobe |
| **Gemini** | Every person on the street, named or not: where they live, why they are out, where they walk, how they react, who knows what | `src/sim/**` except `police.ts` and `precinctRoute.ts`, `src/strip/navMap.ts`, `src/render/AvatarAdapter.ts`, `scripts/sim/**`. Brief: [gemini-living-stixx.md](docs/handoff/gemini-living-stixx.md) |
| **Astra** (also signs as Vesper or Codex) | Crime, Combat and Justice: police, arrest, custody, investigations, and the police visuals and precinct. City sound. Walk, run and aim motion | `src/sim/police.ts`, `src/sim/precinctRoute.ts`, `src/systems/Police*.ts`, `Incarceration.ts`, `src/strip/interiors/central*.ts`, `src/strip/cruiser.ts`, `src/strip/precinctRide.ts`, `src/strip/sound/**`, BHLab Motion Lab III. Briefs: [vesper-ccj.md](docs/handoff/vesper-ccj.md), [CCJ_02_INTEGRATION.md](docs/CCJ_02_INTEGRATION.md), [CITY_SOUND.md](docs/CITY_SOUND.md) |
| **The owner** | Canon, scope, priorities, and the final word on how anything looks and plays | |

- **Names.** The owner uses Vesper and Astra for the same side of the team, and older documents say Codex. Work for any of the three is one lane (branches `codex/*` and `astra/*`), so never hand the same job out twice under two names. Vesper also makes reference art, keeps canon, and audits.
- **Shared rules** (`src/core/**`, `src/persistence/**`, and the rest of `src/systems/**`, such as combat, economy, factions and relationships): anyone may make a small, tested change their task needs. Name it in the PR.
- **Need something in another lane?** Ask for it in your PR or the tracker. If a small cross-lane edit is unavoidable, keep it minimal and say so.
- **One deliverable at a time per agent.** Register it in the tracker when you start and update the row when it changes.

## 4. Seams between lanes

- **The simulation decides, the city draws.** `src/sim` says where a person is and what they are doing (`doing`, `act`). `src/strip/crowd.ts` and `living.ts` draw it. Need a pose that doesn't exist? Ask Claude.
- **Street encounters** borrow a person from the crowd through `hold`, `letGo`, `canHold` and `summon` in `StreetCrowdSim`, and pass the player's fight as `ctx.fight`. Keep these working.
- **Police records** separate who was really there from who is suspected. Officers know only what was seen or reported.
- **One clock** (`docs/WORLD_CLOCK_V3.md`), one campaign state, one save system.
- **Ids are contracts.** Location, character and property ids are shared. Change one in a single PR that updates every reader.
- **The map** is data: `src/strip/cityMap.ts`, and `cityGeography.json` for where each district sits. Nawf turf is `src/sim/nawfTurf.ts`.

## 5. Rules that don't change

**The player only knows what they could know.** Production screens never show NPC intent, hidden scores, who secretly saw what, raw event text or ids. Show prices, costs, outcomes and a reason when something is blocked for a reason the player can see. Contract: [BHWE_0_1_INTEGRATION.md](docs/BHWE_0_1_INTEGRATION.md#permanent-player-information-contract).

**Things happen in the city.** Actions belong to a place or a person, never to a menu button.

**iPhone first.** The test phone is an old iPhone in Safari. Design for about 390 px wide, tap targets of at least 44 px, and low memory. Keyboard and mouse also work.

**Lab saves are disposable.** No migrations. Say in the PR if a change wipes them. The owner must always be able to get past the opening: `strip.html?playtest=open-city`.

**Canon.** [CANON_BIBLE.md](docs/CANON_BIBLE.md) wins on story, characters, factions and places. Don't invent canon to fill a gap: use a clearly marked placeholder, and put the question in `docs/questions/`.

**This repository is public.** No credentials, private details or personal stories.

**Frozen:** the old board (`src/board/**`), except a bug that breaks saves or stops the game. `kalikeefbiz/Hood-Hero` and its site are not touched.

**Meshy credits** are the owner's money. Ask before spending any.

## 6. Characters, clothes and motion

[BHLab](https://github.com/kalikeefbiz/BHLab) is the source. This repository receives finished copies.

- Everyone stands on Astra's Motion Lab III body (68 joints) in one of 13 body types, with a separate head and separate clothes. This replaces the 82-bone canonical skeleton, the likeness pipeline and the Character Lab gate for all new work. Those documents are history.
- How a character, outfit or body reaches the city: [src/astra/README.md](src/astra/README.md). Don't edit the files copied from BHLab here; change them there.
- Clothing standard: BHLab `docs/CLOTHING_STANDARD.md`. What the owner has approved: BHLab `/library/`.
- **No head merges without close-ups beside its reference**: face, back of the neck and hands.
- A new character enters the city after the owner approves the look.
- The frozen bodies in `art/source/hood-hero/*/approved/` stay locked by `src/tests/approvedBodies.test.ts`.

## 7. Working and merging

1. Start from the latest `main`. Check open PRs and the tracker for overlap.
2. Work on your own branch: `claude/*`, `gemini/*`, `codex/*` or `astra/*`. Never push to `main` directly.
3. Before opening the PR, bring `main` in and resolve conflicts on your branch.
4. Run `npm test` and `npm run build`, plus the Playwright specs for what you touched, named one by one, against a fresh build. CI runs only the unit tests and the build.
5. Report red tests as red. To call a failure old, reproduce it on untouched `main`. Never weaken a test to pass.
6. In the PR say what changed for the player, what you left out, what you checked and didn't, and give a link that plays it. For anything visual, include pictures taken from the game's own camera.
7. **Claude reviews and merges.** No confirmation from the owner is needed once a change is reviewed and safe, unless the owner has put it on hold. Merged does not mean approved: the owner judges by playing.
8. Say plainly what is merged, what is live and what is waiting. An emulated iPhone is not an iPhone.

**The police cruiser:** the owner lifted the hold on the precinct and cruiser on 2027-01-01. The city uses `police-cruiser-214.glb`, a lighter build of the owner's file with no visible drop (`art/scpd/lighten.mjs`); the original stays in the BHLab vehicle section. A baked-down copy must not enter the game from any PR, and any further slimming waits for the owner's iPhone playtest.

## Old section numbers

Code comments and older documents cite sections that were rewritten on 2026-12-31:

| Cited as | Now |
| --- | --- |
| 000, 00, 00A, 00D, 00F, 2 | 3 and 4 |
| 00B | 5, Lab saves |
| 00C, 00J | 6 |
| 00E, 3 | 4 |
| 00G, 1, 4, 5 | 7 |
| 00H | `docs/PROPERTY_RESIDENCE_BRIEF.md` |
| 00I | 7: fix defects in your lane, add the check that would have caught them, never lower a standard |
| 00K | 5, what the player knows |
| 0 | 5, things happen in the city |
| 6, 7 | 5 |
