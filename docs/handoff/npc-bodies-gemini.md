# Gemini: NPC bodies, civilians and simulation sign-off

> **Status 2026-12-08 (AGENTS.md 000): narrowed to G1.** Gemini's active deliverable is **G1, finishing the canonical body library**: outstanding foundation validation, reconciling the female master body PR #124 with the library already on main (Body female v1 reached main inside #138), documenting shared-clip compatibility, and listing duplicated assets or clips for later optimization. No new bodies, likenesses or civilians outside G1, and no separate character pipeline. Simulation sign-off on the moved map is **G2**, queued until Claude's geography correction (C2) is on main. Tracker: `docs/INTEGRATION_MAP.md`.

> **2026-12-09: likeness work has one process.** The owner lifted the 00J likeness hold. When Vesper releases a character to Gemini (tracker item G4), build it with `docs/character-foundation/CHARACTER_LIKENESS_PROCESS.md` and its driver, `art/pipeline/character/build_character.py`, keeping its route and its acceptance standard. Fix the defects you meet yourself, in the step that causes them, and list each fix in your PR. Until that release, nothing below starts a likeness.

**Written 2026-12-07 by Claude, on the owner's instruction.** Your work only. Read `AGENTS.md` 00C and 00J, then `docs/character-foundation/NPC_BODY_LIBRARY.md` (the shared spec, gates and delivery layout) and `docs/character-foundation/NEW_CHARACTER_PROCESS.md`.

## Where you stand

- **PR #124, `body-female-v1`:** this is the proof that the process works for a second body. `check-skeleton.ts` prints PASS on its GLB (Claude re-ran it). It stays a draft until the owner has seen it on his iPhone; Claude will build that preview. Don't wait for it: take its pipeline from your branch and carry on.
- **PR #120, the five civilians:** do not merge it and do not add to it. Claude ran `check-skeleton.ts` on `civ-southside-m-01`: it fails (81 of 82 core bones missing, 35 auxiliary bones without a category prefix, root scale animated in all three clips). The five share one Rigify rig, so expect the same on the other four. They predate the canonical skeleton (00C, 2026-12-06), not your fault. The meshes and the 150 Meshy credits are not wasted: Task B re-rigs them.
- Your Season 1 simulation audit still needs your acknowledgement (`docs/GEMINI_SEASON_1_AUDIT.md`).

## Task A: Batch A of the body library (5 bodies, no Meshy credits)

Build, in this order, the five bodies marked **A** in the library table:

1. `body-male-young-lean-v1`
2. `body-male-young-athletic-v1`
3. `body-female-young-v1`
4. `body-female-adult-heavy-v1`
5. `body-female-older-v1`

Follow the library's delivery layout and gates exactly. One PR from `gemini/npc-bodies-batch-a`, branched from the latest `main`, changing only `art/incoming/<id>/`. If a body can't hit its target height or proportions with the MPFB sliders alone, say so and stop on that body; don't add shape keys or touch the skeleton.

**Stop after body 1** and open the PR as a draft with its gate output and a plain-words description of the previews. Claude reviews body 1 and answers on the PR. Start bodies 2 to 5 on that answer; if you know what to fix and the fix doesn't change the process, you may start them in the same branch meanwhile.

## Task B: re-rig the five civilians on the canonical skeleton (wait for Claude's "go" on PR #120)

Claude will ask the owner whether the five looks are approved and post "go" or "hold" on #120. On "go":

- Fit the canonical `GameRig` to each existing Meshy mesh, as `docs/CHARACTER_PIPELINE.md` step 3 describes. **No new Meshy tasks.**
- Drop your own Idle/Walk/Run. Take the shared library clips (Idle, Walk, Run at least); scale the `pelvis` location keys by pelvis height ÷ 0.902 m (`CHARACTER_PIPELINE.md` step 4).
- Fix `civ-reservoir-f-01`'s stretched ankle strand and `civ-southside-m-01`'s four face specks (your own #120 notes) before delivering.
- Same folders as now, new PR `gemini/civilians-canonical`. Both `check-character.mjs` and `check-skeleton.ts` must print PASS, and the three.js review sheets must be regenerated from the new GLBs.
- The `civ-*` ids are provisional; keep them. These are background-population models, not canonical characters. Don't invent canonical ids or character records.

On "hold": do nothing on #120 and say so in a comment.

## Task C: simulation sign-off (small, do it while a render or export runs)

Read `docs/GEMINI_SEASON_1_AUDIT.md` against what your merged PRs #111, #112 and #113 delivered. Add a short section to that file: for each of its five implementation-order items, mark **done** (with the PR or test), **partly done** (what is missing) or **not started**, and flag anything that needs a decision from Codex or Claude. Docs only, branch `gemini/season-1-audit-ack`. Don't change `src/**`.

## Not yours

- Likeness, clothing, hair, textures and tattoos.
- Editing, deleting or "fixing" `body-male-v1`, the MC, or any file outside `art/incoming/<id>/` and the one audit doc in Task C.
- Registering anything in `characterAssets.ts` or `public/assets/**`. Claude integrates deliveries.
- Meshy spending of any kind without a quoted cost and the owner's approval.

## Handback

Each PR ends with the gate outputs, the previews, the plain-words review of what you see, the files changed and **ready for Claude review**. Claude reviews, integrates the body into the city and sends the owner a playable preview. A PR with no preview behind it is not finished from the owner's side.
