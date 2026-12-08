"""Second sign pass: repaint every board cluster at 2K as part of the painting, not as a typeset panel.
Base: the current 2K scroll, with the original (pre-fix) painting under the masks so the model sees each board's own
colour and shape. Masks take the board plus some facade around it. Prompt asks for hand-brushed lettering in the
painting's ink and wash. Every board is read back with the pro model; a board that fails twice keeps its previous fix.
Results go into the 2K windows only: the windows are then upscaled 2K->8K whole, like the rest of the painting.
Usage: signfix2.py <cluster ids...> | all   (a cluster id may carry a board list: 14:여관,한복)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json, shutil
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image
import nb, geom as G, stitch, signfix
Image.MAX_IMAGE_PIXELS = None
ROOT = nb.ROOT; W = ROOT / "out/win"; F = ROOT / "out/fix/signs2"; F.mkdir(parents=True, exist_ok=True)
LOG = ROOT / "data/signfix2_log.jsonl"; CTX = 5
CL = json.loads((ROOT / "data/sign_clusters.json").read_text()); ORIG = json.loads(json.dumps(CL))

def prompt(items, bx):
    lines = []
    for n, (it, b) in enumerate(zip(items, bx), 1):
        vert = it["h"] > 1.4 * it["w"]
        px, py = round((b[0] + b[2]) / 2 / 10.24), round((b[1] + b[3]) / 2 / 10.24)
        if it.get("desc"):
            lines.append(f'{n}. the area centred about {px}% from the left and {py}% from the top: {it["desc"]}'); continue
        what = f'reads exactly "{it["text"]}"' if it["text"] else "is a plain board with no lettering"
        lines.append(f'{n}. the {"vertical (letters stacked top to bottom)" if vert else "horizontal"} signboard centred about {px}% from the left and {py}% from the top {what}')
    return ("Image 1 is a detail of an ink-and-light-colour scroll painting of a Seoul street on aged silk. Image 2 is the edit mask: repaint only the white areas, "
            "each a signboard with a little of the shopfront around it. Each numbered item says what to paint there:\n" + "\n".join(lines) +
            "\nPaint the lettering by hand with the same brush, ink and watercolour wash as the rest of this painting: slightly irregular strokes, "
            "ink density varying along each stroke, edges as soft as the neighbouring lines, a little faded and weathered like everything around it. "
            "It is part of the shopfront, not a font, not a sticker, not a bright clean panel and not glowing. Keep each board's own shape, frame and "
            "colour as it is in the painting, at the same softness and grain as the painting. Correct spelling, no other text, no logos. "
            "Leave everything outside the white areas unchanged.")

def windows(name):
    return [Image.open(W / f"w{i:02d}{name}.png" if (W / f"w{i:02d}{name}.png").exists() else W / f"w{i:02d}.png").convert("RGB") for i in range(G.N)]

def scroll(name, out):
    stitch.stitch([W / f"w{i:02d}{name}.png" if (W / f"w{i:02d}{name}.png").exists() else W / f"w{i:02d}.png" for i in range(G.N)], 1, str(out))
    return Image.open(out).convert("RGB")

def run(ci, c, S, P):
    cx = int(min(max(0, (c["x0"] + c["x1"]) / 2 - 512), S.width - 1024)); cy = int(min(max(0, (c["y0"] + c["y1"]) / 2 - 512), S.height - 1024))
    cur0 = S.crop((cx, cy, cx + 1024, cy + 1024)); orig = P.crop((cx, cy, cx + 1024, cy + 1024)); items = c["items"]
    bx = signfix.boxes_in(dict(c, pad=c.get("pad", signfix.PAD) + CTX), cx, cy, items)
    m = np.zeros((1024, 1024), np.uint8)
    for b in bx: m[b[1]:b[3], b[0]:b[2]] = 255
    # the context margin must not reach boards of other clusters (they are checked there, not here)
    own = [(it["x"], it["y"], it["x"] + it["w"], it["y"] + it["h"]) for it in items]
    hit = lambda o, q: o[0] < q[2] and q[0] < o[2] and o[1] < q[3] and q[1] < o[3]
    for cj, other in enumerate(ORIG):
        for it in other["items"]:
            if it in items: continue
            q = (it["x"], it["y"], it["x"] + it["w"], it["y"] + it["h"])
            if any(hit(o, q) for o in own): continue
            x0, y0, x1, y1 = q[0] - cx - 2, q[1] - cy - 2, q[2] - cx + 2, q[3] - cy + 2
            if x1 > 0 and y1 > 0 and x0 < 1024 and y0 < 1024: m[max(0, y0):y1, max(0, x0):x1] = 0
    bx_m = m.copy()
    base = Image.fromarray(np.where(m[..., None] > 0, np.asarray(orig), np.asarray(cur0)))
    def edit(tag, base_img, its, bxs):
        mk = np.zeros((1024, 1024), np.uint8)
        for b in bxs: mk[b[1]:b[3], b[0]:b[2]] = 255
        mk &= bx_m
        base_img.save(F / f"{tag}_base.png"); Image.fromarray(mk, "L").save(F / f"{tag}_mask.png")
        r = nb.call(f"sign2_{tag}", F / f"{tag}_fixed", prompt(its, bxs), images=[(F / f"{tag}_base.png", "base_image"), (F / f"{tag}_mask.png", "mask")],
                    size="1K", ar="1:1")
        return Image.open(F / f"{tag}_fixed.png").convert("RGB") if r["files"] else None
    out = edit(f"c{ci}", base, items, bx); res = []
    cur = np.asarray(cur0, np.float32).copy(); keep = np.zeros((1024, 1024), np.uint8)
    if out is not None:
        for it, b in zip(items, bx):
            ok, got = True, ""
            if it["text"]: got, ok = signfix.readback(out, b, it["text"])
            res.append({"text": it["text"], "got": got, "ok": ok, "try": 1})
        failed = [k for k, r in enumerate(res) if not r["ok"]]
        mk = np.zeros((1024, 1024), np.uint8)
        for k, b in enumerate(bx):
            if k not in failed: mk[b[1]:b[3], b[0]:b[2]] = 255
        mk &= bx_m
        cur = signfix.paste(Image.fromarray(cur.round().astype(np.uint8)), out, mk, 3)
        if failed:
            base2 = Image.fromarray(np.where(mk[..., None] > 0, cur.round().astype(np.uint8), np.asarray(base)))
            out2 = edit(f"c{ci}r", base2, [items[k] for k in failed], [bx[k] for k in failed])
            if out2 is not None:
                m2 = np.zeros((1024, 1024), np.uint8)
                for k in failed:
                    got, ok = signfix.readback(out2, bx[k], items[k]["text"]); res[k].update(got=got, ok=ok, try_=2)
                    if ok: b = bx[k]; m2[b[1]:b[3], b[0]:b[2]] = 255
                m2 &= bx_m
                cur = signfix.paste(Image.fromarray(cur.round().astype(np.uint8)), out2, m2, 3)
    final = Image.fromarray(np.asarray(cur).round().astype(np.uint8)); final.save(F / f"c{ci}_final.png")
    newm = (np.abs(np.asarray(final, np.int16) - np.asarray(cur0, np.int16)).max(2) > 0).astype(np.uint8) * 255
    touched = []
    for i in range(G.N):
        ox = G.x0(i)
        if cx + 1024 <= ox or cx >= ox + G.WIN_W: continue
        x0w = max(0, cx - ox); x1w = min(G.WIN_W, cx + 1024 - ox); sx = x0w + ox - cx
        if not newm[:, sx:sx + x1w - x0w].any(): continue
        p = W / f"w{i:02d}.png"; bk = W / f"w{i:02d}_presign2.png"
        if not bk.exists(): shutil.copy(p, bk)
        win = Image.open(p).convert("RGB"); reg = np.asarray(win.crop((x0w, cy, x1w, cy + 1024)), np.int16)
        src = np.asarray(final, np.int16)[:, sx:sx + x1w - x0w]; cr = np.asarray(cur0, np.int16)[:, sx:sx + x1w - x0w]
        win.paste(Image.fromarray((reg + (src - cr)).clip(0, 255).astype(np.uint8)), (x0w, cy)); win.save(p); touched.append(i)
    S.paste(final, (cx, cy))
    rec = {"cluster": ci, "crop": [cx, cy], "touched": touched, "boards": res}
    with open(LOG, "a") as f: f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    print(json.dumps(rec, ensure_ascii=False), flush=True)

if __name__ == "__main__":
    cl = CL
    ids = list(range(len(cl))) if sys.argv[1] == "all" else [int(a.split(":")[0]) for a in sys.argv[1:]]
    for a in sys.argv[1:]:                       # "14:여관,한복" redoes only those boards of cluster 14
        if ":" in a:
            ci, keep = int(a.split(":")[0]), a.split(":")[1].split(","); cl[ci] = dict(cl[ci], items=[it for it in cl[ci]["items"] if it["text"] in keep])
    S = scroll("", ROOT / ".cache/scroll2k.png"); P = scroll("_presign", ROOT / ".cache/scroll2k_presign.png")
    for ci in ids: run(ci, cl[ci], S, P)
