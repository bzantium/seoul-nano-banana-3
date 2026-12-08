"""Dense sign inventory with the pro vision model on overlapping 512 px tiles of the 2K scroll (each shown at 2x).
Usage: inventory_pro.py <tag> <x0> <x1> <y0> <y1>   (2K scroll coordinates). Writes data/inv_pro_<tag>.json and the
tiles to out/fix/inv/<tag>_<n>.jpg for a by-eye pass."""
import sys
if __name__ == "__main__" and (len(sys.argv) < 6 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from PIL import Image
import nb, vision, stitch, geom as G
Image.MAX_IMAGE_PIXELS = None
T, STEP = 512, 384
PROMPT = ("This is a 2x enlarged detail of an ink painting of a Seoul street. List EVERY signboard, banner, awning text, "
          "stall label, neon or poster with any lettering or letter-like marks, including very small ones. For each give box_2d "
          "[ymin, xmin, ymax, xmax] normalised 0-1000, 'text' = the characters exactly as drawn (use ? for unreadable marks; "
          "do not guess or correct), and valid=true ONLY if every character is a clean, correctly formed Hangul (or Latin/digit) "
          "glyph AND the whole is a real Korean word or a natural shop name. Scribbles, malformed glyphs, made-up syllable "
          "strings or partly readable text are valid=false. Be strict.")

def main(tag, x0, x1, y0, y1):
    s2 = nb.ROOT / ".cache/scroll2k.png"
    if not s2.exists():                                         # the 2K scroll from the current windows
        s2.parent.mkdir(exist_ok=True); stitch.stitch([nb.ROOT / f"out/win/w{i:02d}.png" for i in range(G.N)], 1, str(s2))
    S = Image.open(s2).convert("RGB")
    out = nb.ROOT / "out/fix/inv"; out.mkdir(parents=True, exist_ok=True)
    tiles = [(x, y) for y in range(y0, max(y0 + 1, y1 - T + STEP), STEP) for x in range(x0, max(x0 + 1, x1 - T + STEP), STEP)]
    def one(a):
        n, (x, y) = a
        im = S.crop((x, y, x + T, y + T)).resize((2 * T, 2 * T), Image.LANCZOS); im.save(out / f"{tag}_{n:02d}.jpg", quality=90)
        r = vision.ask(im, PROMPT, f"invpro_{tag}_{n}", vision.SIGN_SCHEMA, model=vision.PRO) or []
        res = []
        for s in r:
            b = s.get("box_2d") or [0, 0, 0, 0]
            res.append({"tile": n, "x": x + round(b[1] * T / 1000), "y": y + round(b[0] * T / 1000),
                        "w": round((b[3] - b[1]) * T / 1000), "h": round((b[2] - b[0]) * T / 1000), "text": s.get("text"), "valid": s.get("valid")})
        return res
    with ThreadPoolExecutor(4) as ex: allr = [s for r in ex.map(one, enumerate(tiles)) for s in r]
    json.dump({"tiles": tiles, "signs": allr}, open(nb.ROOT / f"data/inv_pro_{tag}.json", "w"), ensure_ascii=False, indent=1)
    # merge duplicates from overlapping tiles (same board seen twice): keep the larger box
    allr.sort(key=lambda s: -s["w"] * s["h"]); keep = []
    for s in allr:
        if not any(abs((s["x"] + s["w"] / 2) - (k["x"] + k["w"] / 2)) < max(12, k["w"] / 2) and abs((s["y"] + s["h"] / 2) - (k["y"] + k["h"] / 2)) < max(12, k["h"] / 2) for k in keep):
            keep.append(s)
        elif not s["valid"]:
            for k in keep:
                if abs((s["x"] + s["w"] / 2) - (k["x"] + k["w"] / 2)) < max(12, k["w"] / 2) and abs((s["y"] + s["h"] / 2) - (k["y"] + k["h"] / 2)) < max(12, k["h"] / 2): k["valid"] = False
    allr = sorted(keep, key=lambda s: (s["x"], s["y"]))
    for i, s in enumerate(allr): s["id"] = i
    from PIL import ImageDraw
    ov = S.crop((x0, y0, x1, y1)); d = ImageDraw.Draw(ov)
    for s in allr:
        c = "#00c000" if s["valid"] else "#ff2000"
        d.rectangle((s["x"] - x0, s["y"] - y0, s["x"] - x0 + s["w"], s["y"] - y0 + s["h"]), outline=c, width=2)
        d.text((s["x"] - x0 + 1, s["y"] - y0 - 11), str(s["id"]), fill=c)
    ov.save(out / f"{tag}_annot.jpg", quality=88)
    json.dump({"tiles": tiles, "signs": allr}, open(nb.ROOT / f"data/inv_pro_{tag}.json", "w"), ensure_ascii=False, indent=1)
    bad = [s for s in allr if not s["valid"]]
    print(len(tiles), "tiles", len(allr), "detections", len(bad), "invalid")
    for s in bad: print(s["id"], s["x"], s["y"], s["w"], s["h"], s["text"])

if __name__ == "__main__":
    main(sys.argv[1], *map(int, sys.argv[2:6]))
