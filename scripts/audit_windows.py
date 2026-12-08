"""Audit of the people applies on the 8K windows (code review, 14:32 UTC), streamed with libvips (low memory).
For each people apply recorded in out/win/history (state before = that copy, state after = the next copy or the live window):
  outside: pixels the apply changed outside the region's person boxes grown by 40 px (should be 0)
  stale:   pixels the apply wrote where the window already differed from the region_before source by > 12 (newer content
           such as signature removals or a neighbouring apply, overwritten from the stale TIF)
and for each window, every sign board compared with the copy taken before the first people apply (max abs diff).
Writes out/audit/audit_vN.json plus a map PNG per finding. Usage: audit_windows.py"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 1 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import sys, json, re
from pathlib import Path
import numpy as np, pyvips
ROOT = Path(__file__).resolve().parent.parent; HI = ROOT / "out/win/history"; P = ROOT / "out/pilot"; O = ROOT / "out/audit"; O.mkdir(parents=True, exist_ok=True)
pyvips.cache_set_max(0)
WW, HH, STEP = 6120, 10880, 4496
signs = [(it["x"] * 4, it["y"] * 4, it["w"] * 4, it["h"] * 4, it["text"]) for c in json.load(open(ROOT / "data/sign_clusters.json")) for it in c["items"]]
def extra_boxes(name):          # targeted repaints that are not person boxes (8K x, y, w, h)
    out = []
    if name.startswith("w08_v7"): out.append((38915, 8010, 230, 390))
    base = name.split("_r")[0].split("_t")[0] if name.endswith(("_r", "_t")) else name
    chain = {"w08_v7": ["w08_v4", "w08_v5", "w08_v6", "w08_v7"], "han_v4": ["han_v4"]}.get(base, [])
    for n in chain:
        f = P / n / "targeted_fix.json"
        if f.exists(): out.append(tuple(json.load(open(f))["box8k"]))
    return out
files = sorted(HI.glob("w??_8k__*Z__*.png"), key=lambda p: (p.name[:3], p.name.split("__")[1]))
byw = {}
for f in files: byw.setdefault(int(f.name[1:3]), []).append(f)
rep = dict(applies=[], signs=[])
for i, fs in sorted(byw.items()):
    live = ROOT / f"out/win/w{i:02d}_8k.png"; ox = i * STEP; seq = fs + [live]
    first_people = next((k for k, f in enumerate(fs) if "__people_" in f.name), None)
    if first_people is None: continue
    for k, f in enumerate(fs):
        if "__people_" not in f.name: continue
        name = f.name.split("__people_")[1][:-4]; d = P / name
        meta = json.load(open(d / "people.json")); X0, Y0, W, H = meta["region"]
        allow = np.zeros((HH, WW), np.uint8)
        for p in meta["people"]:
            x0, y0, x1, y1 = p["box"]; allow[max(0, Y0 + y0 - 40):Y0 + y1 + 40, max(0, X0 + x0 - ox - 40):max(0, X0 + x1 - ox + 40)] = 255
        for (x, y, w, h) in extra_boxes(name): allow[max(0, y - 40):y + h + 40, max(0, x - ox - 40):max(0, x + w - ox + 40)] = 255
        a = pyvips.Image.new_from_file(str(f), access="sequential")[:3]; b = pyvips.Image.new_from_file(str(seq[k + 1]), access="sequential")[:3]
        ch = ((a - b).abs() > 3).bandor()
        al = pyvips.Image.new_from_memory(allow.tobytes(), WW, HH, 1, "uchar")
        outside = ch & (al == 0)
        rb = pyvips.Image.new_from_file(str(d / "region_before.png"), access="sequential")[:3]
        rx0 = X0 - ox                                     # region_before placed in window coordinates
        rbw = rb.embed(rx0, Y0, WW, HH) if rx0 >= 0 else rb.crop(-rx0, 0, min(W + rx0, WW), H).embed(0, Y0, WW, HH)
        inreg = pyvips.Image.black(WW, HH).draw_rect(255, max(0, rx0), Y0, min(WW, rx0 + W) - max(0, rx0), H, fill=True) > 0
        newer = ((a - rbw).abs() > 12).bandor() & inreg
        stale = ch & newer
        both = outside.bandjoin(stale)                    # one streamed pass for both maps, reduced 16x for locating
        small = (both / 255).cast("float").shrink(16, 16)
        m = np.ndarray(buffer=small.write_to_memory(), dtype=np.float32, shape=[small.height, small.width, 2])
        n_out, n_stale = int(round(m[..., 0].sum() * 256)), int(round(m[..., 1].sum() * 256))
        rec = dict(window=i, apply=name, before=f.name, after=seq[k + 1].name, outside_px=n_out, stale_px=n_stale)
        for j, tag in ((0, "outside"), (1, "stale")):
            if m[..., j].max() > 0:
                ys, xs = np.nonzero(m[..., j] > 0); rec[tag + "_bbox8k_window"] = [int(xs.min() * 16), int(ys.min() * 16), int(xs.max() * 16 + 16), int(ys.max() * 16 + 16)]
                pyvips.Image.new_from_array((m[..., j] > 0).astype(np.uint8) * 255).write_to_file(str(O / f"w{i:02d}_{name}_{tag}.png"))
        rep["applies"].append(rec); print(json.dumps(rec), flush=True)
    pre = fs[first_people]; A = pyvips.Image.new_from_file(str(pre))[:3]; L = pyvips.Image.new_from_file(str(live))[:3]
    for (x, y, w, h, t) in signs:
        if x + w <= ox or x >= ox + WW: continue
        x0, x1 = max(0, x - ox), min(WW, x + w - ox)
        mx = (A.crop(x0, y, x1 - x0, h) - L.crop(x0, y, x1 - x0, h)).abs().max()
        rep["signs"].append(dict(window=i, text=t, box8k=[x, y, w, h], ref=pre.name, max_abs=int(mx)))
    print(json.dumps(dict(window=i, signs_changed=[s["text"] for s in rep["signs"] if s["window"] == i and s["max_abs"] > 0])), flush=True)
n = 1
while (O / f"audit_v{n}.json").exists(): n += 1
json.dump(rep, open(O / f"audit_v{n}.json", "w"), ensure_ascii=False, indent=1); print(O / f"audit_v{n}.json")
