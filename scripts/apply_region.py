"""Apply a staged region edit (people_pilot.py output, or its _r / _t versions) to the 8K windows.
v2 (code review 14:32 UTC): the region is blended into the CURRENT window pixels only inside the person masks (box +12 px,
blurred 6 px; +40 px boxes for people put back to their original pixels), with every sign box +24 px cut out, so newer
edits around the people (other regions, signature removals, board fixes) are kept. A first apply of a region writes only
where region_after differs from region_before; a superseding version (_r / _t of a region already applied) writes only the
people it changed. Every sign board in each window must stay pixel-identical, else nothing is written. Windows are copied
to out/win/history first and saved atomically (tmp + os.replace, then a full decode check).
Usage: apply_region.py <pilot dir>      (then build.py; nothing is applied by the pilot itself)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json, os
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image, ImageFilter
import keep, geom as G
Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent; W = ROOT / "out/win"; U = G.UP
D = Path(sys.argv[1]); meta = json.load(open(D / "people.json")); X0, Y0, RW, RH = meta["region"]
fam = lambda n: n[:-2] if n.endswith(("_r", "_t")) else n
applied = set()
if (ROOT / "data/apply_region_log.jsonl").exists():
    for l in open(ROOT / "data/apply_region_log.jsonl"):
        try: applied.add(fam(json.loads(l)["region"]))
        except Exception: pass
superseding = fam(D.name) in applied and D.name != fam(D.name)
people = list(range(len(meta["people"]))); grow = {}
if superseding and (D / "retry.json").exists(): people = [r["i"] for r in json.load(open(D / "retry.json"))["people"]]
elif superseding and (D / "restored.json").exists(): people = [r["i"] for r in json.load(open(D / "restored.json"))["restored"]]
if (D / "restored.json").exists(): grow.update({r["i"]: 40 for r in json.load(open(D / "restored.json"))["restored"]})
if (D / "retry.json").exists(): grow.update({r["i"]: 40 for r in json.load(open(D / "retry.json"))["people"] if not r.get("ok")})
m = np.zeros((RH, RW), np.uint8)
for i in people:
    x0, y0, x1, y1 = meta["people"][i]["box"]; g = grow.get(i, 12); m[max(0, y0 - g):y1 + g, max(0, x0 - g):x1 + g] = 255
signs = [(it["x"] * 4, it["y"] * 4, it["w"] * 4, it["h"] * 4) for c in json.load(open(ROOT / "data/sign_clusters.json")) for it in c["items"]]
for (x, y, w, h) in signs:
    m[max(0, y - Y0 - 24):max(0, y - Y0 + h + 24), max(0, x - X0 - 24):max(0, x - X0 + w + 24)] = 0
alpha = Image.fromarray(m).filter(ImageFilter.GaussianBlur(6)); del m
for (x, y, w, h) in signs:                              # the blur must not reach into a board either
    alpha.paste(0, (max(0, x - X0 - 2), max(0, y - Y0 - 2), max(0, x - X0 + w + 2), max(0, y - Y0 + h + 2)))
A = Image.open(D / "region_before.png").convert("RGB"); B = Image.open(D / "region_after.png").convert("RGB")
touched = []
with keep.window_lock():
    for i in range(G.N):
        ox = G.x0(i) * U; ww = G.WIN_W * U
        a0, a1 = max(X0, ox), min(X0 + RW, ox + ww)
        if a0 >= a1: continue
        box = (a0 - X0, 0, a1 - X0, RH)
        al = np.asarray(alpha.crop(box), np.float32) / 255
        rb = np.asarray(B.crop(box))
        if not superseding: al *= np.any(np.asarray(A.crop(box)) != rb, axis=2)
        if not (al > 0).any(): continue
        p8 = W / f"w{i:02d}_8k.png"; win = np.array(Image.open(p8).convert("RGB")); sub = win[Y0:Y0 + RH, a0 - ox:a1 - ox]
        before_signs = [win[y:y + h, max(0, x - ox):max(0, x + w - ox)].copy() for (x, y, w, h) in signs if x + w > ox and x < ox + ww]
        sel = al > 0; a3 = al[sel][:, None]
        sub[sel] = (rb[sel].astype(np.float32) * a3 + sub[sel].astype(np.float32) * (1 - a3)).round().astype(np.uint8)
        after_signs = [win[y:y + h, max(0, x - ox):max(0, x + w - ox)] for (x, y, w, h) in signs if x + w > ox and x < ox + ww]
        if any((b != a).any() for b, a in zip(before_signs, after_signs)): sys.exit(f"w{i:02d}: a sign board would change; nothing written")
        keep.backup(p8, f"people_{D.name}")
        tmp = p8.with_suffix(".tmp.png"); Image.fromarray(win).save(tmp, compress_level=1); Image.open(tmp).load(); os.replace(tmp, p8)
        touched.append((i, int(sel.sum())))
rec = dict(region=D.name, version=2, superseding=superseding, people=len(people), touched=touched)
with open(ROOT / "data/apply_region_log.jsonl", "a") as f: f.write(json.dumps(rec) + "\n")
print(json.dumps(rec))
