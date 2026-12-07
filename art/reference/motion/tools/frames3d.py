# Per-frame 3D landmarks from a synced side + front pose track (track_video.py output).
#   python frames3d.py tracks.json out.json
# Labels are the tracker's own. Frames where the side view's left/right may be swapped (the far limb is hidden)
# are flagged by comparing joint heights with the front view and continuity; they are not rewritten.
# Axes: Blender (+X walker's left, -Y forward, +Z up); units: the walker's hip height; X/Y from the pelvis
# centre; Z from the floor. Each frame keeps per-landmark visibility from both views.
import sys, json, numpy as np
src, out = sys.argv[1:3]
d = json.load(open(src))
F = [f for f in d["frames"] if f.get("side") and f.get("front")]
t = np.array([f["t"] for f in F])
Sv = np.array([f["side"] for f in F]); Fv = np.array([f["front"] for f in F])
S = Sv[:, :, :2].copy(); Fr = Fv[:, :, :2]
ARM = [(13, 14), (15, 16), (17, 18), (19, 20), (21, 22)]; LEG = [(25, 26), (27, 28), (29, 30), (31, 32)]
swapped = np.zeros((len(F), 2), bool)
for i in range(len(F)):
    for li, limb in enumerate((ARM, LEG)):
        keep = sum(abs(S[i, a, 1] - Fr[i, a, 1]) + abs(S[i, b, 1] - Fr[i, b, 1]) for a, b in limb)
        swap = sum(abs(S[i, b, 1] - Fr[i, a, 1]) + abs(S[i, a, 1] - Fr[i, b, 1]) for a, b in limb)
        if i > 0:
            keep += 0.5 * sum(abs(S[i, a, 0] - S[i - 1, a, 0]) + abs(S[i, b, 0] - S[i - 1, b, 0]) for a, b in limb)
            swap += 0.5 * sum(abs(S[i, b, 0] - S[i - 1, a, 0]) + abs(S[i, a, 0] - S[i - 1, b, 0]) for a, b in limb)
        if swap < 0.8 * keep:
            swapped[i, li] = True
floor = np.percentile(np.r_[S[:, [29, 30, 31, 32], 1].ravel(), Fr[:, [29, 30, 31, 32], 1].ravel()], 97)
hip_px = floor - np.median((S[:, [23, 24], 1].mean(1) + Fr[:, [23, 24], 1].mean(1)) / 2)
P = np.zeros((len(F), 33, 3))
P[:, :, 0] = (Fr[:, :, 0] - Fr[:, [23, 24], 0].mean(1, keepdims=True)) / hip_px
P[:, :, 1] = -(S[:, :, 0] - S[:, [23, 24], 0].mean(1, keepdims=True)) / hip_px
P[:, :, 2] = (floor - (S[:, :, 1] + Fr[:, :, 1]) / 2) / hip_px
json.dump({"source": d["video"], "landmarks": "MediaPipe Pose (BlazePose) 33-point model, indices 0-32",
           "axes": "Blender: +X walker's left, -Y forward, +Z up; units: walker's hip height; X/Y from the pelvis centre, Z from the floor",
           "time": "seconds of reference time at 12 samples/s playback, as recorded (the reference is slow motion; retime from stride and speed)",
           "hip_height_px": round(float(hip_px), 1),
           "frames": [{"t": round(float(t[i]), 4), "side_labels_suspect": {"arms": bool(swapped[i, 0]), "legs": bool(swapped[i, 1])},
                       "points": np.round(P[i], 4).tolist(),
                       "vis_side": np.round(Sv[i, :, 2], 2).tolist(), "vis_front": np.round(Fv[i, :, 2], 2).tolist()} for i in range(len(F))]},
          open(out, "w"))
print("frames", len(F), "suspect arms/legs", swapped.sum(0).tolist())
