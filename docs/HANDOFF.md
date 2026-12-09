# Hood Hero Lab: handoff (read this first in a new chat)

Last updated 2026-12-03. Start with [AGENTS.md](../AGENTS.md) for current ownership and the [Canon Bible](CANON_BIBLE.md) for story and world facts. The older status and plan below record the original strip handoff.

## Character likeness handoff · 2026-12-07

**Base bodies:** the owner approved both on 2026-12-07 (AGENTS.md 00C). They are frozen in `art/source/hood-hero/<body>/approved/`, and every character starts from a duplicate in its own folder.

**Build order** (the owner's answers are in [character looks](questions/CHARACTER_LOOKS_FOR_VESPER.md#owner-answers-2026-12-07)):
1. MC (Claude)
2. Quanny, then Ty Ty from Quanny's head
3. Mr. Lewis
4. Flacco
5. Dre, a Westside ordinary resident
6. Reggie, the Westside mechanic

**For Gemini (NPCs 2 to 6):**
- **References:** each one is in `art/source/hood-hero/<id>/ref/*-2026-12-07.png`.
- **How to build:** follow `docs/CHARACTER_PIPELINE.md` on a duplicate of the approved base body.
- **Delivery:** to `art/incoming/<id>/`, passing `check-character.mjs` and `check-skeleton.ts`.
- **Approval:** stop after each character for the owner's approval.
- **Each reference's notes say what changes in the build.** For example: original sneakers with no real logos, and Reggie's patches reading "Reggie" and "No Refund Auto & Tires".
- **Registration (Codex):** Dre (`dre-reservoir`) is a new ordinary resident and needs his record; Reggie's description gains his look.

## Season 1 handoff · 2026-12-03

The owner approved the [Canon Bible](CANON_BIBLE.md) and [Season 1 story spine](design/SEASON_1.md). [PR #110](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/110) holds the consolidation. The [completion plan](SEASON_1_COMPLETION_PLAN.md) orders the follow-up work and identifies the remaining owner decisions.

- **Gemini** reads the projected classification and opening faction relations. Ty Ty is an unaffiliated Hero, Quanny’s twin and a Downtown worker. His specific employment and autonomous behavior are follow-up work. Preserve the distinction between authored opening politics and live conflict state. [Simulation audit](GEMINI_SEASON_1_AUDIT.md)
- **Claude** reviews the walkable Reservoir opening and neighborhood anchors, then owns fixed studio playback and the information surfaces. [Presentation handoff](CLAUDE_SEASON_1_AUDIT.md) · [Approved studio script](design/SEASON_1.md#approved-studio-script)
- **Codex** owns fresh campaign and identity records, durable narrative and political outcomes, player permissions and Set progression.

The lane audits are Codex-prepared handoffs. Claude accepted its audit on 2026-12-03. Gemini's acknowledgement is pending. Codex hit its usage limit, so Claude finished the #110 consolidation under temporary owner authorization.

## Ground rules
- Work only in `kalikeefbiz/Hood-Hero-Lab`. Only the bigger map matters (official on Lab `main`; `/next/` is retired). **Never touch production `kalikeefbiz/Hood-Hero`.**
- Mobile-first. The owner usually works from a phone.
- Owners: **Claude** = board, 3D, UI, art pipeline, **the street strip and its growth into the full city** (owner decision 2026-11-20: the strip is presentation, so Claude stays responsible for it), reviews and merges Codex PRs. **Codex** = systems, movement rules, content; it supplies game data and interaction requests, Claude wires them into the strip. Claude did a cross-owner text pass (PR #29).
- Mega is "Cuzzo" to the player; everyone else says Mega.
- Player-facing text: natural Stixx City voice, NPCs never explain mechanics, no internal terms.
- Owner's PC rules: never change anything on their PC unless they say so; no downloads or wandering through folders; never run delete commands there (stop and report instead).

## Where we are
- Text and presentation pass: done (PR #29).
- Dev-only feedback tool: done. Flag `VITE_DEV_FEEDBACK=1`, code in `src/devtools/feedback/` (README there has removal steps). Known bug: the "On screen" excerpt in issues arrives empty.
- Flacco expression portraits: done (PR #33).
- Season 1 plan: superseded by the December 3 owner review. Use `docs/design/SEASON_1.md` (Week 1 The Chains, Week 2 Station Incident at Nawf Ave Station, Week 3 studio, Week 4 Set). The older day-by-day plan with a Day 9 substation scene is historical.
- **Street strip: done and deployed** (PR #36). Quanny now stands outside Lil Jay's with a hand-animated street idle (PR after #38). Preview: https://kalikeefbiz.github.io/Hood-Hero-Lab/strip.html. Pipeline and budgets: `art/strip/README.md`. Whole strip is ~15k tris, ~13 MB. Not yet tested on a real iPhone.
- Codex prototype `codex/immersive-city-prototype` (PR #28): walkable Reservoir on the OLD board, flow proven. **Do not merge as-is** (renames the save slot, adds street mode into BoardRenderer). Reviewed in `docs/CITY_PLAN.md`: port the flow into a new `src/city/` beside the old board.

- **Blocc Boy Boulevard built** (street 2): north side complete (Barber Shop, Liquor & Deli, Beauty Supply, Pawn); Laundry, Auto & Tires and Westside Warehouse built, not yet placed. `art/reservoir/README.md`, `docs/RESERVOIR_LAYOUT.md`.

- **Big Mouth Blvd and No Refund Road built**: water tower (west end), boarded house, Lot Court, Warehouse and Auto & Tires placed. Street grid in `docs/RESERVOIR_LAYOUT.md`.

- **Dirty Money Drive built**: all five Reservoir streets now stand (Dirty Money, Big Mouth, Lil Bit Lane, Blocc Boy, No Refund, north to south). Reservoir Laundry placed.

## Next: grow the strip into the city (Claude owns this)
Plan, architecture and the PR #28 review: **`docs/CITY_PLAN.md`** (new city beside the old board, shared engine, retire old hoods one at a time). Phase 1 = Reservoir vertical slice.
The owner's plan (2026-11-20): build the Reservoir strip up slowly, block by block, until it is a complete city. Same split as before: Claude builds and presents the strip (layout, buildings, characters, camera, movement presentation); Codex owns the rules and content behind it and requests places or people in its PRs.
1. Characters on the strip come from `STRIP_NPCS` in `src/strip/layout.ts` (`id`, model, looping `clip`). Quanny: `quanny.glb` + `quanny-idle.glb`; walk and run clips are also in `public/assets/models/characters/`.
2. Walkable movement: port the flow from PR #28 into `src/city/` per `docs/CITY_PLAN.md` (no save-slot rename, no street mode in BoardRenderer). Claude does the wiring.
3. Interaction with Quanny opens the existing encounter flow (Codex supplies it as data); no dialogue that explains mechanics.
4. Next blocks: owner draws front + angled views per building, Claude builds them in Blender (`art/strip/scripts/`). Hold the budgets in `art/strip/README.md`.

## Workflow reference
- PR flow: worktree from `origin/main`, branch, `gh api` to open the PR, merge with `merge_method=merge`. Use explicit refspec fetch. I cannot delete branches; the owner deletes old ones (`claude/city-expansion`, `claude/official-city`) on github.com.
- Deploy: only from `main` via `deploy-lab.yml`; dispatch with `gh api -X POST repos/kalikeefbiz/Hood-Hero-Lab/actions/workflows/deploy-lab.yml/dispatches -f ref=main`.
- Tests: Vitest (453 passing), Playwright chromium-mobile (WebKit not available in the sandbox). 18 browser tests fail identically on unmodified `main`; they need their own cleanup pass.
- Art pipeline: headless Blender (`pip install bpy`), scripts in `art/strip/scripts/`, texture generation was inline Python and is not saved as a script yet.
- Art workflow going forward: owner draws a straight-on front view plus one angled view for each building, Claude builds it in Blender. Meshy is for organic things (characters, trees, trash bags, cars).

## After the wiring
1. ~~One rigged, animated character so the street has life~~ (Quanny, done).
2. More strips with the same pipeline.
3. Optional cleanup: feedback-tool bug, the 18 old browser tests, a scheduled task that turns feedback issues into PRs (no auto-merge).
