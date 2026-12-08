"""Round-4 assets (painted balloons along the day, the night boat, secrets) merged into viewer/alive/manifest.json.
Called at the end of assets.py; also runnable alone. usage: m4_assets.py"""
import json, sys, cv2, numpy as np
sys.path.insert(0, "scripts")
import assets as A

I4, G4 = "out/m4/in/", "out/m4/gen/"

def ink_string(path):
    """The balloon string is a thin ink line; its matte picked up the paper behind it, so it read light on darker
    skies. Rows where the matte is only a few px wide are string: give those pixels the ink colour."""
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED); a = im[..., 3]
    wide = (a > 40).sum(1); rows = np.where((wide > 0) & (wide < 7))[0]; rows = rows[rows > int(np.argmax(wide)) + 0.6 * wide.max()]
    if len(rows):
        top = rows.min(); s = im[top:]; m = s[..., 3] > 0
        s[..., :3][m] = np.minimum(s[..., :3][m], np.array([58, 56, 52], np.uint8)); im[top:] = s
    cv2.imwrite(path, im, [cv2.IMWRITE_WEBP_QUALITY, 92] if path.endswith(".webp") else [])

BAL_AMP = 5      # px: how far a bobbing balloon (and its string tip) may move from its painted spot; keep in step with alive.js

def tight_patch(n, M, amp=BAL_AMP):
    """A sky patch for a painted balloon that is invisible on its own: only the balloon's silhouette grown by the
    motion amplitude, filled from the surrounding sky (smooth tone by normalised convolution, so Lab mean and the
    gradient match) plus paper grain lifted from the sky right beside it, with a 1.5 px feather. Most of it always
    sits under the moving sprite, so only a thin ring is ever exposed."""
    x0, y0 = A.CROPS[n][:2]; o = cv2.imread(I4 + n + ".png").astype(np.float32); H, W = o.shape[:2]
    sp = M["sprites"][n]; sa = cv2.imread(A.OUT + sp["src"], cv2.IMREAD_UNCHANGED)[..., 3]
    sa = cv2.resize(sa, (int(round(sp["w"])), int(round(sp["h"]))), interpolation=cv2.INTER_AREA)
    m = np.zeros((H, W), np.uint8); sx, sy = int(round(sp["x"] - x0)), int(round(sp["y"] - y0))
    m[sy:sy + sa.shape[0], sx:sx + sa.shape[1]] = (sa > 0) * 255
    seg = cv2.imread(G4 + n + "_seg.png", cv2.IMREAD_UNCHANGED)[..., 3]          # the string's faint tip is in here
    m |= (cv2.resize(seg, (W, H), interpolation=cv2.INTER_AREA) > 6).astype(np.uint8) * 255
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * (amp + 2) + 1,) * 2); m = cv2.dilate(m, k)
    keep = (m == 0).astype(np.float32)
    fill = np.zeros_like(o)
    for sig in (40, 18, 8):                     # coarse to fine: the tone follows the local sky gradient
        num = cv2.GaussianBlur(o * keep[..., None], (0, 0), sig); den = cv2.GaussianBlur(keep, (0, 0), sig)[..., None]
        f = num / np.maximum(den, 1e-4); fill = np.where(den > 0.05, f, fill) if sig < 40 else f
    # grain: the high-pass of a nearby sky window with no balloon in it
    hp = o - cv2.GaussianBlur(o, (0, 0), 2.5)
    ys, xs = np.where(m > 0); bw, bh = xs.max() - xs.min() + 1, ys.max() - ys.min() + 1; best = None
    for dx, dy in ((bw + 6, 0), (-bw - 6, 0), (0, bh + 6), (0, -bh - 6), (bw + 6, bh + 6), (-bw - 6, -bh - 6), (bw + 6, -bh - 6), (-bw - 6, bh + 6)):
        if not (0 <= xs.min() + dx and xs.max() + dx < W and 0 <= ys.min() + dy and ys.max() + dy < H): continue
        sh = np.roll(np.roll(m, dy, 0), dx, 1); if_overlap = (sh > 0) & (m > 0)
        if if_overlap.any(): continue
        v = hp[ys + dy, xs + dx].std()
        if best is None or v < best[0]: best = (v, dx, dy)
    g = np.zeros_like(o)
    if best: g[ys, xs] = hp[ys + best[2], xs + best[1]]
    out = np.clip(fill + g, 0, 255).astype(np.uint8)
    al = cv2.GaussianBlur(cv2.dilate(m, np.ones((3, 3), np.uint8)).astype(np.float32), (0, 0), 1.5)
    al = np.clip(al * 1.2, 0, 255).astype(np.uint8)
    yy, xx = np.where(al > 2); bx0, by0, bx1, by1 = xx.min(), yy.min(), xx.max() + 1, yy.max() + 1
    rgba = np.dstack([out, al])[by0:by1, bx0:bx1]
    cv2.imwrite(A.OUT + "patch_" + n + ".webp", rgba, [cv2.IMWRITE_WEBP_QUALITY, 95])
    band = (al > 12) & (al < 128)       # the feather: where a tone mismatch would show as an outline
    mad = float(np.abs(out.astype(np.float32) - o)[band].mean()) if band.any() else 0.0
    M["patches"][n] = {"src": "patch_" + n + ".webp", "x": int(x0 + bx0), "y": int(y0 + by0), "w": int(bx1 - bx0), "h": int(by1 - by0), "ring_mad": round(mad, 2)}

def build(M):
    A.M = M; A.I = I4; A.CROPS = json.load(open(I4 + "crops.json"))
    for k in ("w1", "w2", "w3", "w4", "w5"):
        n = "bal_" + k
        A.cutout_painting(n, A.CROPS[n], I4 + n + ".png", G4 + n + "_seg.png")
        ink_string(A.OUT + M["sprites"][n]["src"])
        tight_patch(n, M)      # was a generated clean plate grown 8 px: its tone showed as a ghost outline
    A.cutout_painting("boat", A.CROPS["boat"], I4 + "boat.png", G4 + "boat_seg.png")
    A.patch("water", "water", G4 + "water_edit.png", I4 + "water_mask.png", dilate=2, poisson=False)
    # reflections on the night river: the warm lamp streaks only, as an alpha layer the engine shimmers
    sys.path.insert(0, "scripts"); import halo
    x0, y0, w, h = 81900, 5850, 2700, 1000
    o = halo.painting(x0, y0, w, h); lab = cv2.cvtColor(o, cv2.COLOR_BGR2LAB).astype(np.float32)
    a = np.clip((lab[..., 0] - 150) * 4, 0, 255) * np.clip((lab[..., 2] - 136) / 10, 0, 1)
    a = cv2.GaussianBlur(a.astype(np.float32), (0, 0), 1.2).astype(np.uint8)
    cv2.imwrite(A.OUT + "shim.webp", np.dstack([o, a]), [cv2.IMWRITE_WEBP_QUALITY, 90])
    M["sprites"]["shim"] = {"src": "shim.webp", "x": x0, "y": y0, "w": w, "h": h}
    import m4_secret_assets; M["secrets"] = m4_secret_assets.build()
    return M

if __name__ == "__main__":
    M = json.load(open(A.OUT + "manifest.json")); v = M.get("v")
    build(M)
    if v: M["v"] = v
    json.dump(M, open(A.OUT + "manifest.json", "w"), indent=1)
    for sec in ("patches", "sprites"):
        for k, x in M[sec].items():
            if k.startswith(("bal_", "boat", "water")): print(sec, k, x["x"], x["y"], x["w"], x["h"], x.get("ring_mad", ""))
