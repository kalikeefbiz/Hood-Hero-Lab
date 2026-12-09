# Checkpoint: `pre-alpha-pre-polish`

> **Historical record, not current direction.** Preserved from PR #118 (closed 2026-12-09, branch `claude/checkpoint-pre-alpha-pre-polish` kept) on Vesper's instruction of 2026-12-08. Its PR queue, "polish pause" and resume steps are superseded: current direction is `AGENTS.md` 000 and the tracker in `docs/INTEGRATION_MAP.md`. PR #118's `AGENTS.md` edits were not carried over.

**Recorded:** 2026-12-04 (Pacific) by Claude, on owner instruction.
**Tag:** `pre-alpha-pre-polish`
**Commit:** `514cb5bc15172913d6d3d4d13f3cc7efc939b45d` on `main`, "Merge pull request #116 from kalikeefbiz/codex/ccj-01a-combat" (2026-12-04 12:11 PST)
**Live Lab at this commit:** https://kalikeefbiz.github.io/Hood-Hero-Lab/

## Why this checkpoint exists

The owner is pausing **systems development** for a few days to work on **visual quality, character assets and presentation**. This file records where systems work stood at the pause, so it can resume from a known point instead of from memory.

This is a documentation and version-control checkpoint only. When it was made, nothing was fixed, implemented, refactored, merged, closed or audited. Everything below comes from the repository, its open PRs and issues, and the existing docs, as found at the tagged commit. Branch and PR states are as of 2026-12-04 ~17:15 PST.

## 1. What is on `main` at the tag

The last systems work merged before the pause, newest first:

| PR | Branch | What landed | Merged (UTC) |
| --- | --- | --- | --- |
| #116 | `codex/ccj-01a-combat` | CCJ-01A authoritative combat foundation (`src/systems/Combat.ts`, contract in `docs/CCJ_01_INTEGRATION.md`) | 12-04 20:11 |
| #115 | `claude/bhwe-live-host` | BHWE live host: news panel, NPC proposal hand-off, Quanny's meeting place | 12-04 05:07 |
| #113 | `gemini/bhwe-phase2-gameplay-integration` | BHWE Phase 2: persisted faction warfare, Station Incident, three-channel information projections, ActionEngine autonomous resolution | 12-04 05:07 |
| #112 | `gemini/bhwe-simulation-alignment` | BHWE Phase 1 canon alignment: Ty Ty, Mookie, Steward, faction politics, information propagation | 12-04 05:07 |
| #111 | `gemini/character-agency-phase1` | BHWE Phase 1: character personality, two-controller autonomy, territorial awareness | 12-04 05:06 |
| #114, #109 | `claude/southside-review-fixes-34smut` | BHWE Property & Residence: registry, rowhouse units, approved prices, rent, warning and eviction, losable ownership | 12-04 03:57 |
| #110 | `codex/canon-bible` | Consolidated owner-approved canon (`docs/CANON_BIBLE.md`) and aligned BHWE starting records | 12-03 22:45 |
| #104, #105 | `claude/southside-stage1`, `codex/southside-location-api` | Southside streets, landmarks, homes and shops, resolved through the city location API | 12-02 |

Standing architecture and ownership are unchanged: `AGENTS.md` sections 00 to 00H, `docs/BHWE_0_1_INTEGRATION.md`.

## 2. Open pull requests

| PR | Branch | Owner | State at the pause | What it needs when systems work resumes |
| --- | --- | --- | --- | --- |
| **#117** | `neon/ccj-01-combat-integration` | Neon (temporary CCJ-01 owner) | Open, ready for review. 1 commit ahead of `main`, 0 behind; GitHub reports it mergeable. Author reports 668/668 unit tests, build passing, 2/2 mobile Chromium combat specs. | Review against the BHWE boundaries, then merge, then an iPhone Safari playtest. **First item when systems resume.** |
| #108 | `codex/property-residence` | Codex | Open. Its housing scope was replaced by #114 (merged, titled "supersedes #108"). 1 ahead, 27 behind. | Confirm nothing in it is missing from `main`, then close it as superseded. |
| #100 | `codex/bhwe-information-audit` | Codex | Open, documentation only (BHWE player-information boundary, December 1 findings). 2 ahead, 41 behind. | Review and merge the documentation. It names the first implementation priorities (see section 5). |
| #69 | `codex/docs-reconcile` | Codex | Open, documentation only. 1 ahead, 98 behind; probably out of date. | Check it against the current `AGENTS.md`, then either refresh it or close it. |
| #78 | `codex/character-pipeline-v2-pilot` | Codex | Draft. A zero-cost character pipeline experiment (100STYLE motion, MPFB body). | Character-asset evidence. This may be useful **during** the polish pass. It is not systems work. |
| #28 | `codex/immersive-city-prototype` | Codex | Draft. The original direct-control Reservoir experiment; the walkable city has since replaced it. | Owner decision: probably close it as historical. |

## 3. Open issues

- **#107** BHWE property integration handoff for Claude and Gemini. Most of it shipped in #109 and #114. Close it once the remaining Gemini read contract (`queryGangWorld(state).housing`) is confirmed as consumed.
- **#32** Owner feedback (day 19): "This entire section will need to be redone with models that work." This is a visual issue that belongs to the polish pass.

## 4. Active branches with unmerged commits

The repository has 118 branches. Most are fully merged history (0 commits ahead of `main`). The branches below have commits that `main` does not have, counted by commit, not by content. Nobody checked whether each change already reached `main` another way.

**Recent and relevant:**

| Branch | Ahead / behind `main` | Content | Lane |
| --- | --- | --- | --- |
| `neon/ccj-01-combat-integration` | 1 / 0 | PR #117 (combat integration) | Systems |
| `claude/happy-planck-0k7i5r` | 7 / 0 | Places the Eastside (Rio Gabriel) in the walkable city, adds a main-menu-first city lifecycle with staged loading, and records Vesper's Eastside answers in the Canon Bible. **No PR open.** | Presentation (polish pass) |
| `gemini/eastside` | 3 / 38 | Gemini's Eastside streets 1–5 and the placement manifest (already merged into `claude/happy-planck-0k7i5r`) | Presentation |
| `claude/city-fixes` | 7 / 43 | Name tags, door-plus-person offers, card spacing, WebGL context recovery, strip spec timing | Presentation |
| `claude/conversation-portraits` | 2 / 44 | Authorized portraits in conversation and place cards | Presentation |
| `codex/property-reconciliation` | 2 / 27 | Housing reconciliation against registered properties | Systems (check against #114) |
| `codex/property-residence` | 1 / 27 | PR #108 | Systems |
| `codex/bhwe-information-audit` | 2 / 41 | PR #100 | Systems docs |
| `claude/eastside-brief-ids`, `claude/eastside-brief-refs`, `claude/eastside-preview`, `claude/neighborhood-briefs` | 1 / ~40 each | Same-named PRs #99–#103 were merged; the extra commit is probably the merge itself | Docs |
| `codex/southside-location-api` | 1 / 38 | PR #105 was merged | Systems |
| `claude/hangout-anchors`, `codex/dec1-playtest-corrections` | 1 / 54 | December 1 playtest items | Mixed |

**Character and wardrobe work, late November (relevant to the polish pass):** `claude/wardrobe-benchmark` (8 ahead), `codex/wardrobe-benchmark` (5), `codex/male-wardrobe-round5` (4), `codex/male-wardrobe-catalog` (2), `codex/male-starter-outfit` (1), `gemini/protagonist-male-round5` (4), `gemini/male-protagonist-production` (4), `gemini/protagonist-male-round4` (1), `claude/protagonist-faces-03-05` (1), `claude/pbr-character-pipeline` (1), `claude/character-review-tool` (1), `codex/character-pipeline-v2-pilot` (3, PR #78).

**Older branches with unmerged commits (behind `main` by 90 to 310 commits; probably obsolete):** `art/reservoir-approved-characters`, `canon/westside-reservoir-v1`, `claude/character-pipeline`, `claude/character-pipeline-skills`, `claude/character-review-handoff`, `claude/dirty-money`, `claude/keep-weathered-house`, `claude/lab-save-rules`, `claude/pipeline-known-issues`, `claude/reservoir-anchors`, `claude/sweet-carson-4ixdep`, `codex/collaboration-rules`, `codex/docs-reconcile`, `codex/immersive-city-prototype`, `codex/remove-reservoir-house-showcase`, `docs/claude-player-controller-ownership`, `docs/three-agent-ownership-contract`, `gemini/integration-corrections`. `feedback-shots` is an orphan branch holding feedback screenshots; it has no shared history with `main`.

Nothing was deleted or closed. Clean up branches only on a separate instruction.

## 5. Unfinished systems work

**Combat (CCJ-01).** The foundation (#116) is on `main`. The playable integration (#117) is open. Its stated limitations: WebKit and mobile end-to-end tests weren't run, because the container's WebKit doesn't match Playwright's; the weapon is a procedural Law-19 mesh; combat poses are additive upper-body layers. A handgun GLB and dedicated combat clips are still needed. Those are character and asset work, so they can be produced during the polish pass.

**BHWE information boundary (#100).** These are documented, not fixed. Priority 1: the player can see a private false-affiliation claim, and a dismissed conversation reopens in the same exchange. Priority 2: feedback and action availability after an interruption. Injury, custody, police and recovery consequences are tracked separately.

**Season 1 completion** (`docs/SEASON_1_COMPLETION_PLAN.md`, dependency order). Phase 2 (#113) merged the Station Incident and the three-channel information projections. Steps still described as open in the plan:
1. Validate the Reservoir Week 1 path in the walkable host. The default entry still skips The Chains for playtesting; keep the post-opening dev entry.
2. Agree the world event and faction contracts (once-only settlement, faction-pair transitions). Some legacy enemy lists still feed threat and access logic.
3. Information and Week 2: check what #113 delivered against this step before building more.
4. Studio and Week 3: blocked on the studio venue (owner question).
5. Cast interactions and Week 4: a collective Hero/Steward interaction review, a recruitment evidence design beyond repeated socializing, and the Season 1 completion predicate.
6. Season 1 acceptance run on mobile from a fresh origin.

The plan also says Gemini has not acknowledged its Season 1 audit (`docs/GEMINI_SEASON_1_AUDIT.md`).

**Property.** Owner decisions are recorded in `docs/questions/HOUSING_FOR_VESPER.md` (answered 2026-12-04), and the work shipped in #114. Foreclosure, seizure and sale mechanics are explicitly deferred to a later pass.

## 6. Known issues and open owner questions

- **Open owner questions** (`docs/questions/`, none marked answered): `STUDIO_VENUE.md` (blocks Week 3), `SOUTHSIDE_ROOTS.md`, `TY_TY_RESIDENCE.md` (the map still houses unaffiliated Ty Ty in a Blocc Boys bando, `res-home-15`), and `HOMES_FOR_VESPER.md` (marked open; `HOUSING_FOR_VESPER.md` may have answered parts of it). `CANON_REVIEW.md` is resolved.
- Combat's known limitations (section 5).
- The information-boundary defects listed in #100 (section 5).
- Issue #32 (a visual section needs redoing with working models).
- The default walkable entry skips The Chains (intentional for playtesting; Season 1 needs the real opening validated).
- Real iPhone Safari verification is outstanding for the combat work.

## 7. Where systems development resumes

When the owner ends the polish pause, start here, in this order:

1. **Fetch fresh `main` and compare it with this tag** (`git diff pre-alpha-pre-polish..main`). The polish pass will have changed presentation files (`src/strip/**`, `public/assets/**`, `art/**`). Systems branches must integrate those changes before they merge.
2. **Land CCJ-01: PR #117.** Rebase it onto the post-polish `main`. Review it against the `docs/CCJ_01_INTEGRATION.md` and BHWE boundaries. Merge it, then playtest combat on iPhone Safari. Wire in any handgun GLB or combat clips produced during the polish pass in place of the procedural placeholders.
3. **Clean up the PR queue:** merge #100 (docs), close #108 as superseded by #114 once confirmed, then refresh or close #69. The owner decides on #28 and #78.
4. **Fix the #100 information-boundary items** (false-affiliation disclosure and same-conversation reopening first, then feedback after an interruption). Owner: Codex, with Claude on presentation.
5. **Continue Season 1** from `docs/SEASON_1_COMPLETION_PLAN.md`, step 1 (Week 1 opening validation in the walkable host). Then check what #113 already delivered for steps 2–3 before building more. Get answers to the studio-venue and Ty Ty questions before steps 4–5.

Ownership for all of this follows `AGENTS.md` 00A–00H, plus the temporary Neon authorization for CCJ-01.
