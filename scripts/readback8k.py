"""Read back every lettered board in the given windows from the final 8K scroll with the pro model, to catch
characters the 2K->8K upscale changed. Strict: exact match after NFC and whitespace removal, on a 1:1 and a 2x crop, both must pass
(right-to-left accepted for hanja boards). Appends to data/readback8k.jsonl. Usage: readback8k.py <window> ..."""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json, time, unicodedata, os
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import pyvips
from PIL import Image
import vision, geom as G
ROOT = Path(__file__).resolve().parent.parent; U = G.UP
wins = {int(a) for a in sys.argv[1:]}; OUT = Path(os.environ.get("RB_OUT", ROOT / "data/readback8k.jsonl")); big = pyvips.Image.new_from_file(str(ROOT / ".cache/scroll8k.tif"))
cl = json.load(open(ROOT / "data/sign_clusters.json")); seen = {}
def live_items(cl):
    """(cluster, item) for every board as it stands now: a board overlapped by a later cluster's item was repainted there."""
    def hit(a, b):   # more than half of the smaller box overlaps
        ix = min(a["x"] + a["w"], b["x"] + b["w"]) - max(a["x"], b["x"]); iy = min(a["y"] + a["h"], b["y"] + b["h"]) - max(a["y"], b["y"])
        return ix > 0 and iy > 0 and ix * iy > 0.5 * min(a["w"] * a["h"], b["w"] * b["h"])
    out = []
    for ci, c in enumerate(cl):
        for it in c["items"]:
            if not any(hit(it, o) for cj in range(ci + 1, len(cl)) for o in cl[cj]["items"]): out.append((ci, it))
    return out
for ci, it in live_items(cl):
    if it["text"] and it["win"] in wins and not it.get("skip_readback"): seen[(it["x"], it["y"], it["text"])] = (ci, it)
STRICT = ("Transcribe the lettering on this board character by character. Write exactly the glyphs you see, even if they form a "
          "non-word or a misspelling; do not autocorrect to a likely word, do not complete missing characters, use ? for a glyph you "
          "cannot read. Ignore other boards that are only partly in the picture. Reply as JSON {\"text\": \"...\"}.")
norm = lambda s: unicodedata.normalize("NFC", "".join((s or "").split()))
for (x, y, t), (ci, it) in seen.items():
    pw, ph = max(24, it["w"] * U // 4), max(24, it["h"] * U // 4)   # road paint and slanted boards run past their boxes
    im = Image.fromarray(big.crop(x * U - pw, y * U - ph, it["w"] * U + 2 * pw, it["h"] * U + 2 * ph).numpy()[..., :3])
    hanja = any("\u4e00" <= ch <= "\u9fff" for ch in t); want = norm(t); gots = []
    for scale in (1, 2):
        img = im if scale == 1 else im.resize((im.width * 2, im.height * 2), Image.LANCZOS)
        r = vision.ask(img, STRICT, f"rb8k_{t}_{scale}x", model=vision.PRO) or {}; gots.append(norm(r.get("text")))
    acc = {want} | {norm(a) for a in it.get("accept", [])}   # a stacked board read as one
    ok = all(g in acc or (hanja and g[::-1] in acc) for g in gots)
    rec = {"ts": time.strftime("%H:%M"), "cluster": ci, "win": it["win"], "text": t, "got": gots[0], "got2x": gots[1], "ok": ok}
    with open(OUT, "a") as f: f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    print(json.dumps(rec, ensure_ascii=False), flush=True)
