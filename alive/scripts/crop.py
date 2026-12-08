"""Crop a region of the stitched 8K scroll (what the viewer's tiles show) to PNG."""
import sys, json, pyvips
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
CFG = json.loads((ROOT / "config.json").read_text())

def crop(x, y, w, h, out):
    im = pyvips.Image.new_from_file(str((ROOT / CFG["scroll_tif"]).resolve()))
    im.crop(x, y, w, h).write_to_file(str(ROOT / out))

if __name__ == "__main__":
    x, y, w, h = map(int, sys.argv[1:5]); crop(x, y, w, h, sys.argv[5])
