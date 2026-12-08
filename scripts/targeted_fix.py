"""Make a new staged version of a people region with one targeted repaint on top of an earlier version.
The new folder gets people.json, log.json and region_before.png of the source and a new region_after.png; the edit is a
hard-mask edit on a 2048 crop, softened to parity with the paint around it, pasted with a feather.
Usage: targeted_fix.py <src pilot dir> <new pilot dir> <x> <y> <w> <h> <prompt file>   (8K scroll coordinates)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 8 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json, shutil
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image, ImageFilter
import nb
Image.MAX_IMAGE_PIXELS = None
S, D = Path(sys.argv[1]), Path(sys.argv[2]); x, y, w, h = map(int, sys.argv[3:7]); P = Path(sys.argv[7]).read_text().strip()
if D.exists() and (D / "region_after.png").exists(): sys.exit(f"{D} exists; pick a new name")
D.mkdir(parents=True, exist_ok=True)
for f in ("people.json", "log.json", "region_before.png"): shutil.copy2(S / f, D / f)
X0, Y0 = json.load(open(S / "people.json"))["region"][:2]
src = Image.open(S / "region_after.png").convert("RGB"); bef = Image.open(D / "region_before.png").convert("RGB")
box = (x - X0, y - Y0, x - X0 + w, y - Y0 + h)
cx = int(min(max(0, (box[0] + box[2]) // 2 - 1024), src.width - 2048)); cy = int(min(max(0, (box[1] + box[3]) // 2 - 1024), src.height - 2048))
base = src.crop((cx, cy, cx + 2048, cy + 2048)); base.save(D / "fix_base.png")
m = np.zeros((2048, 2048), np.uint8); m[max(0, box[1] - cy - 12):box[3] - cy + 12, max(0, box[0] - cx - 12):box[2] - cx + 12] = 255
Image.fromarray(m).save(D / "fix_mask.png")
r = nb.call(f"targeted_{D.name}", D / "fix_fixed", P, images=[(D / "fix_base.png", "base_image"), (D / "fix_mask.png", "mask")], size="2K", ar="1:1")
if not r["files"]: sys.exit(f"edit failed: {r.get('error')}")
fx = Image.open(D / "fix_fixed.png").convert("RGB").resize((2048, 2048), Image.LANCZOS)
def ew(img, mm):
    g = np.asarray(img.convert("L"), np.float32); gx = np.zeros_like(g); gy = np.zeros_like(g)
    gx[:, 1:-1] = (g[:, 2:] - g[:, :-2]) / 2; gy[1:-1] = (g[2:] - g[:-2]) / 2; gm = np.hypot(gx, gy)
    L = img.convert("L"); rng = np.asarray(L.filter(ImageFilter.MaxFilter(9)), np.float32) - np.asarray(L.filter(ImageFilter.MinFilter(9)), np.float32)
    sel = mm & (rng > 40); e = sel & (gm > np.percentile(gm[sel], 80)); return float((gm[e] / rng[e]).mean())
mm = m > 0; ring = np.zeros_like(mm)
ring[max(0, box[1] - cy - 200):box[3] - cy + 200, max(0, box[0] - cx - 200):box[2] - cx + 200] = True; ring &= ~mm
tgt = ew(base, ring)
for sg in (0, 0.4, 0.7, 1.0, 1.3, 1.6, 2.0):
    c = fx.filter(ImageFilter.GaussianBlur(sg)) if sg else fx
    if ew(c, mm) / tgt <= 1.0: break
a = np.asarray(Image.fromarray(m).filter(ImageFilter.GaussianBlur(6)), np.float32)[..., None] / 255
arr = np.array(src); reg = arr[cy:cy + 2048, cx:cx + 2048].astype(np.float32)
arr[cy:cy + 2048, cx:cx + 2048] = (np.asarray(c, np.float32) * a + reg * (1 - a)).round().astype(np.uint8)
Image.fromarray(arr).save(D / "region_after.png")
cr = (max(0, box[0] - 200), max(0, box[1] - 150), min(src.width, box[2] + 200), min(src.height, box[3] + 100))
row = [I.crop(cr) for I in (bef, src, Image.fromarray(arr))]; sh = Image.new("RGB", (row[0].width * 3 + 12, row[0].height))
for k, i in enumerate(row): sh.paste(i, (k * (row[0].width + 6), 0))
sh.save(D / "fix_before_src_new.jpg", quality=88)
rec = dict(src=S.name, new=D.name, box8k=[x, y, w, h], blur=sg, ratio=round(ew(c, mm) / tgt, 3))
with open(D / "targeted_fix.json", "w") as f: json.dump(rec, f)
print(json.dumps(rec))
