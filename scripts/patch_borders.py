"""Seam check for patch borders and window cut lines on the 8K scroll: for each vertical/horizontal border, the mean
colour step across it divided by the median step across nearby parallel lines (1.0 = no visible border).
Usage: patch_borders.py [tif]   (boxes from out/fix/region/*_mask.png crops and data/patch_boxes.json)"""
import sys
if __name__ == "__main__" and sys.argv[1:2] in (["-h"], ["--help"]): sys.exit(__doc__)
import json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, pyvips
import geom as G
ROOT = Path(__file__).resolve().parent.parent; U = G.UP
big = pyvips.Image.new_from_file(sys.argv[1] if len(sys.argv) > 1 else str(ROOT / ".cache/scroll8k.tif"))
L = lambda a: a[..., :3].astype(np.float32) @ np.array([.299, .587, .114], np.float32)
def vline(x, y0, y1):            # step across a vertical line at x, rows y0..y1
    a = L(big.crop(x - 24, y0, 48, y1 - y0).numpy()); d = np.abs(np.diff(a, axis=1)).mean(0)
    return float(d[23] / (np.median(np.r_[d[2:18], d[30:46]]) + 0.5))
def hline(y, x0, x1):
    a = L(big.crop(x0, y - 24, x1 - x0, 48).numpy()); d = np.abs(np.diff(a, axis=0)).mean(1)
    return float(d[23] / (np.median(np.r_[d[2:18], d[30:46]]) + 0.5))
boxes = json.load(open(ROOT / "data/patch_boxes.json"))
out = {}
for name, (x, y, w, h) in boxes.items():
    out[name] = round(max(vline(x, y, y + h), vline(x + w, y, y + h), hline(y, x, x + w), hline(y + h, x, x + w)), 2)
for i in range(1, G.N):
    xb = (G.x0(i) + G.OV) * U; out[f"cut w{i:02d}"] = round(max(vline(xb, y0, y0 + 680) for y0 in range(0, big.height - 680, 680)), 2)
print(json.dumps(out, indent=0))
