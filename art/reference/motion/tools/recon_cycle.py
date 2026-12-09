# One clean stride from a synced side+front reference, near side (the walker's right) measured, far side
# mirrored half a cycle later (symmetric gait). Output in Blender axes (+X walker's left, -Y forward, +Z up),
# units of hip height, in place, looping, N samples per cycle (phase 0 = right heel strike).
import sys, json, numpy as np
src, out, label, t_lo, t_hi = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]), float(sys.argv[5])
d = json.load(open(src)); F = [f for f in d["frames"] if f.get("side") and f.get("front")]
t = np.array([f["t"] for f in F]); S = np.array([f["side"] for f in F])[:, :, :2]; Fr = np.array([f["front"] for f in F])[:, :, :2]
floor = np.percentile(np.r_[S[:, [30, 32], 1].ravel(), Fr[:, [29, 30, 31, 32], 1].ravel()], 98)
hip_px = floor - np.median((S[:, 24, 1] + Fr[:, [23, 24], 1].mean(1)) / 2)
mid_f = Fr[:, [23, 24], 0].mean(1)                       # pelvis centre, front view (per frame)
# right-side (near) joints: MediaPipe even indices; plus head points
NEAR = {"shoulder": 12, "elbow": 14, "wrist": 16, "pinky": 18, "index": 20, "thumb": 22, "hip": 24, "knee": 26,
        "ankle": 28, "heel": 30, "toe": 32, "ear": 8, "eye": 5}
FARF = {"shoulder": 11, "elbow": 13, "wrist": 15, "pinky": 17, "index": 19, "thumb": 21, "hip": 23, "knee": 25,
        "ankle": 27, "heel": 29, "toe": 31, "ear": 7, "eye": 2}
hipc_s = S[:, 24, 0]                                     # side: the near hip as the forward reference
def pt(i_side, i_front, sign):
    x = (Fr[:, i_front, 0] - mid_f) / hip_px              # walker's left = image right (front)
    y = -(S[:, i_side, 0] - hipc_s) / hip_px              # forward = image right (side) -> -Y
    z = (floor - S[:, i_side, 1]) / hip_px
    return np.stack([x, y, z], 1)
R = {k: pt(v, v, 1) for k, v in NEAR.items()}
R["nose"] = pt(0, 0, 1)
pel_z = (floor - Fr[:, [23, 24], 1].mean(1)) / hip_px     # pelvis height (front view, both hips)
pel_x = (mid_f - np.median(mid_f)) / hip_px               # lateral sway
pel_roll = np.degrees(np.arctan2(Fr[:, 23, 1] - Fr[:, 24, 1], Fr[:, 23, 0] - Fr[:, 24, 0]))  # + = left hip lower
sh_roll = np.degrees(np.arctan2(Fr[:, 11, 1] - Fr[:, 12, 1], Fr[:, 11, 0] - Fr[:, 12, 0]))
m = (t >= t_lo) & (t <= t_hi)
# best period: closure of the near-side pose (relative to the hip) between t0 and t0+T
def at(arr, tq): return np.stack([np.interp(tq, t, arr[:, j]) for j in range(arr.shape[1])], -1)
keys = ["elbow", "wrist", "knee", "ankle", "heel", "toe", "shoulder"]
best = None
for T in np.arange(float(sys.argv[7]), float(sys.argv[8]), 0.02):
    for t0 in np.arange(t_lo, t_hi - T + 1e-6, 0.02):
        e = sum(np.sum((at(R[k], t0) - at(R[k], t0 + T)) ** 2) for k in keys)
        # also require the whole window to be inside the walking range
        if best is None or e < best[0]: best = (e, T, t0)
e, T, t0 = best
# phase 0 at the right heel strike: the right ankle furthest forward (min Y) inside the window
tt = np.linspace(t0, t0 + T, 400); ya = at(R["ankle"], tt)[:, 1]
ths = tt[np.argmin(ya)]
H = 6; N = int(sys.argv[6]) if len(sys.argv) > 6 else 60
def fit(arr):   # periodic Fourier fit over [ths, ths+T) using samples in the window (wrapped)
    ph = ((t[(t >= t0) & (t < t0 + T)] - ths) / T) % 1.0
    v = arr[(t >= t0) & (t < t0 + T)]
    B = lambda p: np.column_stack([np.ones_like(p)] + [f(2 * np.pi * h * p) for h in range(1, H + 1) for f in (np.cos, np.sin)])
    c, *_ = np.linalg.lstsq(B(ph), v.reshape(len(v), -1), rcond=None)
    p = np.arange(N) / N
    return (B(p) @ c).reshape((N,) + arr.shape[1:]), float(np.sqrt(np.mean((B(ph) @ c - v.reshape(len(v), -1)) ** 2)))
cyc, err = {}, {}
for k, v in R.items(): cyc[k], err[k] = fit(v)
for k, v in (("pelvis_z", pel_z), ("pelvis_x", pel_x), ("pelvis_roll", pel_roll), ("shoulder_roll", sh_roll)):
    cyc[k], err[k] = fit(v[:, None]); cyc[k] = cyc[k][:, 0]
# pelvis centre forward position relative to the near hip: the near hip sits half a hip-width to the
# right; its forward offset from the pelvis centre averages out with the mirrored far hip.
half = N // 2
right = {k: cyc[k] for k in NEAR}; right["nose"] = cyc["nose"]
left = {k: np.roll(cyc[k], -half, axis=0) * np.array([-1, 1, 1]) for k in NEAR}     # mirrored, half a cycle later
pel_y = (right["hip"][:, 1] + left["hip"][:, 1]) / 2
# express everything relative to the pelvis centre (x: pelvis sway added back, y: pelvis-centred, z: absolute)
out_pts = {}
for side, D in (("r", right), ("l", left)):
    for k, v in D.items():
        w = v.copy(); w[:, 1] -= pel_y
        if side == "r" or True: pass
        out_pts[f"{k}_{side}"] = w
# lateral: the front-view x is measured from the pelvis centre already; mirrored left keeps that frame,
# but the pelvis sway must be the same for both sides at each instant
for k in list(out_pts):
    if k.endswith("_l"):
        base = k[:-2]; v = out_pts[k]; v[:, 0] = -np.roll(cyc[base][:, 0], -half) ; out_pts[k] = v
nose = cyc["nose"].copy(); nose[:, 1] -= pel_y; nose[:, 0] = 0.0
res = {"label": label, "source": d["video"], "landmarks": "MediaPipe Pose (BlazePose) 33-point model, near side measured",
       "method": "near (right) side from synced side+front views; left = right mirrored, half a cycle later; 6-harmonic periodic fit",
       "axes": "Blender: +X walker's left, -Y forward, +Z up; units: walker's hip height; pelvis-centred in X/Y, Z from floor",
       "window_playback_s": [round(t0, 3), round(t0 + T, 3)], "period_playback_s": round(T, 3), "closure_err": round(float(e), 4),
       "samples": N, "phase0": "right heel strike",
       "fit_rms": {k: round(v, 4) for k, v in err.items()},
       "pelvis": {"z": np.round(cyc["pelvis_z"], 4).tolist(), "x": np.round(cyc["pelvis_x"] - cyc["pelvis_x"].mean(), 4).tolist(),
                  "roll_deg": np.round(cyc["pelvis_roll"] - cyc["pelvis_roll"].mean(), 2).tolist()},
       "shoulder_roll_deg": np.round(cyc["shoulder_roll"] - cyc["shoulder_roll"].mean(), 2).tolist(),
       "points": {k: np.round(v, 4).tolist() for k, v in sorted(out_pts.items())}, "nose": np.round(nose, 4).tolist()}
json.dump(res, open(out, "w"))
print(label, "window", res["window_playback_s"], "T", res["period_playback_s"], "closure", res["closure_err"],
      "fit", {k: res["fit_rms"][k] for k in ("knee", "ankle", "wrist", "elbow", "pelvis_z")})
