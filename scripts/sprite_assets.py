"""Crop the chosen unroll sprites to their alpha box, measure the cap/body split, write WebP with alpha
to viewer/intro/ and print the geometry for intro.js. Usage: sprite_assets.py <closed.png> <open.png> <tie.png>"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 4 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image
OUT = Path(__file__).resolve().parent.parent / "viewer" / "intro"; OUT.mkdir(exist_ok=True)

def crop(p):
    im = Image.open(p).convert("RGBA"); a = np.array(im)[..., 3]
    ys, xs = np.where(a > 8); return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))

def roll(name, p):
    im = crop(p); a = np.array(im)[..., 3] > 128
    w = np.array([(np.ptp(r.nonzero()[0]) + 1) if r.any() else 0 for r in a])
    body = int(np.median(w[len(w) // 3: 2 * len(w) // 3]))
    rows = np.where(w >= 0.9 * body)[0]
    capT, capB = int(rows.min()), int(len(w) - 1 - rows.max())
    cols = np.where(a[len(w) // 2])[0]
    im.save(OUT / f"{name}.webp", "WEBP", quality=82, method=6, exact=False)
    return {"w": im.width, "h": im.height, "body": body, "bx": int(cols.min()), "capT": capT, "capB": capB}

def tie(p):
    im = crop(p); a = np.array(im)[..., 3] > 128
    w = np.array([(np.ptp(r.nonzero()[0]) + 1) if r.any() else 0 for r in a])
    band = np.where(w >= 0.6 * w.max())[0]                      # the wrapped band: the widest rows
    top, bot = int(band.min()), int(band.max())
    cols = np.where(a[(top + bot) // 2])[0]
    im.save(OUT / "tie.webp", "WEBP", quality=82, method=6)
    return {"w": im.width, "h": im.height, "bandW": int(np.ptp(cols) + 1), "bandX": int(cols.min()), "bandTop": top, "bandBot": bot}

meta = {"closed": roll("closed", sys.argv[1]), "open": roll("open", sys.argv[2]), "tie": tie(sys.argv[3])}
print(json.dumps(meta)); print({f.name: f.stat().st_size // 1024 for f in OUT.glob("*.webp")}, "KB")
