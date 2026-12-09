"""Face landmarks (MediaPipe Face Landmarker, 478 points) for one or more images.

Usage (any Python with mediapipe and opencv; not Blender's):
    python landmarks.py face_landmarker.task out.json img1.png [img2.png ...]
Writes {image: [[x_px, y_px, z_rel], ...]} for the first face in each image, or null if none."""
import sys, json, mediapipe as mp, cv2
from mediapipe.tasks.python import vision, BaseOptions
model, out, imgs = sys.argv[1], sys.argv[2], sys.argv[3:]
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=model), num_faces=1))
res = {}
for p in imgs:
    im = cv2.cvtColor(cv2.imread(p), cv2.COLOR_BGR2RGB); h, w = im.shape[:2]
    r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=im))
    res[p] = [[l.x * w, l.y * h, l.z * w] for l in r.face_landmarks[0]] if r.face_landmarks else None
json.dump(res, open(out, "w"))
print("LANDMARKS", {k: (len(v) if v else None) for k, v in res.items()})
