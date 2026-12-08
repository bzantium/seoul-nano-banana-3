"""Before/after contact sheet of representative boards from two 8K scroll TIFFs: 1:1 and a story-zoom view (0.35x),
with board/ring metrics from sign_metrics. Usage: sign_sheet.py <before.tif> <after.tif> <out.jpg>"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 4 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import pyvips
from PIL import Image, ImageDraw, ImageFont
import sign_metrics as SM, geom as G
ROOT = Path(__file__).resolve().parent.parent; U = G.UP
PICK = [(20, "솜"), (14, "신발"), (4, "정육점"), (5, "시장분식"), (16, "光化門"), (17, "버스전용"), (34, "광화문"), (40, "勤政殿"),
        (9, "골목포차"), (30, "할머니떡볶이"), (32, "사주타로"), (35, "성동시장")]
A, B = (pyvips.Image.new_from_file(p) for p in sys.argv[1:3]); cl = json.load(open(ROOT / "data/sign_clusters.json"))
font = ImageFont.truetype(str(ROOT / "viewer/vendor/fonts/NotoSansJPSub.woff2"), 18) if False else None
rows = []; tiles = []
for ci, t in PICK:
    it = next(i for i in cl[ci]["items"] if i["text"] == t or (i.get("desc") and t in i.get("desc", "")) or i["text"] == t)
    x, y, w, h = it["x"] * U, it["y"] * U, it["w"] * U, it["h"] * U; cx, cy = x + w // 2, y + h // 2
    def crop(im, half_w, half_h, scale):
        X0 = max(0, cx - half_w); Y0 = max(0, min(cy - half_h, im.height - 2 * half_h))
        c = Image.fromarray(im.crop(X0, Y0, 2 * half_w, 2 * half_h).numpy()[..., :3])
        return c.resize((int(c.width * scale), int(c.height * scale)), Image.LANCZOS) if scale != 1 else c
    one = [crop(im, 220, 160, 1) for im in (A, B)]; story = [crop(im, 640, 457, 0.35) for im in (A, B)]
    qa = SM.measure(A, it)[2]; qb = SM.measure(B, it)[2]
    rows.append(dict(cluster=ci, board=t, before=qa, after=qb))
    tile = Image.new("RGB", (440 * 2 + 448 * 2 + 30, 344), (24, 24, 24)); d = ImageDraw.Draw(tile)
    tile.paste(one[0], (0, 24)); tile.paste(one[1], (450, 24)); tile.paste(story[0], (910, 24)); tile.paste(story[1], (1368, 24))
    d.text((4, 4), f"c{ci}  before 1:1 | after 1:1 | before story zoom | after story zoom   sharp {qa['sharp']}->{qb['sharp']}  hf {qa['hf']}->{qb['hf']}  grain {qa['grain']}->{qb['grain']}  dL {qa['L']}->{qb['L']}", fill=(255, 220, 0))
    tiles.append(tile)
S = Image.new("RGB", (tiles[0].width, sum(t.height + 6 for t in tiles)), (10, 10, 10)); yy = 0
for t in tiles: S.paste(t, (0, yy)); yy += t.height + 6
S.save(sys.argv[3], quality=88); json.dump(rows, open(Path(sys.argv[3]).with_suffix(".json"), "w"), ensure_ascii=False, indent=1)
print(sys.argv[3])
