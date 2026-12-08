"""Carry a 2K region fix to 8K the way the board fixes are: upscale a 1024 px crop of the stitched 2K windows to 4K
with the upscale task, soften it until its edge steepness matches the 8K area it replaces (within 15%), and paste
the region with a feathered edge into every 8K window that covers it (each window copied to history first).
Usage: region_up8k.py <tag> <x> <y> <w> <h>   (2K scroll coordinates of the fixed region)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 6 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
import pyvips
from PIL import Image, ImageFilter
import nb, keep, geom as G, stitch, fixboard8k as FB
Image.MAX_IMAGE_PIXELS = None
ROOT = nb.ROOT; W = ROOT / "out/win"; F = ROOT / "out/fix/region_up8k"; F.mkdir(parents=True, exist_ok=True); U = G.UP
tag = keep.fresh_tag(F, sys.argv[1], "_2k.png"); x, y, w, h = map(int, sys.argv[2:6])
p2 = ROOT / ".cache/scroll2k.png"; keep.backup(p2, f"pre_{tag}")
stitch.stitch([W / f"w{i:02d}.png" for i in range(G.N)], 1, str(p2)); S = Image.open(p2).convert("RGB")
cx = int(min(max(0, x + w / 2 - 512), S.width - 1024)); cy = int(min(max(0, y + h / 2 - 512), S.height - 1024))
S.crop((cx, cy, cx + 1024, cy + 1024)).save(F / f"{tag}_2k.png")
r = nb.call(f"{tag}_up", F / f"{tag}_4k", None, images=[F / f"{tag}_2k.png"], size="4K", task="upscale")
if not r["files"]: sys.exit(f"upscale failed: {r.get('error')}")
up = Image.open(F / f"{tag}_4k.png").convert("RGB").resize((4096, 4096), Image.LANCZOS)
m = 24; bx = ((x - cx) * U - m, (y - cy) * U - m, (x - cx + w) * U + m, (y - cy + h) * U + m)
X, Y = x * U - m, y * U - m; BW, BH = bx[2] - bx[0], bx[3] - bx[1]
big = pyvips.Image.new_from_file(str(ROOT / ".cache/scroll8k.tif"))
old = Image.fromarray(big.crop(X, Y, BW, BH).numpy()[..., :3]); old.save(F / f"{tag}_8k_before.png")
src = up.crop(bx); target = FB.ew(old); best = (9, 0, src)
for s in (0, 0.4, 0.7, 1.0, 1.3, 1.6, 2.0):
    c = src.filter(ImageFilter.GaussianBlur(s)) if s else src; e = FB.ew(c)
    if target and abs(e / target - 1) < best[0]: best = (abs(e / target - 1), s, c)
src = best[2]; src.save(F / f"{tag}_8k_after_region.png")
mk = np.zeros((BH, BW), np.uint8); mk[m // 2:-(m // 2), m // 2:-(m // 2)] = 255
a = np.asarray(Image.fromarray(mk).filter(ImageFilter.GaussianBlur(8)), np.float32)[..., None] / 255
touched = []
for i in range(G.N):
    ox = G.x0(i) * U; ww = G.WIN_W * U
    if X + BW <= ox or X >= ox + ww: continue
    p8 = W / f"w{i:02d}_8k.png"; keep.lock_acquire(); keep.backup(p8, tag); win = Image.open(p8).convert("RGB")
    a0 = max(0, X - ox); a1 = min(ww, X + BW - ox); sx = a0 + ox - X
    reg = np.asarray(win.crop((a0, Y, a1, Y + BH)), np.float32); aa = a[:, sx:sx + a1 - a0]
    out = np.asarray(src, np.float32)[:, sx:sx + a1 - a0] * aa + reg * (1 - aa)
    win.paste(Image.fromarray(out.round().astype(np.uint8)), (a0, Y)); keep.save_window(win, p8); keep.lock_release(); touched.append(i)
rec = dict(tag=tag, box2k=[x, y, w, h], blur=best[1], edge_ratio=round(1 + best[0], 3), touched=touched)
with open(ROOT / "data/region_up8k_log.jsonl", "a") as f: f.write(json.dumps(rec) + "\n")
print(json.dumps(rec))
