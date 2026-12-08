"""Repaint one board directly at 8K scale (for glyphs the 1K->4K upscale embellishes, e.g. small hanja): crop 1024 px of
the final 8K scroll around the board, hard-mask edit with the same item description, read back, paste into the 8K windows.
Usage: fix8k.py <cluster id>   (uses the cluster's items; boxes in 2K scroll coordinates)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import json, shutil, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, pyvips
from PIL import Image, ImageFilter
import nb, geom as G, signfix, keep
Image.MAX_IMAGE_PIXELS = None
ci = int(sys.argv[1]); c = json.load(open(nb.ROOT / "data/sign_clusters.json"))[ci]; U = G.UP
big = pyvips.Image.new_from_file(str(nb.ROOT / ".cache/scroll8k.tif"))
cx = int((c["x0"] + c["x1"]) / 2 * U - 512); cy = int(min(max(0, (c["y0"] + c["y1"]) / 2 * U - 512), big.height - 1024))
base = Image.fromarray(big.crop(cx, cy, 1024, 1024).numpy()).convert("RGB")
items = [dict(it, x=it["x"] * U, y=it["y"] * U, w=it["w"] * U, h=it["h"] * U) for it in c["items"]]
bx = signfix.boxes_in(dict(c, pad=c.get("pad", 4) * U), cx, cy, items)
out = signfix.edit(f"c{ci}_8k", base, items, bx)
res = [[it["text"], *signfix.readback(out, b, it["text"])] for it, b in zip(items, bx)]
m = np.zeros((1024, 1024), np.uint8)
for b in bx: m[b[1]:b[3], b[0]:b[2]] = 255
cur = Image.fromarray(signfix.paste(base, out, m, 6).round().astype(np.uint8)); cur.save(signfix.F / f"c{ci}_8k_final.png")
for i in range(G.N):
    ox = G.x0(i) * U; ww = G.WIN_W * U
    if cx + 1024 <= ox or cx >= ox + ww: continue
    p8 = signfix.W / f"w{i:02d}_8k.png"
    if not (signfix.W / f"w{i:02d}_8k_presign.png").exists(): shutil.copy(p8, signfix.W / f"w{i:02d}_8k_presign.png")
    keep.lock_acquire(); keep.backup(p8, f"fix8k_c{ci}"); win = Image.open(p8).convert("RGB"); x0w = max(0, cx - ox); x1w = min(ww, cx + 1024 - ox)
    region = win.crop((x0w, cy, x1w, cy + 1024)); sx = x0w + ox - cx
    win.paste(Image.fromarray(signfix.paste(region, cur.crop((sx, 0, sx + x1w - x0w, 1024)), m[:, sx:sx + x1w - x0w], 6).round().astype(np.uint8)), (x0w, cy))
    keep.save_window(win, p8); keep.lock_release(); print("pasted", i)
print(json.dumps({"cluster8k": ci, "crop8k": [cx, cy], "signs": res}, ensure_ascii=False))
