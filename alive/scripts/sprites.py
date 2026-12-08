"""Slice generated sheets into aligned frames and pack an atlas for the viewer.

Frames are found as connected alpha blobs (whiskers merged by a small dilation), ordered by row
then column, cropped, scaled, and placed so the anchor (feet baseline, body-band centroid) lands
on the same point in every cell. Atlases are stored at 2x the 8K image scale; the viewer draws
them at half size in image coordinates."""
import json, sys
import cv2
import numpy as np

def blobs(rgba, n):
    a = rgba[..., 3]
    m = cv2.dilate((a > 24).astype(np.uint8), np.ones((15, 15), np.uint8))
    k, lab, st, _ = cv2.connectedComponentsWithStats(m)
    idx = sorted(range(1, k), key=lambda i: -st[i, cv2.CC_STAT_AREA])[:n]
    boxes = [tuple(st[i, :4]) for i in idx]
    rowh = max(b[3] for b in boxes)
    boxes.sort(key=lambda b: (round(b[1] / rowh), b[0]))
    return boxes

def anchor(fr, mode):
    a = fr[..., 3] > 128
    ys, xs = np.where(a)
    base = ys.max()
    h = base - ys.min()
    if mode == "body":   # centroid of the body band (between tail and legs)
        band = (ys > ys.min() + 0.40 * h) & (ys < ys.min() + 0.70 * h)
        return float(xs[band].mean()), float(base)
    return float((xs.min() + xs.max()) / 2), float(base)

def grade(rgba, sat=0.88, val=0.93):
    """Settle new sprites into the painting's muted dawn tones (the poster drawing is brighter than the street)."""
    hsv = cv2.cvtColor(rgba[..., :3], cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[..., 1] *= sat; hsv[..., 2] *= val
    out = rgba.copy(); out[..., :3] = cv2.cvtColor(hsv.clip(0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR)
    return out

def pack(sheet, n, scale, mode, out, keep=None, do_grade=True):
    s = cv2.imread(sheet, cv2.IMREAD_UNCHANGED)
    boxes = blobs(s, n)
    frames = []
    for (x, y, w, h) in boxes:
        fr = s[y:y + h, x:x + w]
        fr = cv2.resize(fr, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_AREA)
        frames.append((fr, anchor(fr, mode)))
    if keep:
        frames = [frames[i] for i in keep]
    L = max(ax for _, (ax, _) in frames); R = max(f.shape[1] - ax for f, (ax, _) in frames)
    T = max(ay for _, (_, ay) in frames); B = max(f.shape[0] - ay for f, (_, ay) in frames)
    cw, ch = int(np.ceil(L + R)) + 4, int(np.ceil(T + B)) + 4
    ax0, ay0 = int(np.ceil(L)) + 2, int(np.ceil(T)) + 2
    atlas = np.zeros((ch, cw * len(frames), 4), np.uint8)
    for i, (f, (ax, ay)) in enumerate(frames):
        ox, oy = i * cw + ax0 - int(round(ax)), ay0 - int(round(ay))
        atlas[oy:oy + f.shape[0], ox:ox + f.shape[1]] = f
    # straight alpha -> keep colours of semi-transparent edge pixels (no dark halo when scaled)
    atlas[atlas[..., 3] < 6] = 0
    if do_grade:
        atlas = grade(atlas)
    cv2.imwrite(out, atlas)
    meta = {"src": sheet, "frames": len(frames), "cell": [cw, ch], "anchor": [ax0, ay0], "scale_to_image": 0.5,
            "anchor_raw": [[round(ax, 1), round(ay, 1)] for _, (ax, ay) in frames],
            "heights": [int(f.shape[0]) for f, _ in frames]}
    json.dump(meta, open(out.replace(".png", ".json"), "w"), indent=1)
    return meta

if __name__ == "__main__":
    print(json.dumps(pack("out/cp1/gen/walk.png", 8, 0.94, "body", "viewer/alive/cheese_walk.png")))
    print(json.dumps(pack("out/cp1/gen/step.png", 4, 0.52, "box", "viewer/alive/cheese_step.png")))
    # the poster cat itself, exact pixels, 2x scale, with its image position
    seg = cv2.imread("out/cp1/gen/seg.png", cv2.IMREAD_UNCHANGED)
    seg[seg[..., 3] < 6] = 0
    ys, xs = np.where(seg[..., 3] > 0)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    x0 -= x0 % 2; y0 -= y0 % 2
    cv2.imwrite("viewer/alive/cheese_sit.png", seg[y0:y1, x0:x1])
    json.dump({"image_xy": [int(9018 + x0 // 2), int(8568 + y0 // 2)], "size2x": [int(x1 - x0), int(y1 - y0)]},
              open("viewer/alive/cheese_sit.json", "w"))
