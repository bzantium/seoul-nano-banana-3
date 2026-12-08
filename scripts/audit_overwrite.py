"""Audit v2: which pixels did a people apply overwrite that a DIFFERENT operation had changed before it (another region's
apply, a signature removal)? Per window, all operations in out/win/history are replayed in order; a last-writer map
records which operation family last changed each pixel (|diff| > 3). Overwrites of another family's pixels are
regressions candidates; a map PNG and a before/after crop sheet are written per finding.
Families: w08_v7_r / w08_v7_t -> w08_v7; han_v4_r / _t -> han_v4; region_sigS6_v2 -> sigS6_v2 (each sig run its own).
Usage: audit_overwrite.py   -> out/audit/overwrite_vN.json"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 1 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json
from pathlib import Path
import numpy as np, pyvips
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent; HI = ROOT / "out/win/history"; O = ROOT / "out/audit"; O.mkdir(parents=True, exist_ok=True)
pyvips.cache_set_max(0); WW, HH = 6120, 10880
def fam(f):
    t = f.name.split("Z__", 1)[1][:-4]
    if t.startswith("people_"):
        t = t[7:]
        for suf in ("_r", "_t"):
            if t.endswith(suf): t = t[: -len(suf)]
        return "people:" + t
    return t
files = sorted(HI.glob("w??_8k__*Z__*.png"), key=lambda p: (p.name[:3], p.name.split("__")[1]))
byw = {}
for f in files: byw.setdefault(int(f.name[1:3]), []).append(f)
rep = []
for i, fs in sorted(byw.items()):
    if not any("people_" in f.name for f in fs): continue
    seq = fs + [ROOT / f"out/win/w{i:02d}_8k.png"]; names = ["-"] + [fam(f) for f in fs]; owner = np.zeros((HH, WW), np.uint8)
    for k, f in enumerate(fs):
        a = pyvips.Image.new_from_file(str(f), access="sequential")[:3]; b = pyvips.Image.new_from_file(str(seq[k + 1]), access="sequential")[:3]
        ch = np.ndarray(buffer=((a - b).abs() > 3).bandor().write_to_memory(), dtype=np.uint8, shape=[HH, WW]) > 0
        me = names.index(fam(f)) if fam(f) in names[1:k + 1] else k + 1
        if fam(f).startswith("people:"):
            other = ch & (owner != 0) & (owner != me) & np.isin(owner, [j for j, n in enumerate(names) if n != fam(f)])
            n = int(other.sum()); rec = dict(window=i, apply=f.name.split("Z__")[1][:-4], overwrote_px=n)
            if n:
                ys, xs = np.nonzero(other); rec["bbox_window"] = [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]
                vic = np.bincount(owner[other], minlength=256); rec["victims"] = {names[j]: int(vic[j]) for j in np.nonzero(vic)[0]}
                np.save(O / f"overwrite_w{i:02d}_{k:02d}.npy", np.packbits(other)); rec["mask"] = f"out/audit/overwrite_w{i:02d}_{k:02d}.npy"
            rep.append(rec); print(json.dumps(rec), flush=True)
        owner[ch] = me
        del ch
n = 1
while (O / f"overwrite_v{n}.json").exists(): n += 1
json.dump(rep, open(O / f"overwrite_v{n}.json", "w"), indent=1); print(O / f"overwrite_v{n}.json")
