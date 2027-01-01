# Listening to Stixx City

Start or continue a run in `strip.html`. In a sandbox, tap the street or the speaker once to start the sound. On iPhone, turn off Silent Mode and check media volume.

Open [Sound](screenshots/city-sound.jpg) with the speaker on the landing screen or beside the lighting switch in the city. Music, City and Chatter have separate levels. City includes footsteps, shops, weapons and the lowrider. **Mute all** keeps the three settings. **Next** skips a song or the quiet stretch between songs. Music eases down for conversations, reading and combat. During a round of Cruise night, Reggie's original groove takes over.

## Listening route

Use these paths on a Lab build. Each opens a throwaway campaign. The songs below are the opening choices for each area. After a few seconds in a new district the music changes. If you stay, the player rotates through the other songs, leaving 15 to 29 seconds of street sound between them.

| Start at | First track | Listen for |
| --- | --- | --- |
| `strip.html?sandbox` | Water Tower | Piano, bass and a train passing above Kirkwood. Walk past people outside Lil Jay's, then turn the camera. |
| `strip.html?sandbox&store` | Water Tower | Walk through the door for the bell, muffled traffic and cooler hum. Step outside again. |
| `strip.html?sandbox&at=res-court-sideline` | Water Tower | A ball bouncing at Lot Court and a call from the sidelines when a group is there. |
| `strip.html?sandbox&at=south.church` | Back Street | Strings and a half-time beat around the church. The two Southside flanks share the track. |
| `strip.html?sandbox&at=rio.taqueria` | Cerveza Boulevard | Guitar, bass, a hot grill and tools at the garage down the street. |
| `strip.html?sandbox&district=station` | Nawf Ave | Horns, drums, the elevated line and passing traffic. |
| `strip.html?sandbox&district=downtown` | Glass & Steel | Keys and brass over the busy intersection. Head west to the fountain or north to the docks. |

Switch between dusk and night. Birds, shop work and basketball give way to insects and less frequent traffic. The mix follows lighting, including a manual override. The game chooses short lines from four anonymous voices when people are nearby. Solitary passersby and people running from trouble don't start conversations. These lines carry no quest information and give no named character a recorded voice.

For a phone check, lower Music to hear the street by itself, then restore it. Switch apps during a song and come back. Sound should stop in the background and resume on return or on the next tap if Safari requires it. Return to Menu to stop all sound. Mute there and enter again to try a silent run.

## Sound files and playback

The five original instrumentals, street sounds and incidental voices were generated for Hood Hero with Sound, then edited and mixed for this pass. Cruise night's existing four-bar Web Audio score stays in `story/groove.ts`. All playback is local to the Lab build. No external audio service runs in the game.

- `src/strip/sound/block.ts` maps real city fixtures and nearby people to the mix. `street.ts` updates position and levels up to ten times per second. Footfalls follow the walking rig. Shots follow confirmed muzzle flashes.
- `score.ts` streams one stereo MP3 at a time through the same media element. The score runs for just under seven minutes in total. `mixer.ts` owns the run's audio context, pauses for the background and the feedback overlay, and closes it on exit.
- `clips.ts` and `cues.json` play six looping beds, 26 effects and 32 lines from three mono files in `public/assets/sound/`. Offsets and lengths are in seconds. Keep the gaps and loop guards when repacking. The 24 kHz MP3s decode at 16 kHz for beds and voices and 24 kHz for effects. Together these buffers measured 15.1 MiB in mobile-emulated Chromium and WebKit. This excludes browser streaming buffers and the temporary Cruise groove.
- The menu loads no audio. Listening preferences use `blackhouse.hoodhero-lab.sound.v1` in local storage, written only when the listener changes a setting. Campaign data and the board are unchanged.

Run `npm test -- src/tests/citySound.test.ts` for placement, rotation and memory checks. After building, run `npm run test:e2e -- tests/strip-sound.spec.ts --workers=1` for playback on both mobile profiles. Set `PLAYWRIGHT_BASE_PATH` to the build's `VITE_BASE_PATH` if using a subpath. For a manual regression check, play `strip.html?sandbox&cruise` once with sound and once muted.

## Score isolation and world timing

Start with Music up, City and Chatter at zero. Tap into the city and use Next to hear the five records. No street bank should even download on this route. Turn City back up in place. The same song should continue.

- Near the elevated line a change in commuter counts cues a pass. Several passengers can share one train. A court needs an actual basketball reaching the bottom of a bounce.
- Grill and tools need somebody near the corresponding fixture during working hours. The church strikes on a daytime hour crossing. Docks use the crane radius and a 06:00–22:00 work window. Workers and port activity are approximations. The sim has no cooking, repair or vessel audio events.
- Pending cues expire away from the source. Start times and intervals vary independently of the player and score. An isolated coincidence remains possible.

- Every train stop counts as a place to hear one: the El's piers and the station house in each hood.

**The five songs are still open.** The owner hears world sounds in them at the same point every time. The mixes are unchanged, and nobody but the owner has listened to them. A YAMNet scan found no voices or street noise, but that doesn't clear them: with the game's own clips mixed into three of the songs as loud as the song itself, the scan still missed a voice, a car horn and a bouncing ball every time. What the spectrograms do rule out is a constant bed of street noise, because the sparse passages are silent between notes.

`listen/` plays each file by itself in a plain audio player, with no game code, and keeps the times of anything tapped. Settle which songs to replace from the owner's list.

Run `python scripts/sound/score_stems.py ../score-stems` with FFmpeg, NumPy and SciPy to render aligned 44.1 kHz stereo FLAC layers from the masters. Bass, harmony and percussion are separated estimates with some bleed. Sum all three at double gain for the original level. The exporter decodes and checks every sample against the master. Keep the files outside the mobile bundle.
