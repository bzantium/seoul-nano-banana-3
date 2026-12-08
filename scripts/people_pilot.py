"""People refinement pilot on one region of the stitched 8K scroll; the windows and tiles are not touched.
The region is tiled into 2048 px crops overlapping by 256 px. The pro model boxes every person in each crop; the
segmentation-mask output is not available on the current models, so the hard mask is the union of tight
per-person boxes, dilated a little, with every sign board cut out. Each person is edited in the tile where it
sits fully inside (an extra tile centred on it otherwise), the edit is softened until the people's edge
steepness is no higher than the paint around them (parity), and pasted with a feather that fades to zero
before the tile edge, so the overlaps cannot seam.
Usage: people_pilot.py <x0> <y0> <width> <height> <out dir> [extra prompt file]   (8K scroll coordinates; width/height = 2048 + k*1792)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 6 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json, os, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
import pyvips
from PIL import Image, ImageFilter
import nb, vision
Image.MAX_IMAGE_PIXELS = None
ROOT = nb.ROOT; T, STEP = 2048, 1792
ET = int(os.environ.get("TILE", "2048")); ES = ET - 256          # edit tiles (detection tiles stay 2048)
X0, Y0, W, H = map(int, sys.argv[1:5]); OUT = Path(sys.argv[5])
GEN_ONLY = bool(os.environ.get("GEN_ONLY")); RESUME = bool(os.environ.get("RESUME"))   # gen: edits only, no full-region arrays; resume: same folder, reuse files
if OUT.exists() and any(OUT.iterdir()) and not (RESUME and (OUT / "people.json").exists()): sys.exit(f"{OUT} has outputs already; pick a new folder (nothing is overwritten)")
OUT.mkdir(parents=True, exist_ok=True)
DET = ("Find every person in this crop of an ink-and-wash painting: pedestrians, vendors, children, and each rider on a "
       "scooter or bicycle as a separate person (two people on one scooter are two entries), and also faint, pale, "
       "outline-only or half-formed figures and figures fused with another shape. Give a tight box_2d "
       "[ymin, xmin, ymax, xmax] normalised 0-1000 around the whole person including what they hold. Skip people under "
       "30 px tall. Reply JSON {\"people\": [{\"box_2d\": [...], \"what\": \"short description\"}]}.")
SCHEMA = {"type": "OBJECT", "properties": {"people": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
    "box_2d": {"type": "ARRAY", "items": {"type": "INTEGER"}}, "what": {"type": "STRING"}}, "required": ["box_2d"]}}}, "required": ["people"]}
EDIT = ("Image 2 marks people in white. Refine these people only: clear simple faces with eyes, nose and mouth in the same "
        "ink style, readable hands, clothing folds; keep each person's pose, position, size, colours and the scroll's "
        "ink-line weight and flat wash exactly; do not add or remove people. Two riders on one scooter stay two distinct "
        "people; hands hold their bags and handles. Everything outside the white areas stays unchanged.")
if len(sys.argv) > 6: EDIT += " " + Path(sys.argv[6]).read_text().strip()

def ew(img, m):
    """contrast-normalised edge steepness inside mask m (same measure as fixboard8k)"""
    g = np.asarray(img.convert("L"), np.float32); gx = np.zeros_like(g); gy = np.zeros_like(g)
    gx[:, 1:-1] = (g[:, 2:] - g[:, :-2]) / 2; gy[1:-1] = (g[2:] - g[:-2]) / 2; gm = np.hypot(gx, gy)
    L = img.convert("L"); rng = np.asarray(L.filter(ImageFilter.MaxFilter(9)), np.float32) - np.asarray(L.filter(ImageFilter.MinFilter(9)), np.float32)
    sel = m & (rng > 40)
    if sel.sum() < 200: return float("nan")
    e = sel & (gm > np.percentile(gm[sel], 80)); return float((gm[e] / rng[e]).mean())

def grow(m, r):
    """square dilation by r px via an integral image (PIL MaxFilter is far too slow at r ~ 100)"""
    c = np.pad(m.astype(np.int32), ((r + 1, r), (r + 1, r))).cumsum(0).cumsum(1)
    k = 2 * r + 1
    return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) > 0

big = pyvips.Image.new_from_file(str(ROOT / ".cache/scroll8k.tif"))
def ok_png(p):                                  # review #4: a resumed tile must decode fully, not just exist
    try: Image.open(p).load(); return True
    except Exception: return False
class Lazy:                                   # crops on demand, so a generation worker never holds the whole region
    def __getitem__(self, sl):
        ys, xs = sl; y0, x0 = ys.start or 0, xs.start or 0; y1, x1 = min(H, ys.stop), min(W, xs.stop)
        return big.crop(X0 + x0, Y0 + y0, x1 - x0, y1 - y0).numpy()[..., :3]
if GEN_ONLY: orig = Lazy(); cur = None; pyvips.cache_set_max(0); pyvips.cache_set_max_mem(0)   # memory: no operation cache in workers
else:
    orig = big.crop(X0, Y0, W, H).numpy()[..., :3].copy(); cur = orig.copy()
    if not (OUT / "region_before.png").exists(): Image.fromarray(orig).save(OUT / "region_before.png")
signs = []
for c in json.load(open(ROOT / "data/sign_clusters.json")):
    for it in c["items"]:
        x, y, w, h = (it[k] * 4 for k in "xywh"); signs.append((x - X0 - 24, y - Y0 - 24, x - X0 + w + 24, y - Y0 + h + 24))
ax = lambda n: sorted(set(list(range(0, n - ET + 1, ES)) + [n - ET]))
grid = [(tx, ty) for ty in ax(H) for tx in ax(W)]
people = []                                    # region coords
DSTEP = 1024                                   # detection tiles overlap by half, so anyone under 1024 px tall is whole in one of them
dgrid = [(min(x, W - T), min(y, H - T)) for y in range(0, H - T + DSTEP, DSTEP) for x in range(0, W - T + DSTEP, DSTEP)]
dgrid = list(dict.fromkeys(dgrid))
PREV = json.load(open(os.environ["PEOPLE_FROM"])) if os.environ.get("PEOPLE_FROM") else (json.load(open(OUT / "people.json")) if RESUME and (OUT / "people.json").exists() else None)   # reuse a finished detection (no new model calls)
if PREV: assert PREV["region"] == [X0, Y0, W, H], "PEOPLE_FROM is for another region"; dgrid = []
from concurrent.futures import ThreadPoolExecutor
POOL = int(os.environ.get("POOL", "4"))
def _det(k):
    tx, ty = dgrid[k]
    return vision.ask(Image.fromarray(orig[ty:ty + T, tx:tx + T]), DET, f"pilot_det_{OUT.name}_{k}", schema=SCHEMA, model=vision.PRO)   # None = failed
with ThreadPoolExecutor(POOL) as ex: dets = list(ex.map(_det, range(len(dgrid))))
if any(d_ is None for d_ in dets): sys.exit(f"detection failed on tiles {[k for k, d_ in enumerate(dets) if d_ is None]}: region not generated (review #9)")
for k, (tx, ty) in enumerate(dgrid):
    r = dets[k]
    for p in r.get("people", []):
        b = p["box_2d"]; bx = (tx + b[1] * T // 1000, ty + b[0] * T // 1000, tx + b[3] * T // 1000, ty + b[2] * T // 1000)
        if bx[3] - bx[1] < 30: continue
        # a box touching an inner tile edge is a clipped person (head or feet in the next tile): the neighbour sees it whole
        if (b[1] <= 6 and tx > 0) or (b[0] <= 6 and ty > 0) or (b[3] >= 994 and tx + T < W) or (b[2] >= 994 and ty + T < H): continue
        people.append(dict(box=bx, what=p.get("what", ""), dtile=k))
def iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0])); iy = max(0, min(a[3], b[3]) - max(a[1], b[1])); i = ix * iy
    return i / min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))
def margin(b, t, T=T):
    return min(b[0] - t[0], b[1] - t[1], t[0] + T - b[2], t[1] + T - b[3])
uniq = []                                      # dedupe across tiles: keep the detection most interior to its tile
for p in sorted(people, key=lambda p: -margin(p["box"], dgrid[p["dtile"]])):
    if all(iou(p["box"], q["box"]) < 0.6 for q in uniq): uniq.append(p)
if os.environ.get("CORE"):                     # this region owns only people whose centre lies in the core (8K scroll x)
    c0, c1 = (int(v) for v in os.environ["CORE"].split(","))
    uniq = [p for p in uniq if c0 <= X0 + (p["box"][0] + p["box"][2]) / 2 < c1]
if PREV: uniq = PREV["people"]
tiles = {k: [] for k in range(len(grid))}; extra = []
for p in uniq:
    best = max(range(len(grid)), key=lambda k: margin(p["box"], grid[k], ET))
    if margin(p["box"], grid[best], ET) >= 48: tiles[best].append(p)
    else:
        b = p["box"]; cx = min(max(0, (b[0] + b[2]) // 2 - ET // 2), W - ET); cy = min(max(0, (b[1] + b[3]) // 2 - ET // 2), H - ET)
        grid.append((cx, cy)); tiles[len(grid) - 1] = [p]; extra.append(len(grid) - 1)
if not (OUT / "people.json").exists(): json.dump(dict(region=[X0, Y0, W, H], tile=ET, grid=grid, extra=extra, people=uniq), open(OUT / "people.json", "w"), indent=1)
print(len(people), "detections", len(uniq), "people,", len(extra), "extra tiles", flush=True)
yy, xx = np.mgrid[0:ET, 0:ET]; ramp = np.clip(np.minimum.reduce([xx, yy, ET - 1 - xx, ET - 1 - yy]) / 48.0 - 0.25, 0, 1)
log = []
DEADLINE = float(os.environ.get("DEADLINE", "0"))   # epoch seconds: no new edit call after it
jobs = []
for k, ps in tiles.items():
    if not ps: continue
    tx, ty = grid[k]
    if not ok_png(OUT / f"t{k:02d}_base.png"): Image.fromarray(orig[ty:ty + ET, tx:tx + ET]).save(OUT / f"t{k:02d}_base.png")
    m = np.zeros((ET, ET), bool)
    for p in ps:
        b = p["box"]; m[max(0, b[1] - ty):b[3] - ty, max(0, b[0] - tx):b[2] - tx] = True
    m = grow(m, 12)
    for s_ in signs: m[max(0, s_[1] - ty):max(0, s_[3] - ty), max(0, s_[0] - tx):max(0, s_[2] - tx)] = False
    if not ok_png(OUT / f"t{k:02d}_mask.png"): Image.fromarray((m * 255).astype(np.uint8)).save(OUT / f"t{k:02d}_mask.png")
    jobs.append((k, None if GEN_ONLY else m, len(ps)))
def _edit(job):
    k = job[0]
    if ok_png(OUT / f"t{k:02d}_fixed.png"): return dict(files=[str(OUT / f"t{k:02d}_fixed.png")], cached=True)
    if DEADLINE and time.time() > DEADLINE: return dict(files=[], error="deadline")
    return nb.call(f"pilot_people_{OUT.name}_{k}", OUT / f"t{k:02d}_fixed", EDIT, images=[(OUT / f"t{k:02d}_base.png", "base_image"), (OUT / f"t{k:02d}_mask.png", "mask")],
                   size="2K", ar="1:1")
with ThreadPoolExecutor(POOL) as ex: results = list(ex.map(_edit, jobs))
if GEN_ONLY:
    n = 1
    while (OUT / f"gen_v{n}.json").exists(): n += 1
    json.dump(dict(tiles=[dict(tile=k, people=npp, ok=bool(r["files"]), cached=bool(r.get("cached")), error=r.get("error")) for (k, _, npp), r in zip(jobs, results)]),
              open(OUT / f"gen_v{n}.json", "w"), indent=1)
    print(json.dumps(dict(gen_done=OUT.name, ok=sum(bool(r["files"]) for r in results), n=len(results))), flush=True); sys.exit(0)
for (k, m, npeople), r in zip(jobs, results):
    tx, ty = grid[k]; base = Image.fromarray(orig[ty:ty + ET, tx:tx + ET])
    if not r["files"]: log.append(dict(tile=k, error=r.get("error"))); continue
    fx = Image.open(OUT / f"t{k:02d}_fixed.png").convert("RGB").resize((ET, ET), Image.LANCZOS)
    ring = grow(m, 96) & ~grow(m, 16)
    for s_ in signs: ring[max(0, s_[1] - ty):max(0, s_[3] - ty), max(0, s_[0] - tx):max(0, s_[2] - tx)] = False
    ewr = ew(base, ring); before = ew(base, m) / ewr; best = None          # ring value computed once (was per blur step)
    for sg in (0, 0.4, 0.7, 1.0, 1.3, 1.6, 2.0, 2.5):  # parity, not more: the least blur that brings people to <= 1.0x of the ring
        cand = fx.filter(ImageFilter.GaussianBlur(sg)) if sg else fx; rt = ew(cand, m) / ewr
        best = (sg, rt, cand)
        if rt <= max(1.0, before): break
    sg, after, soft = best
    a = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6)), np.float32) / 255 * ramp
    reg = cur[ty:ty + ET, tx:tx + ET].astype(np.float32)
    cur[ty:ty + ET, tx:tx + ET] = (np.asarray(soft, np.float32) * a[..., None] + reg * (1 - a[..., None])).round().astype(np.uint8)
    rec = dict(tile=k, xy=[X0 + tx, Y0 + ty], people=npeople, ratio_before=round(before, 3), ratio_raw=round(ew(fx, m) / ewr, 3),
               blur=sg, ratio_after=round(after, 3)); log.append(rec); print(json.dumps(rec), flush=True)
if (OUT / "region_after.png").exists(): sys.exit("region_after.png exists; nothing overwritten")
Image.fromarray(cur).save(OUT / "region_after.png")
json.dump(log, open(OUT / "log.json", "w"), indent=1)
