"""New staged version of a people region with some people put back to their ORIGINAL pixels (region_before), feathered.
Used when a person still fails after the targeted fixes: the rest of the region applies, that person stays as painted before.
Usage: restore_people.py <src pilot dir> <new pilot dir> <person index> [...]   (indices of people.json, as in checks.json)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 4 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json, shutil
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
Image.MAX_IMAGE_PIXELS = None
S, D = Path(sys.argv[1]), Path(sys.argv[2]); idx = [int(v) for v in sys.argv[3:]]
if (D / "region_after.png").exists(): sys.exit(f"{D} exists; pick a new name")
D.mkdir(parents=True, exist_ok=True)
for f in ("people.json", "log.json", "region_before.png"): shutil.copy2(S / f, D / f)
meta = json.load(open(S / "people.json"))
A = np.asarray(Image.open(S / "region_before.png").convert("RGB")); B = np.array(Image.open(S / "region_after.png").convert("RGB"))
rec = []
for i in idx:
    x0, y0, x1, y1 = meta["people"][i]["box"]; g = 40
    bx = (max(0, x0 - g), max(0, y0 - g), min(B.shape[1], x1 + g), min(B.shape[0], y1 + g))
    m = np.zeros((bx[3] - bx[1], bx[2] - bx[0]), np.uint8); m[g // 2:-g // 2 or None, g // 2:-g // 2 or None] = 255
    for c in json.load(open(Path(__file__).resolve().parent.parent / "data/sign_clusters.json")):   # review #1: never touch a board
        for it in c["items"]:
            x, y, w, h = (it[k] * 4 for k in "xywh"); x -= meta["region"][0] + bx[0]; y -= meta["region"][1] + bx[1]
            m[max(0, y - 24):max(0, y + h + 24), max(0, x - 24):max(0, x + w + 24)] = 0
    a = np.asarray(Image.fromarray(m).filter(ImageFilter.GaussianBlur(6)), np.float32)[..., None] / 255
    sl = (slice(bx[1], bx[3]), slice(bx[0], bx[2]))
    B[sl] = (A[sl] * a + B[sl] * (1 - a)).round().astype(np.uint8)
    rec.append(dict(i=i, box=list(bx)))
Image.fromarray(B).save(D / "region_after.png")
json.dump(dict(src=S.name, restored=rec), open(D / "restored.json", "w"), indent=1)
print(json.dumps(dict(src=S.name, new=D.name, restored=idx)))
