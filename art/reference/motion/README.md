# Motion reference data

Pose data measured from owner-supplied reference videos, kept for animating Hood Hero characters on the canonical skeleton (`docs/character-foundation/HUMANOID_SKELETON_STANDARD.md`).

**The videos are not in the repository.** They are screen recordings the owner supplied, and their copyright belongs to their makers. Only the measured joint positions are stored here.

## Sets

| Set | Source (owner upload, 2026-12-07) | What's here | Status |
| --- | --- | --- | --- |
| `walk-male-grid-v1/` | Male walker on a grid, side and front views in sync, slow motion (`ScreenRecording_12-06-2026_17-48-50`) | `tracks2d.json`, `frames3d.json`, `cycle.json` | **Used for Body V1's `Walk`** (urban style layer on top): `step3v_video_walk.py` |
| `walk-female-grid-v1/` | Female walker on a grid, side and front views in sync, slow motion (`ScreenRecording_12-06-2026_17-49-28`) | `tracks2d.json`, `frames3d.json`, `cycle_unvalidated.json` | **Saved for a future female body.** The frame-by-frame data is complete. The one-stride cycle did not reconstruct cleanly (below). |

The owner also supplied two reference videos that are not stored here:
- **A multi-view studio walk** (`17-47-31`). The walker moves across the frame and the front view is cropped, so it isn't clean enough to measure.
- **A street walk** (`17-51-51`). Handheld, with the camera angle changing. Used by eye as the feel of the urban style layer: upright, open chest, relaxed arms, a wider stance and a shoulder roll.

## Files

- **`tracks2d.json`:** the raw tracking. For every distinct video frame, the 33 MediaPipe Pose landmarks in each view: `[x px, y px, visibility]`. The left half of the video is the side view and the right half the front view. Times are at the reference's 12 samples per second of playback.
- **`frames3d.json`:** per-frame 3D, combined from both views.
  - **Axes:** Blender's (+X the walker's left, −Y forward, +Z up).
  - **Units:** the walker's hip height. X and Y are measured from the pelvis centre, Z from the floor.
  - **Visibility:** each view's visibility is kept per landmark.
  - **Suspect labels:** `side_labels_suspect` marks frames where the side view may have swapped left and right, because the far limb is hidden. Labels are never rewritten.
- **`cycle.json`:** one looping stride, phase 0 at the right heel strike.
  - **Near side:** the walker's right side faces the side camera, so it is the side that is measured.
  - **Far side:** the left side is the right side mirrored and shifted half a cycle (a symmetric gait).
  - **Smoothing:** a 6-harmonic periodic fit.

## Known limits

- **Slow motion.** The grid references play at about 0.4× real time. Clips are retimed from the stride and the game speed, never from the video clock.
- **Hidden legs.** In the front view the rear leg hides behind the front one, so its sideways position is unreliable. `step3v_video_walk.py` takes leg width from the frames where each foot is forward, and sets the step width to a natural value.
- **Foreshortening.** The forward foot is nearer the front camera and so looks wider apart than it is.
- **The female cycle.** Her near leg is mislabelled where the legs cross, so `cycle_unvalidated.json` has a leg out of phase. Before using it on a female body:
  1. rebuild the cycle from `frames3d.json` with the suspect frames excluded;
  2. check it against the reference by eye, as the male cycle was checked (stick figures against the video frames).

## Tools (`tools/`)

Python 3 with `mediapipe`, `opencv-python-headless` and `numpy`. MediaPipe also needs the system `libegl1` and `libgles2`, and the model `pose_landmarker_heavy.task` from Google's MediaPipe model storage.

```
python track_video.py video.mov pose_landmarker_heavy.task tracks.json
python frames3d.py tracks.json frames3d.json
python recon_cycle.py tracks.json cycle.json <label> <t_lo> <t_hi> <samples> <period_min> <period_max>
```

`recon_cycle.py` searches for the stride inside `[t_lo, t_hi]` (playback seconds) whose near-side pose closes best, with a period between `period_min` and `period_max`. For the male set: `0.0 4.6 120 3.2 4.7`.
