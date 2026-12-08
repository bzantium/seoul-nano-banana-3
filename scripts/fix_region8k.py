"""Repaint one region of the final 8K scroll as a hard-mask edit at 8K scale (a 2048 px crop, 2K output, so the
repaint lands 1:1), then paste it into every 8K window that covers it with a feathered mask.
Usage: fix_region8k.py <tag> <x> <y> <w> <h> <prompt file> [margin]   (8K scroll coordinates)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 7 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import json, shutil
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, pyvips
from PIL import Image, ImageFilter
import nb, geom as G
Image.MAX_IMAGE_PIXELS = None
ROOT = nb.ROOT; W = ROOT / "out/win"; F = ROOT / "out/fix/region"; F.mkdir(parents=True, exist_ok=True)
C = 2048; U = G.UP

def main(tag, x, y, w, h, prompt, margin=40):
    big = pyvips.Image.new_from_file(str(ROOT / ".cache/scroll8k.tif"))
    cx = int(min(max(0, x + w / 2 - C / 2), big.width - C)); cy = int(min(max(0, y + h / 2 - C / 2), big.height - C))
    base = Image.fromarray(big.crop(cx, cy, C, C).numpy()).convert("RGB"); base.save(F / f"{tag}_base.png")
    m = np.zeros((C, C), np.uint8); m[y - margin - cy:y + h + margin - cy, x - margin - cx:x + w + margin - cx] = 255
    Image.fromarray(m, "L").save(F / f"{tag}_mask.png")
    r = nb.call(f"region_{tag}", F / f"{tag}_fixed", prompt, images=[(F / f"{tag}_base.png", "base_image"), (F / f"{tag}_mask.png", "mask")],
                size="2K", ar="1:1")
    if not r["files"]: print("!! failed"); return
    fx = Image.open(F / f"{tag}_fixed.png").convert("RGB")
    if fx.size != (C, C): fx = fx.resize((C, C), Image.LANCZOS)
    a = np.asarray(Image.fromarray(m, "L").filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(10)), np.float32)[..., None] / 255
    cur = np.asarray(fx, np.float32) * a + np.asarray(base, np.float32) * (1 - a)
    Image.fromarray(cur.round().astype(np.uint8)).save(F / f"{tag}_final.png")
    touched = []
    for i in range(G.N):
        ox = G.x0(i) * U; ww = G.WIN_W * U
        if cx + C <= ox or cx >= ox + ww: continue
        p8 = W / f"w{i:02d}_8k.png"; bk = W / f"w{i:02d}_8k_pre_{tag}.png"
        if not bk.exists(): shutil.copy(p8, bk)
        win = Image.open(bk).convert("RGB"); x0w = max(0, cx - ox); x1w = min(ww, cx + C - ox); sx = x0w + ox - cx
        reg = np.asarray(win.crop((x0w, cy, x1w, cy + C)), np.float32); aa = a[:, sx:sx + x1w - x0w]
        out = np.asarray(fx, np.float32)[:, sx:sx + x1w - x0w] * aa + reg * (1 - aa)
        win.paste(Image.fromarray(out.round().astype(np.uint8)), (x0w, cy)); win.save(p8); touched.append(i)
    print(json.dumps({"region": tag, "box8k": [x, y, w, h], "crop8k": [cx, cy], "touched": touched}))

if __name__ == "__main__":
    a = sys.argv[1:]
    main(a[0], *map(int, a[1:5]), Path(a[5]).read_text(), *(int(v) for v in a[6:7]))
