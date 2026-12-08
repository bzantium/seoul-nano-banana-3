"""Repaint single boards directly at 8K scale when the 4x upscale keeps changing a letter: a 1024 px crop of the
8K window, hard-mask edit with hand-brushed lettering, strict read-back (1:1 and 2x), then the board is softened to
the edge steepness of the painting it sits in (blur chosen so its contrast-normalised edge steepness matches the
same board area before the edit, within 15%) and pasted with a soft edge into every 8K window that covers it.
Usage: fixboard8k.py <cluster>:<text> ...   (ERASE_FIRST=1 clears the area before lettering; ERASE_BOX=x,y,w,h widens it, 2K)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json, os, shutil
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image, ImageFilter
import nb, geom as G, strict_read as TU, keep
Image.MAX_IMAGE_PIXELS = None
ROOT = nb.ROOT; W = ROOT / "out/win"; F = ROOT / "out/fix/board8k"; F.mkdir(parents=True, exist_ok=True); U = G.UP

def ew(a):
    g = np.asarray(a.convert("L"), np.float32); gx = np.zeros_like(g); gy = np.zeros_like(g)
    gx[:, 1:-1] = (g[:, 2:] - g[:, :-2]) / 2; gy[1:-1] = (g[2:] - g[:-2]) / 2; gm = np.hypot(gx, gy)
    im = a.convert("L"); rng = np.asarray(im.filter(ImageFilter.MaxFilter(9)), np.float32) - np.asarray(im.filter(ImageFilter.MinFilter(9)), np.float32)
    e = (gm > np.percentile(gm, 95)) & (rng > 40); return float((gm[e] / rng[e]).mean()) if e.any() else 0.0

def top_window(x):                                   # the window drawn on top at scroll x (later windows cover earlier ones)
    return max(i for i in range(G.N) if G.x0(i) * U + (G.FEATHER[1] * U if i else 0) <= x < (G.x0(i) + G.WIN_W) * U)

def run(ci, it):
    x, y, w, h = it["x"] * U, it["y"] * U, it["w"] * U, it["h"] * U; i = top_window(x + w // 2); ox = G.x0(i) * U
    win = Image.open(W / f"w{i:02d}_8k.png").convert("RGB")
    cx = int(min(max(0, x + w / 2 - ox - 512), G.WIN_W * U - 1024)); cy = int(min(max(0, y + h / 2 - 512), win.height - 1024))
    base = win.crop((cx, cy, cx + 1024, cy + 1024)); tag = keep.fresh_tag(F, f"c{ci}_{it['k']}"); base.save(F / f"{tag}_base.png")
    m = np.zeros((1024, 1024), np.uint8); bx = (x - ox - cx - 12, y - cy - 12, x - ox - cx + w + 12, y - cy + h + 12); m[bx[1]:bx[3], bx[0]:bx[2]] = 255
    Image.fromarray(m).save(F / f"{tag}_mask.png")
    orig = base
    em = m.copy()
    if os.environ.get("ERASE_BOX"):                # optional wider erase area (2K x,y,w,h), e.g. to clear earlier attempts
        ex, ey, ew_, eh = (int(v) * U for v in os.environ["ERASE_BOX"].split(",")); em[:] = 0
        em[max(0, ey - cy):max(0, ey + eh - cy), max(0, ex - ox - cx):max(0, ex + ew_ - ox - cx)] = 255
    Image.fromarray(em).save(F / f"{tag}_emask.png")
    if os.environ.get("ERASE_FIRST"):              # the model copies broken glyphs it can see: clear them, then letter fresh
        r = nb.call(f"board8k_{tag}_erase", F / f"{tag}_erased", "Image 2 marks an area of this painting. Repaint only the white area as the plain "
                    "surface around it (same material, texture and light), with no letters, marks or lines. Keep everything else unchanged.",
                    images=[(F / f"{tag}_base.png", "base_image"), (F / f"{tag}_emask.png", "mask")], size="1K", ar="1:1", model_id=os.environ.get("SCROLL_MODEL") or None)
        if r["files"]:
            er = Image.open(F / f"{tag}_erased.png").convert("RGB").resize((1024, 1024), Image.LANCZOS); mm = np.asarray(Image.fromarray(em), np.float32)[..., None] / 255
            base = Image.fromarray((np.asarray(er, np.float32) * mm + np.asarray(base, np.float32) * (1 - mm)).round().astype(np.uint8)); base.save(F / f"{tag}_base.png")
    vert = it["h"] > 1.4 * it["w"]
    P = (f'Image 2 marks one {it.get("kind", "signboard")} in this detail of an ink-and-wash painting. Repaint only the white area: the same object, same shape, frame and colour, '
         f'with the {"vertical (letters stacked top to bottom)" if vert else "horizontal"} lettering "{it["text"]}" spelled exactly, painted by hand with a brush: '
         'slightly irregular strokes, ink density varying along each stroke, edges as soft as the lines around it, a little faded. Not a font, not glowing. '
         'No other text. Keep everything outside the white area unchanged.')
    for attempt in range(3):
        r = nb.call(f"board8k_{tag}_{attempt}", F / f"{tag}_fixed{attempt}", P, images=[(F / f"{tag}_base.png", "base_image"), (F / f"{tag}_mask.png", "mask")],
                    size="1K", ar="1:1", model_id=os.environ.get("SCROLL_MODEL") or None)
        if not r["files"]: continue
        fx = Image.open(F / f"{tag}_fixed{attempt}.png").convert("RGB").resize((1024, 1024), Image.LANCZOS)
        pw, ph = max(24, w // 4), max(24, h // 4)
        got, ok = TU.read(fx.crop((bx[0] - pw, bx[1] - ph, bx[2] + pw, bx[3] + ph)), it["text"], it.get("accept", ()))
        print(ci, it["text"], attempt, got, ok, flush=True)
        if ok: break
    else:
        return {"cluster": ci, "text": it["text"], "ok": False}
    target = ew(orig.crop(bx)); best = (9, 0, fx)
    for s in (0, 0.4, 0.7, 1.0, 1.3, 1.6, 2.0, 2.5):
        cand = fx.filter(ImageFilter.GaussianBlur(s)) if s else fx; e = ew(cand.crop(bx))
        if abs(e / target - 1) < best[0]: best = (abs(e / target - 1), s, cand)
    soft = best[2]; a = np.asarray(Image.fromarray(np.maximum(m, em) if os.environ.get("ERASE_FIRST") else m).filter(ImageFilter.GaussianBlur(6)), np.float32)[..., None] / 255
    X, Y = ox + cx, cy
    for j in range(G.N):
        oj = G.x0(j) * U; wj = G.WIN_W * U
        if X + 1024 <= oj or X >= oj + wj: continue
        p8 = W / f"w{j:02d}_8k.png"; keep.lock_acquire(); keep.backup(p8, f"board8k_{tag}"); wi = Image.open(p8).convert("RGB"); a0 = max(0, X - oj); a1 = min(wj, X + 1024 - oj); sx = a0 + oj - X
        reg = np.asarray(wi.crop((a0, Y, a1, Y + 1024)), np.float32); aa = a[:, sx:sx + a1 - a0]
        if not aa.any(): continue
        wi.paste(Image.fromarray((np.asarray(soft, np.float32)[:, sx:sx + a1 - a0] * aa + reg * (1 - aa)).round().astype(np.uint8)), (a0, Y)); keep.save_window(wi, p8); keep.lock_release()
    return {"cluster": ci, "text": it["text"], "ok": True, "blur_sigma": best[1], "edge_ratio": round(1 + best[0], 2), "window": i}

if __name__ == "__main__":
    cl = json.load(open(ROOT / "data/sign_clusters.json"))
    for a in sys.argv[1:]:
        ci, t = int(a.split(":")[0]), a.split(":")[1]; it = next(x for x in cl[ci]["items"] if x["text"] == t)
        rec = run(ci, it); print(json.dumps(rec, ensure_ascii=False), flush=True)
        with open(ROOT / "data/board8k_log.jsonl", "a") as f: f.write(json.dumps(rec, ensure_ascii=False) + "\n")
