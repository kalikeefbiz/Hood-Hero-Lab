# Astra: city sound pass

From Keith, 2026-12-25 (Pacific): "I wanna let Astra do a sound pass add authentic city ambience, background chatter, hood hero music."

**The ask:**

1. **Authentic city ambience**
2. **Background chatter**
3. **Hood Hero music**

How it sounds and how it's built are your call. The rest of this page is only what the repo has today, so you don't have to dig for it. None of it is a rule.

## What makes sound today

Only Cruise night. `src/strip/story/groove.ts` makes a four-bar lowrider groove, the car's hydraulics and crowd cheers in code with Web Audio. It opens its own `AudioContext` when the ride starts and closes it after. Play it at `strip.html?sandbox&cruise`.

Everything else is silent: streets, people, footsteps, shops, gunshots, the opening and the menus. The repo has no audio files, no shared audio code, and no volume or mute control.

## The places

World coordinates are in `src/strip/cityGeography.json`. `districtAt(x, z)` in `src/strip/districts.ts` says which one the player is in.

| Area | Character, from `docs/CANON_BIBLE.md` |
| --- | --- |
| The Reservoir (west) | Detroit/Flint influence, family homes, patched storefronts, industrial remnants, water tower, elevated rail over Kirkwood St |
| Southside, South-West, South-East | Chicago-inspired housing projects, church, community center, court |
| Rio Gabriel (east) | Latino community, lowrider culture, taqueria, auto repair, San Gabriel Mission |
| The Nawf (north) | Bronx-inspired elevated rail and bodegas, Afro-Latino and Black cultural influences, street market |
| Downtown (center) | Commercial and political center, towers, docks, strong police presence |

## Where things are in the code

- **Frame loop and startup:** `src/strip/city.ts`. `walk.api.player()` gives the player's position.
- **Time:** `session.time` has `minuteOfDay` and `isDaytime`. The city has two looks, dusk and night.
- **Named people:** `src/strip/living.ts`. Hangout spots, with positions, are `GATHERING_SPOTS` in `src/strip/cityMap.ts`.
- **Passersby:** `src/strip/crowd.ts`, 8 to 60 people around the player, none in Downtown. They run from fights.
- **Doors and storefronts:** `DOORS` and `STOREFRONTS` in `src/strip/cityMap.ts`. Lil Jay's is a walk-in store (`src/strip/interiors/`, `docs/INTERIORS.md`).
- **Gunshots:** the visual effects are in `src/strip/weaponVisuals.ts`.

## Music in the story

Mega is a rapper whose music is taking off. Week 3 takes the player to a Downtown studio with him (`docs/design/SEASON_1.md`). There is no recorded song or voice for him yet.

## How iPhone Safari treats sound

Keith plays on an iPhone, in Safari.

- Sound can only start from a tap. `groove.ts` shows one way that works, including pausing when the page is hidden.
- Decoded audio is held uncompressed: roughly 11 MB per minute in mono, 22 MB in stereo, however small the file is. The page has run out of memory on Keith's phone before (`docs/handoff/mc-mobile-memory.md`).
- The phone's silent switch mutes Web Audio by default.

## Seeing it live

A push to `main` publishes to https://kalikeefbiz.github.io/Hood-Hero-Lab/strip.html. Adding `?sandbox` plays without touching the save.
