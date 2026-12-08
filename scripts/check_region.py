"""Checks for a staged people region (people_pilot.py output), with a pass/fail verdict:
parity sharpness, anatomy (highs reduced, none new), every sign board pixel-identical plus a strict read-back,
no seams at tile edges, story subjects intact, no pose or role changes. Writes checks.json, verdict.json and sheets.
Usage: check_region.py <pilot dir>"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json, os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import vision, strict_read
Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent; D = Path(sys.argv[1]); POOL = int(os.environ.get("POOL", "6"))
meta = json.load(open(D / "people.json")); X0, Y0, W, H = meta["region"]; T = meta.get("tile", 2048); log = json.load(open(D / "log.json"))
A = Image.open(D / "region_before.png").convert("RGB"); B = Image.open(D / "region_after.png").convert("RGB")
n = 1
while (D / f"checks_v{n}").exists(): n += 1
C = D / f"checks_v{n}"; C.mkdir()                 # every check run gets its own folder; nothing is overwritten
out = dict(region=[X0, Y0, W, H], people=len(meta["people"]), tiles=log)

def grow(m, r):
    c = np.pad(m.astype(np.int32), ((r + 1, r), (r + 1, r))).cumsum(0).cumsum(1); k = 2 * r + 1
    return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) > 0
def ew(img, m):
    g = np.asarray(img.convert("L"), np.float32); gx = np.zeros_like(g); gy = np.zeros_like(g)
    gx[:, 1:-1] = (g[:, 2:] - g[:, :-2]) / 2; gy[1:-1] = (g[2:] - g[:-2]) / 2; gm = np.hypot(gx, gy)
    L = img.convert("L"); rng = np.asarray(L.filter(ImageFilter.MaxFilter(9)), np.float32) - np.asarray(L.filter(ImageFilter.MinFilter(9)), np.float32)
    sel = m & (rng > 40)
    if sel.sum() < 200: return float("nan")
    e = sel & (gm > np.percentile(gm[sel], 80)); return float((gm[e] / rng[e]).mean())

# ---- signs: pixel-identical, then strict read-back of the live boards in the region
cl = json.load(open(ROOT / "data/sign_clusters.json"))
live = {(r["cluster"], r["text"]) for r in map(json.loads, open(ROOT / "data/readback8k_strict.jsonl"))}
signs, boxes = [], []
for ci, c in enumerate(cl):
    for it in c["items"]:
        x, y, w, h = it["x"] * 4 - X0, it["y"] * 4 - Y0, it["w"] * 4, it["h"] * 4
        boxes.append((x - 24, y - 24, x + w + 24, y + h + 24))
        if x >= 0 and y >= 0 and x + w <= W and y + h <= H:
            d = np.abs(np.asarray(A.crop((x, y, x + w, y + h)), np.int16) - np.asarray(B.crop((x, y, x + w, y + h)), np.int16))
            signs.append(dict(cluster=ci, text=it["text"], max_abs=int(d.max()), live=(ci, it["text"]) in live, box=[x, y, w, h], accept=it.get("accept", [])))
def _rb(sg):
    x, y, w, h = sg["box"]; pw, ph = max(24, w // 4), max(24, h // 4)
    got, ok = strict_read.read(B.crop((max(0, x - pw), max(0, y - ph), min(W, x + w + pw), min(H, y + h + ph))), sg["text"], sg["accept"])
    return dict(cluster=sg["cluster"], text=sg["text"], got=got, ok=ok)
with ThreadPoolExecutor(POOL) as ex: rb = list(ex.map(_rb, [s for s in signs if s["live"] and s["text"]]))
out["signs"] = dict(n=len(signs), max_abs=max([s["max_abs"] for s in signs] + [0]), readback_n=len(rb), readback_ok=sum(r["ok"] for r in rb), readback=rb)

# ---- sharpness parity: all people vs the paint around them, signs cut out (half size; masks built at half size: memory)
hs = (W // 2, H // 2); mh = np.zeros((H // 2, W // 2), bool)
for p in meta["people"]:
    x0, y0, x1, y1 = (v // 2 for v in p["box"]); mh[y0:y1, x0:x1] = True
rh = grow(mh, 80) & ~grow(mh, 8)
for bx in boxes: rh[max(0, bx[1] // 2):max(0, bx[3] // 2), max(0, bx[0] // 2):max(0, bx[2] // 2)] = False
Ah, Bh = A.resize(hs), B.resize(hs)
pb, pa, sr = ew(Ah, mh), ew(Bh, mh), ew(Ah, rh); del Ah, Bh, mh, rh
out["sharpness"] = dict(people_before=round(pb, 3), people_after=round(pa, 3), surroundings=round(sr, 3), ratio_before=round(pb / sr, 3), ratio_after=round(pa / sr, 3))

# ---- seams: step ratio across every tile edge, before vs after (81-px strips cropped per edge: memory)
def step(img, tx, ty, line, vert):
    if line < 41 or line > (W if vert else H) - 42: return None
    bx = (line - 40, ty, line + 41, min(H, ty + T)) if vert else (tx, line - 40, min(W, tx + T), line + 41)
    g = np.asarray(img.crop(bx).convert("L"), np.float32); g = g if vert else g.T
    d = np.abs(np.diff(g, axis=1)).mean(0); return float(d[40] / (np.median(np.r_[d[:38], d[43:]]) + 1e-6))
rows = []
for k, (tx, ty) in enumerate(meta["grid"]):
    for line, vert in ((tx, True), (tx + T - 1, True), (ty, False), (ty + T - 1, False)):
        sa = step(A, tx, ty, line, vert); sb = step(B, tx, ty, line, vert)
        if sa is not None: rows.append(dict(tile=k, line=line, vertical=vert, before=round(sa, 3), after=round(sb, 3)))
out["seams"] = dict(n=len(rows), max_after=max([r["after"] for r in rows] + [0]), max_increase=round(max([r["after"] - r["before"] for r in rows] + [0]), 3))

# ---- anatomy before and after, pose/role per person
AQ = open(ROOT / "out/pilot/anatomy_q_v2.txt").read()        # v2: only the central person (v1 also judged neighbours)
from check_region_q import PQ, pose_changed           # pose v2, shared with retry_people.py
def crop(img, p, pad=60):
    x0, y0, x1, y1 = p["box"]; return img.crop((max(0, x0 - pad), max(0, y0 - pad), min(W, x1 + pad), min(H, y1 + pad)))
def hi(r): return sum(1 for x in (r or {}).get("issues", []) if (x.get("severity") or "").lower() == "high")
def _person(i):
    p = meta["people"][i]; h = p["box"][3] - p["box"][1]; rec = dict(i=i, box8k=[X0 + p["box"][0], Y0 + p["box"][1], X0 + p["box"][2], Y0 + p["box"][3]], what=p.get("what"))
    if h >= 200:
        ra = vision.ask(crop(A, p), AQ, f"chk_anat_b_{D.name}_{i}", model=vision.PRO); rb_ = vision.ask(crop(B, p), AQ, f"chk_anat_a_{D.name}_{i}", model=vision.PRO)
        # a failed call is a FAIL for this person (review #6), never "no issues"
        rec.update(high_before=hi(ra or {}), high_after=hi(rb_) if rb_ is not None else 1, anat_failed=ra is None or rb_ is None,
                   issues_after=[x.get("what") for x in (rb_ or {}).get("issues", []) if (x.get("severity") or "").lower() == "high"] or (["check call failed"] if rb_ is None else []))
    if h >= 120:
        ca, cb = crop(A, p), crop(B, p); sbs = Image.new("RGB", (ca.width * 2 + 8, ca.height), (255, 255, 255)); sbs.paste(ca, (0, 0)); sbs.paste(cb, (ca.width + 8, 0))
        r = vision.ask(sbs, PQ, f"chk_pose_{D.name}_{i}", model=vision.PRO) or {}          # failed call -> pose_changed None -> counted as changed
        why = pose_changed(r); rec.update(pose_before=r.get("before"), pose_after=r.get("after"), pose_changed=why)
    return rec
with ThreadPoolExecutor(POOL) as ex: ppl = list(ex.map(_person, range(len(meta["people"]))))
an = [r for r in ppl if "high_before" in r]
out["anatomy"] = dict(checked=len(an), high_before=sum(r["high_before"] for r in an), high_after=sum(r["high_after"] for r in an),
                      new_high=[r["i"] for r in an if (r["high_after"] > 0 and r["high_before"] == 0) or r.get("anat_failed")], failed=[r["i"] for r in an if r.get("anat_failed")])
po = [r for r in ppl if "pose_changed" in r]
out["pose"] = dict(version=2, checked=len(po), changed=[r["i"] for r in po if r["pose_changed"] or r["pose_changed"] is None], unread=[r["i"] for r in po if r["pose_changed"] is None])
out["people_rows"] = ppl

# ---- stories in the region
SQ = ("Left: BEFORE, right: AFTER an edit of a painting. The story caption for this spot is: \"{cap}\". Does the AFTER still show "
      "everything the caption describes, as clearly as the BEFORE? Reply JSON {{\"ok\": true|false, \"note\": \"...\"}}.")
st = []
for s in json.load(open(ROOT / "viewer/scroll.json"))["stories"]:
    x, y = s["x"] - X0, s["y"] - Y0
    if x + s["w"] <= 0 or x >= W or y + s["h"] <= 0 or y >= H: continue
    bx = (max(0, x), max(0, y), min(W, x + s["w"]), min(H, y + s["h"])); ca, cb = A.crop(bx), B.crop(bx)
    sc = min(1.0, 1200 / ca.width); ca = ca.resize((int(ca.width * sc), int(ca.height * sc))); cb = cb.resize(ca.size)
    sbs = Image.new("RGB", (ca.width * 2 + 8, ca.height), (255, 255, 255)); sbs.paste(ca, (0, 0)); sbs.paste(cb, (ca.width + 8, 0)); sbs.save(C / f"story_{s['id']}.jpg", quality=86)
    r = vision.ask(sbs, SQ.format(cap=s["en"]), f"chk_story_{D.name}_{s['id']}", model=vision.PRO) or {"ok": False, "note": "check call failed"}
    st.append(dict(id=s["id"], ok=r.get("ok"), note=r.get("note"), cut_by_region=bx != (x, y, x + s["w"], y + s["h"])))
out["stories"] = st

sh, an_, sg, se = out["sharpness"], out["anatomy"], out["signs"], out["seams"]
v = dict(parity=sh["ratio_after"] <= max(1.05, sh["ratio_before"] + 0.03),
         anatomy=(an_["high_after"] < an_["high_before"] or an_["high_before"] == 0 == an_["high_after"]) and not an_["new_high"],
         signs=sg["max_abs"] == 0 and sg["readback_ok"] == sg["readback_n"], seams=se["max_increase"] <= 0.5,
         stories=all(s["ok"] for s in st if not s["cut_by_region"]), pose=not out["pose"]["changed"])
v["pass"] = all(v.values()); out["verdict"] = v
json.dump(out, open(C / "checks.json", "w"), ensure_ascii=False, indent=1); json.dump(v, open(C / "verdict.json", "w"))

# ---- sheets: 8 largest people at 1:1 (capped), and the region at story zoom
area = lambda p: (p["box"][2] - p["box"][0]) * (p["box"][3] - p["box"][1])
tiles = []
for i in sorted(range(len(meta["people"])), key=lambda i: -area(meta["people"][i]))[:8]:
    ca, cb = crop(A, meta["people"][i], 40), crop(B, meta["people"][i], 40); sc = min(1.0, 480 / ca.height)
    ca = ca.resize((max(1, int(ca.width * sc)), max(1, int(ca.height * sc)))); cb = cb.resize(ca.size)
    t = Image.new("RGB", (ca.width * 2 + 6, ca.height + 20), (20, 20, 20)); t.paste(ca, (0, 20)); t.paste(cb, (ca.width + 6, 20))
    ImageDraw.Draw(t).text((3, 4), f"#{i} {X0 + meta['people'][i]['box'][0]},{Y0 + meta['people'][i]['box'][1]} scale {sc:.2f} before|after", fill=(255, 220, 0)); tiles.append(t)
if tiles:
    cols = 4; cw = max(t.width for t in tiles) + 10; rh2 = max(t.height for t in tiles) + 10
    S = Image.new("RGB", (cols * cw, ((len(tiles) + cols - 1) // cols) * rh2 + 30), (10, 10, 10))
    for k, t in enumerate(tiles): S.paste(t, ((k % cols) * cw, (k // cols) * rh2 + 30))
    ImageDraw.Draw(S).text((6, 8), f"{D.name}: people/surroundings edge steepness {sh['ratio_before']} -> {sh['ratio_after']}; anatomy highs {an_['high_before']} -> {an_['high_after']}; verdict {'PASS' if v['pass'] else 'FAIL ' + str([k for k, x in v.items() if not x])}", fill=(255, 255, 255))
    S.save(C / "people_contact.jpg", quality=86)
s = 0.2; va, vb = A.resize((int(W * s), int(H * s)), Image.LANCZOS), B.resize((int(W * s), int(H * s)), Image.LANCZOS)
V = Image.new("RGB", (va.width * 2 + 12, va.height), (10, 10, 10)); V.paste(va, (0, 0)); V.paste(vb, (va.width + 12, 0)); V.save(C / "story_zoom.jpg", quality=84)
print(D.name, C.name, json.dumps(v), json.dumps(sh), "anatomy", an_["high_before"], "->", an_["high_after"], "new", an_["new_high"], "pose changed", out["pose"]["changed"],
      "signs", sg["max_abs"], f"{sg['readback_ok']}/{sg['readback_n']}", "seams", se["max_increase"], "stories", [(x["id"], x["ok"]) for x in st], flush=True)
