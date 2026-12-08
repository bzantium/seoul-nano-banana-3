"""Secret (hunt) assets: cut the generated sheets into registered frames at the painting's scale and detail level,
and the in-place edits into feathered patches. Writes viewer/alive/sec_*.webp and returns manifest entries."""
import json, cv2, numpy as np, sys
sys.path.insert(0, "scripts"); import painted as PT
G, I, OUT = "out/m4/gen/", "out/m4/in/", "viewer/alive/"
DEG = 2.5

def cells(path, n=2):
    s = cv2.imread(path, cv2.IMREAD_UNCHANGED); h, w = s.shape[:2]; ch, cw = h // n, w // n
    return [s[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw].copy() for r in range(n) for c in range(n)]

def shift(im, dx, dy):
    M = np.float32([[1, 0, dx], [0, 1, dy]]); return cv2.warpAffine(im, M, im.shape[1::-1], flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))

def clean_alpha(f, thr=12):
    f = f.copy(); a = f[..., 3]; a[a < thr] = 0; f[..., 3] = a
    f[..., :3] = PT.decontaminate(f[..., :3], a, core_thr=200, erode=1); return f

def strip(frames, target_h=None, target_w=None, deg=DEG):
    a = np.max([f[..., 3] for f in frames], 0); ys, xs = np.where(a > 12)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    fr = [f[y0:y1, x0:x1] for f in frames]; h, w = fr[0].shape[:2]
    k = (target_h / h) if target_h else (target_w / w)
    W, H = max(2, round(w * k)), max(2, round(h * k))
    out = []
    for f in fr:
        a = f[..., 3:].astype(np.float32) / 255; pm = np.dstack([f[..., :3] * a, a[..., 0] * 255])
        s = cv2.resize(pm, (W, H), interpolation=cv2.INTER_AREA); al = s[..., 3:] / 255
        rgb = np.where(al > 0.004, s[..., :3] / np.maximum(al, 0.004), 0)
        g = np.dstack([np.clip(rgb, 0, 255), s[..., 3]]).astype(np.uint8)
        g = PT.degrade(g, deg) if deg else g
        out.append(clean_alpha(g))
    return out, (x0, y0, x1, y1), k

def solid(f):
    """Fully opaque inside the silhouette: the eroded core to 255 and small enclosed islands filled,
    so nothing behind a figure shows through it (a review caught the counter through the dokkaebi's hat).
    The edge keeps its own soft alpha."""
    if f.ndim < 3 or f.shape[2] < 4: return f
    f = f.copy(); a = f[..., 3]; m = (a > 128).astype(np.uint8)
    core = cv2.erode(m, np.ones((5, 5), np.uint8)).astype(bool)
    ff = m * 255; h, w = ff.shape; cv2.floodFill(ff, np.zeros((h + 2, w + 2), np.uint8), (0, 0), 255)
    n, l, st, _ = cv2.connectedComponentsWithStats((ff == 0).astype(np.uint8))
    small = np.isin(l, [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] < 40])
    a[core | small] = 255; return f

def save(name, frames, x, y, M, soft=(), **extra):
    frames = [f if i in soft or name == "sec_cloud" else solid(f) for i, f in enumerate(frames)]
    im = np.hstack(frames); h, w = frames[0].shape[:2]
    cv2.imwrite(OUT + name + ".webp", im, [cv2.IMWRITE_WEBP_QUALITY, 92])
    M[name] = {"src": name + ".webp", "frames": len(frames), "cell": [w, h], "x": round(float(x), 1), "y": round(float(y), 1), "w": w, "h": h, **extra}

def edit_patch(name, crop_key, frames_bgr, mask_path, C, M, grow=10):
    x0, y0, s, _ = C[crop_key]
    m = cv2.imread(mask_path, 0); m = cv2.dilate(m, np.ones((grow, grow), np.uint8))
    a = cv2.GaussianBlur(m.astype(np.float32), (0, 0), grow / 2.5); a = np.clip(a * 1.15, 0, 255).astype(np.uint8)
    ys, xs = np.where(a > 2); bx0, by0, bx1, by1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    fr = [np.dstack([cv2.resize(f, (s, s), interpolation=cv2.INTER_AREA), a])[by0:by1, bx0:bx1] for f in frames_bgr]
    save(name, fr, x0 + bx0, y0 + by0, M)

def build():
    C = json.load(open(I + "crops.json")); M = {}
    # 1 jade rabbit in the moon: register frames on the mortar (lower right), pale shadow drawn with multiply
    fr = [clean_alpha(f, 6) for f in cells(G + "rabbit_sheet.png")]
    def mortar(f):
        h, w = f.shape[:2]; a = f[int(h * .55):, int(w * .5):, 3] > 40; ys, xs = np.where(a); return xs.mean() + w * .5, ys.max() + h * .55
    ref = mortar(fr[0]); fr = [shift(f, ref[0] - mortar(f)[0], ref[1] - mortar(f)[1]) for f in fr]
    out, bb, k = strip(fr, target_h=330, deg=2.0)
    save("sec_rabbit", out, 80135 + 699 / 2 - out[0].shape[1] / 2 + 15, 1128 + 699 * 0.56 - out[0].shape[0] / 2, M)
    # 2 mountain spirit and tiger on the fortress wall walkway (feet at y ~2165)
    # the sheet's in-between cells came back with holes; keep the clear figures (cell 4) and the mist (cell 1),
    # drop the drawn cell borders, and let the engine do the mist and the fade
    cs = cells(G + "sansin_sheet.png")
    def unframe(f, m=0.07):
        f = f.copy(); h, w = f.shape[:2]; e = int(m * w)
        yy, xx = np.mgrid[0:h, 0:w]; d = np.minimum.reduce([xx, yy, w - 1 - xx, h - 1 - yy]).astype(np.float32)
        f[..., 3] = (f[..., 3] * np.clip((d - e) / e, 0, 1)).astype(np.uint8); return f
    fig, mist = unframe(cs[3]), unframe(cs[0], 0.09)
    out, bb, k = strip([fig, mist], target_h=150)
    save("sec_sansin", out, 6618 - out[0].shape[1] / 2, 2168 - out[0].shape[0], M, soft=(1,))   # frame 1 is the mist
    # 3 lightning to the rod tip (41489, 2441)
    b = clean_alpha(cv2.imread(G + "bolt.png", cv2.IMREAD_UNCHANGED))
    out, bb, k = strip([b], target_h=1150, deg=2.0)
    a = out[0][..., 3]; ys, xs = np.where(a > 60); bx = xs[ys == ys.max()].mean()
    save("sec_bolt", out, 41489 - bx, 2443 - out[0].shape[0], M)
    # 4 (substitute for the roof figurines) an apartment window blinking a signal: code only, box here
    M["sec_window"] = {"box": [83202, 3265, 113, 133]}
    # 5 (substitute for the haechi) the fairy's robe trailing through the sunset clouds
    out, bb, k = strip([clean_alpha(cv2.imread(G + "robe.png", cv2.IMREAD_UNCHANGED))], target_w=1150)
    save("sec_robe", out, 63600, 1620, M, path=[63100, 1760, 64300, 1640])
    # 6 otter in the Cheonggyecheon water
    out, bb, k = strip(cells(G + "otter_sheet.png"), target_w=150)
    save("sec_otter", out, 26880 - out[0].shape[1] / 2, 9420 - out[0].shape[0] / 2, M)
    # 7 imugi shadow under the sunset Han
    # revision: a readable serpent (body curve, head, faint scales), still seen through the water
    out, bb, k = strip([clean_alpha(cv2.imread(G + "imugi2.png", cv2.IMREAD_UNCHANGED), 6)], target_w=820, deg=2.2)
    save("sec_imugi", out, 48900, 7140, M, path=[49500, 7180, 48700, 7160])
    # 8 dokkaebi on the empty stool at the tteokbokki tent, and its wink
    # revision: the Korean folk dokkaebi (no horns, no tiger skin; patched hanbok, straw shoes, 감투, knobbly mallet),
    # ears rounded and the wink composited only where they changed (scripts in the journal); about 20% smaller
    A = cv2.imread(G + "dokk_final_a.png"); B = cv2.imread(G + "dokk_final_b.png")
    # the edit came back a little more saturated and crisper than the tent around it: bring it to the painting's level
    def tame(im):
        h = cv2.cvtColor(im, cv2.COLOR_BGR2HSV).astype(np.float32); h[..., 1] *= 0.9; return cv2.cvtColor(h.astype(np.uint8), cv2.COLOR_HSV2BGR)
    edit_patch("sec_dokk", "dokk", [tame(A), tame(B)], I + "dokk_mask3.png", C, M, grow=4)   # mask2 cut the head off (the model drew the 감투 above it): union of mask and changed pixels
    # 9 two magpies on the dawn roof ridge (perch line y ~5620): drop the drawn ridge strip under their feet
    fr = cells(G + "magpie_sheet.png")
    for f in fr:
        a = f[..., 3] > 60; cov = a.sum(1); h = f.shape[0]
        rows = np.where(cov > 0.45 * cov.max())[0]; rows = rows[rows > h * 0.4]
        if len(rows): f[rows.min() + 4:, :, 3] = 0
    out, bb, k = strip(fr, target_h=105)
    save("sec_magpie", out, 1700 - out[0].shape[1] / 2, 5622 - out[0].shape[0], M)
    # 10 a passenger waving from a lit subway window
    A = cv2.resize(cv2.imread(G + "pass_edit.png"), (512, 512), interpolation=cv2.INTER_AREA)
    B = cv2.resize(cv2.imread(G + "pass_edit2.png"), (512, 512), interpolation=cv2.INTER_AREA)
    edit_patch("sec_pass", "pass", [A, B], I + "pass_mask.png", C, M, grow=6)
    # ---- folklore round ----
    # dragon ascending into the rain clouds over the office tower; the painting's own dark cloud band is its occluder
    out, bb, k = strip([clean_alpha(cv2.imread(G + "dragon2.png", cv2.IMREAD_UNCHANGED))], target_h=560, deg=3.0)
    save("sec_dragon", out, 41300 - out[0].shape[1] / 2, 2250 - out[0].shape[0], M, rise=750)
    import halo
    ox, oy, ow, oh = 40500, 500, 2000, 1500
    o = halo.painting(ox, oy, ow, oh); L = cv2.cvtColor(o, cv2.COLOR_BGR2LAB)[..., 0].astype(np.float32)
    dark = np.clip((cv2.GaussianBlur(L, (0, 0), 25) < 175).astype(np.float32) * 1.0, 0, 1)
    ramp = np.clip((1450 - (np.arange(oh)[:, None] + oy)) / 350, 0, 1)            # solid in the band, gone by y 1450
    a = cv2.GaussianBlur(np.maximum(dark * 0.92, 0) * ramp, (0, 0), 30); a = np.clip(a * 1.1, 0, 1)
    cv2.imwrite(OUT + "sec_cloud.webp", np.dstack([o, (a * 255).astype(np.uint8)]), [cv2.IMWRITE_WEBP_QUALITY, 90])
    M["sec_cloud"] = {"src": "sec_cloud.webp", "frames": 1, "cell": [ow, oh], "x": ox, "y": oy, "w": ow, "h": oh}
    # the turtle from the tale of the rabbit's liver, in Cheonggyecheon: frames registered on their ripple rings
    fr = cells(G + "turtle_sheet3.png")
    def foot(f):
        ys, xs = np.where(f[..., 3] > 40); return xs.mean(), ys.max()
    r0 = foot(fr[0]); fr = [shift(f, r0[0] - foot(f)[0], r0[1] - foot(f)[1]) for f in fr]
    out, bb, k = strip(fr, target_w=120)
    save("sec_turtle", out, 26880 - out[0].shape[1] / 2, 9420 - out[0].shape[0] / 2, M)
    # the tiger's floured paw at a night window (the sun and the moon tale)
    A_ = cv2.resize(cv2.imread(G + "paw_edit3.png"), (512, 512), interpolation=cv2.INTER_AREA)
    edit_patch("sec_paw", "paw", [A_], I + "paw_mask2.png", C, M, grow=6)
    # the nine-tailed fox in the subway window, two poses
    def dim_white(im):      # the tails came back a touch brighter than the sepia passengers around them
        h = cv2.cvtColor(im, cv2.COLOR_BGR2HSV).astype(np.float32); w = (h[..., 2] > 200) & (h[..., 1] < 60); h[..., 2][w] *= 0.9
        return cv2.cvtColor(h.astype(np.uint8), cv2.COLOR_HSV2BGR)
    A_ = dim_white(cv2.resize(cv2.imread(G + "gumiho_edit.png"), (512, 512), interpolation=cv2.INTER_AREA))
    B_ = dim_white(cv2.resize(cv2.imread(G + "gumiho_edit2.png"), (512, 512), interpolation=cv2.INTER_AREA))
    edit_patch("sec_gumiho", "pass", [A_, B_], I + "pass_mask.png", C, M, grow=6)
    for old in ("sec_bolt", "sec_window", "sec_otter", "sec_pass"): M.pop(old, None)
    return M

if __name__ == "__main__":
    M = build(); print(json.dumps({k: {kk: v[kk] for kk in v if kk in ("x", "y", "w", "h", "frames", "box")} for k, v in M.items()}, indent=0))
