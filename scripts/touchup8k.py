"""Fix boards whose letters the whole-window 2K->8K upscale changed: upscale a 1024 px crop of the current 2K scroll
around them with the same upscale task (4x), read each board back, and paste only the boards that now read right
into the 8K windows with a soft edge. Usage: touchup8k.py <window> ...   (uses the failures in data/readback8k.jsonl)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json, shutil
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image, ImageFilter
import nb, keep, geom as G, stitch, vision
Image.MAX_IMAGE_PIXELS = None
ROOT = nb.ROOT; W = ROOT / "out/win"; F = ROOT / "out/fix/touch8k"; F.mkdir(parents=True, exist_ok=True); U = G.UP

from strict_read import read

wins = {int(a) for a in sys.argv[1:]}; cl = json.load(open(ROOT / "data/sign_clusters.json"))
last = {}
for l in open(ROOT / "data/readback8k_strict.jsonl"):
    r = json.loads(l); last[(r["cluster"], r["text"])] = r
bad = [r for r in last.values() if not r["ok"] and r["win"] in wins]
items = [(r["cluster"], next(i for i in cl[r["cluster"]]["items"] if i["text"] == r["text"])) for r in bad]
print("to fix:", [(c, i["text"]) for c, i in items], flush=True)
S = None; groups = []
for c, it in items:                                   # group boards that fit in one 1024 crop
    for g in groups:
        if max(abs(it["x"] - g[0][1]["x"]), abs(it["y"] - g[0][1]["y"])) < 700: g.append((c, it)); break
    else: groups.append([(c, it)])
for n, g in enumerate(groups):
    if S is None:
        p = ROOT / ".cache/scroll2k.png"; stitch.stitch([W / f"w{i:02d}.png" for i in range(G.N)], 1, str(p)); S = Image.open(p).convert("RGB")
    xs = [i["x"] + i["w"] / 2 for _, i in g]; ys = [i["y"] + i["h"] / 2 for _, i in g]
    cx = int(min(max(0, sum(xs) / len(xs) - 512), S.width - 1024)); cy = int(min(max(0, sum(ys) / len(ys) - 512), S.height - 1024))
    tag = keep.fresh_tag(F, f"tu_{g[0][0]}_{n}_{cx}", "_2k.png"); S.crop((cx, cy, cx + 1024, cy + 1024)).save(F / f"{tag}_2k.png")
    todo = list(g); done = []
    for attempt in range(2):
        if not todo: break
        r = nb.call(f"{tag}_up{attempt}", F / f"{tag}_4k_{attempt}", None, images=[F / f"{tag}_2k.png"], size="4K", task="upscale")
        if not r["files"]: continue
        up = Image.open(F / f"{tag}_4k_{attempt}.png").convert("RGB")
        if up.size != (4096, 4096): up = up.resize((4096, 4096), Image.LANCZOS)
        for c, it in list(todo):
            bx = ((it["x"] - cx) * U - 24, (it["y"] - cy) * U - 24, (it["x"] - cx + it["w"]) * U + 24, (it["y"] - cy + it["h"]) * U + 24)
            got, ok = read(up.crop(bx), it["text"], it.get("accept", ())); print(c, it["text"], attempt, got, ok, flush=True)
            if ok: done.append((c, it, up)); todo.remove((c, it))
    for c, it, up in done:
        m = 40; x0, y0 = (it["x"] - cx) * U - m, (it["y"] - cy) * U - m; w, h = it["w"] * U + 2 * m, it["h"] * U + 2 * m
        src = up.crop((x0, y0, x0 + w, y0 + h)); mk = np.zeros((h, w), np.uint8); mk[m - 8:-(m - 8), m - 8:-(m - 8)] = 255
        a = np.asarray(Image.fromarray(mk).filter(ImageFilter.GaussianBlur(12)), np.float32)[..., None] / 255
        X, Y = cx * U + x0, cy * U + y0
        for i in range(G.N):
            ox = G.x0(i) * U; ww = G.WIN_W * U
            if X + w <= ox or X >= ox + ww: continue
            p8 = W / f"w{i:02d}_8k.png"; keep.lock_acquire(); keep.backup(p8, tag); win = Image.open(p8).convert("RGB")
            a0 = max(0, X - ox); a1 = min(ww, X + w - ox); sx = a0 + ox - X
            reg = np.asarray(win.crop((a0, Y, a1, Y + h)), np.float32)
            out = np.asarray(src, np.float32)[:, sx:sx + a1 - a0] * a[:, sx:sx + a1 - a0] + reg * (1 - a[:, sx:sx + a1 - a0])
            win.paste(Image.fromarray(out.round().astype(np.uint8)), (a0, Y)); keep.save_window(win, p8); keep.lock_release()
        with open(ROOT / "data/touchup8k_log.jsonl", "a") as f: f.write(json.dumps({"cluster": c, "text": it["text"], "crop2k": [cx, cy], "ok": True}, ensure_ascii=False) + "\n")
    for c, it in todo:
        with open(ROOT / "data/touchup8k_log.jsonl", "a") as f: f.write(json.dumps({"cluster": c, "text": it["text"], "crop2k": [cx, cy], "ok": False}, ensure_ascii=False) + "\n")
