# Season 1 integration map

**For:** the owner, Vesper and every agent. **From:** Claude, 2026-12-08, on the owner's instruction ("this feels like a task for Vesper but you're free to execute this").

**Goal (owner, 2026-12-08):** by the end of this week, one build in which the owner can play Season 1 on an iPhone with everything in it:
- the new MC and the new NPC bodies;
- combat, crime and justice (trapping, robbery, getting arrested, getting hurt);
- the Reservoir, Southside and Eastside, plus the places the story's events happen.

It is the goal for the week. Character work continues alongside it and is not dropped.

**Why this map exists.** The parts are built, but they sit on different branches and never meet. The owner's recording of 2026-12-08 shows combat working in the city on a branch, with the Round 5 avatar. Main has the 5 December MC but no combat in the city. The Eastside is placed in the city on a third branch, and the canonical NPC bodies are in open PRs. Nobody can play all of it together.

Facts below were checked against the repository on 2026-12-08 (branch heads, trial merges, test runs). Where something wasn't checked, it says so.

## 1. Where everything is

| Part | Where it is | On main? | State |
| --- | --- | --- | --- |
| Reservoir and Southside, walkable | `src/strip/**` | Yes | Playable. |
| BHWE live host (clock, simulation, conversations, news) | `src/strip/**`, `src/sim/**` | Yes | Playable. |
| Places' gameplay: jobs, shops, pawn, rest, **trapping, casing and robbery**, encounters | `src/city/LocationInteractions.ts` | Yes | Offered at places through the location API. |
| Arrest and custody rules | `src/systems/Incarceration.ts`, called from trapping, robbery, danger and reputation | Yes | The rules run. **The city shows nothing when the player is arrested**; it's reachable only as a `?dev` lever. See gap G3. |
| Hospital, injury, death | Existing campaign lifecycle | Yes | NPCs leave the street when they're hospitalized or arrested (`living.ts`). **The player's own hospital, recovery or death has no city presentation.** See gap G3. |
| Combat rules (CCJ-01A) | `src/systems/Combat.ts`, `docs/CCJ_01_INTEGRATION.md` | Yes (PR #116) | Authoritative, tested. |
| Combat in the city (CCJ-01) | `neon/ccj-01-combat-integration`, PR #117 | **No**: 1 commit, 39 behind | Works (owner's recording). It's built on the Round 5 avatar. A trial merge onto main conflicts in `LocationInteractions.ts`, `player/avatar.ts` and `walk.ts`. |
| Eastside (Rio Gabriel) placed in the city, plus the main-menu-first lifecycle | `claude/happy-planck-0k7i5r` (Gemini's streets merged in) | **No**: 7 commits, 39 behind, no PR | **Brought up to date with main in a local merge (`bcad74f`, not pushed)**: one conflict, resolved. Type check, 706/706 unit tests and the build pass. Browser tests are in section 4. |
| The 5 December MC (hoodie) | `public/assets/models/characters/protagonist-mc/` | Yes | The current in-game player. Legacy skeleton. |
| The new MC (canonical skeleton, puffer, swappable clothing, Law-19) | `claude/one-hand-aim-stance-k9jt52` (`art/source/.../likeness-v1/`) | **No** | 20 clips; passes the skeleton check. Full export 151k triangles. **Game copy (`c9_game_lod.py`, 2026-12-08): 78k triangles, 10.4 MB with KTX2**, against 60k and 7.7 MB for the current MC. The chain is unfinished. |
| Canonical NPC bodies and five civilians | PRs #124 (female base), #126 (Batch A), #127 (Batch B), #133 (five civilians re-rigged on the canonical skeleton), #132 (Walk and Idle v2) | **No** | All five civilians in #133 pass both checkers. Registering them in `characterAssets.ts` is Claude's job. Under 00J, likeness work (faces, clothes) waits for the owner's approval of the benchmark outfit. |
| Quanny, Mega, Mr. Lewis, Flacco models | `src/strip/characterAssets.ts` | Yes | Legacy skeleton. Every other NPC is a capsule stand-in. |
| Event places (studio, station) | Questions in `docs/questions/` | — | **Studio venue unanswered (it blocks Week 3).** Nawf Ave Station has a place id; nothing is physically placed. |
| Season 1 story sequencing | `docs/SEASON_1_COMPLETION_PLAN.md` | Partly | Weeks 1 and 2 have content. Weeks 3 and 4 have open steps (section 3). |
| Information-boundary fixes (#100) | PRs #128, #129 | Yes | Merged 12-07. Docs PR #100 is still open. |

## 2. Gaps: what isn't built anywhere

- **G1. Combat on the new MC.** CCJ-01's city code drives the avatar through hooks added only for Round 5: muzzle position, recoil, reload, the aim or carry pose, and showing the drawn weapon.
  - **Clips: done (2026-12-08, branch `claude/one-hand-aim-stance-k9jt52`).** `protagonistMC()` now names the actions `drawOneHand`, `drawTwoHand`, `holster`, `holsterTwoHand`, `aimOneHand`, `aimRaised`, `recoilOneHand`, `recoilRaised` and `reload`, plus the armed loops. Draw and holster names and prop times are unchanged from the 5 December MC.
  - **Gun:** on the `prop_weapon_r` socket bone. The muzzle is that bone's +Y, 0.135 m from its head.
  - **Still open:** the city-side port of CCJ-01's hooks onto these actions (the city chat's task 1). Owner: Claude.
- **G2. The new MC in the game: built (2026-12-08), waiting for the owner's merge.**
  - **Branch:** `claude/one-hand-aim-stance-k9jt52`. The game copy is 82k triangles and 11.9 MB, the necklace included.
  - **Wiring:** `protagonistMC()` loads it; `dressMC` wears every garment and hides the skin under them. `?avatar=mc-dec5` keeps the 5 December MC.
  - **Speeds:** walk 1.58 m/s and run 4.2 m/s, against the controller's 1.6 and 4.2.
  - **Open:** gameplay's wardrobe state is not yet wired to `dressMC`.
  - Owner: Claude.
- **G3. The player's own consequences in the city.** Being arrested (custody days), hospitalized (recovery, bills) or killed changes campaign state, but the walkable city shows none of it: the player keeps walking.
  - It needs a presentation of the existing outcomes: a custody or recovery screen, time passing, release.
  - Codex confirms which state fields are authoritative. Claude builds the presentation.
  - **No new rules.**
- **G4. NPC models in the city.**
  - Register the five canonical civilians, once #133 is reviewed, as Claude registry lines.
  - Then decide which NPC ids use which body (`docs/questions/NPC_BODIES_FOR_VESPER.md`).
- **G5. Event places.**
  - The studio needs a venue: an owner answer, then Claude places the anchor.
  - The station needs a physical anchor if any story beat happens there in play.
  - Owner: owner/Vesper, then Claude.
- **G6. The opening.** The default walkable entry skips The Chains. Season 1 needs the real Week 1 validated in the city, with the dev "start after the opening" kept (00B). Owner: Codex (flow), Claude (entry and presentation).

## 3. Merge order

Each step merges only when tests and build pass. A step that changes what the owner has reviewed waits for the owner's playtest (00G).

1. **Eastside and lifecycle**: the local merge `bcad74f`.
   - Already up to date with main and green on unit tests and build.
   - Needs: browser tests (section 4), an iPhone check, and the owner's look at the Eastside in the city.
   - *Claude.*
2. **Combat in the city (#117)**, rebased onto step 1.
   - Resolve the three conflicts.
   - Keep the 5 December MC as the player, porting the combat hooks to it: its armed and draw clips already exist. Don't bring back Round 5.
   - Run `strip-combat.spec.ts` on mobile Chromium and WebKit.
   - *Claude reviews and integrates, under the 00A boundaries; the CCJ-01 rules stay Codex's.*
3. **Player consequences (G3)**: custody, hospital and death shown in the city.
   - *Codex names the fields and outcomes; Claude presents them.*
4. **NPC bodies (G4)**: merge #133 and #132 after review; register the civilians.
   - *Claude.*
5. **The new MC (G2 and G1)**: reduction, swap-in, combat hooks on the new clips, plus recoil and reload clips.
   - Gated by the owner approving the new MC: the side-by-side preview of 2026-12-08 is that check.
   - *Claude.*
6. **Event places (G5)** and **the opening (G6)**.
   - *Owner/Vesper answers, then Claude and Codex.*
7. **The Season 1 acceptance run**: a fresh campaign on iPhone through Week 4, per `SEASON_1_COMPLETION_PLAN.md` step 6.

Steps 1 to 4 need no new owner decision and can land this week. Step 5 waits on the owner's verdict on the new MC. Step 6 waits on the studio-venue answer.

## 4. Verification log

- **2026-12-08, local merge `bcad74f`** (Eastside merged onto main `732616a`):
  - `tsc` clean.
  - `npm test`: 706/706.
  - `npm run build`: passes.
  - Browser, mobile Chromium, `strip-walk`, `app-lifecycle` and `strip-news`: 9 passed, 3 failed.
  - The 3 failures are the conversation-target tests from #122: "keeps the pressed Quanny target when Lewis moves closer" (pointer and Space) and "cancels when the pressed NPC leaves range".
  - **All 3 fail the same way on untouched main `732616a`** (same engine, same 90 s timeout in `waitForFunction`), so they are existing failures, not caused by the merge. They still need fixing: Claude's lane.
  - WebKit was not run: this container's WebKit does not match the project's Playwright.
  - **The merge commit (`bcad74f`) is local only, not pushed yet:** the owner's standing instruction is to push only the character branch. Next step: the owner OKs a branch for it.
- **Trial merge of #117 onto main:** conflicts in `src/city/LocationInteractions.ts`, `src/strip/player/avatar.ts` and `src/strip/walk.ts`. Not resolved yet.

## 5. Questions for the owner or Vesper

None new. Existing ones that block steps above:
- `docs/questions/STUDIO_VENUE.md` (step 6);
- `docs/questions/NPC_BODIES_FOR_VESPER.md` (step 4, which body each NPC uses);
- `docs/questions/MC_OUTFIT_SYSTEM.md` (answered 2026-12-08 on the character branch: clothing stays changeable).
