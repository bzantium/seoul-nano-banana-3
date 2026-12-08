"""For every life-layer asset placed over the painting (patches, occluders, secrets, sprites with x/y), how much the painting
under it changed between the tiles the life layer was cut against and the current build. Usage:
alive_patch_diff.py <old tif> <new tif> <manifest.json> <out.json>"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 5 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import sys, json
import numpy as np, pyvips
pyvips.cache_set_max(0)
old, new, man, out = sys.argv[1:5]
A = pyvips.Image.new_from_file(old)[:3]; B = pyvips.Image.new_from_file(new)[:3]; m = json.load(open(man)); rows = []
for kind in ("patches", "occluders", "secrets", "sprites"):
    for k, v in (m.get(kind) or {}).items():
        if not isinstance(v, dict) or not all(q in v for q in ("x", "y", "w", "h")): continue
        x, y, w, h = int(v["x"]), int(v["y"]), int(v["w"]), int(v["h"])
        x0, y0 = max(0, x), max(0, y); w, h = min(w, B.width - x0), min(h, B.height - y0)
        if w <= 0 or h <= 0: continue
        d = (A.crop(x0, y0, w, h).cast("short") - B.crop(x0, y0, w, h).cast("short")).abs().bandmean()
        frac = float(((d > 12) / 255).avg()) if False else float((d > 12).ifthenelse(1, 0).avg())
        rows.append(dict(kind=kind, id=k, box=[x0, y0, w, h], mean_diff=round(float(d.avg()), 2), changed_frac=round(frac, 4)))
json.dump(rows, open(out, "w"), indent=1)
for r in sorted(rows, key=lambda r: -r["changed_frac"]): print(r)
