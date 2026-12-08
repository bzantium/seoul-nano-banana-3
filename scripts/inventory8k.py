"""Strict lettering inventory on the 8K scroll: list every board's glyphs exactly as drawn (no autocorrect), so boards
that no cluster covers are also caught. Usage: inventory8k.py <x0> <x1> <y0> <y1> <out.json>   (8K coordinates)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 6 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import pyvips
from PIL import Image
import vision
ROOT = Path(__file__).resolve().parent.parent
x0, x1, y0, y1 = map(int, sys.argv[1:5]); big = pyvips.Image.new_from_file(str(ROOT / ".cache/scroll8k.tif"))
Q = ("List every signboard, banner, neon sign or painted lettering in this crop of a painting. For each give box_2d [ymin, xmin, ymax, "
     "xmax] normalised 0-1000 and 'text': exactly the glyphs you see, character by character, even if they form a non-word or a "
     "misspelling; do not autocorrect, do not complete missing characters, use ? for unreadable glyphs. Skip boards cut off by the "
     "crop edge. Reply JSON {\"boards\": [...]}.")
SCHEMA = {"type": "OBJECT", "properties": {"boards": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
    "box_2d": {"type": "ARRAY", "items": {"type": "INTEGER"}}, "text": {"type": "STRING"}}, "required": ["box_2d", "text"]}}}, "required": ["boards"]}
T, S = 1600, 1200; out = []
for ty in range(y0, max(y0 + 1, y1 - T + S), S):
    for tx in range(x0, max(x0 + 1, x1 - T + S), S):
        w, h = min(T, big.width - tx), min(T, big.height - ty); im = Image.fromarray(big.crop(tx, ty, w, h).numpy()[..., :3])
        r = vision.ask(im, Q, "inv8k", schema=SCHEMA, model=vision.PRO) or {}
        for b in r.get("boards", []):
            bb = b["box_2d"]; out.append(dict(text=b["text"], box8k=[tx + bb[1] * w // 1000, ty + bb[0] * h // 1000, tx + bb[3] * w // 1000, ty + bb[2] * h // 1000]))
        print(tx, ty, len(out), flush=True)
json.dump(out, open(sys.argv[5], "w"), ensure_ascii=False, indent=1)
