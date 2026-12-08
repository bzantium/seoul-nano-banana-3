"""Put a box of an 8K window back to the pixels of a history copy (feathered), under the window lock, with a backup and an
atomic save (tmp + os.replace). Usage: restore_patch.py <window index> <history png> <x> <y> <w> <h> <tag>   (window coords)"""
import sys, os
if len(sys.argv) < 8: sys.exit(__doc__)
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image, ImageFilter
import keep
Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
i, src = int(sys.argv[1]), Path(sys.argv[2]); x, y, w, h = map(int, sys.argv[3:7]); tag = sys.argv[7]
p8 = ROOT / f"out/win/w{i:02d}_8k.png"; g = 16
with keep.window_lock():
    keep.backup(p8, f"restore_{tag}")
    win = Image.open(p8).convert("RGB"); bx = (x - g, y - g, x + w + g, y + h + g)
    cur = np.asarray(win.crop(bx), np.float32); old = np.asarray(Image.open(src).convert("RGB").crop(bx), np.float32)
    m = np.zeros(cur.shape[:2], np.uint8); m[g:-g, g:-g] = 255
    a = np.asarray(Image.fromarray(m).filter(ImageFilter.GaussianBlur(5)), np.float32)[..., None] / 255
    win.paste(Image.fromarray((old * a + cur * (1 - a)).round().astype(np.uint8)), bx[:2])
    tmp = p8.with_suffix(".tmp.png"); win.save(tmp, compress_level=1); Image.open(tmp).load(); os.replace(tmp, p8)
print(f"restored w{i:02d} {x},{y},{w},{h} from {src.name}")
