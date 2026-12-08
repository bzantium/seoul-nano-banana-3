"""Bring an 8K-scale region fix (fix_region8k.py) down into the 2K windows, so the next 2K->8K upscale carries it.
Usage: region_to2k.py <tag> <crop x> <crop y>   (8K scroll coordinates of the 2048 px crop)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 4 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import shutil
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image, ImageFilter
import geom as G
ROOT = Path(__file__).resolve().parent.parent; W = ROOT / "out/win"; F = ROOT / "out/fix/region"
tag, cx, cy = sys.argv[1], int(sys.argv[2]) // 4, int(sys.argv[3]) // 4
fx = Image.open(F / f"{tag}_fixed.png").convert("RGB").resize((512, 512), Image.LANCZOS)
m = Image.open(F / f"{tag}_mask.png").resize((512, 512), Image.BOX)
a = np.asarray(m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(2.5)), np.float32)[..., None] / 255
for i in range(G.N):
    ox = G.x0(i)
    if cx + 512 <= ox or cx >= ox + G.WIN_W: continue
    p = W / f"w{i:02d}.png"; bk = W / f"w{i:02d}_pre_{tag}.png"
    if not bk.exists(): shutil.copy(p, bk)
    win = Image.open(bk).convert("RGB"); x0 = max(0, cx - ox); x1 = min(G.WIN_W, cx + 512 - ox); sx = x0 + ox - cx
    reg = np.asarray(win.crop((x0, cy, x1, cy + 512)), np.float32); aa = a[:, sx:sx + x1 - x0]
    out = np.asarray(fx, np.float32)[:, sx:sx + x1 - x0] * aa + reg * (1 - aa)
    win.paste(Image.fromarray(out.round().astype(np.uint8)), (x0, cy)); win.save(p); print("2K", i)
