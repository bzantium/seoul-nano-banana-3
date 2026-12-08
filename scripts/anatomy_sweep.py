"""Ask the pro vision model about anatomy and physical logic in every story box of the 8K scroll (1:1 crops, tiled
when large). Writes out/anatomy/findings.json and a crop per finding. Usage: anatomy_sweep.py [tif]"""
import sys
if __name__ == "__main__" and sys.argv[1:2] in (["-h"], ["--help"]): sys.exit(__doc__)
import json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import pyvips
from PIL import Image
import vision
ROOT = Path(__file__).resolve().parent.parent; O = ROOT / "out/anatomy"; O.mkdir(parents=True, exist_ok=True)
Q = ("This is a 1:1 crop of an ink-and-wash painting. Readers zoom right in here. Check ONLY anatomy and physical logic, strictly: "
     "beaks, jaws and mouths holding objects (is the object really gripped between upper and lower parts?); hands (finger count, "
     "grip on handles, umbrellas, phones, bags); limbs crossing, merging or missing; objects passing through each other (straps, leashes, "
     "ropes, poles); animals' legs, feet and tails; wheels, handlebars and seats on bikes and scooters; faces (missing or doubled features); "
     "shadows pointing a different way from the others; figures cut by a vertical line or drawn in two different styles. "
     "List each real problem with box_2d [ymin, xmin, ymax, xmax] normalised 0-1000, 'what' (one sentence), and severity: high = obvious "
     "at a glance when zoomed in, medium = noticeable on a close look, low = minor. Do not list style choices. Reply JSON {\"findings\": [...]}.")
SCHEMA = {"type": "OBJECT", "properties": {"findings": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
    "box_2d": {"type": "ARRAY", "items": {"type": "INTEGER"}}, "what": {"type": "STRING"}, "severity": {"type": "STRING"}},
    "required": ["box_2d", "what", "severity"]}}}, "required": ["findings"]}
big = pyvips.Image.new_from_file(sys.argv[1] if len(sys.argv) > 1 else str(ROOT / ".cache/scroll8k.tif"))
st = json.load(open(ROOT / "viewer/scroll.json"))["stories"]; out = []
for s in st:
    m = 200; X0, Y0 = max(0, s["x"] - m), max(0, s["y"] - m); X1, Y1 = min(big.width, s["x"] + s["w"] + m), min(big.height, s["y"] + s["h"] + m)
    T = 1200; tiles = [(x, y) for y in range(Y0, Y1, T - 200) for x in range(X0, X1, T - 200) if x < X1 - 200 and y < Y1 - 200]
    for tx, ty in tiles:
        w, h = min(T, X1 - tx), min(T, Y1 - ty); im = Image.fromarray(big.crop(tx, ty, w, h).numpy()[..., :3])
        r = vision.ask(im, Q, f"anatomy_{s['id']}", schema=SCHEMA, model=vision.PRO) or {}
        for f in r.get("findings", []):
            b = f["box_2d"]; bx = [tx + b[1] * w // 1000, ty + b[0] * h // 1000, tx + b[3] * w // 1000, ty + b[2] * h // 1000]
            f2 = dict(story=s["id"], box8k=bx, what=f["what"], severity=f["severity"].lower()); n = len(out)
            pad = 80; im.crop((max(0, bx[0] - tx - pad), max(0, bx[1] - ty - pad), min(w, bx[2] - tx + pad), min(h, bx[3] - ty + pad))).save(O / f"f{n:02d}_{s['id']}.jpg", quality=88)
            f2["crop"] = f"out/anatomy/f{n:02d}_{s['id']}.jpg"; out.append(f2); print(json.dumps(f2, ensure_ascii=False), flush=True)
json.dump(out, open(O / "findings.json", "w"), ensure_ascii=False, indent=1); print(len(out), "findings")
