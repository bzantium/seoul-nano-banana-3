"""Scan the 8K scroll near every window boundary for two defects: a vertical split (a step in colour along the
column where the left neighbour's strip ended, x0(i)+OV) and a bright 2-4 px halo around dark ink contours.
Writes out/scan/candidates.json and a crop per candidate. Usage: scan_seams8k.py [half-width px]"""
import sys
if __name__ == "__main__" and sys.argv[1:2] in (["-h"], ["--help"]): sys.exit(__doc__)
import json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, pyvips
from PIL import Image
from PIL import ImageFilter
import geom as G
ROOT = Path(__file__).resolve().parent.parent; O = ROOT / "out/scan"; O.mkdir(parents=True, exist_ok=True)
HW = int(sys.argv[1]) if len(sys.argv) > 1 else 300; U = G.UP
big = pyvips.Image.new_from_file(str(ROOT / ".cache/scroll8k.tif"))
L = lambda a: a.astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)
cands = []
for i in range(1, G.N):
    xb = (G.x0(i) + G.OV) * U                      # where window i's copied strip ended (= right edge of window i-1)
    x0 = xb - HW; a = big.crop(x0, 0, 2 * HW, big.height).numpy()[..., :3]; l = L(a)
    # split: per 64-row block, mean |step| across the boundary column vs the same measure at nearby columns
    d = np.abs(l[:, HW + 2] - l[:, HW - 3]); ref = np.median(np.abs(l[:, 8:-8:6][:, 1:] - l[:, 8:-8:6][:, :-1]) / 1.2, axis=1)
    blk = 64; nb_ = l.shape[0] // blk
    dd = d[:nb_ * blk].reshape(nb_, blk).mean(1); rr = ref[:nb_ * blk].reshape(nb_, blk).mean(1) + 2
    # halo: dark ink pixels, then bright pixels 2-4 px out that are brighter than the local background
    ink = Image.fromarray(((l < 70) * 255).astype(np.uint8)); dil = lambda r: np.asarray(ink.filter(ImageFilter.MaxFilter(2 * r + 1))) > 0
    ring = dil(4) & ~dil(1)
    bg = np.asarray(Image.fromarray(l[::4, ::4].clip(0, 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(15)), np.float32)
    bg = bg.repeat(4, 0).repeat(4, 1)[:l.shape[0], :l.shape[1]]
    halo = ring & (l > bg + 18) & (l > 200)
    hb = halo[:nb_ * blk].reshape(nb_, blk, -1).sum((1, 2)); rb = ring[:nb_ * blk].reshape(nb_, blk, -1).sum((1, 2)) + 1
    for k in range(nb_):
        s, h = float(dd[k] / rr[k]), float(hb[k] / rb[k])
        if s > 2.5 or h > 0.12:
            cands.append(dict(win=i, x=int(xb), y=int(k * blk), split=round(s, 2), halo=round(h, 3), ring_px=int(rb[k])))
    print(i, xb, "blocks flagged", sum(1 for c in cands if c["win"] == i), flush=True)
# merge vertically adjacent blocks per window
groups = []
for c in cands:
    g = groups[-1] if groups else None
    if g and g["win"] == c["win"] and c["y"] - g["y1"] <= 128:
        g["y1"] = c["y"] + 64; g["split"] = max(g["split"], c["split"]); g["halo"] = max(g["halo"], c["halo"])
    else: groups.append(dict(win=c["win"], x=c["x"], y0=c["y"], y1=c["y"] + 64, split=c["split"], halo=c["halo"]))
for n, g in enumerate(groups):
    y0 = max(0, g["y0"] - 100); h = min(big.height - y0, g["y1"] - g["y0"] + 200)
    Image.fromarray(big.crop(g["x"] - 400, y0, 800, h).numpy()[..., :3]).save(O / f"c{n:02d}_w{g['win']:02d}_{g['y0']}.jpg", quality=85)
json.dump(groups, open(O / "candidates.json", "w"), indent=1); print(len(groups), "groups")
