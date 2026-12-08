"""Find AI-artifact signatures on the 8K scroll: scribbled names, monograms, Latin-letter scribbles and
handwriting-like marks (in corners, on tree trunks, on grass), not the shop signs, road paint or the title seals.
Usage: signature8k.py <x0> <x1> <out.json>   (8K x range; the full height is scanned)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 4 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import pyvips
from PIL import Image
import vision
ROOT = Path(__file__).resolve().parent.parent
x0, x1 = map(int, sys.argv[1:3]); big = pyvips.Image.new_from_file(str(ROOT / ".cache/scroll8k.tif"))
Q = ("This is a crop of a hand-painted ink-and-wash panorama of Seoul. Find marks that look like an artist's SIGNATURE or a "
     "scribbled NAME: cursive Latin letters, a monogram, initials, a scrawled word or handwriting-like scribble, typically in a "
     "corner, on a tree trunk, on grass or on a wall. Do NOT list Korean shop signs, menus, posters, road markings, numbers on "
     "vehicles, or red seal stamps. For each give box_2d [ymin, xmin, ymax, xmax] normalised 0-1000, 'reads' (what it looks like, "
     "e.g. 'Vonya') and 'confidence' 0-1. Reply JSON {\"marks\": [...]} (empty list if none).")
SCHEMA = {"type": "OBJECT", "properties": {"marks": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
    "box_2d": {"type": "ARRAY", "items": {"type": "INTEGER"}}, "reads": {"type": "STRING"}, "confidence": {"type": "NUMBER"}},
    "required": ["box_2d"]}}}, "required": ["marks"]}
T, S = 1600, 1200; out = []
from concurrent.futures import ThreadPoolExecutor
tiles = [(tx, min(ty, big.height - T)) for ty in range(0, big.height - T + S, S) for tx in range(x0, max(x0 + 1, x1 - T + S), S)]
def scan(t):
    tx, ty = t; w = min(T, big.width - tx)
    r = vision.ask(Image.fromarray(big.crop(tx, ty, w, T).numpy()[..., :3]), Q, "sig8k", schema=SCHEMA, model=vision.PRO) or {}
    return [dict(reads=b.get("reads", ""), confidence=b.get("confidence"), tile=[tx, ty],
                 box8k=[tx + b["box_2d"][1] * w // 1000, ty + b["box_2d"][0] * T // 1000, tx + b["box_2d"][3] * w // 1000, ty + b["box_2d"][2] * T // 1000])
            for b in r.get("marks", [])]
with ThreadPoolExecutor(6) as ex:
    for k, found in enumerate(ex.map(scan, tiles)):
        out += found
        if k % 50 == 0: print(k, len(tiles), len(out), flush=True)
json.dump(out, open(sys.argv[3], "w"), ensure_ascii=False, indent=1)
