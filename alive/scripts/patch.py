"""Build a clean background patch for a lifted actor.

Inputs: the 8K crop sent to the model, the model's clean layer (layer 0 of the decomposition) and
the actor's alpha (segmentation), both at 2x. Only a dilated region around the actor is replaced,
and it is Poisson-blended (cv2.seamlessClone) so the clean layer's slight tone/texture offset
does not leave a silhouette ghost. Output: RGBA PNG at 8K scale, cropped to the region, plus a
JSON with its offset in the crop and registration metrics."""
import json, sys
import cv2
import numpy as np

def build(crop, clean, alpha_src, out, dilate=12, feather=4, extra=None, poisson=True):
    o = cv2.imread(crop)
    H, W = o.shape[:2]
    c = cv2.resize(cv2.imread(clean), (W, H), interpolation=cv2.INTER_AREA)
    a = cv2.imread(alpha_src, cv2.IMREAD_UNCHANGED)
    a = a[..., 3] if a.ndim == 3 and a.shape[2] == 4 else (a if a.ndim == 2 else a[..., 0])
    a = cv2.resize(a, (W, H), interpolation=cv2.INTER_AREA)
    m = cv2.dilate((a > 8).astype(np.uint8) * 255, np.ones((2 * dilate + 1,) * 2, np.uint8))
    if extra is not None:   # caller-supplied extra region (e.g. a cast shadow), same size as the crop
        m = np.maximum(m, extra)
    ys, xs = np.where(m > 0)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max(), ys.max()
    # seamlessClone centres the source bbox on `ctr`; pass the mask bbox centre so it stays registered
    ctr = (int((x0 + x1 + 1) // 2), int((y0 + y1 + 1) // 2))
    if poisson:
        p = cv2.seamlessClone(c, o, m.copy(), ctr, cv2.NORMAL_CLONE)
    else:   # hard-mask edits already match outside the mask: a feathered paste is enough
        f = cv2.GaussianBlur(m, (0, 0), 2.0)[..., None] / 255.0
        p = (c * f + o * (1 - f)).astype(np.uint8)
    ring = (cv2.dilate(m, np.ones((9, 9), np.uint8)) > 0) & (m == 0)
    pad = feather * 3
    x0, y0, x1, y1 = max(0, x0 - pad), max(0, y0 - pad), min(W - 1, x1 + pad), min(H - 1, y1 + pad)
    al = cv2.GaussianBlur(cv2.dilate(m, np.ones((5, 5), np.uint8)), (0, 0), feather)
    rgba = np.dstack([p, al])[y0:y1 + 1, x0:x1 + 1]
    cv2.imwrite(out, rgba)
    cv2.imwrite(out.replace(".png", "_comp.png"), p)
    d = np.abs(p.astype(int) - o.astype(int)).mean(2)
    met = {"offset_in_crop": [int(x0), int(y0)], "size": [int(x1 - x0 + 1), int(y1 - y0 + 1)],
           "outside_mask_max_diff": int(np.abs(p.astype(int) - o.astype(int))[m == 0].max()),
           "ring_mad": float(d[ring].mean()),
           "clean_vs_orig_ring_mad_before_blend": float(np.abs(c.astype(int) - o.astype(int)).mean(2)[ring].mean())}
    return met

if __name__ == "__main__":
    met = build(*sys.argv[1:5])
    met["crop_origin_8k"] = [int(sys.argv[5]), int(sys.argv[6])] if len(sys.argv) > 6 else None
    if met["crop_origin_8k"]:
        met["image_xy_8k"] = [met["crop_origin_8k"][0] + met["offset_in_crop"][0], met["crop_origin_8k"][1] + met["offset_in_crop"][1]]
    json.dump(met, open(sys.argv[4].replace(".png", ".json"), "w"), indent=1)
    print(json.dumps(met))
