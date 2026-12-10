"""Repaint one region of the final 8K scroll as a hard-mask edit at 8K scale (a 2048 px crop, 2K output, so the
repaint lands 1:1), then paste it into every 8K window that covers it with a feathered mask.
Usage: fix_region8k.py <tag> <x> <y> <w> <h> <prompt file> [margin]   (8K scroll coordinates)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 7 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import json, os, shutil
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, pyvips
from PIL import Image, ImageFilter
import keep, nb, geom as G
Image.MAX_IMAGE_PIXELS = None
ROOT = nb.ROOT; W = ROOT / "out/win"; F = ROOT / "out/fix/region"; F.mkdir(parents=True, exist_ok=True)
C = 2048; U = G.UP

def main(tag, x, y, w, h, prompt, margin=40):
    tag = keep.fresh_tag(F, tag)            # a rerun gets new names; earlier outputs stay
    big = pyvips.Image.new_from_file(str(ROOT / ".cache/scroll8k.tif"))
    cx = int(min(max(0, x + w / 2 - C / 2), big.width - C)); cy = int(min(max(0, y + h / 2 - C / 2), big.height - C))
    base = Image.fromarray(big.crop(cx, cy, C, C).numpy()).convert("RGB"); base.save(F / f"{tag}_base.png")
    send = F / f"{tag}_base.png"
    if os.environ.get("ERASE_FIRST"):        # fill dark strokes in the box with the blurred wash around them, so the model has no glyph to copy
        arr = np.asarray(base, np.float32); L = arr.mean(2); bx = (slice(y - cy - 8, y + h - cy + 8), slice(x - cx - 8, x + w - cx + 8))
        loc = np.asarray(Image.fromarray(L.astype(np.uint8)).filter(ImageFilter.MedianFilter(31)), np.float32)
        st = np.zeros(L.shape, bool); st[bx] = L[bx] < loc[bx] - float(os.environ.get("ERASE_T", "25"))
        st = np.asarray(Image.fromarray((st * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0
        wgt = (~st).astype(np.float32); gb = lambda im: np.asarray(Image.fromarray(im).filter(ImageFilter.GaussianBlur(20)), np.float32)
        num = np.stack([gb((arr[..., k] * wgt).astype(np.float32).clip(0, 255).astype(np.uint8)) for k in range(3)], -1); den = gb((wgt * 255).astype(np.uint8))[..., None] / 255
        fill = num / np.maximum(den, 1e-3); er = arr.copy(); er[st] = fill[st]
        Image.fromarray(er.clip(0, 255).astype(np.uint8)).save(F / f"{tag}_erased.png"); send = F / f"{tag}_erased.png"
    m = np.zeros((C, C), np.uint8); m[y - margin - cy:y + h + margin - cy, x - margin - cx:x + w + margin - cx] = 255
    Image.fromarray(m, "L").save(F / f"{tag}_mask.png")
    r = nb.call(f"region_{tag}", F / f"{tag}_fixed", prompt, images=[(send, "base_image"), (F / f"{tag}_mask.png", "mask")],
                size="2K", ar="1:1", model_id=os.environ.get("SCROLL_MODEL"))   # nb.model(): the public id first
    if not r["files"]: print("!! failed"); return
    fx = Image.open(F / f"{tag}_fixed.png").convert("RGB")
    if fx.size != (C, C): fx = fx.resize((C, C), Image.LANCZOS)
    a = np.asarray(Image.fromarray(m, "L").filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(10)), np.float32)[..., None] / 255
    cur = np.asarray(fx, np.float32) * a + np.asarray(base, np.float32) * (1 - a)
    Image.fromarray(cur.round().astype(np.uint8)).save(F / f"{tag}_final.png")
    touched = []
    lock = keep.window_lock(); lock.__enter__()
    for i in range(G.N):
        ox = G.x0(i) * U; ww = G.WIN_W * U
        if cx + C <= ox or cx >= ox + ww: continue
        p8 = W / f"w{i:02d}_8k.png"; bk = W / f"w{i:02d}_8k_pre_{tag}.png"
        if not bk.exists(): shutil.copy(p8, bk)
        keep.backup(p8, f"region_{tag}")
        win = Image.open(bk).convert("RGB"); x0w = max(0, cx - ox); x1w = min(ww, cx + C - ox); sx = x0w + ox - cx
        reg = np.asarray(win.crop((x0w, cy, x1w, cy + C)), np.float32); aa = a[:, sx:sx + x1w - x0w]
        out = np.asarray(fx, np.float32)[:, sx:sx + x1w - x0w] * aa + reg * (1 - aa)
        win.paste(Image.fromarray(out.round().astype(np.uint8)), (x0w, cy)); keep.save_window(win, p8); touched.append(i)
    lock.__exit__(None, None, None)
    print(json.dumps({"region": tag, "box8k": [x, y, w, h], "crop8k": [cx, cy], "touched": touched}))

if __name__ == "__main__":
    a = sys.argv[1:]
    main(a[0], *map(int, a[1:5]), Path(a[5]).read_text(), *(int(v) for v in a[6:7]))
