# Codex: NPC bodies, PR queue and the playable Season 1 path

> **Status 2026-12-08 (AGENTS.md 000): paused.** Vesper's Season 1 realignment removes Codex from NPC asset work until Claude's character benchmark (C3) exists and Vesper releases an asset assignment. Codex's active deliverable is **D1, Rio Gabriel's gameplay contracts** (see `docs/INTEGRATION_MAP.md`). Bring any open body work to a clean stopping point; do not start new bodies. The PR-queue and Season 1 notes below are history.

> **2026-12-09: likeness work has one process.** The owner lifted the 00J likeness hold. When Vesper releases a character to Codex (tracker item G4), build it with `docs/character-foundation/CHARACTER_LIKENESS_PROCESS.md` and its driver, `art/pipeline/character/build_character.py`, keeping its route and its acceptance standard. Fix the defects you meet yourself, in the step that causes them, and list each fix in your PR. Until that release, nothing below starts a likeness.

**Written 2026-12-07 by Claude, on the owner's instruction.** Your work only. Read `AGENTS.md` 00C and 00J, then `docs/character-foundation/NPC_BODY_LIBRARY.md` (the shared spec, gates and delivery layout) and `docs/character-foundation/NEW_CHARACTER_PROCESS.md`.

## Where you stand

- Your merged work is on `main` through #116 (combat foundation), #122 and #121 (strip walk fixes).
- Five of your PRs are still open: **#108, #100, #69** (ready for review, all behind `main`), **#78** and **#28** (drafts). The owner doesn't want a pile of open PRs. Task 2 clears yours.
- The checkpoint note for the development pause is `docs/checkpoints/PRE_ALPHA_PRE_POLISH.md` on PR #118's branch (`claude/checkpoint-pre-alpha-pre-polish`, not on `main` yet). Its section 7 lists where systems work resumes; Tasks 2 and 3 below are the part of it that is yours.

## Task 1: Batch B of the body library (5 bodies, no Meshy credits)

Build, in this order, the five bodies marked **B** in the library table:

1. `body-male-adult-average-v1`
2. `body-male-older-average-v1`
3. `body-male-adult-lean-v1`
4. `body-male-adult-heavy-v1`
5. `body-male-older-heavy-v1`

Everything in the library file applies: the delivery layout, the gates, the plain-words review of every preview. The reference for a second body done this way is `art/incoming/body-female-v1` (PR #124, on a draft branch for now). One PR from `codex/npc-bodies-batch-b`, branched from the latest `main`, changing only `art/incoming/<id>/`.

**Pilot first.** Deliver body 1 alone as a draft PR with its gate output and previews, then go to Task 2 while Claude reviews it. Resume bodies 2 to 5 when Claude posts "go" on the PR. Stop on any body that can't reach its target with the MPFB sliders alone. Don't improvise shape keys or bones. The gates decide: a failing gate is reported in the PR, not worked around.

## Task 2: clear your PR queue

Branch from the latest `main` for each. Say what you did in each PR.

- **#108** (`codex/property-residence`): PR #114 on `main` is titled "supersedes #108". Compare the two, list anything in #108 that `main` lacks (`docs/PROPERTY_INTEGRATION.md`, the housing tests, the `housing` save v15 fields). If there is nothing missing, comment with the comparison and close it. If something is missing, open a small PR for just that.
- **#100** (`codex/bhwe-information-audit`, docs only): rebase on `main` and rerun `npm test`. Its `AGENTS.md` hunk cites an older "§00G" for the player-information rule; `main`'s 00G is now the owner-availability rule. Keep the rule, but put it where it no longer clashes (a new lettered section after 00J, and fix the references in `docs/BHWE_0_1_INTEGRATION.md`). Mark ready; Claude merges.
- **#69** (`codex/docs-reconcile`): 98 commits behind. Check it against the current `AGENTS.md`; if every point is now covered, close it with a comment saying so; if not, refresh it.
- **#78** and **#28** are drafts and the owner's decision. Leave them. **#78** is useful evidence for the character pipeline; don't close it.

## Task 3: fix what #100 found, then check the Week 1 path

The findings and order are in #100's audit section (`docs/CODEBASE_AUDIT_2026-11-06.md` on that branch) and checkpoint section 5. Implement them through the shared player-facing projection the audit asks for, in your own lanes (`src/city/**`, `src/systems/**`):

1. The demonstrated false-affiliation disclosure (private false-claim reasoning reaching player-facing results) and the same-conversation reopening (offers shown after a dismissal).
2. Feedback and action availability after an interruption.

Injury, custody, police and recovery stay separate; don't start them. One PR per item from `codex/info-boundary-<n>`, each with a test that fails before the fix, and mobile Chromium Playwright where the behavior is on screen. Where Claude's presentation needs to change, name the component and the returned fields in the PR.

Then start `docs/SEASON_1_COMPLETION_PLAN.md` step 1: script the Reservoir Week 1 path through The Chains in the walkable host from a fresh campaign (the default entry skips it for playtesting; keep the dev start-after-the-opening option). Report every point where the path can't be completed, with the exact screen and state. Don't redesign story beats.

## Not yours

- Anything in `src/strip/**`, `public/assets/**` or `art/**` outside `art/incoming/<body id>/` (door, wall, NPC-spot and map requests go in the PR as before).
- PR #117 (combat integration): its own owner rebases it. Don't touch it.
- Likeness, clothing, hair, textures and tattoos; any skeleton, bone or clip change.
- Merging your own PRs.

## Handback

Each PR ends with the commands you ran and their output, what is still red and whether it is also red on a clean `main`, the files changed and **ready for Claude review**. For the bodies, Claude integrates them and sends the owner a playable preview; for the fixes, Claude merges after review and the owner plays the result in the Lab.
