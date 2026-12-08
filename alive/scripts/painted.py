"""Put Cheese through the same path the painting took, so she has its level of detail.

The scroll is 2K windows upscaled 4x to 8K by the model. Here every Cheese frame is packed at 8K image scale
(actor scale 1) onto one canvas over the painting's paper colour, shrunk 4x to the 2K-window scale, and
upscaled 4x by the same model task. The result is cut back into atlases at 1x image scale. The alpha is our
own (from the sheets, eroded 1 px and softened to the painting's edge width) and the edge colours are pulled
from inside the outline, so no paper or white fringe rides along.
usage: painted.py pack | up | unpack"""
import sys, json, os
import cv2
import numpy as np
sys.path.insert(0, "scripts")
import sprites as S

C = ".cache/painted/"; os.makedirs(C, exist_ok=True)
PAPER = (157, 194, 211)          # BGR, median of the street crop
GAP = 96                          # 8K px between cells (24 px at 2K scale)
SHEETS = [  # name, sheet, frames, anchor mode, target height of the reference (8K px at actor scale 1), ref frame, per row
    ("cheese_walk", "out/m3/gen/walk_d.png", 8, "body", 250, None, 4),
    ("cheese_step", "out/m3/gen/step_c.png", 4, "box", 203.5, 1, 4),
    ("cheese_idle", "out/m3/gen/idle_c.png", 4, "box", 220, None, 4),
    ("cheese_step_poster", "out/cp1/gen/step.png", 4, "box", 203.5, 1, 4),
]

def decontaminate(rgb, a, core_thr=230, erode=2):
    """Edge pixels take the colour of the nearest solid interior pixel (the ink line), so a soft edge never shows
    whatever colour sat behind the sheet."""
    core = cv2.erode((a >= core_thr).astype(np.uint8), np.ones((2 * erode + 1, 2 * erode + 1), np.uint8))
    if core.sum() == 0: return rgb
    _, lab = cv2.distanceTransformWithLabels(1 - core, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.where(core > 0)
    # labels number the zero pixels of (1-core), i.e. core pixels, in raster order
    idx = np.zeros(lab.max() + 1, np.int64); order = np.flatnonzero((1 - core).ravel() == 0)
    idx[1:len(order) + 1] = order
    src = idx[lab.ravel()]
    out = rgb.reshape(-1, 3)[src].reshape(rgb.shape)
    return np.where((core > 0)[..., None], rgb, out)

def soften(a, erode=1, sigma=0.8):
    a = cv2.erode(a, np.ones((2 * erode + 1, 2 * erode + 1), np.uint8)) if erode else a
    return cv2.GaussianBlur(a, (0, 0), sigma)

def pack():
    lay, x, y, rowh, W = [], GAP, GAP, 0, 2048
    cells = []
    for name, sheet, n, mode, th, ref, per in SHEETS:
        s = cv2.imread(sheet, cv2.IMREAD_UNCHANGED)
        hs = [b[3] for b in S.blobs(s, n)]
        base = hs[ref] if ref is not None else float(np.median(hs))
        meta = S.pack(sheet, n, th / base, mode, C + name + "_1x.png", do_grade=False)
        at = cv2.imread(C + name + "_1x.png", cv2.IMREAD_UNCHANGED)
        cw, ch = meta["cell"]
        for i in range(meta["frames"]):
            if i % per == 0 and i: x, y, rowh = GAP, y + rowh + GAP, 0
            if x + cw + GAP > W: x, y, rowh = GAP, y + rowh + GAP, 0
            cells.append({"name": name, "i": i, "x": x, "y": y}); x += cw + GAP; rowh = max(rowh, ch)
        x, y, rowh = GAP, y + rowh + GAP, 0
        meta["scale_to_image"] = 1.0; lay.append((name, meta))
    H = int(np.ceil((y + GAP) / 64) * 64)
    assert H <= 2048, H
    canvas = np.zeros((2048, 2048, 4), np.uint8)
    metas = dict(lay)
    for c in cells:
        m = metas[c["name"]]; cw, ch = m["cell"]
        at = cv2.imread(C + c["name"] + "_1x.png", cv2.IMREAD_UNCHANGED)
        canvas[c["y"]:c["y"] + ch, c["x"]:c["x"] + cw] = at[:, c["i"] * cw:(c["i"] + 1) * cw]
    a = canvas[..., 3:].astype(np.float32) / 255
    rgb = decontaminate(canvas[..., :3], canvas[..., 3])
    comp = (rgb * a + np.array(PAPER, np.float32) * (1 - a)).astype(np.uint8)
    cv2.imwrite(C + "canvas_8k.png", canvas); cv2.imwrite(C + "comp_8k.png", comp)
    cv2.imwrite(C + "in_2k.png", cv2.resize(comp, (512, 512), interpolation=cv2.INTER_AREA))
    json.dump({"cells": cells, "metas": metas}, open(C + "layout.json", "w"), indent=1)
    print("packed", len(cells), "cells; used height", y)

def up():
    import nb
    r = nb.call(None, [C + "in_2k.png"], out=C + "up", tag="painted_upscale", size=os.environ.get("UPSIZE", "4K"), ar=None,
                task="upscale", beat="m3")
    print(r.get("files"), r.get("error"))

def unpack(src=None):
    L = json.load(open(C + "layout.json"))
    canvas = cv2.imread(C + "canvas_8k.png", cv2.IMREAD_UNCHANGED)
    up = cv2.imread(src or C + "up.png")
    if up.shape[:2] != (2048, 2048): up = cv2.resize(up, (2048, 2048), interpolation=cv2.INTER_LANCZOS4)
    # registration: the model output against our input, at 2K scale
    a_in = cv2.cvtColor(cv2.imread(C + "in_2k.png"), cv2.COLOR_BGR2GRAY).astype(np.float32)
    a_up = cv2.cvtColor(cv2.resize(up, (512, 512), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32)
    (dx, dy), resp = cv2.phaseCorrelate(a_in, a_up)
    print(f"registration shift at 2K scale: {dx:.2f}, {dy:.2f} px (8K: {4 * dx:.1f}, {4 * dy:.1f})")
    if abs(dx) > 0.15 or abs(dy) > 0.15:   # undo it at 8K scale
        Mx = np.float32([[1, 0, -4 * dx], [0, 1, -4 * dy]]); up = cv2.warpAffine(up, Mx, (2048, 2048), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
    a = soften(canvas[..., 3])
    rgb = decontaminate(up, a, core_thr=200, erode=1)
    full = np.dstack([rgb, a])
    out = {}
    for name, m in L["metas"].items():
        cw, ch = m["cell"]
        at = np.zeros((ch, cw * m["frames"], 4), np.uint8)
        for c in L["cells"]:
            if c["name"] == name: at[:, c["i"] * cw:(c["i"] + 1) * cw] = full[c["y"]:c["y"] + ch, c["x"]:c["x"] + cw]
        at[at[..., 3] < 4] = 0
        cv2.imwrite(C + name + "_painted.png", at); out[name] = m
    json.dump(out, open(C + "atlases.json", "w"), indent=1)
    print("unpacked", list(out))

if __name__ == "__main__":
    if sys.argv[1] != "bake": {"pack": pack, "up": up, "unpack": unpack}[sys.argv[1]]()

# ---------------------------------------------------------------------------------------------------------------
# Matched resampling (used instead of the model upscale: that pass re-drew the outlines thinner and off our matte,
# see docs/blockers.md K8). Each 1x atlas goes down to the 2K-window scale and back up, so it carries no more detail
# than the painting at 8K; alpha takes the same path, which gives the painting's soft edge width.
SCENES = {   # scene id: (8K box of the local painting around her path, sheets used, actor scale k in alive.js)
    "s1": ((9600, 9000, 1500, 450), ["cheese_walk", "cheese_step"], 1.0),
    "s2": ((23100, 9800, 1100, 700), ["cheese_walk", "cheese_idle"], 1.0),
    "s3": ((40200, 8650, 700, 350), ["cheese_idle", "cheese_walk"], 0.78, 3.2),   # optional 4th: softening factor for this scene
    "s4": ((51200, 10150, 1100, 350), ["cheese_idle", "cheese_step", "cheese_walk"], 0.65),
    "s5": ((76500, 10050, 800, 350), ["cheese_walk", "cheese_step"], 1.0),
    # 치즈의 하루 walk-pasts at four street stops: the pavement around where she walks and sits
    "w1": ((14500, 9700, 1600, 350), ["cheese_walk", "cheese_idle"], 1.05),    # bus stop, morning
    "w2": ((36700, 10350, 1500, 350), ["cheese_walk", "cheese_idle"], 1.0),    # wet street before the shower
    "w3": ((69000, 9750, 900, 400), ["cheese_walk", "cheese_idle"], 0.85),     # the stall at closing time
    "w4": ((78000, 9850, 1700, 550), ["cheese_walk", "cheese_idle"], 0.95),   # night street by the store
}
# Each scene's atlas is baked at the size she is drawn there (8K px), so the outline weight and the softening are
# in absolute painting pixels: a smaller cat keeps a heavy line and loses detail, as the painting's small figures do.
REF = "s2"      # the sheets are drawn for daylight: each scene moves her by how its light differs from S2's

def degrade(rgba, f=4.0, sharpen=0.0):
    h, w = rgba.shape[:2]
    a = rgba[..., 3:].astype(np.float32) / 255
    pm = np.dstack([rgba[..., :3] * a, a * 255])          # premultiplied, so edges don't pick up black
    sm = cv2.resize(pm, (max(1, round(w / f)), max(1, round(h / f))), interpolation=cv2.INTER_AREA)
    up = cv2.resize(sm, (w, h), interpolation=cv2.INTER_CUBIC)
    if sharpen: up = up + sharpen * (up - cv2.GaussianBlur(up, (0, 0), 1.0 * f / 2))
    A = np.clip(up[..., 3], 0, 255); rgb = np.clip(up[..., :3] / np.maximum(A[..., None] / 255, 1e-3), 0, 255)
    rgb = decontaminate(rgb.astype(np.uint8), A.astype(np.uint8), core_thr=200, erode=1)
    return np.dstack([rgb, A.astype(np.uint8)])

def ink(rgba, width=3):
    """Weight the outline like the painting's figures: inside a band along the silhouette edge, take the darkest
    colour nearby (a small erosion of the light), which thickens the drawn contour by about a pixel and a half."""
    a = rgba[..., 3]
    dist = cv2.distanceTransform((a > 128).astype(np.uint8), cv2.DIST_L2, 3)
    band = (dist > 0) & (dist <= width + 2)
    mn = cv2.erode(rgba[..., :3], np.ones((2 * width + 1, 2 * width + 1), np.uint8))
    out = rgba.copy(); out[..., :3][band] = mn[band]
    return out

def lab(bgr): x = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB).astype(np.float32); return x

def region_stats(box):
    import halo
    p = halo.painting(*box); L = lab(p).reshape(-1, 3)
    return L.mean(0), L.std(0)

def relight(rgba, d_mean, s_ratio, amount=0.7):
    """Shift her colours by the difference between this scene's light and the reference's, in Lab: mean shift and
    a contrast change, both at `amount`, so she keeps her own orange but takes on the scene's light."""
    x = lab(rgba[..., :3]); m = rgba[..., 3] > 0
    mu = x[m].mean(0)
    y = (x - mu) * (1 + amount * (s_ratio - 1)) + mu + amount * d_mean
    out = rgba.copy(); out[..., :3] = cv2.cvtColor(np.clip(y, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
    return out

def orange(bgr, mask):
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    return mask & (hsv[..., 0] > 5) & (hsv[..., 0] < 25) & (hsv[..., 1] > 90) & (hsv[..., 2] > 90)

def match_painted_cat(rgba, amount=0.85):
    """At night the painting has its own Cheese (in the girl's arms): match her orange to that one directly."""
    ref = cv2.imread("out/cp1/catfound_8k.png")[260:620, 290:620]
    rm = lab(ref)[orange(ref, np.ones(ref.shape[:2], bool))].mean(0)
    x = lab(rgba[..., :3]); om = orange(rgba[..., :3], rgba[..., 3] > 200)
    y = x + amount * (rm - x[om].mean(0))
    # the whites too: her chest and paws are a dim warm grey at night in the painting, not daylight white
    hsv = cv2.cvtColor(ref, cv2.COLOR_BGR2HSV); rw = lab(ref)[(hsv[..., 1] < 45) & (hsv[..., 2] > 150)].mean(0)
    h2 = cv2.cvtColor(rgba[..., :3], cv2.COLOR_BGR2HSV).astype(np.float32)
    wm = (rgba[..., 3] > 200) & (h2[..., 1] < 45) & (h2[..., 2] > 150)
    if wm.sum() > 20:
        soft = np.clip((60 - h2[..., 1]) / 30, 0, 1) * np.clip((h2[..., 2] - 120) / 50, 0, 1)
        y = y + (amount * (rw - y[wm].mean(0)))[None, None, :] * soft[..., None]
    out = rgba.copy(); out[..., :3] = cv2.cvtColor(np.clip(y, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
    return out

AMOUNT = {"s1": 0.95}      # dawn: take more of the blue-grey morning light

def bake(f=float(os.environ.get("DEG", "2.5")), amount=float(os.environ.get("RELIGHT", "0.7")), out_dir="viewer/alive/"):
    metas = json.load(open(C + "layout.json"))["metas"]
    st = {sid: region_stats(v[0]) for sid, v in SCENES.items()}
    mref, sref = st[REF]
    res = {}
    for name, m in metas.items():
        at0 = cv2.imread(C + name + "_1x.png", cv2.IMREAD_UNCHANGED)
        at0 = np.where((at0[..., 3:] > 0), at0, 0).astype(np.uint8)
        d = degrade(ink(at0), f)
        base = dict(m); base["scale_to_image"] = 1.0
        cv2.imwrite(out_dir + name + ".webp", d, [cv2.IMWRITE_WEBP_QUALITY, 92]); base["src"] = name + ".webp"; res[name] = base
        for sid, (box, used, k, *fo) in SCENES.items():
            if name not in used: continue
            cw, ch = m["cell"]; n = m["frames"]
            cwk, chk = max(2, round(cw * k)), max(2, round(ch * k))
            frames = [cv2.resize(at0[:, i * cw:(i + 1) * cw], (cwk, chk), interpolation=cv2.INTER_AREA) for i in range(n)]
            atk = np.hstack(frames)
            dk = degrade(ink(atk), fo[0] if fo else f)
            mu, sd = st[sid]
            g = relight(dk, mu - mref, (sd / np.maximum(sref, 1e-3))[0], AMOUNT.get(sid, amount))
            if sid in ("s5", "w4"): g = match_painted_cat(g)
            fn = f"{name}@{sid}.webp"; cv2.imwrite(out_dir + fn, g, [cv2.IMWRITE_WEBP_QUALITY, 92])
            res[name + "@" + sid] = {**base, "src": fn, "cell": [cwk, chk], "anchor": [m["anchor"][0] * cwk / cw, m["anchor"][1] * chk / ch],
                                     "scale_to_image": 1 / k}
    json.dump(res, open(C + "baked.json", "w"), indent=1)
    print("baked", len(res), "atlases; degrade", f, "relight", amount)
    for k, (mu, sd) in st.items(): print(k, "ring Lab mean", mu.round(1), "std", sd.round(1))
    return res

if __name__ == "__main__" and sys.argv[1] == "bake":
    bake()
