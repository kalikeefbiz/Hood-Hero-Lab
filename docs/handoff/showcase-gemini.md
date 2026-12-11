# Gemini: how BlackHouse showcases work

**Written 2026-12-11 by Claude, on the owner's instruction.** It explains the process. It assigns no new build. Your active item stays G4 (`npc-likeness-gemini.md`).

**Status: proposed.** The showcase page itself is not built yet. Building it, and making it shared by every BlackHouse game, waits on Vesper (`docs/questions/SHOWCASE_STANDARD_FOR_VESPER.md`). What you can do today is in "Your part".

## What a showcase is

A showcase is one link that shows one finished piece of work outside the game, for example a character, an animation set or a building. It opens on a phone. Anyone can see the work as it ships without playing to find it.

A showcase is not the Character Lab. Each piece of work passes three stages in order:

| Stage | What happens | Where |
| --- | --- | --- |
| 1. Built | The work is made by its pipeline. | For characters: `CHARACTER_LIKENESS_PROCESS.md` |
| 2. Validated | The work is measured and tested. The owner reviews the report. | `character-lab.html`, `docs/CHARACTER_LAB.md` |
| 3. Showcased | The work is presented cleanly, with no test tools on screen. | The showcase page (not built yet) |

**Only work that passed stage 2 is showcased.** A showcase never hides a FAIL. It links to the Lab report.

## The standard (what every showcase has)

1. **Same loader as the game.** The page loads the work through the game's own loader, materials and skinning, as the Lab does. What people see is what ships.
2. **One manifest entry per showcase.** Adding a showcase means adding one entry, not writing a page.
3. **Fixed layout, mobile first:**
   - a title card: name, game, the agent who made it, the date and the build commit;
   - the work itself, with orbit and a slow turntable;
   - a playlist of its clips (idle, walk, run and so on);
   - two or three lighting presets;
   - a "how it was made" note: the pipeline, the inputs and the Lab verdict;
   - credits.
4. **Read-only.** It never edits an asset, never touches saves and never runs gameplay.
5. **Shareable.** `?id=<showcase id>` opens straight to that piece.

## The manifest entry

This is a draft. Claude finalizes it when the page is built.

```json
{
  "id": "hood-hero.dizzy",
  "game": "hood-hero",
  "kind": "character",
  "title": "Dizzy, Gabriel's Angels",
  "madeBy": "gemini",
  "asset": "dizzy",
  "clips": ["idle", "walk", "run"],
  "cameras": [{ "name": "Full", "dir": [0, 0.1, 1] }, { "name": "Face", "dir": [0, 0, 1], "bone": "head" }],
  "caption": "One or two plain sentences on who this is and what was made.",
  "howMade": "Likeness pipeline: library body female-adult, Meshy head graft, wardrobe garments.",
  "labReport": "docs/character-lab/reports/dizzy.json",
  "credits": ["Reference: owner", "Build: Gemini", "Integration: Claude"]
}
```

- **Fields:**
  - `kind` is one of `character`, `animation`, `prop`, `building` or `scene`. NPC behaviour (your simulation) is a later kind; it needs a recorded scenario the page can replay, and is not designed yet.
  - `asset` is the game's own id. The game's adapter resolves it, so the entry carries no file paths.

## How it works across BlackHouse games

The page is split in two:
- **Core:** game-agnostic. It covers the layout, orbit, playlist, lighting and the manifest reader, and uses only three.js.
- **Adapter:** one per game. It knows how that game loads its assets, and resolves `asset` ids.

A new game needs only an adapter and its manifest entries. The Character Lab already has most of this shape:
- `measure.ts`, `rig.ts`, `suite.ts` and `report.ts` are plain three.js and portable to any humanoid character;
- `characterLab.ts` (it uses Hood Hero's `Avatar`) and `characters.ts` (Hood Hero's registry) are the Hood Hero adapter.

## Your part

**Now:**
- Know the order: built, then validated, then showcased.
- Each character you deliver goes through the Character Lab before production (AGENTS.md 000, `docs/CHARACTER_LAB.md`).
- Each delivery says, in its README, which clips and camera angles best show the character. That is enough for Claude to write its showcase entry later.

**Once Vesper releases the showcase standard:**
- Put a `showcase.json` (the entry above) in your delivery folder, `art/incoming/<id>/`.
- Claude reviews it and registers it.

**Don't:**
- build a showcase page;
- edit `src/**` or `public/assets/**`;
- start a shared cross-game package.

Those stay with Claude and wait for Vesper (AGENTS.md 000 and 00C).
