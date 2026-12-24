# Season 1 production tracker

**The one authoritative tracker** (AGENTS.md 000; Vesper's production realignment for the owner, 2026-12-08).
- **Updates:** each agent updates its own rows when a deliverable changes state. Claude keeps the file consistent. Vesper releases queued items and reviews.
- **Finish line:** a cohesive, visually acceptable, fully playable Season 1 pre-alpha on iPhone.
- **Last checked against the repository:** 2026-12-15 by Claude (full main audit: `docs/audits/MAIN_AUDIT_2026-12-15.md`).

**Rules in short:**
- One active implementation deliverable per agent.
- An open PR is not integrated. A merged PR is not an approved player experience.
- A blocked deliverable records its dependency here, and the agent moves to the next independently executable item in its own queue.

**Status words:**
- **active:** released and being worked.
- **released:** released, not started yet.
- **queued:** waiting for release or for the active item.
- **blocked:** waiting on another deliverable or an answer.
- **in review:** PR open.
- **done:** merged and deployed; the owner may still need to playtest.

## Active

| ID | Agent | Status | Dependency | Branch / PR | Acceptance criteria | Deployment | Remaining defects |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **HH-ENV-01** Environmental craftsmanship, Lil Bit Lane benchmark | Claude | done (#193, merged 2026-12-13); further environment work paused by the owner 2026-12-13 | — | `claude/project-thread-nthj6k`, #193 | Three-district defect register; Lil Bit Lane polished at the source (generator, placement, assets) with before/after shots from identical cameras; reusable audit, capture and tests; the standard; perf and regression results. No other street is touched until the owner approves the benchmark. | Lab deploy after merge; owner look review pending | Register: `docs/environment/DEFECT_REGISTER.md` (Reservoir R10-R16, Southside S01-S07, Rio E01-E04 open). Standard: `docs/environment/STANDARD.md`. Fixed city-wide: buildings standing backwards after the first copy of a GLB loaded (R01). |
| **C4** Player consequences in the walkable city | Claude | done (#182, merged 2026-12-10) | D2 merged (#178) | `claude/city-integration-player-states-ky4rhv`, [#182](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/182) (with the Rio homes wiring) | Arrest and custody, hospitalization and recovery, death and campaign end, presented in the city from authoritative state and the 00K projection. No duplicated rules. | Lab deploy after merge; owner playtest pending | **Built:** a condition card over the city (`conditionPanel.ts`, view in `playerCondition.ts`) for custody, hospital and death, worded from the observed engine events; "Serve the time" and "Rest until you're out" run the engine's `serveSentence` / `recoverInHospital`; release and discharge notices; death offers only the main menu (replaces the combat card's "Reload Page", which reloaded into the dead save); the avatar and stick are off the street while held, admitted or dead; a HUD reminder for a minor injury's AP cost. **Remaining:** (1) no engine current-state projection for these conditions; the adapter reads the player's own records for facts the events already told them and should switch to a Codex projection when one exists. (2) Engine wording: the arrest and release notices name the player in the third person ("Preview was arrested") instead of "You". Codex. (3) No jail or hospital destination in the engine, so the player comes back where they were taken. (4) No bail or early release (not in the engine). (5) The legacy board panel still has its own custody/hospital UI (frozen board, untouched). (6) WebKit not run. (7) Owner, 2026-12-10: "Serve the time" and "Rest until you're out" are effectively the same wait-it-out choice; fine for now, to be differentiated when bail and jails are added. |
| **A1** Main audit, tracker refresh, Menu overlap fix | Claude | done (2026-12-15) | — | `claude/project-thread-kjrh07` | Audit with tests, build, live iPhone-size check, open-PR verdicts and assignments. | Lab deploy after merge | `docs/audits/MAIN_AUDIT_2026-12-15.md`. Next for Claude: D3 + G5 integration, then the four pre-existing e2e failures. |
| **D3** Week 1 campaign flow | Codex | integrated by Claude (2026-12-21) | G5, done with it | `claude/project-thread-7qa6ye` (contains #187) | See the queued row's criteria. | Lab deploy after merge | The Chains is the normal opening of a new life in the walkable city; `?playtest=open-city` still bypasses it. |
| **G5** Story-critical NPC presence outside the Reservoir (Mega first) | Claude (owner lifted the lane split for this, 2026-12-21; Gemini had not started) | done (2026-12-21) | — | `claude/project-thread-7qa6ye` | Mega and Flacco hydrated from `src/sim/storyCast.ts` at existing Southside doors; Reservoir roster unchanged; save/restore covered (`storyCast.test.ts`). | Lab deploy after merge | Since 2026-12-22 Mega is the owner-approved BHLab build (`ASTRA_CAST.mega`) with every action move. His chain is a separate piece, shown only while the campaign says he has it. A later neck fix (BHLab #17) is a new `mega.glb`. |
| **G1** Canonical body library completion | Gemini | done (#155, merged 2026-12-09) | — | #155 | Outstanding foundation validation is finished. The female master body is reconciled with the merged library. Shared-clip compatibility is documented. Duplicated assets or clips are listed for later optimization. No new pipeline. | Docs only | `approvedBodies.test.ts` 7/7; 12/12 bodies pass `check-skeleton.ts`. Record: `docs/character-foundation/BODY_LIBRARY_VALIDATION.md`. |
| **G2** City simulation and navigation reliability | Gemini | done (#192, merged 2026-12-14) | C2 merged to main (done 2026-12-09) | `gemini/g2-sim-navigation-reliability`, #192 | Navigation across Reservoir, Downtown connectors, Southside and Rio Gabriel. Destination resolution, obstacle avoidance, congestion, stall/blocked-route recovery, persistent routines, 1 Hz off-view continuity, mid-journey save/load, territorial awareness, `peopleHere` presence, C2 persistence check review, and Claude environment defect register. | Docs, sim fixes, stress suite (`g2NavigationReliability.test.ts`), `?dev` inspector `Nav Health` | **Fixed in `src/sim/**`:** (1) `resolveHoodHeroNodeZone` now consumes `DISTRICT_FRAMES` from `cityGeography.ts` (311/752 misclassified Rio/Downtown/Southside nodes -> 0; Blocc Boys Rio routine nodes 248 -> 0). (2) `isPointWalkable` aligned to circle-vs-AABB + 2-pass `resolveWorldCollision` epsilon (0 unwalkable steps in 24h 25-NPC stress run; 0 tight-anchor settle rejections). (3) Wired `blockedTicks` stall recovery and `settleSlot` wall-walk exit. (4) O(1) connected-component check in `findNavPath`, O(degree) boxed-in early exit + bounded shortlist in `pickReachableFallback` (6.70 ms -> 1.71 ms), exponential backoff on persistent blockages. (5) Hardened C2 `isSnapshotNavCompatible` (finite coords, `interruptedGoal`, `pathIndex`, walkability) and guarded `restoreSimFromSave`. (6) Added `navHealth` metrics to `LivingBlockSim` and Dev Inspector (`?dev`). **Report & Claude defect register (`ENV-1..5`):** `docs/handoff/g2-simulation-reliability.md`. **Remaining:** active hydration remains Reservoir-scoped until Southside/Rio households & gathering spots (`ENV-4`) are authored; pairwise yielding pauses on centerline without lateral steering. |
| **G4** NPC likeness batch 1: `dizzy`, `baby-canon`, `joker` | Gemini | suspended (owner, 2026-12-12) | — | `gemini/npc-<id>`, `gemini/wardrobe-<garment>` (preserved) | Suspended by owner on 2026-12-12 while Astra establishes the next-generation character standard independently. Existing character branches, PRs and assets preserved untouched. | — | Preserved as of 2026-12-10; no further character work by Gemini. |
| **D5** NPC likeness batch 1: `justice`, `mookie`, `lil-deuce`, then `quanny` rebuilt from the new reference | Codex | suspended by owner on 2026-12-09 | Gemini's bandana and skin-tattoo step (merged). Justice's paid replacement head passed the bare-neck gate (#173). | `codex/npc-<id>`; #151, #152, #153, #154, #157, #158, #159 merged 2026-12-09 | All four pass the likeness workflow and NPC budget. One PR per character. Brief: `docs/handoff/npc-likeness-codex.md`. | Claude wires each into the city with an iPhone preview | Merged: cargo pants, high-tops, baggy jeans, belt, cap, prints, boxers, the stricter deform check. **Justice moved to Claude (owner, 2026-12-10):** built from #173's paid head, with the bomber from #165 rebuilt, in #184 (supersedes #165 and #173). **2026-12-10 night (Claude, owner's instruction):** Justice and Quanny in the city (see the verification log). **2026-12-11 (Claude, owner approved 95 Meshy credits):** Mookie and Lil Deuce in the city too, so all four are delivered for the owner's review (`art/incoming/<id>/BUILD_STATUS.md`). Lil Deuce uses `hoodie-zip-v1` from #162 (fine on the lean body; #162's heavy-body shoulder spikes stay open). |

**C2 notes (done, #141):**
- **What landed:**
  - The single-source geography is `src/strip/cityGeography.json` and `.ts`, documented in `docs/CITY_GEOGRAPHY.md`.
  - Rio Gabriel moved 166 m east through its district origin and was regenerated. Its geometry and ids are unchanged.
  - Downtown is reserved at x 28..184, solid except three temporary connector roads drawn as development infrastructure.
  - Updated: district detection, nav graph, walkable and camera bounds.
  - Old Lab-save simulation checkpoints from before the move are rebuilt instead of restoring NPCs at old coordinates.
- **Known defects:**
  - ~~The connectors have no street lamps~~ fixed (#164): 21 lamps, part of the night light pool.
  - ~~The connector sidewalk looks wider at the x 22 join~~ fixed (#164): the width was right (3.2 m), but the connector stood 15 cm higher than the Reservoir. Its sidewalk and road now match the Reservoir's levels. A 10 cm north-south offset on Lil Bit Lane remains (the Reservoir's road edge is at 3.2, Rio's at 3.3); left as is.
  - ~~The rebuild of old checkpoints touches Gemini's `src/sim/persistence.ts`; G2 should review it.~~ Reviewed and hardened in G2 (`gemini/g2-sim-navigation-reliability`).
  - WebKit was not run (the container's WebKit doesn't match the pinned Playwright).

## Queued (in order per agent; not released)

| ID | Agent | Status | Dependency | Acceptance criteria |
| --- | --- | --- | --- | --- |
| **C5** Remaining Season 1 presentation | Claude | Week 1 done (2026-12-21); Weeks 2 to 4 queued | Gameplay contracts as they land (D4) | Each presentation need from D3/D4 integrated with an iPhone link. Week 1: `src/strip/story/` (arrival shot, message, objective, trail, day end, closing card). |
| **C6** Approved people and passersby in the city (owner task 2026-12-24) | Claude | done (2026-12-24), owner to review on his iPhone | BHLab faces, bodies and clothes | The ten Blocc Boys and Sy live, everyone else on the same light one-piece format, passersby on the sidewalks. How: `src/astra/README.md`. Added later on 2026-12-24 after the owner approved them: Joker's new neck, Tre, Smoke, Nique, Dre, Keisha, Pablo, Marisol (`contact-angels`), Zaire (`contact-blips`), Imani (`contact-muds`); Loco and Panic are built but in prison at the opening, so not on the street. Remaining: Sy has no gameplay character, and Pablo and the three contacts stand at their gameplay places without the simulation or dialogue on the street (Codex, Gemini); ten Reservoir residents and the passersby have plain faces; Mookie, Lil Deuce, Flacco and Mr. Lewis are still on the old skeleton; frame rate not measured on a real iPhone. |
| **C7** Workshop: make and pack goods by hand (owner task 2026-12-24) | Claude (rules included, lane crossed for this feature) | done (2026-12-24), owner to review on his iPhone | — | `docs/WORKSHOP.md`. Rented room behind the Westside Warehouse; Pink Magic, knockoff tees and Space Glue from raw crate to packed units with no AP; the Production skill; goods sell through the existing trapping sessions, priced by quality. | `strip.html?sandbox&workshop` | Prices, rent, timings and ranks are provisional (`src/content/workshop.ts`). Codex: `StreetEconomy.unitPrice` and `saleLot` now take the goods, and the Production skill is new. |
| **C8** Flacco’s uncle’s move, week 1 (owner task 2026-12-24) | Claude (rules too, owner asked directly) | done (2026-12-24), owner to review on his iPhone | D3 opening, PR #240 carrying | Replaces Flacco’s six Pink Magic. Rules `src/systems/MovingJob.ts`, city side `src/strip/story/moving.ts`. The uncle is Uncle Jaybo, Jay or Unc (owner, 2026-12-24). $120 each, less $10 each per broken thing, is approved for initial testing. The twelve things and every line are Claude’s placeholders until the owner changes them. Review: `strip.html?sandbox&move`. Test: `tests/strip-moving.spec.ts` |
| **C9** Ms. Tonya’s missing stock (owner liked the concept, 2026-12-24) | Claude (rules too, owner asked directly) | done (2026-12-24), owner to review on his iPhone | C8 (offered the day after Uncle Jaybo pays) | Watch the beauty supply, follow whoever leaves wrong to Dirty Money Drive unseen, then choose what to do about it. Rules `src/systems/MissingStock.ts`, following `src/strip/story/tail.ts`, street `src/strip/story/stock.ts`. J-Money as the thief, the pay and every line are Claude’s placeholders until the owner confirms them, so none of it is canon yet. Review: `strip.html?sandbox&stock`. Test: `tests/strip-stock.spec.ts` |
| **D3** Week 1 campaign flow | Codex | queued | — | The Chains is the normal opening again, with the post-opening developer bypass kept (00B). Mega's request, participant presence, deadline and resolution are validated. The approved Quanny introduction is kept. Exact presentation dependencies for Claude are listed. |
| **D4** Weeks 2 to 4 sequencing | Codex | queued | Studio venue decided 2026-12-19 (Downtown location + cutscene, `docs/questions/STUDIO_VENUE.md`); needs the Downtown studio door anchor | The Station Incident is validated. Studio eligibility and durable completion follow the approved script. Recruitment and delegation progress through existing systems. Open canon goes back to Vesper. |
| **G3** Combat-behaviour integration review | Gemini | queued | — | NPC combat decisions, reaction timing and behavioural ownership audited. Host logic that belongs in the simulation is identified. The smallest correction through existing contracts is proposed. No new combat engine. |

| **T1** City transportation: personal vehicles and public transit | TBD — Vesper to assign on release | queued (design approved; not released) | Current production priorities unchanged; scope and sequencing to be set before release | Own, purchase, customize and park personal vehicles at designated locations; enter an accessible vehicle to fast travel between neighborhoods, without manual driving or vehicle physics. Public transit provides a primary, affordable alternative through designated stops. Walking/running remains local exploration. Preserve the established vehicle economy and license-plate identity; no bicycle or scooter implementation. Fares, travel time, parking rules, customization depth, eligibility and restrictions remain design decisions. Validate authoritative costs, time, location and vehicle state through existing contracts, with an iPhone playtest on eventual release. |

**T1 release hold (owner, 2026-12-08 Pacific):** record only; do not start implementation, reorder current work, or initiate Downtown construction. Agent ownership and any necessary phased handoffs will be decided by Vesper at release.

## Blocked

| ID | Blocked on | Owner of the unblock |
| --- | --- | --- |
| **MC puffer gloss** (iPhone memory itself fixed 2026-12-10) | The MC now runs as the owner-approved 1024 KTX2 copy (~25 MB of textures instead of ~350 MB), so Safari stops reloading. Still open: the puffer comes out glossier after compression, and there's no texture-memory gate on deliveries. Brief: `docs/handoff/mc-mobile-memory.md` | Character chat (Claude) |
| D4 (Week 3) | Studio door anchor in Downtown (venue decided 2026-12-19: Downtown location with a cutscene, `docs/questions/STUDIO_VENUE.md`) | Downtown builder |
| NPC body assignments in the city | `docs/questions/NPC_BODIES_FOR_VESPER.md` | Owner / Vesper |

## Completed

| ID | Agent | Branch / PR | Deployment | Remaining defects |
| --- | --- | --- | --- | --- |
| **Character Validation Lab** (owner task 2026-12-11; production gate for every character) | Claude | `claude/gifted-johnson-xu9ks4` | `character-lab.html` on the Lab site | **Built:** `docs/CHARACTER_LAB.md`; baseline of all 25 registered characters and bodies in `docs/character-lab/BASELINE_2026-12-11.md` (measurement only, nothing fixed). **Baseline headlines:** a hard weight seam where the head meets the neck on the MC and all four likeness NPCs (opens in the shipped Idle); top garments over-stretch at the armpit under a full reach (MC puffer, Justice bomber, both hoodies); no Stop clip on any NPC or body; Mega has no idle (a single frame); stray weights on Mr. Lewis (83) and the 5 December MC (130). **Not done:** device frame rate and verdicts need the owner on the iPhone; WebKit not run. |
| **D1** Rio Gabriel gameplay contracts | Codex | #150, #179 merged 2026-12-09 | **Live with the map wiring PR** (Claude) | `rio.homes` registered; `rio-home-01..03` are the approved Santa Rosa targets `home.rio.1..3`; `rio-home-04..06` private; `TERRITORY_BOUNDARIES.rio` recorded. **Claude:** the six homes are walkable `HOUSES` anchors (`eastsideMap.ts` regenerated from the manifest, whose targets the generator now accepts); the doors open the engine's property view (e2e `strip-rio-homes.spec.ts`). Codex's temporary side-load of `EAST_HOMES` in `properties.ts` removed as redundant. **Defect (pre-existing, Reservoir too):** a house with a `targetId` shows the red "lead" pin and "robbery lead" label whether or not the player holds that lead (00K); the pin should follow the engine's lead view. |
| **D2** Player consequence contract audit | Codex | #178 merged 2026-12-09 | Live (docs, tests, one dawn-message fix) | `docs/PLAYER_STATE_CONTRACTS.md`, `PLAYER_STATE_DEFECTS.md`, `playerStateContracts.test.ts`. Notes for C4: no dedicated current-state projection of custody, injury or death exists; C4 presents observed events and the player's own documented state. |
| **C3** Character likeness workflow | Claude | #148, #149 merged 2026-12-09 | Docs and pipeline on main | **Done (owner, 2026-12-09):** the workflow is delivered (`CHARACTER_LIKENESS_PROCESS.md`, `build_character.py`), and the likeness MC is the quality bar; there is no separate benchmark NPC. Budgets stay provisional until the first NPC is profiled on an iPhone. |
| **C2** City geography correction | Claude | #141, merged 2026-12-09 (`69c35df`) | **Live:** Lab deploy for `69c35df` succeeded; the live bundle carries the connectors. | Lamps and the x 22 join fixed in #164. The persistence check in `src/sim/persistence.ts` awaits Gemini's G2 review. Owner playtest pending. |
| **C1** Likeness MC is the player | Claude | #138, merged 2026-12-08 (`9962b53`) after main (#139) was merged into it | **Live:** Lab deploy for `17f7f0d` succeeded (the `9962b53` run was superseded by the next push). | From the PR: a short web under a near-vertical arm, and the bicep corrective (both need runtime corrective shapes). Recoil and reload in the combat hooks are still procedural, not the new clips. Gameplay's wardrobe state is not wired to `dressMC`. Walk clip authored at 1.58 m/s vs the controller's 1.6. |
| Combat in the city (CCJ-01, #117) | Claude (integration) / Codex (rules) | #137, merged 2026-12-08 | Live | Owner playtest pending. |
| Library bodies playable on Walk and Idle v2 | Claude | #139, merged 2026-12-08 | Live | Untextured; developer comparison only (`?avatar=body-<id>`). |
| Eastside placed in the city, main-menu-first lifecycle | Claude | #135, merged 2026-12-08 | Live | Moved by C2. |
| Information boundary documentation | Codex | #100, merged 2026-12-08 | Live (docs) | — |
| Female master body | Gemini | #124: merged by inclusion in #138 | Live (asset) | Reconciliation is G1. |
| Pre-alpha checkpoint record | Claude | #118, closed 2026-12-09 with its branch kept; the document is preserved as `docs/checkpoints/PRE_ALPHA_PRE_POLISH.md`, marked historical, without its superseded `AGENTS.md` edits | — | — |

## Character production pipeline (AGENTS.md 000)

Every human character goes through the same stages. C3 sets the benchmark and writes the workflow; nobody keeps a parallel likeness method. **The workflow:** `docs/character-foundation/CHARACTER_LIKENESS_PROCESS.md` (each stage's command, output and gate).

1. Approved character reference.
2. Assigned canonical body (library, 00C/00J).
3. Individual likeness.
4. Hair and complexion.
5. Separate clothing assets.
6. Texturing and materials.
7. Skinning and deformation validation.
8. Shared animation validation.
9. Mobile optimization.
10. In-game registration and review (Claude), with an iPhone preview.

**Priority:** Season 1 narrative characters and the three developed districts first. Vesper sets the order. Approved bodies are not regenerated.

## Verification log

- **2026-12-11, Mookie and Lil Deuce in the city (Claude).** Meshy heads (Mookie took three attempts, 65 credits; Lil Deuce 30). Shared fixes: `head.capped: false` for Meshy busts, `head.align_scale`, forced hair remesh option, export budget trim for tiny overshoots, scan prep scripts. Checks: both PASS check-character and skeleton; npm test 760/760; review-loop foot slip under 0.15 m/s for all four (`tests/strip-characters.spec.ts`). Review: `strip.html?sandbox&review=mookie` and `review=lil-deuce`.
- **2026-12-10 night, Justice and Quanny in the city (Claude, owner asleep; Mookie and Lil Deuce waiting on heads).**
  - **Walk:** measured in the city runtime (the real `Avatar` at the simulation's NPC speeds), the approved library Walk never plants a foot: the planted foot moves over the ground at ~92% of walking speed (the MC's walk measures the same). Walk v2 (`anim-walk-idle-v2`, planted) is now selectable per character (`body.walk: "v2"`): 1.6 to 1.8% slip at 1.24 to 1.49 m/s, 1.7 to 5.9% at the NPC run speeds. Justice and Quanny use it. The MC is unchanged (a look the owner approved).
  - **Justice:** rebuilt (chain cut behind the neck under the collar: 39 mm pokes to 0; leather and cargos tinted near-black; neck ink). Registered (`npc/justice.glb`). Not in the simulated roster, so reviewed through `strip.html?sandbox&review=justice`.
  - **Quanny:** rebuilt on the canonical skeleton from the quanny-alt reference with his earlier model's head (no Meshy spend), replacing the legacy model in the city. Belt and boxers fit fixed in the shared steps. Status: `art/incoming/quanny/BUILD_STATUS.md`.
  - **Memory with the MC on screen:** Justice adds 8 MB of GPU textures, 29k triangles and 9 draw calls (MC 24 MB, 82k).
  - **Not checked:** WebKit; a real iPhone (owner).
- **2026-12-10, walk and idle arms (Claude, owner playtest).**
  - **Justice's walk:** the NPC library bodies carried their own early clips; Walk was a 0.79 m/s stroll with the head hung ("sad boy walk"). `ch0_body.py` now gives every character the approved animation library the MC plays (the approved base body of the same sex, translations scaled to the body's hip height); `body.clips_from: "body"` keeps the old clips. The stroll is still in the library as `WalkStroll`.
  - **Hands inside the thighs at idle:** the MC (owner's screenshot) and Justice. The library Idle hangs the arms as on the bare base body. `idle_arms.mjs` swings the upper arms out 9 degrees on the GLB; `build_character.py` runs it for every character (`idle_arms_deg`), and the live `protagonist-mc.glb` was patched in place (`check-skeleton` passes, 31 clips). Before/after: `art/source/hood-hero/protagonist-mc/likeness-v1/previews/idle_arms_before_after.png`.
  - **Compression:** clip keys within 5e-4 are dropped (was 1e-4), so the 8 s Idle fits the `npc` budget. Justice: `PASS`, 29,997 triangles, 2,499 KB.
  - **Not checked:** the arms in Walk and Run near the thighs; the city's NPC walk speed against Justice's measured 1.99 m/s.
- **2026-12-10, Justice and the leather bomber (Claude, #184).**
  - **Justice:** built with `build_character.py` from #173's paid Meshy head (no new scan) on `body-male-older-average-v1`. `PASS`: head alignment 2.38 mm (limit 4), fit 0/0 for every garment, every deform clip within limits, 29,997 triangles (budget 30,000), 8 materials, model 2,466 KB (limit 2,539), skeleton check passes. Sheets: `art/incoming/justice/previews/`.
  - **Head graft fix (every character):** a chin-up Meshy scan's neck cap rose across the back of the neck once lined up, so the nape was a hole with a dark, shard-edged patch. `ch1_head_graft.py` now removes the cap and extends the rim onto the body in plain face skin, and keeps a thick neck's real nape (it had been dropped as a collar). Head alignment takes Codex's pitch search from #173.
  - **Bomber:** `build.py` rewritten on the MC puffer's construction (shirt collar, ribbed hem and cuffs, piping, zip, slanted welts). Fit 0/0 and `check_deform` pass on the lean male, heavy male and older female (`art/wardrobe/previews/bomber-leather-v1/checks.json`, `fit-sheets.jpg`), with Justice's outfit (high-tops, cargo pants, black tee). Two fixes on the way: the hem band clears the tee by 16 mm, and the waist and hem follow the tee's weights (the older female's waist crossed the tee in IdleRubHead, 15.3 mm). A latent bug also fixed: per-vertex data read back by index after deletions (Blender reuses freed slots); stored in a mesh attribute instead.
  - **Still open:** the neck's added strip is plain skin with faceted shading at the back (mostly under the collar); Justice's throat has less ink than the reference; chain ends still poke through the collar; garments still look shell-fitted; curls read faceted (the paid scan's own); no watch in the wardrobe. Not yet wired into the city (city chat).
- **2026-12-10, pullover hoodie's hood (Claude, #183, owner's reference photos of a hoodie from behind).**
  - **The fix:** the hood now lies down as a real one does: two layers folded at the crown, outer fabric out, opening up at the neck, a U-shaped outline. Before, it hung open down the back and showed its inside. Built in its lying shape on a grid along the fold, then settled with `wd_drape.py`. Before/after: `art/wardrobe/previews/hoodie-pullover-v1-hood-before-after.png`.
  - **Gates:** fit (0 too close, 0 inside the body) and `check_deform` pass on the lean male, heavy male and older female, with no neckline poke-through in any clip (`checks.json`). The build's new `hood_verts_inside` is 0 against the hoodie and the body.
  - **Dropped:** `claude/hood-collapse` (hung as a long tongue with a slit; failed the heavy male's neckline). Also tried and dropped: pulling the hood down over a head inside the solver, which crumpled it at the collar.
  - **Still open:** a small shadowed gap under the fold edge on one side of the lean male, a few pixels in the sheet. The Blender preview `art/wardrobe/previews/hoodie-pullover-v1.png` is out of date (no GPU here; the three.js sheets are current).
- **2026-12-09, shared character fixes (Claude).**
  - #177 head graft: the face's skin colour was read as linear instead of sRGB, so body skin and the neck fade came out about 50% lighter than the face (the pale neck band, and pale hands on every grafted character). Rebuilt Dizzy's head locally; the neck now matches. Still open: glassy streaks on the back of the neck (likely bake misses) and chain ends at the collar.
  - #180 hood: the pullover hoodie's hood is now dropped with the cloth solver (`wd_drape.py`). Fit and `check_deform` pass on the lean male, heavy male and older female (`checks.json`). Still open: pointed corners where the rim meets the collar, and the hood's top stands about 2 cm off the back.
  - Gemini rebuilds Dizzy, Baby Canon and Joker on main to pick both up.
- **2026-12-09, C1.** Main (#139) merged into #138: two conflicts, `avatar.ts` and `walk.ts`.
  - `npm test` 723/723; `npm run build` passes.
  - Mobile Chromium: `strip-walk`, `strip-combat`, `body-preview` and `strip-preview` give 19/20. "presence follows the simulation" timed out in a 4-worker software-rendering run and passed alone.
  - An owner-side session pushed an equivalent merge first and merged #138. Its resolution keeps Body V1's own walk and idle and is the one on main.
- **2026-12-09, C2** (branch `claude/hood-hero-s1-realignment-elaqb6`):
  - `tsc` clean; `npm test` 735/735 (new `cityGeography.test.ts`); `npm run build` passes.
  - Mobile Chromium, `strip-walk`, `strip-combat`, `strip-preview`, `street-life`, `player-information` and `strip-news` (3 workers, software rendering): 25 of 26 pass, including the new connector walk test. "presence follows the simulation" timed out under load, as it did on C1's run, and passed alone.
  - WebKit not run.
- **2026-12-08, earlier runs** (#135 and #117 integration): see git history of this file before 2026-12-09.

## Questions for the owner or Vesper

No new ones from C1 or C2. Open ones that block items above:
- ~~`docs/questions/STUDIO_VENUE.md` (D4, C5)~~ answered 2026-12-19: a Downtown location that plays the dialogue as a cutscene;
- `docs/questions/NPC_BODIES_FOR_VESPER.md` (body assignments);
- `docs/questions/VESPER_BRIEF_2026-12-08.md` (open questions, looks list).
