"""One before/after sheet per window for the people refine: the window copy taken before its first people apply (out/win/history)
on the left, the live window on the right, both at 1/4 size over the people band (y 3456..10880), plus 3 full-res detail crops
where the change is largest. Writes out/pilot/sheets/w##_people_before_after.jpg. Usage: people_sheets.py"""
import glob, json
from pathlib import Path
import numpy as np, pyvips
pyvips.cache_set_max(0)
ROOT = Path(__file__).resolve().parent.parent; O = ROOT / "out/pilot/sheets"; O.mkdir(parents=True, exist_ok=True)
Y0, H = 3456, 10880 - 3456; idx = []
for i in range(19):
    pre = sorted(glob.glob(str(ROOT / f"out/win/history/w{i:02d}_8k__*Z__people_*.png")), key=lambda p: p.split("__")[1])
    if not pre: continue
    a = pyvips.Image.new_from_file(pre[0])[:3].crop(0, Y0, 6120, H); b = pyvips.Image.new_from_file(str(ROOT / f"out/win/w{i:02d}_8k.png"))[:3].crop(0, Y0, 6120, H)
    d = ((a - b).abs().bandmean()).shrink(64, 64).cast("float"); dm = np.ndarray(buffer=d.write_to_memory(), dtype=np.float32, shape=[d.height, d.width])
    order = np.argsort(dm.ravel())[::-1]; picks = []
    for k in order:
        y, x = divmod(int(k), dm.shape[1]); cx, cy = x * 64 + 32, y * 64 + 32
        if all(abs(cx - px) > 700 or abs(cy - py) > 700 for px, py in picks): picks.append((cx, cy))
        if len(picks) == 3: break
    sa, sb = a.resize(0.25), b.resize(0.25)
    row = sa.join(pyvips.Image.black(16, sa.height, bands=3) + 255, "horizontal").join(sb, "horizontal")
    crops = []
    for cx, cy in picks:
        x0 = min(max(0, cx - 400), 6120 - 800); y0 = min(max(0, cy - 400), H - 800)
        crops.append(a.crop(x0, y0, 800, 800).join(b.crop(x0, y0, 800, 800), "horizontal", shim=8, background=[255]))
    cr = crops[0]
    for c in crops[1:]: cr = cr.join(c, "horizontal", shim=24, background=[40])
    cr = cr.resize(row.width / cr.width)
    sheet = row.join(cr, "vertical", shim=24, background=[40])
    p = O / f"w{i:02d}_people_before_after.jpg"; sheet.write_to_file(str(p) + "[Q=84]"); idx.append(dict(window=i, before=Path(pre[0]).name, sheet=str(p.relative_to(ROOT)), detail_centers=picks))
    print(p, flush=True)
json.dump(idx, open(O / "index.json", "w"), indent=1)
