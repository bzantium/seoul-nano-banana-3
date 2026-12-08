"""Targeted fix: mask-edit a region given in 2K scroll coordinates, paste the result into every window
that covers it (same pixels in overlaps). Usage: patch.py <tag> <x> <y> <w> <h> <prompt-file>
Prints the windows touched; re-upscale the ones whose visible part changed."""
import sys
if __name__ == "__main__" and (len(sys.argv) < 7 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import sys, shutil
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image, ImageFilter
import nb, geom as G, stitch
ROOT = nb.ROOT; W = ROOT / "out/win"; F = ROOT / "out/fix"
F.mkdir(parents=True, exist_ok=True); (ROOT / ".cache").mkdir(exist_ok=True)

def main(tag, x, y, w, h, prompt):
    S2 = ROOT / ".cache/scroll2k.png"
    stitch.stitch([W / f"w{i:02d}.png" for i in range(G.N)], 1, str(S2))
    S = Image.open(S2).convert("RGB")
    cx = int(min(max(0, x + w / 2 - 512), S.width - 1024)); cy = int(min(max(0, y + h / 2 - 512), S.height - 1024))
    S.crop((cx, cy, cx + 1024, cy + 1024)).save(F / f"{tag}_base.png")
    m = np.zeros((1024, 1024), np.uint8); m[y - cy:y - cy + h, x - cx:x - cx + w] = 255
    Image.fromarray(m, "L").save(F / f"{tag}_mask.png")
    r = nb.call(f"fix_{tag}", F / f"{tag}_fixed", prompt, images=[(F / f"{tag}_base.png", "base_image"), (F / f"{tag}_mask.png", "mask")],
                size="1K", ar="1:1")
    if not r["files"]: print("!! failed"); return
    fx = np.asarray(Image.open(F / f"{tag}_fixed.png").convert("RGB"), np.float32)
    a = np.asarray(Image.open(F / f"{tag}_mask.png").filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(3)), np.float32)[..., None] / 255
    for i in range(G.N):
        ox = G.x0(i); lx0, lx1 = max(x, ox), min(x + w, ox + G.WIN_W)
        if lx1 <= lx0: continue
        p = W / f"w{i:02d}.png"; bk = W / f"w{i:02d}_pre_{tag}.png"
        if not bk.exists(): shutil.copy(p, bk)                 # keep the first backup if a tag is rerun
        win = np.asarray(Image.open(p).convert("RGB"), np.float32).copy()
        wx0, wx1 = max(0, cx - ox), min(G.WIN_W, cx + 1024 - ox)
        fa = fx[:, wx0 + ox - cx:wx1 + ox - cx]; aa = a[:, wx0 + ox - cx:wx1 + ox - cx]
        win[cy:cy + 1024, wx0:wx1] = fa * aa + win[cy:cy + 1024, wx0:wx1] * (1 - aa)
        Image.fromarray(win.round().astype(np.uint8)).save(p)
        print(f"TOUCHED w{i:02d} local x {lx0-ox}..{lx1-ox}")

if __name__ == "__main__":
    t, x, y, w, h, pf = sys.argv[1:7]
    main(t, int(x), int(y), int(w), int(h), Path(pf).read_text())
