"""Front atlas, night emissive mask, and tileable side texture for Eastside storefronts.

python prep_textures.py <buildings.json> <ref dir> <out tex dir>
"""
import json, sys, os
import numpy as np
from PIL import Image

spec_path, ref, out = sys.argv[1:4]
specs = {k: v for k, v in json.load(open(spec_path)).items() if not k.startswith("_")}
os.makedirs(out, exist_ok=True)

for bid, s in specs.items():
    im = Image.open(os.path.join(ref, s["src"])).convert("RGB")
    if "steps" in s:
        top = min(st[2] for st in s["steps"])
    else:
        top = min(s.get("T", 1e9), s.get("Tl", 1e9), s.get("Tr", 1e9))
    crop = im.crop((s["L"], top, s["R"], s["G"]))
    w = min(1536, crop.width) // 4 * 4
    h = round(crop.height * w / crop.width) // 4 * 4
    crop = crop.resize((w, h), Image.LANCZOS)
    if "banner_crop" in s:
        bx0, bx1, by0, by1 = s["banner_crop"]
        im.crop((bx0, by0, bx1, by1)).resize((256, 256), Image.LANCZOS).save(os.path.join(out, f"{bid}_banner.png"))
        arr_c = np.asarray(crop).copy()
        sx_, sy_ = w / (s["R"] - s["L"]), h / (s["G"] - top)
        c0, c1 = max(0, int((bx0 - s["L"]) * sx_)), min(w, int((bx1 - s["L"]) * sx_))
        r0, r1 = max(0, int((by0 - top) * sy_)), min(h, int((by1 - top) * sy_))
        # Patch behind the hanging banner using clean shaded stucco just outside its left/right edges
        sample_l = arr_c[r0:r1, max(0, c0 - 20):max(1, c0 - 4)]
        fill_col = np.median(sample_l, axis=(0, 1)) * 0.85
        arr_c[r0:r1, c0:c1] = np.clip(fill_col, 0, 255).astype(np.uint8)
        crop = Image.fromarray(arr_c)
    crop.save(os.path.join(out, f"{bid}_atlas.png"))

    # Night glow: neon, lit window glass, and explicitly backlit signs/lanterns (never doors)
    a = np.asarray(crop).astype(np.float32) / 255.0
    mx, mn = a.max(2), a.min(2)
    sat = (mx - mn) / np.maximum(mx, 1e-3)
    neon = ((sat > 0.52) & (mx > 0.78)).astype(np.float32)
    glass = np.zeros(a.shape[:2], np.float32)
    sx, sy = w / (s["R"] - s["L"]), h / (s["G"] - top)

    for o in s["openings"]:
        x0, x1, y0, y1 = o["r"]
        c0, c1 = max(0, int((x0 - s["L"]) * sx)), min(w, int((x1 - s["L"]) * sx))
        r0, r1 = max(0, int((y0 - top) * sy)), min(h, int((y1 - top) * sy))
        if o["k"] == "glass":
            glass[r0:r1, c0:c1] = 0.55
        elif o["k"] == "door":
            # Visual Bible: doors do NOT glow at night
            neon[r0:r1, c0:c1] = 0.0

    # Keep neon confined to glass openings so bright yellow paint/awning doesn't glow as neon
    in_glass = (glass > 0).astype(np.float32)
    m = np.clip(np.maximum(neon * in_glass, glass * np.clip(a.mean(2) * 1.5, 0, 1)), 0, 1)

    for x0, x1, y0, y1, strength in s.get("emissive_rects", []):
        c0, c1 = max(0, int((x0 - s["L"]) * sx)), min(w, int((x1 - s["L"]) * sx))
        r0, r1 = max(0, int((y0 - top) * sy)), min(h, int((y1 - top) * sy))
        m[r0:r1, c0:c1] = np.maximum(m[r0:r1, c0:c1], float(strength))

    Image.fromarray((a * m[..., None] * 255).astype(np.uint8)).save(os.path.join(out, f"{bid}_emissive.png"))

    # Side & rear wall: facade's own paint bands (median color per row of a clean strip)
    # multiplied by shared concrete/brick luminance detail so sides match seamlessly.
    x0, x1, y0, y1 = s["side"]
    raw_strip = np.asarray(im.crop((x0, y0, x1, y1))).astype(np.float32)
    if "side_skip_y" in s:
        sy0, sy1 = s["side_skip_y"]
        r0 = max(1, sy0 - y0)
        r1 = min(raw_strip.shape[0] - 2, sy1 - y0)
        if r1 > r0:
            above = np.median(raw_strip[max(0, r0 - 12):r0], axis=(0, 1))
            below = np.median(raw_strip[r1:min(raw_strip.shape[0], r1 + 12)], axis=(0, 1))
            for r in range(r0, r1):
                t = (r - r0) / float(r1 - r0)
                raw_strip[r, :, :] = above * (1.0 - t) + below * t
    strip = np.asarray(Image.fromarray(np.clip(raw_strip, 0, 255).astype(np.uint8)).resize((64, 512), Image.LANCZOS)).astype(np.float32)
    prof = np.median(strip, axis=1)
    k = np.ones(9) / 9.0
    prof = np.stack([np.convolve(np.pad(prof[:, c], 4, mode="edge"), k, "valid") for c in range(3)], 1)
    det_path = os.path.join(out, s.get("sidedetail", "concrete") + "_albedo.png")
    det = np.asarray(Image.open(det_path).convert("RGB").resize((512, 512), Image.LANCZOS)).astype(np.float32)
    det = det.mean(2, keepdims=True)
    det = 1.0 + (det / det.mean() - 1.0) * 0.85
    side = np.clip(prof[:, None, :] * det, 0, 255).astype(np.uint8)
    Image.fromarray(side).save(os.path.join(out, f"{bid}_side.png"))
    print(f"PREP {bid}: atlas {crop.size}, side {side.shape[:2]}")
