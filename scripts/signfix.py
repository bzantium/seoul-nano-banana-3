"""Fix garbled signs per cluster: one 1K hard-mask edit with the exact texts (2K scale), read-back with the vision
model (one retry for failed signs), paste into the 2K windows, then upscale the fixed 1024 crop 1K->4K and paste
the sign regions into the 8K windows with a feathered mask. Usage: signfix.py <cluster ids...>"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import json, os, shutil, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image, ImageFilter
import nb, geom as G, stitch, vision
Image.MAX_IMAGE_PIXELS = None
ROOT = nb.ROOT; W = ROOT / "out/win"; F = ROOT / "out/fix/signs"; F.mkdir(parents=True, exist_ok=True)
PAD = 10
LOG = ROOT / "data/signfix_log.jsonl"

def scroll2k():
    (ROOT / ".cache").mkdir(exist_ok=True); p = ROOT / ".cache/scroll2k.png"; stitch.stitch([W / f"w{i:02d}.png" for i in range(G.N)], 1, str(p)); return Image.open(p).convert("RGB")

def boxes_in(c, cx, cy, items):
    pad = c.get("pad", PAD)   # dense rows use a tighter pad so masks do not swallow good neighbours
    return [(max(0, it["x"] - cx - pad), max(0, it["y"] - cy - pad), min(1024, it["x"] - cx + it["w"] + pad), min(1024, it["y"] - cy + it["h"] + pad)) for it in items]

def prompt(items, bx):
    lines = []
    for n, (it, b) in enumerate(zip(items, bx), 1):
        vert = it["h"] > 1.4 * it["w"]
        px, py = round((b[0] + b[2]) / 2 / 10.24), round((b[1] + b[3]) / 2 / 10.24)
        if it.get("desc"):   # free description for things that are not shop boards (gate boards, road paint, sign panels)
            lines.append(f'{n}. the area centred about {px}% from the left and {py}% from the top: {it["desc"]}'); continue
        what = f'reads exactly "{it["text"]}"' if it["text"] else "is a plain board with no lettering (keep its colour)"
        lines.append(f'{n}. the {"vertical (letters stacked top to bottom)" if vert else "horizontal"} signboard centred about {px}% from the left and {py}% from the top {what}')
    return ("Image 1 is a detail of an ink-and-light-colour scroll painting of a Seoul street. Image 2 is the edit mask: repaint only the white areas. "
            "Each numbered item below says what to paint there. For signboards keep the board's exact shape, size, colours, frame and lighting, with new, correctly spelled, bold, clean lettering that fills the board:\n"
            + "\n".join(lines) + "\nNo other text, no extra letters, no logos. Leave everything outside the white areas unchanged.")

def readback(img, b, want):
    crop = img.crop((max(0, b[0] - 6), max(0, b[1] - 6), min(1024, b[2] + 6), min(1024, b[3] + 6)))
    crop = crop.resize((crop.width * 3, crop.height * 3), Image.LANCZOS)
    r = vision.ask(crop, "Transcribe the lettering on this board character by character. Write exactly the glyphs you see, even if they form a non-word or a misspelling; do not autocorrect, do not complete missing characters, use ? for unreadable glyphs. Reply as JSON {\"text\": \"...\"}.", f"readback_{want}", model=vision.PRO) or {}
    got = (r.get("text") or "").replace(" ", "")
    w = want.replace(" ", ""); hanja = any("\u4e00" <= ch <= "\u9fff" for ch in w)
    return got, got == w or (hanja and got[::-1] == w)          # gate boards read right to left

def edit(tag, base, items, bx):
    m = np.zeros((1024, 1024), np.uint8)
    for b in bx: m[b[1]:b[3], b[0]:b[2]] = 255
    if os.environ.get("REUSE") and (F / f"{tag}_fixed.png").exists() and (F / f"{tag}_base.png").exists() \
            and np.array_equal(np.asarray(Image.open(F / f"{tag}_base.png").convert("RGB")), np.asarray(base)):   # resume after a crash, same base only
        return Image.open(F / f"{tag}_fixed.png").convert("RGB")
    base.save(F / f"{tag}_base.png"); Image.fromarray(m, "L").save(F / f"{tag}_mask.png")
    r = nb.call(f"sign_{tag}", F / f"{tag}_fixed", prompt(items, bx), images=[(F / f"{tag}_base.png", "base_image"), (F / f"{tag}_mask.png", "mask")],
                size="1K", ar="1:1")
    return Image.open(F / f"{tag}_fixed.png").convert("RGB") if r["files"] else None

def paste(dst, src, mask_np, feather):
    a = np.asarray(Image.fromarray(mask_np, "L").filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(feather)), np.float32)[..., None] / 255
    return np.asarray(src, np.float32) * a + np.asarray(dst, np.float32) * (1 - a)

def run(ci, c):
    S = scroll2k()
    cx = int(min(max(0, (c["x0"] + c["x1"]) / 2 - 512), S.width - 1024)); cy = int(min(max(0, (c["y0"] + c["y1"]) / 2 - 512), S.height - 1024))
    base = S.crop((cx, cy, cx + 1024, cy + 1024)); items = c["items"]; bx = boxes_in(c, cx, cy, items)
    out = edit(f"c{ci}", base, items, bx)
    if out is None: print("!! edit failed", ci); return
    cur = base.copy(); mask_all = np.zeros((1024, 1024), np.uint8); results = []
    ok_items = []
    for it, b in zip(items, bx):
        got, ok = readback(out, b, it["text"]); results.append([it["old"], it["text"], got, ok])
        if ok: ok_items.append((it, b))
    failed = [(it, b) for (it, b), r in zip(zip(items, bx), results) if not r[3]]
    # take all regions from the first edit, then retry the failed ones once on top of it
    for b in bx: mask_all[b[1]:b[3], b[0]:b[2]] = 255
    cur = Image.fromarray(paste(cur, out, mask_all, 2).round().astype(np.uint8))
    if failed:
        out2 = edit(f"c{ci}r", cur, [f[0] for f in failed], [f[1] for f in failed])
        if out2 is not None:
            m2 = np.zeros((1024, 1024), np.uint8)
            for it, b in failed:
                got, ok = readback(out2, b, it["text"])
                for r in results:
                    if r[1] == it["text"] and not r[3]: r[2], r[3] = got, ok
                m2[b[1]:b[3], b[0]:b[2]] = 255
            cur = Image.fromarray(paste(cur, out2, m2, 2).round().astype(np.uint8))
    cur.save(F / f"c{ci}_final2k.png")
    # paste into 2K windows
    touched = []
    for i in range(G.N):
        ox = G.x0(i)
        if cx + 1024 <= ox or cx >= ox + G.WIN_W: continue
        if not any(ox <= b[2] + cx and b[0] + cx < ox + G.WIN_W for b in bx): continue
        p = W / f"w{i:02d}.png"; win = Image.open(p).convert("RGB")
        if not (W / f"w{i:02d}_presign.png").exists(): shutil.copy(p, W / f"w{i:02d}_presign.png")
        x0w = max(0, cx - ox); x1w = min(G.WIN_W, cx + 1024 - ox)
        region = win.crop((x0w, cy, x1w, cy + 1024))
        src = cur.crop((x0w + ox - cx, 0, x1w + ox - cx, 1024)); mk = mask_all[:, x0w + ox - cx:x1w + ox - cx]
        win.paste(Image.fromarray(paste(region, src, mk, 2).round().astype(np.uint8)), (x0w, cy)); win.save(p); touched.append(i)
    # upscale the fixed crop 1K -> 4K and paste into 8K windows
    r = nb.call(f"signup_c{ci}", F / f"c{ci}_4k", None, images=[F / f"c{ci}_final2k.png"], size="4K", task="upscale")
    if not r["files"]: print("!! upscale failed", ci); return
    up = Image.open(F / f"c{ci}_4k.png").convert("RGB")
    if up.size != (4096, 4096): up = up.resize((4096, 4096), Image.LANCZOS)
    m4 = np.asarray(Image.fromarray(mask_all, "L").resize((4096, 4096), Image.NEAREST))
    for i in touched:
        ox = G.x0(i); p8 = W / f"w{i:02d}_8k.png"
        if not (W / f"w{i:02d}_8k_presign.png").exists(): shutil.copy(p8, W / f"w{i:02d}_8k_presign.png")
        win = Image.open(p8).convert("RGB")
        x0w = max(0, cx - ox) * 4; x1w = min(G.WIN_W, cx + 1024 - ox) * 4
        region = win.crop((x0w, cy * 4, x1w, cy * 4 + 4096))
        sx = x0w - (cx - ox) * 4
        src = up.crop((sx, 0, sx + (x1w - x0w), 4096)); mk = m4[:, sx:sx + (x1w - x0w)]
        win.paste(Image.fromarray(paste(region, src, mk, 8).round().astype(np.uint8)), (x0w, cy * 4)); win.save(p8)
        del win, region
    rec = {"cluster": ci, "crop": [cx, cy], "touched": touched, "signs": results}
    with open(LOG, "a") as f: f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    print(json.dumps(rec, ensure_ascii=False), flush=True)

if __name__ == "__main__":
    cl = json.loads((ROOT / "data/sign_clusters.json").read_text())
    for a in sys.argv[1:]: run(int(a), cl[int(a)])
