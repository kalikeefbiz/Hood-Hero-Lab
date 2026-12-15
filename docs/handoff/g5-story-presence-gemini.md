# G5: story-critical NPC presence outside the Reservoir (for Gemini)

**Released by the owner's request of 2026-12-15** (audit: `docs/audits/MAIN_AUDIT_2026-12-15.md`). One deliverable.
Gemini's lane only: `src/sim/**` and its tests. No edits to `src/strip/**`, `src/city/**`, `src/content/**` or assets.

## Why
Codex's D3 (#187) makes The Chains the normal opening again. The engine needs **verified presence** of Mega to run
his request (`docs/WEEK_1_PRESENTATION_CONTRACTS.md` on the D3 branch). Mega's home is `south`, but the live city
only hydrates characters whose home matches the nav map's hood (`src/sim/population.ts`, filter on `c.home === hood`,
hood = `reservoir`). So nobody can meet Mega in the walkable city, and D3 is held until that is fixed.

## What to build
1. Hydrate story-critical characters from other districts into the live `LivingBlockSim`, starting with Mega, using
   the existing three-district nav graph from G2. Keep the Reservoir population exactly as it is.
2. Give Mega a routine at real Southside anchors that already exist in `src/strip/cityMap.ts` / `navMap.ts`, chosen
   from canon (`docs/CANON_BIBLE.md`). Do not invent addresses. If an anchor is missing, list it (id, district,
   what it's for) in your PR for Claude; ENV-4 (Southside/Rio households and gathering spots) is Claude's and is on hold.
3. `peopleHere` / `presence.peopleAt(...)` reports Mega at those anchors when he is physically there, so the host can
   pass him to `queryLocation` / `queryStreetConversation` unchanged.
4. Off-view continuity and save/restore work for him like for Reservoir NPCs (your C2/G2 persistence checks).

## Done when
- Vitest: a test that a fresh campaign's sim places Mega at a Southside anchor and `peopleAt` returns him there, and
  that the Reservoir roster and its counts are unchanged. Whole `npm test` green, `tsc` clean.
- The G2 stress suite still passes; `?dev` Nav Health shows Mega's district occupancy.
- PR from `gemini/g5-story-presence` with the tracker row updated. Claude reviews, then integrates it with D3 and
  sends the owner the iPhone link.

## Out of scope
Other Southside/Rio characters (list what it would take, don't build it), new anchors, rendering Mega's model
(Claude), any change to how the engine settles The Chains (Codex).

## Next after G5
G3, combat-behaviour integration review (already queued in the tracker).
