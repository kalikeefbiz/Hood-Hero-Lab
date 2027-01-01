# Astra: what's next

From the owner's orders and Vesper's audit, 2026-12-31. Three jobs, in this order. The facts below are there to save you digging.

## 1. Finish the precinct PR (#313), then stop for the owner

**Done.** The owner lifted the hold on 2027-01-01. Claude merged it with a lighter cruiser ([how](../../art/scpd/README.md)). The notes below are history.

Hood-Hero-Lab [#313](https://github.com/kalikeefbiz/Hood-Hero-Lab/pull/313) and its wardrobe half, BHLab [#67](https://github.com/kalikeefbiz/BHLab/pull/67), are on hold. The owner saw problems in the work log and wants to settle them before anything is merged.

- **The baked-down cruiser comes out.** The owner does not want it in the game from any PR. #313 replaces `public/assets/models/police-cruiser.glb` with a reduced copy for the old board. Put that file back as it is on `main`, and take the step that makes it (`board_lod.py`) out of the cruiser build. The board is frozen.
- **The full quality cruiser stays.** `police-cruiser-214.glb` in #313 is the owner's file, byte for byte.
- **#311 does part of the same job.** It puts that same file on the arrest ride, and its test fails if the file is ever swapped for a reduced copy. Bring that test into #313 (`src/tests/policeCruiser.test.ts`). Then #313 covers everything and Claude closes #311. #306 is already inside #313.
- Bring the branch up to `main` (#314 to #319 came after it), and check the ride, booking, cells and release again.
- Fix what the owner lists. Claude reviews and merges after the owner says yes.

## 2. Clean music (sound, stage 1)

The owner hears the same world sounds at the same point in the music every time. They want music that is only music, with the world's sounds coming from the world.

- The five songs are in `public/assets/sound/`. Listen to each with City and Chatter at 0. Replace any that has voices, crowd, street or world sounds in it. Keep clean stems for adaptive music later.
- `src/strip/sound/street.ts` starts the train, ball, grill, garage, bell and port at fixed times, 0.5 to 2 seconds after the sound comes on (`trainAt`, `ballAt`, `grillAt`, `garageAt`, `bellAt`, `portAt`). That lines them up with the top of the song. Drive them from what is really there.
- It works when, with City and Chatter at 0, only music plays, and over several playthroughs no world sound lands at the same point in a song.
- The later stages wait: 3D world sounds and chatter with priorities, living ambience, adaptive music.

If you have already started this one, finish it before job 3.

## 3. Investigations and detectives (CCJ-02D)

Detectives connect reports, witnesses and evidence to suspects. Cases become actionable, get resolved or go cold. It is the next stage in [your CCJ plan](vesper-ccj.md), and it can start from `main` without waiting for #313.

What exists to build on:

- Reports already keep the true participants apart from the known suspects, with witnesses and how the call came in (`src/systems/PoliceState.ts`). Ten of the 24 units are detectives (one per hood per shift), used today only as reserve patrol.
- The owner's answers on free roam: consequences come from circumstances, and everybody has real ones. Somebody the player beat or shot in front of people is exactly what should come back around.
- Fights, guns and the get-back are live in every hood since #319 (`src/systems/StreetFights.ts`, `StreetGuns.ts`, `src/strip/story/street.ts`). Those feed you events. Claude keeps those files.
- Gemini is starting situations between people without the player, and will keep who was there and who could see it.
- The player can learn about a case the way a person would: a detective asking around, a card left at the door, somebody saying their name came up. Hidden case state stays off the screen.
- In #313 the precinct has interview rooms and an evidence room with nothing to do in them yet. They are the natural place for this once it is merged.

A first version worth playing: do something in front of witnesses, get away, and have it find you later because somebody talked. Do the same thing unseen, and nothing comes.

Specialized units (02E), red zones and legislation follow after that.

## How it comes back

One PR per job, with a link that plays it. The test phone is an old iPhone in Safari. Claude reviews and merges.
