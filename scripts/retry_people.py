"""Targeted retries for the people a region check failed (pose change or a new anatomy high), at most 2 per person:
each retry repaints that one person from the ORIGINAL pixels (hard mask, prompt from the role/action/facing the check read
in the before image), softens to parity, and is checked for that person only (pose v2 + anatomy). A person that still
fails keeps the original pixels. Writes a new folder <dir>_t (people.json, log.json, region_before.png, region_after.png,
retry.json, retry_sheet.jpg, verdict_after_retry.json); apply it with apply_region.py.
Usage: retry_people.py <pilot dir>   (needs a checks_vN/checks.json from check_region v2)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import json, os, shutil, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import nb, vision
Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent; S = Path(sys.argv[1]); D = Path(str(S) + "_t")
if (D / "region_after.png").exists(): sys.exit(f"{D} exists; pick a new name")
D.mkdir(parents=True, exist_ok=True); W_ = D / "retry"; W_.mkdir(exist_ok=True)
for f in ("people.json", "log.json", "region_before.png"): shutil.copy2(S / f, D / f)
cs = sorted(S.glob("checks_v*/checks.json"), key=lambda q: q.stat().st_mtime); C = json.load(open(cs[-1]))
meta = json.load(open(S / "people.json")); rows = {r["i"]: r for r in C["people_rows"]}
bad = sorted(set(C["pose"]["changed"]) | set(C["anatomy"]["new_high"]))
A = Image.open(S / "region_before.png").convert("RGB"); B = Image.open(S / "region_after.png").convert("RGB"); WW, HH = A.size
AQ = open(ROOT / "out/pilot/anatomy_q_v2.txt").read()
X0, Y0 = meta["region"][:2]
SIGNS = [(it["x"] * 4 - X0, it["y"] * 4 - Y0, it["w"] * 4, it["h"] * 4, it["text"], it.get("accept", []), ci)
         for ci, c in enumerate(json.load(open(ROOT / "data/sign_clusters.json"))) for it in c["items"]]
def cut_signs(mk, ox, oy, pad=24):                 # review #1: no retry or restore mask may reach a sign board
    for (x, y, w, h, *_ ) in SIGNS: mk[max(0, y - oy - pad):max(0, y - oy + h + pad), max(0, x - ox - pad):max(0, x - ox + w + pad)] = 0
    return mk
import check_region_q as Q                                            # PQ and pose_changed shared with check_region
DEADLINE = float(os.environ.get("DEADLINE", "0"))
def ew(img, mm):
    g = np.asarray(img.convert("L"), np.float32); gx = np.zeros_like(g); gy = np.zeros_like(g)
    gx[:, 1:-1] = (g[:, 2:] - g[:, :-2]) / 2; gy[1:-1] = (g[2:] - g[:-2]) / 2; gm = np.hypot(gx, gy)
    L = img.convert("L"); rng = np.asarray(L.filter(ImageFilter.MaxFilter(9)), np.float32) - np.asarray(L.filter(ImageFilter.MinFilter(9)), np.float32)
    sel = mm & (rng > 40)
    if sel.sum() < 100: return float("nan")
    e = sel & (gm > np.percentile(gm[sel], 80)); return float((gm[e] / rng[e]).mean())
def hi(r): return sum(1 for x in (r or {}).get("issues", []) if (x.get("severity") or "").lower() == "high")
def one(i):
    p = meta["people"][i]; x0, y0, x1, y1 = p["box"]; h = y1 - y0; Csz = 1024 if max(x1 - x0, h) < 800 else 2048
    cx = int(min(max(0, (x0 + x1) // 2 - Csz // 2), WW - Csz)); cy = int(min(max(0, (y0 + y1) // 2 - Csz // 2), HH - Csz))
    base = A.crop((cx, cy, cx + Csz, cy + Csz)); base.save(W_ / f"p{i:03d}_base.png")
    m = np.zeros((Csz, Csz), np.uint8); m[max(0, y0 - cy - 12):y1 - cy + 12, max(0, x0 - cx - 12):x1 - cx + 12] = 255
    m = cut_signs(m, cx, cy); Image.fromarray(m).save(W_ / f"p{i:03d}_mask.png")
    pb = (rows.get(i) or {}).get("pose_before") or {}
    desc = f"ONE {pb.get('role', 'person')} who is {pb.get('action', 'standing')}" + (f", facing {pb['facing']} the viewer" if pb.get("facing") in ("toward", "away") else "")
    desc = desc.replace("facing toward the viewer", "facing the viewer").replace("facing away the viewer", "seen from behind")
    P = (f"Image 2 marks one person in this ink-and-wash painting. Repaint only the white area as {desc}, exactly where the figure is now, "
         "same size, same clothing colours, with a clear simple face (eyes, nose, mouth) unless seen from behind, readable hands holding what they "
         "hold, the same ink-line weight and flat wash as the people around. One person only, no vehicle unless one is already there. "
         "Everything outside the white area stays unchanged.")
    ring = np.zeros(m.shape, bool); ring[max(0, y0 - cy - 150):y1 - cy + 150, max(0, x0 - cx - 150):x1 - cx + 150] = True; mm = m > 0; ring &= ~mm
    tgt = ew(base, ring); att = []
    for k in (1, 2):
        if DEADLINE and time.time() > DEADLINE: att.append(dict(k=k, error="deadline")); break
        r = nb.call(f"retry_{S.name}_{i}_{k}", W_ / f"p{i:03d}_try{k}", P, images=[(W_ / f"p{i:03d}_base.png", "base_image"), (W_ / f"p{i:03d}_mask.png", "mask")],
                    size="1K" if Csz == 1024 else "2K", ar="1:1")
        if not r["files"]: att.append(dict(k=k, error=r.get("error"))); continue
        fx = Image.open(W_ / f"p{i:03d}_try{k}.png").convert("RGB").resize((Csz, Csz), Image.LANCZOS)
        for sg in (0, 0.4, 0.7, 1.0, 1.3, 1.6, 2.0):
            c = fx.filter(ImageFilter.GaussianBlur(sg)) if sg else fx
            if not (ew(c, mm) / tgt > 1.0): break
        a = np.asarray(Image.fromarray(m).filter(ImageFilter.GaussianBlur(6)), np.float32)[..., None] / 255
        new = Image.fromarray((np.asarray(c, np.float32) * a + np.asarray(base, np.float32) * (1 - a)).round().astype(np.uint8))
        new.save(W_ / f"p{i:03d}_try{k}_soft.png")
        pad = 60; cb = (max(0, x0 - cx - pad), max(0, y0 - cy - pad), min(Csz, x1 - cx + pad), min(Csz, y1 - cy + pad))
        ca, cn = base.crop(cb), new.crop(cb); sbs = Image.new("RGB", (ca.width * 2 + 8, ca.height), (255, 255, 255)); sbs.paste(ca, (0, 0)); sbs.paste(cn, (ca.width + 8, 0))
        pr = vision.ask(sbs, Q.PQ, f"retry_pose_{S.name}_{i}_{k}", model=vision.PRO) or {}; why = Q.pose_changed(pr)
        an = vision.ask(cn, AQ, f"retry_anat_{S.name}_{i}_{k}", model=vision.PRO) or {} if h >= 200 else {}
        ok = why == [] and (hi(an) == 0 or hi(an) <= (rows.get(i) or {}).get("high_before", 0))
        att.append(dict(k=k, pose_before=pr.get("before"), pose_after=pr.get("after"), pose_changed=why, high=hi(an) if h >= 200 else None, blur=sg, ok=ok))
        if ok: return dict(i=i, ok=True, crop=[cx, cy, Csz], attempts=att, use=str(W_ / f"p{i:03d}_try{k}_soft.png"), mask=str(W_ / f"p{i:03d}_mask.png"))
    return dict(i=i, ok=False, crop=[cx, cy, Csz], attempts=att)
with ThreadPoolExecutor(int(os.environ.get("POOL", "6"))) as ex: res = list(ex.map(one, bad))
arr = np.array(B); Aa = np.asarray(A)
for r in res:
    cx, cy, Csz = r["crop"]; sl = (slice(cy, cy + Csz), slice(cx, cx + Csz))
    if r["ok"]:
        a = np.asarray(Image.open(r["mask"]).filter(ImageFilter.GaussianBlur(6)), np.float32)[..., None] / 255
        arr[sl] = (np.asarray(Image.open(r["use"]), np.float32) * a + arr[sl].astype(np.float32) * (1 - a)).round().astype(np.uint8)
    else:                                                               # keep the original pixels (as restore_people.py)
        x0, y0, x1, y1 = meta["people"][r["i"]]["box"]; g = 40; bx = (max(0, x0 - g), max(0, y0 - g), min(WW, x1 + g), min(HH, y1 + g))
        mk = np.zeros((bx[3] - bx[1], bx[2] - bx[0]), np.uint8); mk[g // 2:-g // 2 or None, g // 2:-g // 2 or None] = 255; mk = cut_signs(mk, bx[0], bx[1])
        a = np.asarray(Image.fromarray(mk).filter(ImageFilter.GaussianBlur(6)), np.float32)[..., None] / 255; s2 = (slice(bx[1], bx[3]), slice(bx[0], bx[2]))
        arr[s2] = (Aa[s2] * a + arr[s2] * (1 - a)).round().astype(np.uint8)
Image.fromarray(arr).save(D / "region_after.png")
json.dump(dict(src=S.name, checks=str(cs[-1]), people=res), open(D / "retry.json", "w"), indent=1)
# signs (review #1): every board in the region pixel-identical to region_before, and a strict read-back of boards near a changed person
import strict_read
live = {(json.loads(l)["cluster"], json.loads(l)["text"]) for l in open(ROOT / "data/readback8k_strict.jsonl")}
Fa = np.asarray(Image.fromarray(arr)); sg_rows = []
for (x, y, w, h, t, acc, ci) in SIGNS:
    if x < 0 or y < 0 or x + w > WW or y + h > HH: continue
    d_ = int(np.abs(Fa[y:y + h, x:x + w].astype(np.int16) - Aa[y:y + h, x:x + w].astype(np.int16)).max())
    near = any(not (meta["people"][r["i"]]["box"][2] + 300 < x or meta["people"][r["i"]]["box"][0] - 300 > x + w or
                    meta["people"][r["i"]]["box"][3] + 300 < y or meta["people"][r["i"]]["box"][1] - 300 > y + h) for r in res)
    rec_ = dict(text=t, max_abs=d_)
    if near and t and (ci, t) in live:
        pw, ph = max(24, w // 4), max(24, h // 4)
        got, ok_ = strict_read.read(Image.fromarray(arr).crop((max(0, x - pw), max(0, y - ph), min(WW, x + w + pw), min(HH, y + h + ph))), t, acc)
        rec_.update(read=got, read_ok=ok_)
    sg_rows.append(rec_)
signs_ok = all(r_["max_abs"] == 0 for r_ in sg_rows) and all(r_.get("read_ok", True) for r_ in sg_rows)
json.dump(sg_rows, open(D / "retry_signs.json", "w"), ensure_ascii=False, indent=1)
v = dict(C["verdict"], pose=True, anatomy=True, signs=signs_ok, retried=[r["i"] for r in res if r["ok"]], restored=[r["i"] for r in res if not r["ok"]])
v["pass"] = bool(signs_ok and all(C["verdict"].get(k) for k in ("parity", "seams", "stories")))
json.dump(v, open(D / "verdict_after_retry.json", "w"))
ts = []                                                                 # sheet: before | first version | final, per retried person
F = Image.fromarray(arr)
for r in res:
    x0, y0, x1, y1 = meta["people"][r["i"]]["box"]; bx = (max(0, x0 - 60), max(0, y0 - 60), min(WW, x1 + 60), min(HH, y1 + 60))
    ims = [I.crop(bx) for I in (A, B, F)]; s = 200 / ims[0].height; ims = [im.resize((max(1, int(im.width * s)), 200)) for im in ims]
    t = Image.new("RGB", (sum(im.width for im in ims) + 8, 218), (20, 20, 20)); x = 0
    for im in ims: t.paste(im, (x, 18)); x += im.width + 4
    ImageDraw.Draw(t).text((2, 2), f"#{r['i']} {'retried' if r['ok'] else 'original kept'}", fill=(255, 220, 0) if r["ok"] else (255, 120, 120)); ts.append(t)
if ts:
    Wd = 1900; x = y = 0; Sh = Image.new("RGB", (Wd, 228 * (len(ts) // 3 + 2)), (0, 0, 0))
    for t in ts:
        if x + t.width > Wd: x = 0; y += 228
        Sh.paste(t, (x, y)); x += t.width + 8
    Sh.crop((0, 0, Wd, y + 228)).save(D / "retry_sheet.jpg", quality=86)
print(json.dumps(dict(region=S.name, new=D.name, retried=v["retried"], kept_original=v["restored"])))
