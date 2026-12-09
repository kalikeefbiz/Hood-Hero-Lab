# Pose-track a synced side+front reference video. Each frame: left half = side view, right half = front view.
# Output JSON: per unique frame, 33 landmarks (x,y px, visibility) for side and front, + world landmarks.
import sys, json, cv2, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
video, model, out = sys.argv[1:4]
def mk():
    return vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=model), running_mode=vision.RunningMode.VIDEO,
        min_pose_detection_confidence=0.5, min_tracking_confidence=0.5))
L, R = mk(), mk()
cap = cv2.VideoCapture(video); fps = cap.get(cv2.CAP_PROP_FPS)
frames, prev, i = [], None, 0
while True:
    ok, img = cap.read()
    if not ok: break
    t_ms = int(cap.get(cv2.CAP_PROP_POS_MSEC)); i += 1
    small = cv2.resize(img, (192, 108)).astype(np.int16)
    if prev is not None and np.abs(small - prev).mean() < 0.4: continue   # duplicate screen-recording frame
    prev = small
    h, w = img.shape[:2]; half = w // 2
    rec = {"t": round(t_ms * 12 / 1000) / 12, "rec_t": t_ms / 1000}
    for key, det, crop, x0 in (("side", L, img[:, :half], 0), ("front", R, img[:, half:], half)):
        rgb = cv2.cvtColor(np.ascontiguousarray(crop), cv2.COLOR_BGR2RGB)
        res = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), t_ms)
        if not res.pose_landmarks: rec[key] = None; continue
        ch, cw = crop.shape[:2]
        rec[key] = [[lm.x * cw + x0, lm.y * ch, lm.visibility] for lm in res.pose_landmarks[0]]
        rec[key + "_world"] = [[lm.x, lm.y, lm.z] for lm in res.pose_world_landmarks[0]]
    if frames and frames[-1]["t"] == rec["t"]: frames[-1] = rec
    else: frames.append(rec)
json.dump({"video": video.split("/")[-1], "fps": fps, "size": [w, h], "frames": frames}, open(out, "w"))
print(len(frames), "unique frames of", i, "fps", fps)
