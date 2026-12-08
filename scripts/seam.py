"""Seam metrics for a pair of adjacent 2K windows (or their 8K upscales with --scale 4).
- keep_mad: mean |w_i+1 - copied strip| over the black (untouched) mask strip: did the edit honour the mask?
- overlap_mad: mean |w_i[right overlap] - w_i+1[left overlap]| over the full overlap, before blending.
- boundary_ratio: mean |col(b) - col(b-1)| at the mask boundary b, divided by the median of the same
  statistic over the 40 columns on either side. ~1 means the boundary is no harsher than ordinary texture.
Usage: seam.py <left.png> <right.png> [--scale 4]"""
import argparse, json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image
import geom as G
import pyvips
Image.MAX_IMAGE_PIXELS = None

def strip(path, x, w):
    im = pyvips.Image.new_from_file(str(path), access="sequential")[:3]
    return np.ndarray(buffer=im.crop(x, 0, w, im.height).write_to_memory(), dtype=np.uint8,
                      shape=(im.height, w, 3)).astype(np.int16)

def metrics(lp, rp, scale=1):
    st, ov, keep = G.STEP * scale, G.OV * scale, G.KEEP * scale
    a = strip(lp, st, ov); b = strip(rp, 0, ov)  # only the overlap strips, streamed
    d = np.abs(a - b).astype(np.float32)
    keep_mad = float(d[:, :keep].mean()); overlap_mad = float(d.mean())
    rest_mad = float(d[:, keep:].mean())
    span = 40 * scale
    s = b[:, keep - span - 1:keep + span]
    colstep = np.abs(np.diff(s, axis=1)).mean(axis=(0, 2))  # len 2*span
    bidx = span  # diff index between col keep-1 and keep
    ratio = float(colstep[bidx] / np.median(np.delete(colstep, bidx)))
    band = 170 * scale; br = []
    for y in range(0, s.shape[0] - band + 1, band):
        cs = np.abs(np.diff(s[y:y + band], axis=1)).mean(axis=(0, 2))
        br.append(cs[bidx] / max(np.median(np.delete(cs, bidx)), 1e-6))
    # hard-cut check at the end of the overlap (x = OV) in the right window
    e = strip(rp, ov - span - 1, 2 * span + 1)
    ce = np.abs(np.diff(e, axis=1)); eb = []
    for y in range(0, e.shape[0] - band + 1, band):
        cs = ce[y:y + band].mean(axis=(0, 2)); eb.append(cs[span] / max(np.median(np.delete(cs, span)), 1e-6))
    return {"edge_ratio_band_max": round(float(max(eb)), 3), "edge_ratio_band_p90": round(float(np.percentile(eb, 90)), 3), "left": str(lp), "right": str(rp), "scale": scale, "keep_mad": round(keep_mad, 2),
            "overlap_mad": round(overlap_mad, 2), "repainted_part_mad": round(rest_mad, 2),
            "boundary_ratio": round(ratio, 3),
            "boundary_ratio_band_p90": round(float(np.percentile(br, 90)), 3), "boundary_ratio_band_max": round(float(max(br)), 3)}

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("left"); ap.add_argument("right"); ap.add_argument("--scale", type=int, default=1)
    a = ap.parse_args(); print(json.dumps(metrics(a.left, a.right, a.scale)))
