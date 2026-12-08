"""Make a board identical in two overlapping windows: copy the board box (+pad, feathered outside the board) from the
window that reads correctly into the other (under the lock, backup, atomic save).
Usage: copy_board.py <from window> <to window> <x8k> <y8k> <w> <h> <tag>"""
import sys, os
if len(sys.argv) < 8: sys.exit(__doc__)
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image, ImageFilter
import keep, geom as G
Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
a, b = int(sys.argv[1]), int(sys.argv[2]); x, y, w, h = map(int, sys.argv[3:7]); tag = sys.argv[7]; pad = 16
oa, ob = G.x0(a) * G.UP, G.x0(b) * G.UP
src = Image.open(ROOT / f"out/win/w{a:02d}_8k.png").convert("RGB").crop((x - oa - pad, y - pad, x - oa + w + pad, y + h + pad))
pb = ROOT / f"out/win/w{b:02d}_8k.png"
with keep.window_lock():
    keep.backup(pb, f"copyboard_{tag}")
    win = Image.open(pb).convert("RGB"); bx = (x - ob - pad, y - pad, x - ob + w + pad, y + h + pad); cur = np.asarray(win.crop(bx), np.float32)
    m = np.zeros(cur.shape[:2], np.uint8); m[pad // 2:-pad // 2, pad // 2:-pad // 2] = 255
    al = np.asarray(Image.fromarray(m).filter(ImageFilter.GaussianBlur(3)), np.float32)[..., None] / 255
    al[pad:-pad, pad:-pad] = 1.0                                   # the board itself: exact copy
    win.paste(Image.fromarray((np.asarray(src, np.float32) * al + cur * (1 - al)).round().astype(np.uint8)), bx[:2])
    keep.save_window(win, pb)
print(f"board {tag}: w{a:02d} -> w{b:02d} at {x},{y},{w},{h}")
