"""Put the painting back to the pixels the life layer was cut against, under each life-layer asset whose ground changed
(people refine, board fixes). Patches and occluders: where the asset's alpha > 0, grown 12 px, feathered 8 px.
Secrets and sprites: the whole box, feathered. Source: the scroll TIFF the assets were cut against.
Every 8K window that covers a box is written (lock, history backup, atomic). Usage:
restore_under_alive.py <old tif> <alive dir with manifest.json> <asset_diff.json> <tag>"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 5 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import sys, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, pyvips
from PIL import Image, ImageFilter
import keep, geom as G
Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
old, ad, diffs, tag = sys.argv[1], Path(sys.argv[2]), json.load(open(sys.argv[3])), sys.argv[4]
T = pyvips.Image.new_from_file(old)[:3]; m = json.load(open(ad / "manifest.json")); g = 20
todo = [d for d in diffs if d["mean_diff"] > 0]; per_win = {}
for d in todo:
    v = m[d["kind"]][d["id"]]; x, y, w, h = int(v["x"]), int(v["y"]), int(v["w"]), int(v["h"])
    if d["kind"] in ("patches", "occluders"):
        a = np.asarray(Image.open(ad / v["src"]).convert("RGBA"))[..., 3]
    else:
        a = np.full((h, w), 255, np.uint8)
    M = np.zeros((h + 2 * g, w + 2 * g), np.uint8); M[g:g + h, g:g + w] = (a > 0) * 255
    M = np.asarray(Image.fromarray(M).filter(ImageFilter.MaxFilter(25)).filter(ImageFilter.GaussianBlur(8)))
    X, Y = x - g, max(0, y - g); M = M[(Y - (y - g)):, :]; H = min(M.shape[0], 10880 - Y); M = M[:H]
    src = np.ndarray(buffer=T.crop(X, Y, M.shape[1], H).write_to_memory(), dtype=np.uint8, shape=[H, M.shape[1], 3])
    for i in range(G.N):
        ox = G.x0(i) * G.UP
        if X < ox + G.WIN_W * G.UP and X + M.shape[1] > ox: per_win.setdefault(i, []).append((d["id"], X - ox, Y, src, M))
log = []
for i, items in sorted(per_win.items()):
    p = ROOT / f"out/win/w{i:02d}_8k.png"
    with keep.window_lock():
        keep.backup(p, f"alive_{tag}"); W = np.array(Image.open(p).convert("RGB")); WW = W.shape[1]
        for name, lx, Y, src, M in items:
            a0, a1 = max(0, lx), min(WW, lx + M.shape[1]); s0 = a0 - lx; s1 = s0 + (a1 - a0)
            al = M[:, s0:s1, None].astype(np.float32) / 255; reg = W[Y:Y + M.shape[0], a0:a1].astype(np.float32)
            W[Y:Y + M.shape[0], a0:a1] = (src[:, s0:s1] * al + reg * (1 - al)).round().astype(np.uint8)
            log.append(dict(window=i, asset=name, x_window=[a0, a1], y=Y, h=M.shape[0]))
        keep.save_window(Image.fromarray(W), p)
    print("window", i, [n for n, *_ in items], flush=True)
json.dump(log, open(ROOT / f"out/alive_merge/restore_{tag}.json", "w"), indent=1)
