"""Measure how each repainted board sits in the painting, on the 8K scroll: board box vs a ring of painting around it.
sharp = mean |gradient| on edge pixels / local contrast (contrast-independent edge steepness, higher = crisper),
hf = std of the Laplacian / std of the image (high-frequency share), grain = std of a 3x3 high-pass in flat pixels,
L, a, b = mean CIELAB. Ratios are board / ring; 1.0 means the board matches its surroundings.
Usage: sign_metrics.py <out.tsv> [tif] [cluster ids...]"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, pyvips
from PIL import Image, ImageFilter
import geom as G
ROOT = Path(__file__).resolve().parent.parent; U = G.UP

def stats(rgb, mask):
    g = rgb.astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)
    gx = np.zeros_like(g); gy = np.zeros_like(g); gx[:, 1:-1] = (g[:, 2:] - g[:, :-2]) / 2; gy[1:-1] = (g[2:] - g[:-2]) / 2
    gm = np.hypot(gx, gy); lap = np.zeros_like(g); lap[1:-1, 1:-1] = g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:] - 4 * g[1:-1, 1:-1]
    con = g[mask].std() + 1e-3; e = mask & (gm > np.percentile(gm[mask], 90))
    blur = np.asarray(Image.fromarray(g.clip(0, 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(1)), np.float32)
    flat = mask & (gm < np.percentile(gm[mask], 40))
    lab = np.asarray(Image.fromarray(rgb).convert("LAB"), np.float32)[mask].mean(0)
    return dict(sharp=float(gm[e].mean() / con), hf=float(lap[mask].std() / con), grain=float((g - blur)[flat].std()), L=float(lab[0]), A=float(lab[1] - 128), B=float(lab[2] - 128))

def measure(big, it):
    x, y, w, h = it["x"] * U, it["y"] * U, it["w"] * U, it["h"] * U; m = max(w, h) // 2 + 40
    X0, Y0 = max(0, x - m), max(0, y - m); X1, Y1 = min(big.width, x + w + m), min(big.height, y + h + m)
    rgb = big.crop(X0, Y0, X1 - X0, Y1 - Y0).numpy()[..., :3].copy()
    box = np.zeros(rgb.shape[:2], bool); box[y - Y0:y - Y0 + h, x - X0:x - X0 + w] = True
    ring = ~np.asarray(Image.fromarray(box.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(33))) .astype(bool)
    b, r = stats(rgb, box), stats(rgb, ring)
    return b, r, {k: round(b[k] / r[k], 3) if k in ("sharp", "hf", "grain") else round(b[k] - r[k], 1) for k in b}

if __name__ == "__main__":
    out = Path(sys.argv[1]); tif = sys.argv[2] if len(sys.argv) > 2 else str(ROOT / ".cache/scroll8k.tif")
    big = pyvips.Image.new_from_file(tif); cl = json.load(open(ROOT / "data/sign_clusters.json"))
    ids = [int(a) for a in sys.argv[3:]] or range(len(cl)); rows = ["cluster\tk\ttext\tsharp_ratio\thf_ratio\tgrain_ratio\tdL\tdA\tdB"]
    for ci in ids:
        for it in cl[ci]["items"]:
            b, r, q = measure(big, it)
            rows.append(f"{ci}\t{it['k']}\t{it['text'] or '-'}\t{q['sharp']}\t{q['hf']}\t{q['grain']}\t{q['L']}\t{q['A']}\t{q['B']}")
    out.write_text("\n".join(rows) + "\n")
    a = np.array([[float(v) for v in r.split("\t")[3:6]] for r in rows[1:]])
    print(len(a), "boards; median sharp/hf/grain ratio", np.median(a, 0).round(2), "share within 15%:", ((np.abs(a - 1) <= .15).all(1)).mean().round(2))
