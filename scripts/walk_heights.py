"""Measure Cheese's walk frames: the alpha-box height of each of the 8 frames in every committed walk sheet
(viewer/alive/cheese_walk*.webp) and the spread, tallest over shortest. Usage: walk_heights.py"""
import sys
if __name__ == "__main__" and sys.argv[1:2] in (["-h"], ["--help"]): sys.exit(__doc__)
from pathlib import Path
import numpy as np
from PIL import Image
ROOT = Path(__file__).resolve().parent.parent
worst = 0.0
for f in sorted((ROOT / "viewer/alive").glob("cheese_walk*.webp")):
    a = np.array(Image.open(f).convert("RGBA"))[..., 3] > 8; cw = a.shape[1] // 8; hs = []
    for i in range(8):
        ys = np.where(a[:, i * cw:(i + 1) * cw].any(1))[0]; hs.append(int(ys[-1] - ys[0] + 1))
    sp = (max(hs) / min(hs) - 1) * 100; worst = max(worst, sp)
    print(f"{f.name}\t{hs}\tspread {sp:.1f}%")
print(f"largest spread {worst:.1f}%")
